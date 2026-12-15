/**
 * @module as-graph/tests/unit/graph/GraphNativeFeaturesApplication.test
 * @summary SAA-4613 evidence: the local/native driver actively applies the
 * DCFG-9/10/15/17 and scheduler-concurrency toggles at execution time.
 */
import { describe, it, expect } from "@jest/globals";
import { metrics, trace } from "@opentelemetry/api";
import {
  AggregationTemporality,
  InMemoryMetricExporter,
  MeterProvider,
  PeriodicExportingMetricReader,
} from "@opentelemetry/sdk-metrics";
import {
  InMemorySpanExporter,
  NodeTracerProvider,
  SimpleSpanProcessor,
} from "@opentelemetry/sdk-trace-node";

import type {
  GraphExecutionEvent,
  GraphNativeDriverFeatures,
  GraphNodeInstance,
  GraphNodeManifest,
  GraphWorkflowDocument,
} from "../../../src/shared/graph";
import {
  GraphExecutionEventType,
  graphObservabilityEnabled,
  mergeGraphNativeFeatures,
} from "../../../src/shared/graph";
import { GraphNodeExecutorRegistry } from "../../../src/engine/registry/GraphNodeExecutorRegistry";
import { defineGraphNode } from "../../../src/engine/catalog/GraphNodeRegistration";
import type { GraphNodeExecutor } from "../../../src/engine/execution/GraphNodeExecutor";
import { GraphPinningService } from "../../../src/engine/pinning/GraphPinningService";
import { GraphPinningPolicy } from "../../../src/engine/pinning/GraphPinningPolicy";
import { GraphPinningDependencyResolver } from "../../../src/engine/pinning/GraphPinningDependencyResolver";
import { createGraphValueRepository } from "../../../src/engine/store/GraphValueRepository";
import { GraphRunLogger } from "../../../src/log/GraphRunLogger";
import { createRamGraphAdapter } from "../../../src/ram";
import { graphMetrics } from "../../../src/engine/telemetry/GraphTelemetry";
import {
  bootEngine,
  documentEdge,
  documentNode,
  documentPort,
  freshCatalogue,
} from "./engine-fixtures";

type KindSpec = {
  kind: string;
  inputs?: string[];
  outputs?: string[];
  metadata?: GraphNodeManifest["metadata"];
  execute: GraphNodeExecutor["execute"];
};

function nativeFeatures(
  overrides: Parameters<typeof mergeGraphNativeFeatures>[1]
): GraphNativeDriverFeatures {
  return mergeGraphNativeFeatures(undefined, overrides);
}

async function buildHarness(
  kinds: KindSpec[],
  options: { valueAdapter?: unknown } = {}
): Promise<{
  engine: Awaited<ReturnType<typeof bootEngine>>;
  events: GraphExecutionEvent[];
}> {
  const catalogue = freshCatalogue();
  for (const spec of kinds) {
    await catalogue.register(
      defineGraphNode({
        manifest: {
          kind: spec.kind,
          display: { name: spec.kind },
          inputs: (spec.inputs ?? []).map((id) => ({
            id,
            label: id,
            direction: "input" as const,
          })),
          outputs: (spec.outputs ?? []).map((id) => ({
            id,
            label: id,
            direction: "output" as const,
          })),
          parameters: [],
          ...(spec.metadata ? { metadata: spec.metadata } : {}),
        },
        executor: { execute: spec.execute },
      })
    );
  }
  const events: GraphExecutionEvent[] = [];
  const engine = await bootEngine({
    registry: new GraphNodeExecutorRegistry(catalogue),
    ...(options.valueAdapter
      ? { valueAdapter: options.valueAdapter as never }
      : {}),
  });
  engine.observe({
    refresh: async (event) => {
      events.push(event);
    },
  });
  return { engine, events };
}

function singleNodeDocument(
  workflowId: string,
  kind: string,
  extra: Partial<GraphNodeInstance> = {}
): GraphWorkflowDocument {
  return {
    id: workflowId,
    name: workflowId,
    inputs: [documentPort("value")],
    outputs: [documentPort("result")],
    nodes: [documentNode("node", kind, {}, extra)],
    edges: [
      documentEdge("e0", ["workflow", "value"], ["node", "node", "value"]),
      documentEdge("e1", ["node", "node", "result"], ["workflow", "result"]),
    ],
  };
}

