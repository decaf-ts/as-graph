/**
 * @module as-graph/errors/GraphPinningError
 * @summary Error thrown when a pinning operation fails.
 * @description Raised when a node cannot be pinned, e.g. because an upstream dependency is not pinnable. Pinning is all-or-nothing, so this maps to `409` as a conflict (report 08 §2.2).
 */
import { ConflictError } from "@decaf-ts/db-decorators";

/**
 * Thrown when a pinning operation fails.
 */
export class GraphPinningError extends ConflictError {
  /** Unchanged graph error code. */
  readonly graphCode = "GRAPH_PINNING_ERROR";
  /** Optional structured details. */
  readonly details?: unknown;

  constructor(message: string, details?: unknown) {
    super(message);
    this.name = GraphPinningError.name;
    this.details = details;
  }
}
