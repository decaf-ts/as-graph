/**
 * @module as-graph/errors/GraphWorkflowErrors
 * @summary Workflow-document validation errors raised before persistence.
 * @description Carries structured {@link GraphValidationIssue}s so HTTP
 * transports can surface rejected workflow documents without re-validating.
 */
import { ValidationError } from "@decaf-ts/db-decorators";
import type { GraphValidationIssue } from "../validation/GraphValidationIssue";

/**
 * Raised when a submitted workflow document fails boundary validation and
 * must not be persisted (DECAF-50 §4.10). Carries the structured issues so
 * HTTP transports can surface them without re-running validation. Maps to
 * `422` as a validation failure (report 08 §2.2).
 *
 * @class GraphWorkflowDocumentRejectedError
 */
export class GraphWorkflowDocumentRejectedError extends ValidationError {
  /** Unchanged graph error code. */
  readonly graphCode = "GRAPH_WORKFLOW_DOCUMENT_REJECTED";
  /** Structured validation issues that caused the rejection. */
  readonly issues: GraphValidationIssue[];

  constructor(issues: GraphValidationIssue[] = []) {
    const list = Array.isArray(issues) ? issues : [];
    super(
      `Graph workflow document rejected with ${list.length} issue(s): ${list
        .map((i) => `${i.code} at ${i.path} (${i.message})`)
        .join("; ")}`
    );
    this.name = GraphWorkflowDocumentRejectedError.name;
    this.issues = list;
  }
}
