/**
 * @module as-graph/engine/runs/GraphTestStep
 * @summary Single-node/subgraph "Test step" execution support (SAA-2595 /
 *   P1-06, UI1 backend dependency).
 * @description Isolates a caller-selected node/subgraph from a canonical
 * workflow document, injects the caller's upstream data at the boundary, and
 * shapes the regular engine result into the frontend-safe
 * {@link GraphTestStepResult} wire contract. The source document is never
 * mutated or persisted: the helper builds a synthetic document whose nodes are
 * clones of the selected nodes and whose boundary inputs/outputs carry the
 * injected values and selected outputs.
 *
 * The synthetic document is executed through the normal
 * {@link GraphExecutionEngine.execute} path, so validation, planning, backend
 * delegation (local or Mastra), events, abort handling and budgets stay
 * identical to a full run.
 */
import type {
  GraphEdgeInstance,
  GraphExecutionEvent,
  GraphExecutionStatus,
  GraphInputBinding,
  GraphJsonValue,
  GraphNodeInstance,
  GraphRunEventEnvelope,
  GraphWorkflowDocument,
  GraphWorkflowPortInstance,
} from "../../shared/graph";
import {
  isGraphJsonValue,
  type GraphExecutionErrorPayload,
} from "../../shared/graph";
import type {
  GraphTestStepBudget,
  GraphTestStepNodeResult,
  GraphTestStepRequest,
  GraphTestStepResult,
  GraphTestStepValues,
} from "../../shared/graph";
import {
  GRAPH_TEST_STEP_DEFAULT_MAX_DURATION_MS,
  GRAPH_TEST_STEP_DEFAULT_MAX_NODES,
} from "../../shared/graph";
import { GRAPH_WORKFLOW_BOUNDARY } from "../constants";
import { GraphExecutionError as GraphExecutionErrorClass } from "../errors";
import type {
  GraphResolvedNodeInstance,
  GraphResolvedWorkflow,
} from "../validation/GraphResolvedWorkflow";
import type {
  GraphExecutionResult,
  GraphExecutionValues,
} from "../types";

/**
 * Engine-side Test-step request: the wire contract plus the engine-only controls
 * (an abort signal, a concurrency override, and run metadata) that the HTTP
 * body never carries.
 */
export interface GraphTestStepExecutionRequest extends GraphTestStepRequest {
  /** Caller-supplied abort signal; combined with the wall-clock budget. */
  abortSignal?: AbortSignal;
  /** Optional node-concurrency override for the isolated execution. */
  concurrency?: number;
  /** Optional run metadata forwarded to the engine (e.g. auth facts). */
  metadata?: Record<string, unknown>;
}

/** Budget and selection accounting attached to an engine-side Test-step result. */
export interface GraphTestStepExecutionMetadata {
  /** The source workflow id the step was tested against. */
  sourceWorkflowId: string;
  /** The executed node ids, in request order. */
  targetNodeIds: string[];
  /** Number of nodes the selection contained. */
  nodesSelected: number;
  /** Effective maximum-node budget. */
  maxNodes: number;
  /** Effective wall-clock budget in milliseconds. */
  maxDurationMs: number;
  /** Observed execution duration in milliseconds. */
  durationMs: number;
  /** Source node ids whose upstream value was not supplied for an edge. */
  missingUpstream: string[];
  /** Source node ids from which at least one value was injected. */
  injectedNodeIds: string[];
}

/** Engine-side Test-step result: a normal execution result plus its accounting. */
export interface GraphTestStepExecutionResult extends GraphExecutionResult {
  /** Test-step selection and budget accounting. */
  testStep: GraphTestStepExecutionMetadata;
}

/** The synthetic document plus the values to seed into its boundary inputs. */
export interface GraphTestStepScope {
  /** The isolated, synthetic document (the source document is untouched). */
  document: GraphWorkflowDocument;
  /** Values keyed by the synthetic document's input port ids. */
  inputs: GraphExecutionValues;
  /** The executed node ids. */
  targetNodeIds: string[];
  /** Source node ids from which at least one value was injected. */
  injectedNodeIds: string[];
  /** Source node ids whose injected value was missing for at least one edge. */
  missingUpstream: string[];
}

