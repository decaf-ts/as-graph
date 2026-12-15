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
  GRAPH_MAX_NODE_CONCURRENCY,
  GraphExecutionResolverRegistry,
} from "../../../src/shared/graph";
import {
  GRAPH_EXECUTION_RESOLVER_TIMEOUT_MS,
  GRAPH_MAX_NODE_CONCURRENCY as RESOLVER_GRAPH_MAX_NODE_CONCURRENCY,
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

/** Builds a document with one pinnable (or explicitly non-pinnable) node. */
function documentWithPinnableNode(
  pinnable: unknown,
  execution?: Record<string, unknown>,
  id = "resolver-pinnable-wf"
): GraphWorkflowDocument {
  return documentWithPinnableNodes(
    [pinnableNode(pinnable)],
    execution,
    id
  );
}

/** Builds one test node, optionally carrying `@pinnable` metadata. */
function pinnableNode(
  pinnable?: unknown,
  extra: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    id: "pinnable",
    kind: "test.pinnable",
    parameters: {},
    ...(pinnable === undefined ? {} : { metadata: { pinnable } }),
    ...extra,
  };
}

/** Builds a minimal nested workflow body with the given nodes. */
function bodyDocument(
  nodes: Array<Record<string, unknown>>,
  id = "resolver-body-wf"
): GraphWorkflowDocument {
  return {
    id,
    name: id,
    inputs: [],
    outputs: [],
    nodes,
    edges: [],
  } as unknown as GraphWorkflowDocument;
}

