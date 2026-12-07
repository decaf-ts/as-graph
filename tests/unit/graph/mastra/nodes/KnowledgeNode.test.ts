/**
 * @module as-graph/tests/unit/graph/mastra/nodes/KnowledgeNode
 * @summary Unit coverage for the P2-03 `core.agent.knowledge` node: it publishes
 * a compiled manifest (Agent category, `resource`/ingest/search outputs,
 * `knowledge` connection port), resolves its authored fields into a JSON-safe
 * `mastra.knowledge` descriptor, runs the offline lifecycle, fails closed on an
 * invalid configuration, and delegates to an injected knowledge runtime.
 */
import { describe, it, expect } from "@jest/globals";
import { isGraphJsonSafeValue } from "../../../../../src/shared/graph";
import {
  MASTRA_NODE_CLASSES_BY_KIND,
  MASTRA_NODE_MANIFESTS_BY_KIND,
} from "../../../../../src/mastra/nodes";
import { AgentKnowledgeNode } from "../../../../../src/mastra/nodes/knowledge/node";
import {
  MASTRA_AGENT_KNOWLEDGE_KIND,
  MASTRA_AGENT_KNOWLEDGE_ZONE,
} from "../../../../../src/mastra/nodes/knowledge/constants";
import { KnowledgeValidationError } from "@decaf-ts/integrations/knowledge";
import {
  executeNode,
  nodeExecutionRequest,
} from "../../engine-fixtures";
import { buildNodeContext } from "../../nodes/node-test-utils";

const KIND = MASTRA_AGENT_KNOWLEDGE_KIND;

describe("AgentKnowledgeNode manifest (P2-03)", () => {
  it("registers the canonical kind with the expected manifest shape", () => {
    const manifest = MASTRA_NODE_MANIFESTS_BY_KIND[KIND];
    expect(manifest).toBeDefined();
    expect(manifest.kind).toBe(KIND);
    expect(manifest.kind).toBe("core.agent.knowledge");
    expect(manifest.display.category).toBe("Agent");

    const inputIds = manifest.inputs.map((port) => port.id);
    expect(inputIds).toEqual(
      expect.arrayContaining([
        "knowledgeBaseId",
        "name",
        "description",
        "provider",
        "indexName",
        "dimension",
        "metric",
        "chunkSize",
        "chunkOverlap",
        "splitter",
        "embeddingProvider",
        "embeddingModel",
        "topK",
        "metadata",
        "documents",
        "query",
        "filter",
      ])
    );

    const outputIds = manifest.outputs.map((port) => port.id);
    expect(outputIds).toEqual(
      expect.arrayContaining([
        "resource",
        "inserted",
        "documentIds",
        "chunks",
        "results",
      ])
    );

    const connections = manifest.connections ?? [];
    expect(connections.map((port) => port.id)).toEqual(["knowledge"]);
    expect(connections[0].category).toBe(MASTRA_AGENT_KNOWLEDGE_ZONE);
    expect(connections[0].category).toBe("knowledge");

    expect(MASTRA_NODE_CLASSES_BY_KIND[KIND]).toBe(AgentKnowledgeNode);
  });

  it("is JSON-safe and round-trips through JSON", () => {
    const manifest = MASTRA_NODE_MANIFESTS_BY_KIND[KIND];
    expect(isGraphJsonSafeValue(manifest)).toBe(true);
    expect(JSON.parse(JSON.stringify(manifest))).toEqual(manifest);
  });
});

