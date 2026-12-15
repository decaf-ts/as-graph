/**
 * @module as-graph/tests/unit/graph/GraphExecutionRoutedCodeModeGateDrivers
 * @summary SAA-4620 item 5 regression: the code-mode admission gate evaluates
 * the concrete driver selected by admission routing, not the deployment default.
 * With a local default, a document routed to the real `DagsterGraphExecutionBackend`
 * fails closed with `GRAPH_CODE_MODE_UNSUPPORTED_BACKEND`, and a document routed
 * to the real `MastraGraphExecutionBackend` without a sandbox evaluator fails
 * closed with `GRAPH_CODE_SANDBOX_NOT_CONFIGURED`.
 */
import { describe, it, expect, afterEach, jest } from "@jest/globals";
import type { GraphWorkflowDocument } from "../../../src/shared/graph";
import { GraphExecutionStatus } from "../../../src/shared/graph";
import { GraphExecutionBackendRegistry } from "../../../src/engine/execution/GraphExecutionBackendRegistry";
import { LocalGraphExecutionBackend } from "../../../src/engine/execution/LocalGraphExecutionBackend";
import type { GraphExecutionBackend } from "../../../src/engine/execution/GraphExecutionBackend";
import { DagsterGraphExecutionBackend } from "../../../src/dagster/DagsterGraphExecutionBackend";
import { MastraGraphExecutionBackend } from "../../../src/mastra/MastraGraphExecutionBackend";
import { GraphNodeExecutorRegistry } from "../../../src/engine/registry/GraphNodeExecutorRegistry";
import {
  bootEngine,
  demoCatalogue,
  linearDocument,
} from "./engine-fixtures";

/** Builds a valid linear document carrying executable code-mode surfaces. */
function codeModeDocument(driver: string): GraphWorkflowDocument {
  const document = linearDocument();
  document.nodes[0].parameters = {
    condition: { type: "code", code: "return $input.a > 0" },
    template: { mode: "expression", expression: "$input.b" },
  };
  document.nodes[1].inputBindings = {
    x: { mode: "expression", expression: "$input.b" },
  };
  document.settings = { execution: { driver } as never };
  return document;
}

async function bootWithDriver(driver: GraphExecutionBackend): Promise<{
  engine: Awaited<ReturnType<typeof bootEngine>>;
  local: LocalGraphExecutionBackend;
}> {
  const local = new LocalGraphExecutionBackend();
  const catalogue = await demoCatalogue();
  const engine = await bootEngine({
    registry: new GraphNodeExecutorRegistry(catalogue),
    backend: local,
    drivers: [driver],
    defaultEngineId: "local",
  });
  return { engine, local };
}

describe("routed code-mode gate with concrete drivers (SAA-4620)", () => {
  afterEach(() => {
    GraphExecutionBackendRegistry.clear();
  });

  it("rejects default-local + routed dagster unsupported with GRAPH_CODE_MODE_UNSUPPORTED_BACKEND", async () => {
    const dagster = new DagsterGraphExecutionBackend();
    const executeSpy = jest.spyOn(dagster, "execute");
    const { engine, local } = await bootWithDriver(dagster);
    const localSpy = jest.spyOn(local, "execute");

    await expect(
      engine.execute(codeModeDocument("dagster"), { a: 1, b: 1 })
    ).rejects.toMatchObject({
      graphCode: "GRAPH_CODE_MODE_UNSUPPORTED_BACKEND",
      details: expect.objectContaining({
        backend: "DagsterGraphExecutionBackend",
      }),
    });

    expect(executeSpy).not.toHaveBeenCalled();
    expect(localSpy).not.toHaveBeenCalled();
  });

  it("rejects default-local + routed mastra hostSide without evaluator with GRAPH_CODE_SANDBOX_NOT_CONFIGURED", async () => {
    const mastra = new MastraGraphExecutionBackend();
    const executeSpy = jest.spyOn(mastra, "execute");
    const { engine, local } = await bootWithDriver(mastra);
    const localSpy = jest.spyOn(local, "execute");

    await expect(
      engine.execute(codeModeDocument("mastra"), { a: 1, b: 1 })
    ).rejects.toMatchObject({
      graphCode: "GRAPH_CODE_SANDBOX_NOT_CONFIGURED",
      details: expect.objectContaining({
        backend: "MastraGraphExecutionBackend",
      }),
    });

    expect(executeSpy).not.toHaveBeenCalled();
    expect(localSpy).not.toHaveBeenCalled();
  });

  it("still admits a code-mode surface routed to the local backend", async () => {
    const dagster = new DagsterGraphExecutionBackend();
    const { engine } = await bootWithDriver(dagster);

    const result = await engine.execute(codeModeDocument("local"), {
      a: 1,
      b: 1,
    });

    expect(result.status).toBe(GraphExecutionStatus.FAILED);
    expect(result.nodeResults.adder.error?.code).toBe(
      "GRAPH_CODE_SANDBOX_NOT_CONFIGURED"
    );
  });
});
