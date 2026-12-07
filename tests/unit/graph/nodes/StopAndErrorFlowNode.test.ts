/**
 * @module as-graph/tests/unit/graph/nodes/StopAndErrorFlowNode.test
 * @summary Unit tests for the `core.flow.stopAndError` node's instance
 * `execute` (P4-01 / SAA-2849).
 * @description The node never returns: it always throws a typed
 * {@link GraphExecutionError} carrying the configured message, the
 * `GRAPH_STOP_AND_ERROR` code, and an optional `errorType` in its details. These
 * cases drive the production instance-execute contract directly.
 */
import { describe, it, expect } from "@jest/globals";
import {
  GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND,
  GRAPH_STOP_AND_ERROR_CODE,
  StopAndErrorFlowNode,
} from "../../../../src/node";
import { GraphExecutionError } from "../../../../src/engine/errors/GraphExecutionError";
import { executeNode, nodeExecutionRequest } from "../engine-fixtures";
import { buildNodeContext } from "./node-test-utils";

/** Captures the synchronous throw from the node's execute. */
function captureThrow(fn: () => unknown): GraphExecutionError {
  try {
    fn();
  } catch (error) {
    return error as GraphExecutionError;
  }
  throw new Error("expected the node to throw");
}

describe("StopAndErrorFlowNode", () => {
  describe("manifest", () => {
    it("publishes the core.flow.stopAndError kind with no output ports", () => {
      const manifest =
        GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND["core.flow.stopAndError"];
      expect(manifest.kind).toBe("core.flow.stopAndError");
      expect(manifest.outputs).toEqual([]);
      expect(manifest.inputs.map((port) => port.id)).toEqual(
        expect.arrayContaining(["value", "message", "errorType"])
      );
    });
  });

  describe("execute", () => {
    it("throws a typed GraphExecutionError with the GRAPH_STOP_AND_ERROR code", () => {
      const context = buildNodeContext("core.flow.stopAndError");
      const error = captureThrow(() =>
        executeNode(
          StopAndErrorFlowNode,
          nodeExecutionRequest({}),
          context
        )
      );

      expect(error).toBeInstanceOf(GraphExecutionError);
      expect(error.graphCode).toBe(GRAPH_STOP_AND_ERROR_CODE);
    });

    it("uses the default message when none is configured", () => {
      const context = buildNodeContext("core.flow.stopAndError");
      const error = captureThrow(() =>
        executeNode(StopAndErrorFlowNode, nodeExecutionRequest({}), context)
      );

      expect(error.message).toContain(
        "Workflow stopped by a stop-and-error node"
      );
      expect(error.details).toEqual({ nodeId: "TestNode" });
    });

    it("uses the configured message and carries errorType in the details", () => {
      const context = buildNodeContext("core.flow.stopAndError", {
        parameters: { message: "Halting the workflow", errorType: "fatal" },
      });
      const error = captureThrow(() =>
        executeNode(StopAndErrorFlowNode, nodeExecutionRequest({}), context)
      );

      expect(error.message).toContain("Halting the workflow");
      expect(error.graphCode).toBe(GRAPH_STOP_AND_ERROR_CODE);
      expect(error.details).toEqual({
        nodeId: "TestNode",
        errorType: "fatal",
      });
    });

    it("falls back to the default message when the configured one is blank", () => {
      const context = buildNodeContext("core.flow.stopAndError", {
        parameters: { message: "   " },
      });
      const error = captureThrow(() =>
        executeNode(StopAndErrorFlowNode, nodeExecutionRequest({}), context)
      );

      expect(error.message).toContain(
        "Workflow stopped by a stop-and-error node"
      );
    });
  });
});
