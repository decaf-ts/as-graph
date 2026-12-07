/**
 * @module as-graph/mastra/MastraAgentStepHandler
 * @summary Real `core.agent` execution for the mastra backend (SAA-837 M1).
 * @description Builds the run-scoped agent runtime and binds it to the
 * `core.agent` node class through the single step adapter. The runtime resolves
 * the agent configured for the node (from the host's agent map or an injected
 * factory), invokes it with the node's resolved `prompt` input, and projects the
 * agent result onto the canonical `response`/`actions` outputs; the node's
 * `execute()` is the single implementation of the declared semantics. Execution
 * fails closed with {@link GRAPH_MASTRA_AGENT_UNAVAILABLE} when no agent (or no
 * agent runtime) is available, so the engine never reports a fabricated agent
 * result. When the compiled document wires processor/guardrail nodes onto the
 * agent's `inputProcessors`/`outputProcessors` zones (SAA-836 M5), the runtime
 * resolves them into real `@mastra/core/processors` instances and applies them
 * as mastra's per-run processor overrides (R3). When the document wires
 * memory provider nodes onto the agent's `memory` zone (SAA-836 M2), the
 * runtime resolves them into live mastra-native `Memory` instances, hands them
 * to the agent factory for construction-time attachment, and binds the
 * invocation to the configured thread via mastra's per-run `memory` option.
 * When the node declares a `structuredOutput` definition (SAA-836 S1), the
 * runtime resolves it into mastra's per-run `structuredOutput` generate option
 * through the backend structured-output contract (see
 * {@link MastraStructuredOutput}) and the resolved Zod schema drives and
 * validates the response.
 *
 * The runtime is deliberately expressed as a port ({@link MastraAgentRuntime}):
 * the backend passes the config-backed implementation, while tests can inject a
 * deterministic fake agent without a model provider or credentials.
 */
import type { MastraVector } from "@mastra/core/vector";
import { GraphExecutionError } from "../engine/errors/GraphExecutionError";
import type { GraphNodeInstance } from "../shared/graph/document/GraphNodeInstance";
import type { GraphWorkflowDocument } from "../shared/graph/document/GraphWorkflowDocument";
import {
  GRAPH_MASTRA_AGENT_UNAVAILABLE,
  GRAPH_MASTRA_MEMORY_UNAVAILABLE,
  type MastraNodeStepHandler,
} from "./types";
import {
  graphModelAdapterOf,
  mastraModelConfigOf,
  type MastraModelAdapterConfig,
} from "./MastraAgentModelAdapter";
import {
  connectedMastraMemoryWiringOf,
  resolveMastraMemory,
  type MastraAgentMemoryWiring,
  type MastraMemoryConfig,
  type MastraMemoryEmbedder,
  type MastraMemoryEmbeddingWiring,
  type MastraMemoryStorageBindings,
} from "./MastraMemory";
import {
  connectedMastraZoneWiringOf,
  isMastraAgentZoneWiringEmpty,
  type MastraAgentZoneWiring,
  type MastraSubAgentWiring,
} from "./MastraAgentZones";
import {
  resolveAgentWiredProcessors,
  type MastraAgentWiredProcessors,
  type MastraProcessorModelResolver,
} from "./MastraAgentProcessors";
import {
  mastraStructuredOutputOf,
  type MastraDecafModelResolver,
  type MastraResolvedStructuredOutput,
} from "./MastraStructuredOutput";
import type { MastraAgentNodeRuntime } from "./nodes/MastraNodeExecutionServices";
import { createMastraNodeStepHandler } from "./nodes/MastraNodeStepAdapter";
import { AgentNode } from "./nodes/agent/node";

/**
 * Host port that performs the actual agent invocation for one `core.agent` node.
 * The backend supplies a config-backed implementation; tests supply a fake.
 */