function singleNodeDocumentWithExecution(
  workflowId: string,
  kind: string,
  execution: Record<string, unknown>
): GraphWorkflowDocument {
  return {
    ...singleNodeDocument(workflowId, kind),
    settings: { execution: execution as never },
  };
}

function twoNodeChain(
  workflowId: string,
  firstKind: string,
  secondKind: string,
  options: {
    firstId?: string;
    secondId?: string;
    secondMetadata?: Record<string, unknown>;
  } = {}
): GraphWorkflowDocument {
  const firstId = options.firstId ?? "first";
  const secondId = options.secondId ?? "second";
  return {
    id: workflowId,
    name: workflowId,
    inputs: [documentPort("value")],
    outputs: [documentPort("result")],
    nodes: [
      documentNode(firstId, firstKind),
      documentNode(
        secondId,
        secondKind,
        {},
        options.secondMetadata ? { metadata: options.secondMetadata } : {}
      ),
    ],
    edges: [
      documentEdge("e0", ["workflow", "value"], ["node", firstId, "value"]),
      documentEdge(
        "e1",
        ["node", firstId, "result"],
        ["node", secondId, "value"]
      ),
      documentEdge("e2", ["node", secondId, "result"], ["workflow", "result"]),
    ],
  };
}

function parallelDocument(
  workflowId: string,
  rootKind: string,
  branchKind: string,
  branchCount: number
): GraphWorkflowDocument {
  const branches = Array.from({ length: branchCount }, (_, index) => ({
    id: `branch-${index}`,
  }));
  return {
    id: workflowId,
    name: workflowId,
    inputs: [documentPort("value")],
    outputs: [documentPort("result")],
    nodes: [
      documentNode("root", rootKind),
      ...branches.map((branch) => documentNode(branch.id, branchKind)),
    ],
    edges: [
      documentEdge("e0", ["workflow", "value"], ["node", "root", "value"]),
      ...branches.map((branch, index) =>
        documentEdge(
          `e-in-${index}`,
          ["node", "root", "out"],
          ["node", branch.id, "value"]
        )
      ),
      ...branches.map((branch, index) =>
        documentEdge(
          `e-out-${index}`,
          ["node", branch.id, "result"],
          ["workflow", "result"]
        )
      ),
    ],
  };
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

interface TelemetryCapture<T> {
  result: T;
  spans: ReturnType<InMemorySpanExporter["getFinishedSpans"]>;
  metricCounts: Record<string, number>;
}

function metricCountsOf(
  exporter: InMemoryMetricExporter
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const resource of exporter.getMetrics()) {
    for (const scope of resource.scopeMetrics) {
      for (const metric of scope.metrics) {
        let total = 0;
        const points = metric.dataPoints as unknown as Array<{
          value?: number | { count?: number };
        }>;
        for (const point of points) {
          if (typeof point.value === "number") total += 1;
          else if (point.value && typeof point.value.count === "number") {
            total += point.value.count;
          }
        }
        counts[metric.descriptor.name] =
          (counts[metric.descriptor.name] ?? 0) + total;
      }
    }
  }
  return counts;
}

async function captureTelemetry<T>(
  run: () => Promise<T>
): Promise<TelemetryCapture<T>> {
  const spanExporter = new InMemorySpanExporter();
  const tracerProvider = new NodeTracerProvider({
    spanProcessors: [new SimpleSpanProcessor(spanExporter)],
  });
  tracerProvider.register();
  const metricExporter = new InMemoryMetricExporter(
    AggregationTemporality.CUMULATIVE
  );
  const metricReader = new PeriodicExportingMetricReader({
    exporter: metricExporter,
    exportIntervalMillis: 60_000,
  });
  const meterProvider = new MeterProvider({ readers: [metricReader] });
  metrics.setGlobalMeterProvider(meterProvider);
  graphMetrics.reset();
  try {
    const result = await run();
    await metricReader.forceFlush();
    return {
      result,
      spans: spanExporter.getFinishedSpans(),
      metricCounts: metricCountsOf(metricExporter),
    };
  } finally {
    await meterProvider.shutdown().catch(() => undefined);
    metrics.disable();
    graphMetrics.reset();
    await tracerProvider.shutdown().catch(() => undefined);
    trace.disable();
  }
}

