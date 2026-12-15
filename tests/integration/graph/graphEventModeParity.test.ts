/**
 * @module as-graph/tests/integration/graph/graphEventModeParity.test
 * @summary SAA-4587 evidence (DCFG-1…5): the native event modes
 * (`full`/`coalesced`/`terminal`) and result-retention modes change only the
 * emitted/retained event volume — never the final node results or workflow
 * outputs. `terminal` keeps terminal lifecycle + `NODE_FAILED`; retention
 * `terminal`/`none` filter `result.events` only.
 */
import { describe, it, expect } from "@jest/globals";
import {
  GraphExecutionEventType,
  GraphExecutionStatus,
  type GraphWorkflowDocument,
} from "../../../src/shared/graph";
import { GraphNodeExecutorRegistry } from "../../../src/engine/registry/GraphNodeExecutorRegistry";
import { defineGraphNode } from "../../../src/engine/catalog/GraphNodeRegistration";
import {
  bootEngine,
  demoCatalogue,
  documentEdge,
  documentNode,
  documentPort,
  freshCatalogue,
  linearDocument,
} from "../../unit/graph/engine-fixtures";

async function engineWithFailingKind() {
  const catalogue = await demoCatalogue();
  await catalogue.register(
    defineGraphNode({
      manifest: {
        kind: "test.fail",
        display: { name: "fail" },
        inputs: [{ id: "value", label: "value", direction: "input" }],
        outputs: [],
        parameters: [],
      },
      executor: {
        execute: () => {
          throw new Error("deliberate node failure");
        },
      } as never,
    })
  );
  return bootEngine({ registry: new GraphNodeExecutorRegistry(catalogue) });
}

function withEvents(
  document: GraphWorkflowDocument,
  events: Record<string, unknown>,
  extra: Record<string, unknown> = {}
): GraphWorkflowDocument {
  return {
    ...document,
    settings: { execution: { ...extra, native: { events } } as never },
  };
}

function failingDocument(): GraphWorkflowDocument {
  return {
    id: "failing-wf",
    name: "failing-wf",
    inputs: [documentPort("a"), documentPort("b")],
    outputs: [],
    nodes: [
      documentNode("adder", "math.add"),
      documentNode("boom", "test.fail"),
    ],
    edges: [
      documentEdge("e1", ["workflow", "a"], ["node", "adder", "a"]),
      documentEdge("e2", ["workflow", "b"], ["node", "adder", "b"]),
      documentEdge("e3", ["node", "adder", "sum"], ["node", "boom", "value"]),
    ],
  };
}

function count(result: { events: { type: string }[] }, type: GraphExecutionEventType) {
  return result.events.filter((event) => event.type === type).length;
}

/**
 * Projects node results to the behaviourally meaningful fields, dropping the
 * per-run timestamps and captured stack frames that legitimately differ between
 * separate executions.
 */
function stableNodeResults(result: GraphWorkflowResultLike) {
  const projected: Record<string, unknown> = {};
  for (const [id, node] of Object.entries(result.nodeResults)) {
    projected[id] = {
      status: node.status,
      inputs: node.inputs,
      outputs: node.outputs,
      ...(node.error
        ? { error: { message: node.error.message, code: node.error.code } }
        : {}),
    };
  }
  return projected;
}

interface GraphWorkflowResultLike {
  outputs: Record<string, unknown>;
  nodeResults: Record<
    string,
    {
      status: string;
      inputs?: Record<string, unknown>;
      outputs?: Record<string, unknown>;
      error?: { message?: string; code?: string };
    }
  >;
}

