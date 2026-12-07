/**
 * @file live-vendor-matrix.test.mjs
 * @summary Unit tests for the credential gate and report generator.
 * @description Runs with Node's built-in test runner (`node --test`) so it needs
 * no Jest config, no network, and no credentials. Credential VALUES used here are
 * obvious fakes; the assertions verify they are never written to the report.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  buildReport,
  emitGithub,
  loadMetadata,
  main,
  redact,
  renderMarkdown,
  resolveMode,
  runSuites,
  writeReport,
} from "./live-vendor-matrix.mjs";

const SCRIPTS_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(SCRIPTS_DIR, "../..");
const META_PATH = join(SCRIPTS_DIR, "live-vendor-matrix.meta.json");
const metadata = loadMetadata(META_PATH);

function tmp() {
  return mkdtempSync(join(tmpdir(), "live-vendor-matrix-"));
}

test("metadata is well formed and every suite test file exists", () => {
  assert.equal(metadata.version, 1);
  assert.equal(metadata.suites.length, 4);
  const vendors = metadata.suites.flatMap((suite) => suite.vendors);
  assert.equal(vendors.length, 17);
  for (const suite of metadata.suites) {
    assert.ok(existsSync(join(REPO_ROOT, suite.testFile)), `missing ${suite.testFile}`);
    assert.ok(suite.command.includes("--runTestsByPath"));
    for (const vendor of suite.vendors) {
      assert.ok(vendor.env.length > 0);
      assert.ok(vendor.testName.length > 0);
    }
  }
});

test("auto mode follows the explicit gate switch", () => {
  assert.deepEqual(resolveMode({ metadata, modeArg: "auto", env: {} }), {
    mode: "stub",
    live: false,
    requested: false,
  });
  assert.deepEqual(
    resolveMode({ metadata, modeArg: "auto", env: { AS_GRAPH_LIVE_CREDENTIALS: "true" } }),
    { mode: "live", live: true, requested: true }
  );
  assert.deepEqual(
    resolveMode({ metadata, modeArg: "auto", env: { AS_GRAPH_LIVE_CREDENTIALS_DISPATCH: "true" } }),
    { mode: "live", live: true, requested: true }
  );
  assert.equal(resolveMode({ metadata, modeArg: "stub", env: { AS_GRAPH_LIVE_CREDENTIALS: "true" } }).mode, "stub");
  assert.equal(resolveMode({ metadata, modeArg: "live", env: {} }).mode, "live");
});

test("stub lane marks every vendor as an explicit skip, not proof", () => {
  const report = buildReport({ metadata, mode: "stub", live: false, env: {} });
  assert.equal(report.mode, "stub");
  assert.equal(report.summary.liveVendors, 0);
  assert.equal(report.summary.skippedVendors, 17);
  for (const suite of report.suites) {
    assert.equal(suite.mode, "skipped");
    for (const vendor of suite.vendors) {
      assert.equal(vendor.mode, "skipped");
      assert.match(vendor.reason, /stub lane|NOT proof/);
    }
  }
  const md = renderMarkdown(report);
  assert.match(md, /STUB LANE/);
  assert.match(md, /not\*\* proof of live vendor behaviour/);
});

test("live lane with no prepared vendor is an explicit skip record", () => {
  const report = buildReport({ metadata, mode: "live", live: true, env: {} });
  assert.equal(report.live, true);
  assert.equal(report.summary.liveVendors, 0);
  const md = renderMarkdown(report);
  assert.match(md, /zero vendors were prepared/);
  assert.match(md, /not\*\* a green live run/);
});

test("live lane labels only fully-credentialed vendors as live", () => {
  const env = { AS_GRAPH_IT_SLACK_BOT_TOKEN: "fake-slack-token-value" };
  const report = buildReport({ metadata, mode: "live", live: true, env });
  assert.equal(report.summary.liveVendors, 1);
  const comms = report.suites.find((suite) => suite.id === "comms");
  assert.equal(comms.mode, "live");
  const slack = comms.vendors.find((vendor) => vendor.id === "slack");
  assert.equal(slack.mode, "live");
  assert.deepEqual(slack.missingEnv, []);
  const telegram = comms.vendors.find((vendor) => vendor.id === "telegram");
  assert.equal(telegram.mode, "skipped");
  assert.deepEqual(telegram.missingEnv, ["AS_GRAPH_IT_TELEGRAM_BOT_TOKEN"]);
  assert.match(telegram.reason, /credential not prepared/);
  const io = report.suites.find((suite) => suite.id === "io");
  assert.equal(io.mode, "skipped");
  const md = renderMarkdown(report);
  assert.match(md, /Lane: \*\*LIVE\*\*/);
  assert.match(md, /Slack/);
});

