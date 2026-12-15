/**
 * @module as-graph/nest/graph/GraphRunController
 * @summary Asynchronous run lifecycle HTTP API (DECAF-50 §4.14–§4.15).
 * @description Creates (`POST /graph/runs`), reads
 * (`GET /graph/runs/:runId`), cancels (`DELETE /graph/runs/:runId`), and
 * replays (`SSE /graph/runs/:runId/events`) graph runs on top of
 * {@link GraphRunService}, enforcing authentication, run limits, and
 * ownership; unmapped engine errors surface as a constant generic `500`
 * (the underlying error is logged server-side only) while Nest
 * {@link HttpException}s pass through unchanged.
 */
import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpException,
  HttpStatus,
  NotFoundException,
  Optional,
  Param,
  Post,
  Query,
  Res,
  Sse,
  MessageEvent,
  Inject,
  HttpCode,
} from "@nestjs/common";
import { Observable } from "rxjs";
import { NotFoundError, ValidationError } from "@decaf-ts/db-decorators";
import { AuthorizationError, ForbiddenError } from "@decaf-ts/core";
import type {
  GraphTestStepRequest,
  GraphTestStepResult,
  GraphWorkflowDocument,
} from "../../shared/graph";
import { DecafRequestContext, Public } from "@decaf-ts/for-nest";
import type {
  GraphRunEventEnvelope,
  GraphRunLimits,
  GraphRunModel,
} from "../../shared/graph";
import { isGraphRunTerminalEventType } from "../../shared/graph";
import type {
  GraphExecutionValues,
  GraphRun,
  GraphRunCreateRequest,
} from "../../";
import { GraphRunService } from "../../";
import {
  GraphWorkflowService,
  graphWorkflowOwnerOf,
} from "../../engine/services/GraphWorkflowService";
import { canAccessGraphResourcePayload } from "../../engine/runs/ownership";
import {
  MASTRA_RUN_METRICS_DELEGATION,
  type MastraRunMetricsDelegation,
  type MastraRunMetricsPageHttp,
} from "../../mastra/MastraRunMetricsEndpoint";
import { toIsoDateString } from "./servingDates";
import { GraphExecutionEngine } from "../../engine/execution/GraphExecutionEngine";
import { graphTestStepResultToWire } from "../../engine/runs/GraphTestStep";

/** Media types the binary endpoint may render inline; all others download. */
const GRAPH_BINARY_INLINE_TYPES =
  /^(image\/(png|jpeg|gif|webp)|audio\/(mpeg|wav|ogg|webm)|video\/(mp4|webm|ogg)|text\/(plain|csv)|application\/(json|pdf))$/;

/** The slice of the HTTP response the binary endpoint writes to. */
interface GraphBinaryHttpResponse {
  setHeader(name: string, value: string): void;
  end(body?: Buffer): void;
  write(chunk: Uint8Array): boolean;
  statusCode: number;
  once(event: "drain", listener: () => void): unknown;
}

/**
 * Whether the binary endpoint redirects to a signed object-store URL
 * (`GRAPH_BINARY_PRESIGN`, on by default; `off`/`false`/`0` streams through
 * the backend instead).
 */
function graphBinaryPresignEnabled(): boolean {
  const raw = process.env["GRAPH_BINARY_PRESIGN"]?.trim().toLowerCase();
  return !(raw && ["off", "false", "0", "no", "disabled"].includes(raw));
}
import {
  GRAPH_SERVING_INTERNAL_ERROR_MESSAGE,
  graphErrorHttpBody,
  graphErrorHttpStatus,
  logUnmappedGraphServingError,
  type GraphServingErrorCorrelation,
} from "./servingErrors";

/** DI token for {@link GraphRunControllerOptions}. */
export const GRAPH_RUN_OPTIONS = "GRAPH_RUN_OPTIONS";

/** Options for the run lifecycle HTTP API (DECAF-50 §4.14–§4.15): authentication mode and run limits. */
export interface GraphRunControllerOptions {
  /**
   * Whether an authenticated request context is required (default
   * `"required"`, SAA-595 secure-defaults alignment). `"required"` rejects a
   * request with no request context **and** a request whose context carries no
   * resolved owner user with `401` (SAA-93 F2): in a host that installs the
   * request-context machinery a context exists for every request, so gating on
   * context existence alone would admit unauthenticated callers as anonymous.
   * `"optional"` admits anonymous requests for standalone module runs
   * (DECAF-48 §4.15) — pair it with an explicit `allowAnonymousAccess`
   * decision on the run service options.
   */
  auth?: "required" | "optional";
  /** Run limits forwarded to {@link GraphRunService}. */
  limits?: GraphRunLimits;
}

