/**
 * @module as-graph/tests/integration/nest/GraphAuthSignature.guard
 * @summary SAA-2971 F-1 regression: a forged or `alg:none` JWT is rejected
 * (`401`) by every graph data-controller route, even though the token still
 * decodes, and a correctly signed token for a real user is admitted.
 * @description Boots the real {@link GraphExecutionModule} with the real
 * `KeycloakNamespaceAuthHandler` and a *verifying* `JwtService` (HS256 secret,
 * no decode-only escape hatch). The F-1 vulnerability was that
 * `AuthMiddleware.prime` bound the decode-only parse before signature
 * verification, so a forged token resolved a workflow owner and passed the
 * `requireAuthenticatedContext` gate. This suite pins the fix:
 * - a structurally valid token with a bad HMAC signature claims a victim and is
 *   `401` on every run/workflow/engine/catalogue data route;
 * - an `alg:none` token is `401` on the same routes;
 * - a correctly signed token for a real user succeeds where the route's own
 *   preconditions allow (a seeded workflow and a minimal valid run);
 * - a failed prime leaves the request context with no owner, strict or not;
 * - structurally, every `@Public()` graph data controller guards with
 *   `requireVerified: true`, and `GraphHealthController` is the only exempt one.
 */
import { createHmac } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

import { jest, describe, beforeAll, afterAll, it, expect } from "@jest/globals";
import request from "supertest";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";

import { Context, service } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import { RamTransformer } from "@decaf-ts/for-http/server";
import { JwtService } from "@decaf-ts/crypto/integration/services/jwt";
// `@decaf-ts/integrations/nest` MUST load before `@decaf-ts/for-nest`: the
// Keycloak handler's `@service("jwt")` property must stay on the Decaf
// injectable registry (resolved by the booted real `JwtService`), not become a
// Nest provider request for an unresolvable `"jwt"` token.
import { KeycloakNamespaceAuthHandler } from "@decaf-ts/integrations/nest";
import { DecafModule } from "@decaf-ts/for-nest";

import { GraphExecutionModule } from "../../../src/nest/graph";
import { GraphRunService } from "../../../src";
import { graphWorkflowOwnerOf } from "../../../src/engine/services/GraphWorkflowService";
import { linearDocument } from "../../unit/graph/engine-fixtures";

jest.setTimeout(60000);

const AUTH_HEADER = "authorization";
const SECRET = "saa-2971-f1-regression-secret-at-least-32-bytes";
const FORGED_SECRET = "attacker-controlled-secret-not-the-real-one";
const USER_EMAIL = "alice@example.test";
const USERNAME = "alice";
const REALM = "test-realm";

/**
 * Registers the real {@link JwtService} under the `"jwt"` injectable key the
 * Keycloak handler resolves, with HS256 signature verification enabled by a
 * secret and **no** decode-only escape hatch.
 */
@service("jwt")
class RealJwtService extends JwtService {}

interface Claims {
  iss: string;
  preferred_username: string;
  email: string;
  aud: string;
  realm_access: { roles: string[] };
  resource_access: Record<string, never>;
}

function claimsFor(email = USER_EMAIL, username = USERNAME): Claims {
  return {
    iss: `https://auth.example.com/realms/${REALM}`,
    preferred_username: username,
    email,
    aud: "decaf-test-client",
    realm_access: { roles: ["user"] },
    resource_access: {},
  };
}

function b64url(value: string | Buffer): string {
  return Buffer.from(value).toString("base64url");
}

/** Builds a structurally valid HS256 JWT signed with the given secret. */
function buildHs256Token(payload: object, secret: string): string {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64url(
    JSON.stringify({ ...payload, iat: now, exp: now + 3600 })
  );
  const signature = createHmac("sha256", secret)
    .update(`${header}.${body}`)
    .digest("base64url");
  return `${header}.${body}.${signature}`;
}

/** Builds an unsigned `alg:none` JWT. */
function buildAlgNoneToken(payload: object): string {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "none", typ: "JWT" }));
  const body = b64url(
    JSON.stringify({ ...payload, iat: now, exp: now + 3600 })
  );
  return `${header}.${body}.`;
}

