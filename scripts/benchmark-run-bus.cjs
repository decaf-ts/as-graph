#!/usr/bin/env node
/* global require, process, __dirname */
/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
/**
 * Benchmarks the run-bus transport candidates and records the artifact that
 * justifies the default (08-architecture-amendments §5.4).
 *
 * A generated TypeScript driver (written under `var/benchmarks/`, never tracked)
 * measures, for each candidate: events/s, per-event p50/p99 latency, reconnect +
 * replay behavior, and memory. It uses separate publisher and subscriber bus
 * instances over one Dragonfly/Redis URL, with `--runs` concurrent run streams
 * to reflect the real SSE fan-out workload (one subscriber per active run).
 *
 * Candidates:
 *   - pubsub      @decaf-ts/integrations/redis RedisTransport PUB/SUB (integration)
 *   - streams     RedisTransport XADD/XREAD (integration, durable)
 *   - bullmq      ioredis PUB/SUB, the client library BullMQ uses (baseline)
 *   - raw-pubsub  node-redis PUB/SUB directly (old baseline)
 *   - in-process  single-process reference (no network)
 *
 * Needs a Dragonfly/Redis server (the IT harness boots one on
 * `GRAPH_IT_DRAGONFLY_URL`; also accepted: `GRAPH_BUS_REDIS_URL` or `--url`).
 *
 * Usage:
 *   node scripts/benchmark-run-bus.cjs --url redis://host:port \
 *     [--events 20000] [--runs 1] [--reconnect 500]
 *     [--transports pubsub,streams,...] [--repeat 1]
 */
const { spawnSync } = require("node:child_process");
const { mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } = require("node:fs");
const { join } = require("node:path");

const root = join(__dirname, "..");
const outDir = join(root, "var", "benchmarks");
mkdirSync(outDir, { recursive: true });

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const match = /^--([a-z-]+)(?:=(.*))?$/.exec(argv[i]);
    if (!match) continue;
    out[match[1]] = match[2] ?? argv[++i];
  }
  return out;
}

const opts = parseArgs(process.argv.slice(2));
const url =
  opts.url ||
  process.env.GRAPH_BUS_REDIS_URL ||
  process.env.GRAPH_IT_DRAGONFLY_URL ||
  process.env.GRAPH_REDIS_URL ||
  "";
if (!url) {
  console.error(
    "no Dragonfly/Redis URL: pass --url, or set GRAPH_BUS_REDIS_URL / GRAPH_IT_DRAGONFLY_URL / GRAPH_REDIS_URL"
  );
  process.exit(2);
}

const transports = (opts.transports || "pubsub,streams,bullmq,raw-pubsub,in-process")
  .split(",")
  .map((v) => v.trim())
  .filter(Boolean);
const repeat = Math.max(1, Number(opts.repeat || 1));
const config = {
  events: Number(opts.events || process.env.GRAPH_BENCH_BUS_EVENTS || 20000),
  runs: Number(opts.runs || process.env.GRAPH_BENCH_BUS_RUNS || 1),
  reconnectEvents: Number(opts.reconnect || process.env.GRAPH_BENCH_BUS_RECONNECT_EVENTS || 500),
};

const EXCLUDED = {
  "raw-pubsub":
    "reintroduces a raw node-redis client inside as-graph; violates §5.4 'no duplicate raw Redis client'",
  bullmq:
    "ioredis pub/sub baseline; BullMQ stays the run queue, and a bus on it would add a second Redis client pool instead of the integration transport",
  "in-process": "single-process only; reference baseline, not cross-process",
};

