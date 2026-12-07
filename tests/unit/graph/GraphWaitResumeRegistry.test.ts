/**
 * @module as-graph/tests/unit/graph/GraphWaitResumeRegistry.test
 * @summary Unit tests for the local cooperative resume-wait registry backing the
 * `core.flow.delay` Wait node's `resumeOn: "webhook"` mode (P4-01 / SAA-2849).
 * @description Covers register/resolve, the single-waiter-per-run/step rule, the
 * step-less ambiguous case, cancel/clear, and the timeout/abort rejections.
 */
import { describe, it, expect } from "@jest/globals";
import { GraphWaitResumeRegistry } from "../../../src/engine/execution/GraphWaitResumeRegistry";
import { GraphExecutionError } from "../../../src/engine/errors/GraphExecutionError";

/** Captures the synchronous throw from a registry call. */
function captureThrow(fn: () => unknown): GraphExecutionError {
  try {
    fn();
  } catch (error) {
    return error as GraphExecutionError;
  }
  throw new Error("expected the call to throw");
}

describe("GraphWaitResumeRegistry", () => {
  it("registers a wait and resolves it with the caller payload", async () => {
    const registry = new GraphWaitResumeRegistry();
    const pending = registry.wait("run-1", "wait-1");

    expect(registry.has("run-1", "wait-1")).toBe(true);
    expect(registry.has("run-1")).toBe(true);

    const resumed = registry.resume("run-1", "wait-1", { value: "ok" });

    expect(resumed).toEqual({
      runId: "run-1",
      step: "wait-1",
      resumeData: { value: "ok" },
    });
    await expect(pending).resolves.toEqual({ value: "ok" });
    expect(registry.has("run-1", "wait-1")).toBe(false);
  });

  it("resolves the single waiter of a run when no step is named", async () => {
    const registry = new GraphWaitResumeRegistry();
    const pending = registry.wait("run-1", "only");

    const resumed = registry.resume("run-1", undefined, "payload");

    expect(resumed?.step).toBe("only");
    await expect(pending).resolves.toBe("payload");
  });

  it("keeps one waiter per run/step: re-registering replaces the prior waiter", async () => {
    const registry = new GraphWaitResumeRegistry();
    const first = registry.wait("run-1", "step");
    const second = registry.wait("run-1", "step");

    registry.resume("run-1", "step", "second");

    await expect(second).resolves.toBe("second");
    const firstOutcome = await Promise.race([
      first.then(
        () => "resolved",
        () => "rejected"
      ),
      new Promise<string>((resolve) => setTimeout(() => resolve("pending"), 20)),
    ]);
    expect(firstOutcome).toBe("pending");
  });

  it("throws GRAPH_WAIT_RESUME_AMBIGUOUS when a step-less resume matches more than one wait", () => {
    const registry = new GraphWaitResumeRegistry();
    registry.wait("run-1", "a");
    registry.wait("run-1", "b");

    const error = captureThrow(() =>
      registry.resume("run-1", undefined, "payload")
    );

    expect(error.graphCode).toBe("GRAPH_WAIT_RESUME_AMBIGUOUS");
    expect(error.details).toMatchObject({ runId: "run-1" });
    registry.clear();
  });

  it("returns undefined when no waiter matches", () => {
    const registry = new GraphWaitResumeRegistry();
    expect(registry.resume("missing", "step", "payload")).toBeUndefined();
    expect(registry.resume("missing", undefined, "payload")).toBeUndefined();
  });

  it("cancels a waiter without resolving it and clears every waiter", async () => {
    const registry = new GraphWaitResumeRegistry();
    const pending = registry.wait("run-1", "step");

    registry.cancel("run-1", "step");
    expect(registry.has("run-1", "step")).toBe(false);
    expect(registry.resume("run-1", "step", "late")).toBeUndefined();

    const other = registry.wait("run-2", "a");
    registry.wait("run-2", "b");
    registry.clear();
    expect(registry.has("run-2")).toBe(false);
    expect(registry.resume("run-2", "a", "late")).toBeUndefined();

    // Both cancelled promises stay pending rather than resolving.
    const outcome = await Promise.race([
      pending.then(
        () => "resolved",
        () => "rejected"
      ),
      new Promise<string>((resolve) => setTimeout(() => resolve("pending"), 20)),
    ]);
    expect(outcome).toBe("pending");
    void other;
  });

  it("rejects with GRAPH_WAIT_RESUME_TIMEOUT when the timeout elapses", async () => {
    const registry = new GraphWaitResumeRegistry();
    const pending = registry.wait("run-1", "step", 15);

    await expect(pending).rejects.toMatchObject({
      graphCode: "GRAPH_WAIT_RESUME_TIMEOUT",
    });
    expect(registry.has("run-1", "step")).toBe(false);
  });

  it("rejects with GRAPH_DELAY_ABORTED when the run aborts", async () => {
    const registry = new GraphWaitResumeRegistry();
    const controller = new AbortController();
    const pending = registry.wait(
      "run-1",
      "step",
      undefined,
      controller.signal
    );

    controller.abort();

    await expect(pending).rejects.toMatchObject({
      graphCode: "GRAPH_DELAY_ABORTED",
    });
    expect(registry.has("run-1", "step")).toBe(false);
  });

  it("rejects immediately when the signal is already aborted", async () => {
    const registry = new GraphWaitResumeRegistry();
    const controller = new AbortController();
    controller.abort();

    await expect(
      registry.wait("run-1", "step", undefined, controller.signal)
    ).rejects.toMatchObject({ graphCode: "GRAPH_DELAY_ABORTED" });
    expect(registry.has("run-1", "step")).toBe(false);
  });
});
