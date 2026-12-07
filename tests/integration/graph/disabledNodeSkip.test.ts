/**
 * @module as-graph/tests/integration/graph/disabledNodeSkip.test
 * @summary SAA-2600 (UI2/P1-11) engine integration — a disabled node is skipped
 * by the local engine under the default `skip` disabled behavior.
 * @description Builds a small canonical workflow whose single node carries the
 * document-carried `disabled: true` flag (the flag the for-angular editor toggle
 * writes) and drives it through the migrated `GraphExecutionEngine` over the
 * local backend. Proves the node is never executed, records `skipped`, emits
 * `NODE_SKIPPED` with `{disabled:true, behavior:"skip"}`, and emits a
 * `NODE_STATE_CHANGED` visual state of `skipped`; the enabled control proves the
 * skip is caused by the flag, not the workflow shape.
 */
import { describe, it, expect } from "@jest/globals";

import {
  GraphExecutionEventType,
  GraphVisualState,
  type GraphWorkflowDocument,
} from "../../../src/shared/graph";
import { GraphExecutionEngine } from "../../../src/engine/execution/GraphExecutionEngine";
import type { GraphExecutionEvent } from "../../../src/engine/types";
import { GraphNodeExecutorRegistry } from "../../../src/engine/registry/GraphNodeExecutorRegistry";
import { defineGraphNode } from "../../../src/engine/catalog/GraphNodeRegistration";
import {
  bootEngine,
  documentEdge,
  documentNode,
  documentPort,
  freshCatalogue,
} from "../../unit/graph/engine-fixtures";

const KIND = "test.disabled.skip";

/** Registers a strict test kind whose executor counts invocations. */
async function bootCountingEngine(): Promise<{
  engine: GraphExecutionEngine;
  events: GraphExecutionEvent[];
  invocations: () => number;
}> {
  const catalogue = freshCatalogue();
  let invocations = 0;
  await catalogue.register(
    defineGraphNode({
      manifest: {
        kind: KIND,
        display: { name: KIND },
        inputs: [],
        outputs: [{ id: "sum", label: "sum", direction: "output" }],
        parameters: [],
      },
      executor: {
        execute: () => {
          invocations += 1;
          return { sum: 7 };
        },
      } as never,
    })
  );

  const events: GraphExecutionEvent[] = [];
  const engine = await bootEngine({
    registry: new GraphNodeExecutorRegistry(catalogue),
  });
  engine.observe({
    refresh: async (event) => {
      events.push(event);
    },
  });
  return { engine, events, invocations: () => invocations };
}

/** A canonical workflow with one node (optionally disabled) routed to the output. */
function singleNodeDocument(disabled: boolean): GraphWorkflowDocument {
  return {
    id: "wf-disabled-node",
    name: "wf-disabled-node",
    inputs: [],
    outputs: [documentPort("out")],
    nodes: [
      documentNode("skip", KIND, {}, disabled ? { disabled: true } : {}),
    ],
    edges: [documentEdge("e1", ["node", "skip", "sum"], ["workflow", "out"])],
  };
}

describe("as-graph engine — disabled node skip semantics (SAA-2600 / §4.9)", () => {
  it("skips a disabled node by default: never executes, records skipped, emits NODE_SKIPPED + visualState skipped", async () => {
    const { engine, events, invocations } = await bootCountingEngine();

    const result = await engine.execute(singleNodeDocument(true), {});

    expect(result.status).toBe("succeeded");
    // The executor is never invoked for a disabled node under the skip default.
    expect(invocations()).toBe(0);
    expect(result.nodeResults.skip.status).toBe("skipped");
    expect(result.nodeResults.skip.outputs).toBeUndefined();
    // A skipped node contributes nothing to the workflow outputs.
    expect("out" in result.outputs).toBe(false);

    const skipped = events.filter(
      (event) => event.type === GraphExecutionEventType.NODE_SKIPPED && event.nodeId === "skip"
    );
    expect(skipped).toHaveLength(1);
    expect(skipped[0].payload).toMatchObject({ disabled: true, behavior: "skip" });

    const stateChanged = events.filter(
      (event) =>
        event.type === GraphExecutionEventType.NODE_STATE_CHANGED && event.nodeId === "skip"
    );
    expect(
      stateChanged.some(
        (event) => (event.payload as { state?: string }).state === GraphVisualState.SKIPPED
      )
    ).toBe(true);
    expect(
      stateChanged.some(
        (event) => (event.payload as { state?: string }).state === GraphVisualState.RUNNING
      )
    ).toBe(false);
  });

  it("executes the same node when it is not disabled", async () => {
    const { engine, events, invocations } = await bootCountingEngine();

    const result = await engine.execute(singleNodeDocument(false), {});

    expect(result.status).toBe("succeeded");
    expect(invocations()).toBe(1);
    expect(result.nodeResults.skip.status).toBe("succeeded");
    expect(result.nodeResults.skip.outputs?.sum).toBe(7);
    expect(result.outputs.out).toBe(7);
    expect(
      events.some(
        (event) =>
          event.type === GraphExecutionEventType.NODE_SKIPPED && event.nodeId === "skip"
      )
    ).toBe(false);
  });
});
