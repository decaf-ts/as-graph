/**
 * @module as-graph/tests/integration/graph/nodes/flowLoopsUtility.integration.test
 * @summary SAA-2831 / P3-03 integration coverage for the Flow/Loops/Utility
 * node kinds. Executes the production node classes through the shared node
 * harness (`executeNode`/`buildNodeContext`/`loopEngine`, plus `runNode` for the
 * break node); no external service is involved.
 * @description
 * Covers the runtime behaviour that the per-kind manifest contract cannot:
 * - `core.flow.if` then/else routing and its documented throw contracts;
 * - `core.flow.switch` first-match/default routing and the no-match throw;
 * - `core.loop.foreach` iteration collection and cooperative early break;
 * - `core.loop.while` / `core.loop.until` normal condition termination and the
 *   SAA-2807 regression: a `GraphBreakSignal` raised by the body terminates the
 *   loop and returns `{ state, iterations }` instead of throwing, carrying the
 *   signal value as the final state and exposing no `broken` output key (the
 *   while/until manifests do not declare one and the engine rejects unknown
 *   output keys);
 * - `core.flow.humanApproval` recording the decision locally (the local engine
 *   does not suspend) and routing to approved/rejected;
 * - `core.flow.break` outside a loop still raises the control-flow signal.
 */
import { describe, it, expect } from "@jest/globals";

import {
  BreakFlowNode,
  GraphForeachLoopNode,
  GraphUntilLoopNode,
  GraphWhileLoopNode,
  HumanApprovalFlowNode,
  IfFlowNode,
  SwitchFlowNode,
} from "../../../../src/node";
import { GraphBreakSignal } from "../../../../src/engine/errors/GraphBreakSignal";
import { executeNode, nodeExecutionRequest } from "../../../unit/graph/engine-fixtures";
import {
  buildNodeContext,
  loopEngine,
} from "../../../unit/graph/nodes/node-test-utils";
import { runNode } from "./real-service-support";

/** Runs a (possibly synchronous-throwing) executor and returns the thrown error. */
async function capture(fn: () => unknown): Promise<unknown> {
  try {
    await fn();
    return undefined;
  } catch (error) {
    return error;
  }
}

/** Reads the `graphCode` off a captured graph error. */
function graphCodeOf(error: unknown): string | undefined {
  return (error as { graphCode?: string } | undefined)?.graphCode;
}

describe("core.flow.if — integration", () => {
  it("routes the value to then when the condition is truthy", async () => {
    const context = buildNodeContext("core.flow.if", {
      parameters: {
        condition: { op: "eq", left: { const: true }, right: { const: true } },
      },
    });
    const result = await executeNode(
      IfFlowNode,
      nodeExecutionRequest({ value: "x" }),
      context
    );
    expect(result).toEqual({ then: "x" });
  });

  it("routes the value to else when the condition is falsy and else is enabled", async () => {
    const context = buildNodeContext("core.flow.if", {
      parameters: {
        condition: { op: "eq", left: { const: true }, right: { const: false } },
        else: true,
      },
    });
    const result = await executeNode(
      IfFlowNode,
      nodeExecutionRequest({ value: "x" }),
      context
    );
    expect(result).toEqual({ else: "x" });
  });

  it("throws GRAPH_IF_ELSE_DISABLED when the condition is falsy and else is disabled", async () => {
    const context = buildNodeContext("core.flow.if", {
      parameters: {
        condition: { op: "eq", left: { const: true }, right: { const: false } },
      },
    });
    const error = await capture(() =>
      executeNode(IfFlowNode, nodeExecutionRequest({ value: "x" }), context)
    );
    expect(graphCodeOf(error)).toBe("GRAPH_IF_ELSE_DISABLED");
  });

  it("throws GRAPH_IF_NO_CONDITION when no condition is configured", async () => {
    const context = buildNodeContext("core.flow.if");
    const error = await capture(() =>
      executeNode(IfFlowNode, nodeExecutionRequest({ value: "x" }), context)
    );
    expect(graphCodeOf(error)).toBe("GRAPH_IF_NO_CONDITION");
  });
});

