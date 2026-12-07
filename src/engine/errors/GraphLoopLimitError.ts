/**
 * @module as-graph/errors/GraphLoopLimitError
 * @summary Error thrown when a loop exceeds its maximum iterations.
 * @description Raised by loop executors when the iteration count reaches the configured safety limit. Maps to `422` as a validation failure (report 08 §2.2).
 */
import { ValidationError } from "@decaf-ts/db-decorators";

/**
 * Thrown when a loop exceeds its maximum iterations.
 */
export class GraphLoopLimitError extends ValidationError {
  /** Unchanged graph error code. */
  readonly graphCode = "GRAPH_LOOP_LIMIT_ERROR";
  /** Optional structured details. */
  readonly details?: unknown;

  constructor(message: string, details?: unknown) {
    super(message);
    this.name = GraphLoopLimitError.name;
    this.details = details;
  }
}
