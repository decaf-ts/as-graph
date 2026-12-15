/**
 * @module as-graph/tests/performance/drivers.performance
 * @summary Performance suite for the in-process (local) execution driver: a
 * `@decaf-ts/for-testing` {@link JestPerformanceRunner} scenario that measures
 * end-to-end run throughput, per-run latency percentiles, event volume and peak
 * RSS over a fixed, hermetic workflow fixture set.
 * @description Part of the package performance suite (`npm run test:performance`).
 * The scenario boots one real {@link GraphExecutionEngine} against the built-in
 * node catalogue (no external services, no code sandbox), then runs every fixed
 * fixture through `engine.execute` with warmup and repeated measured runs. A
 * counting observer is registered on the engine so `events/sec` is measured
 * through the real observer-dispatch path (the same path an SSE observer uses).
 *
 * Configuration (environment):
 * - `GRAPH_PERF_RUNS` (120) measured runs per fixture.
 * - `GRAPH_PERF_WARMUP` (20) discarded warmup runs per fixture.
 * - `GRAPH_PERF_CONCURRENCY` (default engine concurrency) per-run concurrency.
 * - `GRAPH_PERF_LABEL` (`current`) recorded in the result and file name.
 * - `GRAPH_PERF_ENFORCE` (`1`) set to `0` to record without the throughput
 *   regression floors (used when capturing a pre-hardening baseline).
 * - `GRAPH_PERF_OUT_DIR` (`var/benchmarks`) result directory.
 */
import { jest, describe, expect } from "@jest/globals";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { JestPerformanceRunner } from "@decaf-ts/for-testing";
import type {
  PerformanceHandler,
  Phase,
  PhaseResult,
} from "@decaf-ts/utils";

import type { GraphExecutionEngine } from "../../src/engine/execution/GraphExecutionEngine";
import {
  DRIVER_FIXTURES,
  bootDriverEngine,
  machineInfo,
  pins,
  type DriverFixture,
} from "./driver-fixtures";

const env = process.env;
const RUNS = Math.max(1, Number(env["GRAPH_PERF_RUNS"] ?? 120));
const WARMUP = Math.max(0, Number(env["GRAPH_PERF_WARMUP"] ?? 20));
const CONCURRENCY = env["GRAPH_PERF_CONCURRENCY"]
  ? Number(env["GRAPH_PERF_CONCURRENCY"])
  : undefined;
const LABEL = env["GRAPH_PERF_LABEL"] ?? "current";
const ENFORCE = env["GRAPH_PERF_ENFORCE"] !== "0";
const OUT_DIR = env["GRAPH_PERF_OUT_DIR"] ?? join(process.cwd(), "var", "benchmarks");

/**
 * Regression floors (runs/sec), calibrated on the pinned benchmark machine
 * (Intel i9-14900HX, Node 24, see the recorded `machine` block). Each floor
 * sits above the pre-hardening baseline and ~10–20% below the hardened path,
 * so reverting the hardening fails the suite while ordinary run-to-run
 * variance (observed CV 1–8%) does not. Run the suite on the recorded machine
 * for an exact gate; the before/after JSON is the authoritative comparison.
 */
const THROUGHPUT_FLOORS: Record<string, number> = {
  "linear-5": 850,
  "mixed-flow-20": 230,
  "fanout-50": 115,
  "code-node": 1150,
  "fanout-fanin": 385,
  "branch-if": 1900,
  "loop-foreach": 300,
  "mixed-io-27": 130,
};

interface DriverPerfContext {
  fixture: DriverFixture;
}

/** Shared engine for the whole scenario; booted in `initialize`. */
let engine: GraphExecutionEngine | undefined;
/** Counter fed by the counting observer; the handler snapshots deltas. */
let eventCount = 0;

const handler: PerformanceHandler<DriverPerfContext> = async ({ context }) => {
  if (!engine) throw new Error("engine not booted");
  const { fixture } = context;
  const runOptions =
    CONCURRENCY !== undefined ? { concurrency: CONCURRENCY } : {};
  const eventsBefore = eventCount;
  const result = await engine.execute(
    fixture.document,
    fixture.inputs,
    runOptions
  );
  return {
    success: result.status === "succeeded",
    meta: {
      events: eventCount - eventsBefore,
      status: result.status,
      nodes: fixture.nodes,
    },
  };
};

const phases: Phase<DriverPerfContext>[] = DRIVER_FIXTURES.map((fixture) => ({
  name: fixture.id,
  config: {
    iterations: RUNS,
    mode: "sequential",
    warmup: { iterations: WARMUP },
    context: { fixture },
  },
}));

/** Nearest-rank percentile of a sorted numeric array. */
function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return Number.NaN;
  const rank = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.min(sorted.length - 1, Math.max(0, rank))];
}

/** Rounds to two decimals. */
const round = (value: number): number => Math.round(value * 100) / 100;

