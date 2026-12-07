/**
 * @module as-graph/tests/unit/graph/runs/GraphRunBusTransport
 * @summary `GRAPH_BUS_TRANSPORT` resolution: unset/`auto` select the
 * benchmarked integration streams default, `pubsub`/`streams` select
 * themselves, and `bullmq`/invalid values fail closed with
 * `GRAPH_RUN_CONFIG_INVALID`.
 */
import { describe, it, expect } from "@jest/globals";
import {
  resolveBusTransport,
  type GraphBusTransportKind,
} from "../../../../src/nest/graph/GraphRunInfrastructure";
import {
  DEFAULT_GRAPH_RUN_BUS_TRANSPORT,
  IntegrationRedisGraphRunBus,
} from "../../../../src/engine/runs/bus/IntegrationRedisGraphRunBus";
import { RedisGraphRunBus } from "../../../../src/engine/runs/bus/RedisGraphRunBus";
import { GraphExecutionError } from "../../../../src/engine/errors/GraphExecutionError";

/** The machine-readable graph code of a thrown resolver error. */
function graphCodeOf(thrown: unknown): string | undefined {
  return (thrown as { graphCode?: string } | undefined)?.graphCode;
}

describe("resolveBusTransport", () => {
  it("defaults to the benchmarked integration streams transport when unset", () => {
    expect(resolveBusTransport({})).toBe("streams");
    expect(DEFAULT_GRAPH_RUN_BUS_TRANSPORT).toBe("streams");
  });

  it("resolves auto to streams", () => {
    expect(resolveBusTransport({ GRAPH_BUS_TRANSPORT: "auto" })).toBe("streams");
    expect(resolveBusTransport({ GRAPH_BUS_TRANSPORT: "  AUTO  " })).toBe("streams");
  });

  it("selects pubsub explicitly", () => {
    expect(resolveBusTransport({ GRAPH_BUS_TRANSPORT: "pubsub" })).toBe("pubsub");
    expect(resolveBusTransport({ GRAPH_BUS_TRANSPORT: "PUBSUB" })).toBe("pubsub");
  });

  it("selects streams explicitly", () => {
    expect(resolveBusTransport({ GRAPH_BUS_TRANSPORT: "streams" })).toBe("streams");
    expect(resolveBusTransport({ GRAPH_BUS_TRANSPORT: " Streams " })).toBe("streams");
  });

  it("rejects bullmq as a bus with GRAPH_RUN_CONFIG_INVALID", () => {
    let thrown: unknown;
    try {
      resolveBusTransport({ GRAPH_BUS_TRANSPORT: "bullmq" });
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(GraphExecutionError);
    expect(graphCodeOf(thrown)).toBe("GRAPH_RUN_CONFIG_INVALID");
    expect((thrown as Error).message).toContain("BullMQ is the run QUEUE");
  });

  it("rejects an unknown transport with GRAPH_RUN_CONFIG_INVALID", () => {
    for (const value of ["celery", "nats", "pulsar", "sse"]) {
      let thrown: unknown;
      try {
        resolveBusTransport({ GRAPH_BUS_TRANSPORT: value });
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(GraphExecutionError);
      expect(graphCodeOf(thrown)).toBe("GRAPH_RUN_CONFIG_INVALID");
      expect((thrown as Error).message).toContain(`got '${value}'`);
    }
  });

  it("only accepts the documented kind set", () => {
    const documented: GraphBusTransportKind[] = ["auto", "pubsub", "streams", "bullmq"];
    for (const kind of documented) {
      if (kind === "bullmq") {
        expect(() => resolveBusTransport({ GRAPH_BUS_TRANSPORT: kind })).toThrow(
          GraphExecutionError
        );
      } else {
        expect(resolveBusTransport({ GRAPH_BUS_TRANSPORT: kind })).toBe(
          kind === "auto" ? "streams" : kind
        );
      }
    }
  });
});

/**
 * The bus must honour the transport it was constructed with: `auto`/unset is
 * the streams default, an explicit `pubsub`/`streams` selects itself, and the
 * backwards-compatible `RedisGraphRunBus(url)` stays pubsub. Constructing a
 * bus does not connect, so these are pure selection assertions.
 */
describe("IntegrationRedisGraphRunBus transport selection", () => {
  const url = "redis://127.0.0.1:1";

  it("defaults to streams for auto/unset", () => {
    expect(new IntegrationRedisGraphRunBus({ url }).transportKind).toBe("streams");
    expect(new IntegrationRedisGraphRunBus({ url, transport: "auto" }).transportKind).toBe(
      "streams"
    );
  });

  it("honours an explicit streams transport", () => {
    expect(
      new IntegrationRedisGraphRunBus({ url, transport: "streams" }).transportKind
    ).toBe("streams");
  });

  it("honours an explicit pubsub transport", () => {
    expect(
      new IntegrationRedisGraphRunBus({ url, transport: "pubsub" }).transportKind
    ).toBe("pubsub");
  });

  it("keeps RedisGraphRunBus(url) on pubsub for backwards compatibility", () => {
    expect(new RedisGraphRunBus(url).transportKind).toBe("pubsub");
  });

  it("reports the redis bus kind", () => {
    expect(new IntegrationRedisGraphRunBus({ url }).kind).toBe("redis");
    expect(new RedisGraphRunBus(url).kind).toBe("redis");
  });
});