describe("local backend native feature application (SAA-4613)", () => {
  async function failedRun(
    workflowId: string,
    features?: GraphNativeDriverFeatures
  ) {
    const { engine, events } = await buildHarness([
      {
        kind: "test.fail",
        inputs: ["value"],
        outputs: ["result"],
        execute: () => {
          throw new Error("boom");
        },
      },
    ]);
    const result = await engine.execute(
      singleNodeDocument(workflowId, "test.fail"),
      { value: 1 },
      features ? { nativeFeatures: features } : {}
    );
    return {
      result,
      nodeFailed: events.find(
        (event) => event.type === GraphExecutionEventType.NODE_FAILED
      ),
      workflowFailed: events.find(
        (event) => event.type === GraphExecutionEventType.WORKFLOW_FAILED
      ),
    };
  }

  it("DCFG-17: omits stack from failed run and node payloads when errorPayload.stack is false, while default includes it", async () => {
    const defaultRun = await failedRun("native-stack-default");
    expect(defaultRun.result.status).toBe("failed");
    expect(defaultRun.nodeFailed?.error?.message).toBe("boom");
    expect(defaultRun.workflowFailed?.error?.message).toBe("boom");
    expect(defaultRun.result.nodeResults.node.error?.message).toBe("boom");
    expect(defaultRun.nodeFailed?.error?.stack).toEqual(expect.any(String));
    expect(defaultRun.workflowFailed?.error?.stack).toEqual(expect.any(String));
    expect(defaultRun.result.nodeResults.node.error?.stack).toEqual(
      expect.any(String)
    );

    const leanRun = await failedRun(
      "native-stack-disabled",
      nativeFeatures({ errorPayload: { stack: false } })
    );
    expect(leanRun.result.status).toBe("failed");
    expect(leanRun.nodeFailed?.error?.message).toBe("boom");
    expect(leanRun.workflowFailed?.error?.message).toBe("boom");
    expect(leanRun.result.nodeResults.node.error?.message).toBe("boom");
    expect(leanRun.nodeFailed?.error).not.toHaveProperty("stack");
    expect(leanRun.workflowFailed?.error).not.toHaveProperty("stack");
    expect(leanRun.result.nodeResults.node.error).not.toHaveProperty("stack");
  });

  it("DCFG-15: returns a shared non-forwarding logger when logging.runLogger is false, while default forwards GRAPH_RUN_LOG", async () => {
    const buildLoggerHarness = async () => {
      const loggers: unknown[] = [];
      const harness = await buildHarness([
        {
          kind: "test.log",
          inputs: ["value"],
          outputs: ["result"],
          execute: (_request, context) => {
            loggers.push(context.logger);
            context.logger.info("hello");
            return { result: "ok" };
          },
        },
      ]);
      return { ...harness, loggers };
    };

    const defaultHarness = await buildLoggerHarness();
    await defaultHarness.engine.execute(
      twoNodeChain("native-logger-default", "test.log", "test.log", {
        firstId: "log-a",
        secondId: "log-b",
      }),
      { value: 1 }
    );
    await delay(20);
    const defaultLogEvents = defaultHarness.events.filter(
      (event) => event.type === GraphExecutionEventType.GRAPH_RUN_LOG
    );
    expect(defaultHarness.loggers).toHaveLength(2);
    for (const logger of defaultHarness.loggers) {
      expect(logger).toBeInstanceOf(GraphRunLogger);
    }
    expect(defaultLogEvents).toHaveLength(2);
    expect(
      defaultLogEvents.map((event) => event.nodeId).sort()
    ).toEqual(["log-a", "log-b"]);

    const leanHarness = await buildLoggerHarness();
    await leanHarness.engine.execute(
      twoNodeChain("native-logger-off", "test.log", "test.log", {
        firstId: "log-a",
        secondId: "log-b",
      }),
      { value: 1 },
      { nativeFeatures: nativeFeatures({ logging: { runLogger: false } }) }
    );
    await delay(20);
    expect(leanHarness.loggers).toHaveLength(2);
    expect(leanHarness.loggers[0]).toBe(leanHarness.loggers[1]);
    expect(leanHarness.loggers[0]).not.toBeInstanceOf(GraphRunLogger);
    expect(
      leanHarness.events.filter(
        (event) => event.type === GraphExecutionEventType.GRAPH_RUN_LOG
      )
    ).toHaveLength(0);
  });

  it("DCFG-9: fails closed when pinning.fingerprints is false on a pinnable node, while default executes normally", async () => {
    const adapter = await createRamGraphAdapter(
      `native-fingerprints-${Date.now()}-${Math.random()}`
    );
    const store = createGraphValueRepository(adapter as never);
    const pinningService = new GraphPinningService(
      store,
      new GraphPinningPolicy(),
      new GraphPinningDependencyResolver()
    );
    let targetCalls = 0;
    const { engine } = await buildHarness(
      [
        {
          kind: "test.source",
          inputs: ["value"],
          outputs: ["result"],
          execute: () => ({ result: "from-source" }),
        },
        {
          kind: "test.target",
          inputs: ["value"],
          outputs: ["result"],
          execute: (request) => {
            targetCalls += 1;
            return { result: `fresh-${String(request.inputs.value)}` };
          },
        },
      ],
      { valueAdapter: adapter }
    );
    const document = twoNodeChain(
      "native-fingerprints",
      "test.source",
      "test.target",
      {
        secondMetadata: {
          pinnable: {
            enabled: true,
            strategy: "manual",
            includeDependencies: false,
          },
        },
      }
    );
    const plan = await engine.planDocument(document);
    const target = plan.nodes.find((node) => node.id === "second")!;
    const key = pinningService.createValueKey(
      document.id,
      target,
      { value: "from-source" },
      {}
    );
    const now = new Date().toISOString();
    await store.writeCached(key, {
      key,
      outputs: { result: "pinned-empty-deps" },
      pinned: true,
      createdAt: now,
      updatedAt: now,
    });

    const withFingerprints = await engine.execute(document, { value: 1 });
    expect(withFingerprints.status).toBe("succeeded");
    expect(targetCalls).toBe(1);
    expect(withFingerprints.nodeResults.second.fromCache).not.toBe(true);
    expect(withFingerprints.nodeResults.second.outputs).toEqual({
      result: "fresh-from-source",
    });

    await expect(
      engine.execute(
        document,
        { value: 1 },
        {
          nativeFeatures: nativeFeatures({
            pinning: { fingerprints: false },
          }),
        }
      )
    ).rejects.toMatchObject({
      graphCode: "GRAPH_DRIVER_FEATURE_UNSUPPORTED",
      details: { unsupported: ["pinning.fingerprints"] },
    });
    expect(targetCalls).toBe(1);
  });

  it('DCFG-10: auto-pins an automatic-strategy node by default and fails closed when pinning.writes is "off"', async () => {
    const buildAutoPin = async (workflowId: string) => {
      let calls = 0;
      const { engine } = await buildHarness([
        {
          kind: "test.autopin",
          inputs: ["value"],
          outputs: ["result"],
          execute: () => {
            calls += 1;
            return { result: `run-${calls}` };
          },
        },
      ]);
      const document = singleNodeDocument(workflowId, "test.autopin", {
        metadata: {
          pinnable: {
            enabled: true,
            strategy: "automatic",
            includeDependencies: false,
          },
        },
      });
      return { engine, document, calls: () => calls };
    };

    const auto = await buildAutoPin("native-autopin-auto");
    const first = await auto.engine.execute(auto.document, { value: 1 });
    const second = await auto.engine.execute(auto.document, { value: 1 });
    expect(auto.calls()).toBe(1);
    expect(first.nodeResults.node.outputs).toEqual({ result: "run-1" });
    expect(second.nodeResults.node.fromCache).toBe(true);
    expect(second.nodeResults.node.status).toBe("cached");
    expect(second.nodeResults.node.outputs).toEqual({ result: "run-1" });

    const off = await buildAutoPin("native-autopin-off");
    await expect(
      off.engine.execute(
        off.document,
        { value: 1 },
        {
          nativeFeatures: nativeFeatures({
            pinning: { writes: "off" },
          }),
        }
      )
    ).rejects.toMatchObject({
      graphCode: "GRAPH_DRIVER_FEATURE_UNSUPPORTED",
      details: { unsupported: ["pinning.writes"] },
    });
    expect(off.calls()).toBe(0);
  });

  it("DCFG-12: scheduler.concurrency bounds in-flight layer nodes when opts.concurrency is unset", async () => {
    let active = 0;
    let maxActive = 0;
    const { engine } = await buildHarness([
      {
        kind: "test.fanout",
        inputs: ["value"],
        outputs: ["out"],
        execute: async () => ({ out: 1 }),
      },
      {
        kind: "test.branch",
        inputs: ["value"],
        outputs: ["result"],
        execute: async () => {
          active += 1;
          maxActive = Math.max(maxActive, active);
          await delay(25);
          active -= 1;
          return { result: "done" };
        },
      },
    ]);

    const result = await engine.execute(
      parallelDocument("native-scheduler", "test.fanout", "test.branch", 6),
      { value: 1 },
      { nativeFeatures: nativeFeatures({ scheduler: { concurrency: 2 } }) }
    );

    expect(result.status).toBe("succeeded");
    expect(active).toBe(0);
    expect(maxActive).toBe(2);
  });

  it("DCFG-6: default telemetry emits one graph.node span per node and records graph_node_duration_seconds", async () => {
    const { engine } = await buildHarness([
      {
        kind: "test.echo",
        inputs: ["value"],
        outputs: ["result"],
        execute: (request) => ({ result: request.inputs.value }),
      },
    ]);
    const { result, spans, metricCounts } = await captureTelemetry(() =>
      engine.execute(
        twoNodeChain("native-telemetry-default", "test.echo", "test.echo"),
        { value: 1 }
      )
    );

    expect(result.status).toBe("succeeded");
    expect(result.outputs.result).toBe(1);
    const nodeSpans = spans.filter((span) => span.name === "graph.node");
    expect(nodeSpans).toHaveLength(2);
    expect(
      nodeSpans.map((span) => span.attributes["graph.node.id"]).sort()
    ).toEqual(["first", "second"]);
    for (const span of nodeSpans) {
      expect(span.attributes["graph.node.kind"]).toBe("test.echo");
      expect(span.attributes["graph.run.id"]).toEqual(expect.any(String));
    }
    expect(metricCounts["graph_node_duration_seconds"]).toBe(2);
  });

  it("DCFG-7: telemetry.metrics false alone keeps node spans and suppresses the duration metric", async () => {
    const { engine } = await buildHarness([
      {
        kind: "test.echo",
        inputs: ["value"],
        outputs: ["result"],
        execute: (request) => ({ result: request.inputs.value }),
      },
    ]);
    const { result, spans, metricCounts } = await captureTelemetry(() =>
      engine.execute(
        twoNodeChain("native-telemetry-metrics-off", "test.echo", "test.echo"),
        { value: 1 },
        { nativeFeatures: nativeFeatures({ telemetry: { metrics: false } }) }
      )
    );

    expect(result.status).toBe("succeeded");
    expect(result.outputs.result).toBe(1);
    expect(spans.filter((span) => span.name === "graph.node")).toHaveLength(2);
    expect(metricCounts["graph_node_duration_seconds"] ?? 0).toBe(0);
  });

  it("DCFG-6: telemetry.spans false alone suppresses node spans and keeps the duration metric", async () => {
    const { engine } = await buildHarness([
      {
        kind: "test.echo",
        inputs: ["value"],
        outputs: ["result"],
        execute: (request) => ({ result: request.inputs.value }),
      },
    ]);
    const { result, spans, metricCounts } = await captureTelemetry(() =>
      engine.execute(
        twoNodeChain("native-telemetry-spans-off", "test.echo", "test.echo"),
        { value: 1 },
        { nativeFeatures: nativeFeatures({ telemetry: { spans: false } }) }
      )
    );

    expect(result.status).toBe("succeeded");
    expect(result.outputs.result).toBe(1);
    expect(spans.filter((span) => span.name === "graph.node")).toHaveLength(0);
    expect(metricCounts["graph_node_duration_seconds"]).toBe(2);
  });

  it("DCFG-6/7: document observability 'off' disables both node spans and duration metrics", async () => {
    const { engine } = await buildHarness([
      {
        kind: "test.echo",
        inputs: ["value"],
        outputs: ["result"],
        execute: (request) => ({ result: request.inputs.value }),
      },
    ]);
    const document = twoNodeChain(
      "native-telemetry-observability-off",
      "test.echo",
      "test.echo"
    );
    document.settings = { execution: { observability: "off" } as never };
    const { result, spans, metricCounts } = await captureTelemetry(() =>
      engine.execute(document, { value: 1 })
    );

    expect(result.status).toBe("succeeded");
    expect(result.outputs.result).toBe(1);
    expect(spans.filter((span) => span.name === "graph.node")).toHaveLength(0);
    expect(metricCounts["graph_node_duration_seconds"] ?? 0).toBe(0);
  });

  it("selectors: observability off disables node spans and metrics, full preserves them", async () => {
    const { engine } = await buildHarness([
      {
        kind: "test.echo",
        inputs: ["value"],
        outputs: ["result"],
        execute: (request) => ({ result: request.inputs.value }),
      },
    ]);

    const off = await captureTelemetry(() =>
      engine.execute(
        twoNodeChain("selector-observability-off", "test.echo", "test.echo"),
        { value: 1 },
        { observability: { level: "off" } }
      )
    );
    expect(off.result.status).toBe("succeeded");
    expect(off.spans.filter((span) => span.name === "graph.node")).toHaveLength(0);
    expect(off.metricCounts["graph_node_duration_seconds"] ?? 0).toBe(0);

    const full = await captureTelemetry(() =>
      engine.execute(
        twoNodeChain("selector-observability-full", "test.echo", "test.echo"),
        { value: 1 },
        { observability: { level: "full" } }
      )
    );
    expect(full.result.status).toBe("succeeded");
    expect(full.spans.filter((span) => span.name === "graph.node")).toHaveLength(2);
    expect(full.metricCounts["graph_node_duration_seconds"]).toBe(2);
  });

  it("selectors: undefined observability preserves default node spans and metrics", async () => {
    const { engine } = await buildHarness([
      {
        kind: "test.echo",
        inputs: ["value"],
        outputs: ["result"],
        execute: (request) => ({ result: request.inputs.value }),
      },
    ]);
    const capture = await captureTelemetry(() =>
      engine.execute(
        twoNodeChain("selector-observability-default", "test.echo", "test.echo"),
        { value: 1 }
      )
    );
    expect(capture.result.status).toBe("succeeded");
    expect(capture.spans.filter((span) => span.name === "graph.node")).toHaveLength(2);
    expect(capture.metricCounts["graph_node_duration_seconds"]).toBe(2);
  });

  it("selectors: sampled observability is deterministic per runId with rate 0 off and 1 on", async () => {
    const sampled = (sampleRate: number, runId?: string) =>
      graphObservabilityEnabled({ level: "sampled", sampleRate }, runId);
    expect(sampled(0, "run-a")).toBe(false);
    expect(sampled(1, "run-a")).toBe(true);
    expect(sampled(0.5, undefined)).toBe(false);
    const stable = sampled(0.5, "stable-run-id");
    for (let index = 0; index < 16; index += 1) {
      expect(sampled(0.5, "stable-run-id")).toBe(stable);
    }
    const outcomes = new Set(
      Array.from({ length: 64 }, (_, index) =>
        sampled(0.5, `run-${index}`)
      )
    );
    expect(outcomes.has(true)).toBe(true);
    expect(outcomes.has(false)).toBe(true);

    const { engine } = await buildHarness([
      {
        kind: "test.echo",
        inputs: ["value"],
        outputs: ["result"],
        execute: (request) => ({ result: request.inputs.value }),
      },
    ]);
    const runId = Array.from({ length: 64 }, (_, index) => `engine-run-${index}`).find(
      (candidate) => sampled(0.5, candidate)
    )!;
    const enabled = await captureTelemetry(() =>
      engine.execute(
        twoNodeChain("selector-observability-sampled-on", "test.echo", "test.echo"),
        { value: 1 },
        { runId, observability: { level: "sampled", sampleRate: 0.5 } }
      )
    );
    expect(enabled.result.status).toBe("succeeded");
    expect(enabled.spans.filter((span) => span.name === "graph.node")).toHaveLength(2);
    expect(enabled.metricCounts["graph_node_duration_seconds"]).toBe(2);

    const disabled = await captureTelemetry(() =>
      engine.execute(
        twoNodeChain("selector-observability-sampled-off", "test.echo", "test.echo"),
        { value: 1 },
        {
          runId: "always-off-run",
          observability: { level: "sampled", sampleRate: 0 },
        }
      )
    );
    expect(disabled.result.status).toBe("succeeded");
    expect(disabled.spans.filter((span) => span.name === "graph.node")).toHaveLength(0);
    expect(disabled.metricCounts["graph_node_duration_seconds"] ?? 0).toBe(0);
  });

  it("selectors: pinning false fails closed for a pinnable node", async () => {
    const adapter = await createRamGraphAdapter(
      `selector-pin-read-${Date.now()}-${Math.random()}`
    );
    const store = createGraphValueRepository(adapter as never);
    const pinningService = new GraphPinningService(
      store,
      new GraphPinningPolicy(),
      new GraphPinningDependencyResolver()
    );
    let calls = 0;
    const { engine } = await buildHarness(
      [
        {
          kind: "test.pinnable",
          inputs: ["value"],
          outputs: ["result"],
          execute: () => {
            calls += 1;
            return { result: `fresh-${calls}` };
          },
        },
      ],
      { valueAdapter: adapter }
    );
    const document = singleNodeDocument("selector-pin-read", "test.pinnable", {
      metadata: {
        pinnable: {
          enabled: true,
          strategy: "manual",
          includeDependencies: false,
        },
      },
    });
    const plan = await engine.planDocument(document);
    const node = plan.nodes[0];
    const key = pinningService.createValueKey(
      document.id,
      node,
      { value: 1 },
      {}
    );
    const now = new Date().toISOString();
    await store.writeCached(key, {
      key,
      outputs: { result: "pinned-value" },
      pinned: true,
      createdAt: now,
      updatedAt: now,
    });

    await expect(
      engine.execute(
        document,
        { value: 1 },
        { pinning: false, usePinnedValues: true }
      )
    ).rejects.toMatchObject({
      graphCode: "GRAPH_DRIVER_FEATURE_UNSUPPORTED",
      details: { unsupported: ["pinning"] },
    });
    expect(calls).toBe(0);
  });

  it("selectors: pinning false fails closed for an automatic pinnable node", async () => {
    let calls = 0;
    const { engine } = await buildHarness([
      {
        kind: "test.autopin",
        inputs: ["value"],
        outputs: ["result"],
        execute: () => {
          calls += 1;
          return { result: `run-${calls}` };
        },
      },
    ]);
    const document = singleNodeDocument("selector-pin-write", "test.autopin", {
      metadata: {
        pinnable: {
          enabled: true,
          strategy: "automatic",
          includeDependencies: false,
        },
      },
    });
    await expect(
      engine.execute(document, { value: 1 }, { pinning: false })
    ).rejects.toMatchObject({
      graphCode: "GRAPH_DRIVER_FEATURE_UNSUPPORTED",
      details: { unsupported: ["pinning"] },
    });
    expect(calls).toBe(0);
  });

  it("DCFG-8: reuses a pin by default and fails closed when pinning.reads is false on a pinnable node", async () => {
    const adapter = await createRamGraphAdapter(
      `native-reads-${Date.now()}-${Math.random()}`
    );
    const store = createGraphValueRepository(adapter as never);
    const pinningService = new GraphPinningService(
      store,
      new GraphPinningPolicy(),
      new GraphPinningDependencyResolver()
    );
    let calls = 0;
    const { engine } = await buildHarness(
      [
        {
          kind: "test.pinnable",
          inputs: ["value"],
          outputs: ["result"],
          execute: () => {
            calls += 1;
            return { result: `fresh-${calls}` };
          },
        },
      ],
      { valueAdapter: adapter }
    );
    const document = singleNodeDocument("native-reads", "test.pinnable", {
      metadata: {
        pinnable: {
          enabled: true,
          strategy: "manual",
          includeDependencies: false,
        },
      },
    });
    const plan = await engine.planDocument(document);
    const node = plan.nodes[0];
    const key = pinningService.createValueKey(
      document.id,
      node,
      { value: 1 },
      {}
    );
    const now = new Date().toISOString();
    await store.writeCached(key, {
      key,
      outputs: { result: "pinned-value" },
      pinned: true,
      createdAt: now,
      updatedAt: now,
    });

    const readEnabled = await engine.execute(document, { value: 1 });
    expect(readEnabled.status).toBe("succeeded");
    expect(calls).toBe(0);
    expect(readEnabled.nodeResults.node.fromCache).toBe(true);
    expect(readEnabled.nodeResults.node.outputs).toEqual({
      result: "pinned-value",
    });
    expect(readEnabled.outputs.result).toBe("pinned-value");

    await expect(
      engine.execute(
        document,
        { value: 1 },
        { nativeFeatures: nativeFeatures({ pinning: { reads: false } }) }
      )
    ).rejects.toMatchObject({
      graphCode: "GRAPH_DRIVER_FEATURE_UNSUPPORTED",
      details: { unsupported: ["pinning.reads"] },
    });
    expect(calls).toBe(0);
  });

  describe("manifest-declared pinning guard (SAA-4626)", () => {
    const manifestPinnable: GraphNodeManifest["metadata"] = {
      pinnable: { enabled: true, strategy: "manual" },
    };

    async function buildManifestHarness(
      metadata?: GraphNodeManifest["metadata"]
    ) {
      return buildHarness([
        {
          kind: "test.manifest-pinnable",
          inputs: ["value"],
          outputs: ["result"],
          ...(metadata ? { metadata } : {}),
          execute: (request) => ({ result: request.inputs.value }),
        },
      ]);
    }

    it.each([
      ["object", manifestPinnable],
      ["truthy non-object", { pinnable: true }],
    ])(
      "fails closed when settings.execution.pinning is false and only the manifest declares pinnable metadata (%s)",
      async (_label, metadata) => {
        const { engine } = await buildManifestHarness(metadata);
        await expect(
          engine.execute(
            singleNodeDocumentWithExecution(
              "manifest-pinnable-execution-off",
              "test.manifest-pinnable",
              { pinning: false }
            ),
            { value: 1 }
          )
        ).rejects.toMatchObject({
          graphCode: "GRAPH_DRIVER_FEATURE_UNSUPPORTED",
          details: { unsupported: ["pinning"] },
        });
      }
    );

    it("rejects before a preceding non-pinnable node runs when settings.execution.pinning is false and a root sibling node is manifest-only pinnable", async () => {
      let leadingCalls = 0;
      let pinnableCalls = 0;
      const { engine } = await buildHarness([
        {
          kind: "test.leading",
          inputs: ["value"],
          outputs: ["result"],
          execute: (request) => {
            leadingCalls += 1;
            return { result: request.inputs.value };
          },
        },
        {
          kind: "test.manifest-pinnable",
          inputs: ["value"],
          outputs: ["result"],
          metadata: manifestPinnable,
          execute: (request) => {
            pinnableCalls += 1;
            return { result: request.inputs.value };
          },
        },
      ]);
      const document = twoNodeChain(
        "manifest-pinning-root-pre-execution",
        "test.leading",
        "test.manifest-pinnable"
      );
      document.settings = { execution: { pinning: false } as never };

      await expect(
        engine.execute(document, { value: 1 })
      ).rejects.toMatchObject({
        graphCode: "GRAPH_DRIVER_FEATURE_UNSUPPORTED",
        details: { unsupported: ["pinning"] },
      });
      expect(leadingCalls).toBe(0);
      expect(pinnableCalls).toBe(0);
    });

    it.each([
      ["reads false", { pinning: { reads: false } }, "pinning.reads"],
      [
        "fingerprints false",
        { pinning: { fingerprints: false } },
        "pinning.fingerprints",
      ],
      ["writes off", { pinning: { writes: "off" } }, "pinning.writes"],
    ] as Array<
      [string, Parameters<typeof mergeGraphNativeFeatures>[1], string]
    >)(
      "fails closed when native pinning toggle %s is requested for a manifest-only pinnable node",
      async (_label, overrides, toggle) => {
        const { engine } = await buildManifestHarness(manifestPinnable);
        await expect(
          engine.execute(
            singleNodeDocument("manifest-pinnable-native", "test.manifest-pinnable"),
            { value: 1 },
            { nativeFeatures: nativeFeatures(overrides) }
          )
        ).rejects.toMatchObject({
          graphCode: "GRAPH_DRIVER_FEATURE_UNSUPPORTED",
          details: { unsupported: [toggle] },
        });
      }
    );

    it("runs with settings.execution.pinning false when the manifest is not pinnable", async () => {
      const { engine } = await buildManifestHarness();
      const result = await engine.execute(
        singleNodeDocumentWithExecution(
          "manifest-not-pinnable-execution-off",
          "test.manifest-pinnable",
          { pinning: false }
        ),
        { value: 7 }
      );
      expect(result.status).toBe("succeeded");
      expect(result.outputs.result).toBe(7);
    });

    it("runs a manifest-only pinnable node when pinning is enabled", async () => {
      const { engine } = await buildManifestHarness(manifestPinnable);
      const result = await engine.execute(
        singleNodeDocumentWithExecution(
          "manifest-pinnable-execution-on",
          "test.manifest-pinnable",
          { pinning: true }
        ),
        { value: 7 }
      );
      expect(result.status).toBe("succeeded");
      expect(result.outputs.result).toBe(7);
    });
  });
});