export interface MastraAgentRuntime {
  /**
   * Runs the agent configured for `node` against the node's resolved inputs.
   *
   * @param node - The canonical node instance (carries the model-adapter config).
   * @param inputData - The resolved node input values (`prompt`, …).
   * @param signal - The step's abort signal, when the runtime supplies one.
   * @param processors - The wired processor pipelines (SAA-836 M5) resolved
   *   from the agent node's `inputProcessors`/`outputProcessors` zones, when
   *   the document declares any. Applied by the config-backed runtime as
   *   mastra's per-run processor overrides (R3).
   * @param memories - The live mastra memories resolved from the agent node's
   *   wired `memory` zone (SAA-836 M2), when any memory provider is connected.
   * @param structuredOutput - The structured-output option resolved from the
   *   node's `structuredOutput` definition (SAA-836 S1), when the node
   *   declares one. Applied by the config-backed runtime as mastra's
   *   per-run `structuredOutput` option.
   * @returns The canonical agent outputs (`response`, `actions`).
   */
  execute(
    node: GraphNodeInstance,
    inputData: Record<string, unknown>,
    signal?: AbortSignal,
    processors?: MastraAgentWiredProcessors,
    memories?: readonly MastraAgentMemoryWiring[],
    structuredOutput?: MastraResolvedStructuredOutput,
    zones?: MastraAgentZoneWiring
  ): Promise<Record<string, unknown>>;
}

/** Options a {@link createMastraAgentStepHandler} handler set is built with. */
export interface MastraAgentStepHandlerOptions {
  /** The agent runtime; when omitted, `core.agent` fails closed. */
  runtime?: MastraAgentRuntime;
  /**
   * Host hook resolving the classifier model a model-carrying wired processor
   * or guardrail runs on (SAA-836 M5, R1). Forwarded to the processor
   * resolution; when omitted, the composed `<provider>/<modelId>` id is used
   * for model-carrying processors that accept one. `modelSelection` requires
   * this hook (mastra validates a structural decision model).
   */
  resolveProcessorModel?: MastraProcessorModelResolver;
  /**
   * Host decaf-model registry resolving a structured-output definition's model
   * name to its constructor (SAA-836 S1). The resolved model converts to the
   * mastra Zod schema through `@decaf-ts/as-zod` (the single conversion path).
   * When omitted, a definition that references a model by name fails closed.
   */
  resolveModel?: MastraDecafModelResolver;
  /**
   * Host bindings for mastra-native memory storage backends beyond the built-in
   * in-memory/LibSQL/Postgres resolution (SAA-749 Stage 4).
   */
  memoryStorageBindings?: MastraMemoryStorageBindings;
}

/**
 * Host-provided resolution of a live `@mastra/core` agent. Either a named agent
 * map (keyed by `<provider>/<modelId>`, model id, or node id) or a factory that
 * builds one from the node's model-adapter config, or both.
 */
export interface MastraAgentFactoryOptions {
  /** Named mastra agents keyed by model id or node id. */
  agents?: Record<string, unknown>;
  /**
   * Builds a live agent from the node's model-adapter config. Called only when
   * the named map has no matching entry.
   *
   * @param adapter - The validated model-adapter config, when present.
   * @param node - The canonical node instance.
   * @param memories - The live mastra memories resolved from the agent node's
   *   wired `memory` zone (SAA-836 M2), for factories that attach memory at
   *   construction; absent when no memory provider is wired.
   * @returns The live mastra agent (or a thenable of one).
   */
  createAgent?: (
    adapter: MastraModelAdapterConfig | undefined,
    node: GraphNodeInstance,
    memories?: readonly unknown[],
    zones?: MastraAgentZoneWiring
  ) => unknown | Promise<unknown>;
  /**
   * Optional named memory map (SAA-836 M2), keyed by the wiring memory node's
   * id, its config id, or its provider. Consulted before {@link createMemory}
   * and the built-in resolution.
   */
  memories?: Record<string, unknown>;
  /**
   * Optional factory building a live mastra memory from a wired memory node's
   * config (SAA-836 M2). Consulted after the {@link memories} map and before
   * the built-in mastra-native wrap.
   */
  createMemory?: (
    config: MastraMemoryConfig,
    node: GraphNodeInstance
  ) => unknown | Promise<unknown>;
  /**
   * Host bindings for the mastra-native storage backends of the memory matrix
   * (SAA-749 Stage 4); forwarded to the built-in memory resolution.
   */
  memoryStorageBindings?: MastraMemoryStorageBindings;
  /**
   * Host-supplied mastra vector store for memories that enable semantic recall
   * (SAA-749 Stage 4); forwarded to the built-in memory resolution. Without it
   * a semantic-recall memory fails closed with
   * `GRAPH_MASTRA_MEMORY_VECTOR_REQUIRED`.
   */
  memoryVectorStore?: MastraVector;
  /** Host-supplied embedding model used by semantic recall, when needed. */
  memoryEmbedder?: MastraMemoryEmbedder;
  /**
   * Builds the embedding model for an embedding node wired onto a memory's
   * `embedding` zone. Defaults to mastra's model router id
   * `<provider>/<modelId>`.
   */
  resolveMemoryEmbedder?: (
    embedding: MastraMemoryEmbeddingWiring
  ) => MastraMemoryEmbedder | Promise<MastraMemoryEmbedder>;
}

