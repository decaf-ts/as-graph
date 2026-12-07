/**
 * @module as-graph/tests/unit/graph/mastra/nodes/BrowserNode
 * @summary Unit coverage for the P2-05 `core.io.browser` node: it publishes a
 * compiled manifest (IO category, browser input ports, browser output ports),
 * resolves authored fields into a JSON-safe `mastra.browser` descriptor, fails
 * closed on an invalid or private URL, delegates to an injected browser runtime,
 * service, or driver, performs no local browser work for a descriptor-only run,
 * and is gated to the Mastra engine.
 */
import { describe, it, expect } from "@jest/globals";
import { isGraphJsonSafeValue } from "../../../../../src/shared/graph";
import {
  MASTRA_NODE_CLASSES_BY_KIND,
  MASTRA_NODE_MANIFESTS_BY_KIND,
} from "../../../../../src/mastra/nodes";
import { BrowserNode } from "../../../../../src/mastra/nodes/browser/node";
import { MASTRA_IO_BROWSER_KIND } from "../../../../../src/mastra/nodes/browser/constants";
import { graphNodeRequiresMastraEngine } from "../../../../../src/engine/execution/GraphNodeEngineRequirements";
import {
  BrowserService,
  BrowserValidationError,
  type BrowserConfig,
  type BrowserCookie,
  type BrowserDriver,
  type BrowserTabState,
} from "@decaf-ts/integrations/browser";
import {
  executeNode,
  nodeExecutionRequest,
} from "../../engine-fixtures";
import { buildNodeContext } from "../../nodes/node-test-utils";

const KIND = MASTRA_IO_BROWSER_KIND;

class FakeDriver implements BrowserDriver {
  readonly provider = "playwright" as const;
  readonly calls: string[] = [];

  async launch(): Promise<void> {
    this.calls.push("launch");
  }
  async close(): Promise<void> {
    this.calls.push("close");
  }
  isRunning(): boolean {
    return false;
  }
  async navigate(_config: BrowserConfig, url: string) {
    this.calls.push("navigate");
    return { url, title: "Fake" };
  }
  async snapshot() {
    this.calls.push("snapshot");
    return { url: "https://example.com/", title: "Fake", text: "hello" };
  }
  async screenshot() {
    this.calls.push("screenshot");
    return {
      url: "https://example.com/",
      format: "png" as const,
      data: "aGVsbG8=",
      fullPage: false,
    };
  }
  async click(): Promise<void> {
    this.calls.push("click");
  }
  async fill(): Promise<void> {
    this.calls.push("fill");
  }
  async press(): Promise<void> {
    this.calls.push("press");
  }
  async selectOption(
    _config: BrowserConfig,
    _selector: string,
    values: readonly string[]
  ): Promise<string[]> {
    this.calls.push("selectOption");
    return [...values];
  }
  async waitFor(): Promise<boolean> {
    this.calls.push("waitFor");
    return true;
  }
  async evaluate(): Promise<unknown> {
    this.calls.push("evaluate");
    return { ok: true };
  }
  async tabs(): Promise<BrowserTabState[]> {
    this.calls.push("tabs");
    return [{ index: 0, url: "https://example.com/", title: "Fake", active: true }];
  }
  async cookies(): Promise<BrowserCookie[]> {
    this.calls.push("cookies");
    return [{ name: "session", value: "abc" }];
  }
  async setCookies(): Promise<void> {
    this.calls.push("setCookies");
  }
}

