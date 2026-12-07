/**
 * @module as-graph/tests/integration/graph/FlowLoopPortsLocal
 * @summary Local-engine integration coverage for the P4-01 flow/loop ports
 * (SAA-2849): the batches terminal `done` branch, `core.flow.stopAndError`, and
 * the Wait node's `resumeOn: "webhook"` cooperative resume.
 * @description Runs the real `GraphExecutionEngine` + built-in catalogue (no
 * live service). The two assertion-only leaf kinds are registered locally so the
 * document exercises the production batches loop and delay/stop nodes without a
 * code sandbox.
 */
import { describe, it, expect } from "@jest/globals";
import { bootFixtureEngine } from "../../fixtures/workflow-engine";
import { defineGraphNode } from "../../../src/engine/catalog/GraphNodeRegistration";
import type { GraphNodeCatalogue } from "../../../src/engine/catalog/GraphNodeCatalogue";
import type { GraphWorkflowDocument } from "../../../src/shared/graph";
import { document, edge, node, port } from "../../../src/workflows/builders";

/** Registers the assertion-only leaf kinds the documents need. */
async function registerLeafKinds(catalogue: GraphNodeCatalogue): Promise<void> {
  await catalogue.register(
    defineGraphNode({
      manifest: {
        kind: "test.batches.echo",
        display: { name: "Batch echo" },
        inputs: [{ id: "value", label: "value", direction: "input" }],
        outputs: [{ id: "result", label: "result", direction: "output" }],
        parameters: [],
      },
      executor: {
        execute: (request: { inputs: Record<string, unknown> }) => ({
          result: request.inputs.value,
        }),
      } as never,
    })
  );
  await catalogue.register(
    defineGraphNode({
      manifest: {
        kind: "test.batches.capture",
        display: { name: "Capture" },
        inputs: [{ id: "value", label: "value", direction: "input" }],
        outputs: [{ id: "result", label: "result", direction: "output" }],
        parameters: [],
      },
      executor: {
        execute: (request: { inputs: Record<string, unknown> }) => ({
          result: request.inputs.value,
        }),
      } as never,
    })
  );
}

/** The loop body: echo each `batch` onto the body `result` port. */
function batchesBody(): GraphWorkflowDocument {
  return document({
    id: "batches-body",
    inputs: [port("batch")],
    outputs: [port("result")],
    nodes: [node("echo", "test.batches.echo")],
    edges: [
      edge("b1", ["workflow", "batch"], ["node", "echo", "value"]),
      edge("b2", ["node", "echo", "result"], ["workflow", "result"]),
    ],
  });
}

/** A batches node wired to a downstream node through its `done` branch. */
function batchesDocument(): GraphWorkflowDocument {
  return document({
    id: "batches-local",
    inputs: [port("items")],
    outputs: [port("result"), port("results")],
    nodes: [
      node("loop", "core.loop.batches", { batchSize: 2 }, { loop: { body: batchesBody() } }),
      node("after", "test.batches.capture"),
    ],
    edges: [
      edge("e1", ["workflow", "items"], ["node", "loop", "items"]),
      edge("e2", ["node", "loop", "done"], ["node", "after", "value"]),
      edge("e3", ["node", "after", "result"], ["workflow", "result"]),
      edge("e4", ["node", "loop", "results"], ["workflow", "results"]),
    ],
  });
}

describe("Flow/loop ports on the local engine (P4-01)", () => {
  it("runs the batches done branch and succeeds with the aggregate payload", async () => {
    const { engine, catalogue } = await bootFixtureEngine();
    await registerLeafKinds(catalogue);

    const result = await engine.execute(batchesDocument(), {
      items: [1, 2, 3, 4, 5],
    });

    expect(result.status).toBe("succeeded");
    expect(result.outputs.results).toEqual([[1, 2], [3, 4], [5]]);
    expect(result.outputs.result).toEqual({
      results: [[1, 2], [3, 4], [5]],
      completed: [[1, 2], [3, 4], [5]],
      iterations: 3,
      broken: false,
    });
    expect(result.nodeResults.loop.status).toBe("succeeded");
    expect(result.nodeResults.after.status).toBe("succeeded");
  });

  it("fails the run with GRAPH_STOP_AND_ERROR when stopAndError executes", async () => {
    const { engine } = await bootFixtureEngine();
    const source = document({
      id: "stop-local",
      inputs: [port("value")],
      nodes: [
        node("stop", "core.flow.stopAndError", {
          message: "Halting the workflow",
          errorType: "fatal",
        }),
      ],
      edges: [edge("e1", ["workflow", "value"], ["node", "stop", "value"])],
    });

    const result = await engine.execute(source, { value: "anything" });

    expect(result.status).toBe("failed");
    expect(result.nodeResults.stop.status).toBe("failed");
    expect(result.nodeResults.stop.error?.code).toBe("GRAPH_STOP_AND_ERROR");
    expect(result.nodeResults.stop.error?.message).toContain(
      "Halting the workflow"
    );
  });

  it("suspends a webhook Wait and forwards the resume payload to the output", async () => {
    const { engine } = await bootFixtureEngine();
    const runId = "wait-local-run";
    const source = document({
      id: "wait-local",
      inputs: [port("value")],
      outputs: [port("result")],
      nodes: [
        node("wait", "core.flow.delay", {
          resumeOn: "webhook",
          timeoutMs: 5000,
        }),
      ],
      edges: [
        edge("e1", ["workflow", "value"], ["node", "wait", "value"]),
        edge("e2", ["node", "wait", "value"], ["workflow", "result"]),
      ],
    });

    const pending = engine.execute(source, { value: "initial" }, { runId });

    let resumed = false;
    let lastError: unknown;
    for (let attempt = 0; attempt < 400 && !resumed; attempt += 1) {
      try {
        await engine.backend.resume(runId, {
          step: "wait",
          resumeData: { value: "resumed" },
        });
        resumed = true;
      } catch (error) {
        lastError = error;
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
    }
    if (!resumed) throw lastError;

    const result = await pending;
    expect(result.status).toBe("succeeded");
    expect(result.outputs.result).toBe("resumed");
  });
});
