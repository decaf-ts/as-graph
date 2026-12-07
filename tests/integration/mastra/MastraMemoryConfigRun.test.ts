/**
 * @module as-graph/tests/integration/mastra/MastraMemoryConfigRun
 * @summary P2-02 integration coverage for first-class memory semantics through
 * the real mastra backend: `AgentMemoryNode`/`AgentMemorySelectorNode` resolve a
 * persisted `memoryConfigId` into the stored descriptor, a `core.agent.memory`
 * wired onto an agent's `memory` port resolves a live `@mastra/memory` `Memory`
 * and binds the generate call to the stored thread, the wiring walk recognizes a
 * persisted selector and ignores a legacy one, and a declarative document using
 * the new node parameters validates and compiles.
 * @description Real: the production `MastraGraphExecutionBackend`, the
 * `createMastraDefaultStepHandlers`/`@mastra/core` steps, the RAM-backed
 * `GraphMemoryService`/`MastraMemoryService`, and a real `@mastra/memory`
 * `Memory`. Host-injected: the frame-bound event sink and a fake agent factory
 * that records the resolved memories and generate options (no LLM call).
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "@jest/globals";
import { Memory } from "@mastra/memory";

import {
  GraphExecutionEventType,
  GraphExecutionStatus,
} from "../../../src/shared/graph/constants";
import type { GraphWorkflowDocument } from "../../../src/shared/graph";
import { GraphWorkflowDocumentBuilder } from "../../../src/shared/graph";
import { createGraphBackendHost } from "../../../src/nest/graph/GraphBackendHost";
import { createMastraDefaultStepHandlers } from "../../../src/mastra/MastraDefaultStepHandlers";
import {
  MastraMemoryService,
  connectedMastraMemoryWiringOf,
  resetDefaultMastraMemoryService,
  setDefaultMastraMemoryService,
} from "../../../src/mastra/MastraMemory";
import { GraphMemoryService } from "../../../src/engine/memory";
import { createRamGraphAdapter } from "../../../src/ram";
import {
  AgentMemoryNode,
  AgentNode,
  createMastraNodeStepHandlers,
} from "../../../src/mastra/nodes";
import type { MastraBackendConfig } from "../../../src/mastra/types";
import { MastraWorkflowCompiler } from "../../../src/mastra/MastraWorkflowCompiler";
import { MastraGraphExecutionBackend } from "../../../src/mastra/MastraGraphExecutionBackend";
import { GraphWorkflowDocumentValidator } from "../../../src/engine/validation/GraphWorkflowDocumentValidator";
import { registerBuiltInGraphNodes } from "../../../src/engine/catalog/GraphBuiltInRegistrations";
import { GraphExecutionBackendRegistry } from "../../../src/engine/execution/GraphExecutionBackendRegistry";
import { document, edge, node } from "../../../src/workflows/builders";
import {
  frameSinkHarness,
  type FrameSinkHarness,
} from "./helpers";
import { freshCatalogue } from "../../unit/graph/engine-fixtures";

const MODEL_ADAPTER = { provider: "scripted", modelId: "scripted-model" };
const CONFIG_ID = "it-memory-config";
const STORED_THREAD = "it-thread";
const STORED_RESOURCE = "it-resource";

/** The per-run generate options the fake agent records. */
interface RecordedGenerateOptions {
  memory?: { thread: string; resource?: string };
}

interface RecordedGenerateCall {
  prompt: string;
  options?: RecordedGenerateOptions;
}

/** A fake agent factory recording resolved memories and generate calls. */
function recordingAgentFactory() {
  const factoryMemories: Array<readonly unknown[] | undefined> = [];
  const calls: RecordedGenerateCall[] = [];
  return {
    factoryMemories,
    calls,
    createAgent: (_adapter: unknown, _agentNode: unknown, memories?: readonly unknown[]) => {
      factoryMemories.push(memories);
      return {
        generate: async (
          prompt: string,
          options?: RecordedGenerateOptions
        ) => {
          calls.push({ prompt, options });
          return { text: `echo:${prompt}`, toolCalls: [] };
        },
      };
    },
  };
}