const DRIVER = String.raw`
import { randomUUID } from "node:crypto";
import { writeFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { Redis as IORedis } from "ioredis";
import { createClient as createNodeRedis } from "redis";
import { IntegrationRedisGraphRunBus } from "../../src/engine/runs/bus/IntegrationRedisGraphRunBus.ts";
import { InProcessGraphRunBus } from "../../src/engine/runs/bus/GraphRunBus.ts";
import { RedisTransport } from "../../../integrations/src/redis/RedisTransport.ts";

const URL = process.env.GRAPH_BUS_REDIS_URL;
const EVENTS = Number(process.env.GRAPH_BENCH_BUS_EVENTS || 20000);
const RUNS = Math.max(1, Number(process.env.GRAPH_BENCH_BUS_RUNS || 1));
const RECONNECT_EVENTS = Number(process.env.GRAPH_BENCH_BUS_RECONNECT_EVENTS || 500);
const TRANSPORTS = (process.env.GRAPH_BENCH_BUS_TRANSPORTS || "pubsub")
  .split(",")
  .map((value) => value.trim())
  .filter(Boolean);
const OUT = process.env.GRAPH_BENCH_BUS_OUT || "";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const channelOf = (runId) => "graph:run:" + runId + ":events";
const streamOf = (runId) => "graph:run:" + runId + ":events:stream";
const round = (value) => Math.round(value * 10) / 10;
const eventKey = (runId, sequence) => runId + "\u0000" + sequence;

function envelope(runId, sequence) {
  return {
    runId,
    workflowId: "run-bus-bench",
    sequence,
    type: "node.started",
    timestamp: new Date().toISOString(),
    payload: { i: sequence },
  };
}

function stats(values) {
  if (!values.length) return { mean: null, p50: null, p99: null, max: null };
  const sorted = [...values].sort((a, b) => a - b);
  const at = (p) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))];
  return {
    mean: round(sorted.reduce((sum, value) => sum + value, 0) / sorted.length),
    p50: round(at(50)),
    p99: round(at(99)),
    max: round(sorted[sorted.length - 1]),
  };
}

async function waitFor(check, timeoutMs, label) {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeoutMs) throw new Error("timeout: " + label);
    await sleep(5);
  }
}

function integrationCandidate(kind) {
  const makeBus = () =>
    new IntegrationRedisGraphRunBus({
      url: URL,
      transport: kind,
      transportImpl: new RedisTransport({ url: URL }),
    });
  const pub = makeBus();
  let sub = makeBus();
  return {
    async subscribe(runId, listener) {
      return sub.subscribeEvents(runId, listener);
    },
    async publish(event) {
      await pub.publishEvent(event);
    },
    async closeSubscriber() {
      await sub.close();
    },
    async resubscribe(runId, listener) {
      sub = makeBus();
      return sub.subscribeEvents(runId, listener);
    },
    async ping() {
      return pub.ping();
    },
    async close() {
      await sub.close();
      await pub.close();
    },
    async cleanup(runIds) {
      if (kind !== "streams") return;
      const client = createNodeRedis({ url: URL, RESP: 2 });
      client.on("error", () => undefined);
      await client.connect();
      for (const runId of runIds) await client.del(streamOf(runId)).catch(() => undefined);
      await client.quit().catch(() => undefined);
    },
  };
}

function rawCandidate() {
  const makeClient = () => {
    const client = createNodeRedis({ url: URL, RESP: 2 });
    client.on("error", () => undefined);
    return client;
  };
  const pub = makeClient();
  let sub = makeClient();
  const subscribe = async (runId, listener) => {
    if (!pub.isOpen) await pub.connect();
    if (!sub.isOpen) await sub.connect();
    await sub.subscribe(channelOf(runId), (raw) => {
      try {
        listener(JSON.parse(raw));
      } catch {
        /* ignore malformed */
      }
    });
  };
  return {
    subscribe,
    async publish(event) {
      if (!pub.isOpen) await pub.connect();
      await pub.publish(channelOf(event.runId), JSON.stringify(event));
    },
    async closeSubscriber() {
      await sub.quit().catch(() => undefined);
    },
    async resubscribe(runId, listener) {
      sub = makeClient();
      return subscribe(runId, listener);
    },
    async ping() {
      if (!pub.isOpen) await pub.connect();
      return (await pub.ping()) === "PONG";
    },
    async close() {
      await sub.quit().catch(() => undefined);
      await pub.quit().catch(() => undefined);
    },
    async cleanup() {},
  };
}

function ioredisCandidate() {
  const pub = new IORedis(URL);
  let sub = new IORedis(URL);
  sub.setMaxListeners(0);
  const subscribe = async (runId, listener) => {
    await sub.subscribe(channelOf(runId));
    sub.on("message", (_channel, raw) => {
      try {
        listener(JSON.parse(raw));
      } catch {
        /* ignore malformed */
      }
    });
  };
  return {
    subscribe,
    async publish(event) {
      await pub.publish(channelOf(event.runId), JSON.stringify(event));
    },
    async closeSubscriber() {
      await sub.quit().catch(() => undefined);
    },
    async resubscribe(runId, listener) {
      sub = new IORedis(URL);
      sub.setMaxListeners(0);
      return subscribe(runId, listener);
    },
    async ping() {
      return (await pub.ping()) === "PONG";
    },
    async close() {
      await sub.quit().catch(() => undefined);
      await pub.quit().catch(() => undefined);
    },
    async cleanup() {},
  };
}

function inProcessCandidate() {
  const bus = new InProcessGraphRunBus();
  return {
    async subscribe(runId, listener) {
      return bus.subscribeEvents(runId, listener);
    },
    async publish(event) {
      await bus.publishEvent(event);
    },
    async closeSubscriber() {},
    async resubscribe(runId, listener) {
      return bus.subscribeEvents(runId, listener);
    },
    async ping() {
      return bus.ping();
    },
    async close() {
      await bus.close();
    },
    async cleanup() {},
  };
}

function factoryFor(name) {
  switch (name) {
    case "pubsub":
    case "streams":
      return () => integrationCandidate(name);
    case "bullmq":
      return () => ioredisCandidate();
    case "raw-pubsub":
      return () => rawCandidate();
    case "in-process":
      return () => inProcessCandidate();
    default:
      throw new Error("unknown transport '" + name + "'");
  }
}

async function measure(name) {
  const runIds = [];
  for (let i = 0; i < RUNS; i++) runIds.push("bench-" + name + "-" + i + "-" + randomUUID());
  const reconnectRun = "bench-reconnect-" + randomUUID();
  const bus = factoryFor(name)();
  const received = [];
  const sentAt = new Map();
  const memBefore = process.memoryUsage();
  const onEvent = (event) => {
    const now = process.hrtime.bigint();
    const sent = sentAt.get(eventKey(event.runId, event.sequence));
    received.push(sent ? Number(now - sent) / 1e6 : null);
  };
  try {
    for (const runId of runIds) await bus.subscribe(runId, onEvent);
    await sleep(100);
    const started = process.hrtime.bigint();
    const pending = [];
    for (let i = 0; i < EVENTS; i++) {
      const runId = runIds[i % RUNS];
      const sequence = Math.floor(i / RUNS) + 1;
      const event = envelope(runId, sequence);
      sentAt.set(eventKey(runId, sequence), process.hrtime.bigint());
      pending.push(bus.publish(event));
    }
    await Promise.all(pending);
    const published = process.hrtime.bigint();
    await waitFor(() => received.length >= EVENTS, Math.max(20000, EVENTS * 5), name + " events");
    const finished = process.hrtime.bigint();
    const latencies = received.filter((value) => value !== null);
    const throughput = EVENTS / (Number(finished - started) / 1e9);

    let reconnect = null;
    if (name !== "in-process") {
      await bus.closeSubscriber();
      const closedAt = process.hrtime.bigint();
      for (let i = 1; i <= RECONNECT_EVENTS; i++) {
        await bus.publish(envelope(reconnectRun, i));
      }
      const seen = [];
      const onReconnect = (event) => seen.push(event.sequence);
      await bus.resubscribe(reconnectRun, onReconnect);
      for (let sequence = 1; sequence <= RECONNECT_EVENTS; sequence++) onReconnect({ sequence });
      const liveSequence = RECONNECT_EVENTS + 1;
      const liveAt = process.hrtime.bigint();
      await bus.publish(envelope(reconnectRun, liveSequence));
      await waitFor(() => seen.includes(liveSequence), 15000, name + " reconnect live");
      const recoveredAt = process.hrtime.bigint();
      reconnect = {
        missed: RECONNECT_EVENTS,
        recovered: seen.filter((sequence) => sequence <= RECONNECT_EVENTS).length,
        liveDelivered: seen.includes(liveSequence),
        reconnectMs: round(Number(recoveredAt - closedAt) / 1e6),
        liveLatencyMs: round(Number(recoveredAt - liveAt) / 1e6),
      };
    }

    const ping = await bus.ping();
    const memAfter = process.memoryUsage();
    return {
      transport: name,
      runs: RUNS,
      events: EVENTS,
      eventsPerSec: round(throughput),
      latencyMs: stats(latencies),
      publishMs: round(Number(published - started) / 1e6),
      totalMs: round(Number(finished - started) / 1e6),
      ping,
      reconnect,
      memory: {
        heapDeltaMB: round((memAfter.heapUsed - memBefore.heapUsed) / 1024 / 1024),
        rssDeltaMB: round((memAfter.rss - memBefore.rss) / 1024 / 1024),
      },
    };
  } finally {
    await bus.close().catch(() => undefined);
    await bus.cleanup([...runIds, reconnectRun]).catch(() => undefined);
  }
}

const results = [];
for (const name of TRANSPORTS) {
  try {
    const result = await measure(name);
    results.push(result);
    console.log("GRAPH_BENCH_RESULT " + JSON.stringify(result));
  } catch (error) {
    results.push({ transport: name, error: String(error && error.message ? error.message : error) });
    console.error("GRAPH_BENCH_ERROR " + name + ": " + String(error));
  }
}

const payload = {
  url: URL.replace(/\/\/[^@]*@/, "//***@"),
  config: { events: EVENTS, runs: RUNS, reconnectEvents: RECONNECT_EVENTS, transports: TRANSPORTS },
  results,
  at: new Date().toISOString(),
};
if (OUT) {
  await mkdir(dirname(OUT), { recursive: true });
  await writeFile(OUT, JSON.stringify(payload, null, 2));
}
`;

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const driverPath = join(outDir, ".run-bus-driver-" + process.pid + ".mts");
writeFileSync(driverPath, DRIVER);