describe("AgentKnowledgeNode.execute (P2-03)", () => {
  it("emits a JSON-safe mastra.knowledge descriptor for a config-only run", async () => {
    const request = nodeExecutionRequest(
      {},
      {
        nodeId: "knowledge-node",
        kind: KIND,
        parameters: { name: "agent-kb", provider: "memory" },
      }
    );

    const result = await executeNode(
      AgentKnowledgeNode,
      request,
      buildNodeContext(KIND)
    );
    const resource = result.resource as Record<string, unknown>;

    expect(resource.type).toBe("mastra.knowledge");
    expect(resource.provider).toBe("memory");
    expect(resource.name).toBe("agent-kb");
    expect(typeof resource.indexName).toBe("string");
    expect(isGraphJsonSafeValue(resource)).toBe(true);
    expect(JSON.parse(JSON.stringify(resource))).toEqual(resource);

    // A config-only run performs no ingest or search.
    expect(result.inserted).toBeUndefined();
    expect(result.documentIds).toBeUndefined();
    expect(result.chunks).toBeUndefined();
    expect(result.results).toBeUndefined();
  });

  it("ingests documents and searches them in the offline lifecycle", async () => {
    const request = nodeExecutionRequest(
      {
        documents:
          "alpha beta gamma delta alpha epsilon zeta eta theta alpha iota",
        query: "alpha",
      },
      {
        nodeId: "knowledge-ingest",
        kind: KIND,
        parameters: {
          provider: "memory",
          chunkSize: 20,
          chunkOverlap: 4,
          topK: 3,
        },
      }
    );

    const result = await executeNode(
      AgentKnowledgeNode,
      request,
      buildNodeContext(KIND)
    );
    const inserted = result.inserted as string[];
    const documentIds = result.documentIds as string[];
    const chunks = result.chunks as unknown[];
    const results = result.results as unknown[];

    expect(Array.isArray(inserted)).toBe(true);
    expect(inserted.length).toBeGreaterThan(1);
    expect(Array.isArray(documentIds)).toBe(true);
    expect(documentIds).toHaveLength(1);
    expect(Array.isArray(chunks)).toBe(true);
    expect(chunks).toHaveLength(inserted.length);
    expect(Array.isArray(results)).toBe(true);
    expect(results.length).toBeGreaterThan(0);
  });

  it("accepts a list of documents and honors explicit document ids", async () => {
    const request = nodeExecutionRequest(
      {
        documents: [
          { id: "explicit-doc", text: "alpha beta gamma delta" },
          "epsilon zeta eta theta",
        ],
        query: "alpha",
      },
      {
        nodeId: "knowledge-list",
        kind: KIND,
        parameters: { provider: "memory", chunkSize: 20, chunkOverlap: 0 },
      }
    );

    const result = await executeNode(
      AgentKnowledgeNode,
      request,
      buildNodeContext(KIND)
    );
    const documentIds = result.documentIds as string[];
    expect(documentIds).toHaveLength(2);
    expect(documentIds).toContain("explicit-doc");
  });

  it("fails closed on an invalid chunking configuration", async () => {
    const request = nodeExecutionRequest(
      {},
      {
        nodeId: "bad-knowledge",
        kind: KIND,
        parameters: { chunkSize: 10, chunkOverlap: 20 },
      }
    );

    await expect(
      executeNode(AgentKnowledgeNode, request, buildNodeContext(KIND))
    ).rejects.toBeInstanceOf(KnowledgeValidationError);
  });

  it("delegates to an injected run-scoped knowledge runtime", async () => {
    const calls: Array<{
      nodeId: string;
      config: unknown;
      inputs: Record<string, unknown>;
      document: unknown;
      signal: unknown;
    }> = [];
    const runtimeResult = {
      resource: { type: "mastra.knowledge", name: "injected-runtime" },
    };
    const runtime = {
      execute: async (
        nodeId: string,
        config: unknown,
        inputs: Record<string, unknown>,
        document?: unknown,
        signal?: unknown
      ) => {
        calls.push({ nodeId, config, inputs, document, signal });
        return runtimeResult;
      },
    };

    const request = {
      ...nodeExecutionRequest(
        { documents: "hello world", query: "hello" },
        {
          nodeId: "knowledge-node",
          kind: KIND,
          parameters: { name: "kb-injected", provider: "memory" },
        }
      ),
      mastra: {
        node: { id: "knowledge-node", kind: KIND, parameters: {} },
        services: { knowledge: runtime },
      },
    } as never;

    const result = await executeNode(
      AgentKnowledgeNode,
      request,
      buildNodeContext(KIND)
    );

    expect(result).toEqual(runtimeResult);
    expect(calls).toHaveLength(1);
    expect(calls[0].nodeId).toBe("knowledge-node");
    expect(calls[0].config).toMatchObject({
      name: "kb-injected",
      provider: "memory",
    });
    expect(calls[0].inputs).toMatchObject({
      documents: "hello world",
      query: "hello",
    });
  });
});
