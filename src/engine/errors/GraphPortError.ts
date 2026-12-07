/**
 * @module as-graph/errors/GraphPortError
 * @summary Error thrown when a port reference is invalid.
 * @description Raised by the relation resolver or validator when a referenced port is missing or unknown. Maps to `422` as a validation failure (report 08 §2.2).
 */
import { ValidationError } from "@decaf-ts/db-decorators";

/**
 * Thrown when a port reference is invalid.
 */
export class GraphPortError extends ValidationError {
  /** Unchanged graph error code. */
  readonly graphCode = "GRAPH_PORT_ERROR";
  /** Optional structured details. */
  readonly details?: unknown;

  constructor(message: string, details?: unknown) {
    super(message);
    this.name = GraphPortError.name;
    this.details = details;
  }
}
