/**
 * @module as-graph/tests/integration/mastra/MastraAgentFamilyNodeIntegration.test
 * @summary Deterministic agent-family integration coverage for SAA-2836 (P3-05).
 * @description Compiles one representative node of every Mastra agent family
 * through the production `MastraWorkflowCompiler` with the production
 * `createMastraNodeStepHandlers()` registry, then executes each compiled step
 * and asserts it reaches its declared behaviour and emits its declared
 * outputs. Every model/transport seam is a host-injected fake (agent runtime,
 * embedder, generator, reranker, sandbox runner, channel adapter/transport,
 * voice surface, MCP server factory) so the run is fully offline: no live
 * provider, no network, no Docker/live-stack gate.
 *
 * Families covered: agent, tool, hook, skill, sandbox, scorer, memory,
 * embedding/vector-store/retriever/chunking/rerank/chains/parsers, input/output
 * processor + guardrail, HITL, MCP trigger, a channel trigger + response, voice,
 * and sub-agent.
 */
import { describe, it, expect } from "@jest/globals";
import { MastraWorkflowCompiler } from "../../../src/mastra/MastraWorkflowCompiler";
import { createMastraNodeStepHandlers } from "../../../src/mastra/nodes";
import type { MastraAgentRuntime } from "../../../src/mastra/MastraAgentStepHandler";
import type {
  MastraRagEmbedder,
  MastraRagTextGenerator,
  MastraReranker,
  MastraSandboxRunner,
} from "../../../src/mastra/MastraRagStepHandlers";
import { document, edge, node } from "../../../src/workflows/builders";

/** Deterministic 3-dimensional bag-of-characters embedding. */
const embedText: MastraRagEmbedder = async ({ values }) =>
  values.map((text) => [
    text.length,
    (text.match(/a/gi) ?? []).length,
    (text.match(/o/gi) ?? []).length,
  ]);

/** Records the prompts the fake agent runtime received. */
const agentPrompts: string[] = [];

/** A fake agent runtime: no model provider, deterministic response. */
const agentRuntime: MastraAgentRuntime = {
  async execute(_node, inputData) {
    const prompt = String(inputData["prompt"] ?? "");
    agentPrompts.push(prompt);
    return {
      response: `mock-agent:${prompt}`,
      actions: [{ tool: "weather" }],
    };
  },
};

/** A fake text generator: no live model. */
const generateText: MastraRagTextGenerator = async ({ prompt }) => ({
  text: `generated:${prompt}`,
});

/** A fake reranker: scores candidate documents in declared order. */
const rerankDocuments: MastraReranker = async ({ documents: candidates }) =>
  candidates.map((document, index) => ({
    document,
    score: candidates.length - index,
  }));

/** A fake sandbox runner: returns the requested code untouched. */
const runSandboxedCode: MastraSandboxRunner = async ({ code }) => ({
  ran: code,
});

/** A fake channel trigger adapter factory. */
const resolveChannelAdapter = (descriptor: { platform?: string }) => ({
  kind: "channel-adapter",
  platform: descriptor.platform,
});

/** A fake channel delivery surface. */
const sendChannelResponse = (
  descriptor: { platform?: string },
  payload: Record<string, unknown>
) => ({
  posted: payload["response"],
  platform: descriptor.platform,
});

/** A fake voice surface with a deterministic speak implementation. */
const resolveVoice = () => ({
  tagged: "host-voice",
  speak: async () => Buffer.from("speech", "utf8"),
});

/** A fake MCP server factory. */
const createMcpServer = (descriptor: { serverId?: string }) => ({
  kind: "mcp-server",
  id: descriptor.serverId,
});

const stepHandlers = createMastraNodeStepHandlers({
  agent: { runtime: agentRuntime },
  rag: {
    embedText,
    generateText,
    rerankDocuments,
    runSandboxedCode,
    embedding: { provider: "mock", modelId: "embed", dimension: 3 },
  },
  channelTrigger: { resolveChannelAdapter },
  channelResponse: { sendChannelResponse },
  voice: { resolveVoice },
  mcp: { createMcpServer },
});

const compiler = new MastraWorkflowCompiler({ stepHandlers });