describe("core.flow.switch — integration", () => {
  const CASES = [
    {
      id: "positive",
      label: "Positive",
      outputPort: "first",
      condition: { op: "gt", left: { path: "n" }, right: { const: 0 } },
    },
    {
      id: "big",
      label: "Big",
      outputPort: "second",
      condition: { op: "gt", left: { path: "n" }, right: { const: 100 } },
    },
  ];

  it("routes to the first matching case outputPort", async () => {
    const context = buildNodeContext("core.flow.switch", {
      parameters: { cases: CASES },
    });
    const result = await executeNode(
      SwitchFlowNode,
      nodeExecutionRequest({ value: { n: 50 } }),
      context
    );
    // n=50 matches `gt 0` first and not `gt 100`; first match wins.
    expect(result).toEqual({ first: { n: 50 } });
  });

  it("routes to default when no case matches and hasDefault is enabled", async () => {
    const context = buildNodeContext("core.flow.switch", {
      parameters: { cases: CASES, hasDefault: true },
    });
    const result = await executeNode(
      SwitchFlowNode,
      nodeExecutionRequest({ value: { n: -5 } }),
      context
    );
    expect(result).toEqual({ default: { n: -5 } });
  });

  it("throws GRAPH_SWITCH_NO_MATCH when no case matches and default is disabled", async () => {
    const context = buildNodeContext("core.flow.switch", {
      parameters: { cases: CASES, hasDefault: false },
    });
    const error = await capture(() =>
      executeNode(
        SwitchFlowNode,
        nodeExecutionRequest({ value: { n: -5 } }),
        context
      )
    );
    expect(graphCodeOf(error)).toBe("GRAPH_SWITCH_NO_MATCH");
  });
});

describe("core.loop.foreach — integration", () => {
  it("iterates the items and collects results/completed/iterations", async () => {
    const context = buildNodeContext("core.loop.foreach", {
      loop: { body: {} as never },
      engine: loopEngine((inputs) => ({
        result: (inputs["item"] as number) * 2,
      })),
    });
    const result = await executeNode(
      GraphForeachLoopNode,
      nodeExecutionRequest({ items: [1, 2, 3] }),
      context
    );
    expect(result).toMatchObject({
      results: [2, 4, 6],
      completed: [2, 4, 6],
      iterations: 3,
      broken: false,
    });
  });

  it("stops early with broken === true when the body raises a break signal", async () => {
    const carried = 99;
    const context = buildNodeContext("core.loop.foreach", {
      loop: { body: {} as never },
      engine: loopEngine((inputs) => {
        if ((inputs["index"] as number) === 0) {
          return { result: (inputs["item"] as number) * 10 };
        }
        throw new GraphBreakSignal(carried);
      }),
    });
    const result = await executeNode(
      GraphForeachLoopNode,
      nodeExecutionRequest({ items: [1, 2, 3] }),
      context
    );
    expect(result).toMatchObject({
      results: [10, carried],
      completed: [10, carried],
      iterations: 2,
      broken: true,
    });
  });
});

