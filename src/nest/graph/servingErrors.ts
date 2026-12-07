/**
 * @module as-graph/nest/graph/servingErrors
 * @summary Server-side error logging for the graph serving controllers.
 * @description Centralizes the server-side handling of an *unmapped*
 * (non-Decaf, non-`HttpException`) failure reaching the graph serving
 * controllers' catch-all error mappers. The client receives a constant generic
 * `500` body ({@link GRAPH_SERVING_INTERNAL_ERROR_MESSAGE}); the underlying
 * error message and stack plus the request correlation ids (`runId` /
 * `workflowId`) are logged server-side only, so adapter internals (connection
 * strings, credentials, table/column names, driver text) never reach the client.
 */
import { Logging } from "@decaf-ts/logging";

import { GraphExecutionError } from "../../engine/errors/GraphExecutionError";
import { graphErrorSpec } from "../../engine/errors/GraphErrorRegistry";

/** Generic fallback code whose message is never a stable client contract. */
const GRAPH_GENERIC_FALLBACK_CODE = "GRAPH_EXECUTION_ERROR";

/**
 * Constant generic `500` body served for any unmapped graph serving failure.
 * Deliberately static: no dynamic content, no `e.message`, no `String(e)`.
 */
export const GRAPH_SERVING_INTERNAL_ERROR_MESSAGE = "Internal server error";

/** Minimal shape of a typed graph error at the HTTP boundary. */
export interface GraphServingTypedError {
  /** Unchanged `GRAPH_*` code. */
  graphCode: string;
  /** Decaf HTTP status carried on the error (400–599). */
  code?: number;
  /** Human-readable message. */
  message: string;
}

/**
 * Narrows a thrown value to a **registered, non-control-signal, non-fallback**
 * typed graph error. `GraphExecutionError`'s `Symbol.hasInstance` matches any
 * value carrying a string `graphCode`, so the registry is consulted as well:
 * an unregistered code, a documented control-flow signal (`GRAPH_BREAK_SIGNAL`)
 * or the generic `GRAPH_EXECUTION_ERROR` fallback must take the constant
 * generic `500` path instead of serving its raw message (SAA-116 / SAA-2607).
 */
export function isGraphServingError(
  e: unknown
): e is Error & GraphServingTypedError {
  if (!(e instanceof GraphExecutionError)) return false;
  const graphCode = (e as { graphCode?: unknown }).graphCode;
  if (typeof graphCode !== "string" || graphCode === GRAPH_GENERIC_FALLBACK_CODE) {
    return false;
  }
  const spec = graphErrorSpec(graphCode);
  return spec !== undefined && spec.controlSignal !== true;
}

/**
 * Returns the HTTP status registered for a typed graph error, or `undefined`
 * when the value is not a graph error. Unknown/non-numeric statuses fall back to
 * `500` so a malformed class can never answer with a non-HTTP code.
 */
export function graphErrorHttpStatus(e: unknown): number | undefined {
  if (!isGraphServingError(e)) return undefined;
  const status = (e as { code?: unknown }).code;
  return typeof status === "number" && status >= 400 && status <= 599
    ? status
    : 500;
}

/**
 * Safe HTTP body for a typed graph error: the unchanged `graphCode` and the
 * error message. Raw `details` are deliberately **not** serialised (they may
 * carry provider internals; the SAA-116 non-leakage contract pins this).
 */
export function graphErrorHttpBody(
  e: unknown
): { message: string; code?: string } {
  if (isGraphServingError(e)) {
    return { message: e.message, code: e.graphCode };
  }
  return { message: GRAPH_SERVING_INTERNAL_ERROR_MESSAGE };
}

/** Logger context for the run lifecycle controller's server-side error log. */
export type GraphServingErrorLoggerContext =
  | "GraphRunController"
  | "GraphWorkflowController"
  | "GraphEngineController";

/**
 * Request/run correlation fields attached to a server-side graph serving error
 * log. Only ids the server already resolved are included; the fields are never
 * served to the client.
 */
export interface GraphServingErrorCorrelation {
  /** Run id, when the failing operation was scoped to a run. */
  runId?: string;
  /** Workflow id, when the failing operation was scoped to a workflow. */
  workflowId?: string;
  /** Engine id, when the failing operation was scoped to an engine. */
  engineId?: string;
}

/**
 * Logs an unmapped graph serving failure server-side, with the request
 * correlation ids and the underlying error message/stack. The client receives the
 * constant generic {@link GRAPH_SERVING_INTERNAL_ERROR_MESSAGE} instead; this log
 * is the only place the underlying error detail is surfaced.
 *
 * The correlation ids are serialized directly into the log message (via
 * `JSON.stringify`) rather than relying solely on the logger's `meta` channel. The
 * default RAW log pattern has no `{meta}` placeholder, so a `meta`-only
 * correlation would never render under default text logging; inlining it keeps the
 * ids visible under any renderer, and JSON escaping preserves the no-log-injection
 * property.
 *
 * The whole body is guarded so a hostile thrown value (e.g. a throwing `toString`
 * on the caught value) or a logging-infrastructure failure can never make this
 * mapper throw; failures are swallowed because Nest's default handler still answers
 * the constant generic `500` fail-securely.
 *
 * @param {GraphServingErrorLoggerContext} context - Logger context for the controller handling the failure.
 * @param {unknown} e - The caught error that was not mapped to a specific HTTP status.
 * @param {GraphServingErrorCorrelation} correlation - Request correlation ids, when known.
 * @return {void}
 */
export function logUnmappedGraphServingError(
  context: GraphServingErrorLoggerContext,
  e: unknown,
  correlation: GraphServingErrorCorrelation = {}
): void {
  try {
    const error = e instanceof Error ? e : new Error(String(e));
    const meta: Record<string, unknown> = {};
    if (correlation.runId !== undefined) meta.runId = correlation.runId;
    if (correlation.workflowId !== undefined) {
      meta.workflowId = correlation.workflowId;
    }
    if (correlation.engineId !== undefined) {
      meta.engineId = correlation.engineId;
    }
    const message = Object.keys(meta).length
      ? `Graph request failed with an unmapped error ${JSON.stringify(meta)}`
      : "Graph request failed with an unmapped error";
    Logging.for(context).error(message, error, meta);
  } catch {
    // Never let the mapper itself throw: a hostile thrown value or a logging
    // failure must not escalate past the constant generic 500 response.
  }
}
