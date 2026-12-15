/**
 * @module as-graph/tests/unit/graph/GraphExecutionRoutedCodeModeGate
 * @summary SAA-4625 regression: the code-mode gate evaluates the routed/selected
 * backend, not the deployment default client backend. A local deployment default
 * must not bypass a routed remote `unsupported` or `hostSide` backend, and a
 * local backend remains admitted.
 */
import { describe, it, expect, afterEach } from "@jest/globals";
import type { GraphWorkflowDocument } from "../../../src/shared/graph";
import { GraphExecutionStatus } from "../../../src/shared/graph";
import { GraphExecutionBackendRegistry } from "../../../src/engine/execution/GraphExecutionBackendRegistry";
import { LocalGraphExecutionBackend } from "../../../src/engine/execution/LocalGraphExecutionBackend";
import type {
  GraphBackendExecutionRequest,
  GraphCodeMode,
  GraphExecutionBackend,
} from "../../../src/engine/execution/GraphExecutionBackend";
import type { GraphExecutionResult } from "../../../src/engine/types";
import { GraphNodeExecutorRegistry } from "../../../src/engine/registry/GraphNodeExecutorRegistry";
import {
  bootEngine,
  demoCatalogue,
  linearDocument,
} from "./engine-fixtures";

class RecordingRemoteBackend implements GraphExecutionBackend<
  Record<string, unknown>
> {
  readonly local = false;
  readonly calls: GraphBackendExecutionRequest[] = [];

  constructor(readonly codeMode: GraphCodeMode) {}

  async initialize(): Promise<void> {
    // No collaborators are needed for the gate probe.
  }

  async execute(
    request: GraphBackendExecutionRequest
  ): Promise<GraphExecutionResult> {
    this.calls.push(request);
    return {
      runId: request.options.runId!,
      workflowId: request.document.id || request.document.name,
      status: GraphExecutionStatus.SUCCEEDED,
      document: request.document,
      inputs: request.inputs,
      outputs: {},
      nodeResults: {},
      events: [],
      startedAt: new Date(),
      finishedAt: new Date(),
    };
  }
}

/** Builds a valid linear document carrying executable code-mode surfaces. */
function codeModeDocument(): GraphWorkflowDocument {
  const document = linearDocument();
  document.nodes[0].parameters = {
    condition: { type: "code", code: "return $input.a > 0" },
    template: { mode: "expression", expression: "$input.b" },
  };
  document.nodes[1].inputBindings = {
    x: { mode: "expression", expression: "$input.b" },
  };
  return document;
}

function routedDocument(driver: string): GraphWorkflowDocument {
  const document = codeModeDocument();
  document.settings = { execution: { driver } as never };
  return document;
}

async function bootRoutedEngine(remote: RecordingRemoteBackend): Promise<{
  engine: Awaited<ReturnType<typeof bootEngine>>;
  local: LocalGraphExecutionBackend;
}> {
  GraphExecutionBackendRegistry.register("remote", remote);
  const local = new LocalGraphExecutionBackend();
  const catalogue = await demoCatalogue();
  const engine = await bootEngine({
    registry: new GraphNodeExecutorRegistry(catalogue),
    backend: local,
    drivers: [remote],
    defaultEngineId: "local",
  });
  return { engine, local };
}

describe("routed code-mode gate (SAA-4625)", () => {
  afterEach(() => {
    GraphExecutionBackendRegistry.clear();
  });

  it("rejects a document routed to a remote unsupported backend even when the deployment default is local", async () => {
    const remote = new RecordingRemoteBackend("unsupported");
    const { engine } = await bootRoutedEngine(remote);

    await expect(
      engine.execute(routedDocument("remote"), { a: 1, b: 1 })
    ).rejects.toMatchObject({
      graphCode: "GRAPH_CODE_MODE_UNSUPPORTED_BACKEND",
      details: expect.objectContaining({ backend: "RecordingRemoteBackend" }),
    });
    expect(remote.calls).toHaveLength(0);
  });

  it("rejects a document routed to a remote hostSide backend with no sandbox evaluator", async () => {
    const remote = new RecordingRemoteBackend("hostSide");
    const { engine } = await bootRoutedEngine(remote);

    await expect(
      engine.execute(routedDocument("remote"), { a: 1, b: 1 })
    ).rejects.toMatchObject({
      graphCode: "GRAPH_CODE_SANDBOX_NOT_CONFIGURED",
      details: expect.objectContaining({ backend: "RecordingRemoteBackend" }),
    });
    expect(remote.calls).toHaveLength(0);
  });

  it("keeps admitting a local backend carrying a code-mode surface", async () => {
    const remote = new RecordingRemoteBackend("unsupported");
    const { engine } = await bootRoutedEngine(remote);

    const result = await engine.execute(routedDocument("local"), {
      a: 1,
      b: 1,
    });

    expect(result.status).toBe(GraphExecutionStatus.FAILED);
    expect(result.nodeResults.adder.error?.code).toBe(
      "GRAPH_CODE_SANDBOX_NOT_CONFIGURED"
    );
    expect(remote.calls).toHaveLength(0);
  });
});
