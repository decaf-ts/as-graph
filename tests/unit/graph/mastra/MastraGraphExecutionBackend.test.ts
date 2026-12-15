/**
 * @module as-graph/tests/unit/graph/mastra/MastraGraphExecutionBackend
 * @summary Driver tests for `MastraGraphExecutionBackend` (SAA-201 cases 6, 7).
 * @description Proves the backend's seam contract (`local`/`codeMode`), the
 * capability metadata, and workflow listing/lookup over the translated cache.
 */
import { describe, it, expect, jest, afterEach } from "@jest/globals";
import { createStep } from "@mastra/core/workflows";
import { z } from "zod";
import { MastraGraphExecutionBackend } from "../../../../src/mastra/MastraGraphExecutionBackend";
import {
  MASTRA_FEATURE_CAPABILITIES,
  mastraCapabilityOf,
  resolveMastraCapabilities,
} from "../../../../src/mastra/MastraCapabilities";
import type { MastraNodeStepHandler } from "../../../../src/mastra/types";
import {
  GRAPH_MASTRA_UNSUPPORTED_KIND,
  MASTRA_BACKEND_FLAVOUR,
} from "../../../../src/mastra/types";
import {
  MASTRA_OBSERVABILITY_SELECTION_KEY,
  mastraObservabilityEnabledOf,
} from "../../../../src/mastra/MastraObservability";
import { GraphExecutionBackendRegistry } from "../../../../src/engine/execution/GraphExecutionBackendRegistry";
import { GraphExecutionPlanner } from "../../../../src/engine/planning/GraphExecutionPlanner";
import { defineGraphNode } from "../../../../src/engine/catalog/GraphNodeRegistration";
import type { GraphWorkflowDocument } from "../../../../src/shared/graph";
import { document, edge, node, port } from "../../../../src/workflows/builders";
import { freshCatalogue, resolveDocument } from "../engine-fixtures";
import { frameBoundSink, humanApprovalDocument, leafHandler } from "./helpers";

function singleLeafDocument(
  id: string,
  pinnable?: Record<string, unknown>
): GraphWorkflowDocument {
  return document({
    id,
    name: id,
    inputs: [port("value")],
    outputs: [port("result")],
    nodes: [
      node(
        "leaf",
        "test.leaf",
        {},
        pinnable ? { metadata: { pinnable } } : {}
      ),
    ],
    edges: [
      edge("e0", ["workflow", "value"], ["node", "leaf", "value"]),
      edge("e1", ["node", "leaf", "result"], ["workflow", "result"]),
    ],
  });
}

function observingLeafHandler(
  kind: string,
  seen: unknown[]
): MastraNodeStepHandler {
  return {
    kind,
    createStep: (_node, { stepId }) =>
      createStep({
        id: stepId,
        inputSchema: z.any(),
        outputSchema: z.any(),
        execute: async (params: unknown) => {
          seen.push((params as { requestContext?: unknown }).requestContext);
          return {};
        },
      }),
  };
}

async function planFor(source: GraphWorkflowDocument) {
  const catalogue = freshCatalogue();
  await catalogue.register(
    defineGraphNode({
      manifest: {
        kind: "test.leaf",
        display: { name: "test.leaf" },
        inputs: [{ id: "value", label: "value", direction: "input" as const }],
        outputs: [
          { id: "result", label: "result", direction: "output" as const },
        ],
        parameters: [],
      },
      executor: { execute: () => ({}) },
    })
  );
  const resolved = await resolveDocument(source, catalogue);
  return new GraphExecutionPlanner().plan(resolved);
}

function fakePersistence() {
  const replays = { record: jest.fn(async () => undefined) };
  const cache = {
    record: jest.fn(async () => undefined),
    invalidate: jest.fn(async () => undefined),
  };
  const pins = {
    readCached: jest.fn(async () => undefined),
    writeCached: jest.fn(async () => undefined),
  };
  return {
    persistence: {
      config: {},
      adapters: {},
      replays,
      cache,
      pins,
      shutdown: async () => undefined,
    } as never,
    replays,
    cache,
    pins,
  };
}

