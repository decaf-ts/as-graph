#!/usr/bin/env node
/* global process */
/**
 * @file live-vendor-matrix.mjs
 * @summary Credential gate and report generator for the as-graph LIVE vendor matrix.
 * @description
 * `P4-08` / `08 §8.4` / `D2` require a CI job that runs the prepared live vendor
 * suites only when the credential gate is set, labels every vendor `stub` vs
 * `live` explicitly, and produces an inspected report artifact. This script is
 * the single implementation of that logic so the workflow stays declarative and
 * the behaviour is unit-testable without a GitHub runner.
 *
 * The script never reads, prints, stores, or transmits a credential VALUE. It
 * only checks whether each required environment variable is present (non-empty)
 * and records booleans. When `--execute` runs a suite, captured output is passed
 * through `redact()` with every present credential value replaced before it is
 * written to a log or the report, so a failing vendor test cannot leak a secret
 * into a downloaded artifact.
 *
 * Commands:
 *   gate   — resolve `stub` vs `live`, enforce "live never runs with zero prepared
 *            vendors", and emit `mode`/`live`/`prepared_vendors` to GITHUB_OUTPUT.
 *   report — build the human + machine report; with `--execute` (live only) run
 *            each suite whose credentials are prepared and record the result.
 *
 * Exit codes:
 *   0  ok (stub report, or live run that executed and passed/was accounted for)
 *   1  a live suite executed and failed
 *   2  live was requested but no vendor had a complete credential set
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const REDACTED = "***REDACTED***";
const DEFAULT_META = ".github/scripts/live-vendor-matrix.meta.json";
const DEFAULT_OUTPUT = ".github/live-vendor-matrix-report";
const TRUTHY = new Set(["1", "true", "yes", "on"]);

/** Returns true when an env var is present and non-blank. */
export function isSet(env, name) {
  const value = env?.[name];
  return typeof value === "string" && value.trim().length > 0;
}

/** Parses the matrix metadata and validates its shape. */
export function loadMetadata(metaPath) {
  const raw = JSON.parse(readFileSync(metaPath, "utf8"));
  if (!raw || typeof raw !== "object") {
    throw new Error(`Invalid live vendor matrix metadata: ${metaPath}`);
  }
  if (!Array.isArray(raw.suites) || raw.suites.length === 0) {
    throw new Error("Live vendor matrix metadata has no suites");
  }
  const suiteIds = new Set();
  const vendorIds = new Set();
  for (const suite of raw.suites) {
    if (!suite.id || suiteIds.has(suite.id)) {
      throw new Error(`Suite id missing or duplicate: ${suite.id}`);
    }
    suiteIds.add(suite.id);
    if (!suite.testFile || !Array.isArray(suite.command) || suite.command.length === 0) {
      throw new Error(`Suite ${suite.id} is missing testFile/command`);
    }
    if (!Array.isArray(suite.vendors) || suite.vendors.length === 0) {
      throw new Error(`Suite ${suite.id} has no vendors`);
    }
    for (const vendor of suite.vendors) {
      if (!vendor.id || vendorIds.has(vendor.id)) {
        throw new Error(`Vendor id missing or duplicate: ${vendor.id}`);
      }
      vendorIds.add(vendor.id);
      if (!Array.isArray(vendor.env) || vendor.env.length === 0) {
        throw new Error(`Vendor ${vendor.id} has no required env list`);
      }
    }
  }
  return raw;
}

/**
 * Resolves the lane from the explicit argument and the gate switch.
 * `auto` follows the repo variable / dispatch input; `stub` and `live` force it.
 */