/** Response of `POST /graph/runs`: the queued run's identity and its event/result URLs. */
export interface GraphRunCreatedResponse {
  /** Queued run's id. */
  runId: string;
  /** Id of the workflow the run executes. */
  workflowId: string;
  /** Constant `"queued"`: the run is scheduled, not yet started. */
  status: "queued";
  /** SSE stream URL for the run's event envelopes. */
  eventsUrl: string;
  /** Read URL for the run's lifecycle state. */
  resultUrl: string;
}

/** Request body for creating a run: an inline workflow document or a saved `workflowId`, plus optional inputs. */
export interface GraphRunRequestBody {
  /** Inline workflow document to execute, when not referencing a saved workflow. */
  workflow?: GraphWorkflowDocument;
  /** Saved workflow id to execute, when no inline document is provided. */
  workflowId?: string;
  /** Optional execution inputs forwarded to the run. */
  inputs?: GraphExecutionValues;
}

/** Request body for pinning a node of a completed run (n8n-style pin). */
export interface GraphRunPinRequestBody {
  /** Also pin every upstream dependency (overrides the node's own default). */
  includeDependencies?: boolean;
  /** Optional namespace partition matching the run's pin namespace. */
  namespace?: string;
}

/** Response of `POST /graph/runs/:runId/nodes/:nodeId/pin`. */
export interface GraphRunPinResponse {
  /** Run the pin's data came from. */
  runId: string;
  /** Node that was pinned. */
  nodeId: string;
  /** Whether the node now carries a pin. */
  pinned: boolean;
}

/** Response of `DELETE /graph/runs/:runId/nodes/:nodeId/pin`. */
export interface GraphRunUnpinResponse extends GraphRunPinResponse {
  /** Number of pinned values removed for the node. */
  removed: number;
}

/**
 * Maps a thrown Decaf error to the Nest HTTP equivalent for the run
 * lifecycle API: ownership/authorization failures become `403` (naming the
 * run), missing runs `404`, validation failures `400`, and any unmapped error
 * surfaces as a constant generic `500` — the underlying error message/stack is
 * logged server-side only (SAA-116). Nest {@link HttpException}s pass
 * through unchanged.
 *
 * @param {unknown} e - The caught error from the service call.
 * @param {GraphServingErrorCorrelation} [correlation] - Request/run correlation ids attached to the server-side log.
 * @return {HttpException} The HTTP-mapped error to rethrow.
 */
/** Seconds a client should wait before retrying a 429/503. */
const GRAPH_RUN_RETRY_AFTER_SECONDS = 5;

function graphRunHttpErrorOf(
  e: unknown,
  correlation: GraphServingErrorCorrelation = {}
): HttpException {
  if (e instanceof ForbiddenError || e instanceof AuthorizationError) {
    return new HttpException(
      correlation.runId
        ? `Graph run '${correlation.runId}' is owned by another user`
        : e.message,
      HttpStatus.FORBIDDEN
    );
  }
  const graphStatus = graphErrorHttpStatus(e);
  if (graphStatus !== undefined) {
    return new HttpException(graphErrorHttpBody(e), graphStatus);
  }
  if (e instanceof NotFoundError) {
    return new NotFoundException(e.message);
  }
  if (e instanceof ValidationError) {
    return new HttpException(e.message, HttpStatus.BAD_REQUEST);
  }
  if (e instanceof HttpException) return e;
  logUnmappedGraphServingError("GraphRunController", e, correlation);
  return new HttpException(
    GRAPH_SERVING_INTERNAL_ERROR_MESSAGE,
    HttpStatus.INTERNAL_SERVER_ERROR
  );
}

/**
 * Projects an engine-side {@link GraphRun} to its HTTP JSON shape via a
 * JSON round-trip (strips `undefined` members and engine-only references).
 * The served record includes the run's `effectiveEngineId` when recorded.
 *
 * SAA-93 F1: the same payload projection the list path applies is applied
 * here too, so a caller cannot bypass the summary-only list projection by
 * listing the run id and then reading the run directly. The run's `result`/`error`
 * payload is served only when {@link canAccessGraphResourcePayload} confirms
 * the caller owns the run; an owner-less run read by a named caller returns
 * the summary-only record.
 *
 * @param {GraphRun} run - The engine-side run to serve.
 * @param {string | null} callerOwner - The requesting caller's resolved owner, or `null` when anonymous.
 * @return {Record<string, unknown>} The run's plain JSON-safe HTTP shape.
 */
function graphRunToHttp(
  run: GraphRun,
  callerOwner: string | null
): Record<string, unknown> {
  const projected = JSON.parse(JSON.stringify(run)) as Record<string, unknown>;
  if (!canAccessGraphResourcePayload({ owner: run.ownerUser }, callerOwner)) {
    delete projected.result;
    delete projected.error;
  }
  return projected;
}

