/**
 * @module as-graph/engine/runs/bus/RedisGraphRunBus
 * @summary Backwards-compatible pub/sub-default Redis run bus name.
 * @description Defaults to Redis pub/sub so existing `new RedisGraphRunBus(url)`
 * callers keep their behaviour; use {@link IntegrationRedisGraphRunBus} for the
 * benchmarked streams default.
 */
import {
  IntegrationRedisGraphRunBus,
  type GraphRunBusTransport,
} from "./IntegrationRedisGraphRunBus";

/**
 * Backwards-compatible name for {@link IntegrationRedisGraphRunBus}.
 *
 * It defaults to Redis pub/sub over the integration-owned transport so existing
 * callers that construct `new RedisGraphRunBus(url)` keep working.
 */
export class RedisGraphRunBus extends IntegrationRedisGraphRunBus {
  constructor(url: string, transport: GraphRunBusTransport = "pubsub") {
    super({ url, transport });
  }
}
