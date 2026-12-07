/**
 * @module as-graph/execution/GraphWaitResumeRegistry
 * @summary Run/step-keyed cooperative resume waits for the local backend.
 * @description Backs the `core.flow.delay` Wait node's `resumeOn: "webhook"`
 * mode on the built-in local interpreter. A waiting node registers a promise
 * keyed by `runId` + node id; `GraphRunService.resumeRun` delegates to the
 * local backend's `resume()` extension, which resolves the matching waiter with
 * the caller's untrusted `resumeData`. The registry never stores the payload
 * beyond the waiter it resolves, applies an optional timeout
 * (`GRAPH_WAIT_RESUME_TIMEOUT`), and follows the run's abort signal
 * (`GRAPH_DELAY_ABORTED`). Timers are unref'd so a pending wait never holds the
 * process open.
 */
import { GraphExecutionError } from "../errors/GraphExecutionError";
import type { GraphRunId } from "../types";

/** A single pending wait. */
interface PendingGraphResumeWait {
  runId: GraphRunId;
  step: string;
  resolve: (resumeData: unknown) => void;
  reject: (error: unknown) => void;
  timer?: ReturnType<typeof setTimeout>;
  detach?: () => void;
}

/** Result handed back when a waiter is resolved. */
export interface GraphResumedWait {
  /** Run id the waiter belongs to. */
  runId: GraphRunId;
  /** Step/node id the waiter belongs to. */
  step: string;
  /** The untrusted payload supplied by the restore caller. */
  resumeData: unknown;
}

function keyOf(runId: GraphRunId, step: string): string {
  return `${runId}::${step}`;
}

/**
 * Registry of pending local cooperative resume waits.
 */
export class GraphWaitResumeRegistry {
  /** Pending waits keyed by `runId::step`. */
  private readonly pending = new Map<string, PendingGraphResumeWait>();

  /**
   * Registers a wait for a run/step and returns its promise.
   *
   * Re-registering the same `runId`/`step` cancels the previous wait first (its
   * timer is cleared and its promise is left unsettled), mirroring the webhook
   * response registry's one-waiter rule.
   *
   * @param runId - The run whose execution is waiting.
   * @param step - The waiting node/step id.
   * @param timeoutMs - Optional timeout; a positive finite value rejects with
   *   `GRAPH_WAIT_RESUME_TIMEOUT` when it elapses.
   * @param signal - Optional run abort signal; aborting rejects with
   *   `GRAPH_DELAY_ABORTED`.
   * @returns A promise resolved by {@linkcode GraphWaitResumeRegistry.resume}.
   */
  wait(
    runId: GraphRunId,
    step: string,
    timeoutMs?: number,
    signal?: AbortSignal
  ): Promise<unknown> {
    this.cancel(runId, step);
    return new Promise<unknown>((resolve, reject) => {
      const key = keyOf(runId, step);
      const entry: PendingGraphResumeWait = { runId, step, resolve, reject };
      if (timeoutMs !== undefined && Number.isFinite(timeoutMs) && timeoutMs > 0) {
        entry.timer = setTimeout(() => {
          this.pending.delete(key);
          this.detach(entry);
          reject(
            new GraphExecutionError(
              `Wait node '${step}' on run '${runId}' was not resumed within ${timeoutMs}ms`,
              "GRAPH_WAIT_RESUME_TIMEOUT",
              { runId, step, timeoutMs }
            )
          );
        }, timeoutMs);
        entry.timer.unref?.();
      }
      if (signal) {
        const onAbort = (): void => {
          this.pending.delete(key);
          this.detach(entry);
          reject(
            new GraphExecutionError(
              `Wait node '${step}' on run '${runId}' was aborted before it resumed`,
              "GRAPH_DELAY_ABORTED",
              { runId, step }
            )
          );
        };
        if (signal.aborted) {
          onAbort();
          return;
        }
        signal.addEventListener("abort", onAbort, { once: true });
        entry.detach = () => signal.removeEventListener("abort", onAbort);
      }
      this.pending.set(key, entry);
    });
  }

  /**
   * Resolves the waiter for a run/step.
   *
   * @param runId - The run to resume.
   * @param step - The step to resume; when omitted the single pending waiter for
   *   the run is resolved.
   * @param resumeData - The untrusted payload to hand the waiter.
   * @returns The resolved waiter, or `undefined` when no matching wait exists.
   * @throws {GraphExecutionError} `GRAPH_WAIT_RESUME_AMBIGUOUS` when `step` is
   *   omitted and more than one wait is pending for the run.
   */
  resume(
    runId: GraphRunId,
    step: string | undefined,
    resumeData: unknown
  ): GraphResumedWait | undefined {
    const entry = step
      ? this.pending.get(keyOf(runId, step))
      : this.singleForRun(runId);
    if (!entry) return undefined;
    const key = keyOf(entry.runId, entry.step);
    this.pending.delete(key);
    if (entry.timer) clearTimeout(entry.timer);
    this.detach(entry);
    entry.resolve(resumeData);
    return { runId: entry.runId, step: entry.step, resumeData };
  }

  /** Whether any wait is pending for the run (optionally constrained to a step). */
  has(runId: GraphRunId, step?: string): boolean {
    return step
      ? this.pending.has(keyOf(runId, step))
      : [...this.pending.values()].some((entry) => entry.runId === runId);
  }

  /**
   * Cancels a pending wait without resolving it.
   *
   * @param runId - The run whose wait to cancel.
   * @param step - The step whose wait to cancel; when omitted every wait for the
   *   run is cancelled.
   */
  cancel(runId: GraphRunId, step?: string): void {
    const keys = step
      ? [keyOf(runId, step)]
      : [...this.pending.entries()]
          .filter(([, entry]) => entry.runId === runId)
          .map(([key]) => key);
    for (const key of keys) {
      const entry = this.pending.get(key);
      if (!entry) continue;
      if (entry.timer) clearTimeout(entry.timer);
      this.detach(entry);
      this.pending.delete(key);
    }
  }

  /** Cancels every pending wait. */
  clear(): void {
    for (const entry of [...this.pending.values()]) {
      if (entry.timer) clearTimeout(entry.timer);
      this.detach(entry);
    }
    this.pending.clear();
  }

  private singleForRun(runId: GraphRunId): PendingGraphResumeWait | undefined {
    const matches = [...this.pending.values()].filter(
      (entry) => entry.runId === runId
    );
    if (matches.length > 1) {
      throw new GraphExecutionError(
        `Run '${runId}' has more than one pending wait; a resume must name its step`,
        "GRAPH_WAIT_RESUME_AMBIGUOUS",
        { runId, steps: matches.map((entry) => entry.step) }
      );
    }
    return matches[0];
  }

  private detach(entry: PendingGraphResumeWait): void {
    entry.detach?.();
    entry.detach = undefined;
  }
}