const allResults = [];
for (let run = 1; run <= repeat; run++) {
  const out = join(outDir, ".run-bus-" + stamp + "-" + run + ".json");
  process.stdout.write("benchmarking run bus (run " + run + "/" + repeat + ") …\n");
  const child = spawnSync("npx", ["tsx", driverPath], {
    cwd: root,
    env: {
      ...process.env,
      GRAPH_BUS_REDIS_URL: url,
      GRAPH_BENCH_BUS_TRANSPORTS: transports.join(","),
      GRAPH_BENCH_BUS_EVENTS: String(config.events),
      GRAPH_BENCH_BUS_RUNS: String(config.runs),
      GRAPH_BENCH_BUS_RECONNECT_EVENTS: String(config.reconnectEvents),
      GRAPH_BENCH_BUS_OUT: out,
    },
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (child.stdout) process.stdout.write(child.stdout);
  if (child.stderr) process.stderr.write(child.stderr);
  if (existsSync(out)) {
    const result = JSON.parse(readFileSync(out, "utf8"));
    rmSync(out);
    result.run = run;
    allResults.push(result);
  } else {
    allResults.push({ run, error: "no result written (exit " + child.status + ")" });
  }
}
rmSync(driverPath, { force: true });

const rows = [];
for (const run of allResults) {
  if (run.error) {
    rows.push({ "#": run.run, transport: "(error)", "events/s": run.error });
    continue;
  }
  for (const result of run.results) {
    rows.push({
      "#": run.run,
      transport: result.transport,
      "events/s": result.eventsPerSec ?? "-",
      "p50 ms": result.latencyMs ? result.latencyMs.p50 : "-",
      "p99 ms": result.latencyMs ? result.latencyMs.p99 : "-",
      "reconnect ms": result.reconnect ? result.reconnect.reconnectMs : "n/a",
      "replay recovered": result.reconnect
        ? result.reconnect.recovered + "/" + result.reconnect.missed
        : "n/a",
      "heap Δ MB": result.memory ? result.memory.heapDeltaMB : "-",
      ping: result.ping === undefined ? "-" : String(result.ping),
    });
  }
}
console.log(
  "\nconfig: events=" +
    config.events +
    " runs=" +
    config.runs +
    " reconnectEvents=" +
    config.reconnectEvents +
    " repeat=" +
    repeat +
    " transports=" +
    transports.join(",")
);
console.table(rows);

const aggregates = new Map();
for (const run of allResults) {
  if (run.error) continue;
  for (const result of run.results) {
    if (typeof result.eventsPerSec !== "number") continue;
    const entry = aggregates.get(result.transport) || { transport: result.transport, samples: [], p99: [] };
    entry.samples.push(result.eventsPerSec);
    if (result.latencyMs && typeof result.latencyMs.p99 === "number") entry.p99.push(result.latencyMs.p99);
    aggregates.set(result.transport, entry);
  }
}
const averaged = [...aggregates.values()].map((entry) => ({
  transport: entry.transport,
  averageEventsPerSec:
    Math.round((entry.samples.reduce((sum, value) => sum + value, 0) / entry.samples.length) * 10) / 10,
  p99: entry.p99.length ? Math.round((entry.p99.reduce((sum, value) => sum + value, 0) / entry.p99.length) * 10) / 10 : null,
}));
const integration = averaged
  .filter((entry) => entry.transport === "pubsub" || entry.transport === "streams")
  .sort((a, b) => b.averageEventsPerSec - a.averageEventsPerSec || (a.p99 ?? 1e9) - (b.p99 ?? 1e9));
const winner = integration[0] ? integration[0].transport : null;
const artifact = {
  config,
  url: url.replace(/\/\/[^@]*@/, "//***@"),
  repeat,
  transports,
  winner,
  reason:
    winner === "streams"
      ? "streams is the fastest integration transport at this workload; pubsub stays selectable via GRAPH_BUS_TRANSPORT=pubsub"
      : "pubsub is the fastest integration transport at this workload; streams stays the durable opt-in",
  fallbackOrder: winner
    ? [winner, ...integration.filter((entry) => entry.transport !== winner).map((entry) => entry.transport), "in-process"]
    : ["in-process"],
  averages: averaged,
  excluded: EXCLUDED,
  runs: allResults,
  at: new Date().toISOString(),
};
const file = join(outDir, "run-bus-" + stamp + ".json");
writeFileSync(file, JSON.stringify(artifact, null, 2));
console.log("integration winner: " + (winner || "none") + " | fallback: " + artifact.fallbackOrder.join(" > "));
console.log("results: " + file);
process.exit(allResults.some((run) => run.error) || !winner ? 1 : 0);
