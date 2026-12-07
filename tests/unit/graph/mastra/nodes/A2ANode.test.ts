/**
 * @module as-graph/tests/unit/graph/mastra/nodes/A2ANode
 * @summary Unit coverage for the P2-04 `core.agent.a2a` node: it publishes a
 * compiled manifest (Agent category, config + message/taskId/cancel inputs,
 * resource/task/message/taskId/state outputs, `a2a` connection port), runs a
 * descriptor-only lifecycle without network access, fails closed on a missing
 * url or invalid message, drives an injected A2A client, and delegates to an
 * injected A2A runtime.
 */
import { describe, it, expect, jest } from "@jest/globals";
import { isGraphJsonSafeValue } from "../../../../../src/shared/graph";
import {
  MASTRA_NODE_CLASSES_BY_KIND,
  MASTRA_NODE_MANIFESTS_BY_KIND,
} from "../../../../../src/mastra/nodes";
import { AgentA2ANode } from "../../../../../src/mastra/nodes/a2a/node";
import {
  MASTRA_AGENT_A2A_KIND,
  MASTRA_AGENT_A2A_ZONE,
} from "../../../../../src/mastra/nodes/a2a/constants";
import {
  A2AClient,
  A2AValidationError,
} from "@decaf-ts/integrations/a2a";
import {
  executeNode,
  nodeExecutionRequest,
} from "../../engine-fixtures";
import { buildNodeContext } from "../../nodes/node-test-utils";

const KIND = MASTRA_AGENT_A2A_KIND;
const PUBLIC_URL = "https://agent.example.com";

describe("AgentA2ANode manifest (P2-04)", () => {
  it("registers the canonical kind with the expected manifest shape", () => {
    const manifest = MASTRA_NODE_MANIFESTS_BY_KIND[KIND];
    expect(manifest).toBeDefined();
    expect(manifest.kind).toBe(KIND);
    expect(manifest.kind).toBe("core.agent.a2a");
    expect(manifest.display.category).toBe("Agent");

    const inputIds = manifest.inputs.map((port) => port.id);
    expect(inputIds).toEqual(
      expect.arrayContaining([
        "a2aAgentId",
        "name",
        "description",
        "url",
        "protocolVersion",
        "cardPath",
        "credentials",
        "timeoutMs",
        "retries",
        "allowPrivateHosts",
        "metadata",
        "message",
        "taskId",
        "cancel",
      ])
    );

    const outputIds = manifest.outputs.map((port) => port.id);
    expect(outputIds).toEqual(
      expect.arrayContaining(["resource", "task", "message", "taskId", "state"])
    );

    const connections = manifest.connections ?? [];
    expect(connections.map((port) => port.id)).toEqual(["parent"]);
    expect(connections[0].category).toBe(MASTRA_AGENT_A2A_ZONE);
    expect(connections[0].category).toBe("a2a");

    expect(MASTRA_NODE_CLASSES_BY_KIND[KIND]).toBe(AgentA2ANode);
  });

  it("is JSON-safe and round-trips through JSON", () => {
    const manifest = MASTRA_NODE_MANIFESTS_BY_KIND[KIND];
    expect(isGraphJsonSafeValue(manifest)).toBe(true);
    expect(JSON.parse(JSON.stringify(manifest))).toEqual(manifest);
  });
});

