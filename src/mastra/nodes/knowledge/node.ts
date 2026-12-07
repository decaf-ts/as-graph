/**
 * @module as-graph/mastra/nodes/knowledge
 * @summary First-class agent knowledge-base node (P2-03 / report 05 §2.3).
 * @description Authors a knowledge base on the canvas: the node carries a
 * JSON-safe knowledge configuration (vector-store provider, index, embedding
 * adapter, chunking, and a reference to a persisted base) and connects to the
 * agent's `knowledge` zone. `execute()` delegates the document → chunk → embed →
 * store → search lifecycle to the reusable {@link KnowledgeService} from
 * `@decaf-ts/integrations` and emits a JSON-safe {@link KnowledgeResourceDescriptor}
 * — never a live mastra/store instance. A host may inject a run-scoped knowledge
 * runtime (a live vector store / embedder) through the node execution services;
 * otherwise the built-in in-memory store and hashing embedder run the lifecycle
 * offline.
 */
import { model, option } from "@decaf-ts/decorator-validation";
import { uielement } from "@decaf-ts/ui-decorators";
import {
  KNOWLEDGE_METRICS,
  KNOWLEDGE_SPLITTERS,
  KNOWLEDGE_VECTOR_PROVIDERS,
  KnowledgeService,
  knowledgeBaseConfigFromParameters,
  knowledgeResourceDescriptorOf,
  normalizeKnowledgeBaseConfig,
  type KnowledgeBaseConfig,
  type KnowledgeChunk,
  type KnowledgeDocumentInput,
  type KnowledgeIngestResult,
  type KnowledgeMatch,
  type KnowledgeMetric,
  type KnowledgeResourceDescriptor,
  type KnowledgeSplitter,
  type KnowledgeVectorProvider,
} from "@decaf-ts/integrations/knowledge";
import { connection, input, node, output } from "../../../shared/graph";
import { GraphNode } from "../../../node/base";
import type { GraphWorkflowDocument } from "../../../shared/graph/document/GraphWorkflowDocument";
import type {
  GraphExecutionValues,
  GraphNodeExecutionRequest,
} from "../../../engine/types";
import { mastraNodeRuntimeOf } from "../MastraNodeExecutionServices";
import {
  MASTRA_AGENT_KNOWLEDGE_KIND,
  MASTRA_AGENT_KNOWLEDGE_ZONE,
} from "./constants";

/** Inputs accepted by the knowledge node. */
export type AgentKnowledgeInput = Record<string, unknown>;

/** Outputs produced by the knowledge node. */
export interface AgentKnowledgeOutput {
  /** JSON-safe descriptor of the resolved knowledge base. */
  resource: KnowledgeResourceDescriptor;
  /** Chunk ids written to the vector store by an ingest. */
  inserted?: string[];
  /** Document ids ingested in this run. */
  documentIds?: string[];
  /** Chunks produced by an ingest. */
  chunks?: KnowledgeChunk[];
  /** Best-first search matches. */
  results?: KnowledgeMatch[];
  /** The documents offered to the node (pass-through). */
  documents?: KnowledgeDocumentInput[];
}

/**
 * Optional run-scoped knowledge runtime injected by a host. When present, the
 * node delegates the lifecycle to it (so the host owns the live vector store and
 * embedder); otherwise the node runs the offline in-memory service.
 */
export interface MastraKnowledgeNodeRuntime {
  execute(
    nodeId: string,
    config: KnowledgeBaseConfig,
    inputs: Record<string, unknown>,
    document?: GraphWorkflowDocument,
    signal?: AbortSignal
  ): Promise<GraphExecutionValues>;
}

/** Reads an optional injected knowledge runtime off the node request. */
function knowledgeRuntimeOf(
  request: GraphNodeExecutionRequest<AgentKnowledgeInput>
): MastraKnowledgeNodeRuntime | undefined {
  const services = mastraNodeRuntimeOf(request)?.services as
    | { knowledge?: MastraKnowledgeNodeRuntime }
    | undefined;
  return services?.knowledge;
}

/** Reads a positive integer from an untrusted value. */
function positiveIntegerOf(value: unknown): number | undefined {
  const numeric = typeof value === "string" ? Number(value) : value;
  return typeof numeric === "number" &&
    Number.isFinite(numeric) &&
    Number.isInteger(numeric) &&
    numeric > 0
    ? numeric
    : undefined;
}

