/**
 * @module as-graph/tests/integration/mastra/MastraStepPerNode
 * @summary SAA-2613 step-per-node integration: loops and `core.flow.break`
 * execute through the real `MastraGraphExecutionBackend`/compiler with true
 * early exit, observability for the loop node, and `if`/`switch` regression.
 * @description Real-vs-injected note. **Real**: the production
 * `MastraWorkflowCompiler`, real `@mastra/core` steps/workflows/runs, the
 * production `MastraEventBridge` and `MastraGraphExecutionBackend`. **Host
 * injected**: the frame-bound event sink and the `core.utility.code` handler
 * (the host owns user-code execution). The handler records each invocation so
 * the break assertions prove early exit rather than result truncation.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "@jest/globals";
import { z } from "zod";
import { createStep } from "@mastra/core/workflows";
import {
  GraphExecutionEventType,
  GraphExecutionStatus,
} from "../../../src/shared/graph/constants";
import { MastraGraphExecutionBackend } from "../../../src/mastra/MastraGraphExecutionBackend";
import { MastraWorkflowCompiler } from "../../../src/mastra/MastraWorkflowCompiler";
import { createMastraDefaultStepHandlers } from "../../../src/mastra/MastraDefaultStepHandlers";
import { GraphExecutionBackendRegistry } from "../../../src/engine/execution/GraphExecutionBackendRegistry";
import type { MastraNodeStepHandler } from "../../../src/mastra/types";
import type { GraphWorkflowDocument } from "../../../src/shared/graph";
import { document, edge, node, port } from "../../../src/workflows/builders";
import { foreachBreakDocument } from "../../../src/workflows/basic/foreach-break.workflow";
import { ifSwitchDocument } from "../../../src/workflows/basic/if-switch.workflow";
import { frameSinkHarness, type FrameSinkHarness } from "./helpers";

jest.setTimeout(60000);

const OBSERVABILITY = "MASTRA__OBSERVABILITY__ENABLED";
let observabilityOriginal: string | undefined;

beforeAll(() => {
  observabilityOriginal = process.env[OBSERVABILITY];
  process.env[OBSERVABILITY] = "false";
});

afterAll(() => {
  if (observabilityOriginal === undefined) delete process.env[OBSERVABILITY];
  else process.env[OBSERVABILITY] = observabilityOriginal;
});

afterEach(() => {
  GraphExecutionBackendRegistry.clear();
});

interface CodeCall {
  stepId: string;
  data: unknown;
}

/** A host `core.utility.code` handler that records and applies `transform`. */
function codeHandler(
  calls: CodeCall[],
  transform: (data: unknown) => unknown
): MastraNodeStepHandler {
  return {
    kind: "core.utility.code",
    createStep: (_node, { stepId }) =>
      createStep({
        id: stepId,
        inputSchema: z.any(),
        outputSchema: z.any(),
        execute: async (args: { inputData?: unknown }) => {
          const inputData = (args.inputData ?? {}) as Record<string, unknown>;
          calls.push({ stepId, data: inputData["data"] });
          return { result: transform(inputData["data"]) };
        },
      }),
  };
}

/** Boots the production backend with the default handler set plus the code handler. */
async function bootBackend(
  handler: MastraNodeStepHandler
): Promise<MastraGraphExecutionBackend> {
  const backend = new MastraGraphExecutionBackend();
  await backend.initialize({
    mastra: {},
    stepHandlers: [...createMastraDefaultStepHandlers(), handler],
  });
  return backend;
}

/** Runs a compiled Mastra workflow directly and returns its terminal result. */
async function runCompiledOutput(
  source: GraphWorkflowDocument,
  inputs: Record<string, unknown>,
  runId: string,
  handler: MastraNodeStepHandler
): Promise<{ status?: string; result?: Record<string, unknown> }> {
  const compiler = new MastraWorkflowCompiler({
    stepHandlers: [...createMastraDefaultStepHandlers(), handler],
  });
  const compiled = compiler.compile(source);
  const run = await (
    compiled.workflow as {
      createRun: (options?: unknown) => Promise<{
        stream: (options?: unknown) => Promise<{ result?: Promise<unknown> }>;
        getResult?: () => Promise<unknown>;
      }>;
    }
  ).createRun({ runId });
  const stream = await run.stream({ inputData: inputs });
  const outcome =
    typeof run.getResult === "function"
      ? await run.getResult()
      : await stream.result;
  return outcome as { status?: string; result?: Record<string, unknown> };
}

/** The completed output record a harness recorded for one node id. */
function completedOutputs(
  harness: FrameSinkHarness,
  nodeId: string
): Record<string, unknown> {
  const completed = harness.events.find(
    (event) =>
      event.type === GraphExecutionEventType.NODE_COMPLETED &&
      event.nodeId === nodeId
  );
  const payload = completed?.payload as
    | { outputs?: Record<string, unknown> }
    | undefined;
  return payload?.outputs ?? {};
}

/** The event types a harness recorded for one node id. */
function eventTypesFor(harness: FrameSinkHarness, nodeId: string): string[] {
  return harness.events
    .filter((event) => event.nodeId === nodeId)
    .map((event) => String(event.type));
}

