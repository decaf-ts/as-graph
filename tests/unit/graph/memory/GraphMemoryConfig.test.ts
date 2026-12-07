/**
 * @module as-graph/tests/unit/graph/memory/GraphMemoryConfig
 * @summary Unit coverage for the P2-02 first-class memory configuration contract:
 * normalization of structured `thread`/`workingMemory`, the canonical persistence
 * round-trip (`GraphMemoryConfig` -> `GraphMemoryModel` -> `GraphMemoryConfig`),
 * the mastra-config conversion pair, the JSON-safe descriptors, the parameter
 * mapper, and the inline-over-stored merge.
 * @description Pure config/model projections; no adapter or live mastra service
 * is touched, so the suite proves the JSON-safe contract itself.
 */
import { describe, it, expect } from "@jest/globals";

import {
  GRAPH_MEMORY_DEFAULT_PROVIDER,
  GraphMemoryModel,
  graphMemoryConfigFromModel,
  graphMemoryConfigFromParameters,
  graphMemoryDescriptorOf,
  graphMemoryModelFromConfig,
  mergeGraphMemoryConfig,
  normalizeGraphMemoryConfig,
  type GraphMemoryConfig,
} from "../../../../src/engine/memory";
import { GraphInputError } from "../../../../src/engine/errors/GraphInputError";
import {
  graphMemoryConfigFromMastraMemory,
  mastraMemoryConfigFromGraphMemory,
  mastraMemoryDescriptorOf,
} from "../../../../src/mastra/MastraMemory";

describe("normalizeGraphMemoryConfig (P2-02)", () => {
  it("defaults a missing provider to the in-memory baseline", () => {
    const normalized = normalizeGraphMemoryConfig({});
    expect(normalized.provider).toBe(GRAPH_MEMORY_DEFAULT_PROVIDER);
    expect(normalized.provider).toBe("memory");
  });

  it("flattens structured thread and workingMemory fields into the canonical shape", () => {
    const normalized = normalizeGraphMemoryConfig({
      id: "structured",
      provider: "libsql",
      thread: {
        threadId: "thread-1",
        resourceId: "resource-1",
        lastMessages: 8,
        generateTitle: true,
      },
      workingMemory: { template: "Name: {{name}}", enabled: true },
      semanticRecall: false,
    });

    expect(normalized).toMatchObject({
      id: "structured",
      provider: "libsql",
      threadId: "thread-1",
      resourceId: "resource-1",
      lastMessages: 8,
      generateTitle: true,
      workingMemoryTemplate: "Name: {{name}}",
      workingMemoryEnabled: true,
      semanticRecall: false,
    });
    // The structured-only helpers are never persisted on the canonical shape.
    expect(normalized.thread).toBeUndefined();
    expect(normalized.workingMemory).toBeUndefined();
  });

  it("enables working memory when only a template is configured, and honors an explicit disable", () => {
    expect(
      normalizeGraphMemoryConfig({ workingMemoryTemplate: "tpl" })
        .workingMemoryEnabled
    ).toBe(true);
    expect(
      normalizeGraphMemoryConfig({
        workingMemoryTemplate: "tpl",
        workingMemoryEnabled: false,
      }).workingMemoryEnabled
    ).toBe(false);
    expect(
      normalizeGraphMemoryConfig({ workingMemory: { enabled: false } })
        .workingMemoryEnabled
    ).toBe(false);
  });

  it("rejects plaintext credential members in the connection options", () => {
    for (const member of ["password", "apiKey", "token", "secret"]) {
      expect(() =>
        normalizeGraphMemoryConfig({
          provider: "libsql",
          connection: { [member]: "plaintext-secret" },
        })
      ).toThrow(GraphInputError);
    }
  });
});

describe("GraphMemory descriptors (P2-02)", () => {
  it("projects the graph config into a JSON-safe mastra.memory descriptor", () => {
    const descriptor = graphMemoryDescriptorOf(
      normalizeGraphMemoryConfig({
        id: "desc",
        provider: "pg",
        threadId: "t-1",
        resourceId: "r-1",
        lastMessages: 5,
        semanticRecall: true,
        workingMemoryTemplate: "Profile: {{name}}",
        generateTitle: false,
      })
    );

    expect(descriptor).toMatchObject({
      type: "mastra.memory",
      provider: "pg",
      id: "desc",
      threadId: "t-1",
      resourceId: "r-1",
      lastMessages: 5,
      semanticRecall: true,
      workingMemory: { enabled: true, template: "Profile: {{name}}" },
      generateTitle: false,
    });
    expect(JSON.parse(JSON.stringify(descriptor))).toEqual(descriptor);
  });

  it("falls back to the memoryConfigId then the provider for the descriptor id", () => {
    expect(
      graphMemoryDescriptorOf({ provider: "memory", memoryConfigId: "cfg" }).id
    ).toBe("cfg");
    expect(graphMemoryDescriptorOf({ provider: "libsql" }).id).toBe("libsql");
  });
});