/**
 * Extracts the prompt the agent is invoked with. Prefers the resolved `prompt`
 * input, then a `message` input (chat triggers), then the node's configured
 * `prompt` parameter, and finally an empty string.
 *
 * @param node - The canonical node instance.
 * @param inputData - The resolved node input values.
 * @returns The prompt string.
 */
function promptOf(
  node: GraphNodeInstance,
  inputData: Record<string, unknown>
): string {
  const candidates = [
    inputData["prompt"],
    inputData["message"],
    node.parameters?.["prompt"],
  ];
  for (const candidate of candidates) {
    if (typeof candidate === "string") return candidate;
  }
  // Structured data routed onto the prompt (a record or a list from a data
  // node) is sent as JSON instead of being dropped for an empty prompt.
  for (const candidate of candidates) {
    if (candidate === undefined || candidate === null) continue;
    if (typeof candidate === "object") return JSON.stringify(candidate);
    return String(candidate);
  }
  return "";
}

/**
 * Projects a mastra agent result onto the canonical `response`/`actions`
 * outputs. Tolerates the common result shapes (`text`, `response`,
 * `toolCalls`, `toolResults`, `steps`) without inventing data.
 *
 * @param result - The raw agent result.
 * @returns The canonical output values.
 */
function agentOutputOf(result: unknown): Record<string, unknown> {
  if (typeof result === "string") {
    return { response: result, actions: [] };
  }
  const record =
    result && typeof result === "object" && !Array.isArray(result)
      ? (result as Record<string, unknown>)
      : {};
  const text = record["text"] ?? record["response"];
  const actions = record["toolCalls"] ?? record["toolResults"] ?? record["steps"];
  return {
    response: typeof text === "string" ? text : "",
    actions: Array.isArray(actions) ? actions : [],
    // The parsed structured output, when the node declares one.
    ...(record["object"] !== undefined && record["object"] !== null
      ? { object: record["object"] }
      : {}),
  };
}

/**
 * A wired memory resolved for one agent run: the live mastra memory plus the
 * effective config that produced it — the inline wiring config with a persisted
 * `memoryConfigId` row merged underneath it (inline fields win). Host-supplied
 * memories (map/factory) carry the inline config unchanged.
 */
interface ResolvedWiredMemory {
  /** The live mastra memory. */
  memory: unknown;
  /** The effective config that produced {@link memory}. */
  config: MastraMemoryConfig;
  /** The id of the wiring node that contributed this memory. */
  nodeId: string;
}

/**
 * Resolves the live mastra memories for the wired `memory` zone (SAA-836 M2).
 * Per wiring entry, resolution order: the host memory map (by wiring node id,
 * config id, then provider), the host factory, then the built-in mastra-native
 * wrap. Fails closed with {@link GRAPH_MASTRA_MEMORY_UNAVAILABLE} when nothing
 * resolves — a wired memory provider must never silently vanish.
 *
 * Each entry carries the effective config that produced its live memory: for
 * the built-in wrap that is the persisted config merged under the inline one,
 * so the stored `threadId`/`resourceId` of a `memoryConfigId`-only node reach
 * the invocation's thread binding instead of being dropped.
 *
 * @param options - The factory options (memory map and/or factory).
 * @param wiring - The memory provider nodes wired to the agent.
 * @returns The resolved live memories with their effective configs, in wiring order.
 * @throws {GraphExecutionError} when an entry resolves to nothing.
 */
