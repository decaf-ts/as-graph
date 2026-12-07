/**
 * @module as-graph/tests/unit/graph/memory/MastraMemoryService
 * @summary Unit coverage for the P2-02 `MastraMemoryService`: persisting a
 * first-class memory config through a RAM-backed `GraphMemoryService` and
 * resolving a persisted `memoryConfigId` reference (with inline overrides) into
 * the effective mastra config and a live `@mastra/memory` `Memory`.
 * @description Proves the fail-closed path when a persisted reference is resolved
 * without persistence, and the module-default service binding run paths use.
 */
import { afterEach, beforeEach, describe, expect, it } from "@jest/globals";
import { Memory } from "@mastra/memory";
import type { Adapter } from "@decaf-ts/core";

import {
  GraphMemoryService,
} from "../../../../src/engine/memory";
import {
  MastraMemoryService,
  defaultMastraMemoryService,
  resetDefaultMastraMemoryService,
  resolveMastraMemory,
  setDefaultMastraMemoryService,
} from "../../../../src/mastra/MastraMemory";
import { GRAPH_MASTRA_MEMORY_UNAVAILABLE } from "../../../../src/mastra/types";
import { GraphInputError } from "../../../../src/engine/errors/GraphInputError";
import { createRamGraphAdapter } from "../../../../src/ram";

let adapterCounter = 0;

describe("MastraMemoryService persisted-reference resolution (P2-02)", () => {
  let adapter: Adapter<any, any, any, any>;
  let graphMemories: GraphMemoryService;
  let service: MastraMemoryService;

  beforeEach(async () => {
    adapter = await createRamGraphAdapter(
      `saa-2710-mastra-memory-${adapterCounter++}`
    );
    graphMemories = new GraphMemoryService({ adapter });
    service = new MastraMemoryService({ memories: graphMemories });
  });

  afterEach(() => {
    resetDefaultMastraMemoryService();
  });

  async function persistConfig(id: string, overrides: Record<string, unknown> = {}) {
    return graphMemories.createMemory({
      id,
      provider: "memory",
      threadId: "stored-thread",
      resourceId: "stored-resource",
      lastMessages: 6,
      workingMemoryTemplate: "Stored: {{name}}",
      workingMemoryEnabled: true,
      ...overrides,
    });
  }

  it("resolves a wired memoryConfigId into the stored mastra config", async () => {
    await persistConfig("persisted-mem");

    const config = await service.resolveMemoryConfig({
      nodeId: "mem-node",
      kind: "core.agent.memory",
      parameters: { memoryConfigId: "persisted-mem" },
    });

    expect(config).toMatchObject({
      provider: "memory",
      id: "persisted-mem",
      threadId: "stored-thread",
      resourceId: "stored-resource",
      lastMessages: 6,
      workingMemoryTemplate: "Stored: {{name}}",
      workingMemoryEnabled: true,
    });
  });

  it("lets inline fields override the stored config while keeping the rest", async () => {
    await persistConfig("persisted-mem");

    const config = await service.resolveMemoryConfig({
      nodeId: "mem-node",
      kind: "core.agent.memory",
      parameters: {
        memoryConfigId: "persisted-mem",
        threadId: "inline-thread",
        lastMessages: 2,
        workingMemoryTemplate: "Inline: {{name}}",
      },
    });

    expect(config.threadId).toBe("inline-thread");
    expect(config.lastMessages).toBe(2);
    expect(config.workingMemoryTemplate).toBe("Inline: {{name}}");
    // Fields not overridden keep the stored values.
    expect(config.resourceId).toBe("stored-resource");
    expect(config.provider).toBe("memory");
  });

  it("keeps the stored provider when the inline wiring omits one", async () => {
    await persistConfig("persisted-libsql", {
      provider: "libsql",
      connection: { url: "file:./persisted-libsql.db" },
    });

    const config = await service.resolveMemoryConfig({
      nodeId: "mem-node",
      kind: "core.agent.memory",
      parameters: { memoryConfigId: "persisted-libsql", threadId: "inline-t" },
    });

    expect(config.provider).toBe("libsql");
    expect(config.threadId).toBe("inline-t");
  });

  it("resolves a persisted reference into a live mastra Memory with its stored thread", async () => {
    await persistConfig("persisted-mem");

    const { memory, descriptor } = await service.resolveMemory({
      nodeId: "mem-node",
      kind: "core.agent.memory",
      parameters: { memoryConfigId: "persisted-mem" },
    });

    expect(memory).toBeInstanceOf(Memory);
    expect(descriptor).toMatchObject({
      type: "mastra.memory",
      provider: "memory",
      id: "persisted-mem",
      threadId: "stored-thread",
      resourceId: "stored-resource",
      workingMemory: { enabled: true, template: "Stored: {{name}}" },
    });
  });

  it("fails closed when a persisted reference is resolved without persistence", async () => {
    const offline = new MastraMemoryService();
    expect(offline.hasPersistence).toBe(false);
    await expect(
      offline.resolveMemoryConfig({
        nodeId: "mem-node",
        kind: "core.agent.memory",
        parameters: { memoryConfigId: "persisted-mem" },
      })
    ).rejects.toMatchObject({ graphCode: GRAPH_MASTRA_MEMORY_UNAVAILABLE });

    // A non-reference wiring still resolves without persistence (no stored row).
    await expect(
      offline.resolveMemoryConfig({
        nodeId: "mem-node",
        kind: "core.agent.memory",
        parameters: { provider: "memory", threadId: "inline" },
      })
    ).resolves.toMatchObject({ provider: "memory", threadId: "inline" });
  });

  it("fails closed when createMemory is called without persistence", async () => {
    const offline = new MastraMemoryService();
    await expect(
      offline.createMemory({ name: "no-backend" })
    ).rejects.toBeInstanceOf(GraphInputError);
  });

  it("resolves a persisted reference through the module-default service binding", async () => {
    await persistConfig("persisted-mem");
    setDefaultMastraMemoryService(service);
    expect(defaultMastraMemoryService()).toBe(service);

    const { descriptor } = await resolveMastraMemory({
      provider: "memory",
      memoryConfigId: "persisted-mem",
      providerDefaulted: true,
    });

    expect(descriptor.threadId).toBe("stored-thread");
    expect(descriptor.resourceId).toBe("stored-resource");
    expect(descriptor.lastMessages).toBe(6);

    resetDefaultMastraMemoryService();
    // The default service is lazily recreated without persistence after reset.
    expect(defaultMastraMemoryService()).not.toBe(service);
    expect(defaultMastraMemoryService().hasPersistence).toBe(false);
  });
});
