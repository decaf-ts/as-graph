/**
 * @module as-graph/tests/e2e/graph/cross-driver
 * @summary P5-02 (SAA-2892): reported-harness cross-driver E2E proving the full
 * graph run lifecycle on the local reference interpreter, the Mastra translated
 * backend, and the Dagster read/replay deployment counterpart.
 * @description Every step is registered through `itReportsOnFailure` from
 * `@decaf-ts/for-testing` and asserts through `ReportExpect` + `reportObjects`,
 * producing Xray-importable per-step evidence keyed by the real spec id
 * `SAA-2892`. The suite covers the three plan acceptance axes for each driver:
 *
 * - **terminal states**: a succeeded run and (local) a failed run for an unknown
 *   executor kind, with the matching terminal event;
 * - **events**: run-scoped envelopes carry the correct `runId`/`workflowId`, the
 *   `sequence` is monotonic, the SSE replay order is preserved, and the terminal
 *   event is last;
 * - **snapshots / per-step I/O (OD10)**: the run-detail result exposes each
 *   node's intermediate `inputs`/`outputs`, and a Dagster-style read/replay flow
 *   is understandable step-by-step from the ordered per-step events.
 *
 * Real-vs-injected honesty:
 * - **local**: real `GraphExecutionModule` + `LocalGraphExecutionBackend` over a
 *   RAM adapter, driven through the real HTTP run lifecycle and run-scoped SSE.
 * - **Mastra**: real `MastraGraphExecutionBackend` over a real in-memory
 *   `@mastra/core` runtime (`new Mastra({})`), with real step handlers computing
 *   the arithmetic — no Postgres, no fake execution.
 * - **Dagster**: the production host wiring (`createGraphBackendHost`) over a
 *   deterministic in-test `DagsterClient` double (labelled `stub`/`injected`, not
 *   live Dagster). A live `DAGSTER_GRAPHQL_URL` is optional and never required;
 *   the double implements the full production port so the read/replay driver
 *   logic itself is real.
 */
import { afterAll, beforeAll, describe, jest } from "@jest/globals";

import {
  ensureReporterCollectsEvidencesConfig,
  itReportsOnFailure,
  ReportExpect,
  reportObjects,
  setReporter,
  TestReporter,
} from "@decaf-ts/for-testing";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { Mastra } from "@mastra/core/mastra";

import {
  GraphExecutionEventType,
  GraphExecutionStatus,
  isGraphRunTerminalEventType,
  type GraphRunEventEnvelope,
  type GraphWorkflowDocument,
} from "../../../src/shared/graph";
import { GraphExecutionModule } from "../../../src/nest/graph";
import { createGraphBackendHost } from "../../../src/nest/graph/GraphBackendHost";
import { createMastraDefaultStepHandlers } from "../../../src/mastra/MastraDefaultStepHandlers";
import { GraphExecutionBackendRegistry } from "../../../src/engine/execution/GraphExecutionBackendRegistry";
import type { DagsterGraphExecutionBackend } from "../../../src/dagster/DagsterGraphExecutionBackend";
import { DAGSTER_ERROR } from "../../../src/dagster/constants";
import type {
  DagsterClient,
  DagsterEventRecord,
  DagsterJobRecord,
  DagsterJobSummary,
  DagsterLaunchedRun,
  DagsterLaunchRunRequest,
  DagsterReplayRunRequest,
  DagsterRunRecord,
  DagsterRunSubscription,
} from "../../../src/dagster/DagsterTypes";
import {
  linearDocument,
  resetGraphAdapters,
  resetGraphInjectables,
  resetGraphValueAdapter,
} from "../../unit/graph/engine-fixtures";
import { realStepHandler } from "../../integration/mastra/helpers";
import {
  TestRequestContextModule,
  openRunEventsStream,
} from "../../unit/nest/graphRunTestSupport";

jest.setTimeout(120000);

/** Mastra observability is disabled so the in-memory leg needs no exporter. */
const OBSERVABILITY_ENABLED_OVERRIDE = "MASTRA__OBSERVABILITY__ENABLED";
let observabilityEnabledOriginal: string | undefined;

/** Terminal run statuses (DECAF-50 §4.14). */
const TERMINAL_STATUSES = ["succeeded", "failed", "cancelled"];

/** The subset of the run-detail body this suite asserts on. */
interface RunDetailBody {
  runId: string;
  workflowId: string;
  status: string;
  result?: {
    outputs?: Record<string, unknown>;
    nodeResults?: Record<
      string,
      {
        status?: string;
        inputs?: Record<string, unknown>;
        outputs?: Record<string, unknown>;
      }
    >;
  };
}

const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/** Polls `GET /graph/runs/:runId` until the run reaches a terminal status. */
async function waitForTerminalRun(
  api: () => request.SuperTest<request.Test>,
  runId: string,
  timeoutMs = 30000
): Promise<RunDetailBody> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const res = await api().get(`/graph/runs/${runId}`);
    const body = res.body as RunDetailBody;
    if (res.status === 200 && TERMINAL_STATUSES.includes(String(body.status))) {
      return body;
    }
    if (Date.now() > deadline) {
      throw new Error(
        `Run '${runId}' did not reach a terminal status within ${timeoutMs}ms; last ${res.status} ${JSON.stringify(
          res.body
        ).slice(0, 200)}`
      );
    }
    await delay(50);
  }
}

