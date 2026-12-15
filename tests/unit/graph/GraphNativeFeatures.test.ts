/**
 * @module as-graph/tests/unit/graph/GraphNativeFeatures.test
 * @summary SAA-4587 evidence: the `native-balanced` default equals today's
 * `local` behaviour, `native-throughput` is the lean profile, correctness-
 * mandatory (C0) toggles and unimplemented C3 scheduling/checkpoint fail closed,
 * and unknown C2 keys are ignored (captured for a `CONFIG_IGNORED` event).
 */
import { describe, it, expect } from "@jest/globals";
import type { GraphWorkflowDocument } from "../../../src/shared/graph";
import {
  DEFAULT_GRAPH_NATIVE_FEATURES,
  GRAPH_NATIVE_MANDATORY_KEYS,
  NATIVE_THROUGHPUT_FEATURES,
  graphNativeProfilePreset,
  mergeGraphNativeFeatures,
} from "../../../src/shared/graph";
import { resolveGraphExecution } from "../../../src/engine/execution/GraphExecutionResolver";

function document(
  execution: Record<string, unknown>,
  nodes: GraphWorkflowDocument["nodes"] = []
): GraphWorkflowDocument {
  return {
    id: "native-wf",
    name: "native-wf",
    inputs: [],
    outputs: [],
    nodes,
    edges: [],
    settings: { execution: execution as never },
  };
}

async function resolve(
  execution: Record<string, unknown>,
  nodes: GraphWorkflowDocument["nodes"] = []
) {
  return resolveGraphExecution({
    document: document(execution, nodes),
    deploymentDefault: "local",
  });
}

const PINNABLE_NODE = {
  id: "pinnable",
  kind: "test.pinnable",
  parameters: {},
  metadata: {
    pinnable: {
      enabled: true,
      strategy: "manual",
      includeDependencies: true,
    },
  },
};

const NON_PINNABLE_NODES = [
  [],
  [
    {
      id: "disabled-pin",
      kind: "test.pinnable",
      parameters: {},
      metadata: {
        pinnable: {
          enabled: false,
          strategy: "manual",
          includeDependencies: true,
        },
      },
    },
  ],
  [
    {
      id: "disabled-strategy",
      kind: "test.pinnable",
      parameters: {},
      metadata: {
        pinnable: {
          enabled: true,
          strategy: "disabled",
          includeDependencies: true,
        },
      },
    },
  ],
] as GraphWorkflowDocument["nodes"][];

