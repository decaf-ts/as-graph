/**
 * @module as-graph/tests/unit/nest/GraphErrorHttpContract.test
 * @summary SAA-2590 / report 08 §2.4 HTTP contract: representative typed graph
 * failures return 422/404/409/401/403/501/502/503 with the unchanged
 * `graphCode` in the body and never leak raw `details`/provider internals.
 * @description
 * Boots the graph serving controllers through `@nestjs/testing` with stubbed
 * collaborators whose methods reject with typed graph errors built through the
 * legacy `new GraphExecutionError(message, code, details)` path. This pins the
 * class-carried HTTP status path (`graphErrorHttpStatus`/`graphErrorHttpBody` in
 * `src/nest/graph/servingErrors.ts`) and the SAA-116 non-leakage contract: the
 * raw `details` bag (connection strings, credentials, driver text) is never
 * serialised.
 */
import { jest, describe, it, expect } from "@jest/globals";
import request from "supertest";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";

import { GraphRunService } from "../../../src";
import { GraphWorkflowService } from "../../../src/engine/services/GraphWorkflowService";
import { GraphExecutionError } from "../../../src/engine/errors";
import {
  GRAPH_RUN_OPTIONS,
  GraphRunController,
} from "../../../src/nest/graph/GraphRunController";
import { GraphEngineController } from "../../../src/nest/graph/GraphEngineController";
import {
  GRAPH_ENGINE_CAPABILITY_OPTIONS,
  GraphEngineCapabilityService,
} from "../../../src/nest/graph/GraphEngineCapabilityService";
import {
  GRAPH_WORKFLOW_OPTIONS,
  GraphWorkflowController,
} from "../../../src/nest/graph/GraphWorkflowController";

jest.setTimeout(30000);

/**
 * Provider/driver internals a typed error's raw `details` would carry. None of
 * these tokens may appear in an HTTP response body or text.
 */
const SENSITIVE_DETAILS = {
  connection: "postgres://graph_admin:s3cr3t-p@db.internal:5432/graph_db",
  relation: 'relation "graph_runs" does not exist',
  provider: "SENTINEL_PROVIDER_INTERNALS",
};

/** Sensitive substrings a response must never echo. */
const SENSITIVE_TOKENS = [
  "postgres://",
  "graph_admin",
  "s3cr3t-p",
  "db.internal",
  "graph_db",
  "graph_runs",
  "SENTINEL_PROVIDER_INTERNALS",
];

/** One HTTP contract row: a typed error code and the status it must answer. */
interface HttpContractRow {
  /** Unchanged machine-readable code. */
  code: string;
  /** HTTP status the class-carried mapping must answer. */
  status: number;
  /** Stable substring of the failure message (Decaf prefixes the message). */
  message: string;
}

/** Representative failure per required status, all resolvable through the engine facade. */
const ENGINE_MATRIX: readonly HttpContractRow[] = [
  { code: "GRAPH_INPUT_ERROR", status: 422, message: "invalid input" },
  { code: "GRAPH_NODE_NOT_FOUND", status: 404, message: "node missing" },
  {
    code: "GRAPH_RUN_IDEMPOTENCY_CONFLICT",
    status: 409,
    message: "idempotency conflict",
  },
  { code: "GRAPH_CREDENTIAL_MISSING", status: 401, message: "credential missing" },
  {
    code: "GRAPH_MASTRA_WORKFLOW_FORBIDDEN",
    status: 403,
    message: "workflow forbidden",
  },
  {
    code: "GRAPH_MASTRA_UNSUPPORTED_KIND",
    status: 501,
    message: "unsupported kind",
  },
  { code: "GRAPH_DAGSTER_RUN_FAILED", status: 502, message: "dagster run failed" },
  {
    code: "GRAPH_HTTP_REQUEST_FAILED",
    status: 503,
    message: "http request failed",
  },
];

