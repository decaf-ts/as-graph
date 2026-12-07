/**
 * @module as-graph/errors/GraphStoreError
 * @summary Error thrown when a value store operation fails.
 * @description Raised by the value store or adapter when reading, writing, or deleting cached values fails. Stays an `InternalError` (`500`) as an infrastructure invariant (report 08 §2.2).
 */
import { InternalError } from "@decaf-ts/db-decorators";

/**
 * Thrown when a value store operation fails.
 */
export class GraphStoreError extends InternalError {
  /** Unchanged graph error code. */
  readonly graphCode = "GRAPH_STORE_ERROR";
  /** Optional structured details. */
  readonly details?: unknown;

  constructor(message: string, details?: unknown) {
    super(message, GraphStoreError.name, 500);
    this.details = details;
  }
}
