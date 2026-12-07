/**
 * @module as-graph/tests/unit/graph/nodes/MastraAgentFamilyNodeContract.test
 * @summary Per-kind manifest/port contract for the 39 Mastra-owned agent-family
 * node kinds (SAA-2836 / P3-05).
 * @description Asserts, for each of the 39 appendix Agent kinds, that the kind
 * is registered in `MASTRA_NODE_CLASSES_BY_KIND` and
 * `MASTRA_NODE_MANIFESTS_BY_KIND`, published in `MASTRA_NODE_MANIFESTS`, keeps
 * the `Agent` display category, exposes the appendix data-in/default-input,
 * configurable input, output and parameter ids, stays structurally consistent
 * with the node-class-derived `graphNodeManifest`, and resolves a Mastra step
 * handler with no coverage gap.
 *
 * The expected shape is the literal P3-05 audit table generated from
 * `workdocs/state-of-the-art/appendix-node-catalogue.md` (rows 1-39). It is
 * inlined here so the contract never depends on workdocs at runtime. Labels are
 * deliberately not compared: the published catalogue applies the P3-01
 * localization overlay (`withLocalizedValuePorts`) that rewrites the `value`
 * port labels while the node-class manifest keeps the base labels.
 *
 * Documented P2-02 delta (SAA-2661): the generated appendix predates the P2-02
 * memory additions. `core.agent.memory` and `core.agent.memorySelector` now
 * carry extra runtime parameters/configurable ports (`memoryConfigId` and, for
 * the provider node, `workingMemoryEnabled`). Those rows below encode the
 * current runtime truth, not the lagging appendix snapshot.
 */
import { describe, it, expect } from "@jest/globals";

import {
  MASTRA_NODE_CLASSES_BY_KIND,
  MASTRA_NODE_IMPLEMENTATION_BY_KIND,
  MASTRA_NODE_MANIFESTS,
  MASTRA_NODE_MANIFESTS_BY_KIND,
  auditMastraNodeCoverage,
  createMastraNodeStepHandlers,
} from "../../../../src/mastra/nodes";
import { graphNodeManifest } from "../../../../src/shared/graph";
import type { GraphNodeManifest, GraphPortManifest } from "../../../../src/shared/graph";

interface KindContract {
  kind: string;
  /** The single `metadata.defaultInput === true` input id (appendix "Data in"). */
  dataIn: string[];
  /** Configurable input ports (`configurable === true`), in manifest order. */
  configurable: string[];
  outputs: string[];
  parameters: string[];
}

/**
 * The 39 appendix Agent rows (P3-05 audit table), in appendix order. The two
 * memory rows reflect the documented P2-02 runtime additions named above.
 */
