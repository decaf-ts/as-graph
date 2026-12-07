/**
 * @module as-graph/tests/integration/graph/GraphBreakSignalRun.test
 * @summary SAA-2590 / report 08 §2.4 control-signal compatibility at run level:
 * a `GraphBreakSignal` raised inside a loop body is NOT reported as a failed
 * run. The loop terminates early, the run succeeds, and the partial results are
 * served.
 * @description
 * Executes the persisted `fixture-foreach-break` demo workflow through the real
 * built-in engine (isolated-vm sandbox included) and asserts the run status is
 * `succeeded` with `broken === true` and the partial `collected: [2]` output.
 * This complements the unit-level identity/early-termination test
 * (`tests/unit/graph/GraphBreakSignalCompatibility.test.ts`).
 */
import { describe, it, expect } from "@jest/globals";

import { runFixtureDocument } from "../../fixtures/workflow-engine";
import { executableBasicWorkflowFixtures } from "../../../src/workflows";

describe("GraphBreakSignal is not a failed run (SAA-2590)", () => {
  it("completes the loop early and reports success with partial results", async () => {
    const fixture = executableBasicWorkflowFixtures.find(
      (candidate) => candidate.id === "fixture-foreach-break"
    );
    expect(fixture).toBeDefined();

    const result = await runFixtureDocument(
      fixture!.document,
      fixture!.inputs ?? {}
    );

    // A cooperative break must not surface as a workflow failure.
    expect(result.status).toBe("succeeded");
    expect(result.nodeResults.loop.outputs.broken).toBe(true);
    expect(result.nodeResults.loop.outputs.iterations).toBe(1);
    expect(result.outputs.collected).toEqual([2]);
  }, 120000);
});