describe("mastraMemoryDescriptorOf working memory (P2-02)", () => {
  it("carries enabled plus the template when a template is configured", () => {
    expect(
      mastraMemoryDescriptorOf({
        provider: "memory",
        workingMemoryTemplate: "Name: {{name}}",
        workingMemoryEnabled: true,
      }).workingMemory
    ).toEqual({ enabled: true, template: "Name: {{name}}" });
  });

  it("carries enabled without a template when only the flag is configured", () => {
    expect(
      mastraMemoryDescriptorOf({
        provider: "memory",
        workingMemoryEnabled: true,
      }).workingMemory
    ).toEqual({ enabled: true });
    expect(
      mastraMemoryDescriptorOf({
        provider: "memory",
        workingMemoryEnabled: false,
      }).workingMemory
    ).toEqual({ enabled: false });
  });

  it("omits working memory entirely when neither a flag nor a template is configured", () => {
    const descriptor = mastraMemoryDescriptorOf({ provider: "memory" });
    expect(descriptor).not.toHaveProperty("workingMemory");
  });
});

describe("GraphMemory config/model round-trip (P2-02)", () => {
  const authored: GraphMemoryConfig = {
    id: "mem-round",
    name: "Round Trip",
    description: "round-trip",
    provider: "libsql",
    thread: {
      threadId: "thread-1",
      resourceId: "resource-1",
      lastMessages: 8,
      generateTitle: true,
    },
    workingMemory: { template: "Name: {{name}}", enabled: true },
    semanticRecall: false,
    memoryOptions: { topK: 2 },
    connection: { url: "file:./round-trip.db" },
    credentialKey: "password",
    credentialRef: {
      credentialId: "MASTRA_MEMORY_ROUND_TRIP",
      credentialType: "libsql",
    },
    metadata: { graph: true, tags: ["memory", "unit"] },
  };

  it("round-trips a normalized config through its persistence model", () => {
    const normalized = normalizeGraphMemoryConfig(authored);
    const model = graphMemoryModelFromConfig(normalized);
    expect(model).toBeInstanceOf(GraphMemoryModel);
    expect(model.id).toBe("mem-round");
    expect(model.provider).toBe("libsql");
    expect(model.threadId).toBe("thread-1");
    expect(model.workingMemoryTemplate).toBe("Name: {{name}}");

    const config = graphMemoryConfigFromModel(model);
    expect(config).toEqual(normalized);
  });

  it("round-trips through the mastra config conversion pair", () => {
    const normalized = normalizeGraphMemoryConfig(authored);
    const mastra = mastraMemoryConfigFromGraphMemory(normalized);
    expect(mastra).toMatchObject({
      provider: "libsql",
      id: "mem-round",
      threadId: "thread-1",
      resourceId: "resource-1",
      lastMessages: 8,
      generateTitle: true,
      workingMemoryTemplate: "Name: {{name}}",
      workingMemoryEnabled: true,
      semanticRecall: false,
    });

    // `MastraMemoryConfig` deliberately carries only the runtime fields; the
    // descriptive name/description/metadata stay on the first-class config.
    const { name, description, metadata, ...runtimeFields } = normalized;
    void name;
    void description;
    void metadata;
    const back = graphMemoryConfigFromMastraMemory(mastra);
    expect(back).toEqual(runtimeFields);
  });

  it("keeps a persisted memoryConfigId across both conversion directions", () => {
    const config: GraphMemoryConfig = {
      provider: "memory",
      memoryConfigId: "persisted-id",
      threadId: "thread-x",
    };
    const mastra = mastraMemoryConfigFromGraphMemory(config);
    expect(mastra.memoryConfigId).toBe("persisted-id");
    expect(graphMemoryConfigFromMastraMemory(mastra)).toMatchObject({
      provider: "memory",
      memoryConfigId: "persisted-id",
      threadId: "thread-x",
    });
  });
});

describe("graphMemoryConfigFromParameters (P2-02)", () => {
  it("reads flat fields, a nested memory object, and a persisted reference", () => {
    const config = graphMemoryConfigFromParameters(
      {
        memoryConfigId: "cfg-ref",
        lastMessages: "12",
        memory: {
          provider: "libsql",
          threadId: "nested-thread",
          workingMemoryTemplate: "nested template",
        },
      },
      "mem-node"
    );

    expect(config).toMatchObject({
      memoryConfigId: "cfg-ref",
      provider: "libsql",
      threadId: "nested-thread",
      workingMemoryTemplate: "nested template",
      lastMessages: 12,
    });
  });

  it("carries structured thread/workingMemory objects through untouched for later normalization", () => {
    const config = graphMemoryConfigFromParameters(
      {
        thread: { threadId: "t", lastMessages: 3 },
        workingMemory: { template: "w", enabled: false },
      },
      "mem-node"
    );
    expect(config.thread).toEqual({ threadId: "t", lastMessages: 3 });
    expect(config.workingMemory).toEqual({ template: "w", enabled: false });
  });
});

describe("mergeGraphMemoryConfig (P2-02)", () => {
  it("merges inline overrides over the stored base, including nested maps", () => {
    const merged = mergeGraphMemoryConfig(
      {
        provider: "memory",
        threadId: "stored-thread",
        thread: { resourceId: "stored-resource" },
        memoryOptions: { a: 1 },
        connection: { host: "stored" },
        metadata: { stored: true },
      },
      {
        threadId: "inline-thread",
        workingMemoryTemplate: "inline-template",
        memoryOptions: { b: 2 },
        metadata: { inline: true },
      }
    );

    expect(merged).toMatchObject({
      provider: "memory",
      threadId: "inline-thread",
      workingMemoryTemplate: "inline-template",
    });
    expect(merged.thread).toEqual({ resourceId: "stored-resource" });
    expect(merged.memoryOptions).toEqual({ a: 1, b: 2 });
    expect(merged.connection).toEqual({ host: "stored" });
    expect(merged.metadata).toEqual({ stored: true, inline: true });
  });
});