/** An agent wired with one `core.agent.memory` provider on its `memory` zone. */
function memoryWiredDocument(
  id: string,
  memoryParameters: Record<string, unknown>
): GraphWorkflowDocument {
  return document({
    id,
    name: id,
    nodes: [
      node("chat", "core.trigger.chat"),
      node("agent", "core.agent"),
      node("mem", "core.agent.memory", memoryParameters),
    ],
    edges: [
      edge("e1", ["node", "chat", "message"], ["node", "agent", "prompt"]),
      edge("e2", ["node", "mem", "memory"], ["node", "agent", "memory"], "connection"),
    ],
  });
}

/** Runs a document through the real backend and returns the run result. */
async function runDocument(
  config: MastraBackendConfig,
  source: GraphWorkflowDocument,
  harness: FrameSinkHarness,
  inputs: Record<string, unknown> = {}
) {
  const host = await createGraphBackendHost({ variant: "mastra", mastra: config });
  return host.backend!.execute({
    document: source,
    plan: undefined as never,
    inputs,
    options: {} as never,
    events: harness.sink,
  });
}

/** Finds the recorded `node.completed` outputs for a node id. */
function completedOutputs(
  harness: FrameSinkHarness,
  nodeId: string
): Record<string, unknown> | undefined {
  const payload = harness.events.find(
    (event) =>
      event.type === GraphExecutionEventType.NODE_COMPLETED &&
      event.nodeId === nodeId
  )?.payload as { outputs?: Record<string, unknown> } | undefined;
  return payload?.outputs;
}

let graphMemories: GraphMemoryService;
let memoryService: MastraMemoryService;

beforeAll(async () => {
  const adapter = await createRamGraphAdapter("saa-2710-memory-run");
  graphMemories = new GraphMemoryService({ adapter });
  memoryService = new MastraMemoryService({ memories: graphMemories });
  await graphMemories.createMemory({
    id: CONFIG_ID,
    provider: "memory",
    name: "Integration Memory",
    threadId: STORED_THREAD,
    resourceId: STORED_RESOURCE,
    lastMessages: 9,
    workingMemory: { template: "Integration: {{name}}", enabled: true },
  });
});

afterEach(() => {
  resetDefaultMastraMemoryService();
  GraphExecutionBackendRegistry.clear();
});

afterAll(() => {
  GraphExecutionBackendRegistry.clear();
});

