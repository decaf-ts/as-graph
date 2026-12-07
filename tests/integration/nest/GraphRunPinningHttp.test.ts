/**
 * @module as-graph/tests/integration/nest/GraphRunPinningHttp
 * @summary HTTP pin/unpin surface for graph runs (SAA-2616 / P1-03, report 08
 * §4.3 item 5).
 * @description Boots the Nest graph host and drives the n8n-style data-pinning
 * routes end to end:
 *
 * - `POST /graph/runs/:runId/nodes/:nodeId/pin` pins the node's outputs from a
 *   completed run;
 * - the next run with the same inputs reuses the pin and skips the node
 *   (`status: "cached"`, `pinned: true`);
 * - `DELETE /graph/runs/:runId/nodes/:nodeId/pin` removes every pin for the
 *   node, so the next run executes it again;
 * - a pin for a node the plan does not contain fails closed with the typed
 *   `GRAPH_PINNING_ERROR` conflict; an unknown run is `404`.
 */
import { afterAll, beforeAll, describe, expect, it } from "@jest/globals";
import request from "supertest";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";

import { GraphExecutionModule } from "../../../src/nest/graph/GraphExecutionModule";
import { createGraphBackendHost } from "../../../src/nest/graph/GraphBackendHost";
import { document, edge, node, port } from "../../../src/workflows/builders";
import {
  resetGraphAdapters,
  resetGraphInjectables,
  resetGraphValueAdapter,
} from "../../unit/graph/engine-fixtures";
import { TestRequestContextModule } from "../../unit/nest/graphRunTestSupport";

jest.setTimeout(60000);

const PINNABLE = {
  enabled: true,
  strategy: "manual",
  includeDependencies: true,
} as const;

/** A one-node workflow whose only node is pinnable and echoes its input. */
const pinnedWorkflow = document({
  id: "http-run-pinning",
  name: "http-run-pinning",
  inputs: [port("seed")],
  outputs: [port("result")],
  nodes: [
    node(
      "stamp",
      "core.data.set",
      {
        includeOtherFields: true,
        assignments: [{ name: "hello", type: "string", value: "world" }],
      },
      { metadata: { pinnable: PINNABLE } }
    ),
  ],
  edges: [
    edge("e1", ["workflow", "seed"], ["node", "stamp", "value"]),
    edge("e2", ["node", "stamp", "result"], ["workflow", "result"]),
  ],
});

describe("graph run pinning HTTP surface", () => {
  let app: INestApplication;
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    resetGraphInjectables();
    resetGraphValueAdapter();
    resetGraphAdapters();
    const host = await createGraphBackendHost({
      variant: "local",
      base: {
        initAdapter: true,
        runs: {
          auth: "optional",
          allowAnonymousAccess: true,
          recoveryIntervalMs: 0,
        },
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

  async function settle(runId: string) {
    for (let i = 0; i < 200; i++) {
      const response = await api().get(`/graph/runs/${runId}`);
      expect(response.status).toBe(200);
      if (["succeeded", "failed", "cancelled"].includes(response.body.status)) {
        return response.body;
      }
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    throw new Error(`run '${runId}' did not settle`);
  }

  async function startRun(seed: number): Promise<string> {
    const created = await api()
      .post("/graph/runs")
      .send({ workflow: pinnedWorkflow, inputs: { seed } });
    expect(created.status).toBe(202);
    return created.body.runId as string;
  }

  it("pins a completed run's node, reuses it on the next run, and unpins it", async () => {
    const firstRunId = await startRun(1);
    const first = await settle(firstRunId);
    expect(first.status).toBe("succeeded");
    expect(first.result.nodeResults.stamp.status).toBe("succeeded");

    const pinned = await api()
      .post(`/graph/runs/${firstRunId}/nodes/stamp/pin`)
      .send({ includeDependencies: false });
    expect(pinned.status).toBe(200);
    expect(pinned.body).toEqual({
      runId: firstRunId,
      nodeId: "stamp",
      pinned: true,
    });

    const reusedRunId = await startRun(1);
    const reused = await settle(reusedRunId);
    expect(reused.status).toBe("succeeded");
    expect(reused.result.nodeResults.stamp.status).toBe("cached");
    expect(reused.result.nodeResults.stamp.pinned).toBe(true);
    expect(reused.result.nodeResults.stamp.fromCache).toBe(true);
    expect(reused.result.outputs.result).toEqual(first.result.outputs.result);

    const unpinned = await api()
      .delete(`/graph/runs/${reusedRunId}/nodes/stamp/pin`)
      .send({});
    expect(unpinned.status).toBe(200);
    expect(unpinned.body).toMatchObject({
      runId: reusedRunId,
      nodeId: "stamp",
      pinned: false,
    });
    expect(unpinned.body.removed).toBeGreaterThanOrEqual(1);

    const afterRunId = await startRun(1);
    const after = await settle(afterRunId);
    expect(after.result.nodeResults.stamp.status).toBe("succeeded");
    expect(after.result.nodeResults.stamp.fromCache).not.toBe(true);
  });

  it("returns the typed pinning conflict for a node the plan does not contain", async () => {
    const runId = await startRun(2);
    await settle(runId);

    const response = await api()
      .post(`/graph/runs/${runId}/nodes/missing/pin`)
      .send({});

    expect(response.status).toBe(409);
    expect(response.body.code).toBe("GRAPH_PINNING_ERROR");
  });

  it("returns 404 when pinning against an unknown run", async () => {
    const unknown = "no-such-run";
    const pinned = await api()
      .post(`/graph/runs/${unknown}/nodes/stamp/pin`)
      .send({});
    expect(pinned.status).toBe(404);

    const unpinned = await api()
      .delete(`/graph/runs/${unknown}/nodes/stamp/pin`)
      .send({});
    expect(unpinned.status).toBe(404);
  });
});