/**
 * Projects a persisted {@link GraphRunModel} row to its HTTP serving shape
 * (SAA-76): carries the storage-derived members the engine {@link GraphRun}
 * does not have (`owner`, `inputs`), includes the persisted
 * `effectiveEngineId` when present, omits unset optional members, and
 * formats every date through {@link toIsoDateString} so served dates are
 * true ISO-8601 strings.
 *
 * SAA-93 F1: the sensitive payload members (`inputs`/`result`/`error`) are
 * projected out unless {@link canAccessGraphResourcePayload} confirms the
 * caller owns the row. A named caller may still *see* an owner-less row (the
 * documented owner-less visibility contract), but only an owner-less caller —
 * the anonymous/standalone identity that created it — receives its payload.
 * Rows whose required date members cannot be projected are skipped per row so a
 * single corrupt row never 500s the whole collection (SAA-93 F4).
 *
 * @param {GraphRunModel} model - The persisted run row to serve.
 * @param {string | null} callerOwner - The requesting caller's resolved owner, or `null` when anonymous.
 * @return {Record<string, unknown> | undefined} The run row's plain JSON-safe HTTP shape, or `undefined` when a required date is unprojectable.
 */
function graphRunModelToHttp(
  model: GraphRunModel,
  callerOwner: string | null
): Record<string, unknown> | undefined {
  const createdAt = toIsoDateString(model.createdAt);
  // The durable lane's bootstrap DDL has no `updatedAt` column on graph_run,
  // so a row read back from Postgres carries none: fall back to its latest
  // lifecycle timestamp instead of dropping the row from the list.
  const updatedAt = toIsoDateString(
    model.updatedAt ?? model.finishedAt ?? model.startedAt ?? model.createdAt
  );
  if (createdAt === undefined || updatedAt === undefined) return undefined;
  const includePayload = canAccessGraphResourcePayload(
    { owner: model.owner },
    callerOwner
  );
  return {
    runId: model.runId,
    workflowId: model.workflowId,
    ...(model.owner !== undefined ? { owner: model.owner } : {}),
    status: model.status,
    ...(model.documentFingerprint !== undefined
      ? { documentFingerprint: model.documentFingerprint }
      : {}),
    ...(model.effectiveEngineId !== undefined
      ? { effectiveEngineId: model.effectiveEngineId }
      : {}),
    ...(includePayload && model.inputs !== undefined
      ? { inputs: model.inputs }
      : {}),
    ...(includePayload && model.result !== undefined
      ? { result: model.result }
      : {}),
    ...(includePayload && model.error !== undefined
      ? { error: model.error }
      : {}),
    createdAt,
    updatedAt,
    ...(model.startedAt !== undefined
      ? { startedAt: toIsoDateString(model.startedAt) }
      : {}),
    ...(model.finishedAt !== undefined
      ? { finishedAt: toIsoDateString(model.finishedAt) }
      : {}),
  };
}

/**
 * Wraps a run event envelope as a Nest SSE {@link MessageEvent} whose `data`
 * is the JSON-serialized envelope.
 *
 * SAA-93 F1: when `includePayload` is `false` the sensitive `payload`/`error`
 * members are projected out before streaming, so the event stream cannot be used
 * to read an owner-less run's execution payloads that the list and single-read
 * projections already strip.
 *
 * @param {GraphRunEventEnvelope} event - The sequenced envelope to stream.
 * @param {boolean} includePayload - Whether the caller owns the run and may see its payload.
 * @return {MessageEvent} The SSE message to emit.
 */
function graphRunEventMessage(
  event: GraphRunEventEnvelope,
  includePayload: boolean
): MessageEvent {
  if (includePayload) {
    return {
      type: "message",
      data: JSON.stringify(event),
    };
  }
  const projected = { ...event };
  delete projected.payload;
  delete projected.error;
  return {
    type: "message",
    data: JSON.stringify(projected),
  };
}

/**
 * Asynchronous run lifecycle HTTP API (DECAF-50 §4.14–§4.15):
 * `POST /graph/runs` creates and schedules a run (202 Accepted), run
 * read/cancel endpoints expose lifecycle state, and
 * `GET /graph/runs/:runId/events` streams the run's sequenced event
 * envelopes over SSE until a terminal event closes the stream. Every
 * operation is ownership-checked against the requesting user.
 *
 * ### Authentication
 *
 * The class is annotated `@Public()` so the for-nest global `AuthInterceptor`
 * (installed by `DecafAuthModule` when `authGlobal` is true) does not pre-empt
 * the run routes with its own model/role/namespace gate; runs are not
 * anonymous. The for-nest `AuthMiddleware` still primes the injected
 * {@link DecafRequestContext}, and every route calls
 * `requireAuthenticatedContext()`, which defaults to `auth: "required"` (`401`
 * without a request context or a resolved owner user) and admits anonymous
 * callers only under `auth: "optional"`. Runs stay ownership-checked, and the
 * execution engine's `GraphAuthValidator` still enforces the workflow and
 * per-node namespace/role requirements before any node executes. The
 * service-level `allowAnonymousAccess` tolerance widens read visibility for
 * owner-less runs only; it never authorizes a mutation or replaces
 * authentication.
 */
