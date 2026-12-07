/**
 * @module as-graph/tests/integration/nest/GraphTestStepHttp
 * @summary SAA-2595 (P1-06 / UI1) verification: `POST /graph/test-steps` over
 *   the real Nest module.
 * @description Exercises the Test-step HTTP contract:
 * - `200` with the wire result for an inline document and for a saved
 *   `workflowId`;
 * - `404` for an unknown/foreign workflow id;
 * - `422` for an invalid target selection;
 * - `501` when the controller has no execution engine.
 *
 * Uses the existing backend-host + `@nestjs/testing` harness
 * (`GraphOperationsHttp` / `GraphRunLifecycle`).
 */
import {
  jest,
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
} from "@jest/globals";
import request from "supertest";
import type { INestApplication } from "@nestjs/common";
import { Module, type Provider } from "@nestjs/common";
import { Test } from "@nestjs/testing";

import { GraphExecutionModule } from "../../../src/nest/graph/GraphExecutionModule";
import { createGraphBackendHost } from "../../../src/nest/graph/GraphBackendHost";
import {
  GRAPH_RUN_OPTIONS,
  GraphRunController,
} from "../../../src/nest/graph/GraphRunController";
import { GraphRunService } from "../../../src/engine/runs/GraphRunService";
import { GraphWorkflowService } from "../../../src/engine/services/GraphWorkflowService";
import type { GraphWorkflowDocument } from "../../../src/shared/graph";
import { document, edge, node, port } from "../../../src/workflows/builders";
import {
  resetGraphAdapters,
  resetGraphInjectables,
  resetGraphValueAdapter,
} from "../../unit/graph/engine-fixtures";
import { TestRequestContextModule } from "../../unit/nest/graphRunTestSupport";

jest.setTimeout(120000);

/** A two-log pipeline `first -> second` fed from the workflow boundary. */
function httpDocument(id: string): GraphWorkflowDocument {
  return document({
    id,
    name: id,
    inputs: [port("seed")],
    outputs: [port("result")],
    nodes: [
      node("first", "core.utility.log"),
      node("second", "core.utility.log"),
    ],
    edges: [
      edge("e_in", ["workflow", "seed"], ["node", "first", "value"]),
      edge("e_ab", ["node", "first", "value"], ["node", "second", "value"]),
      edge("e_out", ["node", "second", "value"], ["workflow", "result"]),
    ],
  });
}

describe("POST /graph/test-steps (SAA-2595)", () => {
  let app: INestApplication;
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    resetGraphAdapters();
    resetGraphInjectables();
    resetGraphValueAdapter();
    const host = await createGraphBackendHost({
      variant: "local",
      base: {
        initAdapter: true,
        runs: { auth: "optional", allowAnonymousAccess: true },
        workflows: { auth: "optional", allowAnonymousAccess: true },
        engines: { auth: "optional" },
      },
    });
    const moduleRef = await Test.createTestingModule({
      imports: [
        TestRequestContextModule,
        GraphExecutionModule.forRoot(host.moduleOptions),
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    resetGraphAdapters();
  });

  it("returns 200 with the wire result for an inline document", async () => {
    const source = httpDocument("gts-http-inline");
    const response = await api().post("/graph/test-steps").send({
      workflow: source,
      target: { nodeIds: ["second"] },
      upstream: { first: { value: "hello" } },
    });

    expect(response.status).toBe(200);
    const body = response.body as Record<string, unknown>;
    expect(body["workflowId"]).toBe("gts-http-inline");
    expect(body["status"]).toBe("succeeded");
    expect(body["targetNodeIds"]).toEqual(["second"]);
    expect(body["runId"]).toEqual(expect.any(String));
    expect(body["documentId"]).toEqual(expect.any(String));
    expect(body["outputs"]).toEqual({ result: "hello" });
    expect(
      Object.keys(body["nodeResults"] as Record<string, unknown>)
    ).toEqual(["second"]);
    expect(body["budget"]).toMatchObject({
      maxNodes: 200,
      maxDurationMs: 120_000,
      nodesSelected: 1,
      nodesExecuted: 1,
    });
    const events = body["events"] as Array<Record<string, unknown>>;
    expect(events.some((event) => event["type"] === "workflow.completed")).toBe(
      true
    );
    for (const event of events) {
      expect(event["workflowId"]).toBe("gts-http-inline");
    }
  });

  it("returns 200 with the wire result for a saved workflowId", async () => {
    const source = httpDocument("gts-http-saved");
    const saved = await api().put("/graph/workflows/gts-http-saved").send(source);
    expect(saved.status).toBe(200);

    const response = await api().post("/graph/test-steps").send({
      workflowId: "gts-http-saved",
      target: { nodeIds: ["second"] },
      upstream: { first: { value: "from-saved" } },
    });

    expect(response.status).toBe(200);
    expect(response.body["workflowId"]).toBe("gts-http-saved");
    expect(response.body["status"]).toBe("succeeded");
    expect(response.body["outputs"]).toEqual({ result: "from-saved" });
  });

  it("returns 404 for an unknown workflowId", async () => {
    const response = await api().post("/graph/test-steps").send({
      workflowId: "gts-http-missing",
      target: { nodeIds: ["second"] },
    });
    expect(response.status).toBe(404);
  });

  it("returns 422 for an invalid target selection", async () => {
    const response = await api().post("/graph/test-steps").send({
      workflow: httpDocument("gts-http-invalid"),
      target: { nodeIds: [] },
    });
    expect(response.status).toBe(422);
    expect(response.body["code"]).toBe("GRAPH_DOCUMENT_VALIDATION_ERROR");
  });
});

describe("POST /graph/test-steps without an engine (SAA-2595)", () => {
  let app: INestApplication;
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    @Module({
      imports: [TestRequestContextModule],
      controllers: [GraphRunController],
      providers: [
        { provide: GraphRunService, useValue: {} } as Provider,
        { provide: GraphWorkflowService, useValue: {} } as Provider,
        {
          provide: GRAPH_RUN_OPTIONS,
          useValue: { auth: "optional" },
        } as Provider,
      ],
    })
    class NoEngineModule {}

    const moduleRef = await Test.createTestingModule({
      imports: [NoEngineModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it("returns 501 when the controller has no execution engine", async () => {
    const response = await api().post("/graph/test-steps").send({
      workflow: httpDocument("gts-http-no-engine"),
      target: { nodeIds: ["second"] },
    });
    expect(response.status).toBe(501);
  });
});
