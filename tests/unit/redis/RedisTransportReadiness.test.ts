/**
 * @module as-graph/tests/unit/redis/RedisTransportReadiness
 * @summary Bounded readiness for the integration-owned `RedisTransport`: a
 * syntactically valid but unreachable endpoint must fail its `ping()` probe
 * quickly instead of leaving `connect()` pending on an endless reconnect loop.
 * @description The as-graph run bus resolves its transport through
 * `@decaf-ts/integrations/redis`, whose `connect()` installs a
 * `connectTimeout` and a capped `reconnectStrategy` on the publisher,
 * subscriber and stream reader. Port `1` on loopback is a valid URL that
 * refuses connections immediately, so it exercises the bounded failure path
 * without any live Redis/Dragonfly dependency.
 */
import { describe, it, expect } from "@jest/globals";
import { RedisTransport } from "@decaf-ts/integrations/redis";

jest.setTimeout(15_000);

describe("RedisTransport readiness against an unreachable endpoint", () => {
  it("ping() resolves false within ~5s instead of hanging on reconnect", async () => {
    const transport = new RedisTransport({ url: "redis://127.0.0.1:1" });
    const started = Date.now();
    try {
      const ready = await transport.ping();
      const elapsed = Date.now() - started;
      expect(ready).toBe(false);
      expect(elapsed).toBeLessThan(5_000);
    } finally {
      await transport.close();
    }
  });
});
