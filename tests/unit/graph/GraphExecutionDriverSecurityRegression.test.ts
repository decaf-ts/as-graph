/**
 * @module as-graph/tests/unit/graph/GraphExecutionDriverSecurityRegression.test
 * @summary SAA-4718 regression evidence for the SAA-4680 driver-security and
 * DCFG fixes: prebuilt credential-validator cache bypass, concurrency cap
 * fail-closed admission and local-backend enforcement, and no ambient routing
 * to globally registered execution backends.
 */
import { describe, it, expect, afterEach } from "@jest/globals";
import type {
  GraphNodeManifest,
  GraphWorkflowDocument,
} from "../../../src/shared/graph";
import {
  GRAPH_MAX_NODE_CONCURRENCY,
  mergeGraphNativeFeatures,
} from "../../../src/shared/graph";
import type { GraphExecutionBackend } from "../../../src/engine/execution/GraphExecutionBackend";
import { GraphEngineEventSink } from "../../../src/engine/execution/GraphExecutionBackend";
import { GraphExecutionBackendRegistry } from "../../../src/engine/execution/GraphExecutionBackendRegistry";
import { GraphExecutionFrame } from "../../../src/engine/execution/GraphExecutionFrame";
import { LocalGraphExecutionBackend } from "../../../src/engine/execution/LocalGraphExecutionBackend";
import { GraphExecutionEventEmitter } from "../../../src/engine/events/GraphExecutionEventEmitter";
import { GraphExecutionEventFactory } from "../../../src/engine/events/GraphExecutionEventFactory";
import { GraphNodeExecutorRegistry } from "../../../src/engine/registry/GraphNodeExecutorRegistry";
import { defineGraphNode } from "../../../src/engine/catalog/GraphNodeRegistration";
import { createGraphValueRepository } from "../../../src/engine/store/GraphValueRepository";
import { GraphDocumentValidationError } from "../../../src/engine/validation/GraphValidationErrors";
import { GraphWorkflowDocumentValidator } from "../../../src/engine/validation/GraphWorkflowDocumentValidator";
import type { GraphCredentialAuthorizer } from "../../../src/engine/validation/GraphCredentialReferenceValidator";
import { createRamGraphAdapter } from "../../../src/ram";
import {
  bootEngine,
  demoCatalogue,
  documentEdge,
  documentNode,
  documentPort,
  freshCatalogue,
  linearDocument,
} from "./engine-fixtures";

const CREDENTIAL_MANIFEST: GraphNodeManifest = {
  kind: "test.credential-gated",
  display: { name: "test.credential-gated" },
  inputs: [{ id: "value", label: "Value", direction: "input" }],
  outputs: [{ id: "result", label: "Result", direction: "output" }],
  parameters: [
    {
      id: "credential",
      label: "Credential",
      type: "credential",
      credentialType: "api-token",
    },
  ],
  credentials: [{ type: "api-token", required: true }],
};

async function buildCredentialHarness(authorizer: GraphCredentialAuthorizer) {
  const catalogue = freshCatalogue();
  await catalogue.register(
    defineGraphNode({
      manifest: CREDENTIAL_MANIFEST,
      executor: {
        execute: async (request) => ({ result: request.inputs.value }),
      },
    })
  );
  await catalogue.register(
    defineGraphNode({
      manifest: {
        kind: "test.echo",
        display: { name: "test.echo" },
        inputs: [{ id: "value", label: "Value", direction: "input" }],
        outputs: [{ id: "result", label: "Result", direction: "output" }],
        parameters: [],
      },
      executor: {
        execute: async (request) => ({ result: request.inputs.value }),
      },
    })
  );
  const validator = new GraphWorkflowDocumentValidator({
    catalogue,
    credentialAuthorizer: authorizer,
  });
  const engine = await bootEngine({
    registry: new GraphNodeExecutorRegistry(catalogue),
    catalogue,
    documentValidator: validator,
  });
  return { engine, validator };
}

function credentialDocument(
  workflowId: string,
  credentialId = "cred-known"
): GraphWorkflowDocument {
  return {
    id: workflowId,
    name: workflowId,
    inputs: [documentPort("value")],
    outputs: [documentPort("result")],
    nodes: [
      documentNode("credential-node", "test.credential-gated", {
        credential: { credentialId, credentialType: "api-token" },
      }),
      documentNode("sink", "test.echo"),
    ],
    edges: [
      documentEdge("e0", ["workflow", "value"], ["node", "credential-node", "value"]),
      documentEdge(
        "e1",
        ["node", "credential-node", "result"],
        ["node", "sink", "value"]
      ),
      documentEdge("e2", ["node", "sink", "result"], ["workflow", "result"]),
    ],
  };
}