/** Asserts the response body/text never carries the raw details sentinel. */
function expectNoDetailsLeak(body: unknown, text: string): void {
  const serialized = `${JSON.stringify(body)}\n${text}`;
  for (const token of SENSITIVE_TOKENS) {
    expect(serialized).not.toContain(token);
  }
}

/** Boots a stale-free engine controller whose catalogue listing always rejects. */
async function bootEngineStubApp(failure: unknown): Promise<INestApplication> {
  const capabilityStub = {
    isKnownEngine: jest.fn(() => true),
    manifestSnapshot: jest.fn(() => ({ engines: [], defaultEngineId: "local" })),
    descriptor: jest.fn(() => undefined),
    listWorkflows: jest.fn(async () => {
      throw failure;
    }),
    getWorkflow: jest.fn(async () => {
      throw failure;
    }),
  };

  const moduleRef = await Test.createTestingModule({
    controllers: [GraphEngineController],
    providers: [
      { provide: GraphEngineCapabilityService, useValue: capabilityStub },
      {
        provide: GRAPH_ENGINE_CAPABILITY_OPTIONS,
        useValue: { auth: "optional" },
      },
    ],
  }).compile();
  const app = moduleRef.createNestApplication();
  await app.init();
  return app;
}

/** Boots a run controller whose `getRun` always rejects. */
async function bootRunStubApp(failure: unknown): Promise<INestApplication> {
  const runServiceStub = {
    createRun: jest.fn(),
    getRun: jest.fn(async () => {
      throw failure;
    }),
    cancelRun: jest.fn(),
    listRunsByWorkflow: jest.fn(),
  };

  const workflowServiceStub = {
    assertAccess: jest.fn(async () => undefined),
    getDocument: jest.fn(),
    listWorkflows: jest.fn(),
  };

  const moduleRef = await Test.createTestingModule({
    controllers: [GraphRunController],
    providers: [
      { provide: GraphRunService, useValue: runServiceStub },
      { provide: GraphWorkflowService, useValue: workflowServiceStub },
      { provide: GRAPH_RUN_OPTIONS, useValue: { auth: "optional" } },
    ],
  }).compile();
  const app = moduleRef.createNestApplication();
  await app.init();
  return app;
}

/** Boots a workflow controller whose document read / list always rejects. */
async function bootWorkflowStubApp(
  failure: unknown
): Promise<INestApplication> {
  const workflowServiceStub = {
    saveDocument: jest.fn(),
    saveSnapshot: jest.fn(),
    getDocument: jest.fn(async () => {
      throw failure;
    }),
    listWorkflows: jest.fn(async () => {
      throw failure;
    }),
  };

  const moduleRef = await Test.createTestingModule({
    controllers: [GraphWorkflowController],
    providers: [
      { provide: GraphWorkflowService, useValue: workflowServiceStub },
      { provide: GRAPH_WORKFLOW_OPTIONS, useValue: { auth: "optional" } },
    ],
  }).compile();
  const app = moduleRef.createNestApplication();
  await app.init();
  return app;
}

/** Builds a typed error through the legacy constructor path. */
function typedFailure(code: string, message: string): GraphExecutionError {
  return new GraphExecutionError(message, code, SENSITIVE_DETAILS);
}