type HttpMethod = "get" | "post" | "put" | "delete";

interface GraphRoute {
  controller: string;
  label: string;
  method: HttpMethod;
  path: string;
  body?: unknown;
}

const ROUTES: GraphRoute[] = [
  {
    controller: "GraphRunController",
    label: "run create",
    method: "post",
    path: "/graph/runs",
    body: { workflow: linearDocument(), inputs: { a: 1, b: 2 } },
  },
  {
    controller: "GraphRunController",
    label: "run read",
    method: "get",
    path: "/graph/runs/forged-run",
  },
  {
    controller: "GraphRunController",
    label: "run cancel",
    method: "delete",
    path: "/graph/runs/forged-run",
  },
  {
    controller: "GraphRunController",
    label: "run SSE",
    method: "get",
    path: "/graph/runs/forged-run/events",
  },
  {
    controller: "GraphWorkflowController",
    label: "workflow save",
    method: "put",
    path: "/graph/workflows/forged-wf",
    body: { ...linearDocument(), id: "forged-wf", name: "forged-wf" },
  },
  {
    controller: "GraphWorkflowController",
    label: "workflow list",
    method: "get",
    path: "/graph/workflows",
  },
  {
    controller: "GraphWorkflowController",
    label: "workflow read",
    method: "get",
    path: "/graph/workflows/forged-wf",
  },
  {
    controller: "GraphWorkflowController",
    label: "workflow validate",
    method: "post",
    path: "/graph/workflows/validate",
    body: linearDocument(),
  },
  {
    controller: "GraphEngineController",
    label: "engine list",
    method: "get",
    path: "/graph/engines",
  },
  {
    controller: "GraphEngineController",
    label: "engine read",
    method: "get",
    path: "/graph/engines/local",
  },
  {
    controller: "GraphEngineController",
    label: "engine workflows",
    method: "get",
    path: "/graph/engines/local/workflows",
  },
  {
    controller: "GraphNodeCatalogueController",
    label: "catalogue node-types",
    method: "get",
    path: "/graph/node-types",
  },
  {
    controller: "GraphNodeCatalogueController",
    label: "catalogue resolve",
    method: "post",
    path: "/graph/node-types/math.add/resolve",
    body: {},
  },
  {
    controller: "GraphNodeCatalogueController",
    label: "catalogue methods",
    method: "post",
    path: "/graph/node-types/math.add/methods/some-method",
    body: {},
  },
];

const DATA_CONTROLLERS = [
  "GraphRunController",
  "GraphWorkflowController",
  "GraphEngineController",
  "GraphNodeCatalogueController",
];

function send(
  app: INestApplication,
  route: GraphRoute,
  token?: string
): request.Test {
  const api = request(app.getHttpServer());
  let req = api[route.method](route.path);
  if (token !== undefined) req = req.set(AUTH_HEADER, `Bearer ${token}`);
  if (route.body !== undefined) req = req.send(route.body as object);
  return req;
}