async function buildCountingEngine() {
  let calls = 0;
  const catalogue = freshCatalogue();
  await catalogue.register(
    defineGraphNode({
      manifest: {
        kind: "test.count",
        display: { name: "test.count" },
        inputs: [{ id: "value", label: "Value", direction: "input" }],
        outputs: [{ id: "result", label: "Result", direction: "output" }],
        parameters: [],
      },
      executor: {
        execute: async (request) => {
          calls += 1;
          return { result: request.inputs.value };
        },
      },
    })
  );
  const engine = await bootEngine({
    registry: new GraphNodeExecutorRegistry(catalogue),
    catalogue,
  });
  const document: GraphWorkflowDocument = {
    id: "concurrency-regression",
    name: "concurrency-regression",
    inputs: [documentPort("value")],
    outputs: [documentPort("result")],
    nodes: [documentNode("counter", "test.count")],
    edges: [
      documentEdge("e0", ["workflow", "value"], ["node", "counter", "value"]),
      documentEdge("e1", ["node", "counter", "result"], ["workflow", "result"]),
    ],
  };
  return { engine, document, calls: () => calls };
}

class CountingBackend implements GraphExecutionBackend<Record<string, unknown>> {
  readonly local = false;
  readonly codeMode = "unsupported" as const;
  calls = 0;

  async initialize(): Promise<void> {}

  async execute(): Promise<never> {
    this.calls += 1;
    throw new Error("ambient backend must never execute");
  }
}

afterEach(() => {
  GraphExecutionBackendRegistry.clear();
});