/** A compiled step's raw execute surface. */
interface CompiledStep {
  id: string;
  execute: (args: Record<string, unknown>) => Promise<Record<string, unknown>>;
}

/** Compiles a document and returns its node-id → step map. */
function compileSteps(
  source: ReturnType<typeof document>
): Map<string, CompiledStep> {
  const { steps } = compiler.compile(source);
  return steps as unknown as Map<string, CompiledStep>;
}

/** Compiles a document and executes one node's compiled step. */
async function runStep(
  source: ReturnType<typeof document>,
  nodeId: string,
  args: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const step = compileSteps(source).get(nodeId);
  if (!step) throw new Error(`No compiled step for node '${nodeId}'`);
  return await step.execute(args);
}

/** A single-node document helper. */
function singleNode(
  id: string,
  kind: string,
  parameters: Record<string, unknown> = {}
) {
  return document({
    id: `saa-2836-${id}`,
    name: `saa-2836-${id}`,
    nodes: [node(id, kind, parameters)],
  });
}

describe("Mastra agent-family integration (SAA-2836)", () => {
  it("agent: runs the configured model through the injected runtime", async () => {
    const output = await runStep(
      singleNode("agent", "core.agent", {
        modelAdapter: { provider: "mock", modelId: "scripted" },
      }),
      "agent",
      { inputData: { prompt: "hello" } }
    );
    expect(agentPrompts.at(-1)).toBe("hello");
    expect(output).toEqual({
      response: "mock-agent:hello",
      actions: [{ tool: "weather" }],
    });
  });

  it("tool: resolves the configured tool resource", async () => {
    const output = await runStep(
      singleNode("tool", "core.agent.tool", {
        toolId: "weather",
        description: "reports weather",
      }),
      "tool",
      { inputData: {} }
    );
    expect(output).toEqual({
      resource: {
        type: "mastra.tool",
        toolId: "weather",
        description: "reports weather",
        input: {},
      },
    });
  });

  it("hook: forwards the tool-call context onto its declared outputs", async () => {
    const output = await runStep(
      singleNode("hook", "core.agent.hook", {
        phase: "before",
        toolName: "search",
      }),
      "hook",
      { inputData: { value: { kept: true }, input: { q: "as-graph" } } }
    );
    expect(output).toEqual({
      toolName: "search",
      input: { q: "as-graph" },
      value: { kept: true },
    });
  });

  it("skill: resolves the configured skill resource", async () => {
    const output = await runStep(
      singleNode("skill", "core.agent.skill", {
        name: "summarizer",
        description: "summarizes",
        instructions: "be brief",
      }),
      "skill",
      { inputData: { text: "long" } }
    );
    expect(output).toEqual({
      resource: {
        type: "mastra.skill",
        name: "summarizer",
        description: "summarizes",
        instructions: "be brief",
        input: { text: "long" },
      },
    });
  });

  it("sandbox: resolves the sandbox resource with its bounds", async () => {
    const output = await runStep(
      singleNode("sandbox", "core.agent.sandbox", {
        workingDirectory: "/tmp",
        isolation: "process",
        timeoutMs: 5000,
      }),
      "sandbox",
      { inputData: {} }
    );
    expect(output["resource"]).toMatchObject({
      type: "mastra.sandbox",
      workingDirectory: "/tmp",
      isolation: "process",
      timeoutMs: 5000,
    });
  });

  it("scorer: resolves the configured scorer resource", async () => {
    const output = await runStep(
      singleNode("scorer", "core.agent.scorer", {
        scorerId: "toxicity",
        description: "flags toxic output",
        scorerType: "classification",
      }),
      "scorer",
      { inputData: { text: "hello" } }
    );
    expect(output).toEqual({
      resource: {
        type: "mastra.scorer",
        id: "toxicity",
        description: "flags toxic output",
        scorerType: "classification",
        input: { text: "hello" },
      },
    });
  });

  it("memory: resolves the memory-conversation descriptor", async () => {
    const output = await runStep(
      singleNode("memory", "core.agent.memory", {
        provider: "memory",
        threadId: "thread-1",
        resourceId: "resource-1",
      }),
      "memory",
      { inputData: {} }
    );
    expect(output["resource"]).toMatchObject({
      type: "mastra.memory",
      provider: "memory",
      threadId: "thread-1",
      resourceId: "resource-1",
    });
  });

  it("embedding: embeds the input through the host embedder", async () => {
    const output = await runStep(
      singleNode("embedding", "core.agent.embedding", {
        modelAdapter: { provider: "mock", modelId: "embed" },
        dimension: 3,
      }),
      "embedding",
      { inputData: { text: "aaa" } }
    );
    expect(output["vectors"]).toEqual([[3, 3, 0]]);
    expect(output["resource"]).toMatchObject({
      type: "mastra.embedding",
      provider: "mock",
      modelId: "embed",
      dimension: 3,
    });
  });

  it("vectorStore → retriever: inserts documents then retrieves a match", async () => {
    const pipeline = document({
      id: "saa-2836-retrieval",
      name: "saa-2836-retrieval",
      nodes: [
        node("store", "core.agent.vectorStore", {
          provider: "memory",
          indexName: "saa-2836-index",
          embedding: { provider: "mock", modelId: "embed" },
        }),
        node("retrieve", "core.agent.retriever", { topK: 1 }),
      ],
      edges: [
        edge("e1", ["node", "store", "resource"], ["node", "retrieve", "store"]),
      ],
    });

    const storeOutput = await runStep(pipeline, "store", {
      inputData: { documents: ["alpha refund policy", "omega shipping notes"] },
    });
    expect(storeOutput["inserted"]).toHaveLength(2);
    expect(storeOutput["resource"]).toMatchObject({
      type: "mastra.vectorStore",
      provider: "memory",
      indexName: "saa-2836-index",
    });

    const retrieveOutput = await runStep(pipeline, "retrieve", {
      inputData: { store: storeOutput["resource"], query: "alpha request" },
    });
    const documents = retrieveOutput["documents"] as { text: string }[];
    expect(documents).toHaveLength(1);
    expect(documents[0].text).toContain("alpha");
    expect(retrieveOutput["resource"]).toMatchObject({
      type: "mastra.retriever",
      topK: 1,
    });
  });

  it("chunking: splits text into deterministic chunks", async () => {
    const output = await runStep(
      singleNode("chunk", "core.agent.chunking", {
        strategy: "recursive",
        chunkSize: 12,
        chunkOverlap: 0,
        separator: " ",
      }),
      "chunk",
      { inputData: { text: "one two three four five six seven" } }
    );
    const chunks = output["chunks"] as string[];
    expect(chunks.length).toBeGreaterThan(1);
    expect(output["count"]).toBe(chunks.length);
  });

  it("rerank: orders candidate documents through the host reranker", async () => {
    const output = await runStep(
      singleNode("rerank", "core.agent.rerank", { topN: 2 }),
      "rerank",
      { inputData: { documents: ["one", "two", "three"], query: "two" } }
    );
    expect(output["documents"]).toEqual(["one", "two"]);
    expect(output["resource"]).toMatchObject({ type: "mastra.rerank", topN: 2 });
  });

  it("chain.basic: generates text through the host generator", async () => {
    const output = await runStep(
      singleNode("chain", "core.agent.chain.basic", {
        modelAdapter: { provider: "mock", modelId: "gen" },
        promptTemplate: "Answer {{input}}",
      }),
      "chain",
      { inputData: { input: "why?" } }
    );
    expect(output["text"]).toBe("generated:Answer why?");
    expect(output["resource"]).toMatchObject({
      type: "mastra.chain.basic",
      provider: "mock",
      modelId: "gen",
    });
  });

  it("structuredOutputParser: parses the model text into an object", async () => {
    const output = await runStep(
      singleNode("parser", "core.agent.structuredOutputParser", { strict: true }),
      "parser",
      { inputData: { text: '{"answer":42}' } }
    );
    expect(output["object"]).toEqual({ answer: 42 });
    expect(output["resource"]).toMatchObject({
      type: "mastra.structuredOutputParser",
      strict: true,
    });
  });

  it("inputProcessor: resolves the configured input-processor resource", async () => {
    const output = await runStep(
      singleNode("input", "core.agent.inputProcessor", {
        processorType: "unicodeNormalizer",
      }),
      "input",
      { inputData: {} }
    );
    expect(output["resource"]).toMatchObject({
      type: "mastra.inputProcessor",
      processorType: "unicodeNormalizer",
    });
  });

  it("outputProcessor: resolves the configured output-processor resource", async () => {
    const output = await runStep(
      singleNode("output", "core.agent.outputProcessor", {
        processorType: "tokenLimiter",
      }),
      "output",
      { inputData: {} }
    );
    expect(output["resource"]).toMatchObject({
      type: "mastra.outputProcessor",
      processorType: "tokenLimiter",
    });
  });

  it("guardrail: resolves the configured guardrail resource", async () => {
    const output = await runStep(
      singleNode("guardrail", "core.agent.guardrail", {
        guardrailType: "regexFilter",
        strategy: "block",
      }),
      "guardrail",
      { inputData: {} }
    );
    expect(output["resource"]).toMatchObject({
      type: "mastra.guardrail",
      guardrailType: "regexFilter",
      strategy: "block",
    });
  });

  it("hitl: routes validated resume data onto the approved output", async () => {
    const output = await runStep(
      singleNode("hitl", "core.agent.hitl", {
        message: "Approve?",
        prompt: "Do you approve?",
        resumeSchema: {
          type: "object",
          properties: { approved: { type: "boolean" } },
        },
      }),
      "hitl",
      {
        inputData: { value: "pending" },
        resumeData: { approved: true, value: "approved-payload" },
      }
    );
    expect(output).toEqual({ approved: "approved-payload" });
  });

  it("trigger.mcp: resolves the descriptor and serves through the host factory", async () => {
    const output = await runStep(
      singleNode("mcp", "core.agent.trigger.mcp", {
        serverId: "as-graph-gateway",
        title: "As-Graph Gateway",
        transport: "http",
      }),
      "mcp",
      { inputData: {} }
    );
    expect(output["resource"]).toEqual({
      kind: "mcp-server",
      id: "as-graph-gateway",
    });
  });

  it("channel trigger: surfaces the inbound message and host adapter", async () => {
    const output = await runStep(
      singleNode("slackTrigger", "core.agent.trigger.slack"),
      "slackTrigger",
      {
        inputData: {
          message: "ping",
          sessionId: "s-1",
          userId: "u-1",
          threadId: "t-1",
        },
      }
    );
    expect(output).toMatchObject({
      message: "ping",
      sessionId: "s-1",
      userId: "u-1",
      threadId: "t-1",
      resource: { kind: "channel-adapter", platform: "slack" },
    });
  });

  it("channel response: posts the reply through the host transport", async () => {
    const output = await runStep(
      singleNode("slackResponse", "core.agent.response.slack", {
        threadId: "thread-9",
      }),
      "slackResponse",
      { inputData: { response: "done" } }
    );
    expect(output).toEqual({
      resource: { posted: "done", platform: "slack" },
    });
  });

  it("voice: renders text to audio through the resolved voice surface", async () => {
    const output = await runStep(
      singleNode("voice", "core.agent.voice", {
        speaker: "alloy",
        speechModel: { name: "tts-1" },
      }),
      "voice",
      { inputData: { text: "hello" } }
    );
    expect(output["resource"]).toEqual({ tagged: "host-voice" });
    expect(output["audio"]).toMatchObject({
      fileName: "speech.mp3",
      mimeType: "audio/mpeg",
      byteLength: 6,
    });
  });

  it("subAgent: emits its registered descriptor", async () => {
    const output = await runStep(
      singleNode("subAgent", "core.agent.subAgent", {
        name: "Stock Clerk",
        description: "Answers stock questions",
        modelAdapter: { provider: "mock", modelId: "m" },
      }),
      "subAgent",
      { inputData: {} }
    );
    expect(output["resource"]).toMatchObject({
      type: "mastra.subAgent",
      id: "subAgent",
      key: "Stock_Clerk",
      name: "Stock Clerk",
      description: "Answers stock questions",
      model: "mock/m",
    });
  });
});
