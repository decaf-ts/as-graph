/**
 * @module as-graph/node/utility/debug
 * @summary `core.utility.debug` node: emits a structured JSON-safe debug record.
 * @description Passes its input through unchanged and, when enabled, logs and
 * emits a {@link GraphDebugRecord} built by {@link buildDebugRecord}.
 */
import { model, option } from "@decaf-ts/decorator-validation";
import { uielement } from "@decaf-ts/ui-decorators";
import { input, node, output } from "../../../shared/graph";
import type { LogNodeLevel } from "../../../shared/graph";
import type { GraphExecutionContext } from "../../../engine/execution/GraphExecutionContext";
import type {
  GraphExecutionValues,
  GraphNodeExecutionRequest,
} from "../../../engine/types";
import { GraphNode, graphDefaultInput } from "../../base";
import { buildDebugRecord, type GraphDebugRecord } from "./record";

/** Loose input record accepted by the debug node. */
export type DebugNodeInput = Record<string, unknown>;

/** Output of the debug node. */
export interface DebugNodeOutput {
  /** The unchanged input value. */
  value: unknown;
  /** The structured debug record, when the node is enabled. */
  debug?: GraphDebugRecord;
}

const DEBUG_LEVELS: readonly LogNodeLevel[] = [
  "debug",
  "info",
  "warn",
  "error",
];

/**
 * Graph node that passes data through while emitting structured debug output.
 *
 * @example
 * ```typescript
 * const node = new UtilityDebugNode();
 * node.enabled = true;
 * node.label = "after-transform";
 * ```
 */
@node("core.utility.debug", {
  kind: "core.utility.debug",
  category: "Utility",
  color: "#0d9488",
  icon: "ti-bug",
  width: 96,
  height: 96,
  labels: ["utility", "debug", "structured", "observability"],
  metadata: {
    title: "graph.node.utility.debug.name",
    description: "graph.node.utility.debug.description",
  },
})
@model()
export class UtilityDebugNode extends GraphNode<
  DebugNodeInput,
  DebugNodeOutput
> {
  /** Input value passed through unchanged. */
  @input({ handle: "value" })
  value?: unknown;

  /** Whether to emit a debug record; defaults to `false`. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.utility.debug.fields.enabled.label",
    placeholder: "graph.node.utility.debug.fields.enabled.placeholder",
    type: "boolean",
  })
  @input({ handle: "enabled", userControlled: true })
  enabled: boolean = false;

  /** Optional label attached to the record and log line. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.utility.debug.fields.label.label",
    placeholder: "graph.node.utility.debug.fields.label.placeholder",
    type: "text",
  })
  @input({ handle: "label", userControlled: true })
  label?: string;

  /** Log level used when writing the record; defaults to `debug`. */
  @option(["debug", "info", "warn", "error"])
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.utility.debug.fields.level.label",
    placeholder: "graph.node.utility.debug.fields.level.placeholder",
    type: "select",
  })
  @input({ handle: "level", userControlled: true })
  level: LogNodeLevel = "debug";

  /** Whether the record snapshots the value; defaults to `true`. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.utility.debug.fields.includeValue.label",
    placeholder: "graph.node.utility.debug.fields.includeValue.placeholder",
    type: "boolean",
  })
  @input({ handle: "includeValue", userControlled: true })
  includeValue: boolean = true;

  /**
   * Passes the input through and emits a debug record when enabled.
   *
   * @param request - The execution request carrying the input value.
   * @param context - The execution context supplying identity and logger.
   * @returns The unchanged value and the optional debug record.
   */
  override execute(
    request: GraphNodeExecutionRequest<DebugNodeInput>,
    context: GraphExecutionContext
  ): GraphExecutionValues {
    const value = graphDefaultInput(request.inputs);
    if (!this.enabled) return { value };
    const level = DEBUG_LEVELS.includes(this.level) ? this.level : "debug";
    const record = buildDebugRecord(context, {
      level,
      label: this.label,
      includeValue: this.includeValue !== false,
      value,
    });
    const logger = context.logger as unknown as Record<
      LogNodeLevel,
      (message: string, meta?: Record<string, unknown>) => void
    >;
    logger[level](
      this.label ?? "Debug",
      record as unknown as Record<string, unknown>
    );
    return { value, debug: record };
  }

  /** The unchanged input value. */
  @output({ handle: "value" })
  valueOut!: unknown;

  /** The structured debug record, when enabled. */
  @output({ handle: "debug", type: "object" })
  debug?: GraphDebugRecord;
}
