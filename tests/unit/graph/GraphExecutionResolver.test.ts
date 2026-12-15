/**
 * @module as-graph/tests/unit/graph/GraphExecutionResolver.test
 * @summary SAA-4587 evidence: admission-time execution resolution honours the
 * fixed precedence (override → decorator resolver → snapshot → deployment
 * default), fails closed with typed `GRAPH_DRIVER_*` codes, bounds resolver
 * evaluation, and resolves profiles/features.
 */
import { describe, it, expect, beforeEach } from "@jest/globals";
import type { GraphWorkflowDocument } from "../../../src/shared/graph";
import {
  DEFAULT_GRAPH_NATIVE_FEATURES,
  GRAPH_EXECUTION_RESOLVER_KEY,
  GraphExecutionResolverRegistry,
} from "../../../src/shared/graph";
import {
  GRAPH_EXECUTION_RESOLVER_TIMEOUT_MS,
  resolveGraphExecution,
} from "../../../src/engine/execution/GraphExecutionResolver";

function document(
  execution?: Record<string, unknown>,
  id = "resolver-wf"
): GraphWorkflowDocument {
  return {
    id,
    name: id,
    inputs: [],
    outputs: [],
    nodes: [],
    edges: [],
    ...(execution === undefined
      ? {}
      : { settings: { execution: execution as never } }),
  };
}

/** Registers a resolver config under `<id>:execution` and returns its document. */
function resolverDocument(
  config: Record<string, unknown>,
  snapshot?: Record<string, unknown>,
  id = "resolver-wf"
): GraphWorkflowDocument {
  const ref = GraphExecutionResolverRegistry.refFor(id);
  GraphExecutionResolverRegistry.register(ref, config as never);
  return document(
    { [GRAPH_EXECUTION_RESOLVER_KEY]: ref, ...(snapshot ? { snapshot } : {}) },
    id
  );
}

const DEPLOYMENT = "local";