/** Reads a plain object from an untrusted value. */
function recordOf(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

/**
 * Normalizes the node's `documents` input: a string, a document record, or a
 * list of either. Entries without non-empty text are dropped.
 *
 * @param value - The untrusted documents input.
 * @returns The normalized documents.
 */
function knowledgeDocumentsOf(value: unknown): KnowledgeDocumentInput[] {
  if (value === undefined || value === null) return [];
  const entries = Array.isArray(value) ? value : [value];
  const documents: KnowledgeDocumentInput[] = [];
  for (const entry of entries) {
    if (typeof entry === "string") {
      if (entry.trim() !== "") documents.push({ text: entry });
      continue;
    }
    const record = recordOf(entry);
    if (!record) continue;
    const text = record["text"];
    if (typeof text !== "string" || text.trim() === "") continue;
    const id = typeof record["id"] === "string" ? record["id"] : undefined;
    const metadata = recordOf(record["metadata"]);
    documents.push({
      ...(id ? { id } : {}),
      text,
      ...(metadata ? { metadata: { ...metadata } } : {}),
    });
  }
  return documents;
}

/**
 * Agent knowledge node.
 *
 * The node declares configurable fields for the knowledge-base name, vector
 * store, index, embedding adapter, chunking, and a persisted-base reference; a
 * `documents` input that triggers the ingest lifecycle; a `query` input that
 * triggers a search; and a `resource` output carrying the JSON-safe descriptor.
 * One `knowledge` connection port wires it onto the agent's `knowledge` zone.
 */
@node(MASTRA_AGENT_KNOWLEDGE_KIND, {
  kind: MASTRA_AGENT_KNOWLEDGE_KIND,
  category: "Agent",
  width: 152,
  height: 128,
  labels: ["agent", "ai", "knowledge", "rag", "documents"],
  metadata: {
    title: "graph.node.agent.knowledge.name",
    description: "graph.node.agent.knowledge.description",
    shape: "rectangle",
  },
})
@model()
export class AgentKnowledgeNode extends GraphNode<
  AgentKnowledgeInput,
  AgentKnowledgeOutput
> {
  /**
   * Resolves the knowledge configuration and runs the declared lifecycle.
   *
   * A host-injected runtime owns the live store/embedder; otherwise the built-in
   * offline service ingests supplied documents, searches a supplied query, and
   * emits the JSON-safe resource descriptor. The configuration is validated
   * before any work, so an invalid provider/chunking/embedding fails closed.
   *
   * @param {GraphNodeExecutionRequest<AgentKnowledgeInput>} request - Execution request.
   * @returns {Promise<GraphExecutionValues>} The node outputs.
   */
  override async execute(
    request: GraphNodeExecutionRequest<AgentKnowledgeInput>
  ): Promise<GraphExecutionValues> {
    const config = normalizeKnowledgeBaseConfig(
      knowledgeBaseConfigFromParameters(this.knowledgeParameters(), request.nodeId)
    );
    const runtime = knowledgeRuntimeOf(request);
    if (runtime) {
      const mastra = mastraNodeRuntimeOf(request);
      return runtime.execute(
        request.nodeId,
        config,
        request.inputs,
        mastra?.document,
        mastra?.signal
      );
    }
    return this.runLifecycle(new KnowledgeService(), config, request);
  }

  /**
   * Runs the offline lifecycle over the built-in in-memory store and hashing
   * embedder: ingest each supplied document, then (when a query is supplied)
   * search the base.
   *
   * @param service - The knowledge service to drive.
   * @param config - The normalized configuration.
   * @param request - The execution request carrying the resolved inputs.
   * @returns The node outputs.
   */
  private async runLifecycle(
    service: KnowledgeService,
    config: KnowledgeBaseConfig,
    request: GraphNodeExecutionRequest<AgentKnowledgeInput>
  ): Promise<GraphExecutionValues> {
    const inputs = request.inputs ?? {};
    const documents = knowledgeDocumentsOf(inputs["documents"]);
    const output: AgentKnowledgeOutput & GraphExecutionValues = {
      resource: knowledgeResourceDescriptorOf(config),
    };
    if (documents.length) {
      const ingested: KnowledgeIngestResult[] = [];
      for (const document of documents) {
        ingested.push(await service.ingestDocument(config, document));
      }
      output.inserted = ingested.flatMap((result) => result.chunkIds);
      output.documentIds = ingested.map((result) => result.documentId);
      output.chunks = ingested.flatMap((result) => result.chunks);
      output.documents = documents;
    }
    const query = inputs["query"];
    if (typeof query === "string" && query.trim() !== "") {
      const topK =
        positiveIntegerOf(inputs["topK"]) ??
        this.topK ??
        config.topK;
      const filter = recordOf(inputs["filter"]);
      output.results = await service.search(config, query, {
        ...(topK !== undefined ? { topK } : {}),
        ...(filter ? { filter } : {}),
      });
    }
    return output;
  }

  /**
   * Returns the node's authored fields as the JSON-safe parameter record the
   * configuration mapper reads.
   *
   * @returns The authored knowledge parameters.
   */
  knowledgeParameters(): Record<string, unknown> {
    return this as unknown as Record<string, unknown>;
  }

  /**
   * Reference to a persisted knowledge-base row. When set and a host knowledge
   * runtime with persistence is injected, the stored configuration is
   * authoritative.
   */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.agent.knowledge.fields.knowledgeBaseId.label",
    type: "text",
  })
  @input({ handle: "knowledgeBaseId", userControlled: true })
  knowledgeBaseId?: string;

  /** Human-readable knowledge-base name (defaults to the node id). */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.agent.knowledge.fields.name.label",
    type: "text",
  })
  @input({ handle: "name", userControlled: true })
  name?: string;

  /** Optional prose description shown to agents as context. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.agent.knowledge.fields.description.label",
    type: "textarea",
  })
  @input({ handle: "description", userControlled: true })
  description?: string;

  /** The selected vector-store provider. */
  @option([...KNOWLEDGE_VECTOR_PROVIDERS])
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.agent.knowledge.fields.provider.label",
    type: "select",
  })
  @input({ handle: "provider", userControlled: true })
  provider?: KnowledgeVectorProvider;

  /** The index/collection name within the store. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.agent.knowledge.fields.indexName.label",
    type: "text",
  })
  @input({ handle: "indexName", userControlled: true })
  indexName?: string;

  /** The embedding dimension the index is created with. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.agent.knowledge.fields.dimension.label",
    type: "number",
  })
  @input({ handle: "dimension", userControlled: true })
  dimension?: number;

  /** The similarity metric the index is created with. */
  @option([...KNOWLEDGE_METRICS])
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.agent.knowledge.fields.metric.label",
    type: "select",
  })
  @input({ handle: "metric", userControlled: true })
  metric?: KnowledgeMetric;

  /** The target chunk size in characters. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.agent.knowledge.fields.chunkSize.label",
    type: "number",
  })
  @input({ handle: "chunkSize", userControlled: true })
  chunkSize?: number;

  /** How many characters adjacent chunks overlap. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.agent.knowledge.fields.chunkOverlap.label",
    type: "number",
  })
  @input({ handle: "chunkOverlap", userControlled: true })
  chunkOverlap?: number;

  /** The splitter used to find chunk boundaries. */
  @option([...KNOWLEDGE_SPLITTERS])
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.agent.knowledge.fields.splitter.label",
    type: "select",
  })
  @input({ handle: "splitter", userControlled: true })
  splitter?: KnowledgeSplitter;

  /** The embedding provider discriminator (e.g. `openai`, `hash`). */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.agent.knowledge.fields.embeddingProvider.label",
    type: "text",
  })
  @input({ handle: "embeddingProvider", userControlled: true })
  embeddingProvider?: string;

  /** The provider-specific embedding model id. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.agent.knowledge.fields.embeddingModel.label",
    type: "text",
  })
  @input({ handle: "embeddingModel", userControlled: true })
  embeddingModel?: string;

  /** How many matches a search returns by default. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.agent.knowledge.fields.topK.label",
    type: "number",
  })
  @input({ handle: "topK", userControlled: true })
  topK?: number;

  /** Typed JSON-safe metadata. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.agent.knowledge.fields.metadata.label",
    type: "object",
  })
  @input({ handle: "metadata", userControlled: true, type: "object" })
  metadata?: Record<string, unknown>;

  /**
   * Documents to ingest: a string, a `{ text, id?, metadata? }` record, or a
   * list of either. Supplying documents runs the ingest lifecycle.
   */
  @input({ handle: "documents" })
  documentsInput?: unknown;

  /** Query text to embed and search the base with. */
  @input({ handle: "query" })
  query?: unknown;

  /** Metadata filter applied to a search. */
  @input({ handle: "filter" })
  filter?: unknown;

  /** JSON-safe descriptor of the resolved knowledge base. */
  @output({ handle: "resource" })
  resource?: KnowledgeResourceDescriptor;

  /** Output carrying the chunk ids inserted by an ingest. */
  @output({ handle: "inserted" })
  insertedOut?: string[];

  /** Output carrying the document ids ingested in this run. */
  @output({ handle: "documentIds" })
  documentIdsOut?: string[];

  /** Output carrying the chunks produced by an ingest. */
  @output({ handle: "chunks" })
  chunksOut?: KnowledgeChunk[];

  /** Output carrying the best-first search matches. */
  @output({ handle: "results" })
  resultsOut?: KnowledgeMatch[];

  /** Connection to the agent's `knowledge` zone. */
  @connection({
    category: MASTRA_AGENT_KNOWLEDGE_ZONE,
    handle: "knowledge",
  })
  knowledge!: unknown;
}

/** All built-in knowledge node constructors. */
export const GRAPH_AGENT_KNOWLEDGE_NODES = [AgentKnowledgeNode] as const;
