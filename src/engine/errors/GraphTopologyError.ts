/**
 * @module as-graph/errors/GraphTopologyError
 * @summary Error thrown when workflow topology is invalid.
 * @description Raised by the relation resolver or planner when an endpoint is unknown or ambiguous. Maps to `422` as a validation failure (report 08 §2.2).
 */
import { ValidationError } from "@decaf-ts/db-decorators";

/**
 * Thrown when workflow topology is invalid.
 */
export class GraphTopologyError extends ValidationError {
  /** Unchanged graph error code. */
  readonly graphCode = "GRAPH_TOPOLOGY_ERROR";
  /** Optional structured details. */
  readonly details?: unknown;

  constructor(message: string, details?: unknown) {
    super(message);
    this.name = GraphTopologyError.name;
    this.details = details;
  }
}
