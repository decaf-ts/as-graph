/**
 * @module as-graph/tests/unit/graph/runs/GraphTestStepContract
 * @summary SAA-2595 (P1-06 / UI1) verification: the frontend-safe single-node /
 *   subgraph "Test step" wire contract.
 * @description Pins the published request/result/budget/node-result shape,
 * the HTTP route, the module defaults, and the target guard used by the
 * controller/engine boundary. This suite never imports engine internals: the
 * contract is `GraphTestStepContract.ts` only.
 */
import { describe, it, expect } from "@jest/globals";
import {
  GRAPH_TEST_STEP_CONTRACT,
  GRAPH_TEST_STEP_DEFAULT_MAX_DURATION_MS,
  GRAPH_TEST_STEP_DEFAULT_MAX_NODES,
  GRAPH_TEST_STEP_ROUTE,
  graphTestStepNodeIds,
  isGraphTestStepTarget,
  type GraphTestStepTarget,
} from "../../../../src/shared/graph";

describe("GraphTestStepContract (SAA-2595)", () => {
  it("pins the runtime descriptor (request/result/budget/nodeResult fields, route, defaults)", () => {
    expect(GRAPH_TEST_STEP_CONTRACT).toEqual({
      version: 1,
      route: "/graph/test-steps",
      request: {
        required: ["target"],
        optional: [
          "workflow",
          "workflowId",
          "upstream",
          "inputs",
          "nodeInputs",
          "budget",
        ],
        exclusive: ["workflow", "workflowId"],
        target: ["nodeIds"],
        budget: ["maxNodes", "maxDurationMs"],
      },
      result: {
        required: [
          "runId",
          "workflowId",
          "documentId",
          "targetNodeIds",
          "status",
          "outputs",
          "nodeResults",
          "events",
          "startedAt",
          "budget",
        ],
        optional: ["finishedAt", "missingUpstream"],
        budget: [
          "maxNodes",
          "maxDurationMs",
          "nodesSelected",
          "nodesExecuted",
          "durationMs",
        ],
        nodeResult: [
          "nodeId",
          "status",
          "inputs",
          "outputs",
          "error",
          "startedAt",
          "finishedAt",
          "fromCache",
          "pinned",
        ],
      },
    });
  });

  it("pins the route and the default node/time budget", () => {
    expect(GRAPH_TEST_STEP_ROUTE).toBe("/graph/test-steps");
    expect(GRAPH_TEST_STEP_DEFAULT_MAX_NODES).toBe(200);
    expect(GRAPH_TEST_STEP_DEFAULT_MAX_DURATION_MS).toBe(120_000);
  });

  it("is JSON-safe: the descriptor round-trips through JSON unchanged", () => {
    expect(JSON.parse(JSON.stringify(GRAPH_TEST_STEP_CONTRACT))).toEqual(
      GRAPH_TEST_STEP_CONTRACT
    );
  });

  describe("isGraphTestStepTarget", () => {
    it("accepts a non-empty, duplicate-free, string-only nodeIds array", () => {
      expect(isGraphTestStepTarget({ nodeIds: ["a"] })).toBe(true);
      expect(isGraphTestStepTarget({ nodeIds: ["a", "b", "c"] })).toBe(true);
      // Extra members are tolerated; only `nodeIds` is validated.
      expect(
        isGraphTestStepTarget({ nodeIds: ["a"], extra: "ignored" })
      ).toBe(true);
    });

    it.each([
      ["null", null],
      ["undefined", undefined],
      ["a string", "a"],
      ["an array", ["a"]],
      ["an empty nodeIds array", { nodeIds: [] }],
      ["a non-array nodeIds", { nodeIds: "a" }],
      ["an empty-string id", { nodeIds: [""] }],
      ["a non-string id", { nodeIds: [1] }],
      ["duplicate ids", { nodeIds: ["a", "a"] }],
    ])("rejects %s", (_label, value) => {
      expect(isGraphTestStepTarget(value)).toBe(false);
    });
  });

  describe("graphTestStepNodeIds", () => {
    it("returns the de-duplicated ids in request order", () => {
      const target: GraphTestStepTarget = { nodeIds: ["b", "a", "b", "c", "a"] };
      expect(graphTestStepNodeIds(target)).toEqual(["b", "a", "c"]);
    });
  });
});
