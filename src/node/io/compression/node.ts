/**
 * @module as-graph/node/io/compression
 * @summary `core.io.compression` node: gzip/zip/tar compress, decompress, and list.
 * @description Wraps {@link CompressionService} and the graph binary plumbing so
 * the node can consume inline values, binary references, or file lists and emit
 * archive bytes back into the binary store or as an inline base64 payload.
 */
import { createGzip } from "node:zlib";
import { Readable } from "node:stream";
import { basename } from "node:path";
import { model, option } from "@decaf-ts/decorator-validation";
import { uielement } from "@decaf-ts/ui-decorators";
import {
  CompressionService,
  type ArchiveEntry,
  type ArchiveEntryInput,
  type CompressionFormat,
} from "@decaf-ts/integrations/compression";
import { input, node, output } from "../../../shared/graph";
import { GraphNode } from "../../base";
import type {
  GraphExecutionValues,
  GraphNodeExecutionRequest,
} from "../../../engine/types";
import { GraphExecutionError } from "../../../engine/errors/GraphExecutionError";
import type { GraphExecutionContext } from "../../../engine/execution/GraphExecutionContext";
import {
  graphFilePathOfInput,
  graphInputBytesOf,
  graphInputStreamOf,
  mimeTypeFor,
  type GraphBinaryEncoding,
} from "../file-support";
import type {
  GraphBinaryPayload,
  GraphBinaryReference,
} from "../../../shared/graph/document/GraphBinaryReference";

/** Operation the node performs on its input. */
export type CompressionOperation = "compress" | "decompress" | "list";

/** Archive format, or `auto` to detect from the filename/bytes. */
export type CompressionFormatOption = CompressionFormat | "auto";

/** Loose input record accepted by the node. */
export type CompressionNodeInput = Record<string, unknown>;

/** JSON-safe summary of one archive entry. */
export interface CompressionEntrySummary {
  /** Entry path inside the archive. */
  name: string;
  /** Uncompressed size in bytes. */
  size: number;
  /** POSIX mode bits. */
  mode: number;
  /** ISO modification timestamp. */
  modifiedAt: string;
}

/** Output emitted by the compression node. */
export interface CompressionNodeOutput {
  /** Archive/file reference, or the entry list for `list`. */
  result: GraphBinaryReference | GraphBinaryPayload | CompressionEntrySummary[] | null;
  /** Produced file name, when applicable. */
  fileName?: string;
  /** Produced MIME type, when applicable. */
  mimeType?: string;
  /** Produced byte length, when applicable. */
  bytes?: number;
  /** Entry summaries for `list` or `decompress`. */
  entries?: CompressionEntrySummary[];
}

const FORMAT_EXTENSIONS: Record<CompressionFormat, string> = {
  gzip: ".gz",
  zip: ".zip",
  tar: ".tar",
  tgz: ".tgz",
};

const FORMAT_MIME: Record<CompressionFormat, string> = {
  gzip: "application/gzip",
  zip: "application/zip",
  tar: "application/x-tar",
  tgz: "application/gzip",
};

function normalizeFormat(value: unknown): CompressionFormatOption {
  const text = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (text === "tar.gz" || text === "targz") return "tgz";
  if (text === "gz") return "gzip";
  if (text === "gzip" || text === "zip" || text === "tar" || text === "tgz") {
    return text;
  }
  return "auto";
}

function stripArchiveExtension(name: string): string {
  return name
    .replace(/\.(tar\.gz|tgz|tar|zip|gz)$/i, "")
    .replace(/^\.+/, "") || "data";
}

function summaryOf(entry: ArchiveEntry): CompressionEntrySummary {
  return {
    name: entry.name,
    size: entry.size,
    mode: entry.mode,
    modifiedAt: entry.mtime.toISOString(),
  };
}

/**
 * Graph node that compresses, decompresses, or lists gzip/zip/tar archives.
 *
 * @example
 * ```typescript
 * const node = new CompressionNode();
 * node.operation = "compress";
 * node.format = "zip";
 * ```
 */
@node("core.io.compression", {
  kind: "core.io.compression",
  category: "IO",
  capabilities: ["binaryStream"],
  color: "#0ea5e9",
  icon: "ti-file-zip",
  width: 96,
  height: 96,
  labels: ["io", "compression", "zip", "gzip", "tar", "archive"],
  metadata: {
    title: "graph.node.io.compression.name",
    description: "graph.node.io.compression.description",
  },
})
@model()
export class CompressionNode extends GraphNode<
  CompressionNodeInput,
  CompressionNodeOutput
