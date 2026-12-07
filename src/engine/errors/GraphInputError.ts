/**
 * @module as-graph/errors/GraphInputError
 * @summary Error thrown when workflow or node inputs are invalid.
 * @description Raised by the value validator when required inputs are missing or fail schema validation. Maps to `422` as a validation failure (report 08 §2.2).
 */
import { ValidationError } from "@decaf-ts/db-decorators";

/**
 * Thrown when workflow or node inputs are invalid.
 */
export class GraphInputError extends ValidationError {
  /** Unchanged graph error code. */
  readonly graphCode = "GRAPH_INPUT_ERROR";
  /** Optional structured details. */
  readonly details?: unknown;

  constructor(message: string, details?: unknown) {
    super(message);
    this.name = GraphInputError.name;
    this.details = details;
  }
}