describe("Graph typed-error HTTP contract (SAA-2590)", () => {
  describe("engine facade: class-carried status + unchanged code + no details", () => {
    it.each(ENGINE_MATRIX.map((row) => [row.code, row] as const))(
      "%s answers %s with the unchanged code and no raw details",
      async (_code, row) => {
        const app = await bootEngineStubApp(
          typedFailure(row.code, row.message)
        );
        try {
          const res = await request(app.getHttpServer()).get(
            "/graph/engines/eng/workflows"
          );
          expect(res.status).toBe(row.status);
          expect((res.body as { code?: unknown }).code).toBe(row.code);
          expect(String((res.body as { message?: unknown }).message)).toContain(
            row.message
          );
          expectNoDetailsLeak(res.body, res.text);
        } finally {
          await app.close();
        }
      }
    );
  });

  describe("run controller: 409/404/422 use the class-carried status", () => {
    const RUN_MATRIX: readonly HttpContractRow[] = [
      { code: "GRAPH_RUN_CANCELLED", status: 409, message: "run cancelled" },
      { code: "GRAPH_NODE_NOT_FOUND", status: 404, message: "run missing" },
      { code: "GRAPH_INPUT_ERROR", status: 422, message: "bad run input" },
    ];

    it.each(RUN_MATRIX.map((row) => [row.code, row] as const))(
      "%s answers %s with the unchanged code and no raw details",
      async (_code, row) => {
        const app = await bootRunStubApp(typedFailure(row.code, row.message));
        try {
          const res = await request(app.getHttpServer()).get(
            "/graph/runs/run-1"
          );
          expect(res.status).toBe(row.status);
          expect((res.body as { code?: unknown }).code).toBe(row.code);
          expectNoDetailsLeak(res.body, res.text);
        } finally {
          await app.close();
        }
      }
    );
  });

  it("the 403 conflict family keeps the graph code while never leaking details", async () => {
    const app = await bootEngineStubApp(
      typedFailure("GRAPH_DAGSTER_RUN_WORKFLOW_MISMATCH", "workflow mismatch")
    );
    try {
      const res = await request(app.getHttpServer()).get(
        "/graph/engines/eng/workflows/wf-1"
      );
      expect(res.status).toBe(403);
      expect((res.body as { code?: unknown }).code).toBe(
        "GRAPH_DAGSTER_RUN_WORKFLOW_MISMATCH"
      );
      expectNoDetailsLeak(res.body, res.text);
    } finally {
      await app.close();
    }
  });

  describe("unregistered-code errors take the constant generic 500 (SAA-2607)", () => {
    const SENTINEL = "SENTINEL_UNREGISTERED_GRAPH_ERROR_INTERNALS";
    const UNREGISTERED_CODE = "GRAPH_UNREGISTERED_SENTINEL_CODE";

    const unregisteredFailure = (): GraphExecutionError =>
      new GraphExecutionError(SENTINEL, UNREGISTERED_CODE, {
        sentinel: SENTINEL,
        ...SENSITIVE_DETAILS,
      });

    /**
     * Asserts the constant generic `500` shape: Nest renders the mapper's
     * string fallback as `{ statusCode, message }`, and neither the raw
     * message, the unregistered code, nor any details token may leak.
     */
    function expectGenericInternalError(res: {
      status: number;
      body: unknown;
      text: string;
    }): void {
      expect(res.status).toBe(500);
      expect(res.body).toEqual({
        statusCode: 500,
        message: "Internal server error",
      });
      const serialized = `${JSON.stringify(res.body)}\n${res.text}`;
      expect(serialized).not.toContain(SENTINEL);
      expect(serialized).not.toContain(UNREGISTERED_CODE);
      for (const token of SENSITIVE_TOKENS) {
        expect(serialized).not.toContain(token);
      }
    }

    it("GraphRunController maps an unregistered code to the constant generic 500", async () => {
      const app = await bootRunStubApp(unregisteredFailure());
      try {
        const res = await request(app.getHttpServer()).get("/graph/runs/run-1");
        expectGenericInternalError(res);
      } finally {
        await app.close();
      }
    });

    it("GraphWorkflowController get maps an unregistered code to the constant generic 500", async () => {
      const app = await bootWorkflowStubApp(unregisteredFailure());
      try {
        const res = await request(app.getHttpServer()).get(
          "/graph/workflows/wf-1"
        );
        expectGenericInternalError(res);
      } finally {
        await app.close();
      }
    });

    it("GraphWorkflowController list maps an unregistered code to the constant generic 500", async () => {
      const app = await bootWorkflowStubApp(unregisteredFailure());
      try {
        const res = await request(app.getHttpServer()).get("/graph/workflows");
        expectGenericInternalError(res);
      } finally {
        await app.close();
      }
    });
  });
});
