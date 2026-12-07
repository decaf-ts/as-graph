/**
 * @module as-graph/tests/unit/graph/mastra/MastraWorkspaceSecurityRegression
 * @summary SAA-2677 security regressions for the Mastra workspace facade:
 * F1 (secret resolution at build time, fail closed without a secret service),
 * F4 (recommended isolation default in the resolved config), F6 (idempotent
 * workspace handles and agent-factory teardown, including sub-agents), and F8
 * (a workspace + sandbox wired together fails closed instead of dropping the
 * sandbox).
 * @description Real `@mastra/core` workspaces are built against a per-test temp
 * base path; only the model adapter is scripted, since no LLM call is made.
 */
import { describe, it, expect, beforeEach, afterEach } from "@jest/globals";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  LocalSandbox,
  getRecommendedIsolation,
} from "@mastra/core/workspace";

import {
  MastraWorkspaceService,
  defaultMastraWorkspaceResolverHandle,
} from "../../../../src/mastra/MastraWorkspaceService";
import {
  GRAPH_MASTRA_AGENT_ZONE_UNSUPPORTED,
  connectedMastraZoneWiringOf,
  createMastraGraphAgentFactory,
} from "../../../../src/mastra/MastraAgentZones";
import {
  graphWorkspaceResourceDescriptorOf,
  graphWorkspaceSandboxDescriptorOf,
  type GraphWorkspaceConfig,
  type GraphWorkspaceSandboxConfig,
} from "../../../../src/engine/workspaces";
import { createMastraAgentRuntimeFromConfig } from "../../../../src/mastra/MastraAgentStepHandler";
import { GRAPH_MASTRA_AGENT_UNAVAILABLE } from "../../../../src/mastra/types";
import { document, edge, node, port } from "../../../../src/workflows/builders";

const MODEL = { provider: "scripted", modelId: "scripted-model" };
const SENTINEL_VALUE = "sentinel-secret-value-do-not-leak";
const SECRET_REF = "secret://workspace/api-key";
const CREDENTIAL_UNAVAILABLE = "GRAPH_CREDENTIAL_SERVICE_UNAVAILABLE";

let basePath: string;

beforeEach(async () => {
  basePath = await mkdtemp(join(tmpdir(), "saa-2677-mastra-ws-"));
});

afterEach(async () => {
  await rm(basePath, { recursive: true, force: true });
});

function secretService(value: unknown = SENTINEL_VALUE) {
  const calls: string[] = [];
  return {
    calls,
    retrieve: async (reference: string) => {
      calls.push(reference);
      return value;
    },
  };
}

async function captureFailedSecretLookup(code: unknown, message: string) {
  const service = new MastraWorkspaceService({
    secretService: {
      retrieve: async () => {
        throw Object.assign(new Error(message), { code });
      },
    },
  });

  let caught: unknown;
  try {
    await service.buildWorkspace({
      name: "provider-code-regression",
      filesystem: { basePath },
      sandbox: {
        workingDirectory: basePath,
        isolation: "none",
        envRefs: { API_KEY: SECRET_REF },
      },
    });
  } catch (error) {
    caught = error;
  }
  return caught;
}

type DeferredAgent = {
  getWorkspace?: () => Promise<{ status?: string } | undefined>;
  dispose?: () => Promise<void>;
};

function workspaceDocument(id: string, parameters: Record<string, unknown>) {
  return document({
    id,
    outputs: [port("answer")],
    nodes: [
      node("agent", "core.agent", {
        name: "workspace-agent",
        modelAdapter: MODEL,
      }),
      node("ws", "core.agent.workspace", parameters),
    ],
    edges: [
      edge(
        "c1",
        ["node", "ws", "workspace"],
        ["node", "agent", "workspace"],
        "connection"
      ),
    ],
  });
}

function supervisorWithSubAgentWorkspace(id: string) {
  return document({
    id,
    outputs: [port("answer")],
    nodes: [
      node("supervisor", "core.agent", {
        name: "supervisor",
        instructions: "Delegate to the clerk.",
        modelAdapter: MODEL,
      }),
      node("clerk", "core.agent.subAgent", {
        name: "clerk",
        description: "Looks stock up.",
        instructions: "Look stock up.",
      }),
      node("ws", "core.agent.workspace", {
        name: "supervisor-workspace",
        basePath,
      }),
      node("clerk-ws", "core.agent.workspace", {
        name: "clerk-workspace",
        basePath,
      }),
    ],
    edges: [
      edge(
        "c1",
        ["node", "clerk", "parent"],
        ["node", "supervisor", "subagents"],
        "connection"
      ),
      edge(
        "c2",
        ["node", "ws", "workspace"],
        ["node", "supervisor", "workspace"],
        "connection"
      ),
      edge(
        "c3",
        ["node", "clerk-ws", "workspace"],
        ["node", "clerk", "workspace"],
        "connection"
      ),
    ],
  });
}

