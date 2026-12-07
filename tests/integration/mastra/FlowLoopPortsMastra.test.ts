/**
 * @module as-graph/tests/integration/mastra/FlowLoopPortsMastra
 * @summary Real `@mastra/core` integration coverage for the P4-01 flow/loop
 * ports (SAA-2849): batches -> terminal `done`, `core.flow.stopAndError` on the
 * Mastra driver, and the webhook Wait step's suspend contract.
 * @description **Real**: the production `MastraWorkflowCompiler`, real committed
 * `@mastra/core` workflows/steps and real in-memory runs. **Host-injected**: a
 * single assertion-only test step handler for the batches body; the webhook
 * suspend payload is also asserted directly against the compiled step so the
 * contract holds without a live snapshot store. A live Postgres resume is out of
 * scope here (see `MastraResumeSuspend.test.ts`); no live stack is required.
 */
import { describe, it, expect } from "@jest/globals";
import { MastraWorkflowCompiler } from "../../../src/mastra/MastraWorkflowCompiler";
import { createMastraEngineNeutralStepHandlers } from "../../../src/mastra/MastraEngineNeutralStepHandlers";
import type { GraphWorkflowDocument } from "../../../src/shared/graph";
import { document, edge, node, port } from "../../../src/workflows/builders";
import { collectStream, realStepHandler } from "./helpers";

interface RunStream {
  fullStream: AsyncIterable<Record<string, unknown>>;
  result?: Promise<unknown>;
}

interface CompiledRun {
  events: Record<string, unknown>[];
  outcome?: { status?: string; result?: unknown };
  error?: unknown;
}

/** Compiles and runs a document through the real `@mastra/core` runtime. */
async function compileAndRun(
  compiler: MastraWorkflowCompiler,
  source: GraphWorkflowDocument,
  inputData: Record<string, unknown>
): Promise<CompiledRun> {
  const compiled = compiler.compile(source);
  const run = await (
    compiled.workflow as unknown as {
      createRun: (options?: unknown) => Promise<{
        stream: (options?: unknown) => Promise<RunStream>;
      }>;
    }
  ).createRun({ runId: `${source.id}-run` });
  const stream = await run.stream({ inputData });
  const events = await collectStream(stream.fullStream);
  let outcome: CompiledRun["outcome"];
  let error: unknown;
  try {
    outcome = (await stream.result) as CompiledRun["outcome"];
  } catch (caught) {
    error = caught;
  }
  return { events, outcome, error };
}

/** The loop body: echo each `batch` onto the body `result` port. */
function batchesBody(): GraphWorkflowDocument {
  return document({
    id: "mastra-batches-body",
    inputs: [port("batch")],
    outputs: [port("result")],
    nodes: [node("echo", "test.batch.echo")],
    edges: [
      edge("b1", ["workflow", "batch"], ["node", "echo", "value"]),
      edge("b2", ["node", "echo", "result"], ["workflow", "result"]),
    ],
  });
}

/** A single batches node whose body echo returns each batch as `result`. */
function batchesDocument(): GraphWorkflowDocument {
  return document({
    id: "mastra-batches",
    nodes: [
      node(
        "loop",
        "core.loop.batches",
        { batchSize: 2 },
        { loop: { body: batchesBody() } }
      ),
    ],
  });
}

describe("Flow/loop ports on the real Mastra runtime (P4-01)", () => {
  it("runs the batches loop and returns the done aggregate with expected results", async () => {
    const compiler = new MastraWorkflowCompiler({
      stepHandlers: [
        realStepHandler("test.batch.echo", (inputData) => {
          const record = inputData as Record<string, unknown>;
          return { result: record.batch ?? record.value ?? inputData };
        }),
      ],
    });

    const { outcome, error, events } = await compileAndRun(
      compiler,
      batchesDocument(),
      { items: [1, 2, 3, 4, 5] }
    );

    expect(error).toBeUndefined();
    expect(outcome?.status).toBe("success");
    const output = outcome?.result as {
      done?: { results?: unknown; iterations?: number; broken?: boolean };
      results?: unknown;
    };
    expect(output.done).toMatchObject({
      results: [[1, 2], [3, 4], [5]],
      completed: [[1, 2], [3, 4], [5]],
      iterations: 3,
      broken: false,
    });
    expect(output.results).toEqual([[1, 2], [3, 4], [5]]);
    expect(events.map((event) => event.type)).toContain("workflow-finish");
  });

  it("fails the Mastra run when stopAndError executes", async () => {
    const compiler = new MastraWorkflowCompiler({
      stepHandlers: createMastraEngineNeutralStepHandlers(),
    });
    const source = document({
      id: "mastra-stop",
      nodes: [
        node("stop", "core.flow.stopAndError", { message: "Halting the run" }),
      ],
    });

    const { outcome, error, events } = await compileAndRun(compiler, source, {});

    const finish = events.find((event) => event.type === "workflow-finish");
    const finishStatus = (finish?.payload as { workflowStatus?: string })
      ?.workflowStatus;
    expect(finishStatus).not.toBe("success");
    expect(outcome?.status ?? "failed").not.toBe("success");
    if (error) {
      expect(JSON.stringify(error)).toContain("Halting the run");
    }
  });

  it("compiles a webhook Wait into a step that suspends with the webhook payload", async () => {
    const compiler = new MastraWorkflowCompiler();
    const source = document({
      id: "mastra-webhook-wait",
      nodes: [
        node("wait", "core.flow.delay", {
          resumeOn: "webhook",
          timeoutMs: 1000,
        }),
      ],
    });

    const compiled = compiler.compile(source);
    expect(compiled.resumeSchemas.has("wait")).toBe(true);

    const step = compiled.steps.get("wait") as {
      execute: (args: Record<string, unknown>) => Promise<unknown>;
    };
    let suspendPayload: unknown;
    const output = await step.execute({
      inputData: { value: "initial" },
      suspend: async (payload: unknown) => {
        suspendPayload = payload;
      },
    });
    expect(suspendPayload).toEqual({ resumeOn: "webhook", timeoutMs: 1000 });
    expect(output).toEqual({ value: "initial" });
  });

  it("suspends a real in-memory Mastra run on the webhook Wait step", async () => {
    const compiler = new MastraWorkflowCompiler();
    const source = document({
      id: "mastra-webhook-wait-run",
      nodes: [
        node("wait", "core.flow.delay", {
          resumeOn: "webhook",
          timeoutMs: 1000,
        }),
      ],
    });

    const { events } = await compileAndRun(compiler, source, {
      value: "initial",
    });

    const suspended = events.find(
      (event) => event.type === "workflow-step-suspended"
    );
    expect(suspended).toBeDefined();
    expect(JSON.stringify(suspended)).toContain('"resumeOn":"webhook"');

    const finish = events.find((event) => event.type === "workflow-finish");
    expect(
      (finish?.payload as { workflowStatus?: string })?.workflowStatus
    ).toBe("suspended");
  });
});
