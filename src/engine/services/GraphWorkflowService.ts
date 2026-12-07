/**
 * @module as-graph/engine/services/GraphWorkflowService
 * @summary Model-backed persistence for canonical workflow documents
 * (DECAF-50 §4.10) plus the ownership-filtered workflow serving list (SAA-76).
 * @description Saves, reads, lists, validates, and access-checks
 * {@link GraphWorkflowModel} rows via the Decaf {@link ModelService}:
 * every submitted document passes the boundary validation gate before
 * persisting, legacy snapshots are handled per DECAF-50 §4.18, reads and
 * listings are fail-closed ownership-scoped through
 * {@link canAccessGraphResource} / {@link assertGraphResourceOwnership}, and
 * existing-row overwrites are authorized by strict owner equality through
 * {@link assertGraphResourceWriteOwnership} (SAA-105 R3).
 */
import { ConflictError } from "@decaf-ts/db-decorators";
import { NotFoundError, ValidationError } from "@decaf-ts/db-decorators";
import {
  ForbiddenError,
  ModelService,
  OrderDirection,
  service,
  type Context,
  type ContextualArgs,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import {
  assertGraphResourceOwnership,
  assertGraphResourceWriteOwnership,
  canAccessGraphResource,
} from "../runs/ownership";
import {
  isGraphJsonSafeValue,
  isGraphWorkflowDocumentShape,
  type GraphWorkflowDocument,
  type GraphWorkflowSnapshot,
} from "../../shared/graph";
import type { GraphNodeCatalogue } from "../catalog/GraphNodeCatalogue";
import type { GraphWorkflowValidationResult } from "../validation/GraphValidationIssue";
import { GraphWorkflowModel } from "../../shared/graph/GraphWorkflowModel";
import {
  DEFAULT_GRAPH_WORKFLOW_DOCUMENT_LIMITS,
  type GraphWorkflowDocumentLimits,
} from "../validation/GraphWorkflowDocumentLimits";
import { validateGraphWorkflowDocumentAtBoundary } from "../validation/GraphWorkflowBoundaryValidation";
import { GraphWorkflowDocumentRejectedError } from "../errors/GraphWorkflowErrors";
import { GraphEnvironment } from "./GraphEnvironment";

/** Options controlling how strictly {@link graphWorkflowOwnerOf} treats the principal. */
export interface GraphWorkflowOwnerOptions {
  /**
   * When `true`, only a positively verified principal satisfies the lookup
   * (`verified === true`). The graph HTTP controllers set this so a decode-only
   * or otherwise unverified request context can never resolve an owner. Internal
   * in-process callers omit it and keep their trusted/anonymous semantics.
   */
  requireVerified?: boolean;
}

/**
 * Reads the `verified` marker bound by the for-nest/for-http auth middleware.
 *
 * The middleware records an explicit boolean on every request context it touches
 * (`true` after the handler's verifying path succeeds, `false` when verification
 * fails). `undefined` means the context was never produced by that path (a
 * trusted in-process context), which is treated as not-unverified.
 */
export function graphPrincipalVerified(
  ctx: Context | undefined
): boolean | undefined {
  if (!ctx) return undefined;
  let verified: unknown;
  try {
    verified = (ctx as unknown as { cache?: Record<string, unknown> }).cache?.[
      "verified"
    ];
  } catch {
    verified = undefined;
  }
  if (verified === undefined || verified === null) {
    try {
      verified = (ctx as unknown as { get(key: string): unknown }).get(
        "verified"
      );
    } catch {
      verified = undefined;
    }
  }
  return verified === true ? true : verified === false ? false : undefined;
}

/**
 * Resolves the authenticated user identifier from a request context
 * (DECAF-36 Req-B5: the auth handler accumulates `{ user, roles, organization }`
 * onto the context). Returns `undefined` for anonymous/system callers, which
 * the explicit DECAF-48 §4.15 standalone tolerance
 * (`allowAnonymousAccess`) may admit on owned resources (SAA-595 F3).
 *
 * A context explicitly marked `verified: false` (a request whose credential
 * failed signature verification) is never an owner, and `requireVerified`
 * additionally rejects contexts that carry no positive verification marker.
 * This makes the graph HTTP gate depend on verified identity rather than on a
 * decode-only parse (SAA-2971 F-1).
 */
export function graphWorkflowOwnerOf(
  ctx: Context | undefined,
  options: GraphWorkflowOwnerOptions = {}
): string | undefined {
  if (!ctx) return undefined;
  const verified = graphPrincipalVerified(ctx);
  if (verified === false) return undefined;
  if (options.requireVerified === true && verified !== true) return undefined;
  let user: unknown;
  try {
    user = (ctx as unknown as { cache?: Record<string, unknown> }).cache?.[
      "user"
    ];
  } catch {
    user = undefined;
  }
  if (user === undefined || user === null) {
    try {
      user = (ctx as unknown as { get(key: string): unknown }).get("user");
    } catch {
      user = undefined;
    }
  }
  return typeof user === "string" && user.length > 0 ? user : undefined;
}

function isCanonicalSnapshotWrapper(
  value: unknown
): value is GraphWorkflowSnapshot {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return (
    isGraphWorkflowDocumentShape(record["document"]) &&
    !isGraphWorkflowDocumentShape(value)
  );
}

function cloneWorkflowDocument(
  document: GraphWorkflowDocument
): GraphWorkflowDocument {
  return JSON.parse(JSON.stringify(document)) as GraphWorkflowDocument;
}

/**
 * Corrupt-date-safe sort key for the workflow serving list (SAA-93 F4): a
 * missing or non-finite `updatedAt` sorts last (key `0`) instead of throwing.
 */
function graphUpdatedAtMillis(value: Date | null | undefined): number {
  if (value === undefined || value === null) return 0;
  let time: number;
  try {
    time = value.getTime();
  } catch {
    return 0;
  }
  return Number.isFinite(time) ? time : 0;
}

/**
 * Model-backed persistence for canonical workflow documents (DECAF-50
 * §4.10): saves and reads {@link GraphWorkflowModel} rows, validating every
 * submitted document at the boundary (forbidden fields, resource limits,
 * catalogue-backed nine-stage validation) before persisting, and converting
 * previously persisted legacy snapshots to canonical documents on read.
 * Enforces per-user ownership; absent caller identities are denied on owned
 * workflows unless the explicit DECAF-48 §4.15 standalone tolerance
 * (`allowAnonymousAccess`) is set for reads (SAA-595 F3). Overwriting an
 * existing row is a write and is authorized by strict owner equality, so the
 * read tolerance never grants an overwrite (SAA-105 R3).
 *
 * @remarks The overwrite gate is a read-then-write check, so it depends on the
 * persistence adapter's contract (SAA-105 R3-b): `read` must throw
 * `NotFoundError` for an absent row, and `create` must be create-only — it must
 * reject a duplicate primary key rather than upsert. An adapter whose `create`
 * upserts (or whose `read` hides an existing row) would let a named caller
 * silently overwrite an owner-less row and bypass the owner-equality gate.
 */
@service(GraphWorkflowModel)
export class GraphWorkflowService extends ModelService<GraphWorkflowModel> {
  protected catalogue: GraphNodeCatalogue | undefined;

  constructor(catalogue?: GraphNodeCatalogue) {
    super(GraphWorkflowModel);
    this.catalogue = catalogue;
  }

  /**
   * Backend-enforced document resource limits (§4.16), resolved from the
   * {@link GraphEnvironment} (which accumulates `@decaf-ts/logging`'s
   * environment) at call time — no injectable config object.
   */
  protected get limits(): Required<GraphWorkflowDocumentLimits> {
    return {
      ...DEFAULT_GRAPH_WORKFLOW_DOCUMENT_LIMITS,
      ...(GraphEnvironment.graph.workflows.limits ?? {}),
    };
  }

  /**
   * Explicit DECAF-48 §4.15 standalone tolerance, resolved from the
   * {@link GraphEnvironment} — anonymous callers are tolerated on owned
   * workflows only when the environment opts in (SAA-595 F3).
   */
  protected get allowAnonymousAccess(): boolean {
    return GraphEnvironment.graph.workflows.allowAnonymousAccess === true;
  }

  /**
   * Validates and persists a canonical workflow document as the workflow's
   * `document` column, enforcing shape, document-id match, boundary
   * validation, and the DECAF-48 ownership tuple; creates or updates the
   * {@link GraphWorkflowModel} row accordingly.
   *
   * A fresh create stamps the caller's own owner and is unconditional. An
   * overwrite of an existing row is a write authorized by strict owner equality
   * (SAA-105 R3): a named caller cannot overwrite an owner-less workflow and
   * the `allowAnonymousAccess` read tolerance never grants an overwrite.
   *
   * @remarks Relies on the class-level adapter contract that `read` throws
   * `NotFoundError` for an absent row and `create` rejects a duplicate primary
   * key instead of upserting (SAA-105 R3-b).
   *
   * @param {string} workflowId - Workflow id from the request path.
   * @param {GraphWorkflowDocument} document - Canonical document to persist (its `id` must equal `workflowId`).
   * @param args - An optional decaf `Context` carrying the owning principal.
   * @return {Promise<GraphWorkflowModel>} The persisted workflow row.
   * @throws {ValidationError} When the payload shape or the document/path id match is invalid.
   * @throws {GraphWorkflowDocumentRejectedError} When boundary validation fails.
   */
  async saveDocument(
    workflowId: string,
    document: GraphWorkflowDocument,
    ...args: MaybeContextualArg<Context>
  ): Promise<GraphWorkflowModel> {
    const { ctx, ctxArgs } = (
      await this.logCtx(args, "saveDocument", true)
    ).for(this.saveDocument);

    if (!isGraphWorkflowDocumentShape(document)) {
      throw new ValidationError(
        "Payload is not a canonical GraphWorkflowDocument: id and name must be strings and inputs, outputs, nodes and edges must be arrays"
      );
    }
    if (document.id !== workflowId) {
      throw new ValidationError(
        `Document id '${document.id}' does not match the workflow id '${workflowId}' from the request path`
      );
    }

    const result = await this.validateDocument(document, ctx);
    if (!result.valid) {
      throw new GraphWorkflowDocumentRejectedError(result.issues);
    }

    const owner = graphWorkflowOwnerOf(ctx);

    const existing = await this.readExistingForWrite(workflowId, ctxArgs);
    // Fresh create is unconditional (the caller stamps their own owner); an
    // overwrite of an existing row is a write and requires strict owner
    // equality (SAA-105 R3).
    if (existing) {
      this.assertWriteOwnership(workflowId, existing, owner);
    }

    const now = new Date();
    if (existing) {
      existing.name = document.name;
      existing.document = cloneWorkflowDocument(document);
      existing.updatedAt = now;
      return this.update(existing, ...ctxArgs);
    }

    const model = new GraphWorkflowModel({
      workflowId,
      name: document.name,
      document: cloneWorkflowDocument(document),
      ...(owner ? { owner } : {}),
      updatedAt: now,
    });
    return this.create(model, ...ctxArgs);
  }

  /**
   * Boot-seed write of a canonical workflow document (F2 availability fix):
   * behaves exactly like {@link saveDocument} except that an ownership conflict
   * on an existing foreign-owned row is treated as a skip-and-log instead of a
   * hard failure. A durable store that already holds a user-owned row for a
   * fixture id therefore cannot fail host bootstrap, while the security posture
   * is unchanged: the foreign-owned row is never overwritten and the engine's own
   * catalogue seed still serves the fixture.
   *
   * This is the boot seeding surface only. Request-path writes MUST keep using
   * {@link saveDocument} / {@link saveSnapshot}, which stay fail-closed on a
   * foreign-owned overwrite (SAA-105 R3).
   *
   * @param {string} workflowId - Workflow id from the fixture registry.
   * @param {GraphWorkflowDocument} document - Canonical document to seed (its `id` must equal `workflowId`).
   * @param args - An optional decaf `Context` carrying the owning principal.
   * @return {Promise<GraphWorkflowModel | null>} The persisted row, or `null` when the seed was skipped because the existing row is owned by another user.
   * @throws {ValidationError} When the payload shape or the document/path id match is invalid.
   * @throws {GraphWorkflowDocumentRejectedError} When boundary validation fails.
   */
  async seedDocument(
    workflowId: string,
    document: GraphWorkflowDocument,
    ...args: MaybeContextualArg<Context>
  ): Promise<GraphWorkflowModel | null> {
    const { log, ctxArgs } = (await this.logCtx(args, "seedDocument", true)).for(
      this.seedDocument
    );
    try {
      return await this.saveDocument(workflowId, document, ...ctxArgs);
    } catch (error) {
      if (error instanceof ForbiddenError) {
        log.warn(
          `Skipping boot seed of graph workflow '${workflowId}': an existing row is owned by another user`
        );
        return null;
      }
      if (error instanceof ConflictError) {
        // Another backend process seeded the same row concurrently: saving
        // again now takes the update path.
        try {
          return await this.saveDocument(workflowId, document, ...ctxArgs);
        } catch (retry) {
          if (retry instanceof ForbiddenError || retry instanceof ConflictError) return null;
          throw retry;
        }
      }
      throw error;
    }
  }

  /**
   * Reads a workflow's canonical document, enforcing the DECAF-48 ownership
   * tuple. Legacy definition/state snapshots are no longer served.
   *
   * @param {string} workflowId - Workflow id to read.
   * @param args - An optional decaf `Context` carrying the requesting principal.
   * @return {Promise<GraphWorkflowDocument>} A clone of the stored canonical document.
   * @throws {NotFoundError} When the workflow does not exist or has no canonical document.
   */
  async getDocument(
    workflowId: string,
    ...args: MaybeContextualArg<Context>
  ): Promise<GraphWorkflowDocument> {
    const { ctx, ctxArgs } = (await this.logCtx(args, "getDocument", true)).for(
      this.getDocument
    );

    let model: GraphWorkflowModel | null;
    try {
      model = (await this.read(workflowId, ...ctxArgs)) as GraphWorkflowModel;
    } catch {
      model = null;
    }
    if (!model) {
      throw new NotFoundError(
        `No graph workflow found for workflowId '${workflowId}'`
      );
    }
    this.assertOwnership(workflowId, model, graphWorkflowOwnerOf(ctx));

    if (model.document) {
      return cloneWorkflowDocument(model.document);
    }
    throw new NotFoundError(
      `Graph workflow '${workflowId}' has no canonical document; legacy definition/state snapshots are no longer supported (DECAF-50 §4.26 R2-2)`
    );
  }

  /**
   * Lists the workflows visible to the requesting caller, newest update first.
   *
   * The collection is ownership-filtered with
   * {@link canAccessGraphResource}: owner-less system workflows stay visible to
   * everyone, a named caller sees their own plus owner-less workflows, and an
   * anonymous caller without the explicit `allowAnonymousAccess` tolerance sees
   * only owner-less workflows (SAA-595 F3). The full rows are returned so the
   * HTTP boundary can project the serving summary it exposes.
   *
   * A store failure propagates instead of being swallowed as `[]` (SAA-93 F4):
   * silently emptying the list masks an outage as "no workflows" and hides it
   * from monitoring. The sort key is computed through a corrupt-date-safe helper
   * so a bad persisted `updatedAt` cannot throw before the per-row projection
   * guard at the HTTP boundary skips that row.
   *
   * @param args - An optional decaf `Context` carrying the requesting principal.
   * @return {Promise<GraphWorkflowModel[]>} Visible workflows, newest first.
   */
  async listWorkflows(
    ...args: MaybeContextualArg<Context>
  ): Promise<GraphWorkflowModel[]> {
    const { ctx, ctxArgs } = (
      await this.logCtx(args, "listWorkflows", true)
    ).for(this.listWorkflows);

    const models = (await this.listBy(
      "workflowId",
      OrderDirection.ASC,
      ...ctxArgs
    )) as GraphWorkflowModel[];

    const owner = graphWorkflowOwnerOf(ctx);
    return models
      .filter((model) =>
        canAccessGraphResource(model, owner, {
          allowAnonymousAccess: this.allowAnonymousAccess,
        })
      )
      .sort(
        (a, b) =>
          graphUpdatedAtMillis(b.updatedAt) -
          graphUpdatedAtMillis(a.updatedAt)
      );
  }

  /**
   * Asserts that the workflow exists and is visible to the requesting caller,
   * returning the persisted row. Foreign owners surface as a `ForbiddenError`;
   * unknown workflows as a `NotFoundError` (the read path's own contract).
   *
   * @param {string} workflowId - Workflow id to check.
   * @param args - An optional decaf `Context` carrying the requesting principal.
   * @return {Promise<GraphWorkflowModel>} The accessible workflow row.
   * @throws {NotFoundError} When the workflow does not exist.
   * @throws {ForbiddenError} When the workflow is owned by another user.
   */
  async assertAccess(
    workflowId: string,
    ...args: MaybeContextualArg<Context>
  ): Promise<GraphWorkflowModel> {
    const { ctx, ctxArgs } = (
      await this.logCtx(args, "assertAccess", true)
    ).for(this.assertAccess);

    let model: GraphWorkflowModel | null;
    try {
      model = (await this.read(workflowId, ...ctxArgs)) as GraphWorkflowModel;
    } catch {
      model = null;
    }
    if (!model) {
      throw new NotFoundError(
        `No graph workflow found for workflowId '${workflowId}'`
      );
    }
    this.assertOwnership(workflowId, model, graphWorkflowOwnerOf(ctx));
    return model;
  }

  /**
   * Runs the nine-stage boundary validation gate over a canonical document
   * without persisting anything.
   *
   * @param {GraphWorkflowDocument} document - Document to validate.
   * @param args - An optional decaf `Context` forwarded to validation.
   * @return {Promise<GraphWorkflowValidationResult>} Structured validation result (never throws for invalid documents).
   */
  async validateDocument(
    document: GraphWorkflowDocument,
    ...args: MaybeContextualArg<Context>
  ): Promise<GraphWorkflowValidationResult> {
    const { ctx } = (await this.logCtx(args, "validateDocument", true)).for(
      this.validateDocument
    );
    return await validateGraphWorkflowDocumentAtBoundary(
      document,
      {
        limits: this.limits,
        ...(this.catalogue ? { catalogue: this.catalogue } : {}),
      },
      ctx
    );
  }

  /**
   * Persists a DECAF-50 §4.18 legacy-transition snapshot, which must be a
   * JSON-safe canonical wrapper (`{ document, editor?, metadata? }`),
   * enforcing the DECAF-48 ownership tuple and mirroring the wrapper's
   * document onto the row's canonical columns.
   *
   * A fresh create is unconditional; an overwrite of an existing row is a write
   * authorized by strict owner equality (SAA-105 R3) — see
   * {@link saveDocument}.
   *
   * @remarks Relies on the class-level adapter contract that `read` throws
   * `NotFoundError` for an absent row and `create` rejects a duplicate primary
   * key instead of upserting (SAA-105 R3-b).
   *
   * @param {string} workflowId - Workflow id from the request path.
   * @param {Record<string, unknown>} snapshot - JSON-safe canonical snapshot wrapper.
   * @param args - An optional decaf `Context` carrying the owning principal.
   * @return {Promise<GraphWorkflowModel>} The persisted workflow row.
   * @throws {ValidationError} When the payload is not JSON-safe or is not a canonical snapshot wrapper.
   */
  async saveSnapshot(
    workflowId: string,
    snapshot: Record<string, unknown>,
    ...args: MaybeContextualArg<Context>
  ): Promise<GraphWorkflowModel> {
    const { ctx, ctxArgs } = (
      await this.logCtx(args, "saveSnapshot", true)
    ).for(this.saveSnapshot);

    if (!isGraphJsonSafeValue(snapshot)) {
      throw new ValidationError(
        "Workflow snapshot payload must be JSON-safe: functions, class instances, undefined, NaN/Infinity, symbol keys and unsafe prototype keys (__proto__/prototype/constructor) are rejected"
      );
    }

    if (!isCanonicalSnapshotWrapper(snapshot)) {
      throw new ValidationError(
        "Workflow snapshots must wrap a canonical GraphWorkflowDocument ({ document, editor?, metadata? }): legacy definition/state snapshots are no longer accepted; save canonical documents via PUT /graph/workflows/{workflowId}"
      );
    }

    const owner = graphWorkflowOwnerOf(ctx);

    const existing = await this.readExistingForWrite(workflowId, ctxArgs);
    // Fresh create is unconditional (the caller stamps their own owner); an
    // overwrite of an existing row is a write and requires strict owner
    // equality (SAA-105 R3).
    if (existing) {
      this.assertWriteOwnership(workflowId, existing, owner);
    }

    const now = new Date();
    if (existing) {
      existing.snapshot = snapshot;
      await this.applyCanonicalWrapper(existing, snapshot, ctx);
      existing.updatedAt = now;
      return this.update(existing, ...ctxArgs);
    }

    const model = new GraphWorkflowModel({
      workflowId,
      snapshot,
      ...(owner ? { owner } : {}),
      updatedAt: now,
    });
    await this.applyCanonicalWrapper(model, snapshot, ctx);
    return this.create(model, ...ctxArgs);
  }

  /**
   * Reads a workflow row (legacy-transition snapshot access), enforcing the
   * DECAF-48 ownership tuple.
   *
   * @param {string} workflowId - Workflow id to read.
   * @param args - An optional decaf `Context` carrying the requesting principal.
   * @return {Promise<GraphWorkflowModel | null>} The workflow row, or `null` when it does not exist or ownership fails.
   */
  async loadSnapshot(
    workflowId: string,
    ...args: MaybeContextualArg<Context>
  ): Promise<GraphWorkflowModel | null> {
    const { ctx, ctxArgs } = (
      await this.logCtx(args, "loadSnapshot", true)
    ).for(this.loadSnapshot);
    try {
      const model = (await this.read(
        workflowId,
        ...ctxArgs
      )) as GraphWorkflowModel;
      this.assertOwnership(workflowId, model, graphWorkflowOwnerOf(ctx));
      return model;
    } catch {
      return null;
    }
  }

  /**
   * Existence probe for the owner-equality overwrite gate (SAA-105 R3-a): only a
   * genuine absence (`NotFoundError`) resolves to `null`; every other read
   * failure propagates so a transient store fault is never mistaken for absence
   * and downgraded into an unconditional create.
   */
  private async readExistingForWrite(
    workflowId: string,
    ctxArgs: ContextualArgs<Context>
  ): Promise<GraphWorkflowModel | null> {
    try {
      return (await this.read(workflowId, ...ctxArgs)) as GraphWorkflowModel;
    } catch (error) {
      if (error instanceof NotFoundError) return null;
      throw error;
    }
  }

  /**
   * Read-visibility guard for a persisted workflow record via the centralized
   * {@link assertGraphResourceOwnership} check, honouring this service's
   * configured `allowAnonymousAccess` tolerance (SAA-595 F3).
   */
  private assertOwnership(
    workflowId: string,
    model: GraphWorkflowModel | null | undefined,
    user: string | undefined
  ): void {
    assertGraphResourceOwnership(model ?? null, user ?? null, {
      allowAnonymousAccess: this.allowAnonymousAccess,
      resourceKind: "Graph workflow",
      resourceId: workflowId,
    });
  }

  /**
   * Write-path guard for an existing workflow record via the centralized
   * {@link assertGraphResourceWriteOwnership} check: strict owner equality,
   * never the read tolerance (SAA-105 R3). Only applied to overwrites; fresh
   * creates are unconditional.
   */
  private assertWriteOwnership(
    workflowId: string,
    model: GraphWorkflowModel | null | undefined,
    user: string | undefined
  ): void {
    assertGraphResourceWriteOwnership(model ?? null, user ?? null, {
      resourceKind: "Graph workflow",
      resourceId: workflowId,
    });
  }

  private async applyCanonicalWrapper(
    model: GraphWorkflowModel,
    snapshot: Record<string, unknown>,
    ctx: Context
  ): Promise<void> {
    if (!isCanonicalSnapshotWrapper(snapshot)) return;
    if (snapshot.document.id !== model.workflowId) {
      throw new ValidationError(
        `Document id '${snapshot.document.id}' does not match the workflow id '${model.workflowId}' from the request path`
      );
    }
    const result = await validateGraphWorkflowDocumentAtBoundary(
      snapshot.document,
      {
        limits: this.limits,
        ...(this.catalogue ? { catalogue: this.catalogue } : {}),
      },
      ctx
    );
    if (!result.valid) {
      throw new GraphWorkflowDocumentRejectedError(result.issues);
    }
    model.document = cloneWorkflowDocument(snapshot.document);
    model.name = snapshot.document.name;
  }
}
