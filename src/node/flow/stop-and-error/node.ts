/**
 * @module as-graph/nodes/flow/stop-and-error
 * @summary Stop-and-error flow-control node declaration.
 * @description `core.flow.stopAndError` intentionally fails the run with a typed
 * {@link GraphExecutionError}. Unlike `core.flow.errorBoundary`, which catches a
 * failure, this node terminates the current workflow as a failure. The local
 * interpreter records the node as `FAILED` and maps the run to `FAILED`; the
 * Mastra driver reports the translated step as failed and finishes the workflow
 * as `FAILED`, so the terminal state is identical on every driver.
 */
import { model } from "@decaf-ts/decorator-validation";
import { uielement } from "@decaf-ts/ui-decorators";
import { input, node } from "../../../shared/graph";
import { GraphNode } from "../../base";
import type { GraphExecutionContext } from "../../../engine/execution/GraphExecutionContext";
import type {
  GraphExecutionValues,
  GraphNodeExecutionRequest,
} from "../../../engine/types";
import { GraphExecutionError } from "../../../engine/errors/GraphExecutionError";

/** Inputs accepted by the stop-and-error node. */
export type StopAndErrorFlowInput = Record<string, unknown>;

/** Error code every stop-and-error failure is reported with. */
export const GRAPH_STOP_AND_ERROR_CODE = "GRAPH_STOP_AND_ERROR";

/**
 * Stop-and-error flow-control node: fails the run with a typed error.
 */
@node("core.flow.stopAndError", {
  kind: "core.flow.stopAndError",
  category: "Flow Control",
  color: "#ef4444",
  icon: "ti-hand-stop",
  width: 96,
  height: 96,
  labels: ["flow", "stop", "error", "fail"],
  metadata: {
    title: "graph.node.flow_control.stop_and_error.name",
    description:
      "graph.node.flow_control.stop_and_error.description",
  },
})
@model()
export class StopAndErrorFlowNode extends GraphNode<StopAndErrorFlowInput, void> {
  /**
   * Always throws a typed {@link GraphExecutionError} carrying the configured
   * message. Never returns, so the node has no output branch; the run's terminal
   * status is `FAILED` on the local and Mastra drivers alike.
   *
   * @param {GraphNodeExecutionRequest<StopAndErrorFlowInput>} request - Execution request carrying the optional `value` input.
   * @param {GraphExecutionContext} _context - Execution context (unused).
   * @return {GraphExecutionValues} Never returns; always throws.
   * @throws {GraphExecutionError} With code `GRAPH_STOP_AND_ERROR` and the configured message.
   */
  override execute(
    request: GraphNodeExecutionRequest<StopAndErrorFlowInput>,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    _context: GraphExecutionContext
  ): GraphExecutionValues {
    const message =
      typeof this.message === "string" && this.message.trim() !== ""
        ? this.message
        : "Workflow stopped by a stop-and-error node";
    throw new GraphExecutionError(message, GRAPH_STOP_AND_ERROR_CODE, {
      nodeId: request.nodeId,
      ...(typeof this.errorType === "string" && this.errorType.trim() !== ""
        ? { errorType: this.errorType }
        : {}),
    });
  }

  /** Value forwarded into the error for diagnostics (never required). */
  @input({ handle: "value" })
  value?: unknown;

  /** Human-facing failure message reported in the run's error payload. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.flow_control.stop_and_error.fields.message.label",
    placeholder:
      "graph.node.flow_control.stop_and_error.fields.message.placeholder",
    type: "textarea",
  })
  @input({ handle: "message", userControlled: true })
  message?: string;

  /** Optional error-type label carried in the error details. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.flow_control.stop_and_error.fields.errorType.label",
    type: "text",
  })
  @input({ handle: "errorType", userControlled: true })
  errorType?: string;
}