describe("BrowserNode manifest (P2-05)", () => {
  it("registers the canonical kind with the IO category and expected ports", () => {
    const manifest = MASTRA_NODE_MANIFESTS_BY_KIND[KIND];
    expect(manifest).toBeDefined();
    expect(manifest.kind).toBe(KIND);
    expect(manifest.kind).toBe("core.io.browser");
    expect(manifest.display.category).toBe("IO");

    const inputIds = manifest.inputs.map((port) => port.id);
    expect(inputIds).toEqual(
      expect.arrayContaining([
        "url",
        "selector",
        "value",
        "key",
        "values",
        "expression",
        "cookies",
        "browserId",
        "provider",
        "headless",
        "viewportWidth",
        "viewportHeight",
        "timeout",
        "scope",
        "cdpUrl",
        "allowPrivateHosts",
        "action",
        "keepAlive",
      ])
    );

    const outputIds = manifest.outputs.map((port) => port.id);
    expect(outputIds).toEqual(
      expect.arrayContaining([
        "resource",
        "status",
        "url",
        "title",
        "tabs",
        "snapshot",
        "screenshot",
        "result",
        "cookies",
      ])
    );

    expect(MASTRA_NODE_CLASSES_BY_KIND[KIND]).toBe(BrowserNode);
  });

  it("is JSON-safe and round-trips through JSON", () => {
    const manifest = MASTRA_NODE_MANIFESTS_BY_KIND[KIND];
    expect(isGraphJsonSafeValue(manifest)).toBe(true);
    expect(JSON.parse(JSON.stringify(manifest))).toEqual(manifest);
  });
});