describe("resolveGraphExecution (SAA-4582)", () => {
  beforeEach(() => {
    GraphExecutionResolverRegistry.clear();
  });

  it("defaults to the deployment driver and profile with no selection", async () => {
    const selection = await resolveGraphExecution({
      document: document(),
      deploymentDefault: DEPLOYMENT,
    });
    expect(selection.requestedEngineId).toBe(DEPLOYMENT);
    expect(selection.source).toBe("deployment");
    expect(selection.profile).toBe("native-balanced");
    expect(selection.nativeFeatures).toEqual(DEFAULT_GRAPH_NATIVE_FEATURES);
    expect(selection.fallbackUsed).toBe(false);
  });

  it("prefers a per-run override over every authored selection", async () => {
    const selection = await resolveGraphExecution({
      document: document({ driver: "mastra" }),
      overrideDriver: "dagster",
      deploymentDefault: DEPLOYMENT,
    });
    expect(selection.requestedEngineId).toBe("dagster");
    expect(selection.source).toBe("override");
  });

  it("uses a literal decorator driver from settings.execution", async () => {
    const selection = await resolveGraphExecution({
      document: document({ driver: "mastra" }),
      deploymentDefault: DEPLOYMENT,
    });
    expect(selection.requestedEngineId).toBe("mastra");
    expect(selection.source).toBe("decorator");
  });

  it("resolves a decorator resolver above the persisted snapshot", async () => {
    const doc = resolverDocument(
      { driver: () => "dagster" },
      { driver: "mastra" },
      "resolver-precedence-wf"
    );
    const selection = await resolveGraphExecution({
      document: doc,
      deploymentDefault: DEPLOYMENT,
    });
    expect(selection.requestedEngineId).toBe("dagster");
    expect(selection.source).toBe("decorator");
  });

  it("lets an override win over a decorator resolver and snapshot", async () => {
    const doc = resolverDocument(
      { driver: () => "dagster" },
      { driver: "mastra" },
      "resolver-override-wf"
    );
    const selection = await resolveGraphExecution({
      document: doc,
      overrideDriver: "local",
      deploymentDefault: DEPLOYMENT,
    });
    expect(selection.requestedEngineId).toBe("local");
    expect(selection.source).toBe("override");
  });

  it("falls through a registered resolver's undefined/null to the snapshot", async () => {
    for (const empty of [undefined, null]) {
      const selection = await resolveGraphExecution({
        document: resolverDocument(
          { driver: () => empty },
          { driver: "mastra" },
          `resolver-${String(empty)}-wf`
        ),
        deploymentDefault: DEPLOYMENT,
      });
      expect(selection.requestedEngineId).toBe("mastra");
      expect(selection.source).toBe("snapshot");
    }
  });

  it("resolves a persisted snapshot when the workflow class is not loaded", async () => {
    const selection = await resolveGraphExecution({
      document: document({
        [GRAPH_EXECUTION_RESOLVER_KEY]: "not-loaded-wf:execution",
        snapshot: { driver: "dagster", profile: "native-throughput" },
      }),
      deploymentDefault: DEPLOYMENT,
    });
    expect(selection.requestedEngineId).toBe("dagster");
    expect(selection.source).toBe("snapshot");
    expect(selection.profile).toBe("native-throughput");
  });

  it("falls through a resolver that returns undefined with no snapshot to the deployment default", async () => {
    const selection = await resolveGraphExecution({
      document: resolverDocument({ driver: () => undefined }),
      deploymentDefault: DEPLOYMENT,
    });
    expect(selection.requestedEngineId).toBe(DEPLOYMENT);
    expect(selection.source).toBe("deployment");
  });

  it("maps `auto` to the deployment default", async () => {
    const selection = await resolveGraphExecution({
      document: document({ driver: "auto" }),
      deploymentDefault: DEPLOYMENT,
    });
    expect(selection.requestedEngineId).toBe(DEPLOYMENT);
  });

  it("fails closed with GRAPH_DRIVER_RESOLVER_FAILED when a resolver throws under strict", async () => {
    const doc = resolverDocument({
      driver: () => {
        throw new Error("boom");
      },
    });
    await expect(
      resolveGraphExecution({ document: doc, deploymentDefault: DEPLOYMENT })
    ).rejects.toMatchObject({ graphCode: "GRAPH_DRIVER_RESOLVER_FAILED" });
  });

  it("admits the deployment default and records fallbackUsed when a resolver throws under fallback default", async () => {
    const selection = await resolveGraphExecution({
      document: resolverDocument({
        driver: () => {
          throw new Error("boom");
        },
        fallback: "default",
      }),
      deploymentDefault: DEPLOYMENT,
    });
    expect(selection.requestedEngineId).toBe(DEPLOYMENT);
    expect(selection.source).toBe("deployment");
    expect(selection.fallbackUsed).toBe(true);
    expect(selection.fallback).toBe("default");
  });

  it("bounds a never-resolving resolver by the configured timeout", async () => {
    expect(GRAPH_EXECUTION_RESOLVER_TIMEOUT_MS).toBe(100);
    const doc = resolverDocument({
      driver: () => new Promise<string>(() => undefined),
    });
    const started = Date.now();
    await expect(
      resolveGraphExecution({
        document: doc,
        deploymentDefault: DEPLOYMENT,
        timeoutMs: 25,
      })
    ).rejects.toMatchObject({ graphCode: "GRAPH_DRIVER_RESOLVER_FAILED" });
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it("rejects a non-string selector with GRAPH_DRIVER_INVALID_SELECTOR", async () => {
    await expect(
      resolveGraphExecution({
        document: document({ driver: 42 }),
        deploymentDefault: DEPLOYMENT,
      })
    ).rejects.toMatchObject({ graphCode: "GRAPH_DRIVER_INVALID_SELECTOR" });
  });

  it("rejects an empty selector with GRAPH_DRIVER_INVALID_SELECTOR", async () => {
    await expect(
      resolveGraphExecution({
        document: document({ driver: "   " }),
        deploymentDefault: DEPLOYMENT,
      })
    ).rejects.toMatchObject({ graphCode: "GRAPH_DRIVER_INVALID_SELECTOR" });
  });

  it("rejects an unknown id against knownDrivers with GRAPH_DRIVER_UNKNOWN", async () => {
    await expect(
      resolveGraphExecution({
        document: document({ driver: "bogus" }),
        deploymentDefault: DEPLOYMENT,
        knownDrivers: new Set([DEPLOYMENT, "mastra"]),
      })
    ).rejects.toMatchObject({ graphCode: "GRAPH_DRIVER_UNKNOWN" });
  });

  it("lets a known id through the allowlist", async () => {
    const selection = await resolveGraphExecution({
      document: document({ driver: "mastra" }),
      deploymentDefault: DEPLOYMENT,
      knownDrivers: new Set([DEPLOYMENT, "mastra"]),
    });
    expect(selection.requestedEngineId).toBe("mastra");
  });

  it("rejects an unknown profile with GRAPH_DRIVER_INVALID_SELECTOR", async () => {
    await expect(
      resolveGraphExecution({
        document: document({ profile: "native-turbo" }),
        deploymentDefault: DEPLOYMENT,
      })
    ).rejects.toMatchObject({ graphCode: "GRAPH_DRIVER_INVALID_SELECTOR" });
  });

  it("resolves observability level and sample rate", async () => {
    const selection = await resolveGraphExecution({
      document: document({
        observability: "sampled",
        observabilitySampleRate: 0.1,
        concurrency: 4.8,
      }),
      deploymentDefault: DEPLOYMENT,
    });
    expect(selection.observability).toEqual({
      level: "sampled",
      sampleRate: 0.1,
    });
    expect(selection.concurrency).toBe(4);
  });

  it("fails closed with GRAPH_DRIVER_RESOLVER_FAILED when the native resolver throws under strict", async () => {
    const doc = resolverDocument({
      native: () => {
        throw new Error("native boom");
      },
    });
    await expect(
      resolveGraphExecution({ document: doc, deploymentDefault: DEPLOYMENT })
    ).rejects.toMatchObject({
      graphCode: "GRAPH_DRIVER_RESOLVER_FAILED",
      details: { field: "native" },
    });
  });

  it("falls through a failing native resolver to the snapshot native override under fallback default", async () => {
    const selection = await resolveGraphExecution({
      document: resolverDocument(
        {
          native: () => {
            throw new Error("native boom");
          },
          fallback: "default",
        },
        { native: { events: { edgeEvents: false } } },
        "native-fallback-snapshot-wf"
      ),
      deploymentDefault: DEPLOYMENT,
    });
    expect(selection.fallbackUsed).toBe(true);
    expect(selection.fallback).toBe("default");
    expect(selection.nativeFeatures.events.edgeEvents).toBe(false);
    expect(selection.nativeFeatures.scheduler).toEqual(
      DEFAULT_GRAPH_NATIVE_FEATURES.scheduler
    );
  });

  it("falls through a failing native resolver to the default native features under fallback default", async () => {
    const selection = await resolveGraphExecution({
      document: resolverDocument(
        {
          native: () => {
            throw new Error("native boom");
          },
          fallback: "default",
        },
        undefined,
        "native-fallback-default-wf"
      ),
      deploymentDefault: DEPLOYMENT,
    });
    expect(selection.fallbackUsed).toBe(true);
    expect(selection.nativeFeatures).toEqual(DEFAULT_GRAPH_NATIVE_FEATURES);
  });

  it("fails closed when only the observabilitySampleRate resolver throws under strict", async () => {
    const doc = resolverDocument({
      observability: "sampled",
      observabilitySampleRate: () => {
        throw new Error("rate boom");
      },
    });
    await expect(
      resolveGraphExecution({ document: doc, deploymentDefault: DEPLOYMENT })
    ).rejects.toMatchObject({
      graphCode: "GRAPH_DRIVER_RESOLVER_FAILED",
      details: { field: "observabilitySampleRate" },
    });
  });

  it.each(["verbose", "silent", "trace"])(
    "rejects invalid observability level %s with GRAPH_DRIVER_INVALID_SELECTOR",
    async (level) => {
      await expect(
        resolveGraphExecution({
          document: document({ observability: level }),
          deploymentDefault: DEPLOYMENT,
        })
      ).rejects.toMatchObject({ graphCode: "GRAPH_DRIVER_INVALID_SELECTOR" });
    }
  );

  it("rejects an invalid resolver-produced observability level with GRAPH_DRIVER_INVALID_SELECTOR", async () => {
    const doc = resolverDocument({ observability: () => "verbose" }, undefined, "observability-invalid-resolver-wf");
    await expect(
      resolveGraphExecution({ document: doc, deploymentDefault: DEPLOYMENT })
    ).rejects.toMatchObject({ graphCode: "GRAPH_DRIVER_INVALID_SELECTOR" });
  });

  it.each([
    ["zero", 0],
    ["negative", -3],
    ["NaN", Number.NaN],
    ["infinite", Number.POSITIVE_INFINITY],
  ])(
    "rejects invalid concurrency (%s) with GRAPH_DRIVER_INVALID_SELECTOR",
    async (_label, concurrency) => {
      await expect(
        resolveGraphExecution({
          document: document({ concurrency }),
          deploymentDefault: DEPLOYMENT,
        })
      ).rejects.toMatchObject({ graphCode: "GRAPH_DRIVER_INVALID_SELECTOR" });
    }
  );

  it("fails closed when a profile resolver throws under strict", async () => {
    const doc = resolverDocument({
      profile: () => {
        throw new Error("profile boom");
      },
    });
    await expect(
      resolveGraphExecution({ document: doc, deploymentDefault: DEPLOYMENT })
    ).rejects.toMatchObject({ graphCode: "GRAPH_DRIVER_RESOLVER_FAILED" });
  });

  it("falls through to the snapshot profile and records fallbackUsed under fallback default", async () => {
    const selection = await resolveGraphExecution({
      document: resolverDocument(
        {
          profile: () => {
            throw new Error("profile boom");
          },
          fallback: "default",
        },
        { profile: "native-throughput" },
        "profile-fallback-snapshot-wf"
      ),
      deploymentDefault: DEPLOYMENT,
    });
    expect(selection.profile).toBe("native-throughput");
    expect(selection.fallbackUsed).toBe(true);
    expect(selection.fallback).toBe("default");
  });

  it("falls through to the default profile and records fallbackUsed under fallback default", async () => {
    const selection = await resolveGraphExecution({
      document: resolverDocument({
        profile: () => {
          throw new Error("profile boom");
        },
        fallback: "default",
      }),
      deploymentDefault: DEPLOYMENT,
    });
    expect(selection.profile).toBe("native-balanced");
    expect(selection.fallbackUsed).toBe(true);
  });

  it("fails closed when an observability resolver throws under strict", async () => {
    const doc = resolverDocument({
      observability: () => {
        throw new Error("observability boom");
      },
    });
    await expect(
      resolveGraphExecution({ document: doc, deploymentDefault: DEPLOYMENT })
    ).rejects.toMatchObject({ graphCode: "GRAPH_DRIVER_RESOLVER_FAILED" });
  });

  it("falls through to the snapshot observability and records fallbackUsed under fallback default", async () => {
    const selection = await resolveGraphExecution({
      document: resolverDocument(
        {
          observability: () => {
            throw new Error("observability boom");
          },
          observabilitySampleRate: () => {
            throw new Error("rate boom");
          },
          fallback: "default",
        },
        { observability: "full", observabilitySampleRate: 0.25 },
        "observability-fallback-wf"
      ),
      deploymentDefault: DEPLOYMENT,
    });
    expect(selection.observability).toEqual({
      level: "full",
      sampleRate: 0.25,
    });
    expect(selection.fallbackUsed).toBe(true);
  });

  it("fails closed when a concurrency resolver throws under strict", async () => {
    const doc = resolverDocument({
      concurrency: () => {
        throw new Error("concurrency boom");
      },
    });
    await expect(
      resolveGraphExecution({ document: doc, deploymentDefault: DEPLOYMENT })
    ).rejects.toMatchObject({ graphCode: "GRAPH_DRIVER_RESOLVER_FAILED" });
  });

  it("falls through to the snapshot concurrency and records fallbackUsed under fallback default", async () => {
    const selection = await resolveGraphExecution({
      document: resolverDocument(
        {
          concurrency: () => {
            throw new Error("concurrency boom");
          },
          fallback: "default",
        },
        { concurrency: 3 },
        "concurrency-fallback-wf"
      ),
      deploymentDefault: DEPLOYMENT,
    });
    expect(selection.concurrency).toBe(3);
    expect(selection.fallbackUsed).toBe(true);
  });

  it("omits the concurrency without snapshot and records fallbackUsed under fallback default", async () => {
    const selection = await resolveGraphExecution({
      document: resolverDocument({
        concurrency: () => {
          throw new Error("concurrency boom");
        },
        fallback: "default",
      }),
      deploymentDefault: DEPLOYMENT,
    });
    expect(selection.concurrency).toBeUndefined();
    expect(selection.fallbackUsed).toBe(true);
  });

  it("fails closed when replay, cacheLedger, or pinning resolvers throw under strict", async () => {
    for (const field of ["replay", "cacheLedger", "pinning"] as const) {
      const doc = resolverDocument(
        {
          [field]: () => {
            throw new Error(`${field} boom`);
          },
        },
        undefined,
        `${field}-strict-wf`
      );
      await expect(
        resolveGraphExecution({ document: doc, deploymentDefault: DEPLOYMENT })
      ).rejects.toMatchObject({ graphCode: "GRAPH_DRIVER_RESOLVER_FAILED" });
    }
  });

  it("falls through failing replay, cacheLedger, and pinning resolvers under fallback default", async () => {
    const selection = await resolveGraphExecution({
      document: resolverDocument(
        {
          replay: () => {
            throw new Error("replay boom");
          },
          cacheLedger: () => {
            throw new Error("cacheLedger boom");
          },
          pinning: () => {
            throw new Error("pinning boom");
          },
          fallback: "default",
        },
        { replay: true, cacheLedger: false, pinning: true },
        "switches-fallback-wf"
      ),
      deploymentDefault: DEPLOYMENT,
    });
    expect(selection.replay).toBe(true);
    expect(selection.cacheLedger).toBe(false);
    expect(selection.pinning).toBe(true);
    expect(selection.fallbackUsed).toBe(true);
  });

  it("bounds a never-resolving concurrency resolver by the configured timeout and fails closed", async () => {
    const doc = resolverDocument({
      concurrency: () => new Promise<number>(() => undefined),
    });
    const started = Date.now();
    await expect(
      resolveGraphExecution({
        document: doc,
        deploymentDefault: DEPLOYMENT,
        timeoutMs: 25,
      })
    ).rejects.toMatchObject({ graphCode: "GRAPH_DRIVER_RESOLVER_FAILED" });
    expect(Date.now() - started).toBeLessThan(1000);
  });
});