/** Summary of a numeric sample (milliseconds). */
function stats(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const sum = sorted.reduce((total, value) => total + value, 0);
  const mean = sum / (sorted.length || 1);
  const variance =
    sorted.reduce((total, value) => total + (value - mean) ** 2, 0) /
    (sorted.length || 1);
  return {
    mean: round(mean),
    stddev: round(Math.sqrt(variance)),
    p50: round(percentile(sorted, 50)),
    p95: round(percentile(sorted, 95)),
    p99: round(percentile(sorted, 99)),
    min: round(sorted[0] ?? Number.NaN),
    max: round(sorted[sorted.length - 1] ?? Number.NaN),
  };
}

/**
 * Extends the for-testing jest performance runner with the driver's artifact:
 * per-fixture p50/p95/runs-per-second/events-per-second plus machine and git
 * pins written to `var/benchmarks/`, and the smoke regression floors. The
 * evidence table/chart from the base runner is still emitted when the optional
 * reporter peers are installed (`json2md`, `chartjs-node-canvas`).
 */
class DriverPerformanceRunner extends JestPerformanceRunner<DriverPerfContext> {
  protected override async logSummary(
    results: PhaseResult<DriverPerfContext>[]
  ): Promise<void> {
    await super.logSummary(results);

    const fixtures: Record<string, unknown> = {};
    let totalWallMs = 0;
    for (const result of results) {
      const id = result.phase.name;
      totalWallMs += result.wallClockMs;
      const durations = result.iterationMetrics.map(
        (metric) => metric.durationMs
      );
      const events = result.iterationMetrics.reduce(
        (total, metric) => total + Number(metric.meta?.["events"] ?? 0),
        0
      );
      const durationStats = stats(durations);
      fixtures[id] = {
        nodes: result.iterationMetrics[0]?.meta?.["nodes"],
        iterations: result.config.iterations,
        warmup: result.config.warmup?.iterations ?? 0,
        concurrency: CONCURRENCY ?? "engine-default",
        durationMs: durationStats,
        totalWallMs: round(result.wallClockMs),
        runsPerSec: round(result.config.iterations / (result.wallClockMs / 1000)),
        eventsPerRun: round(events / (result.config.iterations || 1)),
        eventsPerSec: round(events / (result.wallClockMs / 1000)),
        successCount: result.aggregated.successCount,
        failureCount: result.aggregated.failureCount,
        peakRssKb: process.resourceUsage().maxRSS,
      };
      console.log(
        `  ${id.padEnd(14)} p50=${durationStats.p50}ms p95=${
          durationStats.p95
        }ms runs/s=${round(
          result.config.iterations / (result.wallClockMs / 1000)
        )} events/s=${round(events / (result.wallClockMs / 1000))}`
      );
    }

    const artifact = {
      suite: "as-graph/local-driver",
      driver: "local",
      label: LABEL,
      fixtureIds: DRIVER_FIXTURES.map((fixture) => fixture.id),
      config: {
        runs: RUNS,
        warmup: WARMUP,
        concurrency: CONCURRENCY ?? "engine-default",
      },
      machine: machineInfo(),
      pins: pins(),
      totalWallMs: round(totalWallMs),
      peakRssKb: process.resourceUsage().maxRSS,
      fixtures,
      timestamp: new Date().toISOString(),
    };

    mkdirSync(OUT_DIR, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const file = join(OUT_DIR, `drivers-performance-${LABEL}-${stamp}.json`);
    writeFileSync(file, JSON.stringify(artifact, null, 2));
    console.log(`[drivers.performance] results: ${file}`);

    const violations: string[] = [];
    if (results.length !== DRIVER_FIXTURES.length) {
      violations.push(
        `ran ${results.length}/${DRIVER_FIXTURES.length} fixtures`
      );
    }
    for (const result of results) {
      const id = result.phase.name;
      if (result.aggregated.failureCount !== 0) {
        violations.push(
          `${id}: ${result.aggregated.failureCount} failed run(s)`
        );
      }
      if (result.aggregated.successCount !== result.config.iterations) {
        violations.push(
          `${id}: ${result.aggregated.successCount}/${result.config.iterations} succeeded`
        );
      }
      if (ENFORCE) {
        const runsPerSec =
          result.config.iterations / (result.wallClockMs / 1000);
        const floor = THROUGHPUT_FLOORS[id];
        if (floor !== undefined && round(runsPerSec) < floor) {
          violations.push(
            `${id}: ${round(runsPerSec)} runs/s below floor ${floor}`
          );
        }
      }
    }
    expect(violations).toEqual([]);
  }
}

const scenario = new DriverPerformanceRunner({
  name: "as-graph local driver",
  handler,
  phases,
  initialize: async () => {
    const booted = await bootDriverEngine();
    engine = booted.engine;
    eventCount = 0;
    engine.observe({
      refresh: () => {
        eventCount += 1;
      },
    });
  },
  canvasOutputPath: join(
    process.cwd(),
    "workdocs",
    "reports",
    "local-driver-performance.png"
  ),
});

jest.setTimeout(30 * 60_000);

describe("as-graph local driver performance", () => {
  scenario.describeSuite();
});