const CASES: KindContract[] = [
  {
    kind: "core.agent",
    dataIn: ["prompt"],
    configurable: ["name", "description", "instructions", "skillsFormat", "maxRetries", "modelAdapter", "structuredOutput", "agentOptions"],
    outputs: ["response", "actions", "object"],
    parameters: ["prompt", "name", "description", "instructions", "skillsFormat", "maxRetries", "modelAdapter", "structuredOutput", "agentOptions"],
  },
  {
    kind: "core.agent.chain.basic",
    dataIn: ["input"],
    configurable: ["modelAdapter", "promptTemplate"],
    outputs: ["text", "resource"],
    parameters: ["input", "modelAdapter", "promptTemplate"],
  },
  {
    kind: "core.agent.chain.qa",
    dataIn: ["query"],
    configurable: ["modelAdapter", "promptTemplate", "returnSourceDocuments"],
    outputs: ["text", "sourceDocuments", "resource"],
    parameters: ["query", "context", "modelAdapter", "promptTemplate", "returnSourceDocuments"],
  },
  {
    kind: "core.agent.chain.summarization",
    dataIn: ["documents"],
    configurable: ["modelAdapter", "strategy", "instructions"],
    outputs: ["text", "resource"],
    parameters: ["documents", "modelAdapter", "strategy", "instructions"],
  },
  {
    kind: "core.agent.chunking",
    dataIn: ["text"],
    configurable: ["strategy", "chunkSize", "chunkOverlap", "separator"],
    outputs: ["chunks", "count"],
    parameters: ["text", "documents", "strategy", "chunkSize", "chunkOverlap", "separator"],
  },
  {
    kind: "core.agent.delegationHook",
    dataIn: ["value"],
    configurable: ["phase", "prompt", "instructions", "maxSteps", "feedback"],
    outputs: ["fromAgentId", "toAgentId", "input", "output", "error", "value"],
    parameters: ["phase", "prompt", "instructions", "maxSteps", "feedback", "value"],
  },
  {
    kind: "core.agent.embedding",
    dataIn: ["text"],
    configurable: ["modelAdapter", "dimension", "batchSize"],
    outputs: ["resource", "vectors"],
    parameters: ["modelAdapter", "dimension", "batchSize", "text"],
  },
  {
    kind: "core.agent.guardrail",
    dataIn: [],
    configurable: ["guardrailType", "strategy", "options", "modelAdapter"],
    outputs: ["resource"],
    parameters: ["guardrailType", "strategy", "options", "modelAdapter"],
  },
  {
    kind: "core.agent.hitl",
    dataIn: ["value"],
    configurable: ["message", "prompt"],
    outputs: ["approved", "rejected"],
    parameters: ["value", "message", "prompt", "resumeSchema"],
  },
  {
    kind: "core.agent.hook",
    dataIn: ["value"],
    configurable: ["phase", "toolName"],
    outputs: ["toolName", "input", "output", "error", "value"],
    parameters: ["phase", "toolName", "value"],
  },
  {
    kind: "core.agent.informationExtractor",
    dataIn: ["text"],
    configurable: ["modelAdapter", "structuredOutput", "instructions"],
    outputs: ["data", "resource"],
    parameters: ["text", "modelAdapter", "structuredOutput", "instructions"],
  },
  {
    kind: "core.agent.inputProcessor",
    dataIn: [],
    configurable: ["processorType", "options", "modelAdapter"],
    outputs: ["resource"],
    parameters: ["processorType", "options", "modelAdapter"],
  },
  {
    kind: "core.agent.langchainCode",
    dataIn: ["input"],
    configurable: ["code", "language", "mode"],
    outputs: ["output", "resource"],
    parameters: ["input", "code", "language", "mode"],
  },
  {
    // P2-02 (SAA-2661): runtime adds `memoryConfigId` and
    // `workingMemoryEnabled`; the appendix snapshot predates them.
    kind: "core.agent.memory",
    dataIn: [],
    configurable: ["provider", "memoryId", "memoryConfigId", "threadId", "resourceId", "lastMessages", "semanticRecall", "workingMemoryTemplate", "workingMemoryEnabled", "generateTitle", "memoryOptions", "connection", "credentialKey", "credentialRef"],
    outputs: ["resource"],
    parameters: ["provider", "memoryId", "memoryConfigId", "threadId", "resourceId", "lastMessages", "semanticRecall", "workingMemoryTemplate", "workingMemoryEnabled", "generateTitle", "memoryOptions", "connection", "credentialKey", "credentialRef"],
  },
  {
    // P2-02 (SAA-2661): runtime adds `memoryConfigId`; the appendix snapshot
    // predates it.
    kind: "core.agent.memorySelector",
    dataIn: ["decision"],
    configurable: ["memories", "memoryConfigId"],
    outputs: ["selected", "resource"],
    parameters: ["decision", "memories", "memoryConfigId"],
  },
  {
    kind: "core.agent.outputProcessor",
    dataIn: [],
    configurable: ["processorType", "options"],
    outputs: ["resource"],
    parameters: ["processorType", "options"],
  },
  {
    kind: "core.agent.rerank",
    dataIn: ["documents"],
    configurable: ["modelAdapter", "topN"],
    outputs: ["documents", "resource"],
    parameters: ["documents", "query", "modelAdapter", "topN"],
  },
  {
    kind: "core.agent.response.discord",
    dataIn: ["response"],
    configurable: ["threadId"],
    outputs: ["resource"],
    parameters: ["response", "threadId"],
  },
  {
    kind: "core.agent.response.slack",
    dataIn: ["response"],
    configurable: ["threadId"],
    outputs: ["resource"],
    parameters: ["response", "threadId"],
  },
  {
    kind: "core.agent.response.teams",
    dataIn: ["response"],
    configurable: ["threadId"],
    outputs: ["resource"],
    parameters: ["response", "threadId"],
  },
  {
    kind: "core.agent.response.telegram",
    dataIn: ["response"],
    configurable: ["threadId"],
    outputs: ["resource"],
    parameters: ["response", "threadId"],
  },
  {
    kind: "core.agent.retriever",
    dataIn: ["store"],
    configurable: ["topK", "indexName"],
    outputs: ["documents", "resource"],
    parameters: ["store", "query", "queryVector", "filter", "topK", "indexName"],
  },
  {
    kind: "core.agent.sandbox",
    dataIn: [],
    configurable: ["workingDirectory", "isolation", "timeoutMs"],
    outputs: ["resource"],
    parameters: ["workingDirectory", "isolation", "timeoutMs"],
  },
  {
    kind: "core.agent.scorer",
    dataIn: [],
    configurable: ["scorerId", "description", "scorerType"],
    outputs: ["resource"],
    parameters: ["scorerId", "description", "scorerType"],
  },
  {
    kind: "core.agent.scorerSelector",
    dataIn: ["decision"],
    configurable: ["scorers"],
    outputs: ["selected", "resource"],
    parameters: ["decision", "scorers"],
  },
  {
    kind: "core.agent.skill",
    dataIn: [],
    configurable: ["name", "description", "instructions"],
    outputs: ["resource"],
    parameters: ["name", "description", "instructions"],
  },
  {
    kind: "core.agent.skillSelector",
    dataIn: ["decision"],
    configurable: ["skills"],
    outputs: ["selected", "resource"],
    parameters: ["decision", "skills"],
  },
  {
    kind: "core.agent.structuredOutputParser",
    dataIn: ["text"],
    configurable: ["structuredOutput", "strict"],
    outputs: ["object", "resource"],
    parameters: ["text", "structuredOutput", "strict"],
  },
  {
    kind: "core.agent.subAgent",
    dataIn: [],
    configurable: ["name", "description", "instructions", "skillsFormat", "maxRetries", "modelAdapter", "structuredOutput", "agentOptions"],
    outputs: ["resource"],
    parameters: ["name", "description", "instructions", "skillsFormat", "maxRetries", "modelAdapter", "structuredOutput", "agentOptions"],
  },
  {
    kind: "core.agent.tool",
    dataIn: [],
    configurable: ["toolId", "description"],
    outputs: ["resource"],
    parameters: ["toolId", "description"],
  },
  {
    kind: "core.agent.toolDeny",
    dataIn: ["value"],
    configurable: ["replacement", "reason"],
    outputs: ["proceed", "value", "denied", "reason"],
    parameters: ["replacement", "reason", "value"],
  },
  {
    kind: "core.agent.toolSelector",
    dataIn: ["decision"],
    configurable: ["tools"],
    outputs: ["selected", "resource"],
    parameters: ["decision", "tools"],
  },
  {
    kind: "core.agent.trigger.discord",
    dataIn: [],
    configurable: [],
    outputs: ["message", "sessionId", "userId", "threadId", "resource"],
    parameters: [],
  },
  {
    kind: "core.agent.trigger.mcp",
    dataIn: [],
    configurable: ["serverId", "title", "instructions", "transport", "authMode", "authCredentialRef", "pendingCap", "pendingTimeoutMs"],
    outputs: ["resource"],
    parameters: ["serverId", "title", "instructions", "transport", "authMode", "authCredentialRef", "pendingCap", "pendingTimeoutMs"],
  },
  {
    kind: "core.agent.trigger.slack",
    dataIn: [],
    configurable: [],
    outputs: ["message", "sessionId", "userId", "threadId", "resource"],
    parameters: [],
  },
  {
    kind: "core.agent.trigger.teams",
    dataIn: [],
    configurable: [],
    outputs: ["message", "sessionId", "userId", "threadId", "resource"],
    parameters: [],
  },
  {
    kind: "core.agent.trigger.telegram",
    dataIn: [],
    configurable: [],
    outputs: ["message", "sessionId", "userId", "threadId", "resource"],
    parameters: [],
  },
  {
    kind: "core.agent.vectorStore",
    dataIn: ["documents"],
    configurable: ["provider", "storeId", "indexName", "dimension", "metric", "embedding", "connection", "credentialKey", "credentialRef", "topK"],
    outputs: ["resource", "inserted", "documents"],
    parameters: ["provider", "storeId", "indexName", "dimension", "metric", "embedding", "connection", "credentialKey", "credentialRef", "documents", "ids", "query", "queryVector", "filter", "topK"],
  },
  {
    kind: "core.agent.voice",
    dataIn: ["text"],
    configurable: ["speaker", "speechModel", "listeningModel"],
    outputs: ["resource", "audio", "transcript"],
    parameters: ["speaker", "speechModel", "listeningModel", "text", "audio"],
  },
];