export function resolveMode({ metadata, modeArg = "auto", env = process.env }) {
  if (!["auto", "stub", "live"].includes(modeArg)) {
    throw new Error(`Unknown mode: ${modeArg}`);
  }
  const repoVar = metadata.gate?.repoVariable ?? "AS_GRAPH_LIVE_CREDENTIALS";
  const dispatchVar = metadata.gate?.dispatchInput ?? "AS_GRAPH_LIVE_CREDENTIALS_DISPATCH";
  const requested =
    TRUTHY.has(String(env?.[repoVar] ?? "").trim().toLowerCase()) ||
    TRUTHY.has(String(env?.[dispatchVar] ?? "").trim().toLowerCase());

  if (modeArg === "stub") return { mode: "stub", live: false, requested };
  if (modeArg === "live") return { mode: "live", live: true, requested: true };
  return requested
    ? { mode: "live", live: true, requested: true }
    : { mode: "stub", live: false, requested: false };
}

function vendorState(vendor, env, live) {
  const required = vendor.env ?? [];
  const optional = vendor.optionalEnv ?? [];
  const missing = required.filter((name) => !isSet(env, name));
  const optionalMissing = optional.filter((name) => !isSet(env, name));
  const ready = missing.length === 0;

  let mode;
  let reason;
  if (!live) {
    mode = "skipped";
    reason =
      "gate off: live credential switch is not true (stub lane). " +
      "Live vendor tests were not executed; this is NOT proof of vendor behaviour.";
  } else if (!ready) {
    mode = "skipped";
    reason = `credential not prepared: missing ${missing.join(", ")}`;
  } else {
    mode = "live";
    reason = "credentials present; live vendor test scheduled";
  }

  return {
    id: vendor.id,
    label: vendor.label ?? vendor.id,
    kind: vendor.kind ?? null,
    testName: vendor.testName ?? null,
    mode,
    reason,
    ready,
    requiredEnv: required,
    missingEnv: missing,
    optionalEnv: optional,
    optionalEnvMissing: optionalMissing,
  };
}

/** Builds the report object. Never includes credential values. */
export function buildReport({ metadata, mode, live, env = process.env, now = new Date() }) {
  const suites = metadata.suites.map((suite) => {
    const vendors = suite.vendors.map((vendor) => vendorState(vendor, env, live));
    const liveVendors = vendors.filter((vendor) => vendor.mode === "live");
    return {
      id: suite.id,
      label: suite.label ?? suite.id,
      layer: suite.layer ?? null,
      testFile: suite.testFile,
      command: suite.command,
      mode: liveVendors.length > 0 ? "live" : "skipped",
      liveVendorCount: liveVendors.length,
      executed: false,
      result: null,
      vendors,
    };
  });

  const allVendors = suites.flatMap((suite) => suite.vendors);
  const liveVendors = allVendors.filter((vendor) => vendor.mode === "live");
  const skippedVendors = allVendors.filter((vendor) => vendor.mode === "skipped");
  const switchName = metadata.gate?.repoVariable ?? "AS_GRAPH_LIVE_CREDENTIALS";

  let gateReason;
  if (!live) {
    gateReason = `${switchName} is not true; stub lane only.`;
  } else if (liveVendors.length === 0) {
    gateReason = `LIVE requested but no vendor has a complete credential set under ${switchName}.`;
  } else {
    gateReason = `LIVE requested; ${liveVendors.length} vendor(s) prepared.`;
  }

  return {
    version: metadata.version ?? 1,
    generatedAt: now.toISOString(),
    mode,
    live,
    gate: {
      switch: switchName,
      requested: live,
      reason: gateReason,
    },
    summary: {
      suiteCount: suites.length,
      vendorCount: allVendors.length,
      liveVendors: liveVendors.length,
      skippedVendors: skippedVendors.length,
    },
    suites,
  };
}

