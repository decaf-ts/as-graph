/**
 * @module as-graph/tests/integration/graph/runBusTeardown
 * @summary SAA-2644 regression: the integration Redis pub/sub transport must
 * never hang shutdown when an `unsubscribe()` is still in flight. Covers the
 * real failure path (`GraphRunService.shutdown()` fires the control unsubscribe
 * without awaiting it, then `bus.close()` -> `RedisTransport.close()` ->
 * `subscriber.quit()`), the bus-level `close()` path with a live subscription,
 * and `RedisTransport.close()` directly with an in-flight unsubscribe.
 * @description
 * node-redis 6.3.1 leaves `quit()` pending forever if an unsubscribe is still
 * in flight on the same connection; `RedisTransport.close()` now waits (bounded)
 * for pending unsubscribes and falls back to `destroy()`. Each case asserts the
 * teardown resolves well under 5s so a regression shows up as a hard timeout,
 * not a hung run. The shared fan-out uses live Dragonfly pub/sub cross-process
 * traffic plus a cross-process cancel so the control subscription is genuinely
 * in flight at shutdown.
 */
import { jest, describe, it, expect, afterAll } from "@jest/globals";
import { randomUUID } from "node:crypto";
import { createClient, type RedisClientType } from "redis";
import { RedisTransport } from "@decaf-ts/integrations/redis";
import type { GraphRunEventEnvelope } from "../../../src/shared/graph";
import { GraphExecutionEventType } from "../../../src/shared/graph";
import { GraphRunService } from "../../../src/engine/runs/GraphRunService";
import type { GraphRunBus } from "../../../src/engine/runs/bus/GraphRunBus";
import { IntegrationRedisGraphRunBus } from "../../../src/engine/runs/bus/IntegrationRedisGraphRunBus";
import { BullMqGraphRunQueue } from "../../../src/engine/runs/queue/BullMqGraphRunQueue";
import {
  distributedPair,
  greetWorkflow,
  slowWorkflow,
} from "./distributedRunHarness";

jest.setTimeout(120_000);

const DRAGONFLY = process.env["GRAPH_IT_DRAGONFLY_URL"];
const live = DRAGONFLY ? describe : describe.skip;

/** Upper bound for a shutdown/close that must not hang. */
const PROMPT_TEARDOWN_MS = 5_000;

const token = randomUUID().slice(0, 8);
const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Polls `predicate` until true or throws a labelled timeout. */
async function waitFor(
  predicate: () => boolean | Promise<boolean>,
  timeoutMs: number,
  label: string
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await delay(50);
  }
  throw new Error(`Timed out after ${timeoutMs}ms waiting for ${label}`);
}

/** A minimal emitted envelope; this suite exercises teardown, not sequencing. */
function envelope(runId: string, sequence: number): GraphRunEventEnvelope {
  return {
    runId,
    workflowId: "bus-teardown",
    sequence,
    type: GraphExecutionEventType.NODE_STARTED,
    timestamp: new Date().toISOString(),
  };
}