async function resolveWiredMemories(
  options: MastraAgentFactoryOptions,
  wiring: readonly MastraAgentMemoryWiring[]
): Promise<ResolvedWiredMemory[]> {
  const resolved: ResolvedWiredMemory[] = [];
  for (const entry of wiring) {
    const keys = [entry.node.id, entry.config.id, entry.config.provider];
    let memory: unknown;
    // Host-supplied memories are used as-is; the effective config is the
    // inline wiring config (no persisted row is resolved for them).
    let config: MastraMemoryConfig = entry.config;
    if (options.memories) {
      for (const key of keys) {
        if (key && options.memories[key] !== undefined) {
          memory = options.memories[key];
          break;
        }
      }
    }
    if ((memory === undefined || memory === null) && options.createMemory) {
      memory = await options.createMemory(entry.config, entry.node);
    }
    if (memory === undefined || memory === null) {
      const live = await resolveMastraMemory(entry.config, {
        ...(options.memoryStorageBindings
          ? { storageBindings: options.memoryStorageBindings }
          : {}),
        ...(options.memoryVectorStore
          ? { vector: options.memoryVectorStore }
          : {}),
        // The memory's own `embedding` zone wins over the host embedder.
        ...(entry.embedding
          ? {
              embedder: (options.resolveMemoryEmbedder
                ? await options.resolveMemoryEmbedder(entry.embedding)
                : `${entry.embedding.provider}/${entry.embedding.modelId}`) as MastraMemoryEmbedder,
            }
          : options.memoryEmbedder !== undefined
            ? { embedder: options.memoryEmbedder }
            : {}),
      });
      memory = live.memory;
      // The descriptor reflects the effective (stored + inline) config, so a
      // `memoryConfigId`-only node inherits its stored thread/resource here.
      config = {
        ...entry.config,
        ...(live.descriptor.threadId !== undefined
          ? { threadId: live.descriptor.threadId }
          : {}),
        ...(live.descriptor.resourceId !== undefined
          ? { resourceId: live.descriptor.resourceId }
          : {}),
      };
    }
    if (memory === undefined || memory === null) {
      throw new GraphExecutionError(
        `Memory provider node '${entry.node.id}' wired to agent '${entry.node.id}' resolved no mastra memory`,
        GRAPH_MASTRA_MEMORY_UNAVAILABLE,
        { nodeId: entry.node.id, provider: entry.config.provider }
      );
    }
    resolved.push({ memory, config, nodeId: entry.node.id });
  }
  return resolved;
}

/**
 * Builds mastra's per-run `memory` generate option (SAA-836 M2) from the
 * resolved wired memories: the first entry whose effective config carries a
 * `threadId` binds the invocation to that thread (and resource id, when
 * configured). The effective config includes a persisted `memoryConfigId`'s
 * stored thread, so a reference-only node binds to the stored conversation.
 * Fails closed when no wired memory declares a thread — mastra's
 * `AgentMemoryOption` requires one, and a thread-less memory binding would
 * fabricate conversation semantics.
 *
 * @param wiring - The resolved wired memories (live memory plus effective config).
 * @returns The generate `memory` option.
 * @throws {GraphExecutionError} when no wired memory configures a thread id.
 */
function memoryGenerateOptionOf(
  wiring: readonly ResolvedWiredMemory[]
): { thread: string; resource?: string } {
  for (const entry of wiring) {
    if (typeof entry.config.threadId === "string" && entry.config.threadId) {
      return entry.config.resourceId
        ? { thread: entry.config.threadId, resource: entry.config.resourceId }
        : { thread: entry.config.threadId };
    }
  }
  throw new GraphExecutionError(
    `Memory provider node '${wiring[0]?.nodeId ?? ""}' wired to the agent declares no threadId, so the invocation cannot bind to a conversation thread`,
    GRAPH_MASTRA_MEMORY_UNAVAILABLE,
    { nodeId: wiring[0]?.nodeId ?? "" }
  );
}

/**
 * Copies a zone wiring with the live memories of every (nested) sub-agent
 * resolved, the same way the supervisor's own memories are. The cached
 * wiring is left untouched — live memories belong to one run.
 *
 * @param options - The factory options.
 * @param zones - The supervisor's zone wiring.
 * @returns The wiring with `memories` set on each sub-agent.
 */
async function withSubAgentMemories(
  options: MastraAgentFactoryOptions,
  zones: MastraAgentZoneWiring
): Promise<MastraAgentZoneWiring> {
  if (zones.subAgents.length === 0) return zones;
  const subAgents: MastraSubAgentWiring[] = [];
  for (const entry of zones.subAgents) {
    subAgents.push({
      ...entry,
      wiring: await withSubAgentMemories(options, entry.wiring),
      ...(entry.memoryWiring.length
        ? {
            memories: (
              await resolveWiredMemories(options, entry.memoryWiring)
            ).map((resolved) => resolved.memory),
          }
        : {}),
    });
  }
  return { ...zones, subAgents };
}

