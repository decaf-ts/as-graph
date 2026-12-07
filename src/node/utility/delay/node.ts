/**
 * @module as-graph/nodes/utility/delay
 * @summary Delay utility node declaration (DECAF-32 §22.2.2).
 * @description Delay — pauses execution for a configured duration. The node
 * carries exactly one configuration property (`timeoutMs`), one input, and one
 * output; it always forwards its input unchanged (passthrough).
 */
import { model, required } from "@decaf-ts/decorator-validation";
import { uielement } from "@decaf-ts/ui-decorators";
import { input, node, output } from "../../../shared/graph";
import { GraphNode, graphDefaultInput } from "../../base";
import type { GraphExecutionContext } from "../../../engine/execution/GraphExecutionContext";
import { GraphExecutionError } from "../../../engine/errors/GraphExecutionError";
import { GraphInputError } from "../../../engine/errors/GraphInputError";
import { GRAPH_DELAY_MAX_MS } from "../../../engine/constants";
import type {
  GraphExecutionValues,
  GraphNodeExecutionRequest,
} from "../../../engine/types";

/** Inputs accepted by the delay node. */
export type DelayFlowInput = Record<string, unknown>;

/** Outputs produced by the delay node. */
export interface DelayFlowOutput {
  value: unknown;
}

/**
 * Clamps a requested delay to the engine ceiling.
 *
 * @param requested - The configured `timeoutMs` value.
 * @param maxDelayMs - The ceiling. Defaults to {@link GRAPH_DELAY_MAX_MS}.
 * @returns The delay to wait, `0` when the request is not a positive number.
 */
export function clampGraphDelayMs(
  requested: unknown,
  maxDelayMs: number = GRAPH_DELAY_MAX_MS
): number {
  const value = typeof requested === "string" ? Number(requested) : requested;
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return 0;
  }
  return Math.min(Math.floor(value), maxDelayMs);
}

/**
 * Waits `delayMs`, rejecting as soon as the run is aborted.
 *
 * @param delayMs - The time to wait, in milliseconds.
 * @param signal - The run's abort signal, when it has one.
 * @returns A promise settled when the delay elapsed.
 * @throws {GraphExecutionError} `GRAPH_DELAY_ABORTED` when `signal` aborts first.
 */
