/**
 * @module as-graph/tests/integration/graph/GraphTestStepLocal
 * @summary SAA-2595 (P1-06 / UI1) verification: local Test-step execution
 *   through the real `GraphExecutionEngine` + `bootFixtureEngine`.
 * @description Proves, on the reference (local) backend:
 * - single-node execution with injected upstream values from a prior node;
 * - subgraph execution over 2+ selected nodes;
 * - boundary `inputs` and explicit `nodeInputs` injection;
 * - the regular engine event sequence and terminal event;
 * - `missingUpstream` is diagnostic only (the node still runs);
 * - only the selected nodes execute.
 */
import { describe, it, expect } from "@jest/globals";
import type { GraphWorkflowDocument } from "../../../src/shared/graph";
import {
  GraphExecutionEventType,
  GraphExecutionStatus,
  isGraphRunTerminalEventType,
} from "../../../src/shared/graph";
import type { GraphExecutionEngine } from "../../../src/engine/execution/GraphExecutionEngine";
import type { GraphNodeCatalogue } from "../../../src/engine/catalog/GraphNodeCatalogue";
import type { GraphNodeExecutor } from "../../../src/engine/execution/GraphNodeExecutor";
import { defineGraphNode } from "../../../src/engine/catalog/GraphNodeRegistration";
import { graphTestStepResultToWire } from "../../../src/engine/runs/GraphTestStep";
import {
  document,
  edge,
  node,
  port,
} from "../../../src/workflows/builders";
import { bootFixtureEngine } from "../../fixtures/workflow-engine";


interface ProbeSpec {
  inputs: string[];
  outputs: string[];
  execute: GraphNodeExecutor["execute"];
}

const probes: Record<string, ProbeSpec> = {
  "test.source": {
    inputs: ["value"],
    outputs: ["out"],
    execute: (request) => ({
      out: request.inputs.value ?? request.parameters.value,
    }),
  },
  "test.upper": {
    inputs: ["value"],
    outputs: ["result"],
    execute: (request) => ({
      result:
        typeof request.inputs.value === "string"
          ? request.inputs.value.toUpperCase()
          : null,
    }),
  },
  "test.double": {
    inputs: ["value"],
    outputs: ["result"],
    execute: (request) => ({
      result:
        request.inputs.value === undefined
          ? "none"
          : Number(request.inputs.value) * 2,
    }),
  },
};

/** Boots the fixture engine and registers the Test-step probe node kinds. */
async function bootLocal(): Promise<{
  engine: GraphExecutionEngine;
  catalogue: GraphNodeCatalogue;
}> {
  const booted = await bootFixtureEngine();
  for (const [kind, spec] of Object.entries(probes)) {
    await booted.catalogue.register(
      defineGraphNode({
        manifest: {
          kind,
          display: { name: kind },
          inputs: spec.inputs.map((id) => ({ id, label: id, direction: "input" })),
          outputs: spec.outputs.map((id) => ({
            id,
            label: id,
            direction: "output",
          })),
          parameters: [],
        },
        executor: { execute: spec.execute },
      }),
      { replace: true }
    );
  }
  return booted;
}

/** `alpha -> beta`, with `alpha` fed from the workflow `seed` input. */
function twoNodeDocument(id: string): GraphWorkflowDocument {
  return document({
    id,
    name: id,
    inputs: [port("seed")],
    outputs: [port("final")],
    nodes: [node("alpha", "test.source"), node("beta", "test.upper")],
    edges: [
      edge("e_in", ["workflow", "seed"], ["node", "alpha", "value"]),
      edge("e_ab", ["node", "alpha", "out"], ["node", "beta", "value"]),
      edge("e_out", ["node", "beta", "result"], ["workflow", "final"]),
    ],
  });
}

/** `alpha -> beta -> gamma`; `gamma` is outside a `[alpha, beta]` selection. */
function threeNodeDocument(id: string): GraphWorkflowDocument {
  return document({
    id,
    name: id,
    inputs: [port("seed")],
    outputs: [port("final")],
    nodes: [
      node("alpha", "test.source"),
      node("beta", "test.double"),
      node("gamma", "test.double"),
    ],
    edges: [
      edge("e_in", ["workflow", "seed"], ["node", "alpha", "value"]),
      edge("e_ab", ["node", "alpha", "out"], ["node", "beta", "value"]),
      edge("e_bg", ["node", "beta", "result"], ["node", "gamma", "value"]),
      edge("e_out", ["node", "gamma", "result"], ["workflow", "final"]),
    ],
  });
}

const terminalTypes = new Set<string>([
  GraphExecutionEventType.WORKFLOW_COMPLETED,
  GraphExecutionEventType.WORKFLOW_FAILED,
  GraphExecutionEventType.WORKFLOW_CANCELLED,
]);