@Public()
@Controller("graph")
export class GraphRunController {
  constructor(
    private readonly runService: GraphRunService,
    private readonly workflowService: GraphWorkflowService,
    @Optional() @Inject(DecafRequestContext)
    private readonly requestContext?: DecafRequestContext,
    @Optional() @Inject(GRAPH_RUN_OPTIONS)
    private readonly options: GraphRunControllerOptions = {},
    @Optional() @Inject(MASTRA_RUN_METRICS_DELEGATION)
    private readonly runMetricsDelegation?: MastraRunMetricsDelegation,
    @Optional() @Inject(GraphExecutionEngine)
    private readonly engine?: GraphExecutionEngine
  ) {}

  /**
   * Enforces the configured authentication mode: `auth` defaults to
   * `"required"` (SAA-595 secure-defaults alignment) and rejects a request
   * with no request context, or with a context that carries no resolved owner
   * user, with `401` (SAA-93 F2); `"optional"` admits anonymous requests
   * for standalone module runs (DECAF-48 §4.15).
   */
  private requireAuthenticatedContext(): DecafRequestContext | undefined {
    if ((this.options.auth ?? "required") !== "required") {
      return this.requestContext;
    }
    if (!this.requestContext) {
      throw new HttpException(
        "Graph run access requires an authenticated request context",
        HttpStatus.UNAUTHORIZED
      );
    }
    if (
      graphWorkflowOwnerOf(this.requestContext, { requireVerified: true }) ===
      undefined
    ) {
      throw new HttpException(
        "Graph run access requires an authenticated user",
        HttpStatus.UNAUTHORIZED
      );
    }
    return this.requestContext;
  }

  /**
   * Resolves the requesting caller's identity from the injected request
   * context via {@link graphWorkflowOwnerOf}; `null` for anonymous callers.
   *
   * @return {string | null} The authenticated owner user, or `null` when absent.
   */
  private ownerUserOf(): string | null {
    return graphWorkflowOwnerOf(this.requestContext) ?? null;
  }

  /**
   * Concurrency-bucket key for the per-caller run cap: the authenticated
   * owner, else a single shared anonymous bucket. The key deliberately does
   * NOT use `request.ip` (SAA-1950 F7): a spoofable proxy IP would let a
   * caller escape their bucket, and the shared bucket fails closed for the
   * anonymous tolerance, which is disabled by default. Request-rate
   * throttling is owned by the `@nestjs/throttler` guard instead.
   */
  private concurrencyKeyOf(owner: string | null): string {
    return owner ?? "anonymous";
  }

  /**
   * Creates and schedules a run (DECAF-50 §4.14): accepts an inline workflow
   * document or a saved `workflowId` plus optional inputs, answers
   * `202 Accepted` with the queued run's identity and its event/result URLs.
   * The per-caller concurrency cap buckets by the authenticated owner user,
   * else a single shared anonymous bucket (SAA-595 F4, SAA-1950 F7).
   */
  @Post("runs")
  @HttpCode(HttpStatus.ACCEPTED)
  async createRun(
    @Body() body: GraphRunRequestBody,
    @Headers("idempotency-key") idempotencyKey?: string,
    @Res({ passthrough: true }) res?: { setHeader(name: string, value: string): void }
  ): Promise<GraphRunCreatedResponse> {
    const context = this.requireAuthenticatedContext();
    const key = idempotencyKey?.trim();
    if (key !== undefined && (key.length === 0 || key.length > 255)) {
      throw new HttpException(
        "Idempotency-Key must be 1-255 characters",
        HttpStatus.BAD_REQUEST
      );
    }
    const request: GraphRunCreateRequest = {
      ...(body?.workflow !== undefined ? { workflow: body.workflow } : {}),
      ...(body?.workflowId !== undefined
        ? { workflowId: body.workflowId }
        : {}),
      ...(body?.inputs !== undefined ? { inputs: body.inputs } : {}),
      ...(key ? { idempotencyKey: key } : {}),
    };
    try {
      const owner = this.ownerUserOf();
      const run = await this.runService.createRun(
        request,
        owner,
        this.concurrencyKeyOf(owner),
        context
      );
      return {
        runId: run.runId,
        workflowId: run.workflowId,
        status: "queued",
        eventsUrl: `/graph/runs/${run.runId}/events`,
        resultUrl: `/graph/runs/${run.runId}`,
      };
    } catch (e: unknown) {
      const error = graphRunHttpErrorOf(
        e,
        body?.workflowId !== undefined ? { workflowId: body.workflowId } : {}
      );
      const status = error.getStatus();
      if (status === HttpStatus.TOO_MANY_REQUESTS || status === HttpStatus.SERVICE_UNAVAILABLE) {
        res?.setHeader("Retry-After", String(GRAPH_RUN_RETRY_AFTER_SECONDS));
      }
      throw error;
    }
  }