const ids = (ports: GraphPortManifest[]): string[] => ports.map((port) => port.id);

const configurablePorts = (ports: GraphPortManifest[]): GraphPortManifest[] =>
  ports.filter((port) => port.configurable === true);

const defaultInputPorts = (ports: GraphPortManifest[]): GraphPortManifest[] =>
  ports.filter((port) => port.metadata?.["defaultInput"] === true);

/**
 * Projection used for the published-vs-class structural comparison. `label` is
 * excluded because the `withLocalizedValuePorts` overlay rewrites it on the
 * published catalogue; ids, direction, configurability, requiredness and the
 * default-input marker are the contract surface.
 */
const portShape = (port: GraphPortManifest) => ({
  id: port.id,
  direction: port.direction,
  configurable: port.configurable === true,
  required: port.required === true,
  defaultInput: port.metadata?.["defaultInput"] === true,
});

const manifestOf = (entry: KindContract): GraphNodeManifest =>
  MASTRA_NODE_MANIFESTS_BY_KIND[entry.kind];

describe("Mastra agent-family per-kind manifest/port contract (SAA-2836)", () => {
  it("covers exactly the 39 appendix Agent kinds, unique", () => {
    expect(CASES).toHaveLength(39);
    expect(new Set(CASES.map((entry) => entry.kind)).size).toBe(CASES.length);
  });

  it("publishes every scoped kind in both registries and the flat manifest list", () => {
    expect(MASTRA_NODE_MANIFESTS.length).toBeGreaterThanOrEqual(CASES.length);
    for (const entry of CASES) {
      expect(MASTRA_NODE_CLASSES_BY_KIND[entry.kind]).toBeDefined();
      expect(MASTRA_NODE_MANIFESTS_BY_KIND[entry.kind]).toBeDefined();
      expect(
        MASTRA_NODE_MANIFESTS.some((manifest) => manifest.kind === entry.kind)
      ).toBe(true);
    }
  });

  it.each(CASES)("publishes the Agent display category for $kind", (entry) => {
    expect(manifestOf(entry).display.category).toBe("Agent");
  });

  it.each(CASES)(
    "publishes the appendix data-in/default input for $kind",
    (entry) => {
      const defaults = defaultInputPorts(manifestOf(entry).inputs);
      expect(defaults.every((port) => port.direction === "input")).toBe(true);
      expect(ids(defaults)).toEqual(entry.dataIn);
    }
  );

  it.each(CASES)(
    "publishes the appendix configurable input ports for $kind",
    (entry) => {
      const configurable = configurablePorts(manifestOf(entry).inputs);
      expect(configurable.every((port) => port.direction === "input")).toBe(
        true
      );
      expect(ids(configurable)).toEqual(entry.configurable);
    }
  );

  it.each(CASES)("publishes the appendix output ports for $kind", (entry) => {
    const manifest = manifestOf(entry);
    expect(manifest.outputs.every((port) => port.direction === "output")).toBe(
      true
    );
    expect(ids(manifest.outputs)).toEqual(entry.outputs);
  });

  it.each(CASES)("publishes the appendix parameter ids for $kind", (entry) => {
    expect(manifestOf(entry).parameters.map((parameter) => parameter.id)).toEqual(
      entry.parameters
    );
  });

  it.each(CASES)(
    "matches the class-derived graphNodeManifest structurally for $kind",
    (entry) => {
      const published = manifestOf(entry);
      const derived = graphNodeManifest(MASTRA_NODE_CLASSES_BY_KIND[entry.kind]);

      expect(derived.kind).toBe(entry.kind);
      expect(derived.display.category).toBe(published.display.category);
      expect(derived.inputs.map(portShape)).toEqual(published.inputs.map(portShape));
      expect(derived.outputs.map(portShape)).toEqual(
        published.outputs.map(portShape)
      );
      expect(derived.parameters.map((parameter) => parameter.id)).toEqual(
        published.parameters.map((parameter) => parameter.id)
      );
    }
  );

  it.each(CASES)(
    "resolves a step handler and registry implementation for $kind",
    (entry) => {
      const implementation = MASTRA_NODE_IMPLEMENTATION_BY_KIND.get(entry.kind);
      expect(implementation).toBeDefined();
      expect(implementation?.nodeClass).toBe(
        MASTRA_NODE_CLASSES_BY_KIND[entry.kind]
      );
      expect(implementation?.manifest).toBe(manifestOf(entry));

      const handlers = implementation?.createStepHandlers({}) ?? [];
      expect(handlers).toHaveLength(1);
      expect(handlers[0]?.kind).toBe(entry.kind);
      expect(auditMastraNodeCoverage([entry.kind])).toEqual([]);
    }
  );

  it("registers a handler for every scoped kind in the full handler set", () => {
    const registered = new Set(
      createMastraNodeStepHandlers().map((handler) => handler.kind)
    );
    for (const entry of CASES) {
      expect(registered.has(entry.kind)).toBe(true);
    }
    expect(auditMastraNodeCoverage()).toEqual([]);
  });
});
