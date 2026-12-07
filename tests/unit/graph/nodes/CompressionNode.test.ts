/**
 * @module as-graph/tests/unit/graph/nodes/CompressionNode.test
 * @summary P4-03 unit coverage for the `core.io.compression` node.
 * @description Drives the instance `execute` contract against a fake in-memory
 * `context.binaries` store: compress -> reference, decompress -> original
 * bytes, the gzip streaming path through `open`+`write`, the no-store inline
 * fallback, `list` summaries, and the documented failure codes.
 */
import { describe, it, expect } from "@jest/globals";

import { CompressionNode } from "../../../../src/node";
import {
  graphNodeManifest,
  graphNodeMetadataOf,
} from "../../../../src/shared/graph";
import { GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND } from "../../../../src/node";
import { graphNodeStreamsBinaries } from "../../../../src/engine/binary/GraphBinaryAccess";
import { executeNode, nodeExecutionRequest } from "../engine-fixtures";
import { buildNodeContext } from "./node-test-utils";
import type { GraphExecutionContext } from "../../../../src/engine/execution/GraphExecutionContext";

interface StoredBinary {
  bytes: Buffer;
  fileName: string;
  mimeType: string;
}

function fakeBinaries() {
  const entries = new Map<string, StoredBinary>();
  let sequence = 0;
  const calls = {
    open: [] as unknown[],
    readBuffer: [] as unknown[],
    write: [] as Array<{ streamed: boolean; fileName: string }>,
  };
  const access = {
    calls,
    entries,
    async open(reference: { id?: string; data?: string }) {
      calls.open.push(reference);
      if (typeof reference.data === "string") {
        const inline = Buffer.from(reference.data, "base64");
        return (async function* () {
          yield inline;
        })();
      }
      const entry = entries.get(reference.id!);
      if (!entry) throw new Error(`missing binary ${reference.id}`);
      return (async function* () {
        yield entry.bytes;
      })();
    },
    async readBuffer(reference: { id: string }) {
      calls.readBuffer.push(reference);
      const entry = entries.get(reference.id);
      if (!entry) throw new Error(`missing binary ${reference.id}`);
      return entry.bytes;
    },
    async write(
      bytes: Buffer | AsyncIterable<Uint8Array>,
      descriptor: { fileName: string; mimeType: string }
    ) {
      const streamed = !Buffer.isBuffer(bytes);
      calls.write.push({ streamed, fileName: descriptor.fileName });
      let buffer: Buffer;
      if (Buffer.isBuffer(bytes)) {
        buffer = bytes;
      } else {
        const chunks: Buffer[] = [];
        for await (const chunk of bytes) chunks.push(Buffer.from(chunk));
        buffer = Buffer.concat(chunks);
      }
      const id = `graph-binary:bin-${(sequence += 1)}`;
      entries.set(id, {
        bytes: buffer,
        fileName: descriptor.fileName,
        mimeType: descriptor.mimeType,
      });
      return {
        id,
        byteLength: buffer.byteLength,
        fileName: descriptor.fileName,
        mimeType: descriptor.mimeType,
      };
    },
  };
  return access;
}

function contextWithBinaries(
  parameters: Record<string, unknown>,
  binaries: ReturnType<typeof fakeBinaries>
): GraphExecutionContext {
  const context = buildNodeContext("core.io.compression", { parameters });
  Object.defineProperty(context, "binaries", {
    value: binaries,
    configurable: true,
  });
  return context;
}

function contextWithoutStore(
  parameters: Record<string, unknown>
): GraphExecutionContext {
  return buildNodeContext("core.io.compression", { parameters });
}

function payloadOf(fileName: string, text: string) {
  const bytes = Buffer.from(text, "utf8");
  return {
    fileName,
    mimeType: "text/plain",
    byteLength: bytes.byteLength,
    data: bytes.toString("base64"),
  };
}

async function graphCodeOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    return (error as { graphCode?: string }).graphCode ?? "unknown";
  }
  throw new Error("expected the node execution to reject");
}