describe("AgentA2ANode.execute (P2-04)", () => {
  it("emits a JSON-safe mastra.a2a descriptor for a descriptor-only run", async () => {
    const request = nodeExecutionRequest(
      {},
      {
        nodeId: "a2a-node",
        kind: KIND,
        parameters: { name: "remote-a2a", url: PUBLIC_URL },
      }
    );

    const result = await executeNode(
      AgentA2ANode,
      request,
      buildNodeContext(KIND)
    );
    const resource = result.resource as Record<string, unknown>;

    expect(resource.type).toBe("mastra.a2a");
    expect(resource.name).toBe("remote-a2a");
    expect(resource.url).toBe(`${PUBLIC_URL}/`);
    expect(resource.cardUrl).toBe(
      `${PUBLIC_URL}/.well-known/agent-card.json`
    );
    expect(resource.cardResolved).toBe(false);
    expect(isGraphJsonSafeValue(resource)).toBe(true);
    expect(JSON.parse(JSON.stringify(resource))).toEqual(resource);

    // A descriptor-only run performs no message/task work.
    expect(result.task).toBeUndefined();
    expect(result.message).toBeUndefined();
    expect(result.taskId).toBeUndefined();
    expect(result.state).toBeUndefined();
  });

  it("fails closed when the url is missing", async () => {
    const request = nodeExecutionRequest(
      {},
      {
        nodeId: "a2a-node",
        kind: KIND,
        parameters: { name: "no-url" },
      }
    );

    await expect(
      executeNode(AgentA2ANode, request, buildNodeContext(KIND))
    ).rejects.toBeInstanceOf(A2AValidationError);
  });

  it("fails closed on an invalid message", async () => {
    const request = nodeExecutionRequest(
      { message: { role: "user", parts: [] } },
      {
        nodeId: "a2a-node",
        kind: KIND,
        parameters: { name: "remote-a2a", url: PUBLIC_URL },
      }
    );

    await expect(
      executeNode(AgentA2ANode, request, buildNodeContext(KIND))
    ).rejects.toBeInstanceOf(A2AValidationError);
  });

  it("drives an injected A2A client for message/send", async () => {
    const calls: Array<{ method: string; argument: unknown }> = [];
    const fakeClient = {
      async sendMessage(_config: unknown, message: unknown) {
        calls.push({ method: "sendMessage", argument: message });
        return {
          task: { id: "task-send", status: { state: "completed" } },
        };
      },
    } as unknown as A2AClient;

    const request = {
      ...nodeExecutionRequest(
        { message: "hello" },
        {
          nodeId: "a2a-node",
          kind: KIND,
          parameters: { name: "remote-a2a", url: PUBLIC_URL },
        }
      ),
      mastra: {
        node: { id: "a2a-node", kind: KIND, parameters: {} },
        services: { a2aClient: fakeClient },
      },
    } as never;

    const result = await executeNode(
      AgentA2ANode,
      request,
      buildNodeContext(KIND)
    );

    expect(calls).toEqual([{ method: "sendMessage", argument: "hello" }]);
    expect(result.taskId).toBe("task-send");
    expect(result.state).toBe("completed");
    expect((result.task as { id: string }).id).toBe("task-send");
  });

  it("drives an injected A2A client for tasks/get", async () => {
    const calls: Array<{ method: string; argument: unknown }> = [];
    const fakeClient = {
      async getTask(_config: unknown, taskId: unknown) {
        calls.push({ method: "getTask", argument: taskId });
        return { id: taskId, status: { state: "working" } };
      },
    } as unknown as A2AClient;

    const request = {
      ...nodeExecutionRequest(
        { taskId: "task-get" },
        {
          nodeId: "a2a-node",
          kind: KIND,
          parameters: { name: "remote-a2a", url: PUBLIC_URL },
        }
      ),
      mastra: {
        node: { id: "a2a-node", kind: KIND, parameters: {} },
        services: { a2aClient: fakeClient },
      },
    } as never;

    const result = await executeNode(
      AgentA2ANode,
      request,
      buildNodeContext(KIND)
    );

    expect(calls).toEqual([{ method: "getTask", argument: "task-get" }]);
    expect(result.taskId).toBe("task-get");
    expect(result.state).toBe("working");
  });

  it("drives an injected A2A client for tasks/cancel", async () => {
    const calls: Array<{ method: string; argument: unknown }> = [];
    const fakeClient = {
      async cancelTask(_config: unknown, taskId: unknown) {
        calls.push({ method: "cancelTask", argument: taskId });
        return { id: taskId, status: { state: "canceled" } };
      },
    } as unknown as A2AClient;

    const request = {
      ...nodeExecutionRequest(
        { taskId: "task-cancel", cancel: true },
        {
          nodeId: "a2a-node",
          kind: KIND,
          parameters: { name: "remote-a2a", url: PUBLIC_URL },
        }
      ),
      mastra: {
        node: { id: "a2a-node", kind: KIND, parameters: {} },
        services: { a2aClient: fakeClient },
      },
    } as never;

    const result = await executeNode(
      AgentA2ANode,
      request,
      buildNodeContext(KIND)
    );

    expect(calls).toEqual([{ method: "cancelTask", argument: "task-cancel" }]);
    expect(result.taskId).toBe("task-cancel");
    expect(result.state).toBe("canceled");
  });

  it("delegates to an injected run-scoped A2A runtime", async () => {
    const calls: Array<{
      nodeId: string;
      config: Record<string, unknown>;
      inputs: Record<string, unknown>;
      document: unknown;
      signal: unknown;
    }> = [];
    const runtimeResult = {
      resource: { type: "mastra.a2a", name: "injected-runtime" },
      state: "delegated",
    };
    const runtime = {
      async execute(
        nodeId: string,
        config: Record<string, unknown>,
        inputs: Record<string, unknown>,
        document?: unknown,
        signal?: unknown
      ) {
        calls.push({ nodeId, config, inputs, document, signal });
        return runtimeResult;
      },
    };

    const request = {
      ...nodeExecutionRequest(
        { message: "delegate" },
        {
          nodeId: "a2a-node",
          kind: KIND,
          parameters: { name: "delegated", url: PUBLIC_URL },
        }
      ),
      mastra: {
        node: { id: "a2a-node", kind: KIND, parameters: {} },
        services: { a2a: runtime },
      },
    } as never;

    const result = await executeNode(
      AgentA2ANode,
      request,
      buildNodeContext(KIND)
    );

    expect(result).toEqual(runtimeResult);
    expect(calls).toHaveLength(1);
    expect(calls[0].nodeId).toBe("a2a-node");
    expect(calls[0].config).toMatchObject({
      name: "delegated",
      url: `${PUBLIC_URL}/`,
    });
    expect(calls[0].inputs).toMatchObject({ message: "delegate" });
  });
});

