/**
 * @module as-graph/tests/integration/mastra/GraphTestStepMastra
 * @summary SAA-2595 (P1-06 / UI1) verification: Test-step execution through the
 *   real `MastraGraphExecutionBackend` + `MastraWorkflowCompiler`.
 * @description Proves on the Mastra lane that:
 * - a single selected node executes with injected upstream values and only that
 *   node's step runs;
 * - a Test step never auto-pins (while a normal run of the same pinnable node
 *   does), so debug execution cannot mutate the source workflow's pin state.
 *
 * **Real**: the production engine facade, backend, compiler, and `@mastra/core`
 * steps. **Host injected**: the node step handler and an in-memory `pins`
 * repository injected as the backend's persistence surface (the seam under
 * test is the pin store, not the Mastra runtime).
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "@jest/globals";
import { GraphExecutionStatus } from "../../../src/shared/graph/constants";
import { MastraGraphExecutionBackend } from "../../../src/mastra/MastraGraphExecutionBackend";
import type { MastraPersistence } from "../../../src/mastra/MastraPersistence";
import { GraphExecutionBackendRegistry } from "../../../src/engine/execution/GraphExecutionBackendRegistry";
import { GraphNodeExecutorRegistry } from "../../../src/engine/registry/GraphNodeExecutorRegistry";
import { createGraphValueRepository } from "../../../src/engine/store/GraphValueRepository";
import { createRamGraphAdapter } from "../../../src/ram";
import { document, edge, node } from "../../../src/workflows/builders";
import type { GraphWorkflowDocument } from "../../../src/shared/graph";
import { bootEngine, demoCatalogue } from "../../unit/graph/engine-fixtures";
import { realStepHandler, type StepCall } from "./helpers";

jest.setTimeout(60000);

const NODE_KIND = "test.leaf";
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

/** The canonical two-leaf pipeline `first -> second` on the `out`/`in` ports. */
function twoLeafDocument(id: string): GraphWorkflowDocument {
  return document({
    id,
    name: id,
    nodes: [
      node("first", NODE_KIND),
      node("second", NODE_KIND),
    ],
    edges: [edge("e1", ["node", "first", "out"], ["node", "second", "in"])],
  });
}

/**
 * Boots the real engine over a real Mastra backend. The host injects the step
 * handler and, when supplied, an in-memory `pins` persistence repository.
 */
async function bootMastraTestStep(options: {
  calls: StepCall[];
  pins?: ReturnType<typeof createGraphValueRepository>;
}): Promise<Awaited<ReturnType<typeof bootEngine>>> {
  const handler = realStepHandler(
    NODE_KIND,
    (inputData) => ({ out: inputData.in ?? inputData.out }),
    options.calls
  );
  const backend = new MastraGraphExecutionBackend();
  await backend.initialize({
    mastra: {},
    stepHandlers: [handler],
    ...(options.pins
      ? {
          persistence: {
            pins: options.pins,
            adapters: {} as never,
            cache: {
              record: async () => undefined,
              invalidate: async () => undefined,
            },
            replays: { record: async () => undefined },
          } as unknown as MastraPersistence,
        }
      : {}),
  });
  const catalogue = await demoCatalogue({
    [NODE_KIND]: { execute: () => ({}) },
  });
  return bootEngine({
    registry: new GraphNodeExecutorRegistry(catalogue),
    catalogue,
    backend,
  });
}

describe("Mastra Test-step execution (SAA-2595)", () => {
  it("runs only the selected step with injected upstream values", async () => {
    const calls: StepCall[] = [];
    const engine = await bootMastraTestStep({ calls });
    const source = twoLeafDocument("gts-mastra-single");

    const result = await engine.executeTestStep({
      workflow: source,
      target: { nodeIds: ["second"] },
      upstream: { first: { out: "payload" } },
    });

    expect(result.status).toBe(GraphExecutionStatus.SUCCEEDED);
    // Only the selected node's real Mastra step executed.
    expect(calls.map((call) => call.stepId)).toEqual(["second"]);
    expect(calls[0]!.inputData).toEqual({ in: "payload" });
    expect(Object.keys(result.nodeResults)).toEqual(["second"]);
    expect(result.nodeResults["second"]!.outputs).toEqual({ out: "payload" });
    expect(result.testStep.sourceWorkflowId).toBe("gts-mastra-single");
    expect(result.testStep.injectedNodeIds).toEqual(["first"]);
  });

  it("skips auto-pin for a Test step, while a normal run of the same node pins", async () => {
    const calls: StepCall[] = [];
    const pinAdapter = await createRamGraphAdapter("gts-mastra-pins");
    const pins = createGraphValueRepository(pinAdapter);
    const engine = await bootMastraTestStep({ calls, pins });

    const source = document({
      id: "gts-mastra-pin",
      name: "gts-mastra-pin",
      outputs: [{ id: "result" }],
      nodes: [
        node(
          "first",
          NODE_KIND,
          {},
          {
            metadata: {
              pinnable: {
                enabled: true,
                strategy: "automatic",
                includeDependencies: false,
              },
            },
          }
        ),
      ],
      edges: [edge("e_out", ["node", "first", "out"], ["workflow", "result"])],
    });

    const testStep = await engine.executeTestStep({
      workflow: source,
      target: { nodeIds: ["first"] },
    });
    expect(testStep.status).toBe(GraphExecutionStatus.SUCCEEDED);
    const pinsAfterTestStep = await pins.listCached({});
    expect(pinsAfterTestStep).toEqual([]);

    // Control: a normal run of the same automatic-pinnable node does pin, so the
    // zero above proves the Test-step guard, not a disabled pin store.
    const normal = await engine.execute(source, {});
    expect(normal.status).toBe(GraphExecutionStatus.SUCCEEDED);
    const pinsAfterNormalRun = await pins.listCached({});
    expect(pinsAfterNormalRun.length).toBeGreaterThan(0);
  });
});
