/**
 * @module as-graph/shared/GraphTestStepContract
 * @summary Frontend-safe wire contract for single-node/subgraph "Test step"
 *   execution (SAA-2595 / P1-06, UI1 backend dependency).
 * @description A Test step executes one node, or a selected subgraph, against
 * injected upstream data without mutating or persisting the source workflow
 * document. The request/response shapes below are the contract the editor's
 * per-node debugger consumes; the engine resolves the saved/inline document,
 * isolates the target subgraph, injects the caller's upstream values, applies a
 * node/time budget, and streams the regular engine event sequence.
 *
 * This module is frontend-safe: it carries declarations and JSON-safe
 * constants only — never engine, Nest, or Node imports.
 */
import type { GraphExecutionStatus } from "./constants";
import type { GraphExecutionErrorPayload, GraphRunEventEnvelope } from "./types";
import type { GraphWorkflowDocument } from "./document";

/** A JSON-safe value bag exchanged with a Test step. */
export type GraphTestStepValues = Record<string, unknown>;

/**
 * The node selection a Test step runs. One id is a single-node test; several
 * ids run the induced subgraph over only those nodes (internal edges are kept,
 * every edge into the selection becomes an injected workflow input, and every
 * edge out of the selection is surfaced as a test-step output).
 */
export interface GraphTestStepTarget {
  /** Top-level document node ids to run. Must be non-empty and unique. */
  nodeIds: string[];
}

/**
 * Server-enforced budgets for a Test step. Omitted members fall back to the
 * module defaults ({@link GRAPH_TEST_STEP_DEFAULT_MAX_NODES},
 * {@link GRAPH_TEST_STEP_DEFAULT_MAX_DURATION_MS}).
 */
export interface GraphTestStepBudget {
  /** Maximum number of target nodes the selection may contain. */
  maxNodes?: number;
  /** Wall-clock budget for the isolated execution. */
  maxDurationMs?: number;
}

/**
 * Wire request for `POST /graph/test-steps`.
 *
 * Exactly one of `workflow` (inline canonical document) or `workflowId` (saved
 * workflow, resolved through the run controller's workflow service) must be
 * supplied. `upstream` is keyed by the original *source node id*, so it can be
 * fed directly from a prior run's `nodeResults`; `nodeInputs` is keyed by the
 * target node id and wins over an injected upstream value for the same port.
 */
export interface GraphTestStepRequest {
  /** Inline canonical workflow document to test against. */
  workflow?: GraphWorkflowDocument;
  /** Saved workflow id to test against. */
  workflowId?: string;
  /** The node/subgraph to execute. */
  target: GraphTestStepTarget;
  /**
   * Injected upstream data keyed by source node id → output port → value. Values
   * are routed through the source document's original data edges.
   */
  upstream?: Record<string, GraphTestStepValues>;
  /**
   * Injected values for edges sourced from the workflow boundary, keyed by the
   * original workflow input port id.
   */
  inputs?: GraphTestStepValues;
  /**
   * Explicit per-target-node input values keyed by target node id → input port →
   * value. Wins over `upstream` for the same winning port and is injected even
   * when the node had no original incoming edge.
   */
  nodeInputs?: Record<string, GraphTestStepValues>;
  /** Optional budgets; omitted members use the module defaults. */
  budget?: GraphTestStepBudget;
}

/** Per-node result projected by a Test step. */
export interface GraphTestStepNodeResult {
  /** Canonical node id. */
  nodeId: string;
  /** Node execution status. */
  status: GraphExecutionStatus;
  /** Effective inputs the node received (after injection/bindings/defaults). */
  inputs: GraphTestStepValues;
  /** Node outputs, when the node produced them. */
  outputs?: GraphTestStepValues;
  /** Structured failure payload, on a failed node. */
  error?: GraphExecutionErrorPayload;
  /** ISO-8601 execution start. */
  startedAt: string;
  /** ISO-8601 execution finish, when the node finished. */
  finishedAt?: string;
  /** Whether the value came from a pin/cache (never for Test steps). */
  fromCache?: boolean;
  /** Whether the value came from a pin (never for Test steps). */
  pinned?: boolean;
}

