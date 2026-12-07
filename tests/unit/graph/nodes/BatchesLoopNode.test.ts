/**
 * @module as-graph/tests/unit/graph/nodes/BatchesLoopNode.test
 * @summary Unit tests for the `core.loop.batches` split-in-batches loop node's
 * instance `execute` (P4-01 / SAA-2849).
 * @description Drives the node class through the same instance-execute contract
 * the built-in registration uses, with a fake nested engine that echoes each
 * batch on the body `result` port. Covers slicing, the terminal `done` branch,
 * state carry, break early-stop, input validation and the iteration ceiling.
 */
import { describe, it, expect } from "@jest/globals";
import {
  GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND,
  GraphBatchesLoopNode,
} from "../../../../src/node";
import type { GraphWorkflowDocument } from "../../../../src/shared/graph";
import { GraphBreakSignal } from "../../../../src/engine/errors/GraphBreakSignal";
import { GraphInputError } from "../../../../src/engine/errors/GraphInputError";
import { GraphLoopLimitError } from "../../../../src/engine/errors/GraphLoopLimitError";
import { GraphExecutionContext } from "../../../../src/engine/execution/GraphExecutionContext";
import type { GraphExecutionEngine } from "../../../../src/engine/execution/GraphExecutionEngine";
import { executeNode, nodeExecutionRequest } from "../engine-fixtures";
import { buildNodeContext, loopEngine } from "./node-test-utils";

/** Minimal canonical loop-body document (the fake engine ignores its content). */
function bodyDocument(): GraphWorkflowDocument {
  return {
    id: "batches-body",
    name: "batches-body",
    inputs: [{ id: "batch" }],
    outputs: [{ id: "result" }],
    nodes: [],
    edges: [],
  };
}

/** Builds a context whose node carries the loop body and optional parameters. */
function buildContext(
  engine: GraphExecutionEngine,
  parameters: Record<string, unknown> = {},
  maxIterations?: number
): GraphExecutionContext {
  return buildNodeContext("core.loop.batches", {
    parameters,
    loop: {
      body: bodyDocument(),
      ...(maxIterations !== undefined ? { maxIterations } : {}),
    },
    engine,
  });
}

describe("GraphBatchesLoopNode", () => {
  describe("manifest", () => {
    it("publishes the core.loop.batches kind", () => {
      const manifest = GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND["core.loop.batches"];
      expect(manifest.kind).toBe("core.loop.batches");
    });

    it("declares the batch body-entry port and the terminal done branch", () => {
      const manifest = GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND["core.loop.batches"];
      expect(manifest.outputs.map((port) => port.id)).toEqual(
        expect.arrayContaining([
          "batch",
          "done",
          "results",
          "completed",
          "iterations",
          "broken",
        ])
      );
      const entry = manifest.outputs.find((port) => port.id === "batch");
      expect(entry?.metadata).toEqual({ loopBody: "entry" });
      const exit = (manifest.connections ?? []).find(
        (port) => port.id === "loop"
      );
      expect(exit?.metadata).toEqual({ loopBody: "exit" });
    });
  });

  describe("execute", () => {
    it("slices [1..5] into [[1,2],[3,4],[5]] and emits the done object", async () => {
      const engine = loopEngine((inputs) => ({ result: inputs.batch }));
      const context = buildContext(engine);
      const out = await executeNode(
        GraphBatchesLoopNode,
        nodeExecutionRequest({ items: [1, 2, 3, 4, 5], batchSize: 2 }),
        context
      );

      expect(out.results).toEqual([[1, 2], [3, 4], [5]]);
      expect(out.completed).toEqual([[1, 2], [3, 4], [5]]);
      expect(out.iterations).toBe(3);
      expect(out.broken).toBe(false);
      expect(out.done).toEqual({
        results: [[1, 2], [3, 4], [5]],
        completed: [[1, 2], [3, 4], [5]],
        iterations: 3,
        broken: false,
      });
    });

    it("collects the configured body result port", async () => {
      const engine = loopEngine((inputs) => ({ out: inputs.batch }));
      const context = buildContext(engine, { resultPort: "out" });
      const out = await executeNode(
        GraphBatchesLoopNode,
        nodeExecutionRequest({ items: ["a", "b", "c"], batchSize: 2 }),
        context
      );

      expect(out.results).toEqual([["a", "b"], ["c"]]);
    });

    it("carries state from one batch to the next and reports the final state", async () => {
      const seen: unknown[] = [];
      const engine = loopEngine((inputs) => {
        seen.push(inputs.state);
        const next = Number(inputs.state ?? 0) + 1;
        return { result: inputs.batch, state: next };
      });
      const context = buildContext(engine, {
        itemPort: "batch",
        resultPort: "result",
        statePort: "state",
      });
      const out = await executeNode(
        GraphBatchesLoopNode,
        nodeExecutionRequest({ items: [1, 2, 3], batchSize: 1 }),
        context
      );

      expect(seen).toEqual([undefined, 1, 2]);
      expect(out.state).toBe(3);
      expect(out.done).toMatchObject({ state: 3, iterations: 3 });
    });

    it("stops early when a body throws a GraphBreakSignal", async () => {
      const engine = loopEngine((inputs) => {
        if (inputs.index === 1) throw new GraphBreakSignal("stopped");
        return { result: inputs.batch };
      });
      const context = buildContext(engine);
      const out = await executeNode(
        GraphBatchesLoopNode,
        nodeExecutionRequest({ items: [1, 2, 3, 4], batchSize: 1 }),
        context
      );

      expect(out.broken).toBe(true);
      expect(out.results).toEqual([[1], "stopped"]);
      expect(out.iterations).toBe(2);
      expect(out.done).toMatchObject({ broken: true, iterations: 2 });
    });

    it("rejects non-array items with GraphInputError", async () => {
      const engine = loopEngine(() => ({ result: [] }));
      const context = buildContext(engine);
      await expect(
        executeNode(
          GraphBatchesLoopNode,
          nodeExecutionRequest({ items: "not-an-array" }),
          context
        )
      ).rejects.toBeInstanceOf(GraphInputError);
    });

    it("throws GraphLoopLimitError when the batch count exceeds maxIterations", async () => {
      const engine = loopEngine((inputs) => ({ result: inputs.batch }));
      const context = buildContext(engine, { maxIterations: 2 });
      await expect(
        executeNode(
          GraphBatchesLoopNode,
          nodeExecutionRequest({ items: [1, 2, 3, 4, 5], batchSize: 2 }),
          context
        )
      ).rejects.toBeInstanceOf(GraphLoopLimitError);
    });

    it("normalises an invalid batchSize to 1", async () => {
      const engine = loopEngine((inputs) => ({ result: inputs.batch }));
      const context = buildContext(engine);
      const out = await executeNode(
        GraphBatchesLoopNode,
        nodeExecutionRequest({ items: [1, 2, 3], batchSize: 0 }),
        context
      );

      expect(out.results).toEqual([[1], [2], [3]]);
      expect(out.iterations).toBe(3);
    });

    it("fails with a typed error when the context has no engine", async () => {
      const context = buildContext(undefined as unknown as GraphExecutionEngine);
      await expect(
        executeNode(
          GraphBatchesLoopNode,
          nodeExecutionRequest({ items: [1] }),
          context
        )
      ).rejects.toMatchObject({ graphCode: "GRAPH_ENGINE_NOT_AVAILABLE" });
    });
  });
});