/**
 * Resolves the processors wired onto every (nested) sub-agent's processor
 * zones; a sub-agent applies them from construction.
 *
 * @param document - The document being executed.
 * @param zones - The supervisor's zone wiring (updated in place, cached).
 * @param resolveProcessorModel - Host classifier-model resolver.
 */
async function resolveSubAgentProcessors(
  document: GraphWorkflowDocument,
  zones: MastraAgentZoneWiring,
  resolveProcessorModel: MastraProcessorModelResolver | undefined
): Promise<void> {
  for (const entry of zones.subAgents) {
    if (!entry.processors) {
      entry.processors = await resolveAgentWiredProcessors(
        document,
        entry.nodeId,
        resolveProcessorModel
      );
    }
    await resolveSubAgentProcessors(document, entry.wiring, resolveProcessorModel);
  }
}

/**
 * Resolves the live agent for a node from the factory options.
 *
 * @param options - The factory options.
 * @param adapter - The node's validated model-adapter config, when present.
 * @param node - The canonical node instance.
 * @param memories - The live mastra memories resolved from the agent node's
 *   wired `memory` zone (SAA-836 M2), when any memory provider is connected.
 * @returns The live agent, or `undefined` when none can be resolved.
 */
async function resolveAgent(
  options: MastraAgentFactoryOptions,
  adapter: MastraModelAdapterConfig | undefined,
  node: GraphNodeInstance,
  memories?: readonly unknown[],
  zones?: MastraAgentZoneWiring
): Promise<{ agent: unknown; owned: boolean }> {
  const agents = options.agents;
  if (agents) {
    const keys = [
      adapter ? `${adapter.provider}/${adapter.modelId}` : undefined,
      adapter?.modelId,
      node.id,
      node.kind,
    ];
    for (const key of keys) {
      if (key && agents[key] !== undefined) {
        return { agent: agents[key], owned: false };
      }
    }
  }
  if (options.createAgent) {
    return {
      agent: await options.createAgent(adapter, node, memories, zones),
      owned: true,
    };
  }
  return { agent: undefined, owned: false };
}

/**
 * Releases a factory-built agent's per-run resources (SAA-2675 F6 / R1).
 *
 * The default `createMastraGraphAgentFactory` attaches a non-enumerable
 * `dispose()` that tears down every workspace and sandbox it resolved for the
 * agent (including sub-agents). Only agents this runtime built itself are
 * disposed here; a named/host-owned agent is reused across runs and is never
 * torn down by the step.
 *
 * @param agent - The live agent to dispose, when it exposes a `dispose()`.
 */
async function disposeOwnedAgent(agent: unknown): Promise<void> {
  const dispose = (agent as { dispose?: unknown }).dispose;
  if (typeof dispose === "function") {
    await (dispose as () => unknown).call(agent);
  }
}

/**
 * Builds the config-backed {@link MastraAgentRuntime}: resolves the node's agent
 * and invokes it via `agent.generate(prompt, options)`, where the options carry
 * the caller's `abortSignal` plus the per-run mastra options the step resolved —
 * wired `inputProcessors`/`outputProcessors` overrides (SAA-836 M5), the wired
 * memory thread binding (SAA-836 M2), and the `structuredOutput` option
 * (SAA-836 S1) with the as-zod-derived Zod schema. The result is projected onto
 * the canonical outputs. Fails closed when the resolved agent is missing or
 * exposes no `generate` method.
 *
 * @param options - The named-agent map and/or agent factory.
 * @returns The runtime the agent step delegates to.
 */
