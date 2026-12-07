/**
 * @module as-graph/tests/integration/mastra/MastraCacheIntegration
 * @summary Integration evidence for the real Mastra in-memory server cache
 * bound through the decaf cache contract (P2-07).
 * @description Builds the real `@mastra/core` `InMemoryServerCache` via
 * `createMastraServerCache()`, wraps it with `createMastraCacheDriver()` and
 * `createMastraCacheService()`, and exercises set/get/list/increment through
 * the decaf cache surface. Also proves the unbound service fails closed.
 */
import { describe, it, expect } from "@jest/globals";
import {
  createMastraCacheDriver,
  createMastraCacheService,
  createMastraServerCache,
} from "../../../src/mastra/MastraCacheAdapter";
import { CacheBindingError } from "@decaf-ts/integrations/cache";

describe("real Mastra server cache through the decaf contract (P2-07)", () => {
  it("creates the real InMemoryServerCache", async () => {
    const cache = await createMastraServerCache({ maxSize: 25, ttlMs: 0 });
    expect(cache).toBeDefined();
    for (const method of [
      "get",
      "set",
      "delete",
      "clear",
      "increment",
      "listLength",
      "listPush",
      "listFromTo",
      "listPushIndexed",
    ] as const) {
      expect(typeof cache[method]).toBe("function");
    }
  });

  it("drives set/get/list/increment through the Mastra-backed driver", async () => {
    const cache = await createMastraServerCache({ maxSize: 25, ttlMs: 0 });
    const driver = createMastraCacheDriver(cache);

    await driver.set("key", { value: 1 });
    expect(await driver.get("key")).toEqual({ value: 1 });

    expect(await driver.increment("counter")).toBe(1);
    expect(await driver.increment("counter")).toBe(2);

    await driver.listPush("list", { n: 1 });
    await driver.listPush("list", { n: 2 });
    expect(await driver.listLength("list")).toBe(2);
    expect(await driver.listFromTo("list", 0)).toEqual([{ n: 1 }, { n: 2 }]);

    const index = await driver.listPushIndexed("events", "events:i", {
      kind: "a",
    });
    expect(index).toBe(0);
    expect(await driver.listFromTo("events", 0)).toEqual([
      { kind: "a", index: 0 },
    ]);

    await driver.delete("key");
    expect(await driver.get("key")).toBeUndefined();
  });

  it("serves a CacheService over the real Mastra cache", async () => {
    const cache = await createMastraServerCache({ maxSize: 25, ttlMs: 0 });
    const service = createMastraCacheService({ cache });

    expect(service.provider).toBe("mastra");
    expect(service.hasDriver).toBe(true);

    await service.set("profile", { name: "Alice", tags: ["a", "b"] });
    expect(await service.get("profile")).toEqual({
      name: "Alice",
      tags: ["a", "b"],
    });
    expect(await service.has("profile")).toBe(true);

    await service.listPush("stack", { n: 1 });
    await service.listPush("stack", { n: 2 });
    expect(await service.listLength("stack")).toBe(2);
    expect(await service.listRange("stack", 0)).toEqual([{ n: 1 }, { n: 2 }]);

    expect(await service.increment("hits")).toBe(1);
    expect(await service.increment("hits")).toBe(2);

    await service.delete("profile");
    expect(await service.has("profile")).toBe(false);

    await service.set("temp", 1);
    await service.clear();
    expect(await service.has("temp")).toBe(false);
  });

  it("fails closed when no Mastra cache is bound", async () => {
    const service = createMastraCacheService();
    expect(service.provider).toBe("mastra");
    expect(service.hasDriver).toBe(false);

    await expect(service.get("k")).rejects.toBeInstanceOf(CacheBindingError);
    await expect(service.set("k", 1)).rejects.toBeInstanceOf(CacheBindingError);
  });
});
