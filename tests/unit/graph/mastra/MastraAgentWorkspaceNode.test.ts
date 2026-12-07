/**
 * @module as-graph/tests/unit/graph/mastra/MastraAgentWorkspaceNode
 * @summary Unit coverage for the P2-01 `core.agent.workspace` node:
 * `AgentWorkspaceNode` publishes a compiled manifest (Agent category, `resource`
 * output, `workspace` connection port), resolves its authored fields into a
 * JSON-safe `mastra.workspace` resource descriptor, fails closed on an invalid
 * configuration, and delegates to an injected run-scoped workspace runtime.
 */
import { describe, it, expect } from "@jest/globals";
import { graphNodeManifest } from "../../../../src/shared/graph";
import { isGraphJsonSafeValue } from "../../../../src/shared/graph";
import {
  AgentWorkspaceNode,
  MASTRA_AGENT_WORKSPACE_KIND,
  MASTRA_AGENT_WORKSPACE_ZONE,
} from "../../../../src/mastra/nodes";
import { GraphInputError } from "../../../../src/engine/errors/GraphInputError";
import {
  graphWorkspaceConfigFromParameters,
  type GraphWorkspaceResourceDescriptor,
} from "../../../../src/engine/workspaces";
import { executeNode, nodeExecutionRequest } from "../engine-fixtures";
import { buildNodeContext } from "../nodes/node-test-utils";

describe("AgentWorkspaceNode manifest (P2-01)", () => {
  it("compiles to the canonical kind, Agent category, resource output and workspace connection", () => {
    const manifest = graphNodeManifest(AgentWorkspaceNode);
    expect(manifest.kind).toBe(MASTRA_AGENT_WORKSPACE_KIND);
    expect(manifest.kind).toBe("core.agent.workspace");
    expect(manifest.display.category).toBe("Agent");
    expect(manifest.outputs.map((port) => port.id)).toEqual(["resource"]);

    const connections = manifest.connections ?? [];
    expect(connections.map((port) => port.id)).toEqual(["workspace"]);
    expect(connections[0].category).toBe(MASTRA_AGENT_WORKSPACE_ZONE);
    expect(connections[0].category).toBe("workspace");

    expect(manifest.inputs.map((port) => port.id)).toEqual(
      expect.arrayContaining([
        "workspaceId",
        "name",
        "description",
        "basePath",
        "contained",
        "readOnly",
        "allowedPaths",
        "workingDirectory",
        "isolation",
        "timeoutMs",
        "envRefs",
        "metadata",
      ])
    );
    // F1: raw env values are never an authorable input; only secret refs are.
    expect(manifest.inputs.map((port) => port.id)).not.toContain("env");
  });

  it("is JSON-safe and round-trips through JSON", () => {
    const manifest = graphNodeManifest(AgentWorkspaceNode);
    expect(isGraphJsonSafeValue(manifest)).toBe(true);
    expect(JSON.parse(JSON.stringify(manifest))).toEqual(manifest);
  });
});

