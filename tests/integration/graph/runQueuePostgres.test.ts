/**
 * @module as-graph/tests/integration/graph/runQueuePostgres
 * @summary api/worker split with the core TaskEngine queue in the durable
 * Postgres lane's `tasks` table, and the Dragonfly run bus.
 * @description The durable adapter maps the core task models
 * (`includeTaskModels`); its `url`-only connection still gives the TypeORM
 * adapter an operation user (`createdBy`/`updatedBy`).
 */
import { jest, describe, it, beforeAll, afterAll } from "@jest/globals";
import { randomUUID } from "node:crypto";
import { createTypeormGraphAdapter } from "../../../src/typeorm";
import { assertDistributedRuns } from "./distributedRunHarness";

jest.setTimeout(120000);

const DRAGONFLY = process.env["GRAPH_IT_DRAGONFLY_URL"];
const POSTGRES = process.env["GRAPH_IT_POSTGRES_URL"];
const live = DRAGONFLY && POSTGRES ? describe : describe.skip;

live("distributed runs with the TaskEngine queue on Postgres", () => {
  let adapter: Awaited<ReturnType<typeof createTypeormGraphAdapter>> | undefined;
  let busAdapter: { initialize(): Promise<void>; shutdown(): Promise<void> } | undefined;

  beforeAll(async () => {
    // The Dragonfly bus imports `@decaf-ts/integrations/redis`, whose adapter
    // module makes the Redis flavour current. Register a real Redis adapter
    // first so `Adapter.get("redis")` resolves instead of throwing
    // `No Adapter registered under redis`; the TaskEngine itself still runs on
    // the Postgres adapter created (and made current) below.
    const { RedisAdapter } = await import("@decaf-ts/integrations/redis");
    busAdapter = new RedisAdapter(
      { url: DRAGONFLY as string, prefix: `graph-it-bus-${randomUUID()}` },
      `graph-it-bus-${randomUUID()}`
    ) as unknown as typeof busAdapter;
    await busAdapter.initialize();

    adapter = await createTypeormGraphAdapter({
      dataSource: {
        type: "postgres",
        url: POSTGRES,
        schema: process.env["GRAPH_IT_POSTGRES_SCHEMA"] ?? "asgraph",
        synchronize: false,
      },
      includeTaskModels: true,
    });
  });

  afterAll(async () => {
    // TaskEngineGraphRunQueue borrows this adapter, so the suite owns its pool.
    await adapter?.shutdown();
    await busAdapter?.shutdown();
  });

  it("TaskEngine on Postgres", async () => {
    const { TaskEngineGraphRunQueue } = await import(
      "../../../src/engine/runs/queue/TaskEngineGraphRunQueue"
    );
    await assertDistributedRuns(
      DRAGONFLY as string,
      async () => new TaskEngineGraphRunQueue({ adapter: adapter as never, pollMsIdle: 100 })
    );
  });
});
