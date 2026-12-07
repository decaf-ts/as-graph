/**
 * @module as-graph/tests/unit/graph/memory/GraphMemoryScope
 * @summary Unit coverage for the P2-02 first-class memory owner/namespace
 * scoping: the derived scope, the read/write predicates, and CRUD enforcement
 * over a RAM adapter.
 * @description Mirrors the P2-01 workspace scope contract: an authenticated
 * caller's owner/namespace is stamped on create, cross-scope reads and writes
 * are denied, list results are filtered to the caller's scope, and an owner-less
 * ("system") row is readable by any caller but not writable by a named one.
 */
import { describe, it, expect, beforeEach } from "@jest/globals";
import { ForbiddenError } from "@decaf-ts/core";
import type { Adapter } from "@decaf-ts/core";

import {
  GraphMemoryRepository,
  GraphMemoryService,
  assertGraphMemoryReadScope,
  assertGraphMemoryWriteScope,
  canAccessGraphMemory,
  createGraphMemoryRepository,
  graphMemoryScopeOf,
  isGraphMemoryScopeEmpty,
  type GraphMemoryScope,
} from "../../../../src/engine/memory";
import { createRamGraphAdapter } from "../../../../src/ram";

const ALICE: GraphMemoryScope = { owner: "alice", namespace: "acme" };
const BOB: GraphMemoryScope = { owner: "bob", namespace: "beta" };
const CAROL: GraphMemoryScope = { owner: "carol", namespace: "acme" };
const SYSTEM: GraphMemoryScope = {};

const OPTIONS = { resourceKind: "Graph memory", resourceId: "mem" };

let adapterCounter = 0;

describe("GraphMemoryScope helpers (P2-02)", () => {
  it("derives owner/namespace from authenticated principal facts", () => {
    expect(
      graphMemoryScopeOf({ user: "alice", organization: " acme " })
    ).toEqual({ owner: "alice", namespace: "acme" });
    expect(graphMemoryScopeOf({ user: "alice" })).toEqual({ owner: "alice" });
    expect(graphMemoryScopeOf({ organization: "acme" })).toEqual({
      namespace: "acme",
    });
    expect(graphMemoryScopeOf(undefined)).toEqual({});
    expect(graphMemoryScopeOf({ user: "", organization: "   " })).toEqual({});
  });

  it("treats only a scope with neither owner nor namespace as a system scope", () => {
    expect(isGraphMemoryScopeEmpty({})).toBe(true);
    expect(isGraphMemoryScopeEmpty(undefined)).toBe(true);
    expect(isGraphMemoryScopeEmpty(ALICE)).toBe(false);
    expect(isGraphMemoryScopeEmpty({ namespace: "acme" })).toBe(false);
  });

  it("reads tolerate owner-less rows but writes require strict owner equality", () => {
    const aliceRow = { owner: "alice", namespace: "acme" };
    expect(canAccessGraphMemory(aliceRow, ALICE)).toBe(true);
    expect(canAccessGraphMemory(aliceRow, CAROL)).toBe(false);
    expect(canAccessGraphMemory(aliceRow, SYSTEM)).toBe(false);
    expect(
      canAccessGraphMemory({ owner: null, namespace: "acme" }, CAROL)
    ).toBe(true);
    expect(
      canAccessGraphMemory({ owner: null, namespace: "acme" }, BOB)
    ).toBe(false);

    expect(() =>
      assertGraphMemoryReadScope(aliceRow, BOB, OPTIONS)
    ).toThrow(ForbiddenError);
    expect(() =>
      assertGraphMemoryWriteScope(
        { owner: null, namespace: null },
        ALICE,
        OPTIONS
      )
    ).toThrow(ForbiddenError);
    expect(() =>
      assertGraphMemoryWriteScope(aliceRow, ALICE, OPTIONS)
    ).not.toThrow();
  });
});