describe("native event-mode final-state parity (DCFG-1…5)", () => {
  it("full/coalesced/terminal produce identical node results and outputs", async () => {
    const modes = ["full", "coalesced", "terminal"] as const;
    const runs: Record<string, Awaited<ReturnType<typeof runMode>>> = {};
    async function runMode(mode: (typeof modes)[number]) {
      const engine = await bootEngine({
        registry: new GraphNodeExecutorRegistry(await demoCatalogue()),
      });
      return engine.execute(
        withEvents(linearDocument(), { mode }),
        { a: 2, b: 3 }
      );
    }
    for (const mode of modes) runs[mode] = await runMode(mode);

    const reference = runs.full;
    expect(reference.status).toBe(GraphExecutionStatus.SUCCEEDED);
    for (const mode of modes) {
      expect(runs[mode].status).toBe(reference.status);
      expect(runs[mode].outputs).toEqual(reference.outputs);
      expect(stableNodeResults(runs[mode])).toEqual(stableNodeResults(reference));
    }
    // Event volume is strictly non-increasing full > coalesced > terminal for a
    // successful run (terminal drops every node/edge event).
    expect(runs.full.events.length).toBeGreaterThan(runs.coalesced.events.length);
    expect(runs.coalesced.events.length).toBeGreaterThan(
      runs.terminal.events.length
    );
  });

  it("terminal keeps terminal lifecycle events and NODE_FAILED", async () => {
    const engine = await engineWithFailingKind();
    const result = await engine.execute(
      withEvents(failingDocument(), { mode: "terminal" }),
      { a: 1, b: 1 }
    );

    expect(result.status).toBe(GraphExecutionStatus.FAILED);
    expect(count(result, GraphExecutionEventType.NODE_FAILED)).toBe(1);
    expect(count(result, GraphExecutionEventType.WORKFLOW_FAILED)).toBe(1);
    // Non-terminal node lifecycle events are coalesced away.
    expect(count(result, GraphExecutionEventType.NODE_STARTED)).toBe(0);
    expect(count(result, GraphExecutionEventType.NODE_COMPLETED)).toBe(0);
  });

  it("retainInResult filters result.events without changing node results", async () => {
    async function run(retainInResult: "full" | "terminal" | "none") {
      const engine = await engineWithFailingKind();
      return engine.execute(
        withEvents(failingDocument(), { mode: "full", retainInResult }),
        { a: 1, b: 1 }
      );
    }
    const full = await run("full");
    const terminal = await run("terminal");
    const none = await run("none");

    expect(stableNodeResults(full)).toEqual(stableNodeResults(terminal));
    expect(stableNodeResults(full)).toEqual(stableNodeResults(none));
    expect(full.outputs).toEqual(terminal.outputs);

    expect(full.events.length).toBeGreaterThan(terminal.events.length);
    expect(none.events).toEqual([]);
    for (const event of terminal.events) {
      expect(
        [
          GraphExecutionEventType.NODE_FAILED,
          GraphExecutionEventType.WORKFLOW_STARTED,
          GraphExecutionEventType.WORKFLOW_PLANNED,
          GraphExecutionEventType.WORKFLOW_COMPLETED,
          GraphExecutionEventType.WORKFLOW_FAILED,
          GraphExecutionEventType.WORKFLOW_CANCELLED,
          GraphExecutionEventType.WORKFLOW_SUSPENDED,
          GraphExecutionEventType.WORKFLOW_RESUMED,
        ].includes(event.type as GraphExecutionEventType)
      ).toBe(true);
    }
  });

  it("DCFG-3: events.edgeEvents false drops edge events without changing node results or outputs", async () => {
    async function run(edgeEvents: boolean) {
      const engine = await bootEngine({
        registry: new GraphNodeExecutorRegistry(await demoCatalogue()),
      });
      return engine.execute(
        withEvents(linearDocument(), { mode: "full", edgeEvents }),
        { a: 2, b: 3 }
      );
    }
    const withEdges = await run(true);
    const withoutEdges = await run(false);

    expect(withEdges.status).toBe(GraphExecutionStatus.SUCCEEDED);
    expect(withoutEdges.status).toBe(withEdges.status);
    expect(withoutEdges.outputs).toEqual(withEdges.outputs);
    expect(stableNodeResults(withoutEdges)).toEqual(stableNodeResults(withEdges));

    const edgeTypes = [
      GraphExecutionEventType.EDGE_STATE_CHANGED,
      GraphExecutionEventType.EDGE_VALUE_ROUTED,
    ] as const;
    for (const type of edgeTypes) {
      expect(count(withEdges, type)).toBeGreaterThan(0);
      expect(count(withoutEdges, type)).toBe(0);
    }
    expect(count(withoutEdges, GraphExecutionEventType.NODE_COMPLETED)).toBe(
      count(withEdges, GraphExecutionEventType.NODE_COMPLETED)
    );
  });

  it("DCFG-4: outputPayloads capped/metadata projects NODE_OUTPUT without changing node results or outputs", async () => {
    const outputDocument = (): GraphWorkflowDocument => ({
      id: "native-output-wf",
      name: "native-output-wf",
      inputs: [documentPort("value")],
      outputs: [documentPort("result")],
      nodes: [documentNode("node", "test.output")],
      edges: [
        documentEdge("e0", ["workflow", "value"], ["node", "node", "value"]),
        documentEdge("e1", ["node", "node", "result"], ["workflow", "result"]),
      ],
    });

    async function run(outputPayloads: "full" | "capped" | "metadata") {
      const catalogue = freshCatalogue();
      await catalogue.register(
        defineGraphNode({
          manifest: {
            kind: "test.output",
            display: { name: "output" },
            inputs: [{ id: "value", label: "value", direction: "input" }],
            outputs: [{ id: "result", label: "result", direction: "output" }],
            parameters: [],
          },
          executor: {
            execute: async (request, context) => {
              const result = `v:${String(request.inputs.value)}`;
              await context.progress({
                outputs: { result, extra: 7 },
                note: "kept",
              });
              return { result };
            },
          } as never,
        })
      );
      const engine = await bootEngine({
        registry: new GraphNodeExecutorRegistry(catalogue),
      });
      return engine.execute(
        withEvents(outputDocument(), {
          mode: "full",
          outputPayloads,
        }),
        { value: 2 }
      );
    }

    const full = await run("full");
    const capped = await run("capped");
    const metadata = await run("metadata");

    for (const result of [full, capped, metadata]) {
      expect(result.status).toBe(GraphExecutionStatus.SUCCEEDED);
      expect(result.outputs).toEqual({ result: "v:2" });
    }
    expect(stableNodeResults(capped)).toEqual(stableNodeResults(full));
    expect(stableNodeResults(metadata)).toEqual(stableNodeResults(full));

    const nodeOutputs = (result: { events: { type: string; payload?: unknown }[] }) =>
      result.events.filter(
        (event) => event.type === GraphExecutionEventType.NODE_OUTPUT
      );
    const fullEvent = nodeOutputs(full)[0] as {
      payload?: Record<string, unknown>;
    };
    expect(fullEvent.payload).toEqual({
      outputs: { result: "v:2", extra: 7 },
      note: "kept",
    });

    for (const result of [capped, metadata]) {
      const events = nodeOutputs(result);
      expect(events).toHaveLength(1);
      const payload = (events[0] as { payload: Record<string, unknown> }).payload;
      expect(payload).not.toHaveProperty("outputs");
      expect(payload.outputsOmitted).toBe(true);
      expect(payload.note).toBe("kept");
      expect([...(payload.outputKeys as string[])].sort()).toEqual([
        "extra",
        "result",
      ]);
    }
  });
});