describe("Graph auth signature guard (SAA-2971 F-1)", () => {
  let app: INestApplication;
  let runService: GraphRunService;
  let jwt: RealJwtService;
  let validToken: string;
  let forgedToken: string;
  let algNoneToken: string;

  beforeAll(async () => {
    jwt = new RealJwtService();
    await jwt.boot({ secret: SECRET });
    ({ access_token: validToken } = await jwt.createAuthJwt(claimsFor()));
    forgedToken = buildHs256Token(
      claimsFor("victim@example.com", "victim"),
      FORGED_SECRET
    );
    algNoneToken = buildAlgNoneToken(claimsFor("victim@example.com", "victim"));

    const moduleRef = await Test.createTestingModule({
      imports: [
        GraphExecutionModule.forRoot({
          initAdapter: false,
          authHandler: KeycloakNamespaceAuthHandler as never,
          runs: { auth: "required" },
          workflows: { auth: "required" },
          engines: { auth: "required" },
          catalogue: { auth: "required" },
        }),
        await DecafModule.forRootAsync({
          conf: [[RamAdapter, { user: "root" }, new RamTransformer()]],
          autoControllers: false,
        }),
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();
    await app.listen(0);
    runService = moduleRef.get(GraphRunService);
  }, 30000);

  afterAll(async () => {
    try {
      await app.close();
    } catch {
      // app may already be closed
    }
  }, 30000);

  it("1. the shared route table is non-empty and covers all four graph data controllers", () => {
    expect(ROUTES.length).toBeGreaterThan(0);
    expect(new Set(ROUTES.map((route) => route.controller))).toEqual(
      new Set(DATA_CONTROLLERS)
    );
  });

  it("2. a forged HS256 token claiming a victim gets 401 from every graph data route", async () => {
    for (const route of ROUTES) {
      const res = await send(app, route, forgedToken);
      expect([route.label, res.status]).toEqual([route.label, 401]);
    }
  });

  it("3. an alg:none token gets 401 from every graph data route", async () => {
    for (const route of ROUTES) {
      const res = await send(app, route, algNoneToken);
      expect([route.label, res.status]).toEqual([route.label, 401]);
    }
  });

  it("4. a failed prime leaves the request context with no owner (strict or not)", async () => {
    const handler = new KeycloakNamespaceAuthHandler();
    const ctx = new Context();

    await expect(
      handler.prime(
        {
          headers: { [AUTH_HEADER]: `Bearer ${forgedToken}` },
          path: "/graph/runs",
          method: "POST",
        },
        ctx
      )
    ).rejects.toThrow();

    expect(graphWorkflowOwnerOf(ctx)).toBeUndefined();
    expect(
      graphWorkflowOwnerOf(ctx, { requireVerified: true })
    ).toBeUndefined();
  });

  it("5. a correctly signed token succeeds where route preconditions allow", async () => {
    const workflowId = "signed-workflow";
    const document = { ...linearDocument(), id: workflowId, name: workflowId };

    const save = await send(
      app,
      {
        controller: "GraphWorkflowController",
        label: "workflow save",
        method: "put",
        path: `/graph/workflows/${workflowId}`,
        body: document,
      },
      validToken
    );
    expect([200, 201]).toContain(save.status);

    const list = await send(
      app,
      {
        controller: "GraphWorkflowController",
        label: "workflow list",
        method: "get",
        path: "/graph/workflows",
      },
      validToken
    );
    expect(list.status).toBe(200);
    expect(
      (list.body as Array<{ workflowId: string }>).some(
        (row) => row.workflowId === workflowId
      )
    ).toBe(true);

    const read = await send(
      app,
      {
        controller: "GraphWorkflowController",
        label: "workflow read",
        method: "get",
        path: `/graph/workflows/${workflowId}`,
      },
      validToken
    );
    expect(read.status).toBe(200);
    expect((read.body as { id: string }).id).toBe(workflowId);

    const validate = await send(
      app,
      {
        controller: "GraphWorkflowController",
        label: "workflow validate",
        method: "post",
        path: "/graph/workflows/validate",
        body: document,
      },
      validToken
    );
    expect([200, 201]).toContain(validate.status);

    const create = await send(
      app,
      {
        controller: "GraphRunController",
        label: "run create",
        method: "post",
        path: "/graph/runs",
        body: { workflow: document, inputs: { a: 3, b: 4 } },
      },
      validToken
    );
    expect(create.status).toBe(202);
    const runId = (create.body as { runId: string }).runId;
    expect(runId).toBeTruthy();
    await runService.waitForRun(runId, USER_EMAIL);

    const runRead = await send(
      app,
      {
        controller: "GraphRunController",
        label: "run read",
        method: "get",
        path: `/graph/runs/${runId}`,
      },
      validToken
    );
    expect(runRead.status).toBe(200);

    const events = await send(
      app,
      {
        controller: "GraphRunController",
        label: "run SSE",
        method: "get",
        path: `/graph/runs/${runId}/events`,
      },
      validToken
    ).timeout({ response: 10000, deadline: 20000 });
    expect(events.status).toBe(200);

    const cancel = await send(
      app,
      {
        controller: "GraphRunController",
        label: "run cancel",
        method: "delete",
        path: `/graph/runs/${runId}`,
      },
      validToken
    );
    expect(cancel.status).toBe(200);

    const engines = await send(
      app,
      {
        controller: "GraphEngineController",
        label: "engine list",
        method: "get",
        path: "/graph/engines",
      },
      validToken
    );
    expect(engines.status).toBe(200);
    const manifest = engines.body as {
      engines: Array<{ engineId: string }>;
      defaultEngineId: string;
    };
    expect(manifest.engines.length).toBeGreaterThan(0);
    const engineId = manifest.defaultEngineId ?? manifest.engines[0].engineId;

    const engineRead = await send(
      app,
      {
        controller: "GraphEngineController",
        label: "engine read",
        method: "get",
        path: `/graph/engines/${engineId}`,
      },
      validToken
    );
    expect(engineRead.status).toBe(200);

    const engineWorkflows = await send(
      app,
      {
        controller: "GraphEngineController",
        label: "engine workflows",
        method: "get",
        path: `/graph/engines/${engineId}/workflows`,
      },
      validToken
    );
    expect(engineWorkflows.status).not.toBe(401);

    const nodeTypes = await send(
      app,
      {
        controller: "GraphNodeCatalogueController",
        label: "catalogue node-types",
        method: "get",
        path: "/graph/node-types",
      },
      validToken
    );
    expect(nodeTypes.status).toBe(200);
    const kinds = nodeTypes.body as Array<{ kind: string }>;
    expect(kinds.length).toBeGreaterThan(0);
    const kind = kinds[0].kind;

    const resolve = await send(
      app,
      {
        controller: "GraphNodeCatalogueController",
        label: "catalogue resolve",
        method: "post",
        path: `/graph/node-types/${kind}/resolve`,
        body: {},
      },
      validToken
    );
    expect(resolve.status).not.toBe(401);

    const methods = await send(
      app,
      {
        controller: "GraphNodeCatalogueController",
        label: "catalogue methods",
        method: "post",
        path: `/graph/node-types/${kind}/methods/any-method`,
        body: {},
      },
      validToken
    );
    expect(methods.status).not.toBe(401);
  });
});

describe("Graph data controllers structurally guard on verified auth", () => {
  const controllerDir = resolve(__dirname, "../../../src/nest/graph");

  const stripComments = (source: string): string =>
    source
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/[^\n]*/g, "");

  it("every @Public graph controller is a known data controller except the allowlisted health controller", () => {
    const files = readdirSync(controllerDir).filter((file) =>
      file.endsWith("Controller.ts")
    );
    const publicGraphControllers: string[] = [];
    for (const file of files) {
      const source = readFileSync(join(controllerDir, file), "utf8");
      if (/@Public\(\)/.test(source) && /@Controller\("graph/.test(source)) {
        publicGraphControllers.push(file.replace(/\.ts$/, ""));
      }
    }

    expect(new Set(publicGraphControllers)).toEqual(
      new Set([...DATA_CONTROLLERS, "GraphHealthController"])
    );
    expect(
      publicGraphControllers.filter(
        (name) => ![...DATA_CONTROLLERS, "GraphHealthController"].includes(name)
      )
    ).toEqual([]);
  });

  it("each data controller calls the verified-auth guard (requireVerified: true)", () => {
    for (const name of DATA_CONTROLLERS) {
      const source = stripComments(
        readFileSync(join(controllerDir, `${name}.ts`), "utf8")
      );
      expect([name, /graphWorkflowOwnerOf\s*\(/.test(source)]).toEqual([
        name,
        true,
      ]);
      expect([name, /requireVerified\s*:\s*true/.test(source)]).toEqual([
        name,
        true,
      ]);
    }
  });

  it("GraphHealthController is the only public/exempt controller with no verified guard", () => {
    const source = stripComments(
      readFileSync(join(controllerDir, "GraphHealthController.ts"), "utf8")
    );
    expect(/@Public\(\)/.test(source)).toBe(true);
    expect(/graphWorkflowOwnerOf\s*\(/.test(source)).toBe(false);
    expect(/requireVerified\s*:\s*true/.test(source)).toBe(false);
  });
});
