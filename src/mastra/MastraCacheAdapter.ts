/**
 * @module as-graph/mastra/MastraCacheAdapter
 * @summary Adapts Mastra's server cache to the decaf cache driver contract.
 * @description Binds the reusable `@decaf-ts/integrations/cache` service to a
 * Mastra `MastraServerCache`; no live cache leaks into a document and an unbound
 * cache fails closed.
 */

import {
  InMemoryServerCache,
  type MastraServerCache,
} from "@mastra/core/cache";
import {
  CacheBindingError,
  CacheService,
  type CacheConfig,
  type CacheDriver,
  type CacheScopeSpec,
} from "@decaf-ts/integrations/cache";

/** Options for a Mastra-backed cache service. */
export interface MastraCacheAdapterOptions {
  /** Bound Mastra server cache. Required for a live cache. */
  cache?: MastraServerCache;
  /** JSON-safe cache configuration. */
  config?: CacheConfig;
  /** Default owner/namespace scope. */
  scope?: CacheScopeSpec;
}

/**
 * Adapts a Mastra `MastraServerCache` to the decaf {@link CacheDriver} contract.
 * Every method delegates to the bound cache; nothing is re-implemented.
 */
export class MastraCacheDriver implements CacheDriver {
  constructor(private readonly cache: MastraServerCache) {}

  /**
   * Reads a value by key.
   *
   * @param key - The cache key.
   * @returns The stored value, or `undefined`.
   */
  get(key: string): Promise<unknown> {
    return this.cache.get(key);
  }

  /**
   * Writes a value with an optional TTL.
   *
   * @param key - The cache key.
   * @param value - The value to store.
   * @param ttlMs - Optional time-to-live in milliseconds.
   */
  set(key: string, value: unknown, ttlMs?: number): Promise<void> {
    return this.cache.set(key, value, ttlMs);
  }

  /**
   * Deletes a key.
   *
   * @param key - The cache key.
   */
  delete(key: string): Promise<void> {
    return this.cache.delete(key);
  }

  /**
   * Clears the whole cache.
   */
  clear(): Promise<void> {
    return this.cache.clear();
  }

  /**
   * Atomically increments a numeric entry.
   *
   * @param key - The cache key.
   * @returns The incremented value.
   */
  increment(key: string): Promise<number> {
    return this.cache.increment(key);
  }

  /**
   * Returns the length of a list entry.
   *
   * @param key - The list key.
   * @returns The number of elements.
   */
  listLength(key: string): Promise<number> {
    return this.cache.listLength(key);
  }

  /**
   * Appends a value to a list entry.
   *
   * @param key - The list key.
   * @param value - The value to append.
   */
  listPush(key: string, value: unknown): Promise<void> {
    return this.cache.listPush(key, value);
  }

  /**
   * Reads a range of a list entry.
   *
   * @param key - The list key.
   * @param from - Start index (inclusive).
   * @param to - End index (exclusive), when supplied.
   * @returns The selected values.
   */
  listFromTo(key: string, from: number, to?: number): Promise<unknown[]> {
    return this.cache.listFromTo(key, from, to);
  }

  /**
   * Appends an indexed value to a list, incrementing a counter key.
   *
   * @param listKey - The list key.
   * @param counterKey - The counter key.
   * @param value - The value to append.
   * @param ttlMs - Optional time-to-live in milliseconds.
   * @returns The new index.
   */
  listPushIndexed(
    listKey: string,
    counterKey: string,
    value: Record<string, unknown>,
    ttlMs?: number
  ): Promise<number> {
    return this.cache.listPushIndexed(listKey, counterKey, value, ttlMs);
  }
}

/**
 * Wraps a Mastra server cache as a decaf cache driver. Fails closed when no
 * cache is bound rather than fabricating one.
 */
export function createMastraCacheDriver(
  cache?: MastraServerCache
): MastraCacheDriver {
  if (!cache) {
    throw new CacheBindingError(
      "A Mastra server cache must be bound before creating a Mastra cache driver"
    );
  }
  return new MastraCacheDriver(cache);
}

/** Options for {@link createMastraServerCache}. */
export interface MastraServerCacheOptions {
  /** Maximum number of entries kept by the in-memory Mastra cache. */
  maxSize?: number;
  /** Default TTL in milliseconds. */
  ttlMs?: number;
}

/**
 * Creates Mastra's `InMemoryServerCache`. The binding is a static module import
 * so `src/mastra/**` never carries a dynamic module load (the C11 security
 * invariant); the cache is the real Mastra implementation, not a decaf
 * re-implementation.
 */
export async function createMastraServerCache(
  options: MastraServerCacheOptions = {}
): Promise<MastraServerCache> {
  return new InMemoryServerCache(options);
}

/**
 * Builds a decaf cache service over an optional Mastra server cache. When no
 * cache is supplied the service is still constructed with the `mastra` provider
 * so the unbound state is explicit and every operation fails closed.
 */
export function createMastraCacheService(
  options: MastraCacheAdapterOptions = {}
): CacheService {
  return new CacheService({
    driver: options.cache
      ? new MastraCacheDriver(options.cache)
      : undefined,
    config: {
      ...(options.config ?? {}),
      provider: options.config?.provider ?? "mastra",
    },
    scope: options.scope,
    provider: "mastra",
  });
}