/** Renders the human-readable Markdown report. */
export function renderMarkdown(report) {
  const lines = [];
  lines.push("# as-graph live vendor matrix — report");
  lines.push("");
  lines.push(`Generated: \`${report.generatedAt}\``);
  lines.push(`Lane: **${report.mode.toUpperCase()}**`);
  lines.push("");
  lines.push(`Gate: ${report.gate.reason}`);
  lines.push("");
  lines.push(
    `Vendors: **${report.summary.liveVendors} live** / ${report.summary.vendorCount} total ` +
      `(${report.summary.skippedVendors} skipped) across ${report.summary.suiteCount} suite(s).`
  );
  lines.push("");
  if (!report.live) {
    lines.push(
      "> STUB LANE. Every vendor below is an explicit SKIP. A stub report is **not** proof of live vendor behaviour."
    );
    lines.push("");
  } else if (report.summary.liveVendors === 0) {
    lines.push(
      "> LIVE requested but zero vendors were prepared. This is an explicit skipped-with-reason record, **not** a green live run."
    );
    lines.push("");
  }

  for (const suite of report.suites) {
    const result = suite.result
      ? ` — executed: **${suite.result.status}** (exit ${suite.result.exitCode})`
      : suite.executed
        ? " — executed"
        : "";
    lines.push(`## ${suite.label} — ${suite.mode.toUpperCase()}${result}`);
    lines.push("");
    lines.push(`- test file: \`${suite.testFile}\``);
    lines.push(`- live vendors: ${suite.liveVendorCount}/${suite.vendors.length}`);
    lines.push("");
    lines.push("| Vendor | Kind | Lane | Missing credentials | Reason |");
    lines.push("|:--|:--|:--|:--|:--|");
    for (const vendor of suite.vendors) {
      const missing = vendor.missingEnv.length ? vendor.missingEnv.join(", ") : "—";
      lines.push(
        `| ${vendor.label} | \`${vendor.kind ?? "—"}\` | ${vendor.mode} | ${missing} | ${vendor.reason} |`
      );
    }
    lines.push("");
  }
  return lines.join("\n") + "\n";
}

/** Replaces every present credential value in `text` with a redaction marker. */
export function redact(text, metadata, env = process.env) {
  let output = String(text ?? "");
  for (const suite of metadata.suites) {
    for (const vendor of suite.vendors) {
      for (const name of [...(vendor.env ?? []), ...(vendor.optionalEnv ?? [])]) {
        const value = env?.[name];
        if (typeof value === "string" && value.length >= 4) {
          output = output.split(value).join(REDACTED);
        }
      }
    }
  }
  return output;
}

/** Default suite runner: spawns the suite command synchronously. */
export function defaultRunner(command, options) {
  const result = spawnSync(command[0], command.slice(1), {
    ...options,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  return {
    status: typeof result.status === "number" ? result.status : 1,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? (result.error ? String(result.error) : ""),
  };
}

/**
 * Executes every LIVE suite whose credentials are prepared, recording the result.
 * Skipped suites are not run. All captured output is redacted before it is saved.
 */
export function runSuites({ report, metadata, repoRoot, logDir, runner = defaultRunner, env = process.env }) {
  if (!report.live) {
    return { executed: 0, failures: [] };
  }
  mkdirSync(logDir, { recursive: true });
  const failures = [];
  let executed = 0;
  for (const suite of report.suites) {
    if (suite.mode !== "live") {
      suite.executed = false;
      suite.result = { status: "skipped", exitCode: null, log: null };
      continue;
    }
    executed += 1;
    const command = suite.command;
    const startedAt = Date.now();
    const outcome = runner(command, { cwd: repoRoot, env });
    const stdout = redact(outcome.stdout ?? "", metadata, env);
    const stderr = redact(outcome.stderr ?? "", metadata, env);
    const logPath = join(logDir, `${suite.id}.log`);
    writeFileSync(
      logPath,
      [
        `command: ${command.join(" ")}`,
        `exitCode: ${outcome.status}`,
        `durationMs: ${Date.now() - startedAt}`,
        "",
        "===== stdout =====",
        stdout,
        "",
        "===== stderr =====",
        stderr,
        "",
      ].join("\n"),
      "utf8"
    );
    const status = outcome.status === 0 ? "pass" : "fail";
    suite.executed = true;
    suite.result = {
      status,
      exitCode: outcome.status,
      log: logPath,
      durationMs: Date.now() - startedAt,
    };
    if (status === "fail") failures.push(suite.id);
  }
  return { executed, failures };
}

/** Writes report.json and report.md into `outputDir`; returns the paths. */
export function writeReport(outputDir, report) {
  mkdirSync(outputDir, { recursive: true });
  const jsonPath = join(outputDir, "report.json");
  const mdPath = join(outputDir, "report.md");
  writeFileSync(jsonPath, JSON.stringify(report, null, 2) + "\n", "utf8");
  writeFileSync(mdPath, renderMarkdown(report), "utf8");
  return { jsonPath, mdPath };
}

/** Emits GitHub Actions outputs and a step summary when the env is present. */
export function emitGithub(report, env = process.env, extra = {}) {
  const live = report.summary.liveVendors > 0 && report.live;
  if (env.GITHUB_OUTPUT) {
    const lines = [
      `mode=${report.mode}`,
      `live=${live}`,
      `prepared_vendors=${report.summary.liveVendors}`,
      `reason=${report.gate.reason.replace(/\n/g, " ")}`,
      ...Object.entries(extra).map(([key, value]) => `${key}=${String(value).replace(/\n/g, " ")}`),
    ];
    writeFileSync(env.GITHUB_OUTPUT, lines.join("\n") + "\n", { flag: "a", encoding: "utf8" });
  }
  if (env.GITHUB_STEP_SUMMARY) {
    writeFileSync(env.GITHUB_STEP_SUMMARY, renderMarkdown(report) + "\n", {
      flag: "a",
      encoding: "utf8",
    });
  }
}

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith("--")) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith("--")) {
        args[key] = next;
        i += 1;
      } else {
        args[key] = true;
      }
    } else {
      args._.push(arg);
    }
  }
  return args;
}

