/**
 * @module as-graph/tests/integration/graph/runBusIntegration
 * @summary 08 §5.4 cross-process verification of the integration-owned run bus:
 * live fan-out and cancel between an `api` and a `worker` over Dragonfly, the
 * replay-after-disconnect path, reconnect/readiness (`ping`), and per-run
 * streams release. Runs on both `streams` (the benchmarked default) and
 * `pubsub`.
 * @description Each service has its own engine, queue client and bus
 * connection; stored events are shared while each process notifies only its
 * own listeners, so a live `workflow.completed` reaching the API subscriber can
 * only have crossed the bus. Streams keys are unique per run and deleted on
 * release; the suite tears down anything it created.
 */
import { jest, describe, it, expect, beforeAll, afterAll } from "@jest/globals";
import { randomUUID } from "node:crypto";
import { createClient, type RedisClientType } from "redis";
import type { GraphRunEventEnvelope } from "../../../src/shared/graph";
import { GraphExecutionEventType } from "../../../src/shared/graph";
import { GraphRunService } from "../../../src/engine/runs/GraphRunService";
import {
  BusGraphRunEventStore,
  type GraphRunBus,
} from "../../../src/engine/runs/bus/GraphRunBus";
import { IntegrationRedisGraphRunBus } from "../../../src/engine/runs/bus/IntegrationRedisGraphRunBus";
import { InMemoryGraphRunEventStore } from "../../../src/engine/runs/InMemoryGraphRunEventStore";
import { InMemoryGraphRunStore } from "../../../src/engine/runs/InMemoryGraphRunStore";
import { InlineGraphRunQueue } from "../../../src/engine/runs/queue/GraphRunQueue";
import { BullMqGraphRunQueue } from "../../../src/engine/runs/queue/BullMqGraphRunQueue";
import type { GraphExecutionEngine } from "../../../src/engine/execution/GraphExecutionEngine";
import { document, edge, node, port } from "../../../src/workflows/builders";
import { bootFixtureEngine } from "../../fixtures/workflow-engine";
import {
  distributedPair,
  greetWorkflow,
  slowWorkflow,
} from "./distributedRunHarness";

jest.setTimeout(120000);

const DRAGONFLY = process.env["GRAPH_IT_DRAGONFLY_URL"];
const live = DRAGONFLY ? describe : describe.skip;

/**
 * A workflow whose single delay node keeps the worker busy long enough for the
 * API subscriber to attach before the terminal event (2 s), so live fan-out is
 * deterministic rather than racing a fast `core.data.set` run.
 */
const fanoutWorkflow = document({
  id: "bus-it-fanout",
  name: "bus-it-fanout",
  inputs: [port("value")],
  outputs: [port("out")],
  nodes: [node("wait", "core.flow.delay", { timeoutMs: 2_000 })],
  edges: [
    edge("e1", ["workflow", "value"], ["node", "wait", "value"]),
    edge("e2", ["node", "wait", "value"], ["workflow", "out"]),
  ],
});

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

/** A minimal emitted envelope (this suite exercises transport, not sequencing). */
function envelope(
  runId: string,
  sequence: number,
  type: GraphExecutionEventType = GraphExecutionEventType.NODE_STARTED
): GraphRunEventEnvelope {
  return {
    runId,
    workflowId: "bus-it-replay",
    sequence,
    type,
    timestamp: new Date().toISOString(),
  };
}