export function createMastraAgentRuntimeFromConfig(
  options: MastraAgentFactoryOptions = {}
): MastraAgentRuntime {
  return {
    async execute(
      node,
      inputData,
      signal,
      processors,
      memories,
      structuredOutput,
      zones
    ) {
      const adapter = graphModelAdapterOf(node);
      // SAA-836 M2: resolve the memories wired onto the agent's `memory` zone
      // before the agent itself, so a factory can attach them at construction.
      const wiredMemories =
        memories && memories.length
          ? await resolveWiredMemories(options, memories)
          : undefined;
      const { agent, owned } = await resolveAgent(
        options,
        adapter,
        node,
        wiredMemories?.map((resolved) => resolved.memory),
        zones ? await withSubAgentMemories(options, zones) : zones
      );
      if (agent === undefined || agent === null) {
        throw new GraphExecutionError(
          `No mastra agent is available for node '${node.id}' (kind '${node.kind}')`,
          GRAPH_MASTRA_AGENT_UNAVAILABLE,
          {
            nodeId: node.id,
            kind: node.kind,
            ...(adapter ? { model: mastraModelConfigOf(adapter).id } : {}),
          }
        );
      }
      const generate = (agent as { generate?: unknown }).generate;
      if (typeof generate !== "function") {
        // SAA-2675 R1-A: this fail-closed throw happens after `resolveAgent`
        // claimed ownership of a factory-built agent, so release it before
        // throwing. Best-effort: the original fail-closed error must win, so a
        // cleanup failure is swallowed rather than masking it.
        if (owned) {
          try {
            await disposeOwnedAgent(agent);
          } catch {
            // Preserve the original "no generate method" error.
          }
        }
        throw new GraphExecutionError(
          `Resolved mastra agent for node '${node.id}' exposes no generate method`,
          GRAPH_MASTRA_AGENT_UNAVAILABLE,
          { nodeId: node.id, kind: node.kind }
        );
      }
      const prompt = promptOf(node, inputData);
      const generateOptions: {
        abortSignal?: AbortSignal;
        inputProcessors?: unknown[];
        outputProcessors?: unknown[];
        memory?: { thread: string; resource?: string };
        structuredOutput?: {
          schema: unknown;
          instructions?: string;
          jsonPromptInjection?: boolean | "system" | "inline" | "auto";
          providerOptions?: Record<string, unknown>;
        };
      } = signal ? { abortSignal: signal } : {};
      if (processors?.inputProcessors.length) {
        generateOptions.inputProcessors = processors.inputProcessors;
      }
      if (processors?.outputProcessors.length) {
        generateOptions.outputProcessors = processors.outputProcessors;
      }
      // SAA-836 M2: bind the invocation to the wired memory's conversation
      // thread (mastra's per-run `memory` option) so conversation history,
      // semantic recall, and working memory apply to the generate call.
      if (wiredMemories && wiredMemories.length) {
        generateOptions.memory = memoryGenerateOptionOf(wiredMemories);
      }
      // SAA-836 S1: apply the node's resolved structured-output definition as
      // mastra's per-run `structuredOutput` option — the decaf-model-derived
      // Zod schema (via @decaf-ts/as-zod) drives and validates the response.
      if (structuredOutput) {
        generateOptions.structuredOutput = {
          schema: structuredOutput.schema,
          ...(structuredOutput.instructions !== undefined
            ? { instructions: structuredOutput.instructions }
            : {}),
          ...(structuredOutput.jsonPromptInjection !== undefined
            ? { jsonPromptInjection: structuredOutput.jsonPromptInjection }
            : {}),
          ...(structuredOutput.providerOptions !== undefined
            ? { providerOptions: structuredOutput.providerOptions }
            : {}),
        };
      }
      // SAA-2675 F6 / R1: a factory-built agent owns the per-run workspaces and
      // sandboxes it resolved. Dispose it exactly once after the invocation so
      // filesystem handles and spawned sandbox processes never accumulate. A
      // generate failure is preserved over a dispose failure; when generate
      // succeeds, a dispose failure is surfaced.
      let result: unknown;
      let generateFailed = false;
      let generateError: unknown;
      try {
        result = await (
          generate as (
            prompt: string,
            options?: typeof generateOptions
          ) => unknown
        ).call(agent, prompt, Object.keys(generateOptions).length ? generateOptions : undefined);
      } catch (error) {
        generateFailed = true;
        generateError = error;
      }
      let disposeFailed = false;
      let disposeError: unknown;
      if (owned) {
        try {
          await disposeOwnedAgent(agent);
        } catch (error) {
          disposeFailed = true;
          disposeError = error;
        }
      }
      if (generateFailed) {
        throw generateError;
      }
      if (disposeFailed) {
        throw disposeError;
      }
      return agentOutputOf(result);
    },
  };
}

/**
 * Builds the schema-agnostic {@link MastraNodeStepHandler} registered for the
 * `core.agent` kind. The step coerces the runtime's input data to a record,
 * delegates to the configured runtime, and coerces the result back to a record
 * so untyped document parameters never break the mastra runtime.
 *
 * @param options - The handler-set options (the agent runtime).
 * @returns The `core.agent` step handler.
 */