describe("memory nodes through the mastra run (P2-02)", () => {
  it("AgentMemoryNode with memoryConfigId emits the stored descriptor", async () => {
    setDefaultMastraMemoryService(memoryService);
    const harness = frameSinkHarness("saa-2710-memory-node-run");

    const result = await runDocument(
      { mastra: {}, stepHandlers: createMastraDefaultStepHandlers() },
      document({
        id: "saa-2710-memory-node-run",
        name: "saa-2710-memory-node-run",
        nodes: [node("mem", "core.agent.memory", { memoryConfigId: CONFIG_ID })],
      }),
      harness
    );

    expect(result.status).toBe(GraphExecutionStatus.SUCCEEDED);
    expect(completedOutputs(harness, "mem")?.["resource"]).toMatchObject({
      type: "mastra.memory",
      provider: "memory",
      id: CONFIG_ID,
      threadId: STORED_THREAD,
      resourceId: STORED_RESOURCE,
      lastMessages: 9,
      workingMemory: { enabled: true, template: "Integration: {{name}}" },
    });
  });

  it("AgentMemorySelectorNode with memoryConfigId emits the stored descriptor", async () => {
    setDefaultMastraMemoryService(memoryService);
    const harness = frameSinkHarness("saa-2710-memory-selector-run");

    const result = await runDocument(
      { mastra: {}, stepHandlers: createMastraDefaultStepHandlers() },
      document({
        id: "saa-2710-memory-selector-run",
        name: "saa-2710-memory-selector-run",
        nodes: [
          node("selector", "core.agent.memorySelector", {
            memoryConfigId: CONFIG_ID,
          }),
        ],
      }),
      harness
    );

    expect(result.status).toBe(GraphExecutionStatus.SUCCEEDED);
    const outputs = completedOutputs(harness, "selector");
    expect(outputs?.["selected"]).toBe(CONFIG_ID);
    expect(outputs?.["resource"]).toMatchObject({
      type: "mastra.memory",
      provider: "memory",
      id: CONFIG_ID,
      threadId: STORED_THREAD,
      resourceId: STORED_RESOURCE,
    });
  });

  it("keeps the legacy decision selector and inline memory node behaviour unchanged", async () => {
    const selectorHarness = frameSinkHarness("saa-2710-legacy-selector-run");
    const selectorResult = await runDocument(
      { mastra: {}, stepHandlers: createMastraDefaultStepHandlers() },
      document({
        id: "saa-2710-legacy-selector-run",
        name: "saa-2710-legacy-selector-run",
        nodes: [
          node("selector", "core.agent.memorySelector", {
            memories: ["alpha", "beta"],
          }),
        ],
      }),
      selectorHarness
    );
    expect(selectorResult.status).toBe(GraphExecutionStatus.SUCCEEDED);
    const selectorOutputs = completedOutputs(selectorHarness, "selector");
    expect(selectorOutputs?.["selected"]).toBe("alpha");
    expect(selectorOutputs?.["resource"]).toEqual({
      type: "mastra.memory",
      id: "alpha",
    });

    const inlineHarness = frameSinkHarness("saa-2710-inline-memory-run");
    const inlineResult = await runDocument(
      { mastra: {}, stepHandlers: createMastraDefaultStepHandlers() },
      document({
        id: "saa-2710-inline-memory-run",
        name: "saa-2710-inline-memory-run",
        nodes: [
          node("mem", "core.agent.memory", {
            provider: "memory",
            threadId: "inline-thread",
            resourceId: "inline-resource",
          }),
        ],
      }),
      inlineHarness
    );
    expect(inlineResult.status).toBe(GraphExecutionStatus.SUCCEEDED);
    expect(completedOutputs(inlineHarness, "mem")?.["resource"]).toMatchObject({
      type: "mastra.memory",
      provider: "memory",
      id: "memory",
      threadId: "inline-thread",
      resourceId: "inline-resource",
    });
  });
});

describe("memory driver wiring (P2-02)", () => {
  it("resolves a live Memory and binds generate to the inline configured thread", async () => {
    const fake = recordingAgentFactory();
    const harness = frameSinkHarness("saa-2710-memory-driver-inline-run");

    const result = await runDocument(
      {
        mastra: {},
        stepHandlers: createMastraDefaultStepHandlers(),
        createAgent: fake.createAgent,
      },
      memoryWiredDocument("saa-2710-memory-driver-inline-run", {
        provider: "memory",
        threadId: "inline-thread",
        resourceId: "inline-resource",
      }),
      harness,
      { message: "summarise the brief" }
    );

    expect(result.status).toBe(GraphExecutionStatus.SUCCEEDED);
    expect(fake.factoryMemories).toHaveLength(1);
    expect(fake.factoryMemories[0]).toHaveLength(1);
    expect(fake.factoryMemories[0]?.[0]).toBeInstanceOf(Memory);
    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0].options?.memory).toEqual({
      thread: "inline-thread",
      resource: "inline-resource",
    });
    expect(
      harness.events.some(
        (event) => event.type === GraphExecutionEventType.WORKFLOW_COMPLETED
      )
    ).toBe(true);
  });

  it("binds generate to the thread of a persisted memoryConfigId (P2-02)", async () => {
    setDefaultMastraMemoryService(memoryService);
    const fake = recordingAgentFactory();
    const harness = frameSinkHarness("saa-2710-memory-driver-run");

    const result = await runDocument(
      {
        mastra: {},
        stepHandlers: createMastraDefaultStepHandlers(),
        createAgent: fake.createAgent,
      },
      memoryWiredDocument("saa-2710-memory-driver-run", {
        memoryConfigId: CONFIG_ID,
      }),
      harness,
      { message: "summarise the brief" }
    );

    expect(result.status).toBe(GraphExecutionStatus.SUCCEEDED);
    expect(fake.factoryMemories).toHaveLength(1);
    expect(fake.factoryMemories[0]).toHaveLength(1);
    expect(fake.factoryMemories[0]?.[0]).toBeInstanceOf(Memory);
    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0].options?.memory).toEqual({
      thread: STORED_THREAD,
      resource: STORED_RESOURCE,
    });
    expect(
      harness.events.some(
        (event) => event.type === GraphExecutionEventType.WORKFLOW_COMPLETED
      )
    ).toBe(true);
  });

  it("recognizes a selector with memoryConfigId and ignores a legacy selector", () => {
    const persisted = document({
      id: "saa-2710-wiring-selector",
      name: "saa-2710-wiring-selector",
      nodes: [
        node("agent", "core.agent"),
        node("selector", "core.agent.memorySelector", {
          memoryConfigId: CONFIG_ID,
        }),
      ],
      edges: [
        edge(
          "e1",
          ["node", "selector", "memory"],
          ["node", "agent", "memory"],
          "connection"
        ),
      ],
    });
    const persistedAgent = persisted.nodes.find(
      (entry) => entry.id === "agent"
    )!;
    const persistedWiring = connectedMastraMemoryWiringOf(
      persisted,
      persistedAgent
    );
    expect(persistedWiring).toHaveLength(1);
    expect(persistedWiring[0].node.id).toBe("selector");
    expect(persistedWiring[0].config.memoryConfigId).toBe(CONFIG_ID);

    const legacy = document({
      id: "saa-2710-wiring-legacy-selector",
      name: "saa-2710-wiring-legacy-selector",
      nodes: [
        node("agent", "core.agent"),
        node("selector", "core.agent.memorySelector", {
          memories: ["alpha", "beta"],
        }),
      ],
      edges: [
        edge(
          "e1",
          ["node", "selector", "memory"],
          ["node", "agent", "memory"],
          "connection"
        ),
      ],
    });
    const legacyAgent = legacy.nodes.find((entry) => entry.id === "agent")!;
    expect(connectedMastraMemoryWiringOf(legacy, legacyAgent)).toEqual([]);
  });
});