/** Boots a Nest app for a host's assembled module options on an ephemeral port. */
async function bootHostApp(
  moduleOptions: Parameters<typeof GraphExecutionModule.forRoot>[0]
): Promise<{ app: INestApplication; port: number }> {
  const moduleRef = await Test.createTestingModule({
    imports: [
      TestRequestContextModule,
      GraphExecutionModule.forRoot(moduleOptions),
    ],
  }).compile();
  const app = moduleRef.createNestApplication();
  await app.init();
  await app.listen(0);
  const address = app.getHttpServer().address();
  if (!address || typeof address === "string") {
    throw new Error("Could not determine the ephemeral test HTTP port");
  }
  return { app, port: address.port };
}

/** Closes a booted app, tolerating an already-closed application. */
async function closeApp(app: INestApplication | undefined): Promise<void> {
  try {
    await app?.close();
  } catch {
    // already closed
  }
}

/** Replays a finished run's SSE stream and returns the parsed envelopes. */
async function replayRunEvents(
  port: number,
  runId: string
): Promise<{ status: number; events: GraphRunEventEnvelope[] }> {
  const stream = openRunEventsStream(port, runId);
  const ended = await stream.closed;
  if (!ended) {
    throw new Error(`The SSE replay for run '${runId}' did not complete`);
  }
  return {
    status: stream.statusCode() ?? 0,
    events: stream.events.slice(),
  };
}

/**
 * Asserts the run-scoped event invariants shared by the local and Mastra legs:
 * correct run/workflow identity, monotonic sequence, preserved order, and a
 * terminal event last.
 */
function assertRunEventInvariants(
  report: ReportExpect,
  runId: string,
  workflowId: string,
  events: GraphRunEventEnvelope[]
): void {
  report.assertToBeGreaterThan(0, events.length, "event count");
  let monotonic = true;
  let scoped = true;
  for (let index = 0; index < events.length; index += 1) {
    if (events[index].runId !== runId || events[index].workflowId !== workflowId) {
      scoped = false;
    }
    if (index > 0 && !(events[index].sequence > events[index - 1].sequence)) {
      monotonic = false;
    }
  }
  report.assertToBeTruthy(scoped, "every event scoped to runId/workflowId");
  report.assertToBeTruthy(monotonic, "sequence monotonically increasing");
  const last = events[events.length - 1];
  report.assertToBeTruthy(
    isGraphRunTerminalEventType(last.type),
    "last event is terminal"
  );
  const types = events.map((event) => event.type);
  report.assertToContain(
    types,
    GraphExecutionEventType.WORKFLOW_STARTED,
    "workflow.started present"
  );
  report.assertToContain(
    types,
    GraphExecutionEventType.NODE_COMPLETED,
    "node.completed present"
  );
  report.assertToContain(
    types,
    GraphExecutionEventType.WORKFLOW_COMPLETED,
    "workflow.completed present"
  );
}

// ---------------------------------------------------------------------------
// Deterministic in-test Dagster client double (production `DagsterClient` port)
// ---------------------------------------------------------------------------

/** The deployed job the scripted double serves: a linear extract→transform→load. */
const DAGSTER_JOB: DagsterJobRecord = {
  name: "etl_pipeline",
  description: "scripted linear ETL job (injected test double)",
  ops: [
    { name: "extract", nodeId: "extract", kind: "core.flow.log", inputs: ["value"], outputs: ["rows"] },
    { name: "transform", nodeId: "transform", kind: "core.utility.map", inputs: ["rows"], outputs: ["transformed"] },
    { name: "load", nodeId: "load", kind: "core.flow.log", inputs: ["transformed"], outputs: ["result"] },
  ],
  dependencies: [
    { from: "extract", to: "transform" },
    { from: "transform", to: "load" },
  ],
};

/** The per-step outputs the scripted run reports. */
const DAGSTER_STEP_OUTPUTS = {
  extract: { rows: [{ id: 1, value: 2 }, { id: 2, value: 4 }] },
  transform: { transformed: [{ id: 1, value: 4 }, { id: 2, value: 8 }] },
  load: { result: 6 },
} as const;

/**
 * The per-step inputs the scripted transport exposes on each `STEP_START`
 * event. The production driver must preserve these snapshots into the terminal
 * `nodeResults` entry for each node.
 */
const DAGSTER_STEP_INPUTS = {
  extract: { value: 2 },
  transform: { rows: [{ id: 1, value: 2 }, { id: 2, value: 4 }] },
  load: { transformed: [{ id: 1, value: 4 }, { id: 2, value: 8 }] },
} as const;

/** The workflow-level output the terminal run record exposes. */
const DAGSTER_RUN_OUTPUTS = { result: 6 };