> {
  private service(): CompressionService {
    return new CompressionService({
      level: typeof this.level === "number" ? this.level : 6,
    });
  }

  private entryName(
    value: unknown,
    fallback: string
  ): string {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const record = value as Record<string, unknown>;
      const name =
        (typeof record["name"] === "string" && record["name"]) ||
        (typeof record["fileName"] === "string" && record["fileName"]) ||
        (typeof record["path"] === "string" && record["path"]);
      if (name) return basename(String(name));
    }
    const fromPath = graphFilePathOfInput(value);
    return fromPath ? basename(fromPath) : fallback;
  }

  private async collectEntries(
    request: GraphNodeExecutionRequest<CompressionNodeInput>,
    context: GraphExecutionContext | undefined
  ): Promise<ArchiveEntryInput[]> {
    const files = this.files ?? request?.inputs?.["files"];
    if (Array.isArray(files) && files.length > 0) {
      const entries: ArchiveEntryInput[] = [];
      for (const [index, file] of files.entries()) {
        const data = await graphInputBytesOf(
          file,
          context,
          this.encoding ?? "auto"
        );
        entries.push({
          name: this.entryName(file, `file-${index + 1}`),
          data,
        });
      }
      return entries;
    }
    const value = request?.inputs?.["value"];
    if (value === undefined || value === null) {
      throw new GraphExecutionError(
        "Compression node requires a value or files input",
        "GRAPH_COMPRESSION_INPUT_REQUIRED"
      );
    }
    const data = await graphInputBytesOf(value, context, this.encoding ?? "auto");
    const sourceName =
      this.fileName ||
      this.entryName(value, "data");
    return [{ name: sourceName, data }];
  }

  private async writeOutput(
    bytes: Buffer | AsyncIterable<Uint8Array>,
    fileName: string,
    mimeType: string,
    context: GraphExecutionContext | undefined
  ): Promise<GraphBinaryReference | GraphBinaryPayload> {
    if (context?.binaries) {
      return context.binaries.write(bytes, { fileName, mimeType });
    }
    if (Buffer.isBuffer(bytes)) {
      return {
        fileName,
        mimeType,
        byteLength: bytes.byteLength,
        data: bytes.toString("base64"),
      };
    }
    const chunks: Buffer[] = [];
    for await (const chunk of bytes) chunks.push(Buffer.from(chunk));
    const buffer = Buffer.concat(chunks);
    return {
      fileName,
      mimeType,
      byteLength: buffer.byteLength,
      data: buffer.toString("base64"),
    };
  }

  /**
   * Executes the configured compression operation.
   *
   * @param request - The node execution request carrying `value`/`files` inputs.
   * @param context - Optional execution context supplying the binary store.
   * @returns The operation output; binary results go to the store when present.
   * @throws {GraphExecutionError} `GRAPH_COMPRESSION_FAILED` for unexpected
   *   failures, or a more specific `GRAPH_COMPRESSION_*` code for input/format
   *   errors.
   */
  override async execute(
    request: GraphNodeExecutionRequest<CompressionNodeInput>,
    context?: GraphExecutionContext
  ): Promise<GraphExecutionValues> {
    try {
      return await this.run(request, context);
    } catch (error) {
      if (error instanceof GraphExecutionError) throw error;
      throw new GraphExecutionError(
        `Compression node failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
        "GRAPH_COMPRESSION_FAILED"
      );
    }
  }

  private async run(
    request: GraphNodeExecutionRequest<CompressionNodeInput>,
    context?: GraphExecutionContext
  ): Promise<GraphExecutionValues> {
    const service = this.service();
    const operation = (
      typeof this.operation === "string" ? this.operation.trim() : "compress"
    ).toLowerCase() as CompressionOperation;
    const input = request?.inputs?.["value"];

    if (operation === "compress") {
      const entered = await this.collectEntries(request, context);
      const requested = normalizeFormat(this.format);
      const format: CompressionFormat =
        requested === "auto"
          ? this.detectFromName(this.fileName ?? entered[0]?.name) ?? "zip"
          : requested;
      if (format === "gzip" && entered.length === 1 && context?.binaries) {
        const stream = await graphInputStreamOf(input, context);
        if (stream) {
          const fileName =
            this.fileName ||
            `${stripArchiveExtension(String(entered[0].name))}${FORMAT_EXTENSIONS.gzip}`;
          const level = typeof this.level === "number" ? this.level : 6;
          const gzipped = Readable.from(stream).pipe(createGzip({ level }));
          const result = await this.writeOutput(
            gzipped,
            fileName,
            FORMAT_MIME.gzip,
            context
          );
          return {
            result,
            fileName,
            mimeType: FORMAT_MIME.gzip,
            bytes: result.byteLength,
          };
        }
      }
      const bytes = service.compressEntries(entered, format);
      const fileName =
        this.fileName ||
        `${stripArchiveExtension(String(entered[0]?.name ?? "data"))}${FORMAT_EXTENSIONS[format]}`;
      const mimeType = FORMAT_MIME[format];
      const result = await this.writeOutput(bytes, fileName, mimeType, context);
      return { result, fileName, mimeType, bytes: result.byteLength };
    }

    if (operation === "list" || operation === "decompress") {
      if (input === undefined || input === null) {
        throw new GraphExecutionError(
          "Compression node requires a value input",
          "GRAPH_COMPRESSION_INPUT_REQUIRED"
        );
      }
      const bytes = await graphInputBytesOf(input, context, this.encoding ?? "auto");
      const requested = normalizeFormat(this.format);
      const format =
        requested === "auto"
          ? service.detect(bytes, this.fileName ?? this.entryName(input, ""))
          : requested;
      if (!format) {
        throw new GraphExecutionError(
          "Compression node could not detect the archive format; set the format",
          "GRAPH_COMPRESSION_FORMAT_UNKNOWN"
        );
      }
      if (operation === "list") {
        const entries: CompressionEntrySummary[] =
          format === "gzip"
            ? [
                {
                  name:
                    this.entryName(input, "data").replace(/\.gz$/i, "") ||
                    "data",
                  size: service.gunzip(bytes).byteLength,
                  mode: 0o644,
                  modifiedAt: new Date().toISOString(),
                },
              ]
            : service.extract(bytes, format).map(summaryOf);
        return { result: entries, entries };
      }
      if (format === "gzip") {
        const data = service.gunzip(bytes);
        const sourceName =
          this.fileName || this.entryName(input, "data");
        const fileName = this.fileName
          ? this.fileName
          : sourceName.replace(/\.gz$/i, "") || "data";
        const mimeType = mimeTypeFor(fileName);
        const result = await this.writeOutput(data, fileName, mimeType, context);
        return { result, fileName, mimeType, bytes: result.byteLength };
      }
      const entries = service.extract(bytes, format);
      if (entries.length === 0) {
        throw new GraphExecutionError(
          "Compression node found no entries in the archive",
          "GRAPH_COMPRESSION_ARCHIVE_EMPTY"
        );
      }
      const selected = this.entry
        ? entries.find((entry) => entry.name === this.entry)
        : entries[0];
      if (!selected) {
        throw new GraphExecutionError(
          `Compression node could not find archive entry '${this.entry}'`,
          "GRAPH_COMPRESSION_ENTRY_NOT_FOUND",
          { entry: this.entry }
        );
      }
      const fileName = this.fileName || basename(selected.name) || "data";
      const mimeType = mimeTypeFor(fileName);
      const result = await this.writeOutput(
        selected.data,
        fileName,
        mimeType,
        context
      );
      return {
        result,
        fileName,
        mimeType,
        bytes: result.byteLength,
        entries: entries.map(summaryOf),
      };
    }

    throw new GraphExecutionError(
      `Unsupported compression operation '${String(this.operation)}'`,
      "GRAPH_COMPRESSION_OPERATION_INVALID"
    );
  }

  private detectFromName(name: unknown): CompressionFormat | undefined {
    if (typeof name !== "string") return undefined;
    const lower = name.toLowerCase();
    if (lower.endsWith(".zip")) return "zip";
    if (lower.endsWith(".tar.gz") || lower.endsWith(".tgz")) return "tgz";
    if (lower.endsWith(".tar")) return "tar";
    if (lower.endsWith(".gz")) return "gzip";
    return undefined;
  }

  /** Inline value or binary reference to compress/decompress. */
  @input({ handle: "value" })
  value?: unknown;

  /** Files to add to a new archive (compress only). */
  @input({ handle: "files" })
  files?: unknown[];

  /** Operation to perform; defaults to `compress`. */
  @option(["compress", "decompress", "list"])
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.io.compression.fields.operation.label",
    type: "select",
  })
  @input({ handle: "operation", userControlled: true })
  operation: CompressionOperation = "compress";

  /** Archive format; defaults to `auto` detection. */
  @option(["auto", "gzip", "zip", "tar", "tgz"])
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.io.compression.fields.format.label",
    type: "select",
  })
  @input({ handle: "format", userControlled: true })
  format: CompressionFormatOption = "auto";

  /** Optional output file name, overriding the derived name. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.io.compression.fields.fileName.label",
    placeholder: "graph.node.io.compression.fields.fileName.placeholder",
    type: "text",
  })
  @input({ handle: "fileName", userControlled: true })
  fileName?: string;

  /** Archive entry to extract on `decompress`; defaults to the first entry. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.io.compression.fields.entry.label",
    type: "text",
  })
  @input({ handle: "entry", userControlled: true })
  entry?: string;

  /** gzip compression level (1-9); defaults to 6. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.io.compression.fields.level.label",
    type: "number",
  })
  @input({ handle: "level", userControlled: true })
  level?: number;

  /** Input binary encoding; defaults to `auto`. */
  @option(["auto", "base64", "utf8"])
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.io.compression.fields.encoding.label",
    type: "select",
  })
  @input({ handle: "encoding", userControlled: true })
  encoding: GraphBinaryEncoding = "auto";

  /** Resulting archive reference/payload or entry summaries. */
  @output({ handle: "result" })
  result!: CompressionNodeOutput["result"];

  /** Produced file name. */
  @output({ handle: "fileName" })
  fileNameOut?: string;

  /** Produced MIME type. */
  @output({ handle: "mimeType" })
  mimeType?: string;

  /** Produced byte length. */
  @output({ handle: "bytes" })
  bytes?: number;

  /** Entry summaries for `list`/`decompress`. */
  @output({ handle: "entries" })
  entries?: CompressionEntrySummary[];
}