describe("declarative memory document (P2-02)", () => {
  async function catalogue() {
    const built = freshCatalogue();
    await registerBuiltInGraphNodes(built);
    for (const registration of new MastraGraphExecutionBackend().nodeRegistrations()) {
      await built.register(registration);
    }
    return built;
  }

  it("builds, validates, and compiles a document using the new memory parameters", async () => {
    const builder = new GraphWorkflowDocumentBuilder(
      "memory-builder",
      "Memory Builder"
    );
    builder.addDerivedNode(AgentNode as never, { id: "agent" });
    builder.getNode("agent")!.parameters = {
      name: "builder-agent",
      prompt: "Do the thing",
      modelAdapter: MODEL_ADAPTER as never,
    };
    builder.addDerivedNode(AgentMemoryNode as never, { id: "mem" });
    builder.getNode("mem")!.parameters = {
      provider: "memory",
      memoryConfigId: CONFIG_ID,
      threadId: "builder-thread",
      workingMemoryTemplate: "Builder: {{name}}",
    } as never;
    builder.addEdge({
      id: "memory-edge",
      type: "connection",
      source: { scope: "node", nodeId: "mem", port: "memory" },
      target: { scope: "node", nodeId: "agent", port: "memory" },
    });

    const built = builder.build();
    expect(built.nodes.map((entry) => entry.kind).sort()).toEqual([
      "core.agent",
      "core.agent.memory",
    ]);
    expect(built.nodes.find((entry) => entry.id === "mem")?.parameters).toMatchObject({
      memoryConfigId: CONFIG_ID,
      threadId: "builder-thread",
      workingMemoryTemplate: "Builder: {{name}}",
    });

    const validator = new GraphWorkflowDocumentValidator({
      catalogue: await catalogue(),
    });
    const validation = await validator.validate(built);
    expect(validation.valid).toBe(true);
    expect(validation.issues).toEqual([]);

    const compiled = new MastraWorkflowCompiler({
      stepHandlers: createMastraNodeStepHandlers(),
    }).compile(built);
    expect([...compiled.steps.keys()].sort()).toEqual(["agent", "mem"]);
  });
});