describe("core.loop.while / core.loop.until — integration", () => {
  describe("normal condition-driven termination", () => {
    it("while repeats until the condition fails and returns { state, iterations }", async () => {
      const context = buildNodeContext("core.loop.while", {
        parameters: { condition: { type: "lessThan", left: "n", right: 2 } },
        loop: { body: {} as never },
        engine: loopEngine((inputs) => {
          const state = inputs["state"] as { n: number };
          return { state: { n: state.n + 1 } };
        }),
      });
      const result = await executeNode(
        GraphWhileLoopNode,
        nodeExecutionRequest({ state: { n: 0 } }),
        context
      );
      expect(result).toEqual({ state: { n: 2 }, iterations: 2 });
      expect(Object.keys(result).sort()).toEqual(["iterations", "state"]);
    });

    it("until repeats until the condition holds and returns { state, iterations }", async () => {
      const context = buildNodeContext("core.loop.until", {
        parameters: {
          condition: { type: "greaterThanOrEqual", left: "n", right: 2 },
        },
        loop: { body: {} as never },
        engine: loopEngine((inputs) => {
          const state = inputs["state"] as { n: number };
          return { state: { n: state.n + 1 } };
        }),
      });
      const result = await executeNode(
        GraphUntilLoopNode,
        nodeExecutionRequest({ state: { n: 0 } }),
        context
      );
      expect(result).toEqual({ state: { n: 2 }, iterations: 2 });
      expect(Object.keys(result).sort()).toEqual(["iterations", "state"]);
    });
  });

  describe("SAA-2807 regression: body break terminates the loop without throwing", () => {
    const carried = { n: 99 };

    it("while returns the carried break value as state with no broken output key", async () => {
      const context = buildNodeContext("core.loop.while", {
        parameters: { condition: { type: "truthy", left: "n" } },
        loop: { body: {} as never },
        engine: loopEngine((inputs) => {
          if ((inputs["iteration"] as number) === 0) {
            return { state: { n: 1 } };
          }
          throw new GraphBreakSignal(carried);
        }),
      });
      const result = await executeNode(
        GraphWhileLoopNode,
        nodeExecutionRequest({ state: { n: 1 } }),
        context
      );
      expect(result).toEqual({ state: carried, iterations: 2 });
      // while/until manifests declare no `broken` port; the engine would reject
      // an unknown output key, so the loop must not emit one.
      expect(Object.keys(result).sort()).toEqual(["iterations", "state"]);
    });

    it("until returns the carried break value as state with no broken output key", async () => {
      const context = buildNodeContext("core.loop.until", {
        // Never satisfied for the values the body produces, so the loop would
        // keep iterating and only the break can stop it.
        parameters: {
          condition: { type: "greaterThanOrEqual", left: "n", right: 100 },
        },
        loop: { body: {} as never },
        engine: loopEngine((inputs) => {
          if ((inputs["iteration"] as number) === 0) {
            return { state: { n: 0 } };
          }
          throw new GraphBreakSignal(carried);
        }),
      });
      const result = await executeNode(
        GraphUntilLoopNode,
        nodeExecutionRequest({ state: { n: 0 } }),
        context
      );
      expect(result).toEqual({ state: carried, iterations: 2 });
      expect(Object.keys(result).sort()).toEqual(["iterations", "state"]);
    });
  });
});

describe("core.flow.humanApproval — integration", () => {
  it("routes to approved when the recorded decision is truthy/approved", async () => {
    const context = buildNodeContext("core.flow.humanApproval", {
      parameters: { approved: true },
    });
    const result = await executeNode(
      HumanApprovalFlowNode,
      nodeExecutionRequest({ value: { request: "approve me" } }),
      context
    );
    expect(result).toEqual({ approved: { request: "approve me" } });
  });

  it("routes to rejected when the recorded decision is explicitly false", async () => {
    const context = buildNodeContext("core.flow.humanApproval", {
      parameters: { approved: false },
    });
    const result = await executeNode(
      HumanApprovalFlowNode,
      nodeExecutionRequest({ value: { request: "reject me" } }),
      context
    );
    expect(result).toEqual({ rejected: { request: "reject me" } });
  });
});

describe("core.flow.break — integration", () => {
  it("still raises a GraphBreakSignal outside a loop", async () => {
    const error = await runNode(
      BreakFlowNode,
      "core.flow.break",
      {},
      { value: { stopAt: 3 } }
    ).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(GraphBreakSignal);
    expect((error as GraphBreakSignal).isBreakSignal).toBe(true);
    expect((error as GraphBreakSignal).details).toEqual({ value: { stopAt: 3 } });
  });
});