  /**
   * Executes a synchronous single-node/subgraph "Test step" (SAA-2595 / P1-06,
   * UI1 backend dependency).
   *
   * Unlike {@link createRun}, a Test step does not queue a persisted run: it
   * isolates the selected node(s), injects the caller's upstream data, applies a
   * node/time budget, and returns the per-node results and event sequence
   * directly. The source workflow document is never mutated, pinned, cached or
   * persisted. A saved `workflowId` is resolved through the workflow service
   * (ownership/namespace enforced); an inline `workflow` is authorized by the
   * engine's normal workflow/node auth gate before execution.
   *
   * @param {GraphTestStepRequest} body - Target selection, injected upstream data, and budget.
   * @return {Promise<GraphTestStepResult>} The JSON-safe Test-step result.
   * @throws {HttpException} The mapped graph-run HTTP error (`404` unknown/foreign workflow, `422` invalid target/selection/budget, `408`/`504` budget exhaustion, `501` when the controller has no execution engine).
   */
  @Post("test-steps")
  @HttpCode(HttpStatus.OK)
  async executeTestStep(
    @Body() body: GraphTestStepRequest
  ): Promise<GraphTestStepResult> {
    const context = this.requireAuthenticatedContext();
    const engine = this.engine;
    if (!engine) {
      throw new HttpException(
        "Graph test step requires the graph execution engine",
        HttpStatus.NOT_IMPLEMENTED
      );
    }
    try {
      let request: GraphTestStepRequest = body;
      if (body?.workflowId !== undefined && body?.workflow === undefined) {
        const workflowId = body.workflowId;
        await this.workflowService.assertAccess(workflowId, context);
        const workflow = await this.workflowService.getDocument(
          workflowId,
          context
        );
        request = { ...body, workflow, workflowId: undefined };
      }
      const result = await engine.executeTestStep(request, context);
      return graphTestStepResultToWire(result);
    } catch (e: unknown) {
      throw graphRunHttpErrorOf(
        e,
        body?.workflowId !== undefined ? { workflowId: body.workflowId } : {}
      );
    }
  }

  /**
   * Pins a node of a completed run (n8n-style data pinning): the node's
   * outputs and, optionally, its upstream dependency outputs are stored
   * through the engine's shared pinning service, so the next run reuses them
   * and skips the pinned steps. The pin is addressed against the run that
   * produced the data, never against a client-supplied document/result.
   *
   * @param {string} runId - Run id path parameter.
   * @param {string} nodeId - Node id path parameter.
   * @param {GraphRunPinRequestBody} body - Optional dependency/namespace options.
   * @return {Promise<GraphRunPinResponse>} The pinned run/node identity.
   * @throws {HttpException} `404` for an unknown run, `403` for a foreign owner,
   *   `409` when the run has no completed result or the node cannot be pinned,
   *   `501` when the controller has no execution engine.
   */
  @Post("runs/:runId/nodes/:nodeId/pin")
  @HttpCode(HttpStatus.OK)
  async pinRunNode(
    @Param("runId") runId: string,
    @Param("nodeId") nodeId: string,
    @Body() body: GraphRunPinRequestBody = {}
  ): Promise<GraphRunPinResponse> {
    const context = this.requireAuthenticatedContext();
    const callerOwner = this.ownerUserOf();
    const engine = this.engine;
    if (!engine) {
      throw new HttpException(
        "Graph pinning requires the graph execution engine",
        HttpStatus.NOT_IMPLEMENTED
      );
    }
    try {
      const run = await this.runService.getRun(runId, callerOwner, context);
      await engine.pinRunNode(
        run,
        nodeId,
        {
          ...(body?.includeDependencies !== undefined
            ? { includeDependencies: body.includeDependencies }
            : {}),
          ...(body?.namespace !== undefined
            ? { namespace: body.namespace }
            : {}),
        },
        context
      );
      return { runId, nodeId, pinned: true };
    } catch (e: unknown) {
      throw graphRunHttpErrorOf(e, { runId });
    }
  }