/** The effective budgets a Test step ran under. */
export interface GraphTestStepEffectiveBudget {
  /** Maximum target nodes allowed. */
  maxNodes: number;
  /** Wall-clock budget in milliseconds. */
  maxDurationMs: number;
  /** Number of target nodes the selection contained. */
  nodesSelected: number;
  /** Number of nodes that produced a result. */
  nodesExecuted: number;
  /** Observed wall-clock duration in milliseconds. */
  durationMs: number;
}

/**
 * Wire response for `POST /graph/test-steps`: the regular execution result
 * projected for the editor — the source workflow id, the executed selection,
 * per-node results, the synthetic test-step outputs, and the engine event
 * sequence, all JSON/ISO-safe.
 */
export interface GraphTestStepResult {
  /** Run id generated for the isolated execution. */
  runId: string;
  /** Source (saved or inline) workflow id the step was tested against. */
  workflowId: string;
  /** Internal id of the synthetic isolated document (diagnostics only). */
  documentId: string;
  /** The node ids that were executed. */
  targetNodeIds: string[];
  /** Terminal execution status. */
  status: GraphExecutionStatus;
  /** Values routed to the isolated document's output boundary. */
  outputs: GraphTestStepValues;
  /** Per-node results keyed by node id. */
  nodeResults: Record<string, GraphTestStepNodeResult>;
  /** Engine event sequence in emission order (ISO timestamps). */
  events: GraphRunEventEnvelope[];
  /** ISO-8601 execution start. */
  startedAt: string;
  /** ISO-8601 execution finish, when finished. */
  finishedAt?: string;
  /** Budget accounting for the isolated execution. */
  budget: GraphTestStepEffectiveBudget;
  /**
   * Source node ids for which no injected upstream value was supplied for at
   * least one outgoing source port, so the target ran without that input. This
   * is diagnostic only: it never fails the step.
   */
  missingUpstream?: string[];
}

/** HTTP route serving the Test-step contract. */
export const GRAPH_TEST_STEP_ROUTE = "/graph/test-steps";

/** Default maximum number of target nodes a single Test step may run. */
export const GRAPH_TEST_STEP_DEFAULT_MAX_NODES = 200;

/** Default wall-clock budget for a Test step execution. */
export const GRAPH_TEST_STEP_DEFAULT_MAX_DURATION_MS = 120_000;

/**
 * Runtime, JSON-safe descriptor of the wire contract. Exposed so a contract
 * snapshot test can pin the published request/response shape without importing
 * engine internals.
 */
export const GRAPH_TEST_STEP_CONTRACT = {
  version: 1,
  route: GRAPH_TEST_STEP_ROUTE,
  request: {
    required: ["target"],
    optional: ["workflow", "workflowId", "upstream", "inputs", "nodeInputs", "budget"],
    exclusive: ["workflow", "workflowId"],
    target: ["nodeIds"],
    budget: ["maxNodes", "maxDurationMs"],
  },
  result: {
    required: [
      "runId",
      "workflowId",
      "documentId",
      "targetNodeIds",
      "status",
      "outputs",
      "nodeResults",
      "events",
      "startedAt",
      "budget",
    ],
    optional: ["finishedAt", "missingUpstream"],
    budget: ["maxNodes", "maxDurationMs", "nodesSelected", "nodesExecuted", "durationMs"],
    nodeResult: [
      "nodeId",
      "status",
      "inputs",
      "outputs",
      "error",
      "startedAt",
      "finishedAt",
      "fromCache",
      "pinned",
    ],
  },
} as const;

/**
 * Type guard for {@link GraphTestStepTarget}: a non-empty, string-only,
 * duplicate-free `nodeIds` array.
 *
 * @param value - Candidate target object.
 * @returns `true` when the value is a valid Test-step target.
 */
export function isGraphTestStepTarget(
  value: unknown
): value is GraphTestStepTarget {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const nodeIds = (value as Record<string, unknown>)["nodeIds"];
  if (!Array.isArray(nodeIds) || nodeIds.length === 0) return false;
  if (!nodeIds.every((id) => typeof id === "string" && id.length > 0)) {
    return false;
  }
  return new Set(nodeIds).size === nodeIds.length;
}

/**
 * Normalizes a Test-step target to its ordered, duplicate-free node id list.
 *
 * @param target - The requested target selection.
 * @returns The normalized node ids, in request order.
 */
export function graphTestStepNodeIds(target: GraphTestStepTarget): string[] {
  return [...new Set(target.nodeIds)];
}