/**
 * Defensive JSON clone for canonical document fragments. Canonical documents
 * are JSON-safe by contract; a value that cannot round-trip is reported as a
 * typed validation failure rather than silently copied by reference (which
 * would let the isolated execution mutate the source document).
 *
 * @param value - The JSON-safe value to clone.
 * @param label - Diagnostic label naming the cloned fragment.
 * @returns The cloned value.
 */
function cloneDocumentFragment<T>(value: T, label: string): T {
  try {
    return JSON.parse(JSON.stringify(value)) as T;
  } catch (error) {
    throw new GraphExecutionErrorClass(
      `Graph test step could not clone ${label}: ${String(error)}`,
      "GRAPH_DOCUMENT_VALIDATION_ERROR"
    );
  }
}

/** Whether an object owns a property (prototype-pollution-safe). */
function hasOwn(value: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

/** Replaces port-id-unsafe characters with underscores. */
function sanitizeTestStepId(value: string): string {
  return value.replace(/[^A-Za-z0-9_.:-]+/g, "_").slice(0, 120);
}

/**
 * Builds the isolated Test-step document from a validated/resolved source
 * workflow.
 *
 * Edges fully inside the selection are preserved. Every data edge entering the
 * selection becomes a synthetic workflow input carrying the injected upstream
 * value; every data edge leaving the selection becomes an output on the
 * synthetic workflow boundary. Connection edges crossing the selection boundary
 * cannot be represented at the workflow boundary and are dropped (they are
 * structural only). A selected node left with no edge at all gets a coverage
 * edge so the isolated document passes the loose-node gate.
 *
 * @param source - The canonical source document.
 * @param resolved - The source document resolved against the trusted catalogue.
 * @param request - The Test-step request.
 * @returns The isolated document and the boundary input values to seed.
 */
export function buildGraphTestStepScope(
  source: GraphWorkflowDocument,
  resolved: GraphResolvedWorkflow,
  request: GraphTestStepRequest
): GraphTestStepScope {
  const targetNodeIds = [...new Set(request.target.nodeIds)];
  if (targetNodeIds.length === 0) {
    throw new GraphExecutionErrorClass(
      "Graph test step requires at least one target node id",
      "GRAPH_DOCUMENT_VALIDATION_ERROR"
    );
  }
  const targetSet = new Set(targetNodeIds);
  const targetNodes: GraphResolvedNodeInstance[] = [];
  for (const nodeId of targetNodeIds) {
    const node = resolved.nodeById.get(nodeId);
    if (!node) {
      throw new GraphExecutionErrorClass(
        `Graph test step target node '${nodeId}' is not part of workflow '${source.id}'`,
        "GRAPH_NODE_NOT_FOUND",
        { workflowId: source.id, nodeId }
      );
    }
    targetNodes.push(node);
  }

  const nodes = targetNodes.map((node) =>
    cloneDocumentFragment(node.instance, `node '${node.instance.id}'`)
  );
  const nodeById = new Map(nodes.map((node) => [node.id, node]));

  const edges: GraphEdgeInstance[] = [];
  const inputs: GraphWorkflowPortInstance[] = [];
  const outputs: GraphWorkflowPortInstance[] = [];
  const seeded: GraphExecutionValues = {};
  const inputPortIds = new Set<string>();
  const outputPortIds = new Set<string>();
  const edgeIds = new Set<string>();
  const covered = new Set<string>();
  const injectedNodeIds = new Set<string>();
  const missingUpstream = new Set<string>();
  const outputPortByNodePort = new Map<string, string>();

  const addInputPort = (port: GraphWorkflowPortInstance): void => {
    if (inputPortIds.has(port.id)) {
      const existing = inputs.find((candidate) => candidate.id === port.id);
      if (
        existing &&
        existing.defaultValue === undefined &&
        port.defaultValue !== undefined
      ) {
        existing.defaultValue = port.defaultValue;
      }
      return;
    }
    inputPortIds.add(port.id);
    inputs.push(port);
  };
  const addOutputPort = (port: GraphWorkflowPortInstance): string => {
    if (!outputPortIds.has(port.id)) {
      outputPortIds.add(port.id);
      outputs.push(port);
    }
    return port.id;
  };
  const addEdge = (edge: GraphEdgeInstance): void => {
    if (edgeIds.has(edge.id)) return;
    edgeIds.add(edge.id);
    edges.push(edge);
  };
  const uniqueEdgeId = (base: string): string => {
    let candidate = base;
    let index = 1;
    while (edgeIds.has(candidate)) {
      candidate = `${base}#${index}`;
      index += 1;
    }
    return candidate;
  };
  const uniqueInputPortId = (base: string): string => {
    let candidate = sanitizeTestStepId(base);
    let index = 1;
    while (inputPortIds.has(candidate) || outputPortIds.has(candidate)) {
      candidate = `${sanitizeTestStepId(base)}#${index}`;
      index += 1;
    }
    return candidate;
  };
  const uniqueOutputPortId = (base: string): string => {
    let candidate = sanitizeTestStepId(base);
    let index = 1;
    while (inputPortIds.has(candidate) || outputPortIds.has(candidate)) {
      candidate = `${sanitizeTestStepId(base)}#${index}`;
      index += 1;
    }
    return candidate;
  };

  const explicitNodeInputsOf = (
    nodeId: string
  ): GraphTestStepValues | undefined => request.nodeInputs?.[nodeId];

  const valueForIncomingEdge = (
    edge: GraphResolvedWorkflow["edges"][number]
  ): {
    value: unknown;
    hasValue: boolean;
    defaultValue?: GraphJsonValue;
    explicit: boolean;
  } => {
    const explicit = explicitNodeInputsOf(edge.targetNodeId);
    if (explicit && hasOwn(explicit, edge.targetPort)) {
      return { value: explicit[edge.targetPort], hasValue: true, explicit: true };
    }
    if (edge.sourceNodeId === GRAPH_WORKFLOW_BOUNDARY) {
      const provided = request.inputs;
      if (provided && hasOwn(provided, edge.sourcePort)) {
        return { value: provided[edge.sourcePort], hasValue: true, explicit: false };
      }
      const sourcePort = source.inputs.find(
        (port) => port.id === edge.sourcePort
      );
      return {
        value: undefined,
        hasValue: false,
        ...(sourcePort?.defaultValue !== undefined
          ? { defaultValue: sourcePort.defaultValue }
          : {}),
        explicit: false,
      };
    }
    const upstream = request.upstream?.[edge.sourceNodeId];
    if (upstream && hasOwn(upstream, edge.sourcePort)) {
      return { value: upstream[edge.sourcePort], hasValue: true, explicit: false };
    }
    return { value: undefined, hasValue: false, explicit: false };
  };

  for (const edge of resolved.edges) {
    const sourceInside =
      edge.sourceNodeId !== GRAPH_WORKFLOW_BOUNDARY &&
      targetSet.has(edge.sourceNodeId);
    const targetInside =
      edge.targetNodeId !== GRAPH_WORKFLOW_BOUNDARY &&
      targetSet.has(edge.targetNodeId);

    if (edge.type === "connection") {
      if (sourceInside && targetInside) {
        addEdge(cloneDocumentFragment(edge.edge, `edge '${edge.id}'`));
        covered.add(edge.sourceNodeId);
        covered.add(edge.targetNodeId);
      }
      continue;
    }

    if (sourceInside && targetInside) {
      addEdge(cloneDocumentFragment(edge.edge, `edge '${edge.id}'`));
      covered.add(edge.sourceNodeId);
      covered.add(edge.targetNodeId);
      continue;
    }

    if (!sourceInside && targetInside) {
      const incoming = valueForIncomingEdge(edge);
      let portId: string;
      if (edge.sourceNodeId === GRAPH_WORKFLOW_BOUNDARY) {
        portId = edge.sourcePort;
        addInputPort({
          id: portId,
          ...(incoming.defaultValue !== undefined
            ? { defaultValue: incoming.defaultValue }
            : {}),
        });
      } else {
        portId = uniqueInputPortId(
          `test.step.in.${edge.sourceNodeId}.${edge.sourcePort}`
        );
        addInputPort({ id: portId });
      }
      if (incoming.hasValue) {
        seeded[portId] = incoming.value;
        if (edge.sourceNodeId !== GRAPH_WORKFLOW_BOUNDARY) {
          injectedNodeIds.add(edge.sourceNodeId);
        }
      } else if (
        edge.sourceNodeId !== GRAPH_WORKFLOW_BOUNDARY &&
        !incoming.explicit
      ) {
        const upstream = request.upstream?.[edge.sourceNodeId];
        if (!upstream || !hasOwn(upstream, edge.sourcePort)) {
          missingUpstream.add(edge.sourceNodeId);
        }
      }
      addEdge({
        id: uniqueEdgeId(`test.step.edge.in.${edge.id}`),
        type: "data",
        source: { scope: "workflow", port: portId },
        target: {
          scope: "node",
          nodeId: edge.targetNodeId,
          port: edge.targetPort,
        },
      });
      covered.add(edge.targetNodeId);
      continue;
    }

    if (sourceInside && !targetInside) {
      let portId: string;
      if (edge.targetNodeId === GRAPH_WORKFLOW_BOUNDARY) {
        portId = edge.targetPort;
        addOutputPort({ id: portId });
      } else {
        const key = `${edge.sourceNodeId}\u0000${edge.sourcePort}`;
        const existing = outputPortByNodePort.get(key);
        if (existing !== undefined) {
          portId = existing;
        } else {
          portId = uniqueOutputPortId(
            `test.step.out.${edge.sourceNodeId}.${edge.sourcePort}`
          );
          addOutputPort({ id: portId });
          outputPortByNodePort.set(key, portId);
        }
      }
      addEdge({
        id: uniqueEdgeId(`test.step.edge.out.${edge.id}`),
        type: "data",
        source: {
          scope: "node",
          nodeId: edge.sourceNodeId,
          port: edge.sourcePort,
        },
        target: { scope: "workflow", port: portId },
      });
      covered.add(edge.sourceNodeId);
      continue;
    }

    // Both endpoints outside the selection: not part of the isolated run.
  }

  // Explicit per-target-node input overrides for ports without an incoming
  // original edge. These are injected as boundary edges even when the source
  // document had nothing wired to the port.
  for (const node of targetNodes) {
    const explicit = explicitNodeInputsOf(node.instance.id);
    if (!explicit) continue;
    const declared = new Set(node.manifest.inputs.map((port) => port.id));
    const cloned = nodeById.get(node.instance.id) as GraphNodeInstance;
    for (const [portId, value] of Object.entries(explicit)) {
      if (!declared.has(portId)) {
        throw new GraphExecutionErrorClass(
          `Graph test step node '${node.instance.id}' has no input port '${portId}'`,
          "GRAPH_DOCUMENT_VALIDATION_ERROR",
          { workflowId: source.id, nodeId: node.instance.id, port: portId }
        );
      }
      const alreadyWired = edges.some(
        (edge) =>
          edge.type === "data" &&
          edge.target.scope === "node" &&
          edge.target.nodeId === node.instance.id &&
          edge.target.port === portId
      );
      if (alreadyWired) continue;
      // The injected edge wins over a same-port binding, so drop the binding
      // from the cloned node; the source document is untouched.
      if (cloned.inputBindings && hasOwn(cloned.inputBindings, portId)) {
        const bindings = cloned.inputBindings as Record<string, GraphInputBinding>;
        delete bindings[portId];
      }
      const scopePortId = uniqueInputPortId(
        `test.step.input.${node.instance.id}.${portId}`
      );
      addInputPort({ id: scopePortId });
      seeded[scopePortId] = value;
      addEdge({
        id: uniqueEdgeId(
          `test.step.edge.input.${node.instance.id}.${portId}`
        ),
        type: "data",
        source: { scope: "workflow", port: scopePortId },
        target: { scope: "node", nodeId: node.instance.id, port: portId },
      });
      covered.add(node.instance.id);
    }
  }

  // Every isolated node must participate in at least one edge (loose-node
  // gate). Prefer an output coverage edge (no binding conflict); fall back to
  // an unbound input edge, then fail closed for a port-less node.
  for (const node of targetNodes) {
    if (covered.has(node.instance.id)) continue;
    if (node.manifest.outputs.length > 0) {
      const port = node.manifest.outputs[0].id;
      const outputPortId = uniqueOutputPortId(
        `test.step.cover.out.${node.instance.id}.${port}`
      );
      addOutputPort({ id: outputPortId });
      addEdge({
        id: uniqueEdgeId(`test.step.edge.cover.out.${node.instance.id}`),
        type: "data",
        source: { scope: "node", nodeId: node.instance.id, port },
        target: { scope: "workflow", port: outputPortId },
      });
      covered.add(node.instance.id);
      continue;
    }
    if (node.manifest.inputs.length > 0) {
      const bindings = node.instance.inputBindings ?? {};
      const port =
        node.manifest.inputs.find((candidate) => !hasOwn(bindings, candidate.id)) ??
        node.manifest.inputs[0];
      const inputPortId = uniqueInputPortId(
        `test.step.cover.in.${node.instance.id}.${port.id}`
      );
      addInputPort({ id: inputPortId });
      addEdge({
        id: uniqueEdgeId(`test.step.edge.cover.in.${node.instance.id}`),
        type: "data",
        source: { scope: "workflow", port: inputPortId },
        target: { scope: "node", nodeId: node.instance.id, port: port.id },
      });
      covered.add(node.instance.id);
      continue;
    }
    throw new GraphExecutionErrorClass(
      `Graph test step target node '${node.instance.id}' declares no ports and cannot be isolated`,
      "GRAPH_DOCUMENT_VALIDATION_ERROR",
      { workflowId: source.id, nodeId: node.instance.id }
    );
  }

  const document: GraphWorkflowDocument = {
    id: source.id,
    name: source.name,
    inputs,
    outputs,
    nodes,
    edges,
    ...(source.settings !== undefined
      ? { settings: cloneDocumentFragment(source.settings, "workflow settings") }
      : {}),
    metadata: {
      ...(source.metadata !== undefined
        ? cloneDocumentFragment(source.metadata, "workflow metadata")
        : {}),
      testStep: {
        targetNodeIds,
      },
    },
  };

  return {
    document,
    inputs: seeded,
    targetNodeIds,
    injectedNodeIds: [...injectedNodeIds],
    missingUpstream: [...missingUpstream],
  };
}

/** Projects an engine Date to an ISO string, when defined. */
function isoOrUndefined(value?: Date): string | undefined {
  return value instanceof Date ? value.toISOString() : undefined;
}

/** Projects an engine event to the JSON-safe run envelope shape. */
function toRunEventEnvelope(
  event: GraphExecutionEvent,
  workflowId: string
): GraphRunEventEnvelope {
  const payload = isGraphJsonValue(event.payload)
    ? (event.payload as GraphJsonValue)
    : undefined;
  return {
    runId: event.runId,
    workflowId,
    sequence: event.sequence,
    type: event.type,
    timestamp: isoOrUndefined(event.timestamp) ?? new Date(0).toISOString(),
    ...(event.nodeId !== undefined ? { nodeId: event.nodeId } : {}),
    ...(event.edgeId !== undefined ? { edgeId: event.edgeId } : {}),
    ...(payload !== undefined ? { payload } : {}),
    ...(event.error !== undefined ? { error: event.error } : {}),
    ...(event.parentRunId !== undefined
      ? { parentRunId: event.parentRunId }
      : {}),
    ...(event.path !== undefined ? { path: event.path } : {}),
  };
}

/**
 * Projects an engine-side Test-step result to the frontend-safe
 * {@link GraphTestStepResult} wire contract.
 *
 * @param result - The engine-side result returned by `engine.executeTestStep`.
 * @returns The JSON-safe HTTP response body.
 */
export function graphTestStepResultToWire(
  result: GraphTestStepExecutionResult
): GraphTestStepResult {
  const nodeResults: Record<string, GraphTestStepNodeResult> = {};
  for (const [nodeId, nodeResult] of Object.entries(result.nodeResults)) {
    nodeResults[nodeId] = {
      nodeId: nodeResult.nodeId,
      status: nodeResult.status as GraphExecutionStatus,
      inputs: { ...nodeResult.inputs },
      ...(nodeResult.outputs !== undefined
        ? { outputs: { ...nodeResult.outputs } }
        : {}),
      ...(nodeResult.error !== undefined
        ? { error: nodeResult.error as GraphExecutionErrorPayload }
        : {}),
      startedAt:
        isoOrUndefined(nodeResult.startedAt) ?? new Date(0).toISOString(),
      ...(isoOrUndefined(nodeResult.finishedAt) !== undefined
        ? { finishedAt: isoOrUndefined(nodeResult.finishedAt) }
        : {}),
      ...(nodeResult.fromCache !== undefined
        ? { fromCache: nodeResult.fromCache }
        : {}),
      ...(nodeResult.pinned !== undefined ? { pinned: nodeResult.pinned } : {}),
    };
  }

  const { testStep } = result;
  return {
    runId: result.runId,
    workflowId: testStep.sourceWorkflowId,
    documentId: result.workflowId,
    targetNodeIds: [...testStep.targetNodeIds],
    status: result.status,
    outputs: { ...result.outputs },
    nodeResults,
    events: result.events.map((event) =>
      toRunEventEnvelope(event, testStep.sourceWorkflowId)
    ),
    startedAt: isoOrUndefined(result.startedAt) ?? new Date(0).toISOString(),
    ...(isoOrUndefined(result.finishedAt) !== undefined
      ? { finishedAt: isoOrUndefined(result.finishedAt) }
      : {}),
    budget: {
      maxNodes: testStep.maxNodes,
      maxDurationMs: testStep.maxDurationMs,
      nodesSelected: testStep.nodesSelected,
      nodesExecuted: Object.keys(result.nodeResults).length,
      durationMs: testStep.durationMs,
    },
    ...(testStep.missingUpstream.length > 0
      ? { missingUpstream: [...testStep.missingUpstream] }
      : {}),
  };
}

/**
 * Resolves the effective Test-step budget, applying module defaults.
 *
 * @param budget - Optional caller-supplied budget.
 * @returns The effective maximum nodes and wall-clock duration.
 */
export function resolveGraphTestStepBudget(
  budget?: GraphTestStepBudget
): { maxNodes: number; maxDurationMs: number } {
  const maxNodes =
    budget?.maxNodes !== undefined &&
    Number.isInteger(budget.maxNodes) &&
    budget.maxNodes > 0
      ? budget.maxNodes
      : GRAPH_TEST_STEP_DEFAULT_MAX_NODES;
  const maxDurationMs =
    budget?.maxDurationMs !== undefined &&
    Number.isFinite(budget.maxDurationMs) &&
    budget.maxDurationMs > 0
      ? budget.maxDurationMs
      : GRAPH_TEST_STEP_DEFAULT_MAX_DURATION_MS;
  return { maxNodes, maxDurationMs };
}