live("integration run bus teardown over Dragonfly", () => {
  let redis: RedisClientType | undefined;

  afterAll(async () => {
    try {
      redis ??= createClient({
        url: DRAGONFLY as string,
        RESP: 2,
      }) as unknown as RedisClientType;
      redis.on("error", () => undefined);
      if (!redis.isOpen) await redis.connect();
      for await (const keys of redis.scanIterator({
        MATCH: `*${token}*`,
        COUNT: 500,
      })) {
        const batch = ([] as string[]).concat(keys as unknown as string[]);
        if (batch.length) await redis.del(batch).catch(() => undefined);
      }
    } finally {
      if (redis?.isOpen) await redis.quit();
    }
  });

  it("GraphRunService.shutdown() resolves promptly after live pubsub traffic and a cross-process cancel", async () => {
    const prefix = `{graph-teardown-${token}}`;
    const buses: IntegrationRedisGraphRunBus[] = [];
    const { api, worker } = await distributedPair(
      DRAGONFLY as string,
      async () =>
        new BullMqGraphRunQueue({
          url: DRAGONFLY as string,
          prefix,
          name: `graph-runs-teardown-${token}`,
        }),
      {
        makeBus: (url: string): GraphRunBus => {
          const bus = new IntegrationRedisGraphRunBus({ url, transport: "pubsub" });
          buses.push(bus);
          return bus;
        },
      }
    );
    const executing = (service: GraphRunService) =>
      (service as unknown as { executing: Set<string> }).executing;

    try {
      // The fix must be exercised on the requested pubsub transport, not streams.
      expect(buses.length).toBeGreaterThanOrEqual(2);
      expect(buses.every((bus) => bus.transportKind === "pubsub")).toBe(true);

      // 1) Live pub/sub fan-out: the worker's terminal event reaches the API
      // subscriber over the bus, so both sides hold live subscriptions.
      const created = await api.createRun(
        { workflow: greetWorkflow, inputs: { name: { who: "ada" } } },
        null
      );
      const seen: string[] = [];
      const unsubscribe = await api.subscribeEvents(created.runId, null, (event) => {
        seen.push(event.type);
      });
      const finished = await api.waitForRun(created.runId, null);
      unsubscribe();
      expect(finished.status).toBe("succeeded");
      await waitFor(
        () => seen.includes(GraphExecutionEventType.WORKFLOW_COMPLETED),
        15_000,
        "live workflow.completed reaching the API subscriber over pubsub"
      );

      // 2) Cross-process cancel keeps a control subscription live at shutdown.
      const long = await api.createRun(
        { workflow: slowWorkflow, inputs: { value: 1 } },
        null
      );
      await waitFor(
        () => executing(worker).has(long.runId),
        15_000,
        "worker claiming and executing the slow run"
      );
      await api.cancelRun(long.runId, null);
      await waitFor(
        () => !executing(worker).has(long.runId),
        10_000,
        "worker aborting the run after the cross-process cancel"
      );

      // 3) The regression: shutdown fires the control unsubscribe (in flight)
      // and then closes bus -> transport. It must not hang on quit().
      const apiStarted = Date.now();
      await api.shutdown(1_000);
      const apiElapsed = Date.now() - apiStarted;

      const workerStarted = Date.now();
      await worker.shutdown(1_000);
      const workerElapsed = Date.now() - workerStarted;

      expect(apiElapsed).toBeLessThan(PROMPT_TEARDOWN_MS);
      expect(workerElapsed).toBeLessThan(PROMPT_TEARDOWN_MS);
    } finally {
      // Idempotent: shutdown returns immediately when already stopping, but
      // guarantees cleanup when an assertion above failed before teardown.
      await api.shutdown(1_000).catch(() => undefined);
      await worker.shutdown(1_000).catch(() => undefined);
    }
  });

  it("IntegrationRedisGraphRunBus.close() resolves promptly with an in-flight pubsub unsubscribe", async () => {
    const bus = new IntegrationRedisGraphRunBus({
      url: DRAGONFLY as string,
      transport: "pubsub",
    });
    const runId = `teardown-bus-${token}`;
    try {
      const seen: string[] = [];
      const off = await bus.subscribeEvents(runId, (event) => {
        seen.push(event.runId);
      });
      await bus.publishEvent(envelope(runId, 1));
      await waitFor(() => seen.length === 1, 5_000, "live pubsub event before close");

      // Fire the unsubscribe without awaiting it, exactly like
      // GraphRunService.shutdown()'s `stopControl?.()`, then close.
      off();
      const started = Date.now();
      await bus.close();
      expect(Date.now() - started).toBeLessThan(PROMPT_TEARDOWN_MS);
    } finally {
      await bus.close().catch(() => undefined);
    }
  });

  it("RedisTransport.close() resolves promptly with an in-flight unsubscribe", async () => {
    const transport = new RedisTransport({ url: DRAGONFLY as string });
    const channel = `teardown-transport-${token}`;
    try {
      let received = 0;
      const off = await transport.subscribe(channel, () => {
        received += 1;
      });
      await transport.publish(channel, "ping");
      await waitFor(() => received >= 1, 5_000, "pubsub message delivered");

      // In-flight unsubscribe on the subscriber connection, then close: the
      // original node-redis hang is `quit()` racing this unsubscribe.
      const unsubscribe = off();
      const started = Date.now();
      await transport.close();
      const elapsed = Date.now() - started;

      expect(elapsed).toBeLessThan(PROMPT_TEARDOWN_MS);
      // The bounded close must still let the unsubscribe settle (not leak it).
      await expect(unsubscribe).resolves.toBeUndefined();
    } finally {
      await transport.close().catch(() => undefined);
    }
  });
});