  /**
   * Unpins a node: every pinned value recorded for the node in its workflow is
   * removed and the files the pins held are released. Unpinning does not need
   * the run result, so it still works after the run's data has been pruned.
   *
   * @param {string} runId - Run id path parameter (resolves the workflow).
   * @param {string} nodeId - Node id path parameter.
   * @param {GraphRunPinRequestBody} body - Optional namespace partition.
   * @return {Promise<GraphRunUnpinResponse>} The unpinned run/node and count.
   * @throws {HttpException} `404` for an unknown run, `403` for a foreign owner,
   *   `501` when the controller has no execution engine.
   */
  @Delete("runs/:runId/nodes/:nodeId/pin")
  @HttpCode(HttpStatus.OK)
  async unpinRunNode(
    @Param("runId") runId: string,
    @Param("nodeId") nodeId: string,
    @Body() body: GraphRunPinRequestBody = {}
  ): Promise<GraphRunUnpinResponse> {
    const context = this.requireAuthenticatedContext();
    const callerOwner = this.ownerUserOf();
    const engine = this.engine;
    if (!engine) {
      throw new HttpException(
        "Graph pinning requires the graph execution engine",
        HttpStatus.NOT_IMPLEMENTED
      );
    }
    try {
      const run = await this.runService.getRun(runId, callerOwner, context);
      const removed = await engine.unpinRunNode(run, nodeId, {
        ...(body?.namespace !== undefined ? { namespace: body.namespace } : {}),
      });
      return { runId, nodeId, pinned: false, removed };
    } catch (e: unknown) {
      throw graphRunHttpErrorOf(e, { runId });
    }
  }

  /**
   * Parses the optional metrics paging query parameters: both are optional,
   * and a supplied value must be an integer `>= 1` (fail closed with `400`).
   */
  private parseMetricsPageParams(
    page?: string,
    perPage?: string
  ): { page?: number; perPage?: number } {
    const parseOf = (raw: string | undefined, name: string): number | undefined => {
      if (raw === undefined || raw === "") return undefined;
      const value = Number(raw);
      if (!Number.isInteger(value) || value < 1) {
        throw new HttpException(
          `Query parameter '${name}' must be an integer >= 1`,
          HttpStatus.BAD_REQUEST
        );
      }
      return value;
    };
    return { page: parseOf(page, "page"), perPage: parseOf(perPage, "perPage") };
  }

  /**
   * Lists a workflow's past runs, newest first (DECAF-50 §4.14).
   *
   * The workflow itself is access-checked first (unknown → `404`, foreign
   * owner → `403`), then the persisted `GraphRunModel` rows for that workflow
   * are ownership-filtered and returned as their JSON rows. Each row carries
   * `runId`, `workflowId`, `owner`, `status`, `documentFingerprint`,
   * `effectiveEngineId`, `inputs`, `result`, `error`, `createdAt`,
   * `updatedAt`, `startedAt` and `finishedAt` (dates as ISO strings; optional
   * members are omitted when unset). The `inputs`/`result`/`error` payload
   * members are served only
   * for rows the caller owns (SAA-93 F1): a caller that may see an
   * owner-less row by the documented owner-less visibility contract but does
   * not own it receives the summary-only projection. Rows whose required
   * dates cannot be projected are skipped per row (SAA-93 F4). Auth follows
   * the controller's configured `auth` mode.
   *
   * Mastra delegation (SAA-836 S2): when the active backend is the mastra
   * backend and the workflow is mastra-owned, the same endpoint serves the
   * backend's agent run metrics through the owner-scoped metrics gateway
   * instead of the local run rows (same-endpoint delegation to mastra).
   * Supplying `page` and/or `perPage` selects the paginated shape: a JSON
   * page envelope `{ data, current, total, count }` served through the
   * mastra paginator; without paging parameters the mastra rows are served
   * as the flat array shape the endpoint has always returned. A foreign
   * mastra-owned workflow is denied with the same `404` the mastra catalogue
   * uses (C23).
   *
   * @param {string} workflowId - Workflow id path parameter.
   * @param {string} page - Optional one-indexed page number (mastra-served rows only).
   * @param {string} perPage - Optional page size (mastra-served rows only, clamped server-side).
   * @return {Promise<Array<Record<string, unknown>> | MastraRunMetricsPageHttp>} The workflow's runs, newest first.
   * @throws {HttpException} The mapped graph-run HTTP error (404 for unknown workflows/runs, 403 for foreign owners, 401 without an authenticated caller, 400 for invalid paging parameters).
   */
  @Get("workflows/:workflowId/runs")
  async listRuns(
    @Param("workflowId") workflowId: string,
    @Query("page") page?: string,
    @Query("perPage") perPage?: string
  ): Promise<Record<string, unknown>[] | MastraRunMetricsPageHttp> {
    const context = this.requireAuthenticatedContext();
    const callerOwner = this.ownerUserOf();
    const pageParams = this.parseMetricsPageParams(page, perPage);
    try {
      if (this.runMetricsDelegation) {
        const delegated = await this.runMetricsDelegation.listRuns(
          workflowId,
          callerOwner,
          pageParams.page,
          pageParams.perPage
        );
        if (delegated !== undefined) return delegated;
      }
      await this.workflowService.assertAccess(workflowId, context);
      const models = await this.runService.listRunsByWorkflow(
        workflowId,
        callerOwner,
        context
      );
      const rows: Record<string, unknown>[] = [];
      for (const model of models) {
        const row = graphRunModelToHttp(model, callerOwner);
        if (row !== undefined) rows.push(row);
      }
      return rows;
    } catch (e: unknown) {
      throw graphRunHttpErrorOf(e, { workflowId });
    }
  }