live("integration run bus over Dragonfly", () => {
  const token = randomUUID().slice(0, 8);
  const createdRunIds: string[] = [];
  let redis: RedisClientType;
  let engine: GraphExecutionEngine;

  const streamKey = (runId: string) => `graph:run:${runId}:events:stream`;

  beforeAll(async () => {
    redis = createClient({ url: DRAGONFLY as string, RESP: 2 }) as unknown as RedisClientType;
    redis.on("error", () => undefined);
    await redis.connect();
    ({ engine } = await bootFixtureEngine());
  });

  afterAll(async () => {
    try {
      for (const runId of createdRunIds) {
        await redis.del(streamKey(runId)).catch(() => undefined);
      }
      for await (const keys of redis.scanIterator({
        MATCH: `*${token}*`,
        COUNT: 500,
      })) {
        const batch = ([] as string[]).concat(keys as unknown as string[]);
        if (batch.length) await redis.del(batch).catch(() => undefined);
      }
    } finally {
      if (redis.isOpen) await redis.quit();
    }
  });

  /** Builds a distributed api/worker pair over BullMQ with the given bus. */
  async function pair(
    transport: "streams" | "pubsub",
    label: string
  ): Promise<Awaited<ReturnType<typeof distributedPair>>> {
    const prefix = `{graph-bus-it-${label}-${token}}`;
    return distributedPair(
      DRAGONFLY as string,
      async () =>
        new BullMqGraphRunQueue({
          url: DRAGONFLY as string,
          prefix,
          name: `graph-runs-bus-it-${label}`,
        }),
      {
        makeBus: (url: string): GraphRunBus =>
          new IntegrationRedisGraphRunBus({ url, transport }),
      }
    );
  }

  async function assertFanout(transport: "streams" | "pubsub"): Promise<void> {
    const { api, worker, runStore } = await pair(transport, `fanout-${transport}`);
    try {
      // The bus must actually be the requested transport, not silently streams.
      expect((api.runBus as IntegrationRedisGraphRunBus).transportKind).toBe(transport);
      const created = await api.createRun(
        { workflow: fanoutWorkflow, inputs: { value: { n: 1 } } },
        null
      );
      createdRunIds.push(created.runId);
      const seen: string[] = [];
      const unsubscribe = await api.subscribeEvents(created.runId, null, (event) => {
        seen.push(event.type);
      });
      const finished = await api.waitForRun(created.runId, null);
      await waitFor(
        () => seen.includes(GraphExecutionEventType.WORKFLOW_COMPLETED),
        15_000,
        `${transport}: live workflow.completed reaching the API subscriber over the bus`
      );
      unsubscribe();
      expect(finished.status).toBe("succeeded");
      // The worker — not the API — executed it, so the event crossed processes.
      expect((await runStore.readRun(created.runId))?.workerId).toBe(worker.workerId);
      // Streams retain a per-run key; pub/sub must not create one.
      expect((await redis.xLen(streamKey(created.runId))) > 0).toBe(
        transport === "streams"
      );
    } finally {
      await api.shutdown(1_000);
      await worker.shutdown(1_000);
    }
  }

  it("streams (default): worker's workflow.completed reaches the API subscriber", async () => {
    await assertFanout("streams");
  });

  it("pubsub: worker's workflow.completed reaches the API subscriber", async () => {
    await assertFanout("pubsub");
  });

  it("streams: a cancel issued on the API stops the worker's in-flight run", async () => {
    const { api, worker, runStore } = await pair("streams", "cancel");
    const executing = (service: GraphRunService) =>
      (service as unknown as { executing: Set<string> }).executing;
    try {
      const long = await api.createRun(
        { workflow: slowWorkflow, inputs: { value: 1 } },
        null
      );
      createdRunIds.push(long.runId);
      await waitFor(
        () => executing(worker).has(long.runId),
        15_000,
        "worker claiming and executing the slow run"
      );
      const started = Date.now();
      await api.cancelRun(long.runId, null);
      await waitFor(
        () => !executing(worker).has(long.runId),
        10_000,
        "worker aborting the run after the cross-process cancel"
      );
      expect(Date.now() - started).toBeLessThan(10_000);
      await waitFor(
        async () => (await runStore.readRun(long.runId))?.status === "cancelled",
        5_000,
        "run reaching cancelled status"
      );
    } finally {
      await api.shutdown(1_000);
      await worker.shutdown(1_000);
    }
  });

  it("streams: replays missed sequences after a disconnect without duplicating live+replay", async () => {
    const runId = `bus-it-replay-${token}`;
    const runStore = new InMemoryGraphRunStore();
    await runStore.saveRun({
      runId,
      workflowId: "bus-it-replay",
      ownerUser: null,
      status: "running",
      createdAt: new Date().toISOString(),
    });
    // The event store is the shared durable source of replay in production.
    const sharedEvents = new InMemoryGraphRunEventStore();

    const busA = new IntegrationRedisGraphRunBus({
      url: DRAGONFLY as string,
      transport: "streams",
    });
    const storeA = new BusGraphRunEventStore(sharedEvents, busA);
    const serviceA = new GraphRunService(engine, runStore, storeA, {
      role: "api",
      queue: new InlineGraphRunQueue(),
      bus: busA,
      recoveryIntervalMs: 0,
    });
    await serviceA.start();
    try {
      const seenA: number[] = [];
      const unsubscribeA = await serviceA.subscribeEvents(runId, null, (event) => {
        seenA.push(event.sequence);
      });
      await storeA.append(envelope(runId, 1));
      await storeA.append(envelope(runId, 2));
      await waitFor(() => seenA.length === 2, 5_000, "first two live events");
      // Local append + stream echo must arrive once each (store de-dups by sequence).
      expect(seenA).toEqual([1, 2]);
      unsubscribeA();
    } finally {
      await serviceA.shutdown(500);
      await busA.close();
    }

    // Appended while no subscriber is connected: only the shared store sees them.
    await sharedEvents.append(envelope(runId, 3));
    await sharedEvents.append(envelope(runId, 4));
    await sharedEvents.append(envelope(runId, 5));

    const busB = new IntegrationRedisGraphRunBus({
      url: DRAGONFLY as string,
      transport: "streams",
    });
    const storeB = new BusGraphRunEventStore(sharedEvents, busB);
    const serviceB = new GraphRunService(engine, runStore, storeB, {
      role: "api",
      queue: new InlineGraphRunQueue(),
      bus: busB,
      recoveryIntervalMs: 0,
    });
    await serviceB.start();
    try {
      // Controller ordering: attach (buffering live) first, replay second, so an
      // event arriving during replay is seen both live and in the replay window.
      const delivered = new Map<number, number>();
      const buffered: GraphRunEventEnvelope[] = [];
      let streaming = false;
      const deliver = (event: GraphRunEventEnvelope) =>
        delivered.set(event.sequence, (delivered.get(event.sequence) ?? 0) + 1);
      const unsubscribeB = await serviceB.subscribeEvents(runId, null, (event) => {
        if (streaming) deliver(event);
        else buffered.push(event);
      });
      await storeB.append(envelope(runId, 6));
      await delay(300);

      const replay = await serviceB.listEvents(runId, 2, null);
      expect(replay.every((event) => event.sequence > 2)).toBe(true);
      expect(replay.map((event) => event.sequence)).toEqual(
        expect.arrayContaining([3, 4, 5])
      );

      let last = 2;
      for (const event of replay) {
        deliver(event);
        last = Math.max(last, event.sequence);
      }
      while (buffered.length > 0 && buffered[0].sequence <= last) buffered.shift();
      streaming = true;
      while (buffered.length > 0) deliver(buffered.shift() as GraphRunEventEnvelope);

      await waitFor(
        () => [3, 4, 5, 6].every((sequence) => delivered.has(sequence)),
        5_000,
        "replay + live delivery of sequences 3..6"
      );
      expect([...delivered.keys()].sort((a, b) => a - b)).toEqual([3, 4, 5, 6]);
      expect([...delivered.values()].every((count) => count === 1)).toBe(true);
      unsubscribeB();
    } finally {
      await serviceB.shutdown(500);
      await busB.close();
    }
  });

  it("reconnect: a fresh bus pings true and delivers a new live event; unreachable pings false", async () => {
    const runId = `bus-it-reconnect-${token}`;
    const sharedEvents = new InMemoryGraphRunEventStore();

    const bus1 = new IntegrationRedisGraphRunBus({
      url: DRAGONFLY as string,
      transport: "streams",
    });
    try {
      expect(await bus1.ping()).toBe(true);
      const seen1: number[] = [];
      const unsubscribe1 = await bus1.subscribeEvents(runId, (event) => {
        seen1.push(event.sequence);
      });
      await new BusGraphRunEventStore(sharedEvents, bus1).append(envelope(runId, 1));
      await waitFor(() => seen1.includes(1), 5_000, "first live event before reconnect");
      unsubscribe1();
    } finally {
      await bus1.close();
    }

    const bus2 = new IntegrationRedisGraphRunBus({
      url: DRAGONFLY as string,
      transport: "streams",
    });
    try {
      expect(await bus2.ping()).toBe(true);
      const seen2: number[] = [];
      const unsubscribe2 = await bus2.subscribeEvents(runId, (event) => {
        seen2.push(event.sequence);
      });
      await new BusGraphRunEventStore(sharedEvents, bus2).append(envelope(runId, 2));
      await waitFor(
        () => seen2.includes(2),
        5_000,
        "new live event delivered after reconnect"
      );
      // Streams subscribe is tail-only; history is replayed from the store, not live.
      expect(seen2).not.toContain(1);
      unsubscribe2();
    } finally {
      await bus2.close();
    }

    // Syntactically valid but unroutable endpoint: the bus reports not-ready.
    const unreachable = new IntegrationRedisGraphRunBus({
      url: "redis://127.0.0.1:99999",
      transport: "streams",
    });
    try {
      expect(await unreachable.ping()).toBe(false);
    } finally {
      await unreachable.close();
    }
  });

  it("streams: release deletes the per-run streams key (event store and service)", async () => {
    const runId = `bus-it-release-${token}`;
    const sharedEvents = new InMemoryGraphRunEventStore();
    const bus = new IntegrationRedisGraphRunBus({
      url: DRAGONFLY as string,
      transport: "streams",
    });
    try {
      await new BusGraphRunEventStore(sharedEvents, bus).append(envelope(runId, 1));
      await waitFor(
        async () => (await redis.xLen(streamKey(runId))) > 0,
        5_000,
        "stream key created by an event append"
      );
      await new BusGraphRunEventStore(sharedEvents, bus).release(runId);
      await waitFor(
        async () => (await redis.xLen(streamKey(runId))) === 0,
        5_000,
        "stream key deleted by BusGraphRunEventStore.release"
      );
    } finally {
      await bus.close();
    }

    const runStore = new InMemoryGraphRunStore();
    const serviceEvents = new InMemoryGraphRunEventStore();
    const serviceBus = new IntegrationRedisGraphRunBus({
      url: DRAGONFLY as string,
      transport: "streams",
    });
    const service = new GraphRunService(
      engine,
      runStore,
      new BusGraphRunEventStore(serviceEvents, serviceBus),
      {
        role: "all",
        queue: new InlineGraphRunQueue(),
        bus: serviceBus,
        recoveryIntervalMs: 0,
      }
    );
    await service.start();
    try {
      const run = await service.createRun(
        { workflow: greetWorkflow, inputs: { name: { who: "ada" } } },
        null
      );
      createdRunIds.push(run.runId);
      const finished = await service.waitForRun(run.runId, null);
      expect(finished.status).toBe("succeeded");
      await waitFor(
        async () => (await redis.xLen(streamKey(run.runId))) > 0,
        10_000,
        "run stream key created by execution"
      );
      service.release(run.runId);
      await waitFor(
        async () => (await redis.xLen(streamKey(run.runId))) === 0,
        10_000,
        "stream key deleted by GraphRunService.release"
      );
    } finally {
      await service.shutdown(1_000);
      await serviceBus.close();
    }
  });
});
