/**
 * @module as-graph/tests/unit/graph/runs/GraphRunConverters.test
 * @summary SAA-4626 verification: run conversion round-trips the admitted
 * `effectiveEngineId` and recovers it for legacy rows from
 * `result.metadata.execution.effectiveEngineId`.
 */
import { describe, it, expect } from "@jest/globals";
import { GraphRunModel } from "../../../../src/shared/graph/GraphRunModel";
import type { GraphRun } from "../../../../src/engine/runs/types";
import {
  modelToRun,
  runToModel,
} from "../../../../src/engine/runs/GraphRunConverters";

function makeRun(extra: Partial<GraphRun> = {}): GraphRun {
  return {
    runId: "converter-run",
    workflowId: "converter-wf",
    ownerUser: null,
    status: "completed",
    createdAt: "2026-01-01T00:00:00.000Z",
    ...extra,
  };
}

function makeModel(extra: Partial<GraphRunModel> = {}): GraphRunModel {
  return new GraphRunModel({
    runId: "legacy-run",
    workflowId: "converter-wf",
    status: "completed",
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    ...extra,
  });
}

describe("GraphRunConverters effectiveEngineId (SAA-4626)", () => {
  it("runToModel persists effectiveEngineId when present and omits it otherwise", () => {
    const withId = runToModel(makeRun({ effectiveEngineId: "local" }));
    expect(withId.effectiveEngineId).toBe("local");

    const withoutId = runToModel(makeRun());
    expect(withoutId.effectiveEngineId).toBeUndefined();
  });

  it("modelToRun restores effectiveEngineId from the persisted column", () => {
    const run = modelToRun(makeModel({ effectiveEngineId: "mastra" }));
    expect(run.effectiveEngineId).toBe("mastra");
  });

  it("modelToRun recovers a legacy row's effectiveEngineId from result.metadata.execution", () => {
    const run = modelToRun(
      makeModel({
        result: {
          status: "completed",
          outputs: { result: 1 },
          metadata: { execution: { effectiveEngineId: "local" } },
        },
      })
    );
    expect(run.effectiveEngineId).toBe("local");
  });

  it("modelToRun prefers the persisted column over legacy result metadata", () => {
    const run = modelToRun(
      makeModel({
        effectiveEngineId: "mastra",
        result: {
          metadata: { execution: { effectiveEngineId: "local" } },
        },
      })
    );
    expect(run.effectiveEngineId).toBe("mastra");
  });

  it("modelToRun leaves effectiveEngineId absent for malformed or empty legacy metadata", () => {
    for (const result of [
      undefined,
      { metadata: { execution: [] } },
      { metadata: { execution: { effectiveEngineId: "   " } } },
      { metadata: { execution: { effectiveEngineId: 42 } } },
      { metadata: { execution: "local" } },
    ]) {
      const run = modelToRun(
        makeModel(result === undefined ? {} : { result: result as never })
      );
      expect(run.effectiveEngineId).toBeUndefined();
    }
  });
});