describe("AgentWorkspaceNode.execute (P2-01)", () => {
  it("emits a JSON-safe mastra.workspace descriptor built from the authored fields", async () => {
    const request = nodeExecutionRequest(
      {},
      {
        nodeId: "workspace-node",
        kind: MASTRA_AGENT_WORKSPACE_KIND,
        parameters: {
          name: "agent-workspace",
          description: "unit descriptor",
          basePath: "/tmp/as-graph-agent-workspace",
          contained: true,
          readOnly: true,
          allowedPaths: ["shared"],
          workingDirectory: "/tmp/as-graph-agent-workspace",
          isolation: "none",
          timeoutMs: 2500,
          envRefs: {
            NODE_ENV: "secret://workspace/node-env",
            ZED_TOKEN: "secret://workspace/zed",
          },
          metadata: { graph: true, owner: "tester" },
        },
      }
    );

    const result = await executeNode(
      AgentWorkspaceNode,
      request,
      buildNodeContext(MASTRA_AGENT_WORKSPACE_KIND)
    );
    const resource = result.resource as GraphWorkspaceResourceDescriptor;

    expect(resource).toEqual({
      type: "mastra.workspace",
      name: "agent-workspace",
      description: "unit descriptor",
      filesystem: {
        provider: "local",
        basePath: "/tmp/as-graph-agent-workspace",
        contained: true,
        readOnly: true,
        allowedPaths: ["shared"],
      },
      sandbox: {
        provider: "local",
        workingDirectory: "/tmp/as-graph-agent-workspace",
        isolation: "none",
        timeoutMs: 2500,
        // F1: the descriptor carries the sorted variable NAMES only.
        envKeys: ["NODE_ENV", "ZED_TOKEN"],
      },
      metadata: { graph: true, owner: "tester" },
    });
    // No secret reference or resolved value crosses the event boundary.
    const serialized = JSON.stringify(resource);
    expect(serialized).not.toContain("secret://workspace/node-env");
    expect(serialized).not.toContain("secret://workspace/zed");
    expect((resource.sandbox as Record<string, unknown>).env).toBeUndefined();
    expect(
      (resource.sandbox as Record<string, unknown>).envRefs
    ).toBeUndefined();
    // The descriptor is the document/event boundary value: JSON-safe, no live
    // Mastra instance leaks through.
    expect(isGraphJsonSafeValue(resource)).toBe(true);
    expect(JSON.parse(JSON.stringify(resource))).toEqual(resource);
  });

  it("defaults the workspace name to the node id", async () => {
    const request = nodeExecutionRequest(
      {},
      {
        nodeId: "unnamed-workspace",
        kind: MASTRA_AGENT_WORKSPACE_KIND,
        parameters: { basePath: "/tmp/as-graph-unnamed" },
      }
    );
    const result = await executeNode(
      AgentWorkspaceNode,
      request,
      buildNodeContext(MASTRA_AGENT_WORKSPACE_KIND)
    );
    expect((result.resource as GraphWorkspaceResourceDescriptor).name).toBe(
      "unnamed-workspace"
    );
  });

  it("fails closed on an invalid authored configuration", async () => {
    const request = nodeExecutionRequest(
      {},
      {
        nodeId: "bad-workspace",
        kind: MASTRA_AGENT_WORKSPACE_KIND,
        parameters: { isolation: "docker" },
      }
    );
    await expect(
      executeNode(
        AgentWorkspaceNode,
        request,
        buildNodeContext(MASTRA_AGENT_WORKSPACE_KIND)
      )
    ).rejects.toBeInstanceOf(GraphInputError);
  });

  it("rejects raw sandbox env values in authored parameters (F1)", () => {
    // The node exposes no raw `env` input; the parameter mapping rejects one if
    // a host still supplies it directly.
    expect(() =>
      graphWorkspaceConfigFromParameters(
        { env: { API_KEY: "sentinel-secret-value" } },
        "raw-env-workspace"
      )
    ).toThrow(GraphInputError);
  });

  it("delegates to an injected run-scoped workspace runtime", async () => {
    const calls: Array<{
      nodeId: string;
      config: unknown;
      document: unknown;
      signal: unknown;
    }> = [];
    const runtimeResult = {
      resource: {
        type: "mastra.workspace" as const,
        name: "injected-runtime",
      },
    };
    const runtime = {
      execute: async (
        nodeId: string,
        config: unknown,
        document?: unknown,
        signal?: unknown
      ) => {
        calls.push({ nodeId, config, document, signal });
        return runtimeResult;
      },
    };
    const node = {
      id: "workspace-node",
      kind: MASTRA_AGENT_WORKSPACE_KIND,
      parameters: { basePath: "/tmp/as-graph-injected" },
    };
    const request = {
      ...nodeExecutionRequest(
        {},
        {
          nodeId: "workspace-node",
          kind: MASTRA_AGENT_WORKSPACE_KIND,
          parameters: { basePath: "/tmp/as-graph-injected" },
        }
      ),
      mastra: {
        node,
        services: { workspace: runtime },
      },
    } as never;

    const result = await executeNode(
      AgentWorkspaceNode,
      request,
      buildNodeContext(MASTRA_AGENT_WORKSPACE_KIND)
    );

    expect(result).toEqual(runtimeResult);
    expect(calls).toHaveLength(1);
    expect(calls[0].nodeId).toBe("workspace-node");
    expect(calls[0].config).toMatchObject({
      name: "workspace-node",
      filesystem: { basePath: "/tmp/as-graph-injected" },
    });
  });
});