describe("local Test-step execution (SAA-2595)", () => {
  afterEach(() => {
    // Each test boots its own fixture catalogue; nothing global to release, but
    // keep a hook for future shared resources.
  });

  it("runs a single target node with injected upstream values from a prior node", async () => {
    const { engine } = await bootLocal();
    const source = twoNodeDocument("gts-local-single");

    const result = await engine.executeTestStep({
      workflow: source,
      target: { nodeIds: ["beta"] },
      upstream: { alpha: { out: "hello" } },
    });

    expect(result.status).toBe(GraphExecutionStatus.SUCCEEDED);
    // Only the selected node executed.
    expect(Object.keys(result.nodeResults)).toEqual(["beta"]);
    expect(result.nodeResults["beta"]!.inputs).toEqual({ value: "hello" });
    expect(result.nodeResults["beta"]!.outputs).toEqual({ result: "HELLO" });
    // The outgoing edge is surfaced on the Test-step output boundary.
    expect(result.outputs).toEqual({ final: "HELLO" });
    // Source workflow id is preserved on the accounting.
    expect(result.testStep.sourceWorkflowId).toBe("gts-local-single");
    expect(result.testStep.targetNodeIds).toEqual(["beta"]);
    expect(result.testStep.nodesSelected).toBe(1);
    expect(result.testStep.injectedNodeIds).toEqual(["alpha"]);
    expect(result.testStep.missingUpstream).toEqual([]);
  });

  it("runs a subgraph over two selected nodes, preserving the internal edge", async () => {
    const { engine } = await bootLocal();
    const source = threeNodeDocument("gts-local-subgraph");

    const result = await engine.executeTestStep({
      workflow: source,
      target: { nodeIds: ["alpha", "beta"] },
      inputs: { seed: 3 },
    });

    expect(result.status).toBe(GraphExecutionStatus.SUCCEEDED);
    expect(Object.keys(result.nodeResults).sort()).toEqual(["alpha", "beta"]);
    expect(result.nodeResults["alpha"]!.outputs).toEqual({ out: 3 });
    expect(result.nodeResults["beta"]!.inputs).toEqual({ value: 3 });
    expect(result.nodeResults["beta"]!.outputs).toEqual({ result: 6 });
    // gamma (outside the selection) never ran.
    expect(result.nodeResults["gamma"]).toBeUndefined();
    // alpha/beta boundary output feeds the synthetic output boundary.
    expect(result.outputs).toEqual({
      "test.step.out.beta.result": 6,
    });
    expect(result.testStep.targetNodeIds).toEqual(["alpha", "beta"]);
  });

  it("injects explicit per-target-node nodeInputs", async () => {
    const { engine } = await bootLocal();
    const source = twoNodeDocument("gts-local-node-inputs");

    const result = await engine.executeTestStep({
      workflow: source,
      target: { nodeIds: ["beta"] },
      nodeInputs: { beta: { value: "override" } },
    });

    expect(result.status).toBe(GraphExecutionStatus.SUCCEEDED);
    expect(result.nodeResults["beta"]!.inputs).toEqual({ value: "override" });
    expect(result.nodeResults["beta"]!.outputs).toEqual({ result: "OVERRIDE" });
  });

  it("emits the regular engine event sequence with a single terminal event", async () => {
    const { engine } = await bootLocal();
    const source = twoNodeDocument("gts-local-events");

    const result = await engine.executeTestStep({
      workflow: source,
      target: { nodeIds: ["beta"] },
      upstream: { alpha: { out: "events" } },
    });

    const types = result.events.map((event) => event.type);
    expect(types).toContain(GraphExecutionEventType.WORKFLOW_STARTED);
    expect(types).toContain(GraphExecutionEventType.NODE_STARTED);
    expect(types).toContain(GraphExecutionEventType.NODE_COMPLETED);
    expect(types).toContain(GraphExecutionEventType.WORKFLOW_COMPLETED);

    // Sequence numbers are strictly increasing and start at 0.
    const sequences = result.events.map((event) => event.sequence);
    expect(sequences).toEqual(
      [...sequences].sort((a, b) => a - b)
    );
    expect(new Set(sequences).size).toBe(sequences.length);

    // Exactly one terminal event, and it is last.
    const terminal = result.events.filter((event) =>
      isGraphRunTerminalEventType(event.type)
    );
    expect(terminal).toHaveLength(1);
    expect(result.events[result.events.length - 1]!.type).toBe(
      GraphExecutionEventType.WORKFLOW_COMPLETED
    );
    expect(terminalTypes.has(result.events[result.events.length - 1]!.type)).toBe(
      true
    );

    // Engine events carry the synthetic isolated document id; the wire contract
    // re-projects them onto the source workflow id.
    for (const event of result.events) {
      expect(event.workflowId).toBe(result.workflowId);
      expect(event.workflowId).toContain("gts-local-events");
    }
    const wire = graphTestStepResultToWire(result);
    for (const event of wire.events) {
      expect(event.workflowId).toBe("gts-local-events");
    }
    expect(wire.workflowId).toBe("gts-local-events");
  });

  it("reports missingUpstream but still runs the target node", async () => {
    const { engine } = await bootLocal();
    const source = threeNodeDocument("gts-local-missing");

    const result = await engine.executeTestStep({
      workflow: source,
      target: { nodeIds: ["beta"] },
    });

    expect(result.status).toBe(GraphExecutionStatus.SUCCEEDED);
    expect(result.testStep.missingUpstream).toContain("alpha");
    // The node still runs, receiving no injected value.
    expect(result.nodeResults["beta"]!.status).toBe(
      GraphExecutionStatus.SUCCEEDED
    );
    expect(result.nodeResults["beta"]!.outputs).toEqual({ result: "none" });
  });
});