/**
 * Builds the scripted run event sequence for one run, following the documented
 * Dagster step vocabulary (`RUN_START`, `STEP_START`, `STEP_OUTPUT`,
 * `STEP_SUCCESS` in the order a real transport emits them).
 */
function dagsterRunEvents(): DagsterEventRecord[] {
  const events: DagsterEventRecord[] = [{ type: "RUN_START" }];
  for (const op of DAGSTER_JOB.ops ?? []) {
    const stepKey = op.name;
    events.push({
      type: "STEP_START",
      stepKey,
      payload: {
        inputs: DAGSTER_STEP_INPUTS[stepKey as keyof typeof DAGSTER_STEP_INPUTS],
      },
    });
    events.push({
      type: "STEP_OUTPUT",
      stepKey,
      payload: { outputs: DAGSTER_STEP_OUTPUTS[stepKey as keyof typeof DAGSTER_STEP_OUTPUTS] },
    });
    events.push({ type: "STEP_SUCCESS", stepKey });
  }
  return events;
}

/**
 * A deterministic in-memory `DagsterClient` implementing the full production
 * port. It is an injected transport stub, never live Dagster: it replays a
 * scripted existing run and creates a fresh deterministic run for each
 * `launchRun`/`replayRun`. The driver logic under test is the production one.
 */
class ScriptedDagsterClient implements DagsterClient {
  readonly launched: DagsterLaunchRunRequest[] = [];
  readonly replayed: DagsterReplayRunRequest[] = [];
  readonly terminated: { runId: string; reason?: string }[] = [];
  disposed = false;

  private sequence = 0;
  private readonly runs = new Map<string, DagsterRunRecord>();
  private readonly events = new Map<string, DagsterEventRecord[]>();

  constructor(
    private readonly job: DagsterJobRecord,
    private readonly existingRun: DagsterRunRecord,
    private readonly templateEvents: DagsterEventRecord[]
  ) {
    this.runs.set(existingRun.runId, { ...existingRun });
    this.events.set(existingRun.runId, [...templateEvents]);
  }

  async listJobs(): Promise<DagsterJobSummary[]> {
    return [{ name: this.job.name }];
  }

  async getJob(jobName: string): Promise<DagsterJobRecord> {
    if (jobName !== this.job.name) {
      throw new Error(`ScriptedDagsterClient has no deployed job '${jobName}'`);
    }
    return this.job;
  }

  async getRun(runId: string): Promise<DagsterRunRecord> {
    const record = this.runs.get(runId);
    if (!record) {
      throw new Error(`ScriptedDagsterClient has no run '${runId}'`);
    }
    return { ...record };
  }

  async subscribeRun(
    runId: string,
    handler: (event: DagsterEventRecord) => void
  ): Promise<DagsterRunSubscription> {
    for (const event of this.events.get(runId) ?? []) {
      handler(event);
    }
    const record = await this.getRun(runId);
    handler({
      type:
        record.status === "success"
          ? "RUN_SUCCESS"
          : record.status === "canceled"
            ? "RUN_CANCELED"
            : "RUN_FAILURE",
    });
    return { unsubscribe: () => undefined };
  }

  async terminateRun(runId: string, reason?: string): Promise<void> {
    this.terminated.push({ runId, reason });
  }

  async launchRun(request: DagsterLaunchRunRequest): Promise<DagsterLaunchedRun> {
    this.launched.push(request);
    return this.createRun("launched", request.jobName);
  }

  async replayRun(request: DagsterReplayRunRequest): Promise<DagsterLaunchedRun> {
    this.replayed.push(request);
    return this.createRun("replayed", request.jobName ?? this.job.name);
  }

  async dispose(): Promise<void> {
    this.disposed = true;
  }

  /** Creates a fresh terminal run derived from the existing run's template. */
  private createRun(prefix: string, jobName: string): DagsterLaunchedRun {
    this.sequence += 1;
    const runId = `${prefix}-run-${this.sequence}`;
    this.runs.set(runId, {
      ...this.existingRun,
      runId,
      jobName,
      pipelineName: jobName,
    });
    this.events.set(runId, [...this.templateEvents]);
    return { runId, status: "started" };
  }
}

/** Builds the scripted existing run record the read/replay legs observe. */
function existingDagsterRun(): DagsterRunRecord {
  return {
    runId: "existing-run-001",
    status: "success",
    outputs: { ...DAGSTER_RUN_OUTPUTS },
    startedAt: "2026-12-06T00:00:00.000Z",
    finishedAt: "2026-12-06T00:00:05.000Z",
    jobName: DAGSTER_JOB.name,
    pipelineName: DAGSTER_JOB.name,
  };
}

/** Builds a fresh scripted client for one Dagster describe. */
function scriptedDagsterClient(): ScriptedDagsterClient {
  return new ScriptedDagsterClient(
    DAGSTER_JOB,
    existingDagsterRun(),
    dagsterRunEvents()
  );
}