  /**
   * Reads a run and maps it to its HTTP representation.
   *
   * The run's `result`/`error` payload is projected out for a caller that
   * does not own the run (SAA-93 F1): the summary-only projection the list
   * path applies cannot be bypassed by reading the run by id. The served
   * record includes the run's `effectiveEngineId` when recorded.
   *
   * @param {string} runId - Run id path parameter.
   * @return {Promise<Record<string, unknown>>} The run's HTTP shape.
   * @throws {HttpException} The mapped graph-run HTTP error (404 for unknown runs, 403 for foreign owners).
   */
  @Get("runs/:runId")
  async getRun(@Param("runId") runId: string): Promise<Record<string, unknown>> {
    const context = this.requireAuthenticatedContext();
    const callerOwner = this.ownerUserOf();
    try {
      const run = await this.runService.getRun(runId, callerOwner, context);
      return graphRunToHttp(run, callerOwner);
    } catch (e: unknown) {
      throw graphRunHttpErrorOf(e, { runId });
    }
  }

  /**
   * Serves the bytes of a binary value a run produced.
   *
   * Run results, events and node input/output panels carry binary values as
   * references (`{ id, fileName, mimeType, byteLength }`); this endpoint
   * resolves one. Access follows the run: the caller must be allowed to read
   * the run's payload, and the binary must belong to that run. The response
   * is always `nosniff` and sandboxed, and only an allowlisted set of media
   * types is ever rendered inline — everything else downloads.
   *
   * @param {string} runId - Run id path parameter.
   * @param {string} binaryId - The reference's `id` (`graph-binary:<digest>`).
   * @param {string} [action] - `view` to render inline when the type allows it; anything else downloads.
   * @param res - The HTTP response the bytes are written to.
   * @throws {HttpException} 404 for an unknown run or binary, 403 for a foreign owner.
   */
  @Get("runs/:runId/binary/:binaryId")
  async getRunBinary(
    @Param("runId") runId: string,
    @Param("binaryId") binaryId: string,
    @Query("action") action: string | undefined,
    @Res() res: GraphBinaryHttpResponse
  ): Promise<void> {
    const context = this.requireAuthenticatedContext();
    const callerOwner = this.ownerUserOf();
    let run: GraphRun;
    try {
      run = await this.runService.getRun(runId, callerOwner, context);
    } catch (e: unknown) {
      throw graphRunHttpErrorOf(e, { runId });
    }
    if (!canAccessGraphResourcePayload({ owner: run.ownerUser }, callerOwner)) {
      throw new HttpException("Forbidden", HttpStatus.FORBIDDEN);
    }
    const store = this.engine?.binaryStore;
    const known =
      store !== undefined && (await store.belongsTo(runId, binaryId));
    const descriptor = known ? await store.describe(binaryId) : undefined;
    if (!store || !descriptor) {
      throw new NotFoundException(
        `No binary '${binaryId}' found for run '${runId}'`
      );
    }
    const inline =
      action === "view" && GRAPH_BINARY_INLINE_TYPES.test(descriptor.mimeType);
    // Offload the transfer to the object store: a short-lived signed URL that
    // serves the right name and type (the access check above already ran).
    if (graphBinaryPresignEnabled() && store.downloadUrl) {
      const signed = await store.downloadUrl(binaryId, {
        fileName: descriptor.fileName,
        mimeType: descriptor.mimeType,
        inline,
      });
      if (signed) {
        res.statusCode = 302;
        res.setHeader("Location", signed);
        res.setHeader("Cache-Control", "no-store");
        res.end();
        return;
      }
    }
    const fileName = descriptor.fileName.replace(/[^A-Za-z0-9._-]+/g, "_");
    res.setHeader(
      "Content-Type",
      inline ? descriptor.mimeType : "application/octet-stream"
    );
    res.setHeader("Content-Length", String(descriptor.byteLength));
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "sandbox; default-src 'none'");
    res.setHeader(
      "Content-Disposition",
      `${inline ? "inline" : "attachment"}; filename="${fileName}"`
    );
    // Stream the bytes through without loading the whole file.
    const stream = store.openStream
      ? await store.openStream(binaryId)
      : await store.read(binaryId).then((bytes) =>
          bytes
            ? (async function* () {
                yield bytes;
              })()
            : undefined
        );
    if (!stream) {
      throw new NotFoundException(
        `No binary '${binaryId}' found for run '${runId}'`
      );
    }
    for await (const chunk of stream) {
      if (!res.write(chunk)) {
        await new Promise<void>((resolve) => res.once("drain", resolve));
      }
    }
    res.end();
  }

  /**
   * `DELETE /graph/runs/:runId` cancels a run (idempotent; a finished run is
   * returned unchanged). With `?purge=true` it deletes a finished run instead
   * — the run, its events and the files only it holds — answering `409` for a
   * run that is still queued or running and `501` when the run store cannot
   * delete.
   */
  @Delete("runs/:runId")
  async cancelRun(
    @Param("runId") runId: string,
    @Query("purge") purge?: string
  ): Promise<Record<string, unknown>> {
    const context = this.requireAuthenticatedContext();
    const callerOwner = this.ownerUserOf();
    try {
      if (purge === "true" || purge === "1") {
        const deleted = await this.runService.deleteRun(
          runId,
          callerOwner,
          context
        );
        return { runId: deleted.runId, status: deleted.status, deleted: true };
      }
      const run = await this.runService.cancelRun(
        runId,
        callerOwner,
        context
      );
      return graphRunToHttp(run, callerOwner);
    } catch (e: unknown) {
      throw graphRunHttpErrorOf(e, { runId });
    }
  }

  /**
   * SSE stream of a run's event envelopes: replays buffered events after
   * `afterSequence`, then streams live events until the terminal event type
   * completes the stream.
   *
   * SAA-93 F1: a caller that may see an owner-less run by the documented
   * owner-less visibility contract but does not own it receives envelopes with
   * the `payload`/`error` members projected out, matching the list and
   * single-read projections.
   *
   * @param {string} runId - Run id path parameter.
   * @param {string} [afterSequence] - Sequence number to replay events after.
   * @return {Promise<Observable<MessageEvent>>} The SSE event stream.
   * @throws {HttpException} The mapped graph-run HTTP error (404 for unknown runs, 403 for foreign owners).
   */
  @Sse("runs/:runId/events")
  async events(
    @Param("runId") runId: string,
    @Query("afterSequence") afterSequence?: string
  ): Promise<Observable<MessageEvent>> {
    const context = this.requireAuthenticatedContext();
    const owner = this.ownerUserOf();
    const after = this.parseAfterSequence(afterSequence);

    let run: GraphRun;
    try {
      run = await this.runService.getRun(runId, owner, context);
    } catch (e: unknown) {
      throw graphRunHttpErrorOf(e, { runId });
    }
    const includePayload = canAccessGraphResourcePayload(
      { owner: run.ownerUser },
      owner
    );

    const buffered: GraphRunEventEnvelope[] = [];
    let streaming = false;
    let completed = false;
    let sink: {
      next: (message: MessageEvent) => void;
      complete: () => void;
    } | undefined;

    const emit = (event: GraphRunEventEnvelope): void => {
      if (completed || !sink) return;
      sink.next(graphRunEventMessage(event, includePayload));
      if (isGraphRunTerminalEventType(event.type)) {
        completed = true;
        unsubscribe();
        sink.complete();
      }
    };

    const unsubscribe = this.runService.subscribeRunEvents(run, (event) => {
      if (completed) return;
      if (streaming) emit(event);
      else buffered.push(event);
    });

    const replay = await this.runService.listEvents(
      runId,
      after,
      owner,
      context
    );
    const replayTerminal =
      replay.length > 0 &&
      isGraphRunTerminalEventType(replay[replay.length - 1].type);

    return new Observable<MessageEvent>((subscriber) => {
      sink = subscriber;
      let last = after;
      for (const event of replay) {
        if (completed) break;
        emit(event);
        last = Math.max(last, event.sequence);
      }

      if (!completed) {
        while (buffered.length > 0 && buffered[0].sequence <= last) {
          buffered.shift();
        }
        streaming = true;
        while (buffered.length > 0 && !completed) {
          emit(buffered.shift() as GraphRunEventEnvelope);
        }
      }

      if (replayTerminal && !completed) {
        completed = true;
        unsubscribe();
        subscriber.complete();
      }

      return () => {
        completed = true;
        unsubscribe();
      };
    });
  }

  /**
   * Parses the SSE replay cursor: `0` for absent/empty values, otherwise the
   * parsed non-negative integer.
   *
   * @param {string | undefined} afterSequence - Raw `afterSequence` query parameter.
   * @return {number} The sequence number to replay events after.
   * @throws {HttpException} `400` when the value is not a non-negative integer.
   */
  private parseAfterSequence(afterSequence: string | undefined): number {
    if (afterSequence === undefined || afterSequence === "") return 0;
    if (!/^\d+$/.test(afterSequence)) {
      throw new HttpException(
        `Invalid afterSequence '${afterSequence}': must be a non-negative integer`,
        HttpStatus.BAD_REQUEST
      );
    }
    return Number.parseInt(afterSequence, 10);
  }
}