describe("GraphMemoryService owner/namespace scoping (P2-02)", () => {
  let adapter: Adapter<any, any, any, any>;
  let repository: GraphMemoryRepository;
  let service: GraphMemoryService;

  beforeEach(async () => {
    adapter = await createRamGraphAdapter(`saa-2710-memory-scope-${adapterCounter++}`);
    repository = createGraphMemoryRepository(adapter);
    service = new GraphMemoryService({ repository });
  });

  it("stamps both columns on create and allows the same scope to read the row", async () => {
    const created = await service.createMemory(
      { id: "mem-alice", provider: "memory", name: "Alice Memory" },
      ALICE
    );
    expect(created.owner).toBe("alice");
    expect(created.namespace).toBe("acme");

    const read = await service.getMemory("mem-alice", ALICE);
    expect(read.owner).toBe("alice");
    expect(read.namespace).toBe("acme");

    const config = await service.getMemoryConfig("mem-alice", ALICE);
    expect(config.id).toBe("mem-alice");
    expect(config.name).toBe("Alice Memory");
  });

  it("denies cross-scope read/write on every CRUD path and leaves the row untouched", async () => {
    async function createAliceRow() {
      return service.createMemory(
        { id: "mem-alice", provider: "memory", name: "Alice Memory" },
        ALICE
      );
    }

    const created = await createAliceRow();

    await expect(service.getMemory(created.id, BOB)).rejects.toBeInstanceOf(
      ForbiddenError
    );
    await expect(
      service.getMemoryConfig(created.id, BOB)
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      service.updateMemory(created.id, { name: "Hijacked" }, BOB)
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      service.deleteMemory(created.id, BOB)
    ).rejects.toBeInstanceOf(ForbiddenError);

    const stillThere = await service.getMemory(created.id, ALICE);
    expect(stillThere.name).toBe("Alice Memory");
    expect(stillThere.owner).toBe("alice");
    expect(stillThere.namespace).toBe("acme");
  });

  it("filters list by owner and namespace, denying same-tenant different-owner reads", async () => {
    await service.createMemory({ id: "mem-alice" }, ALICE);
    const tenantRow = await service.createMemory({ id: "mem-tenant" }, {
      namespace: "acme",
    });
    expect(tenantRow.owner ?? undefined).toBeUndefined();
    expect(tenantRow.namespace).toBe("acme");

    await expect(service.listMemories(BOB)).resolves.toEqual([]);

    const aliceList = await service.listMemories(ALICE);
    expect(aliceList.map((row) => row.id).sort()).toEqual([
      "mem-alice",
      "mem-tenant",
    ]);

    await expect(
      service.getMemory("mem-alice", CAROL)
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      service.getMemory("mem-tenant", CAROL)
    ).resolves.toMatchObject({ id: "mem-tenant", namespace: "acme" });
    await expect(
      service.getMemory("mem-tenant", BOB)
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("makes a system row readable by any caller but not writable by a named caller", async () => {
    const system = await service.createMemory({ id: "mem-system" }, SYSTEM);
    expect(system.owner ?? undefined).toBeUndefined();
    expect(system.namespace ?? undefined).toBeUndefined();

    await expect(
      service.getMemory("mem-system", ALICE)
    ).resolves.toMatchObject({ id: "mem-system" });
    await expect(
      service.getMemoryConfig("mem-system", BOB)
    ).resolves.toMatchObject({ id: "mem-system" });

    await expect(
      service.updateMemory("mem-system", { name: "Nope" }, ALICE)
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      service.deleteMemory("mem-system", BOB)
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      service.getMemory("mem-system", SYSTEM)
    ).resolves.toMatchObject({ id: "mem-system" });
  });

  it("rejects a cross-scope create over an existing row id without mutating the original", async () => {
    await service.createMemory(
      { id: "mem-shared", name: "Original Memory" },
      ALICE
    );

    await expect(
      service.createMemory(
        { id: "mem-shared", name: "Hijacked Memory" },
        BOB
      )
    ).rejects.toBeInstanceOf(ForbiddenError);

    const read = await service.getMemory("mem-shared", ALICE);
    expect(read.name).toBe("Original Memory");
    expect(read.owner).toBe("alice");
    expect(read.namespace).toBe("acme");
  });
});
