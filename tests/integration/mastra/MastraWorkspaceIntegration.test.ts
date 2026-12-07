/**
 * @module as-graph/tests/integration/mastra/MastraWorkspaceIntegration
 * @summary P2-01 integration coverage for the first-class agent workspace:
 * the built-in agent factory resolves a `core.agent.workspace` node wired onto
 * an agent's `workspace` zone into a live `@mastra/core` `Workspace` by default,
 * fails closed when more than one workspace is wired, and a declarative document
 * that connects the workspace node to the agent's workspace port validates and
 * compiles.
 * @description Workspace base paths point at a per-test temp dir. The factory
 * uses the default resolver (the production `MastraWorkspaceService`); only the
 * model is scripted, since no LLM call is made.
 */
import { describe, it, expect, beforeAll, afterAll } from "@jest/globals";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Workspace } from "@mastra/core/workspace";

import {
  connectedMastraZoneWiringOf,
  createMastraGraphAgentFactory,
} from "../../../src/mastra/MastraAgentZones";
import { AgentWorkspaceNode, AgentNode } from "../../../src/mastra/nodes";
import { createMastraNodeStepHandlers } from "../../../src/mastra/nodes";
import { MastraWorkflowCompiler } from "../../../src/mastra/MastraWorkflowCompiler";
import { MastraGraphExecutionBackend } from "../../../src/mastra/MastraGraphExecutionBackend";
import { GraphWorkflowDocumentValidator } from "../../../src/engine/validation/GraphWorkflowDocumentValidator";
import { registerBuiltInGraphNodes } from "../../../src/engine/catalog/GraphBuiltInRegistrations";
import { GraphExecutionBackendRegistry } from "../../../src/engine/execution/GraphExecutionBackendRegistry";
import { GraphNodeExecutorRegistry } from "../../../src/engine/registry/GraphNodeExecutorRegistry";
import { GraphWorkflowDocumentBuilder } from "../../../src/shared/graph";
import {
  GraphExecutionEventType,
  GraphExecutionStatus,
} from "../../../src/shared/graph/constants";
import { GraphWorkspaceService } from "../../../src/engine/workspaces";
import { createRamGraphAdapter } from "../../../src/ram";
import { document, edge, node, port } from "../../../src/workflows/builders";
import {
  bootEngine,
  freshCatalogue,
} from "../../unit/graph/engine-fixtures";

const MODEL_ADAPTER = { provider: "scripted", modelId: "scripted-model" };
const UNSUPPORTED = "GRAPH_MASTRA_AGENT_ZONE_UNSUPPORTED";
const SECRET_REF = "secret://workspace/api-key";
const SENTINEL_VALUE = "sentinel-secret-value-do-not-leak";
let basePath: string;

beforeAll(async () => {
  basePath = await mkdtemp(join(tmpdir(), "as-graph-workspace-it-"));
});

afterAll(async () => {
  GraphExecutionBackendRegistry.clear();
  await rm(basePath, { recursive: true, force: true });
});

function agentDocument(
  id: string,
  workspaces: string[]
): ReturnType<typeof document> {
  return document({
    id,
    name: id,
    nodes: [
      node("agent", "core.agent", {
        name: "workspace-agent",
        modelAdapter: MODEL_ADAPTER,
      }),
      ...workspaces.map((workspaceId) =>
        node(workspaceId, "core.agent.workspace", {
          name: `${workspaceId}-workspace`,
          basePath,
          workingDirectory: basePath,
        })
      ),
    ],
    edges: workspaces.map((workspaceId, index) =>
      edge(
        `c${index}`,
        ["node", workspaceId, "workspace"],
        ["node", "agent", "workspace"],
        "connection"
      )
    ),
  });
}