function log(message) {
  process.stdout.write(`[live-vendor-matrix] ${message}\n`);
}

/** CLI entrypoint. Returns the process exit code (does not call process.exit). */
export function main(argv = process.argv.slice(2), env = process.env) {
  const args = parseArgs(argv);
  const command = args._[0] ?? "report";
  const repoRoot = resolve(args["repo-root"] ?? process.cwd());
  const metaPath = resolve(repoRoot, args.meta ?? DEFAULT_META);
  const outputDir = resolve(repoRoot, args.output ?? DEFAULT_OUTPUT);
  const metadata = loadMetadata(metaPath);

  const { mode, live } = resolveMode({ metadata, modeArg: args.mode ?? "auto", env });
  const report = buildReport({ metadata, mode, live, env });

  if (mode === "live" && report.summary.liveVendors === 0) {
    const gateReport = writeReport(outputDir, report);
    emitGithub(report, env, { report_json: gateReport.jsonPath });
    const message =
      "LIVE lane was requested but no vendor has a complete credential set. " +
      "Set the required secrets or turn the credential gate off; refusing to report an all-skip live pass.";
    log(`ERROR: ${message}`);
    process.stderr.write(`${message}\n`);
    return 2;
  }

  let failures = [];
  if (command === "report" && args.execute && report.live) {
    const result = runSuites({
      report,
      metadata,
      repoRoot,
      logDir: join(outputDir, "logs"),
      env,
    });
    failures = result.failures;
    log(`executed ${result.executed} live suite(s); ${failures.length} failed`);
  }

  const paths = writeReport(outputDir, report);
  emitGithub(report, env, { report_json: paths.jsonPath, report_md: paths.mdPath });
  log(`${command}: ${mode} lane, ${report.summary.liveVendors}/${report.summary.vendorCount} vendors live`);
  log(`wrote ${paths.jsonPath}`);
  log(`wrote ${paths.mdPath}`);

  if (failures.length > 0) {
    process.stderr.write(`LIVE suite failure(s): ${failures.join(", ")}\n`);
    return 1;
  }
  return 0;
}

const invokedDirectly =
  process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (invokedDirectly) {
  process.exit(main());
}

export { DEFAULT_META, DEFAULT_OUTPUT, REDACTED };