describe("F1 secret leakage — build-time resolution", () => {
  it("resolves envRefs through the secret service into the live LocalSandbox env", async () => {
    const secrets = secretService();
    const service = new MastraWorkspaceService({ secretService: secrets });
    const workspace = await service.buildWorkspace(
      {
        name: "resolved-env",
        filesystem: { basePath },
        sandbox: {
          workingDirectory: basePath,
          isolation: "none",
          envRefs: { API_KEY: SECRET_REF },
        },
      },
      { initialize: true }
    );

    expect(secrets.calls).toEqual([SECRET_REF]);
    expect(workspace.sandbox).toBeInstanceOf(LocalSandbox);
    expect((workspace.sandbox as LocalSandbox).env).toEqual({
      API_KEY: SENTINEL_VALUE,
    });
    await workspace.destroy();
  });

  it("fails closed when envRefs are declared without a secret service", async () => {
    const service = new MastraWorkspaceService();
    await expect(
      service.buildWorkspace({
        name: "no-secret-service",
        filesystem: { basePath },
        sandbox: {
          workingDirectory: basePath,
          isolation: "none",
          envRefs: { API_KEY: SECRET_REF },
        },
      })
    ).rejects.toMatchObject({ graphCode: CREDENTIAL_UNAVAILABLE });
  });

  it("maps a failed secret lookup to GRAPH_CREDENTIAL_SERVICE_UNAVAILABLE", async () => {
    const service = new MastraWorkspaceService({
      secretService: {
        retrieve: async () => {
          throw new Error("vault is down");
        },
      },
    });
    await expect(
      service.buildWorkspace({
        name: "failed-lookup",
        filesystem: { basePath },
        sandbox: {
          workingDirectory: basePath,
          isolation: "none",
          envRefs: { API_KEY: SECRET_REF },
        },
      })
    ).rejects.toMatchObject({ graphCode: CREDENTIAL_UNAVAILABLE });
  });

  it("keeps the resolved secret value out of the JSON-safe descriptor", async () => {
    const service = new MastraWorkspaceService({
      secretService: secretService(),
    });
    const config = await service.resolveWorkspaceConfig({
      nodeId: "descriptor-node",
      kind: "core.agent.workspace",
      parameters: {
        name: "descriptor-secret",
        basePath,
        workingDirectory: basePath,
        envRefs: { API_KEY: SECRET_REF },
      },
    });
    const descriptor = graphWorkspaceResourceDescriptorOf(config);
    const serialized = JSON.stringify(descriptor);
    expect(serialized).not.toContain(SENTINEL_VALUE);
    expect(serialized).not.toContain(SECRET_REF);
    expect(
      (descriptor.sandbox as Record<string, unknown>).envKeys
    ).toEqual(["API_KEY"]);
    expect(
      (descriptor.sandbox as Record<string, unknown>).envRefs
    ).toBeUndefined();
  });
});

describe("F4 insecure defaults — resolved isolation", () => {
  it("carries a defined, recommended isolation in the resolved descriptor", async () => {
    const service = new MastraWorkspaceService();
    const config = await service.resolveWorkspaceConfig({
      nodeId: "isolation-node",
      kind: "core.agent.workspace",
      parameters: { name: "isolation-ws", basePath, workingDirectory: basePath },
    });
    expect(config.sandbox?.isolation).toBeDefined();
    expect(config.sandbox?.isolation).toBe(getRecommendedIsolation());
    const descriptor = graphWorkspaceResourceDescriptorOf(config);
    expect(descriptor.sandbox?.isolation).toBe(getRecommendedIsolation());
  });
});

