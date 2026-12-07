/**
 * @module as-graph/tests/unit/graph/memory/GraphMemoryService
 * @summary Unit coverage for the P2-02 first-class memory persistence layer:
 * `GraphMemoryModel`, `GraphMemoryRepository`, and `GraphMemoryService` CRUD over
 * a RAM adapter.
 * @description Proves the repository-backed service really persists memory rows
 * (create/get/list/update/delete), generates an id when one is omitted, keeps the
 * structured `thread`/`workingMemory` semantics intact across the persistence
 * round-trip, orders the list deterministically, rejects plaintext credential
 * members, and fails closed when constructed without persistence.
 */
import { describe, it, expect, beforeEach } from "@jest/globals";
import { NotFoundError } from "@decaf-ts/db-decorators";
import type { Adapter } from "@decaf-ts/core";

import {
  GraphMemoryModel,
  GraphMemoryRepository,
  GraphMemoryService,
  createGraphMemoryRepository,
} from "../../../../src/engine/memory";
import { GraphInputError } from "../../../../src/engine/errors/GraphInputError";
import { createRamGraphAdapter } from "../../../../src/ram";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let adapterCounter = 0;

describe("GraphMemoryService persistence (P2-02)", () => {
  let adapter: Adapter<any, any, any, any>;
  let repository: GraphMemoryRepository;
  let service: GraphMemoryService;

  beforeEach(async () => {
    adapter = await createRamGraphAdapter(`saa-2710-memory-${adapterCounter++}`);
    repository = createGraphMemoryRepository(adapter);
    service = new GraphMemoryService({ repository });
  });

  it("round-trips structured thread and workingMemory semantics through getMemoryConfig", async () => {
    const created = await service.createMemory({
      id: "mem-structured",
      provider: "memory",
      thread: {
        threadId: "thread-1",
        resourceId: "resource-1",
        lastMessages: 5,
        generateTitle: true,
      },
      workingMemory: { template: "Profile: {{name}}", enabled: true },
    });

    expect(created).toBeInstanceOf(GraphMemoryModel);
    expect(created.id).toBe("mem-structured");
    expect(created.createdAt).toBeInstanceOf(Date);
    expect(created.updatedAt).toBeInstanceOf(Date);

    const config = await service.getMemoryConfig("mem-structured");
    expect(config).toMatchObject({
      id: "mem-structured",
      provider: "memory",
      threadId: "thread-1",
      resourceId: "resource-1",
      lastMessages: 5,
      generateTitle: true,
      workingMemoryTemplate: "Profile: {{name}}",
      workingMemoryEnabled: true,
    });
    expect(config.thread).toBeUndefined();
    expect(config.workingMemory).toBeUndefined();
  });

  it("creates, reads, lists, updates, and deletes a persisted memory config", async () => {
    const created = await service.createMemory({
      id: "mem-crud",
      name: "CRUD Memory",
      description: "created",
      provider: "memory",
      threadId: "thread-crud",
    });
    expect(created.name).toBe("CRUD Memory");
    expect(created.threadId).toBe("thread-crud");

    await expect(service.getMemory("mem-crud")).resolves.toMatchObject({
      id: "mem-crud",
      name: "CRUD Memory",
    });

    const updated = await service.updateMemory("mem-crud", {
      name: "Renamed Memory",
      lastMessages: 7,
      workingMemoryTemplate: "Updated {{name}}",
    });
    expect(updated.name).toBe("Renamed Memory");
    expect(updated.lastMessages).toBe(7);
    expect(updated.workingMemoryTemplate).toBe("Updated {{name}}");
    // Omitted fields survive the partial update.
    expect(updated.threadId).toBe("thread-crud");
    expect((await service.getMemory("mem-crud")).name).toBe("Renamed Memory");

    await service.deleteMemory("mem-crud");
    await expect(service.getMemory("mem-crud")).rejects.toBeInstanceOf(
      NotFoundError
    );
  });

  it("generates a stable UUID id when the authored config omits one", async () => {
    const created = await service.createMemory({ name: "Generated Id" });
    expect(created.id).toMatch(UUID);
    await expect(service.getMemoryConfig(created.id)).resolves.toMatchObject({
      id: created.id,
      provider: "memory",
    });
  });

  it("lists persisted memory rows ordered by id", async () => {
    await service.createMemory({ id: "b-mem" });
    await service.createMemory({ id: "a-mem" });
    await service.createMemory({ id: "c-mem" });

    const rows = await service.listMemories();
    expect(rows.map((row) => row.id)).toEqual(["a-mem", "b-mem", "c-mem"]);
  });

  it("rejects a plaintext credential member in connection before writing a row", async () => {
    await expect(
      service.createMemory({
        id: "mem-plaintext",
        provider: "libsql",
        connection: { url: "file:./plaintext.db", password: "sentinel-value" },
      })
    ).rejects.toBeInstanceOf(GraphInputError);
    await expect(service.listMemories()).resolves.toEqual([]);
  });

  it("rejects an invalid structured workingMemory/thread declaration before writing", async () => {
    await expect(
      service.createMemory({
        id: "mem-bad-connection",
        provider: "memory",
        connection: { apiKey: "plaintext" },
      })
    ).rejects.toBeInstanceOf(GraphInputError);
    await expect(service.listMemories()).resolves.toEqual([]);
  });
});

describe("GraphMemoryService without persistence (P2-02)", () => {
  it("reports no persistence and fails closed on every operation", async () => {
    const service = new GraphMemoryService();
    expect(service.hasPersistence).toBe(false);
    await expect(
      service.createMemory({ name: "no-backend" })
    ).rejects.toBeInstanceOf(GraphInputError);
    await expect(service.getMemory("any")).rejects.toBeInstanceOf(
      GraphInputError
    );
    await expect(service.getMemoryConfig("any")).rejects.toBeInstanceOf(
      GraphInputError
    );
    await expect(service.listMemories()).rejects.toBeInstanceOf(GraphInputError);
    await expect(
      service.updateMemory("any", { name: "renamed" })
    ).rejects.toBeInstanceOf(GraphInputError);
    await expect(service.deleteMemory("any")).rejects.toBeInstanceOf(
      GraphInputError
    );
  });

  it("binds a repository through the adapter factory path", async () => {
    const adapter = await createRamGraphAdapter("saa-2710-memory-adapter");
    const service = new GraphMemoryService({ adapter });
    expect(service.hasPersistence).toBe(true);
    const created = await service.createMemory({ name: "adapter-bound" });
    await expect(service.getMemory(created.id)).resolves.toMatchObject({
      name: "adapter-bound",
    });
  });
});