/** Collects the per-step outputs surfaced through the ordered `node.output` events. */
function perStepOutputs(
  events: Array<{ type?: string; nodeId?: string; payload?: unknown }>
): Record<string, unknown> {
  const outputs: Record<string, unknown> = {};
  for (const event of events) {
    if (
      event.type === GraphExecutionEventType.NODE_OUTPUT &&
      typeof event.nodeId === "string"
    ) {
      const payload = event.payload as { outputs?: unknown } | undefined;
      outputs[event.nodeId] = payload?.outputs;
    }
  }
  return outputs;
}

// ---------------------------------------------------------------------------
// Suite
// ---------------------------------------------------------------------------

describe("SAA-2892 - P5-02 cross-driver reported E2E (local / Mastra / Dagster read+replay)", () => {
  let reporter: TestReporter;

  beforeAll(async () => {
    observabilityEnabledOriginal =
      process.env[OBSERVABILITY_ENABLED_OVERRIDE];
    process.env[OBSERVABILITY_ENABLED_OVERRIDE] = "false";
    await ensureReporterCollectsEvidencesConfig();
    reporter = new TestReporter("as-graph-cross-driver-e2e");
    setReporter(reporter);
  });

  afterAll(() => {
    if (observabilityEnabledOriginal === undefined) {
      delete process.env[OBSERVABILITY_ENABLED_OVERRIDE];
    } else {
      process.env[OBSERVABILITY_ENABLED_OVERRIDE] = observabilityEnabledOriginal;
    }
  });

  // -------------------------------------------------------------------------
  // Local reference interpreter — real HTTP run lifecycle + run-scoped SSE
  // -------------------------------------------------------------------------
  describe("local reference interpreter (real HTTP run lifecycle + RAM adapter)", () => {
    let app: INestApplication | undefined;
    let port = 0;

    beforeAll(async () => {
      resetGraphInjectables();
      resetGraphValueAdapter();
      resetGraphAdapters();
      GraphExecutionBackendRegistry.clear();
      const booted = await bootHostApp({
        initAdapter: true,
        runs: { auth: "optional", allowAnonymousAccess: true },
        workflows: { auth: "optional", allowAnonymousAccess: true },
      });
      app = booted.app;
      port = booted.port;
    });

    afterAll(async () => {
      await closeApp(app);
      GraphExecutionBackendRegistry.clear();
    });

    const api = () => request(app!.getHttpServer());

    void itReportsOnFailure(
      "STEP-1 - local: POST /graph/runs creates a linear run (202 + runId)",
      async () => {
        const report = new ReportExpect();
        const res = await api()
          .post("/graph/runs")
          .send({ workflow: linearDocument(), inputs: { a: 3, b: 4 } });
        report.assertToBe(202, res.status, "status");
        report.assertToBeDefined(
          (res.body as { runId?: string }).runId,
          "runId"
        );
        await reportObjects(reporter, report, {
          status: res.status,
          data: res.body,
        });
      }
    );

    void itReportsOnFailure(
      "STEP-2 - local: run reaches terminal succeeded with the expected workflow output",
      async () => {
        const report = new ReportExpect();
        const created = await api()
          .post("/graph/runs")
          .send({ workflow: linearDocument(), inputs: { a: 3, b: 4 } });
        const runId = (created.body as { runId: string }).runId;
        const run = await waitForTerminalRun(api, runId);
        report.assertToBe("succeeded", run.status, "status");
        report.assertToBe(runId, run.runId, "runId");
        report.assertToBe("linear-wf", run.workflowId, "workflowId");
        report.assertToBe(14, run.result?.outputs?.result, "result.outputs.result");
        await reportObjects(reporter, report, {
          status: 200,
          data: { runId, status: run.status, outputs: run.result?.outputs },
        });
      }
    );

    void itReportsOnFailure(
      "STEP-3 - local: run detail exposes each node's untruncated inputs/outputs snapshot",
      async () => {
        const report = new ReportExpect();
        const created = await api()
          .post("/graph/runs")
          .send({ workflow: linearDocument(), inputs: { a: 3, b: 4 } });
        const runId = (created.body as { runId: string }).runId;
        const run = await waitForTerminalRun(api, runId);
        const nodeResults = run.result?.nodeResults ?? {};
        report.assertToEqual(
          ["adder", "multiplier"],
          Object.keys(nodeResults).sort(),
          "nodeResults keys"
        );
        report.assertToEqual(
          { a: 3, b: 4 },
          nodeResults["adder"]?.inputs,
          "adder.inputs"
        );
        report.assertToEqual(
          { sum: 7 },
          nodeResults["adder"]?.outputs,
          "adder.outputs"
        );
        report.assertToEqual(
          { x: 7 },
          nodeResults["multiplier"]?.inputs,
          "multiplier.inputs"
        );
        report.assertToEqual(
          { product: 14 },
          nodeResults["multiplier"]?.outputs,
          "multiplier.outputs"
        );
        await reportObjects(reporter, report, {
          status: 200,
          data: { runId, nodeResults },
        });
      }
    );

    void itReportsOnFailure(
      "STEP-4 - local: SSE replay preserves run-scoped event order, monotonic sequence, terminal last",
      async () => {
        const report = new ReportExpect();
        const created = await api()
          .post("/graph/runs")
          .send({ workflow: linearDocument(), inputs: { a: 5, b: 6 } });
        const runId = (created.body as { runId: string }).runId;
        await waitForTerminalRun(api, runId);
        const replay = await replayRunEvents(port, runId);
        report.assertToBe(200, replay.status, "SSE status");
        assertRunEventInvariants(report, runId, "linear-wf", replay.events);
        await reportObjects(reporter, report, {
          status: replay.status,
          data: replay.events.map((event) => ({
            sequence: event.sequence,
            type: event.type,
            runId: event.runId,
            workflowId: event.workflowId,
            nodeId: event.nodeId,
          })),
        });
      }
    );

    void itReportsOnFailure(
      "STEP-5 - local: unknown executor kind reaches terminal failed with workflow.failed",
      async () => {
        const report = new ReportExpect();
        const invalid: GraphWorkflowDocument = {
          id: "invalid-wf",
          name: "invalid-wf",
          inputs: [],
          outputs: [],
          nodes: [{ id: "unknown-node", kind: "nonexistent.executor", parameters: {} }],
          edges: [],
        };
        const created = await api()
          .post("/graph/runs")
          .send({ workflow: invalid, inputs: { a: 1 } });
        const runId = (created.body as { runId: string }).runId;
        const run = await waitForTerminalRun(api, runId);
        report.assertToBe("failed", run.status, "status");
        const replay = await replayRunEvents(port, runId);
        const types = replay.events.map((event) => event.type);
        report.assertToContain(
          types,
          GraphExecutionEventType.WORKFLOW_FAILED,
          "workflow.failed present"
        );
        report.assertToBeTruthy(
          isGraphRunTerminalEventType(replay.events[replay.events.length - 1].type),
          "failed run terminal event last"
        );
        await reportObjects(reporter, report, {
          status: replay.status,
          data: { runId, status: run.status, types },
        });
      }
    );
  });

  // -------------------------------------------------------------------------
  // Mastra translated backend — real in-memory @mastra/core runtime
  // -------------------------------------------------------------------------
  describe("Mastra translated backend (real in-memory @mastra/core runtime)", () => {
    let app: INestApplication | undefined;
    let port = 0;

    beforeAll(async () => {
      resetGraphInjectables();
      resetGraphValueAdapter();
      resetGraphAdapters();
      GraphExecutionBackendRegistry.clear();
      const host = await createGraphBackendHost({
        variant: "mastra",
        mastra: {
          mastra: new Mastra({}),
          stepHandlers: [
            ...createMastraDefaultStepHandlers(),
            realStepHandler("math.add", (inputData) => ({
              sum: Number(inputData["a"]) + Number(inputData["b"]),
            })),
            realStepHandler("math.multiply", (inputData) => ({
              product: Number(inputData["x"]) * 2,
            })),
          ],
        },
        base: {
          initAdapter: true,
          runs: { auth: "optional", allowAnonymousAccess: true },
          workflows: { auth: "optional", allowAnonymousAccess: true },
        },
      });
      const booted = await bootHostApp(host.moduleOptions);
      app = booted.app;
      port = booted.port;
    });

    afterAll(async () => {
      await closeApp(app);
      GraphExecutionBackendRegistry.clear();
    });

    const api = () => request(app!.getHttpServer());

    void itReportsOnFailure(
      "STEP-6 - mastra: POST /graph/runs creates a linear run on the translated backend",
      async () => {
        const report = new ReportExpect();
        const res = await api()
          .post("/graph/runs")
          .send({ workflow: linearDocument(), inputs: { a: 3, b: 4 } });
        report.assertToBe(202, res.status, "status");
        report.assertToBeDefined(
          (res.body as { runId?: string }).runId,
          "runId"
        );
        report.assertToBe(
          "linear-wf",
          (res.body as { workflowId?: string }).workflowId,
          "workflowId"
        );
        await reportObjects(reporter, report, {
          status: res.status,
          data: res.body,
        });
      }
    );

    void itReportsOnFailure(
      "STEP-7 - mastra: run reaches terminal succeeded with the same output as local",
      async () => {
        const report = new ReportExpect();
        const created = await api()
          .post("/graph/runs")
          .send({ workflow: linearDocument(), inputs: { a: 3, b: 4 } });
        const runId = (created.body as { runId: string }).runId;
        const run = await waitForTerminalRun(api, runId);
        report.assertToBe("succeeded", run.status, "status");
        report.assertToBe(runId, run.runId, "runId");
        report.assertToBe("linear-wf", run.workflowId, "workflowId");
        report.assertToBe(14, run.result?.outputs?.result, "result.outputs.result");
        await reportObjects(reporter, report, {
          status: 200,
          data: { runId, status: run.status, outputs: run.result?.outputs },
        });
      }
    );

    void itReportsOnFailure(
      "STEP-8 - mastra: run detail exposes per-node inputs/outputs snapshot",
      async () => {
        const report = new ReportExpect();
        const created = await api()
          .post("/graph/runs")
          .send({ workflow: linearDocument(), inputs: { a: 3, b: 4 } });
        const runId = (created.body as { runId: string }).runId;
        const run = await waitForTerminalRun(api, runId);
        const nodeResults = run.result?.nodeResults ?? {};
        report.assertToEqual(
          ["adder", "multiplier"],
          Object.keys(nodeResults).sort(),
          "nodeResults keys"
        );
        report.assertToEqual(
          GraphExecutionStatus.SUCCEEDED,
          nodeResults["adder"]?.status,
          "adder.status"
        );
        report.assertToEqual(
          GraphExecutionStatus.SUCCEEDED,
          nodeResults["multiplier"]?.status,
          "multiplier.status"
        );
        report.assertToEqual(
          { sum: 7 },
          nodeResults["adder"]?.outputs,
          "adder.outputs"
        );
        report.assertToEqual(
          { product: 14 },
          nodeResults["multiplier"]?.outputs,
          "multiplier.outputs"
        );
        report.assertToEqual(
          3,
          nodeResults["adder"]?.inputs?.["a"],
          "adder.inputs.a"
        );
        report.assertToEqual(
          4,
          nodeResults["adder"]?.inputs?.["b"],
          "adder.inputs.b"
        );
        report.assertToEqual(
          7,
          nodeResults["multiplier"]?.inputs?.["x"],
          "multiplier.inputs.x"
        );
        await reportObjects(reporter, report, {
          status: 200,
          data: { runId, nodeResults },
        });
      }
    );

    void itReportsOnFailure(
      "STEP-9 - mastra: SSE replay preserves run-scoped event order, monotonic sequence, terminal last",
      async () => {
        const report = new ReportExpect();
        const created = await api()
          .post("/graph/runs")
          .send({ workflow: linearDocument(), inputs: { a: 5, b: 6 } });
        const runId = (created.body as { runId: string }).runId;
        await waitForTerminalRun(api, runId);
        const replay = await replayRunEvents(port, runId);
        report.assertToBe(200, replay.status, "SSE status");
        assertRunEventInvariants(report, runId, "linear-wf", replay.events);
        await reportObjects(reporter, report, {
          status: replay.status,
          data: replay.events.map((event) => ({
            sequence: event.sequence,
            type: event.type,
            runId: event.runId,
            workflowId: event.workflowId,
            nodeId: event.nodeId,
          })),
        });
      }
    );
  });

  // -------------------------------------------------------------------------
  // Dagster read/replay — production host wiring over an injected client stub
  //
  // Per-step I/O note: the driver now preserves per-step I/O in the terminal
  // `result.nodeResults`. `DagsterGraphEventBridge.handleEvent` merges each step
  // event into the node's existing record (rather than replacing it), so under
  // the `STEP_START -> STEP_OUTPUT -> STEP_SUCCESS` ordering the `STEP_OUTPUT`
  // outputs survive the trailing payload-less `STEP_SUCCESS`, and `inputs` are
  // captured from event payload metadata when the transport exposes them. This
  // suite therefore asserts each node's `inputs`/`outputs` snapshot directly
  // from `result.nodeResults`, alongside the ordered `node.output` events.
  // -------------------------------------------------------------------------
  describe("Dagster read/replay (production driver, injected transport stub)", () => {
    let backend: DagsterGraphExecutionBackend;
    let client: ScriptedDagsterClient;

    beforeAll(async () => {
      GraphExecutionBackendRegistry.clear();
      client = scriptedDagsterClient();
      const host = await createGraphBackendHost({
        variant: "dagster",
        dagster: { client, executionEnabled: true },
      });
      backend = host.backend as DagsterGraphExecutionBackend;
    });

    afterAll(async () => {
      await backend?.dispose();
      GraphExecutionBackendRegistry.clear();
    });

    void itReportsOnFailure(
      "STEP-10 - dagster(stub): reads an existing run record and observes a terminal succeeded result",
      async () => {
        const report = new ReportExpect();
        const record = await backend.getRun("existing-run-001");
        report.assertToBe("existing-run-001", record.runId, "record.runId");
        report.assertToBe("success", record.status, "record.status");
        report.assertToEqual(
          DAGSTER_RUN_OUTPUTS,
          record.outputs,
          "record.outputs"
        );
        report.assertToBeDefined(record.startedAt, "record.startedAt");
        report.assertToBeDefined(record.finishedAt, "record.finishedAt");

        const sink: Array<{ type?: string; runId?: string; workflowId?: string; nodeId?: string; payload?: unknown }> = [];
        const result = await backend.observeRun({
          dagsterRunId: record.runId,
          graphRunId: "dagster-read-graph-run",
          workflowId: DAGSTER_JOB.name,
          events: {
            emit: async (event) => {
              sink.push(event as never);
            },
            updateObservers: async (event) => {
              sink.push(event as never);
            },
          },
          inputs: { seed: 1 },
        });
        report.assertToBe(GraphExecutionStatus.SUCCEEDED, result.status, "result.status");
        report.assertToBe(DAGSTER_JOB.name, result.workflowId, "result.workflowId");
        report.assertToEqual(
          DAGSTER_RUN_OUTPUTS,
          result.outputs,
          "result.outputs"
        );
        report.assertToEqual(
          ["extract", "load", "transform"],
          Object.keys(result.nodeResults).sort(),
          "result.nodeResults keys"
        );
        for (const node of ["extract", "transform", "load"] as const) {
          report.assertToEqual(
            DAGSTER_STEP_OUTPUTS[node],
            result.nodeResults[node]?.outputs,
            `result.nodeResults.${node}.outputs`
          );
          report.assertToEqual(
            DAGSTER_STEP_INPUTS[node],
            result.nodeResults[node]?.inputs,
            `result.nodeResults.${node}.inputs`
          );
        }
        await reportObjects(reporter, report, {
          status: 200,
          data: {
            record,
            result: {
              status: result.status,
              workflowId: result.workflowId,
              outputs: result.outputs,
              nodeResults: result.nodeResults,
            },
            events: sink,
          },
        });
      }
    );

    void itReportsOnFailure(
      "STEP-11 - dagster(stub): ordered events carry run/workflow scope and per-step outputs, terminal last",
      async () => {
        const report = new ReportExpect();
        const sink: Array<{ type?: string; runId?: string; workflowId?: string; nodeId?: string; payload?: unknown }> = [];
        await backend.observeRun({
          dagsterRunId: "existing-run-001",
          graphRunId: "dagster-events-graph-run",
          workflowId: DAGSTER_JOB.name,
          events: {
            emit: async (event) => {
              sink.push(event as never);
            },
            updateObservers: async (event) => {
              sink.push(event as never);
            },
          },
        });
        const types = sink.map((event) => event.type);
        report.assertToEqual(
          [
            GraphExecutionEventType.WORKFLOW_STARTED,
            GraphExecutionEventType.NODE_STARTED,
            GraphExecutionEventType.NODE_OUTPUT,
            GraphExecutionEventType.NODE_COMPLETED,
            GraphExecutionEventType.NODE_STARTED,
            GraphExecutionEventType.NODE_OUTPUT,
            GraphExecutionEventType.NODE_COMPLETED,
            GraphExecutionEventType.NODE_STARTED,
            GraphExecutionEventType.NODE_OUTPUT,
            GraphExecutionEventType.NODE_COMPLETED,
            GraphExecutionEventType.WORKFLOW_COMPLETED,
          ],
          types,
          "event order"
        );
        report.assertToBeTruthy(
          sink.every(
            (event) =>
              event.runId === "dagster-events-graph-run" &&
              event.workflowId === DAGSTER_JOB.name
          ),
          "events scoped to runId/workflowId"
        );
        report.assertToBeTruthy(
          isGraphRunTerminalEventType(types[types.length - 1] as GraphExecutionEventType),
          "terminal event last"
        );
        report.assertToEqual(
          {
            extract: DAGSTER_STEP_OUTPUTS.extract,
            transform: DAGSTER_STEP_OUTPUTS.transform,
            load: DAGSTER_STEP_OUTPUTS.load,
          },
          perStepOutputs(sink),
          "per-step outputs from node.output events"
        );
        await reportObjects(reporter, report, {
          status: 200,
          data: sink,
        });
      }
    );

    void itReportsOnFailure(
      "STEP-12 - dagster(stub): gated replay re-executes the existing run to a terminal result",
      async () => {
        const report = new ReportExpect();
        const sink: Array<{ type?: string; nodeId?: string }> = [];
        const result = await backend.replayRun({
          dagsterRunId: "existing-run-001",
          workflowId: DAGSTER_JOB.name,
          graphRunId: "dagster-replay-graph-run",
          events: {
            emit: async (event) => {
              sink.push(event as never);
            },
            updateObservers: async (event) => {
              sink.push(event as never);
            },
          },
        });
        report.assertToBe(1, client.replayed.length, "replay issued once");
        report.assertToBe("existing-run-001", client.replayed[0]?.dagsterRunId, "replayed parent run");
        report.assertToBe(GraphExecutionStatus.SUCCEEDED, result.status, "result.status");
        report.assertToBe(DAGSTER_JOB.name, result.workflowId, "result.workflowId");
        report.assertToEqual(DAGSTER_RUN_OUTPUTS, result.outputs, "result.outputs");
        report.assertToEqual(
          ["extract", "load", "transform"],
          Object.keys(result.nodeResults).sort(),
          "result.nodeResults keys"
        );
        for (const node of ["extract", "transform", "load"] as const) {
          report.assertToEqual(
            DAGSTER_STEP_OUTPUTS[node],
            result.nodeResults[node]?.outputs,
            `result.nodeResults.${node}.outputs`
          );
          report.assertToEqual(
            DAGSTER_STEP_INPUTS[node],
            result.nodeResults[node]?.inputs,
            `result.nodeResults.${node}.inputs`
          );
        }
        const types = sink.map((event) => event.type);
        report.assertToBeTruthy(
          isGraphRunTerminalEventType(types[types.length - 1] as GraphExecutionEventType),
          "terminal event last"
        );
        await reportObjects(reporter, report, {
          status: 200,
          data: {
            replayed: client.replayed,
            result: {
              status: result.status,
              workflowId: result.workflowId,
              outputs: result.outputs,
              nodeResults: result.nodeResults,
            },
            types,
          },
        });
      }
    );

    void itReportsOnFailure(
      "STEP-13 - dagster(stub): gated execute launches the deployed job to a terminal result",
      async () => {
        const report = new ReportExpect();
        const document = await backend.getWorkflow(DAGSTER_JOB.name);
        const sink: Array<{ type?: string }> = [];
        const result = await backend.execute({
          document,
          plan: {} as never,
          inputs: {},
          options: { runId: "dagster-execute-graph-run" },
          events: {
            emit: async (event) => {
              sink.push(event as never);
            },
            updateObservers: async (event) => {
              sink.push(event as never);
            },
          },
        });
        report.assertToBe(1, client.launched.length, "launch issued once");
        report.assertToBe(DAGSTER_JOB.name, client.launched[0]?.jobName, "launched job");
        report.assertToBe(GraphExecutionStatus.SUCCEEDED, result.status, "result.status");
        report.assertToBe(DAGSTER_JOB.name, result.workflowId, "result.workflowId");
        report.assertToEqual(DAGSTER_RUN_OUTPUTS, result.outputs, "result.outputs");
        report.assertToEqual(
          ["extract", "load", "transform"],
          Object.keys(result.nodeResults).sort(),
          "result.nodeResults keys"
        );
        for (const node of ["extract", "transform", "load"] as const) {
          report.assertToEqual(
            DAGSTER_STEP_OUTPUTS[node],
            result.nodeResults[node]?.outputs,
            `result.nodeResults.${node}.outputs`
          );
          report.assertToEqual(
            DAGSTER_STEP_INPUTS[node],
            result.nodeResults[node]?.inputs,
            `result.nodeResults.${node}.inputs`
          );
        }
        const types = sink.map((event) => event.type);
        report.assertToBeTruthy(
          isGraphRunTerminalEventType(types[types.length - 1] as GraphExecutionEventType),
          "terminal event last"
        );
        await reportObjects(reporter, report, {
          status: 200,
          data: {
            launched: client.launched,
            result: {
              status: result.status,
              workflowId: result.workflowId,
              outputs: result.outputs,
              nodeResults: result.nodeResults,
            },
            types,
          },
        });
      }
    );
  });

  // -------------------------------------------------------------------------
  // Dagster execution gate OFF — fail closed before any transport call
  // -------------------------------------------------------------------------
  describe("Dagster execution gate OFF (fail closed before any launch)", () => {
    let backend: DagsterGraphExecutionBackend;
    let client: ScriptedDagsterClient;

    beforeAll(async () => {
      GraphExecutionBackendRegistry.clear();
      client = scriptedDagsterClient();
      const host = await createGraphBackendHost({
        variant: "dagster",
        dagster: { client, executionEnabled: false },
      });
      backend = host.backend as DagsterGraphExecutionBackend;
    });

    afterAll(async () => {
      await backend?.dispose();
      GraphExecutionBackendRegistry.clear();
    });

    /** Resolves the GraphExecutionError code of a rejected driver operation. */
    async function rejectionCode(operation: () => Promise<unknown>): Promise<string | undefined> {
      try {
        await operation();
        return undefined;
      } catch (error) {
        return (error as { graphCode?: string }).graphCode;
      }
    }

    void itReportsOnFailure(
      "STEP-14 - dagster(stub): gate OFF execute fails closed with EXECUTION_NOT_ENABLED and never launches",
      async () => {
        const report = new ReportExpect();
        const code = await rejectionCode(() =>
          backend.execute({
            document: {
              id: DAGSTER_JOB.name,
              name: DAGSTER_JOB.name,
              inputs: [],
              outputs: [],
              nodes: [],
              edges: [],
            },
            plan: {} as never,
            inputs: {},
            options: { runId: "gate-off-execute" },
            events: { emit: async () => undefined, updateObservers: async () => undefined },
          })
        );
        report.assertToBe(
          DAGSTER_ERROR.EXECUTION_NOT_ENABLED,
          code,
          "execute graphCode"
        );
        report.assertToBe(0, client.launched.length, "no launch issued");
        await reportObjects(reporter, report, {
          status: 200,
          data: { code, launched: client.launched },
        });
      }
    );

    void itReportsOnFailure(
      "STEP-15 - dagster(stub): gate OFF replayRun fails closed with EXECUTION_NOT_ENABLED and never replays",
      async () => {
        const report = new ReportExpect();
        const code = await rejectionCode(() =>
          backend.replayRun({
            dagsterRunId: "existing-run-001",
            workflowId: DAGSTER_JOB.name,
            graphRunId: "gate-off-replay",
            events: { emit: async () => undefined, updateObservers: async () => undefined },
          })
        );
        report.assertToBe(
          DAGSTER_ERROR.EXECUTION_NOT_ENABLED,
          code,
          "replayRun graphCode"
        );
        report.assertToBe(0, client.replayed.length, "no replay issued");
        await reportObjects(reporter, report, {
          status: 200,
          data: { code, replayed: client.replayed },
        });
      }
    );
  });
});