/**
 * Builds the run-scoped agent runtime service that executes a `core.agent`
 * node. The service resolves the node's wired processor/memory zones and
 * structured-output option from the canonical document and delegates the host
 * model call to the configured {@link MastraAgentRuntime}.
 *
 * @param options - The handler-set options (the agent runtime and resolvers).
 * @returns The agent node runtime service.
 */
export function createMastraAgentNodeRuntime(
  options: MastraAgentStepHandlerOptions = {}
): MastraAgentNodeRuntime {
  const resolved = new WeakMap<
    GraphWorkflowDocument,
    Map<
      string,
      {
        processors?: MastraAgentWiredProcessors;
        memories?: readonly MastraAgentMemoryWiring[];
        structuredOutput?: MastraResolvedStructuredOutput;
        structuredOutputResolved: boolean;
        zones?: MastraAgentZoneWiring;
      }
    >
  >();

  return {
    async execute(node, inputData, signal, document) {
      const runtime = options.runtime;
      if (!runtime) {
        throw new GraphExecutionError(
          `core.agent node '${node.id}' has no mastra agent runtime configured`,
          GRAPH_MASTRA_AGENT_UNAVAILABLE,
          { nodeId: node.id, kind: node.kind }
        );
      }
      let state:
        | {
            processors?: MastraAgentWiredProcessors;
            memories?: readonly MastraAgentMemoryWiring[];
            structuredOutput?: MastraResolvedStructuredOutput;
            structuredOutputResolved: boolean;
            zones?: MastraAgentZoneWiring;
          }
        | undefined;
      if (document) {
        let perDocument = resolved.get(document);
        if (!perDocument) {
          perDocument = new Map();
          resolved.set(document, perDocument);
        }
        state = perDocument.get(node.id);
        if (!state) {
          state = { structuredOutputResolved: false };
          perDocument.set(node.id, state);
        }
      }
      let processors: MastraAgentWiredProcessors | undefined;
      if (document && state) {
        if (state.processors) {
          processors = state.processors;
        } else {
          processors = await resolveAgentWiredProcessors(
            document,
            node.id,
            options.resolveProcessorModel
          );
          state.processors = processors;
        }
      }
      let memories: readonly MastraAgentMemoryWiring[] | undefined;
      if (document && state) {
        if (state.memories === undefined) {
          const wiring = connectedMastraMemoryWiringOf(document, node);
          state.memories = wiring.length ? wiring : [];
        }
        if (state.memories.length) memories = state.memories;
      }
      let structuredOutput: MastraResolvedStructuredOutput | undefined;
      if (state) {
        if (!state.structuredOutputResolved) {
          state.structuredOutput = mastraStructuredOutputOf(
            node,
            options.resolveModel
          );
          state.structuredOutputResolved = true;
        }
        structuredOutput = state.structuredOutput;
      } else {
        structuredOutput = mastraStructuredOutputOf(node, options.resolveModel);
      }
      // Tools, skills, hooks, scorers, sandbox and sub-agents connected to the
      // agent's zones: the factory building the agent receives them.
      let zones: MastraAgentZoneWiring | undefined;
      if (document) {
        const wiring = state?.zones ?? connectedMastraZoneWiringOf(document, node);
        if (!state?.zones) {
          await resolveSubAgentProcessors(document, wiring, options.resolveProcessorModel);
        }
        if (state) state.zones = wiring;
        if (!isMastraAgentZoneWiringEmpty(wiring)) zones = wiring;
      }
      return (await runtime.execute(
        node,
        inputData,
        signal,
        processors,
        memories,
        structuredOutput,
        zones
      )) as Record<string, unknown>;
    },
  };
}

/**
 * Builds the schema-agnostic {@link MastraNodeStepHandler} registered for the
 * `core.agent` kind through the single node-class adapter. The step adapts the
 * Mastra runtime to the node class `execute()` and injects the run-scoped
 * agent services; there is no second agent implementation here.
 *
 * @param options - The handler-set options (the agent runtime).
 * @returns The `core.agent` step handler.
 */
export function createMastraAgentStepHandler(
  options: MastraAgentStepHandlerOptions = {}
): MastraNodeStepHandler {
  return createMastraNodeStepHandler("core.agent", AgentNode, {
    agent: createMastraAgentNodeRuntime(options),
  });
}