test("redact removes every present credential value", () => {
  const secret = "super-secret-token-xyz";
  const env = { AS_GRAPH_IT_SLACK_BOT_TOKEN: secret };
  const text = `token=${secret}&again=${secret}`;
  const cleaned = redact(text, metadata, env);
  assert.ok(!cleaned.includes(secret));
  assert.match(cleaned, /\*\*\*REDACTED\*\*\*/);
});

test("report files never contain a credential value", () => {
  const secret = "airtable-token-do-not-leak";
  const env = {
    AS_GRAPH_IT_AIRTABLE_TOKEN: secret,
    AS_GRAPH_IT_AIRTABLE_BASE_ID: "base-id-value",
    AS_GRAPH_IT_AIRTABLE_TABLE: "tbl-value",
  };
  const report = buildReport({ metadata, mode: "live", live: true, env });
  const dir = tmp();
  const { jsonPath, mdPath } = writeReport(dir, report);
  const json = readFileSync(jsonPath, "utf8");
  const md = readFileSync(mdPath, "utf8");
  assert.ok(!json.includes(secret));
  assert.ok(!md.includes(secret));
  assert.ok(!json.includes("base-id-value"));
});

test("runSuites only executes live suites and records pass/fail", () => {
  const secret = "slack-live-token-value";
  const env = { AS_GRAPH_IT_SLACK_BOT_TOKEN: secret };
  const report = buildReport({ metadata, mode: "live", live: true, env });
  const dir = tmp();

  const calls = [];
  const passRunner = (command) => {
    calls.push(command);
    return { status: 0, stdout: `ok token=${secret}`, stderr: "" };
  };
  const ok = runSuites({ report, metadata, repoRoot: REPO_ROOT, logDir: join(dir, "logs"), runner: passRunner, env });
  assert.equal(ok.executed, 1);
  assert.deepEqual(ok.failures, []);
  assert.equal(calls.length, 1);
  const comms = report.suites.find((suite) => suite.id === "comms");
  assert.equal(comms.executed, true);
  assert.equal(comms.result.status, "pass");
  const skipped = report.suites.find((suite) => suite.id === "io");
  assert.equal(skipped.executed, false);
  assert.equal(skipped.result.status, "skipped");
  const log = readFileSync(comms.result.log, "utf8");
  assert.ok(!log.includes(secret));
  assert.match(log, /\*\*\*REDACTED\*\*\*/);

  const failReport = buildReport({ metadata, mode: "live", live: true, env });
  const failRun = runSuites({
    report: failReport,
    metadata,
    repoRoot: REPO_ROOT,
    logDir: join(dir, "logs-fail"),
    runner: () => ({ status: 1, stdout: "", stderr: "boom" }),
    env,
  });
  assert.deepEqual(failRun.failures, ["comms"]);
});

test("main writes a stub report and exits 0", () => {
  const dir = tmp();
  const out = join(dir, "report");
  const code = main(
    [
      "report",
      "--repo-root",
      REPO_ROOT,
      "--meta",
      META_PATH,
      "--mode",
      "stub",
      "--output",
      out,
    ],
    {}
  );
  assert.equal(code, 0);
  assert.ok(existsSync(join(out, "report.json")));
  assert.ok(existsSync(join(out, "report.md")));
  const report = JSON.parse(readFileSync(join(out, "report.json"), "utf8"));
  assert.equal(report.mode, "stub");
});

test("main refuses a live run with no prepared credentials and still writes the record", () => {
  const dir = tmp();
  const out = join(dir, "report-live-empty");
  const code = main(
    [
      "gate",
      "--repo-root",
      REPO_ROOT,
      "--meta",
      META_PATH,
      "--mode",
      "live",
      "--output",
      out,
    ],
    {}
  );
  assert.equal(code, 2);
  assert.ok(existsSync(join(out, "report.json")));
  const report = JSON.parse(readFileSync(join(out, "report.json"), "utf8"));
  assert.equal(report.summary.liveVendors, 0);
});

test("emitGithub writes mode/live outputs without leaking values", () => {
  const dir = tmp();
  const outputPath = join(dir, "gh-output");
  const summaryPath = join(dir, "summary");
  const secret = "github-token-secret-value";
  const env = {
    AS_GRAPH_IT_GITHUB_TOKEN: secret,
    AS_GRAPH_IT_GITHUB_REPO: "owner/repo",
    GITHUB_OUTPUT: outputPath,
    GITHUB_STEP_SUMMARY: summaryPath,
  };
  const report = buildReport({ metadata, mode: "live", live: true, env });
  emitGithub(report, env);
  const out = readFileSync(outputPath, "utf8");
  assert.match(out, /mode=live/);
  assert.match(out, /prepared_vendors=1/);
  assert.ok(!out.includes(secret));
  assert.ok(!readFileSync(summaryPath, "utf8").includes(secret));
});
