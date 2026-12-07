/**
 * @module as-graph/errors/GraphCycleError
 * @summary Error thrown when a workflow contains an unsupported cycle.
 * @description Ordinary (non-loop) workflow graphs must be acyclic. This error is raised when the planner detects a cycle and maps to `422` as a validation failure (report 08 §2.2).
 */
import { ValidationError } from "@decaf-ts/db-decorators";

/**
 * Thrown when a graph workflow contains an unsupported cycle.
 */
export class GraphCycleError extends ValidationError {
  /** Unchanged graph error code. */
  readonly graphCode = "GRAPH_CYCLE_ERROR";
  /** Optional structured details (cycle nodes/edges). */
  readonly details?: unknown;

  constructor(messageOrDetails?: unknown, details?: unknown) {
    const message =
      typeof messageOrDetails === "string"
        ? messageOrDetails
        : "Graph workflow contains an unsupported cycle";
    super(message);
    this.name = GraphCycleError.name;
    this.details =
      typeof messageOrDetails === "string" ? details : messageOrDetails;
  }
}
