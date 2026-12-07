/**
 * @module as-graph/tests/unit/graph/mastra/MastraCacheAdapter
 * @summary Unit evidence for the Mastra cache adapter (P2-07).
 * @description Proves `MastraCacheDriver` is a pure pass-through to a bound
 * `MastraServerCache` (every method forwards the same arguments and returns the
 * same result), that driver creation fails closed without a cache, and that
 * `createMastraCacheService` binds the `mastra` provider to the injected cache
 * while an unbound service fails closed.
 */
import { describe, it, expect } from "@jest/globals";
import type { MastraServerCache } from "@mastra/core/cache";
import {
  MastraCacheDriver,
  createMastraCacheDriver,
  createMastraCacheService,
} from "../../../../src/mastra/MastraCacheAdapter";
import { CacheBindingError } from "@decaf-ts/integrations/cache";

interface Call {
  op: string;
  args: unknown[];
}

class FakeMastraServerCache {
  readonly calls: Call[] = [];
  private readonly values = new Map<string, unknown>();
  private readonly lists = new Map<string, unknown[]>();
  private counter = 0;

  private record(op: string, ...args: unknown[]): void {
    this.calls.push({ op, args });
  }

  async get(key: string): Promise<unknown> {
    this.record("get", key);
    return this.values.get(key);
  }

  async set(key: string, value: unknown, ttlMs?: number): Promise<void> {
    this.record("set", key, value, ttlMs);
    this.values.set(key, value);
  }

  async delete(key: string): Promise<void> {
    this.record("delete", key);
    this.values.delete(key);
  }

  async clear(): Promise<void> {
    this.record("clear");
    this.values.clear();
    this.lists.clear();
  }

  async increment(key: string): Promise<number> {
    this.record("increment", key);
    this.counter += 1;
    return this.counter;
  }

  async listLength(key: string): Promise<number> {
    this.record("listLength", key);
    return (this.lists.get(key) ?? []).length;
  }

  async listPush(key: string, value: unknown): Promise<void> {
    this.record("listPush", key, value);
    const list = this.lists.get(key) ?? [];
    list.push(value);
    this.lists.set(key, list);
  }

  async listFromTo(key: string, from: number, to?: number): Promise<unknown[]> {
    this.record("listFromTo", key, from, to);
    const list = this.lists.get(key) ?? [];
    return list.slice(from, to ?? list.length);
  }

  async listPushIndexed(
    listKey: string,
    counterKey: string,
    value: Record<string, unknown>,
    ttlMs?: number
  ): Promise<number> {
    this.record("listPushIndexed", listKey, counterKey, value, ttlMs);
    const index = (this.lists.get(listKey) ?? []).length;
    const list = this.lists.get(listKey) ?? [];
    list.push({ ...value, index });
    this.lists.set(listKey, list);
    return index;
  }
}

function asServerCache(fake: FakeMastraServerCache): MastraServerCache {
  return fake as unknown as MastraServerCache;
}

describe("MastraCacheAdapter (P2-07)", () => {
  it("forwards every driver method to the bound Mastra server cache", async () => {
    const fake = new FakeMastraServerCache();
    const driver = new MastraCacheDriver(asServerCache(fake));
    const payload = { a: 1 };

    await driver.set("k", payload, 25);
    expect(await driver.get("k")).toBe(payload);
    await driver.delete("k");
    await driver.clear();
    expect(await driver.increment("counter")).toBe(1);
    await driver.listPush("list", payload);
    expect(await driver.listLength("list")).toBe(1);
    expect(await driver.listFromTo("list", 0, 5)).toEqual([payload]);
    expect(
      await driver.listPushIndexed("events", "events:i", payload, 7)
    ).toBe(0);

    expect(fake.calls).toEqual([
      { op: "set", args: ["k", payload, 25] },
      { op: "get", args: ["k"] },
      { op: "delete", args: ["k"] },
      { op: "clear", args: [] },
      { op: "increment", args: ["counter"] },
      { op: "listPush", args: ["list", payload] },
      { op: "listLength", args: ["list"] },
      { op: "listFromTo", args: ["list", 0, 5] },
      { op: "listPushIndexed", args: ["events", "events:i", payload, 7] },
    ]);
  });

  it("fails closed creating a driver without a cache", () => {
    expect(() => createMastraCacheDriver()).toThrow(CacheBindingError);
    expect(() => createMastraCacheDriver(undefined)).toThrow(
      /must be bound before creating a Mastra cache driver/
    );
    expect(createMastraCacheDriver(asServerCache(new FakeMastraServerCache()))).toBeInstanceOf(
      MastraCacheDriver
    );
  });

  it("binds the mastra provider to an injected cache service", async () => {
    const fake = new FakeMastraServerCache();
    const service = createMastraCacheService({ cache: asServerCache(fake) });

    expect(service.provider).toBe("mastra");
    expect(service.hasDriver).toBe(true);

    await service.set("profile", { name: "Alice" });
    expect(fake.calls[0]).toEqual({
      op: "set",
      args: ["profile", { name: "Alice" }, 300_000],
    });
    expect(await service.get("profile")).toEqual({ name: "Alice" });

    await service.listPush("list", { n: 1 });
    expect(fake.calls.at(-1)).toEqual({
      op: "listPush",
      args: ["list", { n: 1 }],
    });
  });

  it("scopes keys before delegating to the Mastra cache", async () => {
    const fake = new FakeMastraServerCache();
    const service = createMastraCacheService({
      cache: asServerCache(fake),
      config: { namespace: "app" },
      scope: { owner: "alice" },
    });

    await service.set("k", 1);
    expect(fake.calls[0].args[0]).toBe("cache:app:alice:k");
  });

  it("fails closed on an unbound mastra service", async () => {
    const service = createMastraCacheService();
    expect(service.provider).toBe("mastra");
    expect(service.hasDriver).toBe(false);
    await expect(service.get("k")).rejects.toBeInstanceOf(CacheBindingError);
    await expect(service.set("k", 1)).rejects.toBeInstanceOf(CacheBindingError);
  });
});
