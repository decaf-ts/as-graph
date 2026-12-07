/**
 * @module as-graph/tests/unit/graph/GraphBreakSignalCompatibility.test
 * @summary SAA-2590 / report 08 §2.4 control-signal compatibility: a
 * `GraphBreakSignal` stays a distinct cooperative control token, loops still
 * terminate early with partial results, and it is never confused with an
 * ordinary typed graph failure.
 * @description
 * Pins the `Symbol.hasInstance` separation the typed-error migration relies on:
 * - `break instanceof GraphBreakSignal` is `true`;
 * - a typed failure (generated or hand-written) is **not** a `GraphBreakSignal`;
 * - a break signal is still recognised by the backward-compatible
 *   `instanceof GraphExecutionError` marker;
 * - driving `GraphForeachLoopNode` with a body that throws a break signal stops
 *   iterating and returns the results collected so far plus the carried value.
 *
 * The engine-level "a break signal is not reported as a failed run" is covered
 * end to end by `tests/integration/graph/GraphBreakSignalRun.test.ts`.
 */
import { describe, it, expect } from "@jest/globals";

import { GraphForeachLoopNode } from "../../../src/node";
import { GraphBreakSignal } from "../../../src/engine/errors/GraphBreakSignal";
import { GraphExecutionError } from "../../../src/engine/errors/GraphExecutionError";
import { GraphInputError } from "../../../src/engine/errors/GraphInputError";
import { GraphExecutionContext } from "../../../src/engine/execution/GraphExecutionContext";
import { GraphExecutionEngine } from "../../../src/engine/execution/GraphExecutionEngine";
import type {
  GraphNodeInstance,
  GraphResolvedNodeManifest,
  GraphWorkflowDocument,
} from "../../../src/shared/graph";
import { nodeExecutionRequest, nodeExecutor } from "./engine-fixtures";

/** Builds a minimal context for the Foreach node (mirrors ForeachLoopNode.test). */
function buildContext(engine: GraphExecutionEngine): GraphExecutionContext {
  const node: GraphNodeInstance = {
    id: "ForeachNode",
    kind: "core.loop.foreach",
    parameters: { itemPort: "item", resultPort: "result" } as never,
    loop: { body: {} as GraphWorkflowDocument },
  };
  const document: GraphWorkflowDocument = {
    id: "wf",
    name: "wf",
    inputs: [],
    outputs: [],
    nodes: [],
    edges: [],
  };
  const manifest: GraphResolvedNodeManifest = {
    kind: "core.loop.foreach",
    display: { name: "Foreach" },
    inputs: [],
    outputs: [],
    parameters: [],
    capabilities: ["loop"],
  };
  return new GraphExecutionContext(
    "run-1",
    undefined,
    "wf",
    document,
    node,
    manifest,
    ["ForeachNode"],
    async () => {},
    {},
    engine
  );
}

/** Fake engine that breaks on the supplied iteration index, doubling otherwise. */
function breakingEngine(breakAt: number): GraphExecutionEngine {
  return {
    execute: async (_wf: unknown, inputs: Record<string, unknown>) => {
      const index = inputs.index as number;
      if (index === breakAt) throw new GraphBreakSignal(inputs.item);
      return { outputs: { result: (inputs.item as number) * 2 } };
    },
  } as unknown as GraphExecutionEngine;
}

describe("GraphBreakSignal control-signal compatibility (SAA-2590)", () => {
  it("is recognised as a GraphBreakSignal, not as an ordinary failure", () => {
    const signal = new GraphBreakSignal("stop");
    expect(signal).toBeInstanceOf(GraphBreakSignal);
    expect(signal.isBreakSignal).toBe(true);
    expect(signal.graphCode).toBe("GRAPH_BREAK_SIGNAL");
    // Backward-compatible marker still recognises it.
    expect(signal).toBeInstanceOf(GraphExecutionError);
  });

  it("an ordinary generated typed failure is NOT a GraphBreakSignal", () => {
    const failure = new GraphExecutionError(
      "bad input",
      "GRAPH_HTTP_URL_REQUIRED"
    );
    expect(failure).toBeInstanceOf(GraphExecutionError);
    expect(failure).not.toBeInstanceOf(GraphBreakSignal);
  });

  it("an ordinary hand-written typed failure is NOT a GraphBreakSignal", () => {
    const failure = new GraphInputError("bad input");
    expect(failure).toBeInstanceOf(GraphInputError);
    expect(failure).not.toBeInstanceOf(GraphBreakSignal);
  });

  it("stops the enclosing loop early and returns the partial results plus the carried value", async () => {
    const executor = nodeExecutor(GraphForeachLoopNode);
    const ctx = buildContext(breakingEngine(1));
    const out = await executor.execute(
      nodeExecutionRequest({ items: [1, 2, 3, 4] }),
      ctx
    );

    // iteration 0 succeeds (2), iteration 1 breaks carrying item 2.
    expect(out.broken).toBe(true);
    expect(out.iterations).toBe(2);
    expect(out.results).toEqual([2, 2]);
    expect(out.completed).toEqual([2, 2]);
  });
});