describe("Mastra agent factory — default workspace resolution (P2-01)", () => {
  it("resolves a wired core.agent.workspace node into a live workspace", async () => {
    const source = agentDocument("workspace-driver", ["ws"]);
    const agentNode = source.nodes.find((entry) => entry.id === "agent")!;
    const wiring = connectedMastraZoneWiringOf(source, agentNode);

    expect(wiring.workspace).toHaveLength(1);
    expect(wiring.workspace[0]).toMatchObject({
      nodeId: "ws",
      kind: "core.agent.workspace",
    });

    const agent = (await createMastraGraphAgentFactory({
      resolveModel: () => ({ scripted: true }),
    })(MODEL_ADAPTER, agentNode, undefined, wiring)) as {
      getWorkspace: () => Promise<Workspace | undefined>;
    };

    const workspace = await agent.getWorkspace();
    expect(workspace).toBeDefined();
    expect(workspace!.status).toBe("ready");
    expect(workspace!.name).toBe("ws-workspace");
    expect((workspace!.filesystem as { provider?: string }).provider).toBe(
      "local"
    );
    expect(
      (workspace!.filesystem as { basePath?: string }).basePath
    ).toBeDefined();
    // F4: the built workspace carries a defined sandbox isolation by default.
    expect((workspace!.sandbox as { isolation?: string }).isolation).toBeDefined();
    await workspace!.destroy();
  }, 60_000);

  it("fails closed when more than one workspace node is wired onto the zone", async () => {
    const source = agentDocument("workspace-driver-multiple", ["ws-a", "ws-b"]);
    const agentNode = source.nodes.find((entry) => entry.id === "agent")!;
    const wiring = connectedMastraZoneWiringOf(source, agentNode);
    expect(wiring.workspace).toHaveLength(2);

    await expect(
      createMastraGraphAgentFactory({
        resolveModel: () => ({ scripted: true }),
      })(MODEL_ADAPTER, agentNode, undefined, wiring)
    ).rejects.toMatchObject({
      graphCode: UNSUPPORTED,
      details: { zone: "workspace" },
    });
  }, 60_000);
});

describe("Mastra declarative workspace document (P2-01)", () => {
  async function catalogue() {
    const built = freshCatalogue();
    await registerBuiltInGraphNodes(built);
    for (const registration of new MastraGraphExecutionBackend().nodeRegistrations()) {
      await built.register(registration);
    }
    return built;
  }

  it("validates and compiles a document that connects the workspace node to the agent workspace port", async () => {
    const builder = new GraphWorkflowDocumentBuilder(
      "workspace-builder",
      "Workspace Builder"
    );
    builder.addDerivedNode(AgentNode as never, { id: "agent" });
    builder.getNode("agent")!.parameters = {
      name: "builder-agent",
      prompt: "Do the thing",
      modelAdapter: MODEL_ADAPTER as never,
    };
    builder.addDerivedNode(AgentWorkspaceNode as never, { id: "ws" });
    builder.getNode("ws")!.parameters = {
      name: "builder-workspace",
      basePath,
    } as never;
    builder.addEdge({
      id: "workspace-edge",
      type: "connection",
      source: { scope: "node", nodeId: "ws", port: "workspace" },
      target: { scope: "node", nodeId: "agent", port: "workspace" },
    });

    // The builder's own structural gate runs in `build()`.
    const built = builder.build();
    expect(built.nodes.map((entry) => entry.kind).sort()).toEqual([
      "core.agent",
      "core.agent.workspace",
    ]);
    expect(built.edges).toEqual([
      expect.objectContaining({
        id: "workspace-edge",
        type: "connection",
        source: { scope: "node", nodeId: "ws", port: "workspace" },
        target: { scope: "node", nodeId: "agent", port: "workspace" },
      }),
    ]);

    // The full nine-stage gate over the built-in + Mastra catalogue accepts it.
    const validator = new GraphWorkflowDocumentValidator({
      catalogue: await catalogue(),
    });
    const validation = await validator.validate(built);
    expect(validation.valid).toBe(true);
    expect(validation.issues).toEqual([]);

    // And it compiles to a Mastra workflow with one step per node.
    const compiled = new MastraWorkflowCompiler({
      stepHandlers: createMastraNodeStepHandlers(),
    }).compile(built);
    expect([...compiled.steps.keys()].sort()).toEqual(["agent", "ws"]);
  }, 60_000);
});