describe("native profiles and features (DCFG-1…20, SAA-4582)", () => {
  it("native-balanced is exactly the default local feature set", async () => {
    expect(graphNativeProfilePreset("native-balanced")).toBe(
      DEFAULT_GRAPH_NATIVE_FEATURES
    );
    const selection = await resolve({ profile: "native-balanced" });
    expect(selection.profile).toBe("native-balanced");
    expect(selection.nativeFeatures).toEqual(DEFAULT_GRAPH_NATIVE_FEATURES);
  });

  it("native-throughput is the lean profile while keeping C0 mandatory toggles on", async () => {
    const selection = await resolve({ profile: "native-throughput" });
    expect(selection.profile).toBe("native-throughput");
    expect(selection.nativeFeatures).toEqual(NATIVE_THROUGHPUT_FEATURES);
    expect(selection.nativeFeatures.events.mode).toBe("terminal");
    expect(selection.nativeFeatures.events.edgeEvents).toBe(false);
    expect(selection.nativeFeatures.events.outputPayloads).toBe("metadata");
    expect(selection.nativeFeatures.events.retainInResult).toBe("terminal");
    expect(selection.nativeFeatures.telemetry).toEqual({
      spans: false,
      metrics: false,
    });
    expect(selection.nativeFeatures.logging.runLogger).toBe(false);
    expect(selection.nativeFeatures.errorPayload.stack).toBe(false);
    for (const key of GRAPH_NATIVE_MANDATORY_KEYS) {
      const [group, field] = key.split(".");
      const groupValue = (
        selection.nativeFeatures as unknown as Record<string, unknown>
      )[group];
      if (field === undefined) {
        expect(groupValue).not.toBe(false);
      } else {
        expect((groupValue as Record<string, unknown>)[field]).not.toBe(false);
      }
    }
  });

  it.each([
    ["values.validateOutputs", { values: { validateOutputs: false } }],
    ["values.binaryRefs", { values: { binaryRefs: false } }],
    ["abort.poll", { abort: { poll: false } }],
    ["auth.propagate", { auth: { propagate: false } }],
    ["budget", { budget: false }],
  ])("rejects disabling mandatory C0 toggle %s", async (key, native) => {
    await expect(resolve({ native })).rejects.toMatchObject({
      graphCode: "GRAPH_DRIVER_FEATURE_UNSUPPORTED",
      details: { unsupported: expect.arrayContaining([key]) },
    });
  });

  it("rejects eager scheduling (C3) as unsupported", async () => {
    await expect(
      resolve({ native: { scheduler: { kind: "eager" } } })
    ).rejects.toMatchObject({
      graphCode: "GRAPH_DRIVER_FEATURE_UNSUPPORTED",
      details: { unsupported: expect.arrayContaining(["scheduler.kind"]) },
    });
  });

  it("rejects a mid-run checkpoint mode (C3) as unsupported", async () => {
    await expect(
      resolve({ native: { checkpoint: { mode: "node" } } })
    ).rejects.toMatchObject({
      graphCode: "GRAPH_DRIVER_FEATURE_UNSUPPORTED",
      details: { unsupported: expect.arrayContaining(["checkpoint.mode"]) },
    });
  });

  it("ignores an unknown C2 key and reports it once", async () => {
    const selection = await resolve({
      native: { events: { edgeEvents: false }, futureToggle: { on: true } },
    });
    expect(selection.ignoredKeys).toEqual(["futureToggle"]);
    expect(selection.nativeFeatures.events.edgeEvents).toBe(false);
    // The unknown key changed no real feature.
    expect(selection.nativeFeatures.scheduler).toEqual(
      DEFAULT_GRAPH_NATIVE_FEATURES.scheduler
    );
  });

  it("deep-merges a partial override over a profile preset", () => {
    const merged = mergeGraphNativeFeatures("native-throughput", {
      telemetry: { spans: true },
    });
    expect(merged.telemetry.spans).toBe(true);
    expect(merged.telemetry.metrics).toBe(false);
    // Untouched groups keep the throughput preset.
    expect(merged.events.mode).toBe("terminal");
    expect(merged.budget).toBe(true);
  });

  describe("C1 pin toggles fail closed only for pinnable documents", () => {
    const pinToggleCases: Array<[string, Record<string, unknown>]> = [
      ["pinning.reads", { pinning: { reads: false } }],
      ["pinning.fingerprints", { pinning: { fingerprints: false } }],
      ["pinning.writes", { pinning: { writes: "off" } }],
    ];

    it.each(pinToggleCases)(
      "rejects %s when the document declares a pinnable node",
      async (key, native) => {
        await expect(resolve({ native }, [PINNABLE_NODE])).rejects.toMatchObject({
          graphCode: "GRAPH_DRIVER_FEATURE_UNSUPPORTED",
          details: { unsupported: expect.arrayContaining([key]) },
        });
      }
    );

    it.each(pinToggleCases)(
      "allows %s when the document declares no pinnable node",
      async (_key, native) => {
        for (const nodes of NON_PINNABLE_NODES) {
          const selection = await resolve({ native }, nodes);
          expect(selection.requestedEngineId).toBe("local");
        }
      }
    );
  });

  describe("native timing and concurrency validation", () => {
    const invalidCases: Array<[string, string, Record<string, unknown>]> = [
      ["events.coalesceWindowMs", "negative", { events: { coalesceWindowMs: -1 } }],
      ["events.coalesceWindowMs", "NaN", { events: { coalesceWindowMs: Number.NaN } }],
      [
        "events.coalesceWindowMs",
        "infinite",
        { events: { coalesceWindowMs: Number.POSITIVE_INFINITY } },
      ],
      ["scheduler.concurrency", "zero", { scheduler: { concurrency: 0 } }],
      ["scheduler.concurrency", "negative", { scheduler: { concurrency: -2 } }],
      [
        "scheduler.concurrency",
        "NaN",
        { scheduler: { concurrency: Number.NaN } },
      ],
      [
        "scheduler.concurrency",
        "infinite",
        { scheduler: { concurrency: Number.POSITIVE_INFINITY } },
      ],
    ];

    it.each(invalidCases)(
      "rejects invalid %s (%s) with GRAPH_DRIVER_FEATURE_UNSUPPORTED",
      async (key, _label, native) => {
        await expect(resolve({ native })).rejects.toMatchObject({
          graphCode: "GRAPH_DRIVER_FEATURE_UNSUPPORTED",
          details: { unsupported: expect.arrayContaining([key]) },
        });
      }
    );

    it("accepts finite non-negative coalesceWindowMs (zero and positive) and positive scheduler concurrency", async () => {
      const zero = await resolve({
        native: {
          events: { coalesceWindowMs: 0 },
          scheduler: { concurrency: 1 },
        },
      });
      expect(zero.nativeFeatures.events.coalesceWindowMs).toBe(0);
      expect(zero.nativeFeatures.scheduler.concurrency).toBe(1);

      const positive = await resolve({
        native: {
          events: { coalesceWindowMs: 25 },
          scheduler: { concurrency: 64 },
        },
      });
      expect(positive.nativeFeatures.events.coalesceWindowMs).toBe(25);
      expect(positive.nativeFeatures.scheduler.concurrency).toBe(64);
    });

    it("rejects scheduler.concurrency above the 64-node cap with GRAPH_DRIVER_INVALID_SELECTOR", async () => {
      await expect(
        resolve({ native: { scheduler: { concurrency: 65 } } })
      ).rejects.toMatchObject({
        graphCode: "GRAPH_DRIVER_INVALID_SELECTOR",
        details: {
          selector: "scheduler.concurrency",
          concurrency: 65,
          maxConcurrency: 64,
        },
      });
    });
  });
});