describe("prebuilt credential-validator preparation-cache bypass (SAA-4718)", () => {
  it("exposes contextDependent and cacheable signals from validator construction", () => {
    const catalogue = freshCatalogue();
    const plain = new GraphWorkflowDocumentValidator({ catalogue });
    expect(plain.contextDependent).toBe(false);
    expect(plain.cacheable).toBe(true);

    const authorizer: GraphCredentialAuthorizer = {
      hasCredential: () => true,
      authorize: () => true,
    };
    const guarded = new GraphWorkflowDocumentValidator({
      catalogue,
      credentialAuthorizer: authorizer,
    });
    expect(guarded.contextDependent).toBe(true);
    expect(guarded.cacheable).toBe(false);
  });

  it("re-runs stage-8 authorization on every execution of the same document and fails closed after revocation", async () => {
    let exists = true;
    const calls = { hasCredential: 0, authorize: 0 };
    const authorizer: GraphCredentialAuthorizer = {
      hasCredential: () => {
        calls.hasCredential += 1;
        return exists;
      },
      authorize: () => {
        calls.authorize += 1;
        return true;
      },
    };
    const { engine, validator } = await buildCredentialHarness(authorizer);
    expect(validator.contextDependent).toBe(true);
    expect(validator.cacheable).toBe(false);

    const document = credentialDocument("credential-cache-bypass");
    const first = await engine.execute(document, { value: 5 });
    expect(first.status).toBe("succeeded");
    expect(first.outputs.result).toBe(5);
    expect(calls).toEqual({ hasCredential: 1, authorize: 1 });

    exists = false;
    let thrown: unknown;
    try {
      await engine.execute(document, { value: 5 });
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(GraphDocumentValidationError);
    expect(
      (thrown as GraphDocumentValidationError).issues
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "credential.not-found",
          details: expect.objectContaining({ credentialId: "cred-known" }),
        }),
      ])
    );
    expect(calls).toEqual({ hasCredential: 2, authorize: 1 });
  });

  it("fails closed with credential.unauthorized when authorization is revoked between executions", async () => {
    let authorized = true;
    const calls = { hasCredential: 0, authorize: 0 };
    const authorizer: GraphCredentialAuthorizer = {
      hasCredential: () => {
        calls.hasCredential += 1;
        return true;
      },
      authorize: () => {
        calls.authorize += 1;
        return authorized;
      },
    };
    const { engine } = await buildCredentialHarness(authorizer);
    const document = credentialDocument("credential-cache-authorize-bypass");

    const first = await engine.execute(document, { value: 7 });
    expect(first.status).toBe("succeeded");
    expect(calls).toEqual({ hasCredential: 1, authorize: 1 });

    authorized = false;
    let thrown: unknown;
    try {
      await engine.execute(document, { value: 7 });
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(GraphDocumentValidationError);
    expect(
      (thrown as GraphDocumentValidationError).issues
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "credential.unauthorized",
          details: expect.objectContaining({ credentialId: "cred-known" }),
        }),
      ])
    );
    expect(calls).toEqual({ hasCredential: 2, authorize: 2 });
  });

  it("fails closed when a custom validator without a boolean cacheable signal carries an internal credentialAuthorizer", async () => {
    let exists = true;
    const calls = { hasCredential: 0, authorize: 0 };
    const authorizer: GraphCredentialAuthorizer = {
      hasCredential: () => {
        calls.hasCredential += 1;
        return exists;
      },
      authorize: () => {
        calls.authorize += 1;
        return true;
      },
    };
    const catalogue = freshCatalogue();
    await catalogue.register(
      defineGraphNode({
        manifest: CREDENTIAL_MANIFEST,
        executor: {
          execute: async (request) => ({ result: request.inputs.value }),
        },
      })
    );
    await catalogue.register(
      defineGraphNode({
        manifest: {
          kind: "test.echo",
          display: { name: "test.echo" },
          inputs: [{ id: "value", label: "Value", direction: "input" }],
          outputs: [{ id: "result", label: "Result", direction: "output" }],
          parameters: [],
        },
        executor: {
          execute: async (request) => ({ result: request.inputs.value }),
        },
      })
    );
    const real = new GraphWorkflowDocumentValidator({
      catalogue,
      credentialAuthorizer: authorizer,
    });
    const plain = {
      validate: (...args: Parameters<GraphWorkflowDocumentValidator["validate"]>) =>
        real.validate(...args),
    };
    expect("cacheable" in plain).toBe(false);
    const engine = await bootEngine({
      registry: new GraphNodeExecutorRegistry(catalogue),
      catalogue,
      documentValidator: plain as unknown as GraphWorkflowDocumentValidator,
    });
    const document = credentialDocument("credential-cache-unknown-contract");

    const first = await engine.execute(document, { value: 11 });
    expect(first.status).toBe("succeeded");
    expect(calls).toEqual({ hasCredential: 1, authorize: 1 });

    const second = await engine.execute(document, { value: 11 });
    expect(second.status).toBe("succeeded");
    expect(calls).toEqual({ hasCredential: 2, authorize: 2 });

    exists = false;
    let thrown: unknown;
    try {
      await engine.execute(document, { value: 11 });
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(GraphDocumentValidationError);
    expect(
      (thrown as GraphDocumentValidationError).issues
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "credential.not-found",
          details: expect.objectContaining({ credentialId: "cred-known" }),
        }),
      ])
    );
    expect(calls).toEqual({ hasCredential: 3, authorize: 2 });
  });
});

describe("engine caller concurrency cap (SAA-4718)", () => {
  it("rejects caller options.concurrency above the cap before execution", async () => {
    const { engine, document, calls } = await buildCountingEngine();
    await expect(
      engine.execute(
        document,
        { value: 1 },
        { concurrency: GRAPH_MAX_NODE_CONCURRENCY + 1 }
      )
    ).rejects.toMatchObject({
      graphCode: "GRAPH_DRIVER_INVALID_SELECTOR",
      details: {
        selector: "concurrency",
        concurrency: GRAPH_MAX_NODE_CONCURRENCY + 1,
        maxConcurrency: GRAPH_MAX_NODE_CONCURRENCY,
      },
    });
    expect(calls()).toBe(0);
  });

  it("rejects caller nativeFeatures.scheduler.concurrency above the cap before execution", async () => {
    const { engine, document, calls } = await buildCountingEngine();
    await expect(
      engine.execute(
        document,
        { value: 1 },
        {
          nativeFeatures: mergeGraphNativeFeatures(undefined, {
            scheduler: { concurrency: GRAPH_MAX_NODE_CONCURRENCY + 1 },
          }),
        }
      )
    ).rejects.toMatchObject({
      graphCode: "GRAPH_DRIVER_INVALID_SELECTOR",
      details: {
        concurrency: GRAPH_MAX_NODE_CONCURRENCY + 1,
        maxConcurrency: GRAPH_MAX_NODE_CONCURRENCY,
      },
    });
    expect(calls()).toBe(0);
  });

  it("accepts caller concurrency and scheduler concurrency at the cap", async () => {
    const { engine, document, calls } = await buildCountingEngine();
    const byOption = await engine.execute(
      document,
      { value: 1 },
      { concurrency: GRAPH_MAX_NODE_CONCURRENCY }
    );
    expect(byOption.status).toBe("succeeded");

    const byNative = await engine.execute(
      document,
      { value: 2 },
      {
        nativeFeatures: mergeGraphNativeFeatures(undefined, {
          scheduler: { concurrency: GRAPH_MAX_NODE_CONCURRENCY },
        }),
      }
    );
    expect(byNative.status).toBe("succeeded");
    expect(calls()).toBe(2);
  });
});