describe("F6 lifecycle — workspace handles", () => {
  it("buildWorkspaceHandle disposes idempotently and marks the workspace destroyed", async () => {
    const service = new MastraWorkspaceService();
    const handle = await service.buildWorkspaceHandle(
      { name: "handle-ws", filesystem: { basePath } },
      { initialize: true }
    );
    expect(handle.workspace.status).toBe("ready");
    await handle.dispose();
    expect(handle.workspace.status).toBe("destroyed");
    await expect(handle.dispose()).resolves.toBeUndefined();
    expect(handle.workspace.status).toBe("destroyed");
  });

  it("resolveWorkspaceHandle resolves an inline wiring and disposes it", async () => {
    const service = new MastraWorkspaceService();
    const handle = await service.resolveWorkspaceHandle({
      nodeId: "inline-handle",
      kind: "core.agent.workspace",
      parameters: { name: "inline-handle", basePath },
    });
    expect(handle.workspace.status).toBe("ready");
    await handle.dispose();
    expect(handle.workspace.status).toBe("destroyed");
  });

  it("exposes a lifecycle-aware default resolver handle", async () => {
    const handle = await defaultMastraWorkspaceResolverHandle({
      nodeId: "default-handle",
      kind: "core.agent.workspace",
      parameters: { name: "default-handle", basePath },
    });
    expect(handle.workspace.status).toBe("ready");
    await handle.dispose();
    expect(handle.workspace.status).toBe("destroyed");
  });

  it("attaches a non-enumerable disposer that destroys the resolved workspace", async () => {
    const doc = workspaceDocument("factory-dispose", {
      name: "factory-dispose-ws",
      basePath,
    });
    const agentNode = doc.nodes!.find((entry) => entry.id === "agent")!;
    const wiring = connectedMastraZoneWiringOf(doc, agentNode);

    const agent = (await createMastraGraphAgentFactory({
      resolveModel: () => ({ scripted: true }),
    })(MODEL, agentNode, undefined, wiring)) as DeferredAgent;

    const descriptor = Object.getOwnPropertyDescriptor(agent, "dispose");
    expect(descriptor?.enumerable).toBe(false);
    expect(typeof descriptor?.value).toBe("function");

    const workspace = await agent.getWorkspace!();
    expect(workspace?.status).toBe("ready");
    await agent.dispose!();
    expect(workspace?.status).toBe("destroyed");
  });

  it("owns a custom resolver result whether it is a workspace or a handle", async () => {
    const service = new MastraWorkspaceService();
    const plain = await service.buildWorkspace(
      { name: "plain-workspace", filesystem: { basePath } },
      { initialize: true }
    );
    const doc = workspaceDocument("factory-custom-resolver", {
      name: "custom-ws",
      basePath,
    });
    const agentNode = doc.nodes!.find((entry) => entry.id === "agent")!;
    const wiring = connectedMastraZoneWiringOf(doc, agentNode);

    const agent = (await createMastraGraphAgentFactory({
      resolveModel: () => ({ scripted: true }),
      resolveWorkspace: async () => plain,
    })(MODEL, agentNode, undefined, wiring)) as DeferredAgent;

    expect((await agent.getWorkspace!())?.status).toBe("ready");
    await agent.dispose!();
    expect(plain.status).toBe("destroyed");
  });

  it("registers and disposes a sub-agent workspace too", async () => {
    const doc = supervisorWithSubAgentWorkspace("subagent-workspace-dispose");
    const supervisor = doc.nodes!.find((entry) => entry.id === "supervisor")!;
    const wiring = connectedMastraZoneWiringOf(doc, supervisor);
    expect(wiring.subAgents[0].wiring.workspace).toHaveLength(1);

    const disposed: string[] = [];
    const service = new MastraWorkspaceService();
    const resolveWorkspace = async (entry: { nodeId: string }) => {
      const workspace = await service.buildWorkspace(
        { name: entry.nodeId, filesystem: { basePath } },
        { initialize: true }
      );
      return {
        workspace,
        dispose: async () => {
          disposed.push(entry.nodeId);
          await workspace.destroy();
        },
      };
    };

    const agent = (await createMastraGraphAgentFactory({
      resolveModel: () => ({ scripted: true }),
      resolveWorkspace,
    })(MODEL, supervisor, [], wiring)) as DeferredAgent;

    await agent.dispose!();
    expect(disposed.sort()).toEqual(["clerk-ws", "ws"]);
  });
});