/** Builds a document whose top-level nodes are supplied directly. */
function documentWithPinnableNodes(
  nodes: Array<Record<string, unknown>>,
  execution?: Record<string, unknown>,
  id = "resolver-nested-pinnable-wf"
): GraphWorkflowDocument {
  return {
    id,
    name: id,
    inputs: [],
    outputs: [],
    nodes,
    edges: [],
    ...(execution === undefined
      ? {}
      : { settings: { execution: execution as never } }),
  } as unknown as GraphWorkflowDocument;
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

  it("rejects an unregistered resolver reference with GRAPH_DRIVER_INVALID_SELECTOR instead of falling back to the snapshot", async () => {
    await expect(
      resolveGraphExecution({
        document: document({
          [GRAPH_EXECUTION_RESOLVER_KEY]: "not-loaded-wf:execution",
          snapshot: { driver: "dagster", profile: "native-throughput" },
        }),
        deploymentDefault: DEPLOYMENT,
      })
    ).rejects.toMatchObject({
      graphCode: "GRAPH_DRIVER_INVALID_SELECTOR",
      details: { resolver: "not-loaded-wf:execution", reason: "unregistered" },
    });
  });

  it.each([
    ["number", 42],
    ["null", null],
    ["object", { ref: "resolver-wf:execution" }],
    ["empty string", ""],
    ["whitespace", "   "],
  ])(
    "rejects a malformed $resolver reference (%s) with GRAPH_DRIVER_INVALID_SELECTOR",
    async (_label, ref) => {
      await expect(
        resolveGraphExecution({
          document: document(
            {
              [GRAPH_EXECUTION_RESOLVER_KEY]: ref,
              snapshot: { driver: "dagster" },
            },
            "malformed-resolver-wf"
          ),
          deploymentDefault: DEPLOYMENT,
        })
      ).rejects.toMatchObject({
        graphCode: "GRAPH_DRIVER_INVALID_SELECTOR",
        details: { reason: "malformed" },
      });
    }
  );

  it("rejects a cross-workflow spoofed $resolver reference with GRAPH_DRIVER_INVALID_SELECTOR", async () => {
    const ref = GraphExecutionResolverRegistry.refFor("owner-wf");
    GraphExecutionResolverRegistry.register(
      ref,
      { driver: "dagster" },
      "owner-wf"
    );
    const spoofed = document(
      {
        [GRAPH_EXECUTION_RESOLVER_KEY]: ref,
        snapshot: { driver: "mastra" },
      },
      "victim-wf"
    );
    await expect(
      resolveGraphExecution({ document: spoofed, deploymentDefault: DEPLOYMENT })
    ).rejects.toMatchObject({
      graphCode: "GRAPH_DRIVER_INVALID_SELECTOR",
      details: {
        resolver: ref,
        owner: "owner-wf",
        reason: "workflow-mismatch",
      },
    });
  });

  it("binds a resolver registered without an explicit owner to the reference tag prefix", async () => {
    const ref = GraphExecutionResolverRegistry.refFor("prefix-bound-wf");
    GraphExecutionResolverRegistry.register(ref, { driver: "mastra" });
    expect(GraphExecutionResolverRegistry.ownerOf(ref)).toBe("prefix-bound-wf");
    const selection = await resolveGraphExecution({
      document: document(
        { [GRAPH_EXECUTION_RESOLVER_KEY]: ref },
        "prefix-bound-wf"
      ),
      deploymentDefault: DEPLOYMENT,
    });
    expect(selection.requestedEngineId).toBe("mastra");
    expect(selection.source).toBe("decorator");
  });

  it("resolves a valid workflow-bound resolver reference above a snapshot", async () => {
    const doc = resolverDocument(
      { driver: () => "dagster" },
      { driver: "mastra" },
      "valid-bound-ref-wf"
    );
    const selection = await resolveGraphExecution({
      document: doc,
      deploymentDefault: DEPLOYMENT,
    });
    expect(selection.requestedEngineId).toBe("dagster");
    expect(selection.source).toBe("decorator");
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

  it.each([
    ["literal loose", { fallback: "loose" }],
    ["literal number", { fallback: 42 }],
    ["literal null", { fallback: null }],
  ])(
    "rejects malformed %s fallback selector with GRAPH_DRIVER_INVALID_SELECTOR",
    async (label, execution) => {
      await expect(
        resolveGraphExecution({
          document: document(
            execution,
            `malformed-fallback-${label.replace(/\s+/g, "-")}-wf`
          ),
          deploymentDefault: DEPLOYMENT,
        })
      ).rejects.toMatchObject({
        graphCode: "GRAPH_DRIVER_INVALID_SELECTOR",
        details: { fallback: execution.fallback },
      });
    }
  );

  it.each([
    ["loose", "loose"],
    ["number", 42],
  ])(
    "rejects resolver-produced malformed fallback (%s) with GRAPH_DRIVER_INVALID_SELECTOR",
    async (label, value) => {
      const doc = resolverDocument(
        { fallback: () => value },
        undefined,
        `malformed-fallback-resolver-${label}-wf`
      );
      await expect(
        resolveGraphExecution({ document: doc, deploymentDefault: DEPLOYMENT })
      ).rejects.toMatchObject({
        graphCode: "GRAPH_DRIVER_INVALID_SELECTOR",
        details: { fallback: value },
      });
    }
  );

  it("fails closed with GRAPH_DRIVER_RESOLVER_FAILED when the fallback resolver throws", async () => {
    const doc = resolverDocument(
      {
        fallback: () => {
          throw new Error("fallback boom");
        },
      },
      undefined,
      "fallback-throw-wf"
    );
    await expect(
      resolveGraphExecution({ document: doc, deploymentDefault: DEPLOYMENT })
    ).rejects.toMatchObject({
      graphCode: "GRAPH_DRIVER_RESOLVER_FAILED",
      details: { field: "fallback" },
    });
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
    ["off array", ["off"]],
    ["sampled array", ["sampled"]],
    ["full array", ["full"]],
    ["number", 1],
    ["boolean", true],
  ])(
    "rejects non-string/unaccepted observability literal (%s) with GRAPH_DRIVER_INVALID_SELECTOR",
    async (_label, level) => {
      await expect(
        resolveGraphExecution({
          document: document({ observability: level }),
          deploymentDefault: DEPLOYMENT,
        })
      ).rejects.toMatchObject({
        graphCode: "GRAPH_DRIVER_INVALID_SELECTOR",
        details: { observability: level },
      });
    }
  );

  it.each([
    ["off array", ["off"]],
    ["sampled array", ["sampled"]],
    ["full array", ["full"]],
    ["number", 1],
    ["boolean", true],
  ])(
    "rejects non-string/unaccepted resolver-produced observability (%s) with GRAPH_DRIVER_INVALID_SELECTOR",
    async (label, level) => {
      const doc = resolverDocument(
        { observability: () => level },
        undefined,
        `observability-resolver-${label.replace(/\s+/g, "-")}-wf`
      );
      await expect(
        resolveGraphExecution({ document: doc, deploymentDefault: DEPLOYMENT })
      ).rejects.toMatchObject({
        graphCode: "GRAPH_DRIVER_INVALID_SELECTOR",
        details: { observability: level },
      });
    }
  );

  it.each([
    ["string", "0.5"],
    ["boolean", true],
    ["NaN", Number.NaN],
    ["positive infinity", Number.POSITIVE_INFINITY],
    ["negative infinity", Number.NEGATIVE_INFINITY],
    ["below zero", -0.01],
    ["above one", 1.01],
  ])(
    "rejects invalid observabilitySampleRate (%s) with GRAPH_DRIVER_INVALID_SELECTOR",
    async (_label, sampleRate) => {
      await expect(
        resolveGraphExecution({
          document: document({
            observability: "sampled",
            observabilitySampleRate: sampleRate,
          }),
          deploymentDefault: DEPLOYMENT,
        })
      ).rejects.toMatchObject({ graphCode: "GRAPH_DRIVER_INVALID_SELECTOR" });
    }
  );

  it("rejects an invalid resolver-produced observabilitySampleRate with GRAPH_DRIVER_INVALID_SELECTOR", async () => {
    const doc = resolverDocument(
      {
        observability: "sampled",
        observabilitySampleRate: () => 1.5,
      },
      undefined,
      "observability-invalid-rate-resolver-wf"
    );
    await expect(
      resolveGraphExecution({ document: doc, deploymentDefault: DEPLOYMENT })
    ).rejects.toMatchObject({ graphCode: "GRAPH_DRIVER_INVALID_SELECTOR" });
  });

  it("validates observabilitySampleRate even when no observability level is declared", async () => {
    await expect(
      resolveGraphExecution({
        document: document({ observabilitySampleRate: -0.5 }),
        deploymentDefault: DEPLOYMENT,
      })
    ).rejects.toMatchObject({ graphCode: "GRAPH_DRIVER_INVALID_SELECTOR" });
  });

  it.each([0, 1])(
    "accepts the boundary observabilitySampleRate %s",
    async (sampleRate) => {
      const selection = await resolveGraphExecution({
        document: document({
          observability: "sampled",
          observabilitySampleRate: sampleRate,
        }),
        deploymentDefault: DEPLOYMENT,
      });
      expect(selection.observability).toEqual({
        level: "sampled",
        sampleRate,
      });
    }
  );

  it.each([
    ["zero", 0],
    ["fraction below one", 0.5],
    ["negative", -3],
    ["NaN", Number.NaN],
    ["infinite", Number.POSITIVE_INFINITY],
    ["string", "2"],
    ["null", null],
    ["above cap", GRAPH_MAX_NODE_CONCURRENCY + 1],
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

  it("re-exports the shared 64-node concurrency cap", () => {
    expect(GRAPH_MAX_NODE_CONCURRENCY).toBe(64);
    expect(RESOLVER_GRAPH_MAX_NODE_CONCURRENCY).toBe(
      GRAPH_MAX_NODE_CONCURRENCY
    );
  });

  it("accepts top-level concurrency at the cap and rejects cap+1 with GRAPH_DRIVER_INVALID_SELECTOR", async () => {
    const accepted = await resolveGraphExecution({
      document: document(
        { concurrency: GRAPH_MAX_NODE_CONCURRENCY },
        "concurrency-cap-wf"
      ),
      deploymentDefault: DEPLOYMENT,
    });
    expect(accepted.concurrency).toBe(GRAPH_MAX_NODE_CONCURRENCY);

    await expect(
      resolveGraphExecution({
        document: document(
          { concurrency: GRAPH_MAX_NODE_CONCURRENCY + 1 },
          "concurrency-over-cap-wf"
        ),
        deploymentDefault: DEPLOYMENT,
      })
    ).rejects.toMatchObject({
      graphCode: "GRAPH_DRIVER_INVALID_SELECTOR",
      details: {
        concurrency: GRAPH_MAX_NODE_CONCURRENCY + 1,
        maxConcurrency: GRAPH_MAX_NODE_CONCURRENCY,
      },
    });
  });

  it("accepts native.scheduler.concurrency at the cap and rejects cap+1 with GRAPH_DRIVER_INVALID_SELECTOR", async () => {
    const accepted = await resolveGraphExecution({
      document: document(
        { native: { scheduler: { concurrency: GRAPH_MAX_NODE_CONCURRENCY } } },
        "scheduler-concurrency-cap-wf"
      ),
      deploymentDefault: DEPLOYMENT,
    });
    expect(accepted.nativeFeatures.scheduler.concurrency).toBe(
      GRAPH_MAX_NODE_CONCURRENCY
    );

    await expect(
      resolveGraphExecution({
        document: document(
          {
            native: {
              scheduler: { concurrency: GRAPH_MAX_NODE_CONCURRENCY + 1 },
            },
          },
          "scheduler-concurrency-over-cap-wf"
        ),
        deploymentDefault: DEPLOYMENT,
      })
    ).rejects.toMatchObject({
      graphCode: "GRAPH_DRIVER_INVALID_SELECTOR",
      details: {
        selector: "scheduler.concurrency",
        concurrency: GRAPH_MAX_NODE_CONCURRENCY + 1,
        maxConcurrency: GRAPH_MAX_NODE_CONCURRENCY,
      },
    });
  });

  const malformedLiteralSelectors: Array<[string, Record<string, unknown>]> = [
    ["driver number", { driver: 42 }],
    ["driver null", { driver: null }],
    ["driver empty", { driver: "" }],
    ["profile number", { profile: 42 }],
    ["profile null", { profile: null }],
    ["profile unknown", { profile: "native-turbo" }],
    ["observability null", { observability: null }],
    ["observability number", { observability: 1 }],
    ["observability unknown", { observability: "trace" }],
    [
      "observabilitySampleRate null",
      { observability: "sampled", observabilitySampleRate: null },
    ],
    [
      "observabilitySampleRate string",
      { observability: "sampled", observabilitySampleRate: "0.5" },
    ],
    [
      "observabilitySampleRate out of range",
      { observability: "sampled", observabilitySampleRate: 1.5 },
    ],
    ["concurrency null", { concurrency: null }],
    ["concurrency string", { concurrency: "2" }],
    ["concurrency fraction below one", { concurrency: 0.5 }],
    ["concurrency above cap", { concurrency: GRAPH_MAX_NODE_CONCURRENCY + 1 }],
    ["replay null", { replay: null }],
    ["replay string", { replay: "true" }],
    ["cacheLedger null", { cacheLedger: null }],
    ["cacheLedger number", { cacheLedger: 1 }],
    ["pinning null", { pinning: null }],
    ["pinning string", { pinning: "true" }],
  ];

  it.each(malformedLiteralSelectors)(
    "rejects malformed literal %s with GRAPH_DRIVER_INVALID_SELECTOR under strict and fallback default",
    async (label, execution) => {
      for (const fallback of [undefined, "default"] as const) {
        const suffix = fallback ?? "strict";
        await expect(
          resolveGraphExecution({
            document: document(
              { ...(fallback ? { fallback } : {}), ...execution },
              `malformed-literal-${label.replace(/\s+/g, "-")}-${suffix}-wf`
            ),
            deploymentDefault: DEPLOYMENT,
          })
        ).rejects.toMatchObject({
          graphCode: "GRAPH_DRIVER_INVALID_SELECTOR",
        });
      }
    }
  );

  it.each([
    ["string", "native"],
    ["array", []],
    ["null", null],
  ])(
    "rejects non-object native literal (%s) with GRAPH_DRIVER_INVALID_SELECTOR",
    async (label, native) => {
      await expect(
        resolveGraphExecution({
          document: document(
            { native },
            `native-nonobject-literal-${label}-wf`
          ),
          deploymentDefault: DEPLOYMENT,
        })
      ).rejects.toMatchObject({ graphCode: "GRAPH_DRIVER_INVALID_SELECTOR" });
    }
  );

  it.each([
    ["string", "native"],
    ["array", []],
  ])(
    "rejects non-object resolver-produced native (%s) with GRAPH_DRIVER_INVALID_SELECTOR",
    async (label, native) => {
      const doc = resolverDocument(
        { native: () => native },
        undefined,
        `native-nonobject-resolver-${label}-wf`
      );
      await expect(
        resolveGraphExecution({ document: doc, deploymentDefault: DEPLOYMENT })
      ).rejects.toMatchObject({ graphCode: "GRAPH_DRIVER_INVALID_SELECTOR" });
    }
  );

  it.each([
    ["events string", { events: "off" }, "native.events"],
    ["events array", { events: [] }, "native.events"],
    ["scheduler null", { scheduler: null }, "native.scheduler"],
    ["pinning number", { pinning: 1 }, "native.pinning"],
    ["budget string", { budget: "true" }, "native.budget"],
    ["budget number", { budget: 1 }, "native.budget"],
  ])(
    "rejects malformed native selector %s with GRAPH_DRIVER_INVALID_SELECTOR",
    async (label, native, field) => {
      await expect(
        resolveGraphExecution({
          document: document(
            { native },
            `native-malformed-section-${label.replace(/\s+/g, "-")}-wf`
          ),
          deploymentDefault: DEPLOYMENT,
        })
      ).rejects.toMatchObject({
        graphCode: "GRAPH_DRIVER_INVALID_SELECTOR",
        details: { field },
      });
    }
  );

  it.each([
    ["events.mode", { events: { mode: "bogus" } }],
    ["events.edgeEvents", { events: { edgeEvents: "yes" } }],
    ["events.coalesceWindowMs", { events: { coalesceWindowMs: -1 } }],
    ["telemetry.spans", { telemetry: { spans: "false" } }],
    ["telemetry.metrics", { telemetry: { metrics: 0 } }],
    ["pinning.reads", { pinning: { reads: "no" } }],
    ["pinning.writes", { pinning: { writes: "sometimes" } }],
    ["scheduler.kind", { scheduler: { kind: "eager" } }],
    ["scheduler.concurrency", { scheduler: { concurrency: 0 } }],
    ["values.validateOutputs", { values: { validateOutputs: false } }],
  ])(
    "rejects invalid inner native field %s with GRAPH_DRIVER_FEATURE_UNSUPPORTED",
    async (key, native) => {
      await expect(
        resolveGraphExecution({
          document: document(
            { native },
            `native-inner-field-${key.replace(/\./g, "-")}-wf`
          ),
          deploymentDefault: DEPLOYMENT,
        })
      ).rejects.toMatchObject({
        graphCode: "GRAPH_DRIVER_FEATURE_UNSUPPORTED",
        details: { unsupported: expect.arrayContaining([key]) },
      });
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

  it("fails closed with GRAPH_DRIVER_FEATURE_UNSUPPORTED when pinning is disabled on a document with pinnable nodes", async () => {
    const doc = documentWithPinnableNode(
      { enabled: true, strategy: "manual" },
      { pinning: false },
      "pinning-disabled-pinnable-wf"
    );
    await expect(
      resolveGraphExecution({ document: doc, deploymentDefault: DEPLOYMENT })
    ).rejects.toMatchObject({
      graphCode: "GRAPH_DRIVER_FEATURE_UNSUPPORTED",
      details: { unsupported: ["pinning"] },
    });
  });

  it("resolves pinning false when the document declares no pinnable nodes", async () => {
    const selection = await resolveGraphExecution({
      document: documentWithPinnableNode(
        undefined,
        { pinning: false },
        "pinning-disabled-no-pinnable-wf"
      ),
      deploymentDefault: DEPLOYMENT,
    });
    expect(selection.pinning).toBe(false);
  });

  it("resolves pinning false when the only node explicitly disables pinning", async () => {
    const selection = await resolveGraphExecution({
      document: documentWithPinnableNode(
        { enabled: false, strategy: "manual" },
        { pinning: false },
        "pinning-disabled-explicit-wf"
      ),
      deploymentDefault: DEPLOYMENT,
    });
    expect(selection.pinning).toBe(false);
  });

  it("resolves pinning true when the document declares pinnable nodes", async () => {
    const selection = await resolveGraphExecution({
      document: documentWithPinnableNode(
        { enabled: true, strategy: "manual" },
        { pinning: true },
        "pinning-enabled-pinnable-wf"
      ),
      deploymentDefault: DEPLOYMENT,
    });
    expect(selection.pinning).toBe(true);
  });

  it("fails closed when pinning is disabled and a top-level node has truthy non-object pinnable metadata", async () => {
    const doc = documentWithPinnableNode(
      true,
      { pinning: false },
      "pinning-disabled-truthy-pinnable-wf"
    );
    await expect(
      resolveGraphExecution({ document: doc, deploymentDefault: DEPLOYMENT })
    ).rejects.toMatchObject({
      graphCode: "GRAPH_DRIVER_FEATURE_UNSUPPORTED",
      details: { unsupported: ["pinning"] },
    });
  });

  it("fails closed when pinning is disabled and a nested loop-body node is pinnable", async () => {
    const doc = documentWithPinnableNodes(
      [
        pinnableNode(undefined, {
          id: "loop",
          loop: {
            body: bodyDocument([
              pinnableNode(
                { enabled: true, strategy: "manual" },
                { id: "nested-loop-pinnable" }
              ),
            ]),
          },
        }),
      ],
      { pinning: false },
      "pinning-disabled-nested-loop-pinnable-wf"
    );
    await expect(
      resolveGraphExecution({ document: doc, deploymentDefault: DEPLOYMENT })
    ).rejects.toMatchObject({
      graphCode: "GRAPH_DRIVER_FEATURE_UNSUPPORTED",
      details: { unsupported: ["pinning"] },
    });
  });

  it.each(["try", "catch", "finally"] as const)(
    "fails closed when pinning is disabled and an errorBoundary %s node is pinnable",
    async (branch) => {
      const doc = documentWithPinnableNodes(
        [
          pinnableNode(undefined, {
            id: "boundary",
            errorBoundary: {
              [branch]: bodyDocument([
                pinnableNode(
                  { enabled: true, strategy: "manual" },
                  { id: `nested-${branch}-pinnable` }
                ),
              ]),
            },
          }),
        ],
        { pinning: false },
        `pinning-disabled-boundary-${branch}-pinnable-wf`
      );
      await expect(
        resolveGraphExecution({ document: doc, deploymentDefault: DEPLOYMENT })
      ).rejects.toMatchObject({
        graphCode: "GRAPH_DRIVER_FEATURE_UNSUPPORTED",
        details: { unsupported: ["pinning"] },
      });
    }
  );

  it("resolves pinning false when nested loop-body and boundary nodes are not pinnable", async () => {
    const doc = documentWithPinnableNodes(
      [
        pinnableNode(undefined, {
          id: "loop",
          loop: {
            body: bodyDocument([pinnableNode(undefined, { id: "plain-loop" })]),
          },
          errorBoundary: {
            try: bodyDocument([pinnableNode(undefined, { id: "plain-try" })]),
            catch: bodyDocument([pinnableNode(undefined, { id: "plain-catch" })]),
            finally: bodyDocument([
              pinnableNode(undefined, { id: "plain-finally" }),
            ]),
          },
        }),
      ],
      { pinning: false },
      "pinning-disabled-nested-plain-wf"
    );
    const selection = await resolveGraphExecution({
      document: doc,
      deploymentDefault: DEPLOYMENT,
    });
    expect(selection.pinning).toBe(false);
  });

  it.each([
    ["enabled false", { enabled: false, strategy: "manual" }],
    ["strategy disabled", { strategy: "disabled" }],
  ])(
    "resolves pinning false when the only nested loop-body node explicitly disables pinning (%s)",
    async (label, pinnable) => {
      const doc = documentWithPinnableNodes(
        [
          pinnableNode(undefined, {
            id: "loop",
            loop: {
              body: bodyDocument([
                pinnableNode(pinnable, { id: "nested-disabled-loop" }),
              ]),
            },
          }),
        ],
        { pinning: false },
        `pinning-disabled-nested-loop-${label.replace(/\s+/g, "-")}-wf`
      );
      const selection = await resolveGraphExecution({
        document: doc,
        deploymentDefault: DEPLOYMENT,
      });
      expect(selection.pinning).toBe(false);
    }
  );

  it.each([
    ["enabled false", { enabled: false, strategy: "manual" }],
    ["strategy disabled", { strategy: "disabled" }],
  ])(
    "resolves pinning false when the only nested boundary node explicitly disables pinning (%s)",
    async (label, pinnable) => {
      const doc = documentWithPinnableNodes(
        [
          pinnableNode(undefined, {
            id: "boundary",
            errorBoundary: {
              try: bodyDocument([
                pinnableNode(pinnable, { id: "nested-disabled-try" }),
              ]),
            },
          }),
        ],
        { pinning: false },
        `pinning-disabled-nested-boundary-${label.replace(/\s+/g, "-")}-wf`
      );
      const selection = await resolveGraphExecution({
        document: doc,
        deploymentDefault: DEPLOYMENT,
      });
      expect(selection.pinning).toBe(false);
    }
  );

  it("fails closed when pinning is disabled and an inline sub-workflow child has a pinnable node", async () => {
    const inlineChild = bodyDocument(
      [
        pinnableNode(
          { enabled: true, strategy: "manual" },
          { id: "inline-subworkflow-pinnable" }
        ),
      ],
      "resolver-inline-subworkflow-child-wf"
    );
    const doc = documentWithPinnableNodes(
      [
        pinnableNode(undefined, {
          id: "sub",
          kind: "core.flow.executeSubWorkflow",
          parameters: { workflow: inlineChild },
        }),
      ],
      { pinning: false },
      "pinning-disabled-inline-subworkflow-pinnable-wf"
    );
    await expect(
      resolveGraphExecution({ document: doc, deploymentDefault: DEPLOYMENT })
    ).rejects.toMatchObject({
      graphCode: "GRAPH_DRIVER_FEATURE_UNSUPPORTED",
      details: { unsupported: ["pinning"] },
    });
  });

  it("fails closed when pinning is disabled and a loop inside an inline sub-workflow child has a pinnable node", async () => {
    const inlineChild = bodyDocument(
      [
        pinnableNode(undefined, {
          id: "inner-loop",
          loop: {
            body: bodyDocument([
              pinnableNode(
                { enabled: true, strategy: "manual" },
                { id: "inline-subworkflow-loop-pinnable" }
              ),
            ]),
          },
        }),
      ],
      "resolver-inline-subworkflow-loop-child-wf"
    );
    const doc = documentWithPinnableNodes(
      [
        pinnableNode(undefined, {
          id: "sub",
          kind: "core.flow.executeSubWorkflow",
          parameters: { workflow: inlineChild },
        }),
      ],
      { pinning: false },
      "pinning-disabled-inline-subworkflow-loop-pinnable-wf"
    );
    await expect(
      resolveGraphExecution({ document: doc, deploymentDefault: DEPLOYMENT })
    ).rejects.toMatchObject({
      graphCode: "GRAPH_DRIVER_FEATURE_UNSUPPORTED",
      details: { unsupported: ["pinning"] },
    });
  });

  it("resolves pinning false when an inline sub-workflow child has no pinnable nodes", async () => {
    const inlineChild = bodyDocument(
      [pinnableNode(undefined, { id: "inline-plain" })],
      "resolver-inline-subworkflow-plain-child-wf"
    );
    const doc = documentWithPinnableNodes(
      [
        pinnableNode(undefined, {
          id: "sub",
          kind: "core.flow.executeSubWorkflow",
          parameters: { workflow: inlineChild },
        }),
      ],
      { pinning: false },
      "pinning-disabled-inline-subworkflow-plain-wf"
    );
    const selection = await resolveGraphExecution({
      document: doc,
      deploymentDefault: DEPLOYMENT,
    });
    expect(selection.pinning).toBe(false);
  });

  it("guards against cycles while inspecting inline sub-workflow children", async () => {
    const inlineChild = bodyDocument([], "resolver-inline-subworkflow-cycle-wf");
    inlineChild.nodes.push(
      pinnableNode(undefined, {
        id: "self",
        kind: "core.flow.executeSubWorkflow",
        parameters: { workflow: inlineChild },
      }) as never
    );
    const doc = documentWithPinnableNodes(
      [
        pinnableNode(undefined, {
          id: "sub",
          kind: "core.flow.executeSubWorkflow",
          parameters: { workflow: inlineChild },
        }),
      ],
      { pinning: false },
      "pinning-disabled-inline-subworkflow-cycle-wf"
    );
    const selection = await resolveGraphExecution({
      document: doc,
      deploymentDefault: DEPLOYMENT,
    });
    expect(selection.pinning).toBe(false);
  });

  const booleanSelectors = ["replay", "cacheLedger", "pinning"] as const;
  const invalidBooleanValues: Array<[string, unknown]> = [
    ["string false", "false"],
    ["zero", 0],
    ["array true", ["true"]],
  ];

  for (const field of booleanSelectors) {
    it.each(invalidBooleanValues)(
      `rejects non-boolean literal ${field} selector (%s) with GRAPH_DRIVER_INVALID_SELECTOR`,
      async (_label, value) => {
        await expect(
          resolveGraphExecution({
            document: document(
              { [field]: value },
              `selector-${field}-invalid-literal-wf`
            ),
            deploymentDefault: DEPLOYMENT,
          })
        ).rejects.toMatchObject({
          graphCode: "GRAPH_DRIVER_INVALID_SELECTOR",
          details: { [field]: value },
        });
      }
    );

    it.each(invalidBooleanValues)(
      `rejects non-boolean resolver-produced ${field} selector (%s) with GRAPH_DRIVER_INVALID_SELECTOR`,
      async (label, value) => {
        const doc = resolverDocument(
          { [field]: () => value },
          undefined,
          `selector-${field}-invalid-resolver-${label.replace(/\s+/g, "-")}-wf`
        );
        await expect(
          resolveGraphExecution({ document: doc, deploymentDefault: DEPLOYMENT })
        ).rejects.toMatchObject({
          graphCode: "GRAPH_DRIVER_INVALID_SELECTOR",
          details: { [field]: value },
        });
      }
    );

    it.each([true, false])(
      `resolves valid boolean literal ${field} selector %s`,
      async (value) => {
        const selection = await resolveGraphExecution({
          document: document(
            { [field]: value },
            `selector-${field}-valid-literal-wf`
          ),
          deploymentDefault: DEPLOYMENT,
        });
        expect(selection[field]).toBe(value);
      }
    );

    it.each([true, false])(
      `resolves valid boolean resolver-produced ${field} selector %s`,
      async (value) => {
        const doc = resolverDocument(
          { [field]: () => value },
          undefined,
          `selector-${field}-valid-resolver-${String(value)}-wf`
        );
        const selection = await resolveGraphExecution({
          document: doc,
          deploymentDefault: DEPLOYMENT,
        });
        expect(selection[field]).toBe(value);
      }
    );
  }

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