describe("core.io.compression manifest", () => {
  it("publishes the IO category and the binaryStream capability", () => {
    const derived = graphNodeManifest(CompressionNode);
    expect(derived.kind).toBe("core.io.compression");
    expect(derived.display.category).toBe("IO");
    const published = GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND["core.io.compression"];
    expect(published.display.category).toBe("IO");
    // The catalogue capability vocabulary is engine-neutral, so the
    // `binaryStream` declaration lives on the node's @node metadata; the
    // engine's streaming gate reads exactly that list.
    const declared = (graphNodeMetadataOf(CompressionNode) as {
      capabilities?: string[];
    }).capabilities;
    expect(declared).toContain("binaryStream");
    expect(graphNodeStreamsBinaries({ capabilities: declared })).toBe(true);
  });
});

describe("core.io.compression compress/decompress with a binary store", () => {
  it("compresses to a store reference and decompresses back to the original bytes", async () => {
    const binaries = fakeBinaries();
    const compressed = await executeNode(
      CompressionNode,
      nodeExecutionRequest({ value: "hello compressed world" }),
      contextWithBinaries(
        { operation: "compress", format: "zip", fileName: "greeting.txt" },
        binaries
      )
    );
    const reference = compressed.result as {
      id?: string;
      data?: string;
      byteLength?: number;
    };
    expect(reference.id).toBe("graph-binary:bin-1");
    expect(reference.data).toBeUndefined();
    expect(reference.byteLength).toBeGreaterThan(0);
    expect(binaries.calls.write).toHaveLength(1);
    expect(binaries.calls.write[0].fileName).toBe("greeting.txt");

    const decompressed = await executeNode(
      CompressionNode,
      nodeExecutionRequest({ value: reference }),
      contextWithBinaries(
        { operation: "decompress", format: "auto", entry: "greeting.txt" },
        binaries
      )
    );
    const output = decompressed.result as { id?: string };
    expect(output.id).toBe("graph-binary:bin-2");
    expect(
      (await binaries.readBuffer(output as { id: string })).toString("utf8")
    ).toBe("hello compressed world");
  });

  it("compresses multiple files and selects one entry when decompressing", async () => {
    const binaries = fakeBinaries();
    const compressed = await executeNode(
      CompressionNode,
      nodeExecutionRequest({
        files: [payloadOf("a.txt", "alpha"), payloadOf("b.txt", "bravo")],
      }),
      contextWithBinaries({ operation: "compress", format: "zip" }, binaries)
    );
    const reference = compressed.result as { id: string };
    const decompressed = await executeNode(
      CompressionNode,
      nodeExecutionRequest({ value: reference }),
      contextWithBinaries(
        { operation: "decompress", format: "zip", entry: "b.txt" },
        binaries
      )
    );
    const output = decompressed.result as { id: string };
    expect(
      (await binaries.readBuffer(output)).toString("utf8")
    ).toBe("bravo");
    expect(decompressed.fileName).toBe("b.txt");
  });
});

describe("core.io.compression gzip streaming path", () => {
  it("streams an inline file input through open + write", async () => {
    const binaries = fakeBinaries();
    const payload = payloadOf("note.txt", "stream me");
    const result = await executeNode(
      CompressionNode,
      nodeExecutionRequest({ value: payload }),
      contextWithBinaries(
        { operation: "compress", format: "gzip", fileName: "note.txt.gz" },
        binaries
      )
    );
    expect(binaries.calls.open).toHaveLength(1);
    expect(binaries.calls.write).toHaveLength(1);
    expect(binaries.calls.write[0].streamed).toBe(true);
    const reference = result.result as { id: string; data?: string };
    expect(reference.id).toBeDefined();
    expect(reference.data).toBeUndefined();

    const decompressed = await executeNode(
      CompressionNode,
      nodeExecutionRequest({ value: reference }),
      contextWithBinaries({ operation: "decompress", format: "gzip" }, binaries)
    );
    const output = decompressed.result as { id: string };
    expect((await binaries.readBuffer(output)).toString("utf8")).toBe(
      "stream me"
    );
  });
});

