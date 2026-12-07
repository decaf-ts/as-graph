/**
 * @module as-graph/errors/GraphRunCancelledError
 * @summary Error thrown when a graph run is cancelled before completion.
 * @description Cancellation is a state conflict, not an internal failure: this
 * class extends `ConflictError` (`409`) so HTTP/API clients can distinguish it
 * from a `500`. The run id is carried both in the message and in `details`.
 */
import { ConflictError } from "@decaf-ts/db-decorators";

/**
 * Thrown when a graph run is cancelled: carries the run id under the
 * `GRAPH_RUN_CANCELLED` code so run lifecycle bookkeeping can distinguish
 * cancellation from failure.
 */
export class GraphRunCancelledError extends ConflictError {
  /** Unchanged graph error code. */
  readonly graphCode = "GRAPH_RUN_CANCELLED";
  /** Optional structured details (typically `{ runId }`). */
  readonly details?: unknown;

  constructor(runIdOrMessage: string, details?: unknown) {
    const rawDetails =
      details ??
      (runIdOrMessage.startsWith("Graph run '")
        ? undefined
        : { runId: runIdOrMessage });
    const message = runIdOrMessage.startsWith("Graph run '")
      ? runIdOrMessage
      : `Graph run '${runIdOrMessage}' was cancelled`;
    super(message);
    this.name = GraphRunCancelledError.name;
    this.details = rawDetails ?? details;
  }
}