describe("F8 silently ignored sandbox — workspace + sandbox collision", () => {
  it("fails closed when both a workspace and a sandbox are wired", async () => {
    const doc = document({
      id: "workspace-and-sandbox",
      outputs: [port("answer")],
      nodes: [
        node("agent", "core.agent", {
          name: "collision-agent",
          modelAdapter: MODEL,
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
    const agentNode = doc.nodes!.find((entry) => entry.id === "agent")!;
    const wiring = connectedMastraZoneWiringOf(doc, agentNode);
    expect(wiring.workspace).toHaveLength(1);
    expect(wiring.sandbox).toHaveLength(1);

    await expect(
      createMastraGraphAgentFactory({
        resolveModel: () => ({ scripted: true }),
      })(MODEL, agentNode, undefined, wiring)
    ).rejects.toMatchObject({
      graphCode: GRAPH_MASTRA_AGENT_ZONE_UNSUPPORTED,
      details: { zone: "workspace" },
    });
  });
});

describe("F6/R1 default-path agent teardown", () => {
  it("disposes a createAgent-built agent exactly once after a successful invocation", async () => {
    let generateCalls = 0;
    let disposeCalls = 0;
    const agent = {
      generate: async () => {
        generateCalls += 1;
        return { text: "ok" };
      },
      dispose: async () => {
        disposeCalls += 1;
      },
    };
    const runtime = createMastraAgentRuntimeFromConfig({
      createAgent: () => agent,
    });
    const subject = node("agent-1", "core.agent", {
      prompt: "hi",
      modelAdapter: MODEL,
    });

    const output = await runtime.execute(subject, { prompt: "hi" });

    expect(output).toMatchObject({ response: "ok", actions: [] });
    expect(generateCalls).toBe(1);
    expect(disposeCalls).toBe(1);
  });

  it("disposes exactly once and preserves the original generate error when generate throws", async () => {
    let disposeCalls = 0;
    const generateError = new Error("generate boom");
    const disposeError = new Error("dispose boom");
    const agent = {
      generate: async () => {
        throw generateError;
      },
      dispose: async () => {
        disposeCalls += 1;
        throw disposeError;
      },
    };
    const runtime = createMastraAgentRuntimeFromConfig({
      createAgent: () => agent,
    });
    const subject = node("agent-1", "core.agent", {
      prompt: "hi",
      modelAdapter: MODEL,
    });

    await expect(runtime.execute(subject, { prompt: "hi" })).rejects.toBe(
      generateError
    );
    expect(disposeCalls).toBe(1);
  });

  it("surfaces a dispose failure when generate succeeded", async () => {
    const disposeError = new Error("dispose boom");
    const agent = {
      generate: async () => ({ text: "ok" }),
      dispose: async () => {
        throw disposeError;
      },
    };
    const runtime = createMastraAgentRuntimeFromConfig({
      createAgent: () => agent,
    });
    const subject = node("agent-1", "core.agent", {
      prompt: "hi",
      modelAdapter: MODEL,
    });

    await expect(runtime.execute(subject, { prompt: "hi" })).rejects.toBe(
      disposeError
    );
  });

  it("never disposes a named/host-owned agent from the options.agents map", async () => {
    let generateCalls = 0;
    let disposeCalls = 0;
    const agent = {
      generate: async () => {
        generateCalls += 1;
        return { text: "ok" };
      },
      dispose: async () => {
        disposeCalls += 1;
      },
    };
    const runtime = createMastraAgentRuntimeFromConfig({
      agents: { "agent-1": agent },
    });
    const subject = node("agent-1", "core.agent", {
      prompt: "hi",
      modelAdapter: MODEL,
    });

    await runtime.execute(subject, { prompt: "hi" });

    expect(generateCalls).toBe(1);
    expect(disposeCalls).toBe(0);
  });

  it("disposes a createAgent-built agent that lacks generate exactly once, then fails closed", async () => {
    let disposeCalls = 0;
    const malformedAgent = {
      dispose: async () => {
        disposeCalls += 1;
      },
    };
    const runtime = createMastraAgentRuntimeFromConfig({
      createAgent: () => malformedAgent,
    });
    const subject = node("agent-1", "core.agent", {
      prompt: "hi",
      modelAdapter: MODEL,
    });

    let caught: unknown;
    try {
      await runtime.execute(subject, { prompt: "hi" });
    } catch (error) {
      caught = error;
    }

    expect(caught).toMatchObject({
      graphCode: GRAPH_MASTRA_AGENT_UNAVAILABLE,
      details: { nodeId: "agent-1", kind: "core.agent" },
    });
    expect(String((caught as Error).message)).toContain("no generate method");
    expect(disposeCalls).toBe(1);
  });

  it("does not let a dispose failure on the malformed-agent path mask the fail-closed error", async () => {
    let disposeCalls = 0;
    const disposeError = new Error("dispose boom");
    const malformedAgent = {
      dispose: async () => {
        disposeCalls += 1;
        throw disposeError;
      },
    };
    const runtime = createMastraAgentRuntimeFromConfig({
      createAgent: () => malformedAgent,
    });
    const subject = node("agent-1", "core.agent", {
      prompt: "hi",
      modelAdapter: MODEL,
    });

    let caught: unknown;
    try {
      await runtime.execute(subject, { prompt: "hi" });
    } catch (error) {
      caught = error;
    }

    expect(caught).not.toBe(disposeError);
    expect(caught).toMatchObject({
      graphCode: GRAPH_MASTRA_AGENT_UNAVAILABLE,
      details: { nodeId: "agent-1", kind: "core.agent" },
    });
    expect(String((caught as Error).message)).toContain("no generate method");
    expect(disposeCalls).toBe(1);
  });
});

describe("F1/R2 descriptor defence-in-depth — raw env drop", () => {
  it("drops an authored raw env map and keeps only sorted envKeys", () => {
    const rawSandbox = {
      isolation: "none",
      env: {
        API_KEY: "raw-env-value-must-not-leak",
        TOKEN: "raw-token-value-must-not-leak",
      },
      envRefs: {
        ZETA: "secret://zeta",
        ALPHA: "secret://alpha",
        MIDDLE: "secret://middle",
      },
    } as unknown as GraphWorkspaceSandboxConfig;

    const descriptor = graphWorkspaceSandboxDescriptorOf(rawSandbox);
    const serialized = JSON.stringify(descriptor);

    expect(descriptor).not.toHaveProperty("env");
    expect(descriptor.envKeys).toEqual(["ALPHA", "MIDDLE", "ZETA"]);
    expect(serialized).not.toContain("raw-env-value-must-not-leak");
    expect(serialized).not.toContain("raw-token-value-must-not-leak");
    expect(serialized).not.toContain("secret://");
  });

  it("keeps a raw env map out of the full resource descriptor for an un-normalized config", () => {
    const config = {
      name: "raw-env-workspace",
      sandbox: {
        isolation: "none",
        env: { API_KEY: "raw-value-must-not-leak" },
        envRefs: { B: "secret://b", A: "secret://a" },
      },
    } as unknown as GraphWorkspaceConfig;

    const descriptor = graphWorkspaceResourceDescriptorOf(config);
    const sandbox = descriptor.sandbox as Record<string, unknown>;
    const serialized = JSON.stringify(descriptor);

    expect(sandbox.env).toBeUndefined();
    expect(sandbox.envKeys).toEqual(["A", "B"]);
    expect(serialized).not.toContain("raw-value-must-not-leak");
    expect(serialized).not.toContain("secret://");
  });
});

describe("F1/R4 secret lookup failure — no provider message leak", () => {
  it("omits the provider error message but retains envKey and a non-secret provider code", async () => {
    const providerMessage = `vault read failed for ${SECRET_REF} while holding ${SENTINEL_VALUE}`;
    const providerError = Object.assign(new Error(providerMessage), {
      code: "EVAULT",
    });
    const service = new MastraWorkspaceService({
      secretService: {
        retrieve: async () => {
          throw providerError;
        },
      },
    });

    let caught: unknown;
    try {
      await service.buildWorkspace({
        name: "redacted-secret",
        filesystem: { basePath },
        sandbox: {
          workingDirectory: basePath,
          isolation: "none",
          envRefs: { API_KEY: SECRET_REF },
        },
      });
    } catch (error) {
      caught = error;
    }

    expect(caught).toMatchObject({
      graphCode: CREDENTIAL_UNAVAILABLE,
      details: { envKey: "API_KEY", providerCode: "EVAULT" },
    });
    const details = (caught as { details?: Record<string, unknown> }).details!;
    expect(details["message"]).toBeUndefined();
    const serialized = JSON.stringify({
      message: (caught as Error).message,
      details,
    });
    expect(serialized).not.toContain(SENTINEL_VALUE);
    expect(serialized).not.toContain(SECRET_REF);
    expect(serialized).not.toContain("vault read failed");
  });

  it("retains a benign symbolic provider code (AccessDenied) on details.providerCode", async () => {
    const caught = await captureFailedSecretLookup(
      "AccessDenied",
      `vault read failed for ${SECRET_REF} while holding ${SENTINEL_VALUE}`
    );

    const details = (caught as { details?: Record<string, unknown> }).details!;
    expect(caught).toMatchObject({
      graphCode: CREDENTIAL_UNAVAILABLE,
      details: { envKey: "API_KEY", providerCode: "AccessDenied" },
    });
    const serialized = JSON.stringify({
      message: (caught as Error).message,
      details,
    });
    expect(serialized).not.toContain(SENTINEL_VALUE);
    expect(serialized).not.toContain(SECRET_REF);
    expect(serialized).not.toContain("vault read failed");
  });

  it("drops a provider code that carries separators or secret material, keeping only envKey", async () => {
    const leakyCode = `CODE_${SENTINEL_VALUE}`;
    const providerError = Object.assign(
      new Error(`vault read failed for ${SECRET_REF}`),
      { code: leakyCode }
    );
    const service = new MastraWorkspaceService({
      secretService: {
        retrieve: async () => {
          throw providerError;
        },
      },
    });

    let caught: unknown;
    try {
      await service.buildWorkspace({
        name: "unsafe-provider-code",
        filesystem: { basePath },
        sandbox: {
          workingDirectory: basePath,
          isolation: "none",
          envRefs: { API_KEY: SECRET_REF },
        },
      });
    } catch (error) {
      caught = error;
    }

    const details = (caught as { details?: Record<string, unknown> }).details!;
    expect(caught).toMatchObject({
      graphCode: CREDENTIAL_UNAVAILABLE,
      details: { envKey: "API_KEY" },
    });
    expect(details).not.toHaveProperty("providerCode");
    const serialized = JSON.stringify(details);
    expect(serialized).not.toContain(SENTINEL_VALUE);
    expect(serialized).not.toContain(SECRET_REF);
  });

  it("drops a 20-char letter-leading alphanumeric provider code that mirrors a secret (R4-A)", async () => {
    const awsKeyShapedCode = "AKIAIOSFODNN7EXAMPLE";
    const caught = await captureFailedSecretLookup(
      awsKeyShapedCode,
      `vault read failed for ${SECRET_REF} while holding ${SENTINEL_VALUE}`
    );

    const details = (caught as { details?: Record<string, unknown> }).details!;
    expect(caught).toMatchObject({
      graphCode: CREDENTIAL_UNAVAILABLE,
      details: { envKey: "API_KEY" },
    });
    expect(details).not.toHaveProperty("providerCode");
    const serialized = JSON.stringify({
      message: (caught as Error).message,
      details,
    });
    expect(serialized).not.toContain(awsKeyShapedCode);
    expect(serialized).not.toContain(SENTINEL_VALUE);
    expect(serialized).not.toContain(SECRET_REF);
    expect(serialized).not.toContain("vault read failed");
  });

  it("drops a 32-char letter-leading lowercase hex provider code, keeping only envKey (R4-A)", async () => {
    const hexCode = "abcdef0123456789abcdef0123456789";
    expect(hexCode).toHaveLength(32);
    expect(hexCode).toMatch(/^[a-f][0-9a-f]{31}$/);

    const caught = await captureFailedSecretLookup(
      hexCode,
      `vault read failed for ${SECRET_REF} while holding ${SENTINEL_VALUE}`
    );

    const details = (caught as { details?: Record<string, unknown> }).details!;
    expect(caught).toMatchObject({
      graphCode: CREDENTIAL_UNAVAILABLE,
      details: { envKey: "API_KEY" },
    });
    expect(details).not.toHaveProperty("providerCode");
    const serialized = JSON.stringify({
      message: (caught as Error).message,
      details,
    });
    expect(serialized).not.toContain(hexCode);
    expect(serialized).not.toContain(SENTINEL_VALUE);
    expect(serialized).not.toContain(SECRET_REF);
  });

  it("drops an unrecognized symbolic provider code, keeping only envKey (R4-A)", async () => {
    const unknownCode = "SomeUnknownCode";
    const caught = await captureFailedSecretLookup(
      unknownCode,
      `vault read failed for ${SECRET_REF}`
    );

    const details = (caught as { details?: Record<string, unknown> }).details!;
    expect(caught).toMatchObject({
      graphCode: CREDENTIAL_UNAVAILABLE,
      details: { envKey: "API_KEY" },
    });
    expect(details).not.toHaveProperty("providerCode");
    const serialized = JSON.stringify(details);
    expect(serialized).not.toContain(unknownCode);
    expect(serialized).not.toContain(SENTINEL_VALUE);
    expect(serialized).not.toContain(SECRET_REF);
  });
});