describe("MastraGraphExecutionBackend", () => {
  afterEach(() => {
    GraphExecutionBackendRegistry.clear();
  });

  it("declares the translated-backend seam contract", () => {
    const backend = new MastraGraphExecutionBackend();

    expect(backend.local).toBe(false);
    expect(backend.codeMode).toBe("hostSide");
    expect(backend.capabilities).toEqual(resolveMastraCapabilities());
    expect(backend.capabilities.workflows).toEqual({
      list: "supported",
      get: "supported",
      create: "supported",
      update: "supported",
      delete: "supported",
      serialize: "supported",
      persist: "not_supported",
      version: "extension_point",
    });
    expect(GraphExecutionBackendRegistry.get(MASTRA_BACKEND_FLAVOUR)).toBe(backend);
  });

  it("exposes every workflow capability row without silent omission", () => {
    expect(mastraCapabilityOf("workflowList")).toBeDefined();
    expect(mastraCapabilityOf("workflowLookup")).toBeDefined();
    expect(mastraCapabilityOf("workflowList")!.verdict).toBe("SUPPORTED");
    expect(mastraCapabilityOf("workflowLookup")!.verdict).toBe("SUPPORTED");
    expect(
      MASTRA_FEATURE_CAPABILITIES.map((row) => row.feature)
    ).toEqual(
      expect.arrayContaining(["workflowList", "workflowLookup"])
    );
    expect(resolveMastraCapabilities()).toEqual({
      codeMode: "hostSide",
      workflows: {
        list: "supported",
        get: "supported",
        create: "supported",
        update: "supported",
        delete: "supported",
        serialize: "supported",
        persist: "not_supported",
        version: "extension_point",
      },
      metrics: {
        runs: "supported",
        scores: "supported",
        traces: "supported",
      },
    });
  });

  it("lists and looks up a translated workflow after execute compiles it", async () => {
    const backend = new MastraGraphExecutionBackend();
    await backend.initialize({ mastra: {} });
    const { sink } = frameBoundSink();
    const source = humanApprovalDocument();

    const result = await backend.execute({
      document: source,
      plan: undefined as never,
      inputs: {},
      options: {} as never,
      events: sink,
    });

    expect(result.workflowId).toBe(source.id);
    const summaries = await backend.listWorkflows();
    expect(summaries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: source.id, name: source.name }),
      ])
    );
    expect((await backend.getWorkflow(source.id)).id).toBe(source.id);
  });

  it("throws GRAPH_MASTRA_UNSUPPORTED_KIND for an unknown workflow id", async () => {
    const backend = new MastraGraphExecutionBackend();
    await backend.initialize({ mastra: {} });

    await expect(backend.getWorkflow("missing")).rejects.toMatchObject({
      graphCode: GRAPH_MASTRA_UNSUPPORTED_KIND,
    });
  });

  it("requires the frame-bound event sink created by the facade", async () => {
    const backend = new MastraGraphExecutionBackend();
    await backend.initialize({ mastra: {} });

    await expect(
      backend.execute({
        document: humanApprovalDocument(),
        plan: undefined as never,
        inputs: {},
        options: {} as never,
        events: {
          emit: async () => {},
          updateObservers: async () => {},
        },
      })
    ).rejects.toMatchObject({ graphCode: GRAPH_MASTRA_UNSUPPORTED_KIND });
  });

  it("fails resume closed when no suspendStateReader is configured", async () => {
    const backend = new MastraGraphExecutionBackend();
    await backend.initialize({ mastra: {} });

    await expect(backend.resume("run-1", { step: "approve" })).rejects.toMatchObject({
      graphCode: GRAPH_MASTRA_UNSUPPORTED_KIND,
    });
  });

  it("clears translated documents on dispose()", async () => {
    const backend = new MastraGraphExecutionBackend();
    await backend.initialize({ mastra: {} });
    const { sink } = frameBoundSink();
    await backend.execute({
      document: humanApprovalDocument(),
      plan: undefined as never,
      inputs: {},
      options: {} as never,
      events: sink,
    });
    expect((await backend.listWorkflows()).length).toBe(1);

    await backend.dispose();

    expect(await backend.listWorkflows()).toEqual([]);
  });

  it("passes the evaluated per-run observability selection to Mastra via RequestContext", async () => {
    const seen: unknown[] = [];
    const backend = new MastraGraphExecutionBackend();
    await backend.initialize({
      mastra: {},
      stepHandlers: [observingLeafHandler("test.leaf", seen)],
    });
    const source = singleLeafDocument("mastra-observability-selection");

    const runWith = async (options: Record<string, unknown>) => {
      seen.length = 0;
      const { sink } = frameBoundSink();
      const result = await backend.execute({
        document: source,
        plan: undefined as never,
        inputs: {},
        options: options as never,
        events: sink,
      });
      expect(result.status).toBe("succeeded");
      expect(seen.length).toBeGreaterThan(0);
      return seen.map((requestContext) =>
        mastraObservabilityEnabledOf(requestContext)
      );
    };

    expect(await runWith({ observability: { level: "off" } })).toEqual([
      false,
    ]);
    expect(
      await runWith({
        observability: { level: "sampled", sampleRate: 0 },
      })
    ).toEqual([false]);
    expect(await runWith({ observability: { level: "full" } })).toEqual([
      true,
    ]);
    expect(
      await runWith({
        observability: { level: "sampled", sampleRate: 1 },
      })
    ).toEqual([true]);
    expect(await runWith({})).toEqual([undefined]);
    expect(
      (seen[0] as { getRaw?: (key: string) => unknown } | undefined)?.getRaw?.(
        MASTRA_OBSERVABILITY_SELECTION_KEY
      )
    ).toBeUndefined();
  });

  it("skips replay snapshot and cache-ledger recording when selectors are false, and records by default", async () => {
    const source = singleLeafDocument("mastra-recording-selectors");
    const runWith = async (options: Record<string, unknown>) => {
      const { persistence, replays, cache } = fakePersistence();
      const backend = new MastraGraphExecutionBackend();
      await backend.initialize({
        mastra: {},
        stepHandlers: [leafHandler("test.leaf")],
        persistence,
      });
      const { sink } = frameBoundSink();
      const result = await backend.execute({
        document: source,
        plan: undefined as never,
        inputs: {},
        options: options as never,
        events: sink,
      });
      expect(result.status).toBe("succeeded");
      return { replays, cache };
    };

    const defaults = await runWith({});
    expect(defaults.replays.record).toHaveBeenCalledTimes(1);
    expect(defaults.cache.record).toHaveBeenCalledTimes(1);
    expect(defaults.cache.invalidate).toHaveBeenCalledTimes(1);

    const disabled = await runWith({ replay: false, cacheLedger: false });
    expect(disabled.replays.record).not.toHaveBeenCalled();
    expect(disabled.cache.record).not.toHaveBeenCalled();
    expect(disabled.cache.invalidate).not.toHaveBeenCalled();
  });

  it("skips pin reads and auto-pin writes when pinning is false, while defaults read and auto-pin", async () => {
    const source = singleLeafDocument("mastra-pinning-selector", {
      enabled: true,
      strategy: "automatic",
      includeDependencies: false,
    });
    const plan = await planFor(source);
    const runWith = async (options: Record<string, unknown>) => {
      const { persistence, pins } = fakePersistence();
      const backend = new MastraGraphExecutionBackend();
      await backend.initialize({
        mastra: {},
        stepHandlers: [leafHandler("test.leaf")],
        persistence,
      });
      const { sink } = frameBoundSink();
      const frame = (
        sink as unknown as {
          frame?: {
            recordNodeResult?: (result: { nodeId: string }) => void;
            nodeResults?: Map<string, unknown>;
          };
        }
      ).frame;
      if (frame) {
        frame.recordNodeResult = (nodeResult) => {
          frame.nodeResults?.set(nodeResult.nodeId, nodeResult);
        };
      }
      const result = await backend.execute({
        document: source,
        plan,
        inputs: {},
        options: { usePinnedValues: true, ...options } as never,
        events: sink,
      });
      expect(result.status).toBe("succeeded");
      return pins;
    };

    const disabled = await runWith({ pinning: false });
    expect(disabled.readCached).not.toHaveBeenCalled();
    expect(disabled.writeCached).not.toHaveBeenCalled();

    const enabled = await runWith({});
    expect(enabled.readCached).toHaveBeenCalled();
    expect(enabled.writeCached).toHaveBeenCalled();
  });
});