describe("AgentA2ANode egress guard (SAA-2972 F-2)", () => {
  it("blocks literal metadata/loopback/private urls", async () => {
    for (const url of [
      "http://169.254.169.254/latest/meta-data/",
      "http://127.0.0.1:9000/",
      "http://[::1]/",
      "http://10.0.0.1/",
    ]) {
      const request = nodeExecutionRequest(
        {},
        {
          nodeId: "a2a-node",
          kind: KIND,
          parameters: { name: "blocked-a2a", url },
        }
      );
      await expect(
        executeNode(AgentA2ANode, request, buildNodeContext(KIND))
      ).rejects.toBeInstanceOf(A2AValidationError);
    }
  });

  it("ignores a tenant-supplied allowPrivateHosts for a private url", async () => {
    const request = nodeExecutionRequest(
      {},
      {
        nodeId: "a2a-node",
        kind: KIND,
        parameters: {
          name: "tenant-a2a",
          url: "http://127.0.0.1:9000/",
          allowPrivateHosts: true,
        },
      }
    );
    await expect(
      executeNode(AgentA2ANode, request, buildNodeContext(KIND))
    ).rejects.toBeInstanceOf(A2AValidationError);
  });

  it("blocks a followed redirect hop to a metadata host", async () => {
    const fetchImpl = jest.fn(
      async () =>
        new Response(null, {
          status: 302,
          headers: { location: "http://169.254.169.254/latest/meta-data/" },
        })
    ) as unknown as typeof fetch;
    const client = new A2AClient({
      fetch: fetchImpl,
      allowPrivateHosts: false,
      retries: 0,
    });
    const request = {
      ...nodeExecutionRequest(
        { message: "hello" },
        {
          nodeId: "a2a-node",
          kind: KIND,
          parameters: { name: "remote-a2a", url: PUBLIC_URL, retries: 0 },
        }
      ),
      mastra: {
        node: { id: "a2a-node", kind: KIND, parameters: {} },
        services: { a2aClient: client },
      },
    } as never;

    await expect(
      executeNode(AgentA2ANode, request, buildNodeContext(KIND))
    ).rejects.toMatchObject({
      webCode: "WEB_BLOCKED_URL",
      message: expect.stringMatching(/169\.254\.169\.254/),
    });
    // The metadata host is never contacted: the redirect is rejected on the hop.
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});