describe("LocalGraphExecutionBackend concurrency fail-closed (SAA-4718)", () => {
  it("rejects concurrency above the cap directly and never clamps or executes nodes", async () => {
    const { engine, document, calls } = await buildCountingEngine();
    const plan = await engine.planDocument(document);
    const backend = engine.client.backend as LocalGraphExecutionBackend;
    expect(backend).toBeInstanceOf(LocalGraphExecutionBackend);

    const runDirect = async (options: Record<string, unknown>) => {
      const adapter = await createRamGraphAdapter(
        `direct-backend-${Date.now()}-${Math.random()}`
      );
      const valueStore = createGraphValueRepository(adapter as never);
      const eventFactory = new GraphExecutionEventFactory();
      const emitter = new GraphExecutionEventEmitter();
      const runId = `direct-${Math.random()}`;
      const sink = new GraphEngineEventSink(emitter, eventFactory, {
        runId,
        workflowId: document.id,
        engine,
      });
      const frame = new GraphExecutionFrame(
        runId,
        plan,
        valueStore,
        eventFactory
      );
      sink.bindFrame(frame);
      await expect(
        backend.execute({
          document,
          plan,
          inputs: { value: 1 },
          options: { runId, ...options } as never,
          events: sink,
        })
      ).rejects.toMatchObject({
        graphCode: "GRAPH_DRIVER_INVALID_SELECTOR",
        details: { maxConcurrency: GRAPH_MAX_NODE_CONCURRENCY },
      });
      expect(frame.nodeResults.size).toBe(0);
    };

    await runDirect({ concurrency: GRAPH_MAX_NODE_CONCURRENCY + 1 });
    await runDirect({
      nativeFeatures: mergeGraphNativeFeatures(undefined, {
        scheduler: { concurrency: GRAPH_MAX_NODE_CONCURRENCY + 1 },
      }),
    });
    expect(calls()).toBe(0);
  });
});

describe("ambient global backend routing (SAA-4718)", () => {
  it("rejects a document selecting an ambient globally registered backend with GRAPH_DRIVER_UNKNOWN and never executes it", async () => {
    const extra = new CountingBackend();
    GraphExecutionBackendRegistry.register("ambient-extra", extra);
    const catalogue = await demoCatalogue();
    const engine = await bootEngine({
      registry: new GraphNodeExecutorRegistry(catalogue),
      catalogue,
    });
    const document = linearDocument();
    document.settings = {
      execution: { driver: "ambient-extra" } as never,
    };

    await expect(engine.execute(document, { a: 1, b: 1 })).rejects.toMatchObject(
      { graphCode: "GRAPH_DRIVER_UNKNOWN" }
    );
    expect(extra.calls).toBe(0);
  });

  it("does not route a known built-in driver id to an ambient global backend", async () => {
    const extra = new CountingBackend();
    GraphExecutionBackendRegistry.register("mastra", extra);
    const catalogue = await demoCatalogue();
    const engine = await bootEngine({
      registry: new GraphNodeExecutorRegistry(catalogue),
      catalogue,
    });
    const document = linearDocument();
    document.settings = { execution: { driver: "mastra" } as never };

    await expect(engine.execute(document, { a: 1, b: 1 })).rejects.toMatchObject(
      { graphCode: "GRAPH_DRIVER_UNAVAILABLE" }
    );
    expect(extra.calls).toBe(0);
  });
});
