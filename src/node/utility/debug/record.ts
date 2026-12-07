/**
 * @module as-graph/node/utility/debug/record
 * @summary JSON-safe debug record construction for the `core.utility.debug` node.
 * @description Coerces arbitrary runtime values into {@link GraphJsonValue}s,
 * guarding against cycles, depth, prototype keys, and non-finite numbers.
 */
import type { GraphExecutionContext } from "../../../engine/execution/GraphExecutionContext";
import type { GraphJsonValue, LogNodeLevel } from "../../../shared/graph";

/** Structured debug record emitted by the `core.utility.debug` node. */
export interface GraphDebugRecord {
  /** Fixed node kind that produced the record. */
  kind: "core.utility.debug";
  /** Requested log level. */
  level: LogNodeLevel;
  /** ISO timestamp of the record. */
  timestamp: string;
  /** Run that produced the record. */
  runId: string;
  /** Workflow that produced the record. */
  workflowId: string;
  /** Node that produced the record. */
  nodeId: string;
  /** Execution path to the node. */
  path: string[];
  /** Optional user label. */
  label?: string;
  /** Optional JSON-safe value snapshot. */
  value?: GraphJsonValue;
}

/** Options accepted by {@link buildDebugRecord}. */
export interface DebugRecordOptions {
  /** Requested log level. */
  level: LogNodeLevel;
  /** Optional user label. */
  label?: string;
  /** Whether to include a JSON-safe snapshot of `value`. */
  includeValue: boolean;
  /** The value to snapshot. */
  value: unknown;
  /** Timestamp to use; defaults to now. */
  at?: Date;
}

const MAX_DEBUG_DEPTH = 8;
const UNSAFE_KEYS = new Set(["__proto__", "prototype", "constructor"]);

function toJsonSafe(
  value: unknown,
  depth: number,
  seen: WeakSet<object>
): GraphJsonValue {
  if (value === null) return null;
  switch (typeof value) {
    case "string":
    case "boolean":
      return value;
    case "number":
      return Number.isFinite(value) ? value : String(value);
    case "bigint":
      return value.toString();
    case "undefined":
    case "function":
    case "symbol":
      return null;
    default:
      break;
  }
  const object = value as object;
  if (seen.has(object)) return "[Circular]";
  if (depth >= MAX_DEBUG_DEPTH) return "[MaxDepth]";
  seen.add(object);
  try {
    if (value instanceof Date) return value.toISOString();
    if (value instanceof Error) {
      return { name: value.name, message: value.message };
    }
    if (Array.isArray(value)) {
      return value.map((entry) => toJsonSafe(entry, depth + 1, seen));
    }
    if (value instanceof Map) {
      const record: Record<string, GraphJsonValue> = {};
      for (const [key, entry] of value.entries()) {
        record[String(key)] = toJsonSafe(entry, depth + 1, seen);
      }
      return record;
    }
    if (value instanceof Set) {
      return [...value].map((entry) => toJsonSafe(entry, depth + 1, seen));
    }
    const record: Record<string, GraphJsonValue> = {};
    for (const [key, entry] of Object.entries(
      value as Record<string, unknown>
    )) {
      if (UNSAFE_KEYS.has(key)) continue;
      record[key] = toJsonSafe(entry, depth + 1, seen);
    }
    return record;
  } finally {
    seen.delete(object);
  }
}

/**
 * Coerces any runtime value into a JSON-safe {@link GraphJsonValue}.
 *
 * @param value - The value to coerce.
 * @returns A JSON-safe projection; cycles become `"[Circular]"`, deep values
 *   become `"[MaxDepth]"`, and unsafe prototype keys are dropped.
 */
export function toDebugJson(value: unknown): GraphJsonValue {
  return toJsonSafe(value, 0, new WeakSet<object>());
}

/**
 * Builds a structured debug record from an execution context.
 *
 * @param context - The execution context supplying run/workflow/node identity.
 * @param options - Debug level, label, and optional value snapshot.
 * @returns The structured debug record.
 */
export function buildDebugRecord(
  context: GraphExecutionContext,
  options: DebugRecordOptions
): GraphDebugRecord {
  const record: GraphDebugRecord = {
    kind: "core.utility.debug",
    level: options.level,
    timestamp: (options.at ?? new Date()).toISOString(),
    runId: String(context.runId),
    workflowId: String(context.workflowId),
    nodeId: String(context.node.id),
    path: [...context.path],
  };
  if (options.label) record.label = options.label;
  if (options.includeValue) record.value = toDebugJson(options.value);
  return record;
}
