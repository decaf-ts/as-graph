/**
 * @module as-graph/tests/integration/graph/GraphTestStepBudgetAbort
 * @summary SAA-2595 (P1-06 / UI1) verification: Test-step budgets and abort.
 * @description Proves the server-enforced node and wall-clock budgets and the
 * forwarded abort signal on the real local engine, and that a Test step never
 * mutates the source document or writes pins, including on the failure paths.
 */
import { describe, it, expect } from "@jest/globals";
import type { GraphWorkflowDocument } from "../../../src/shared/graph";
import {
  GraphExecutionEventType,
  GraphExecutionStatus,
} from "../../../src/shared/graph";
import { defineGraphNode } from "../../../src/engine/catalog/GraphNodeRegistration";
import type { GraphNodeExecutor } from "../../../src/engine/execution/GraphNodeExecutor";
import { document, edge, node, port } from "../../../src/workflows/builders";
import { bootFixtureEngine } from "../../fixtures/workflow-engine";


/** A slow executor that ignores abort on purpose, so budgets force the timeout. */
function slowExecutor(ms: number): GraphNodeExecutor {
  return {
    execute: async () => {
      await new Promise((resolve) => setTimeout(resolve, ms));
      return { out: "done" };
    },
  };
}

/** Registers one probe kind with an explicit manifest. */
async function registerProbe(
  catalogue: Awaited<ReturnType<typeof bootFixtureEngine>>["catalogue"],
  kind: string,
  executor: GraphNodeExecutor,
  inputs: string[] = [],
  outputs: string[] = ["out"]
): Promise<void> {
  await catalogue.register(
    defineGraphNode({
      manifest: {
        kind,
        display: { name: kind },
        inputs: inputs.map((id) => ({ id, label: id, direction: "input" })),
        outputs: outputs.map((id) => ({ id, label: id, direction: "output" })),
        parameters: [],
      },
      executor,
    }),
    { replace: true }
  );
}

/** A linear chain of `count` slow nodes fed from the workflow boundary. */
function chainDocument(id: string, count: number, kind: string): GraphWorkflowDocument {
  const nodes = Array.from({ length: count }, (_value, index) =>
    node(`n${index}`, kind)
  );
  const edges = [edge("e_in", ["workflow", "seed"], ["node", "n0", "in"])];
  for (let index = 0; index < count - 1; index += 1) {
    edges.push(
      edge(`e_${index}`, ["node", `n${index}`, "out"], [
        "node",
        `n${index + 1}`,
        "in",
      ])
    );
  }
  edges.push(
    edge("e_out", ["node", `n${count - 1}`, "out"], ["workflow", "result"])
  );
  return document({
    id,
    name: id,
    inputs: [port("seed")],
    outputs: [port("result")],
    nodes,
    edges,
  });
}

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

describe("Test-step budget and abort (SAA-2595)", () => {
  it("rejects a selection larger than budget.maxNodes with a typed 422 error", async () => {
    const { engine, catalogue } = await bootFixtureEngine();
    await registerProbe(catalogue, "test.pass", { execute: () => ({ out: 1 }) }, ["in"]);
    const source = chainDocument("gts-budget-nodes", 3, "test.pass");

    const error = await engine
      .executeTestStep({
        workflow: source,
        target: { nodeIds: ["n0", "n1"] },
        budget: { maxNodes: 1 },
      })
      .catch((caught: unknown) => caught);

    expect(error).toMatchObject({
      graphCode: "GRAPH_DOCUMENT_VALIDATION_ERROR",
      // The registry maps this validation family to HTTP 422.
      code: 422,
    });
  });

  it("exhausts budget.maxDurationMs with GRAPH_RUN_TIMEOUT and leaves the source document intact", async () => {
    const { engine, catalogue } = await bootFixtureEngine();
    await registerProbe(
      catalogue,
      "test.slow",
      slowExecutor(300),
      ["in"]
    );
    const source = chainDocument("gts-budget-time", 1, "test.slow");
    const before = deepClone(source);

    const error = await engine
      .executeTestStep({
        workflow: source,
        target: { nodeIds: ["n0"] },
        inputs: { seed: 1 },
        budget: { maxDurationMs: 40 },
      })
      .catch((caught: unknown) => caught);

    expect(error).toMatchObject({ graphCode: "GRAPH_RUN_TIMEOUT" });
    expect(source).toEqual(before);
  });

  it("cancels when the caller's abortSignal is already aborted (GRAPH_RUN_CANCELLED)", async () => {
    const { engine, catalogue } = await bootFixtureEngine();
    await registerProbe(
      catalogue,
      "test.slow",
      slowExecutor(300),
      ["in"]
    );
    const source = chainDocument("gts-abort-pre", 1, "test.slow");
    const before = deepClone(source);
    const controller = new AbortController();
    controller.abort();

    const error = await engine
      .executeTestStep({
        workflow: source,
        target: { nodeIds: ["n0"] },
        inputs: { seed: 1 },
        abortSignal: controller.signal,
      })
      .catch((caught: unknown) => caught);

    expect(error).toMatchObject({ graphCode: "GRAPH_RUN_CANCELLED" });
    expect(source).toEqual(before);
  });

  it("cancels when the caller aborts mid-flight (GRAPH_RUN_CANCELLED)", async () => {
    const { engine, catalogue } = await bootFixtureEngine();
    await registerProbe(
      catalogue,
      "test.slow",
      slowExecutor(200),
      ["in"]
    );
    const source = chainDocument("gts-abort-mid", 2, "test.slow");
    const before = deepClone(source);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30);

    try {
      // A mid-flight abort drives the run to its cancelled terminal state (it
      // is not surfaced as a thrown run error, matching `execute`).
      const result = await engine.executeTestStep({
        workflow: source,
        target: { nodeIds: ["n0", "n1"] },
        inputs: { seed: 1 },
        abortSignal: controller.signal,
      });

      expect(result.status).toBe(GraphExecutionStatus.CANCELLED);
      expect(
        result.events.some(
          (event) => event.type === GraphExecutionEventType.WORKFLOW_CANCELLED
        )
      ).toBe(true);
      // The second (not-yet-started) node never ran.
      expect(result.nodeResults["n1"]).toBeUndefined();
      expect(source).toEqual(before);
    } finally {
      clearTimeout(timer);
    }
  });

  it("a successful Test step writes no pins and emits no pin/cache-hit events", async () => {
    const { engine, catalogue } = await bootFixtureEngine();
    await registerProbe(catalogue, "test.pass", { execute: () => ({ out: 2 }) }, ["in"], [
      "out",
    ]);
    const source = chainDocument("gts-no-pin", 1, "test.pass");
    const before = deepClone(source);

    const result = await engine.executeTestStep({
      workflow: source,
      target: { nodeIds: ["n0"] },
      inputs: { seed: 1 },
    });

    expect(result.status).toBe(GraphExecutionStatus.SUCCEEDED);
    expect(source).toEqual(before);
    const pinEvents = result.events.filter(
      (event) =>
        event.type === GraphExecutionEventType.NODE_PINNED ||
        event.type === GraphExecutionEventType.NODE_CACHE_HIT
    );
    expect(pinEvents).toEqual([]);
    // No node reported as cached/pinned.
    for (const nodeResult of Object.values(result.nodeResults)) {
      expect(nodeResult.pinned).not.toBe(true);
      expect(nodeResult.fromCache).not.toBe(true);
    }
  });
});