describe("Mastra step-per-node loops and break (SAA-2613)", () => {
  it("stops a foreach body on core.flow.break after the first iteration", async () => {
    const calls: CodeCall[] = [];
    const handler = codeHandler(calls, (data) => Number(data) * 2);
    const backend = await bootBackend(handler);
    const harness = frameSinkHarness("mastra-step-foreach-break");

    const result = await backend.execute({
      document: foreachBreakDocument,
      plan: undefined as never,
      inputs: { items: [1, 2, 3] },
      options: {} as never,
      events: harness.sink,
    });

    expect(result.status).toBe(GraphExecutionStatus.SUCCEEDED);
    const loopOutputs = completedOutputs(harness, "loop");
    expect(loopOutputs).toMatchObject({
      completed: [2],
      results: [2],
      iterations: 1,
      broken: true,
    });
    expect(calls.filter((call) => call.stepId === "double")).toHaveLength(1);
    for (const nodeId of ["loop", "sink"]) {
      expect(eventTypesFor(harness, nodeId)).toEqual(
        expect.arrayContaining([
          GraphExecutionEventType.NODE_STARTED,
          GraphExecutionEventType.NODE_COMPLETED,
        ])
      );
    }

    const direct = await runCompiledOutput(
      foreachBreakDocument,
      { items: [1, 2, 3] },
      "mastra-step-foreach-break-direct",
      handler
    );
    expect(direct.status).toBe("success");
    expect(direct.result).toMatchObject({ collected: [2] });
  });

  it("stamps the loop and break steps with their decafNode metadata", () => {
    const calls: CodeCall[] = [];
    const handler = codeHandler(calls, (data) => Number(data) * 2);
    const compiler = new MastraWorkflowCompiler({
      stepHandlers: [...createMastraDefaultStepHandlers(), handler],
    });
    const compiled = compiler.compile(foreachBreakDocument);
    const loopStep = compiled.steps.get("loop") as {
      metadata?: { decafNode?: unknown };
    };
    expect(loopStep.metadata?.decafNode).toEqual({
      id: "loop",
      kind: "core.loop.foreach",
    });

    const loopNode = foreachBreakDocument.nodes.find(
      (candidate) => candidate.id === "loop"
    );
    const compiledBody = compiler.compile(loopNode!.loop!.body);
    const breakStep = compiledBody.steps.get("stop") as {
      metadata?: { decafNode?: unknown };
    };
    expect(breakStep.metadata?.decafNode).toEqual({
      id: "stop",
      kind: "core.flow.break",
    });
  });

  it.each(["core.loop.while", "core.loop.until"] as const)(
    "stops a %s body with a break after one iteration",
    async (loopKind) => {
      const calls: CodeCall[] = [];
      const handler = codeHandler(calls, (data) => {
        const state = (data ?? {}) as { n?: number };
        return { n: (state.n ?? 0) + 1 };
      });
      const backend = await bootBackend(handler);
      const harness = frameSinkHarness(`mastra-step-${loopKind}-break`);
      const condition =
        loopKind === "core.loop.while"
          ? { op: "lt", left: { path: "n" }, right: { const: 10 } }
          : { op: "gte", left: { path: "n" }, right: { const: 10 } };

      const body = document({
        id: `mastra-step-${loopKind}-body`,
        inputs: [port("state")],
        outputs: [port("state")],
        nodes: [
          node("inc", "core.utility.code"),
          node("stop", "core.flow.break"),
        ],
        edges: [
          edge("b1", ["workflow", "state"], ["node", "inc", "data"]),
          edge("b2", ["node", "inc", "result"], ["node", "stop", "value"]),
          edge("b3", ["node", "inc", "result"], ["workflow", "state"]),
        ],
      });
      const source = document({
        id: `mastra-step-${loopKind}-top`,
        inputs: [port("start")],
        outputs: [port("end")],
        nodes: [
          node(
            "loop",
            loopKind,
            {
              maxIterations: 10,
              inputPort: "state",
              outputPort: "state",
              condition,
            },
            { loop: { body } }
          ),
        ],
        edges: [
          edge("e1", ["workflow", "start"], ["node", "loop", "state"]),
          edge("e2", ["node", "loop", "state"], ["workflow", "end"]),
        ],
      });

      const result = await backend.execute({
        document: source,
        plan: undefined as never,
        inputs: { start: { n: 0 } },
        options: {} as never,
        events: harness.sink,
      });

      expect(result.status).toBe(GraphExecutionStatus.SUCCEEDED);
      const loopOutputs = completedOutputs(harness, "loop");
      expect(loopOutputs).toMatchObject({
        state: { n: 1 },
        broken: true,
      });
      expect(calls.filter((call) => call.stepId === "inc")).toHaveLength(1);
    }
  );

  it("keeps if/switch as steps that route at runtime", async () => {
    const calls: CodeCall[] = [];
    const handler = codeHandler(calls, (data) => Number(data) * 10);
    const backend = await bootBackend(handler);
    const harness = frameSinkHarness("mastra-step-if-switch");

    const result = await backend.execute({
      document: ifSwitchDocument,
      plan: undefined as never,
      inputs: { n: 7 },
      options: {} as never,
      events: harness.sink,
    });

    expect(result.status).toBe(GraphExecutionStatus.SUCCEEDED);
    expect(calls.filter((call) => call.stepId === "big")).toHaveLength(1);
    expect(eventTypesFor(harness, "branch")).toContain(
      GraphExecutionEventType.NODE_COMPLETED
    );
    expect(eventTypesFor(harness, "route")).toContain(
      GraphExecutionEventType.NODE_COMPLETED
    );

    const compiler = new MastraWorkflowCompiler({
      stepHandlers: [...createMastraDefaultStepHandlers(), handler],
    });
    const compiled = compiler.compile(ifSwitchDocument);
    for (const [id, kind] of [
      ["branch", "core.flow.if"],
      ["route", "core.flow.switch"],
    ] as const) {
      const step = compiled.steps.get(id) as {
        metadata?: { decafNode?: unknown };
      };
      expect({ id, decafNode: step.metadata?.decafNode }).toEqual({
        id,
        decafNode: { id, kind },
      });
    }
  });
});
