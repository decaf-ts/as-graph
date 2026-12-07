/**
 * @module as-graph/node/triggers/file
 * @summary `core.trigger.file` node: waits for a filesystem change.
 * @description Wraps {@link FileWatchService} to resolve one path, recursive,
 * match-filtered file event within a timeout, emitting the full event and its
 * flattened fields.
 */
import { model } from "@decaf-ts/decorator-validation";
import { uielement } from "@decaf-ts/ui-decorators";
import { input, node, output } from "../../../shared/graph";
import { GraphNode } from "../../base";
import type {
  GraphExecutionValues,
  GraphNodeExecutionRequest,
} from "../../../engine/types";
import type { GraphExecutionContext } from "../../../engine/execution/GraphExecutionContext";
import { GraphExecutionError } from "../../../engine/errors/GraphExecutionError";
import {
  FileWatchService,
  type FileWatchEvent,
} from "@decaf-ts/integrations/triggers/file";
import {
  asBoolean,
  asNonEmptyString,
  asNumber,
  asStringArray,
} from "../../storage/support";
import { resolveGraphFilePath } from "../../io/file-support";

/** Loose input record accepted by the file trigger. */
export type FileTriggerInput = Record<string, unknown>;

/** Output of a resolved file-watch event. */
export interface FileTriggerOutput {
  /** Full underlying file-watch event. */
  payload: FileWatchEvent;
  /** Event kind (`add`, `change`, `unlink`). */
  event: FileWatchEvent["event"];
  /** Relative watched path. */
  path: string;
  /** Absolute resolved path. */
  absolutePath: string;
  /** File size in bytes, when available. */
  size?: number;
  /** ISO modification timestamp, when available. */
  modifiedAt?: string;
}

function configuredPaths(value: unknown): string[] {
  const array = asStringArray(value);
  if (array) {
    return array
      .map((entry) => asNonEmptyString(entry))
      .filter((entry): entry is string => !!entry);
  }
  const single = asNonEmptyString(value);
  return single ? [single] : [];
}

/**
 * Graph trigger node that waits for the next filesystem change on one or more
 * paths.
 *
 * @example
 * ```typescript
 * const node = new FileTriggerNode();
 * node.paths = "/var/inbox";
 * node.match = "\\.csv$";
 * ```
 */
@node("core.trigger.file", {
  kind: "core.trigger.file",
  category: "Trigger",
  color: "#3b82f6",
  icon: "ti-folder-search",
  width: 96,
  height: 96,
  labels: ["trigger", "file", "filesystem", "watch", "local"],
  metadata: {
    title: "graph.node.trigger.file.name",
    description: "graph.node.trigger.file.description",
    trigger: {
      type: "file",
      recursive: false,
    },
  },
})
@model()
export class FileTriggerNode extends GraphNode<
  FileTriggerInput,
  FileTriggerOutput
> {
  /**
   * Waits for the next matching filesystem event.
   *
   * @param request - The execution request carrying a `value` path fallback.
   * @param context - The execution context supplying the abort signal.
   * @returns The flattened file event fields.
   * @throws {GraphExecutionError} `GRAPH_FILE_TRIGGER_PATH_REQUIRED` when no path
   *   is configured, `GRAPH_TRIGGER_TIMEOUT`/`GRAPH_TRIGGER_ABORTED` for the
   *   corresponding lifecycle failures, or `GRAPH_FILE_TRIGGER_FAILED`.
   */
  override async execute(
    request: GraphNodeExecutionRequest<FileTriggerInput>,
    context: GraphExecutionContext
  ): Promise<GraphExecutionValues> {
    const fromFields = asNonEmptyString(this.paths)
      ?.split(",")
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0) ?? [];
    const paths = fromFields.length
      ? fromFields
      : configuredPaths(request?.inputs?.["value"]);
    if (paths.length === 0) {
      throw new GraphExecutionError(
        "File trigger requires at least one path to watch",
        "GRAPH_FILE_TRIGGER_PATH_REQUIRED"
      );
    }
    const resolved = paths.map((path) => resolveGraphFilePath(path).candidate);
    const timeoutMs = asNumber(this.timeoutMs) ?? 30_000;
    const service = new FileWatchService({
      paths: resolved,
      recursive: asBoolean(this.recursive, false),
      match: asNonEmptyString(this.match),
      debounceMs: asNumber(this.debounceMs),
    });
    try {
      const event = await service.waitForChange({
        timeoutMs,
        signal: context.abortSignal,
      });
      return {
        payload: event,
        event: event.event,
        path: event.path,
        absolutePath: event.absolutePath,
        size: event.size,
        modifiedAt: event.modifiedAt,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (/timed out/i.test(message)) {
        throw new GraphExecutionError(message, "GRAPH_TRIGGER_TIMEOUT", {
          timeoutMs,
        });
      }
      if (/aborted/i.test(message)) {
        throw new GraphExecutionError(message, "GRAPH_TRIGGER_ABORTED");
      }
      throw new GraphExecutionError(
        `File trigger failed: ${message}`,
        "GRAPH_FILE_TRIGGER_FAILED"
      );
    }
  }

  /** Fallback path input when `paths` is not configured. */
  @input({ handle: "value" })
  value?: unknown;

  /** Comma-separated paths to watch. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.trigger.file.fields.paths.label",
    placeholder: "graph.node.trigger.file.fields.paths.placeholder",
    type: "text",
  })
  @input({ handle: "paths", userControlled: true })
  paths?: string;

  /** Whether to watch directories recursively; defaults to `false`. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.trigger.file.fields.recursive.label",
    type: "checkbox",
  })
  @input({ handle: "recursive", userControlled: true })
  recursive?: boolean = false;

  /** Optional regular-expression filter for file names. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.trigger.file.fields.match.label",
    placeholder: "graph.node.trigger.file.fields.match.placeholder",
    type: "text",
  })
  @input({ handle: "match", userControlled: true })
  match?: string;

  /** Debounce window in milliseconds; defaults to 50. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.trigger.file.fields.debounceMs.label",
    type: "number",
  })
  @input({ handle: "debounceMs", userControlled: true })
  debounceMs?: number = 50;

  /** Maximum time to wait for an event; defaults to 30000. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.trigger.file.fields.timeoutMs.label",
    type: "number",
  })
  @input({ handle: "timeoutMs", userControlled: true })
  timeoutMs?: number = 30_000;

  /** Full underlying file-watch event. */
  @output({ handle: "payload" })
  payload!: FileWatchEvent;

  /** Event kind (`add`, `change`, `unlink`). */
  @output({ handle: "event" })
  event!: FileWatchEvent["event"];

  /** Relative watched path. */
  @output({ handle: "path" })
  path!: string;

  /** Absolute resolved path. */
  @output({ handle: "absolutePath" })
  absolutePath!: string;

  /** File size in bytes. */
  @output({ handle: "size" })
  size?: number;

  /** ISO modification timestamp. */
  @output({ handle: "modifiedAt" })
  modifiedAt?: string;
}