describe("Workspace secret boundary — end-to-end (F1, SAA-2677)", () => {
  it("never leaks a resolved secret into the descriptor, a NODE_COMPLETED payload, or the persisted row", async () => {
    const backend = new MastraGraphExecutionBackend();
    const catalogue = freshCatalogue();
    await registerBuiltInGraphNodes(catalogue);
    for (const registration of backend.nodeRegistrations()) {
      await catalogue.register(registration);
    }
    await backend.initialize({ mastra: {} });
    const engine = await bootEngine({
      registry: new GraphNodeExecutorRegistry(catalogue),
      catalogue,
      backend,
    });

    const source = document({
      id: "workspace-secret-e2e",
      name: "workspace-secret-e2e",
      inputs: [],
      outputs: [port("result")],
      nodes: [
        node("ws", "core.agent.workspace", {
          name: "secret-ws",
          basePath,
          envRefs: { WORKSPACE_REGION: SECRET_REF },
        }),
      ],
      edges: [edge("e1", ["node", "ws", "resource"], ["workflow", "result"])],
    });

    const run = await engine.execute(source, {}, { runId: "saa-2677-f1-e2e" });
    expect(run.status).toBe(GraphExecutionStatus.SUCCEEDED);

    const completed = run.events.find(
      (event) =>
        event.type === GraphExecutionEventType.NODE_COMPLETED &&
        event.nodeId === "ws"
    );
    expect(completed).toBeDefined();
    const payload = JSON.stringify(completed!.payload);
    expect(payload).not.toContain(SENTINEL_VALUE);
    expect(payload).not.toContain(SECRET_REF);
    expect(payload).toContain("envKeys");

    const adapter = await createRamGraphAdapter("saa-2677-f1-e2e");
    const service = new GraphWorkspaceService({ adapter });
    const row = await service.createWorkspace({
      name: "secret-ws",
      filesystem: { basePath },
      sandbox: {
        workingDirectory: basePath,
        isolation: "none",
        envRefs: { WORKSPACE_REGION: SECRET_REF },
      },
    });
    const persisted = JSON.stringify(row.sandbox);
    expect(persisted).not.toContain(SENTINEL_VALUE);
    expect((row.sandbox as Record<string, unknown>).env).toBeUndefined();
    expect((row.sandbox as Record<string, unknown>).envRefs).toEqual({
      WORKSPACE_REGION: SECRET_REF,
    });
  }, 60_000);
});

describe("Workspace lifecycle in the agent factory (F6, SAA-2677)", () => {
  it("destroys the resolved workspace when the built agent is disposed", async () => {
    const source = agentDocument("workspace-lifecycle", ["ws"]);
    const agentNode = source.nodes.find((entry) => entry.id === "agent")!;
    const wiring = connectedMastraZoneWiringOf(source, agentNode);

    const agent = (await createMastraGraphAgentFactory({
      resolveModel: () => ({ scripted: true }),
    })(MODEL_ADAPTER, agentNode, undefined, wiring)) as {
      getWorkspace: () => Promise<Workspace | undefined>;
      dispose: () => Promise<void>;
    };

    const descriptor = Object.getOwnPropertyDescriptor(agent, "dispose");
    expect(descriptor?.enumerable).toBe(false);

    const workspace = await agent.getWorkspace();
    expect(workspace).toBeDefined();
    expect(workspace!.status).toBe("ready");
    await agent.dispose();
    expect(workspace!.status).toBe("destroyed");
  }, 60_000);
});

describe("Workspace + sandbox collision in the agent factory (F8, SAA-2677)", () => {
  it("fails closed when both a workspace and a sandbox are wired", async () => {
    const source = document({
      id: "workspace-and-sandbox",
      name: "workspace-and-sandbox",
      outputs: [port("answer")],
      nodes: [
        node("agent", "core.agent", {
          name: "collision-agent",
          modelAdapter: MODEL_ADAPTER,
        }),
        node("ws", "core.agent.workspace", {
          name: "collision-workspace",
          basePath,
        }),
        node("box", "core.agent.sandbox", { isolation: "none" }),
      ],
      edges: [
        edge(
          "c1",
          ["node", "ws", "workspace"],
          ["node", "agent", "workspace"],
          "connection"
        ),
        edge(
          "c2",
          ["node", "box", "sandbox"],
          ["node", "agent", "sandbox"],
          "connection"
        ),
      ],
    });
    const agentNode = source.nodes.find((entry) => entry.id === "agent")!;
    const wiring = connectedMastraZoneWiringOf(source, agentNode);
    expect(wiring.workspace).toHaveLength(1);
    expect(wiring.sandbox).toHaveLength(1);

    await expect(
      createMastraGraphAgentFactory({
        resolveModel: () => ({ scripted: true }),
      })(MODEL_ADAPTER, agentNode, undefined, wiring)
    ).rejects.toMatchObject({
      graphCode: UNSUPPORTED,
      details: { zone: "workspace" },
    });
  }, 60_000);
});