describe("BrowserNode.execute (P2-05)", () => {
  it("fails closed on a private URL without allowPrivateHosts", async () => {
    const request = nodeExecutionRequest(
      { url: "http://127.0.0.1:8080/" },
      {
        nodeId: "browser-node",
        kind: KIND,
        parameters: { action: "navigate", name: "blocked" },
      }
    );

    await expect(
      executeNode(BrowserNode, request, buildNodeContext(KIND))
    ).rejects.toBeInstanceOf(BrowserValidationError);
  });

  it("fails closed on a missing URL", async () => {
    const request = nodeExecutionRequest(
      {},
      {
        nodeId: "browser-node",
        kind: KIND,
        parameters: { action: "navigate", name: "no-url" },
      }
    );

    await expect(
      executeNode(BrowserNode, request, buildNodeContext(KIND))
    ).rejects.toBeInstanceOf(BrowserValidationError);
  });

  it("fails closed on an unsupported action", async () => {
    const request = nodeExecutionRequest(
      {},
      {
        nodeId: "browser-node",
        kind: KIND,
        parameters: { action: "teleport", name: "bad-action" },
      }
    );

    await expect(
      executeNode(BrowserNode, request, buildNodeContext(KIND))
    ).rejects.toBeInstanceOf(BrowserValidationError);
  });

  it("fails closed on an invalid provider", async () => {
    const request = nodeExecutionRequest(
      {},
      {
        nodeId: "browser-node",
        kind: KIND,
        parameters: { action: "snapshot", provider: "selenium" },
      }
    );

    await expect(
      executeNode(BrowserNode, request, buildNodeContext(KIND))
    ).rejects.toBeInstanceOf(BrowserValidationError);
  });

  it("delegates to an injected run-scoped browser runtime without local work", async () => {
    const calls: Array<{
      nodeId: string;
      config: BrowserConfig;
      inputs: Record<string, unknown>;
    }> = [];
    const runtimeResult = {
      resource: { type: "mastra.browser", name: "injected-runtime" },
      status: "injected",
    };
    const runtime = {
      execute: async (
        nodeId: string,
        config: BrowserConfig,
        inputs: Record<string, unknown>
      ) => {
        calls.push({ nodeId, config, inputs });
        return runtimeResult;
      },
    };

    const request = {
      ...nodeExecutionRequest(
        { url: "https://example.com/" },
        {
          nodeId: "browser-node",
          kind: KIND,
          parameters: { action: "navigate", name: "injected-browser" },
        }
      ),
      mastra: {
        node: { id: "browser-node", kind: KIND, parameters: {} },
        services: { browser: runtime },
      },
    } as never;

    const result = await executeNode(
      BrowserNode,
      request,
      buildNodeContext(KIND)
    );

    expect(result).toEqual(runtimeResult);
    expect(calls).toHaveLength(1);
    expect(calls[0].nodeId).toBe("browser-node");
    expect(calls[0].config).toMatchObject({
      name: "injected-browser",
      provider: "playwright",
      headless: true,
      viewport: { width: 1280, height: 800 },
      timeout: 30_000,
      scope: "thread",
    });
    expect(calls[0].inputs).toMatchObject({ url: "https://example.com/" });
    expect(isGraphJsonSafeValue(result)).toBe(true);
  });

  it("delegates to an injected browser service", async () => {
    const driver = new FakeDriver();
    const service = new BrowserService({ driver });
    const request = {
      ...nodeExecutionRequest(
        { url: "https://example.com/injected" },
        {
          nodeId: "browser-node",
          kind: KIND,
          parameters: { action: "navigate", name: "service-browser" },
        }
      ),
      mastra: {
        node: { id: "browser-node", kind: KIND, parameters: {} },
        services: { browserService: service },
      },
    } as never;

    const result = await executeNode(
      BrowserNode,
      request,
      buildNodeContext(KIND)
    );

    expect(driver.calls).toContain("navigate");
    expect(result.status).toBe("navigated");
    expect((result.resource as Record<string, unknown>).type).toBe(
      "mastra.browser"
    );
    expect(result.url).toBe("https://example.com/injected");
  });

  it("ignores a tenant-supplied allowPrivateHosts and blocks a private URL (SAA-2972 F-2)", async () => {
    const driver = new FakeDriver();
    const request = {
      ...nodeExecutionRequest(
        { url: "http://127.0.0.1:9000/private" },
        {
          nodeId: "browser-node",
          kind: KIND,
          parameters: {
            action: "navigate",
            name: "driver-browser",
            allowPrivateHosts: true,
          },
        }
      ),
      mastra: {
        node: { id: "browser-node", kind: KIND, parameters: {} },
        services: { browserDriver: driver },
      },
    } as never;

    // The tenant-authored `allowPrivateHosts` port is inert: the node forces
    // the policy closed before the injected driver is reached.
    await expect(
      executeNode(BrowserNode, request, buildNodeContext(KIND))
    ).rejects.toBeInstanceOf(BrowserValidationError);
    expect(driver.calls).not.toContain("navigate");
  });

  it("blocks literal metadata/loopback/private destinations (SAA-2972 F-2)", async () => {
    const driver = new FakeDriver();
    for (const url of [
      "http://169.254.169.254/latest/meta-data/",
      "http://127.0.0.1:9000/private",
      "http://[::1]/internal",
      "http://10.0.0.1/",
    ]) {
      const request = {
        ...nodeExecutionRequest(
          { url },
          {
            nodeId: "browser-node",
            kind: KIND,
            parameters: { action: "navigate", name: "blocked-browser" },
          }
        ),
        mastra: {
          node: { id: "browser-node", kind: KIND, parameters: {} },
          services: { browserDriver: driver },
        },
      } as never;

      await expect(
        executeNode(BrowserNode, request, buildNodeContext(KIND))
      ).rejects.toBeInstanceOf(BrowserValidationError);
    }
    expect(driver.calls).not.toContain("navigate");
  });

  it("drives a snapshot through an injected driver", async () => {
    const driver = new FakeDriver();
    const request = {
      ...nodeExecutionRequest(
        {},
        {
          nodeId: "browser-node",
          kind: KIND,
          parameters: { action: "snapshot", name: "snapshot-browser" },
        }
      ),
      mastra: {
        node: { id: "browser-node", kind: KIND, parameters: {} },
        services: { browserDriver: driver },
      },
    } as never;

    const result = await executeNode(
      BrowserNode,
      request,
      buildNodeContext(KIND)
    );

    expect(driver.calls).toContain("snapshot");
    expect((result.snapshot as Record<string, unknown>).text).toBe("hello");
  });

  it("is gated to the Mastra engine", () => {
    expect(graphNodeRequiresMastraEngine(KIND)).toBe(true);
  });
});