export function waitForGraphDelay(
  delayMs: number,
  signal?: AbortSignal
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const aborted = (): GraphExecutionError =>
      new GraphExecutionError(
        "Delay node was aborted before its wait elapsed",
        "GRAPH_DELAY_ABORTED",
        { delayMs }
      );
    if (signal?.aborted) {
      reject(aborted());
      return;
    }
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(aborted());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, delayMs);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * How a Wait/Delay node is resumed.
 *
 * - `duration` waits for `timeoutMs` in-process (the pre-existing behaviour).
 * - `date` waits until the instant named by `resumeAt`.
 * - `webhook` suspends until an external resume supplies `resumeData` (the
 *   Mastra driver through its suspend/resume seam; the local driver through the
 *   backend's cooperative wait registry).
 */
export type GraphWaitResumeMode = "duration" | "date" | "webhook";

/** Resume modes the delay node accepts. */
export const GRAPH_WAIT_RESUME_MODES: readonly GraphWaitResumeMode[] = [
  "duration",
  "date",
  "webhook",
];

/**
 * Normalises a configured `resumeOn` value.
 *
 * @param value - The raw `resumeOn` input/parameter.
 * @returns The resume mode, defaulting to `duration` when unset.
 * @throws {GraphInputError} When the value is not a supported mode.
 */
export function resolveGraphWaitResumeMode(
  value: unknown
): GraphWaitResumeMode {
  if (value === undefined || value === null || value === "") return "duration";
  if (
    typeof value === "string" &&
    (GRAPH_WAIT_RESUME_MODES as readonly string[]).includes(value)
  ) {
    return value as GraphWaitResumeMode;
  }
  throw new GraphInputError(
    `Unsupported Wait resume mode '${String(value)}'; expected one of ${GRAPH_WAIT_RESUME_MODES.join(
      ", "
    )}`
  );
}

/**
 * Resolves the delay, in milliseconds, from now until a configured resume
 * instant.
 *
 * Accepts a `Date`, an epoch-millisecond `number`, or an ISO-8601 / parseable
 * `string`. An instant in the past yields `0` (the node continues immediately).
 *
 * @param value - The raw `resumeAt` input/parameter.
 * @param now - The reference instant in epoch milliseconds. Defaults to `Date.now()`.
 * @returns The non-negative wait, in milliseconds.
 * @throws {GraphInputError} When `resumeAt` is missing or not a valid instant.
 */
export function graphWaitUntilMs(
  value: unknown,
  now: number = Date.now()
): number {
  let target: number | undefined;
  if (value instanceof Date) {
    target = value.getTime();
  } else if (typeof value === "number") {
    target = value;
  } else if (typeof value === "string" && value.trim() !== "") {
    const parsed = Date.parse(value);
    target = Number.isFinite(parsed) ? parsed : Number(value);
  }
  if (target === undefined || !Number.isFinite(target)) {
    throw new GraphInputError(
      "Wait node with resumeOn 'date' requires a valid resumeAt date/timestamp"
    );
  }
  return Math.max(0, Math.floor(target - now));
}

/**
 * Extracts the value a resume payload should forward.
 *
 * A structured payload has its `value` member used when present (matching the
 * human-approval/HITL resume shape); any other payload is forwarded as-is, and
 * a missing payload keeps the node's original input.
 *
 * @param resumeData - The untrusted resume payload.
 * @param fallback - The original node input used when no payload was supplied.
 * @returns The value the node emits on its `value` output.
 */
export function graphWaitResumeValue(
  resumeData: unknown,
  fallback: unknown
): unknown {
  if (resumeData === undefined) return fallback;
  if (
    resumeData &&
    typeof resumeData === "object" &&
    Object.prototype.hasOwnProperty.call(resumeData, "value")
  ) {
    return (resumeData as Record<string, unknown>)["value"];
  }
  return resumeData;
}

/**
 * Delay utility node: pauses execution for a configured duration.
 */
@node("core.flow.delay", {
  kind: "core.flow.delay",
  category: "Utility",
  color: "#0d9488",
  icon: "ti-clock-hour-4",
  width: 96,
  height: 96,
  labels: ["flow", "delay", "wait"],
  metadata: {
    title: "graph.node.utility.delay.name",
    description:
      "graph.node.utility.delay.description",
  },
})
@model()
export class DelayFlowNode extends GraphNode<DelayFlowInput, DelayFlowOutput> {
  /**
   * Waits according to the configured `resumeOn` mode, then forwards the input.
   *
   * - `duration` waits for `timeoutMs`, clamped to {@link GRAPH_DELAY_MAX_MS}.
   * - `date` waits until the `resumeAt` instant (no cap; the run resumes at that
   *   time and the value is forwarded).
   * - `webhook` registers a cooperative wait with the active backend and
   *   forwards the `resumeData` supplied through `GraphRunService.resumeRun`
   *   (or the original input when none was supplied). A backend that cannot
   *   wait fails closed with `GRAPH_WAIT_RESUME_UNSUPPORTED`.
   *
   * Every mode follows the run's abort signal: a cancelled run stops waiting
   * immediately and fails with `GRAPH_DELAY_ABORTED` instead of holding its
   * worker.
   *
   * @param {GraphNodeExecutionRequest<DelayFlowInput>} request - Execution request carrying the `value` input.
   * @param {GraphExecutionContext} context - Run-scoped context supplying the abort signal and backend.
   * @return {Promise<GraphExecutionValues>} The forwarded input value (or resume payload) under `value`.
   * @throws {GraphInputError} When `resumeOn`/`resumeAt` are invalid.
   * @throws {GraphExecutionError} `GRAPH_WAIT_RESUME_UNSUPPORTED` when a webhook wait has no capable backend.
   * @throws {GraphExecutionError} `GRAPH_DELAY_ABORTED` when the run is cancelled during the wait.
   */
  override async execute(
    request: GraphNodeExecutionRequest<DelayFlowInput>,
    context: GraphExecutionContext
  ): Promise<GraphExecutionValues> {
    const mode = resolveGraphWaitResumeMode(this.resumeOn);

    if (mode === "webhook") {
      const backend = context?.engine?.backend;
      if (!backend || typeof backend.waitForResume !== "function") {
        throw new GraphExecutionError(
          "Wait node with resumeOn 'webhook' requires a backend that supports cooperative resume waits",
          "GRAPH_WAIT_RESUME_UNSUPPORTED",
          { nodeId: request.nodeId }
        );
      }
      const timeoutMs = clampGraphDelayMs(this.timeoutMs);
      const resumeData = await backend.waitForResume(
        context.runId,
        request.nodeId,
        timeoutMs > 0 ? timeoutMs : undefined,
        context.abortSignal
      );
      return {
        value: graphWaitResumeValue(
          resumeData,
          graphDefaultInput(request.inputs)
        ),
      };
    }

    const delayMs =
      mode === "date"
        ? graphWaitUntilMs(this.resumeAt)
        : clampGraphDelayMs(this.timeoutMs);
    if (delayMs > 0) {
      await waitForGraphDelay(delayMs, context?.abortSignal);
    }
    return { value: graphDefaultInput(request.inputs) };
  }

  /** Input value forwarded unchanged after the delay. */
  @required()
  @input({ handle: "value" })
  value!: unknown;

  /** Delay duration in milliseconds enforced around this node's execution. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.utility.delay.fields.timeoutMs.label",
    type: "number",
  })
  @input({ handle: "timeoutMs", userControlled: true, type: "number" })
  timeoutMs?: number;

  /**
   * How the wait resumes: `duration` (default), `date`, or `webhook`.
   *
   * `duration` uses `timeoutMs`; `date` uses `resumeAt`; `webhook` suspends
   * until an external resume supplies the payload.
   */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.utility.delay.fields.resumeOn.label",
    type: "text",
  })
  @input({ handle: "resumeOn", userControlled: true })
  resumeOn?: GraphWaitResumeMode | string;

  /** ISO-8601 timestamp (or epoch milliseconds) the `date` mode waits for. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.utility.delay.fields.resumeAt.label",
    placeholder: "graph.node.utility.delay.fields.resumeAt.placeholder",
    type: "text",
  })
  @input({ handle: "resumeAt", userControlled: true })
  resumeAt?: string | number | Date;

  /** Output carrying the unchanged input value (or the resume payload). */
  @required()
  @output({ handle: "value" })
  valueOut!: unknown;
}