describe("core.io.compression inline payload fallback (no store)", () => {
  it("returns an inline base64 payload and can decompress it again", async () => {
    const compressed = await executeNode(
      CompressionNode,
      nodeExecutionRequest({ value: "no store here" }),
      contextWithoutStore({ operation: "compress", format: "zip" })
    );
    const payload = compressed.result as {
      id?: string;
      data?: string;
      byteLength?: number;
    };
    expect(payload.id).toBeUndefined();
    expect(typeof payload.data).toBe("string");
    expect(Buffer.from(payload.data!, "base64").byteLength).toBeGreaterThan(0);

    const decompressed = await executeNode(
      CompressionNode,
      nodeExecutionRequest({ value: payload }),
      contextWithoutStore({ operation: "decompress", format: "auto" })
    );
    const output = decompressed.result as { id?: string; data?: string };
    expect(output.id).toBeUndefined();
    expect(Buffer.from(output.data!, "base64").toString("utf8")).toBe(
      "no store here"
    );
  });
});

describe("core.io.compression list operation", () => {
  it("returns entry summaries for an archive", async () => {
    const compressed = await executeNode(
      CompressionNode,
      nodeExecutionRequest({
        files: [payloadOf("a.txt", "alpha"), payloadOf("b.bin", "bravo!")],
      }),
      contextWithoutStore({ operation: "compress", format: "zip" })
    );
    const listed = await executeNode(
      CompressionNode,
      nodeExecutionRequest({ value: compressed.result }),
      contextWithoutStore({ operation: "list", format: "auto" })
    );
    const entries = listed.entries as Array<{
      name: string;
      size: number;
      mode: number;
      modifiedAt: string;
    }>;
    expect(entries.map((entry) => entry.name)).toEqual(["a.txt", "b.bin"]);
    expect(entries.map((entry) => entry.size)).toEqual([5, 6]);
    expect(entries.every((entry) => typeof entry.modifiedAt === "string")).toBe(
      true
    );
    expect(listed.result).toEqual(entries);
  });

  it("lists a gzip stream as a single entry", async () => {
    const payload = payloadOf("report.txt", "gzip list");
    const compressed = await executeNode(
      CompressionNode,
      nodeExecutionRequest({ value: payload }),
      contextWithoutStore({ operation: "compress", format: "gzip" })
    );
    const listed = await executeNode(
      CompressionNode,
      nodeExecutionRequest({ value: compressed.result }),
      contextWithoutStore({ operation: "list", format: "gzip" })
    );
    const entries = listed.entries as Array<{ name: string; size: number }>;
    expect(entries).toHaveLength(1);
    expect(entries[0].size).toBe("gzip list".length);
  });
});

describe("core.io.compression failure codes", () => {
  it("requires a value or files input for compress", async () => {
    const code = await graphCodeOf(
      Promise.resolve(
        executeNode(
          CompressionNode,
          nodeExecutionRequest({}),
          contextWithoutStore({ operation: "compress" })
        )
      )
    );
    expect(code).toBe("GRAPH_COMPRESSION_INPUT_REQUIRED");
  });

  it("requires a value input for decompress/list", async () => {
    await expect(
      graphCodeOf(
        Promise.resolve(
          executeNode(
            CompressionNode,
            nodeExecutionRequest({}),
            contextWithoutStore({ operation: "decompress" })
          )
        )
      )
    ).resolves.toBe("GRAPH_COMPRESSION_INPUT_REQUIRED");
  });

  it("reports an undetectable format as GRAPH_COMPRESSION_FORMAT_UNKNOWN", async () => {
    const code = await graphCodeOf(
      Promise.resolve(
        executeNode(
          CompressionNode,
          nodeExecutionRequest({ value: "definitely not an archive" }),
          contextWithoutStore({ operation: "decompress", format: "auto" })
        )
      )
    );
    expect(code).toBe("GRAPH_COMPRESSION_FORMAT_UNKNOWN");
  });

  it("reports a missing archive entry as GRAPH_COMPRESSION_ENTRY_NOT_FOUND", async () => {
    const compressed = await executeNode(
      CompressionNode,
      nodeExecutionRequest({
        files: [payloadOf("a.txt", "alpha")],
      }),
      contextWithoutStore({ operation: "compress", format: "zip" })
    );
    const code = await graphCodeOf(
      Promise.resolve(
        executeNode(
          CompressionNode,
          nodeExecutionRequest({ value: compressed.result }),
          contextWithoutStore({
            operation: "decompress",
            format: "zip",
            entry: "missing.txt",
          })
        )
      )
    );
    expect(code).toBe("GRAPH_COMPRESSION_ENTRY_NOT_FOUND");
  });
});
