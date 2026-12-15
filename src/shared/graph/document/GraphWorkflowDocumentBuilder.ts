import { ValidationError } from "@decaf-ts/db-decorators";
import type { Constructor } from "@decaf-ts/decoration";
import type { Model } from "@decaf-ts/decorator-validation";
import type { GraphJsonValue } from "./GraphJsonValue";
import {
  isGraphJsonSafeValue,
  isGraphUnsafeObjectKey,
} from "./GraphJsonValue";
import type { GraphEndpoint, GraphNodeEndpoint, GraphWorkflowEndpoint } from "./GraphEndpoint";
import { isGraphEndpoint, isGraphNodeEndpoint, isGraphWorkflowEndpoint } from "./GraphEndpoint";
import type { GraphInputBinding, GraphOutputBinding } from "./GraphNodeBinding";
import { isGraphInputBinding } from "./GraphNodeBinding";
import type { GraphErrorBoundaryConfiguration } from "./GraphErrorBoundaryConfiguration";
import type { GraphValueReference } from "./GraphLoopConfiguration";
import type { GraphLoopConfiguration } from "./GraphLoopConfiguration";
import type { GraphWorkflowUiState, GraphNodeUiState } from "./GraphWorkflowUiState";
import {
  type GraphCanvasAnnotation,
  type GraphCanvasAnnotationInput,
  type GraphCanvasAnnotationPatch,
  graphCanvasAnnotationCloneOf,
  graphCanvasAnnotationOf,
  graphCanvasAnnotationPatchedOf,
  isGraphCanvasAnnotation,
} from "./GraphCanvasAnnotation";
import type { GraphEdgeInstance } from "./GraphEdgeInstance";
import type { GraphNodeInstance } from "./GraphNodeInstance";
import {
  graphNodeClassMetadataOf,
  graphNodeParameterDefaultsOf,
  graphNodeStateDefaultsOf,
  graphNodeStateValuesOf,
  uniqueGraphNodeId,
} from "./GraphNodeDerivation";
import { graphDefinitionOf, graphNodeMetadataOf } from "../reader";
import type {
  GraphWorkflowDocument,
  GraphWorkflowPortInstance,
  GraphWorkflowSettings,
} from "./GraphWorkflowDocument";
import type { GraphExecutionDocumentRecord } from "../execution";
import { isGraphValueSchema } from "../catalog/GraphValueSchema";

/** A workflow boundary port accepted by {@link GraphWorkflowDocumentBuilder}. */
export type GraphWorkflowPortInput = GraphWorkflowPortInstance;

/** Options for constructing a {@link GraphWorkflowDocumentBuilder}. */
export interface GraphWorkflowDocumentBuilderOptions {
  /** Document id; defaults to an empty string when omitted. */
  id?: string;
  /** Human-readable document name; defaults to an empty string when omitted. */
  name?: string;
}

/**
 * Optional per-node overrides accepted when {@link
 * GraphWorkflowDocumentBuilder.addNode} is given a node class or a decorated
 * node instance. Every key is merged on top of the value derived from the
 * node's decoration metadata, so callers can tune one field without restating
 * the rest of the node.
 */
export interface GraphNodeOverrideOptions {
  /** Explicit node id; when omitted an id is derived from the class tag/kind. */
  id?: string;
  /** Human-readable label; defaults to the class tag. */
  label?: string;
  /**
   * Parameter values merged on top of the class's declared port defaults.
   * Override keys win; unspecified keys keep their derived defaults.
   */
  parameters?: Record<string, GraphJsonValue>;
  /** Editor/display metadata merged on top of the class's `graph.metadata`. */
  metadata?: Record<string, GraphJsonValue>;
  /**
   * Persisted `@state()` values merged on top of the class defaults (for a
   * class) or the instance's current values (for an instance). Override keys
   * win.
   */
  state?: Record<string, GraphJsonValue>;
  /** Explicit input bindings; when omitted the class-derived value is used. */
  inputBindings?: Record<string, GraphInputBinding>;
  /** Explicit output bindings; when omitted the class-derived value is used. */
  outputBindings?: Record<string, GraphOutputBinding>;
  /** Marks the node disabled in the document. */
  disabled?: boolean;
  /** Loop configuration for the node (overrides any derived value). */
  loop?: GraphLoopConfiguration;
  /** Error-boundary configuration for the node. */
  errorBoundary?: GraphErrorBoundaryConfiguration;
  /** Editor UI state for the node (e.g. canvas position). */
  ui?: GraphNodeUiState;
}

/**
 * Fluent builder for the canonical {@link GraphWorkflowDocument}
 * (DECAF-50 §4.4.4). Collects boundary ports, node instances, edges, and
 * optional settings/metadata/UI state, then validates and freezes a
 * defensively-copied document on {@link GraphWorkflowDocumentBuilder.build}.
 */
export class GraphWorkflowDocumentBuilder {
  private readonly document: GraphWorkflowDocument;
  private readonly nodeIds = new Set<string>();

  /**
   * @param id Document id.
   * @param name Optional document name; defaults to an empty string.
   */
  constructor(id: string, name?: string) {
    this.document = {
      id,
      name: name ?? "",
      inputs: [],
      outputs: [],
      nodes: [],
      edges: [],
    };
  }

  /** Appends a workflow input port. */
  addInput(port: GraphWorkflowPortInput): this {
    this.document.inputs.push(port);
    return this;
  }

  /** Appends a workflow output port. */
  addOutput(port: GraphWorkflowPortInput): this {
    this.document.outputs.push(port);
    return this;
  }

  /**
   * Appends a node. Accepts either a hand-built {@link GraphNodeInstance} or a
   * node class / decorated node instance, in which case the canonical instance
   * is derived from the node's decoration metadata (ports → `parameters`,
   * `graph.metadata` → `metadata`, `@state()` → `state`) and any `overrides`
   * are merged on top.
   *
   * @returns this builder, for chaining.
   */
  addNode(node: GraphNodeInstance): this;
  addNode(nodeClass: Constructor, overrides?: GraphNodeOverrideOptions): this;
  addNode(nodeInstance: Model, overrides?: GraphNodeOverrideOptions): this;
  addNode(
    node: GraphNodeInstance | Constructor | Model,
    overrides?: GraphNodeOverrideOptions
  ): this {
    if (isDecoratedNodeInput(node)) {
      this.addDerivedNode(node as Constructor | Model, overrides);
    } else {
      this.appendNode(node as GraphNodeInstance);
    }
    return this;
  }

  /**
   * Derives and appends a canonical node instance from a node class or a
   * decorated node instance, merging `overrides` on top of the derived values.
   *
   * @returns the stored {@link GraphNodeInstance}, including its resolved id.
   */
  addDerivedNode(
    node: Constructor | Model,
    overrides?: GraphNodeOverrideOptions
  ): GraphNodeInstance {
    const definition = graphDefinitionOf(node as never);
    const kind = definition.kind ?? definition.tag;
    const id = uniqueGraphNodeId(
      overrides?.id ?? definition.tag ?? kind,
      this.nodeIds
    );
    const parameters: Record<string, GraphJsonValue> = {
      ...graphNodeParameterDefaultsOf(definition.ports),
      ...(overrides?.parameters ?? {}),
    };
    const metadata = mergeGraphRecords(
      graphNodeClassMetadataOf(definition),
      overrides?.metadata
    );
    const state = mergeGraphRecords(
      typeof node === "function"
        ? graphNodeStateDefaultsOf(node)
        : graphNodeStateValuesOf(node),
      overrides?.state
    );
    const instance: GraphNodeInstance = { id, kind, parameters };
    const label = overrides?.label ?? definition.tag;
    if (label !== undefined) instance.label = label;
    if (metadata) instance.metadata = metadata;
    if (state) instance.state = state;
    if (overrides?.inputBindings) instance.inputBindings = overrides.inputBindings;
    if (overrides?.outputBindings) instance.outputBindings = overrides.outputBindings;
    if (overrides?.disabled !== undefined) instance.disabled = overrides.disabled;
    if (overrides?.loop) instance.loop = overrides.loop;
    if (overrides?.errorBoundary) instance.errorBoundary = overrides.errorBoundary;
    if (overrides?.ui) instance.ui = overrides.ui;
    return this.appendNode(instance);
  }

  private appendNode(node: GraphNodeInstance): GraphNodeInstance {
    const stored: GraphNodeInstance = {
      ...node,
      parameters: node.parameters ?? {},
    };
    this.document.nodes.push(stored);
    this.nodeIds.add(stored.id);
    return stored;
  }

  /**
   * Merges `patch` into an already-added node, addressed by id. Used by
   * {@link GraphFlowBuilder} to apply late `state`/`ui`/`pinned`/`else` updates
   * after a node has been appended. The node's `id` and `kind` cannot be changed.
   *
   * @throws ValidationError when no node with `nodeId` has been added.
   */
  patchNode(
    nodeId: string,
    patch: Partial<Omit<GraphNodeInstance, "id" | "kind">>
  ): this {
    const node = this.document.nodes.find((candidate) => candidate.id === nodeId);
    if (!node) {
      throw new ValidationError(
        `Cannot patch node '${nodeId}': it is not part of the document`
      );
    }
    Object.assign(node, patch);
    return this;
  }

  /** Returns the added node with `nodeId`, when present. */
  getNode(nodeId: string): GraphNodeInstance | undefined {
    return this.document.nodes.find((candidate) => candidate.id === nodeId);
  }

  /** Returns whether the node with `nodeId` carries a configuration under `key`. */
  hasNodeConfig(nodeId: string, key: string): boolean {
    const node = this.getNode(nodeId);
    if (!node) return false;
    if (key === "loop") return node.loop !== undefined;
    if (key === "state") return node.state !== undefined;
    if (key === "errorBoundary") return node.errorBoundary !== undefined;
    return key in (node as unknown as Record<string, unknown>);
  }

  /** Appends an edge instance. */
  addEdge(edge: GraphEdgeInstance): this {
    this.document.edges.push(edge);
    return this;
  }

  /** Sets (or clears) the document's free-form settings bag. */
  setSettings(settings?: GraphWorkflowSettings): this {
    this.document.settings = settings;
    return this;
  }

  /**
   * @description Sets (or clears) the document's `settings.execution` selection record.
   * @summary The record is JSON-safe: literal values or a `{ "$resolver": "<ref>" }` reference plus an
   * optional literal snapshot — never a function or code string. Passing `undefined` removes the key.
   * @param {GraphExecutionDocumentRecord} [execution] - The execution selection record, or `undefined` to clear it.
   * @returns {GraphWorkflowDocumentBuilder} This builder for chaining.
   */
  setExecution(execution?: GraphExecutionDocumentRecord): this {
    if (execution === undefined) {
      if (this.document.settings) {
        const rest: GraphWorkflowSettings = { ...this.document.settings };
        delete rest["execution"];
        this.document.settings = Object.keys(rest).length ? rest : undefined;
      }
      return this;
    }
    this.document.settings = {
      ...(this.document.settings ?? {}),
      execution: execution as unknown as GraphJsonValue,
    };
    return this;
  }

  /**
   * @description Returns the document's current `settings.execution` record.
   * @returns {GraphExecutionDocumentRecord | undefined} The execution selection record, or `undefined` when unset.
   */
  getExecution(): GraphExecutionDocumentRecord | undefined {
    return this.document.settings?.["execution"] as
      | GraphExecutionDocumentRecord
      | undefined;
  }

  /** Sets (or clears) the document's metadata bag. */
  setMetadata(metadata?: Record<string, GraphJsonValue>): this {
    this.document.metadata = metadata;
    return this;
  }

  /** Sets (or clears) the document's editor UI state. */
  setUi(ui?: GraphWorkflowUiState): this {
    this.document.ui = ui;
    return this;
  }

  /** Returns a copy of the document's persisted canvas annotations. */
  getAnnotations(): GraphCanvasAnnotation[] {
    return (this.document.ui?.annotations ?? []).map(graphCanvasAnnotationCloneOf);
  }

  /**
   * Appends a persisted canvas annotation (P4-13 / UI12). Accepts a full
   * annotation or the declarative numeric input (`x`/`y`/`width`/`height`), so
   * a sticky note is authorable without the canvas — the declarative
   * counterpart of the editor affordance.
   *
   * @returns the stored {@link GraphCanvasAnnotation}, including its resolved id.
   */
  addAnnotation(
    annotation: GraphCanvasAnnotation | GraphCanvasAnnotationInput
  ): GraphCanvasAnnotation {
    const existing = this.document.ui?.annotations ?? [];
    const used = new Set(existing.map((entry) => entry.id));
    const next = isGraphCanvasAnnotation(annotation)
      ? graphCanvasAnnotationCloneOf(annotation)
      : graphCanvasAnnotationOf(annotation as GraphCanvasAnnotationInput, used);
    if (used.has(next.id)) {
      throw new ValidationError(
        `Cannot add canvas annotation '${next.id}': it already exists on the document`
      );
    }
    this.document.ui = {
      ...(this.document.ui ?? {}),
      annotations: [...existing, next],
    };
    return next;
  }

  /** Merges `patch` into the annotation with `annotationId`. */
  patchAnnotation(
    annotationId: string,
    patch: GraphCanvasAnnotationPatch
  ): this {
    const existing = this.document.ui?.annotations ?? [];
    const index = existing.findIndex((entry) => entry.id === annotationId);
    if (index < 0) {
      throw new ValidationError(
        `Cannot patch canvas annotation '${annotationId}': it is not part of the document`
      );
    }
    const annotations = [...existing];
    annotations[index] = graphCanvasAnnotationPatchedOf(annotations[index], patch);
    this.document.ui = { ...(this.document.ui ?? {}), annotations };
    return this;
  }

  /** Removes the annotation with `annotationId`. */
  removeAnnotation(annotationId: string): this {
    const existing = this.document.ui?.annotations ?? [];
    if (!existing.some((entry) => entry.id === annotationId)) {
      throw new ValidationError(
        `Cannot remove canvas annotation '${annotationId}': it is not part of the document`
      );
    }
    const annotations = existing.filter((entry) => entry.id !== annotationId);
    const ui: GraphWorkflowUiState = { ...(this.document.ui ?? {}) };
    if (annotations.length) ui.annotations = annotations;
    else delete ui.annotations;
    this.document.ui = ui;
    return this;
  }

  /**
   * Validates the accumulated document with
   * {@link assertGraphWorkflowDocumentValid} and returns a deep-ish copy:
   * ports, nodes, and edges are cloned per entry, and the optional
   * `settings`/`metadata`/`ui` bags are only present when explicitly set, so
   * callers never observe builder-internal `undefined` fields.
   *
   * @throws ValidationError when the document fails validation.
   */
  build(): GraphWorkflowDocument {
    assertGraphWorkflowDocumentValid(this.document);
    const document: GraphWorkflowDocument = {
      id: this.document.id,
      name: this.document.name,
      inputs: this.document.inputs.map((port) => ({ ...port })),
      outputs: this.document.outputs.map((port) => ({ ...port })),
      nodes: this.document.nodes.map((node) => ({ ...node })),
      edges: this.document.edges.map((edge) => ({ ...edge })),
    };
    if (this.document.settings !== undefined) {
      document.settings = this.document.settings;
    }
    if (this.document.metadata !== undefined) {
      document.metadata = this.document.metadata;
    }
    if (this.document.ui !== undefined) {
      document.ui = { ...this.document.ui };
      if (this.document.ui.annotations !== undefined) {
        document.ui.annotations = this.document.ui.annotations.map(
          graphCanvasAnnotationCloneOf
        );
      }
    }
    return document;
  }
}

/**
 * Shared validation context for
 * {@link assertGraphWorkflowDocumentValid}: tracks documents already visited
 * on the current nesting path so cyclic loop bodies are detected.
 */
export interface GraphWorkflowDocumentValidationContext {
  seen: unknown[];
}

/**
 * Structural validation gate for a canonical {@link GraphWorkflowDocument}
 * (shared by the frontend builder and the backend nine-stage validator,
 * DECAF-50 §4.8 stage 1 shape rules). Checks unique port/node/edge ids,
 * valid schemas, binding shapes, edge endpoints, and recursively validates
 * nested loop-body documents.
 *
 * @throws ValidationError describing the first invalid aspect found.
 */
export function assertGraphWorkflowDocumentValid(
  document: GraphWorkflowDocument,
  context: GraphWorkflowDocumentValidationContext = { seen: [] }
): void {
  if (context.seen.includes(document)) {
    throw new ValidationError(
      `Document '${describeDocument(document)}' contains a loop body that references itself (cyclic document)`
    );
  }
  if (typeof document.id !== "string" || !document.id) {
    throw new ValidationError("Document 'id' is required and must be a non-empty string");
  }
  if (typeof document.name !== "string" || !document.name) {
    throw new ValidationError("Document 'name' is required and must be a non-empty string");
  }
  const workflowPorts = new Set<string>();
  for (const port of [...document.inputs, ...document.outputs]) {
    if (typeof port.id !== "string" || !port.id) {
      throw new ValidationError(
        "Workflow port 'id' is required and must be a non-empty string"
      );
    }
    if (workflowPorts.has(port.id)) {
      throw new ValidationError(
        `Workflow port '${port.id}' is declared more than once; workflow port ids must be unique`
      );
    }
    if (port.schema !== undefined && !isGraphValueSchema(port.schema)) {
      throw new ValidationError(
        `Workflow port '${port.id}' schema must be a valid GraphValueSchema`
      );
    }
    workflowPorts.add(port.id);
  }
  const nestedContext: GraphWorkflowDocumentValidationContext = {
    seen: [...context.seen, document],
  };
  const nodeIds = new Set<string>();
  for (const node of document.nodes) {
    assertGraphNodeValid(node, nodeIds);
  }
  for (const node of document.nodes) {
    if (node.loop) {
      assertGraphLoopConfigurationValid(node, node.loop, nestedContext);
    }
    if (node.errorBoundary) {
      assertGraphErrorBoundaryConfigurationValid(
        node,
        node.errorBoundary,
        nestedContext
      );
    }
  }
  const edgeIds = new Set<string>();
  for (const edge of document.edges) {
    assertGraphEdgeValid(edge, edgeIds);
  }
  for (const edge of document.edges) {
    assertEdgeEndpoint(
      edge.source,
      document,
      workflowPorts,
      nodeIds,
      `Edge '${edge.id}' source`
    );
    assertEdgeEndpoint(
      edge.target,
      document,
      workflowPorts,
      nodeIds,
      `Edge '${edge.id}' target`
    );
  }
  assertGraphCanvasAnnotationsValid(document.ui?.annotations);
  if (document.settings !== undefined && !isGraphJsonSafeValue(document.settings)) {
    throw new ValidationError(
      "Document settings must be JSON-safe (a map of JSON-safe values)"
    );
  }
  if (document.metadata !== undefined && !isGraphJsonSafeValue(document.metadata)) {
    throw new ValidationError(
      "Document metadata must be JSON-safe: functions, class instances, undefined, NaN/Infinity, symbol keys, or unsafe prototype keys are not allowed"
    );
  }
  if (document.ui !== undefined && !isGraphJsonSafeValue(document.ui)) {
    throw new ValidationError(
      "Document ui must be JSON-safe: functions, class instances, undefined, NaN/Infinity, symbol keys, or unsafe prototype keys are not allowed"
    );
  }
}

function describeDocument(document: unknown): string {
  const id = (document as Record<string, unknown>)?.["id"];
  return typeof id === "string" ? id : "<unnamed document>";
}

/**
 * Validates the document's persisted canvas annotations (P4-13 / UI12): they
 * must be well-formed sticky notes with unique ids.
 *
 * @throws {ValidationError} when an annotation is malformed or ids collide.
 */
function assertGraphCanvasAnnotationsValid(annotations: unknown): void {
  if (annotations === undefined) return;
  if (!Array.isArray(annotations)) {
    throw new ValidationError("Document ui.annotations must be an array");
  }
  const ids = new Set<string>();
  for (const annotation of annotations) {
    if (!isGraphCanvasAnnotation(annotation)) {
      throw new ValidationError(
        "Document ui.annotations carries a malformed canvas annotation (requires id, type, text, finite position and positive size)"
      );
    }
    if (ids.has(annotation.id)) {
      throw new ValidationError(
        `Canvas annotation id '${annotation.id}' is declared more than once; annotation ids must be unique`
      );
    }
    ids.add(annotation.id);
  }
}

function assertGraphNodeValid(node: GraphNodeInstance, nodeIds: Set<string>): void {
  if (typeof node.id !== "string" || !node.id) {
    throw new ValidationError("Node 'id' is required and must be a non-empty string");
  }
  if (nodeIds.has(node.id)) {
    throw new ValidationError(
      `Node id '${node.id}' is declared more than once; node ids must be unique`
    );
  }
  if (typeof node.kind !== "string" || !node.kind) {
    throw new ValidationError(
      `Node '${node.id}' must declare a non-empty string 'kind'`
    );
  }
  if (node.parameters === undefined || node.parameters === null) {
    throw new ValidationError(
      `Node '${node.id}' parameters must be present (an empty object when there are none)`
    );
  }
  nodeIds.add(node.id);
  if (node.inputBindings) {
    for (const [key, binding] of Object.entries(node.inputBindings)) {
      if (isGraphUnsafeObjectKey(key)) {
        throw new ValidationError(
          `Node '${node.id}' input binding key '${key}' is not allowed (unsafe prototype-pollutant key)`
        );
      }
      if (!isGraphInputBinding(binding)) {
        throw new ValidationError(
          `Node '${node.id}' input binding for '${key}' must be a valid GraphInputBinding (edge, literal, or expression)`
        );
      }
      if (binding.mode === "literal" && !isGraphJsonSafeValue(binding.value)) {
        throw new ValidationError(
          `Node '${node.id}' literal binding for '${key}' must contain JSON-safe values`
        );
      }
      if (binding.mode === "expression" && !binding.expression) {
        throw new ValidationError(
          `Node '${node.id}' expression binding for '${key}' must contain a non-empty expression`
        );
      }
    }
  }
  if (node.outputBindings) {
    for (const [key, binding] of Object.entries(node.outputBindings)) {
      if (isGraphUnsafeObjectKey(key)) {
        throw new ValidationError(
          `Node '${node.id}' output binding key '${key}' is not allowed (unsafe prototype-pollutant key)`
        );
      }
      if (!binding || typeof binding !== "object" || Array.isArray(binding)) {
        throw new ValidationError(
          `Node '${node.id}' output binding for '${key}' must be an object with enabled and alias settings`
        );
      }
    }
  }
  if (!isGraphJsonSafeValue(node.parameters)) {
    throw new ValidationError(
      `Node '${node.id}' parameters must be JSON-safe: functions, class instances, undefined, NaN/Infinity, symbol keys, or unsafe prototype keys are not allowed`
    );
  }
  if (node.state !== undefined) {
    if (!node.state || typeof node.state !== "object" || Array.isArray(node.state)) {
      throw new ValidationError(
        `Node '${node.id}' state must be an object when present`
      );
    }
    if (!isGraphJsonSafeValue(node.state)) {
      throw new ValidationError(
        `Node '${node.id}' state must be JSON-safe: functions, class instances, undefined, NaN/Infinity, symbol keys, or unsafe prototype keys are not allowed`
      );
    }
  }
}

function isDecoratedNodeInput(value: unknown): boolean {
  if (typeof value === "function") return true;
  if (!value || typeof value !== "object") return false;
  try {
    return !!graphNodeMetadataOf(value as never);
  } catch {
    return false;
  }
}

function mergeGraphRecords(
  base: Record<string, GraphJsonValue> | undefined,
  override: Record<string, GraphJsonValue> | undefined
): Record<string, GraphJsonValue> | undefined {
  if (!base && !override) return undefined;
  return { ...(base ?? {}), ...(override ?? {}) };
}

function assertGraphLoopConfigurationValid(
  node: GraphNodeInstance,
  config: GraphLoopConfiguration,
  context: GraphWorkflowDocumentValidationContext
): void {
  if (!config.body || typeof config.body !== "object") {
    throw new ValidationError(
      `Node '${node.id}' loop configuration requires a body document`
    );
  }
  assertGraphWorkflowDocumentValid(config.body, context);
  if (
    config.maxIterations !== undefined &&
    (!Number.isFinite(config.maxIterations) || config.maxIterations <= 0)
  ) {
    throw new ValidationError(
      `Node '${node.id}' loop maxIterations must be a positive number`
    );
  }
  if (
    config.timeoutMs !== undefined &&
    (typeof config.timeoutMs !== "number" || config.timeoutMs <= 0)
  ) {
    throw new ValidationError(
      `Node '${node.id}' loop timeoutMs must be a positive number in milliseconds`
    );
  }
  if (
    config.concurrency !== undefined &&
    (typeof config.concurrency !== "number" || config.concurrency <= 0)
  ) {
    throw new ValidationError(
      `Node '${node.id}' loop concurrency must be a positive number`
    );
  }
  for (const mappings of [config.inputMappings, config.outputMappings]) {
    if (!mappings) continue;
    for (const [key, reference] of Object.entries(mappings)) {
      if (isGraphUnsafeObjectKey(key)) {
        throw new ValidationError(
          `Node '${node.id}' loop mapping key '${key}' is not allowed (unsafe prototype-pollutant key)`
        );
      }
      assertGraphValueReferenceShape(reference, node.id, key);
    }
  }
}

function assertGraphErrorBoundaryConfigurationValid(
  node: GraphNodeInstance,
  config: GraphErrorBoundaryConfiguration,
  context: GraphWorkflowDocumentValidationContext
): void {
  if (!config.try || typeof config.try !== "object") {
    throw new ValidationError(
      `Node '${node.id}' error-boundary configuration requires a try body document`
    );
  }
  assertGraphWorkflowDocumentValid(config.try, context);
  for (const [label, body] of [
    ["catch", config.catch],
    ["finally", config.finally],
  ] as const) {
    if (body === undefined) continue;
    if (!body || typeof body !== "object") {
      throw new ValidationError(
        `Node '${node.id}' error-boundary ${label} body must be a document`
      );
    }
    assertGraphWorkflowDocumentValid(body, context);
  }
}

function assertGraphValueReferenceShape(
  reference: GraphValueReference,
  nodeId: string,
  mappingKey: string
): void {
  if (!reference || typeof reference !== "object") {
    throw new ValidationError(
      `Node '${nodeId}' loop mapping '${mappingKey}' must reference a workflow port, node port, literal, or expression`
    );
  }
  switch (reference.source) {
    case "workflow":
      if (typeof reference.port !== "string" || !reference.port) {
        throw new ValidationError(
          `Node '${nodeId}' loop mapping '${mappingKey}' referencing a workflow must reference a port identifier`
        );
      }
      break;
    case "node":
      if (
        typeof reference.nodeId !== "string" ||
        !reference.nodeId ||
        typeof reference.port !== "string" ||
        !reference.port
      ) {
        throw new ValidationError(
          `Node '${nodeId}' loop mapping '${mappingKey}' referencing a node must reference a node id and a port`
        );
      }
      break;
    case "literal":
      if (!isGraphJsonSafeValue(reference.value)) {
        throw new ValidationError(
          `Node '${nodeId}' loop mapping '${mappingKey}' literal references must be JSON-safe values`
        );
      }
      break;
    case "expression":
      if (typeof reference.expression !== "string" || !reference.expression) {
        throw new ValidationError(
          `Node '${nodeId}' loop mapping '${mappingKey}' expression references must be non-empty expressions`
        );
      }
      break;
    default:
      throw new ValidationError(
        `Node '${nodeId}' loop mapping '${mappingKey}' must use a workflow, node, literal, or expression reference source`
      );
  }
}

function assertGraphEdgeValid(edge: GraphEdgeInstance, edgeIds: Set<string>): void {
  if (typeof edge.id !== "string" || !edge.id) {
    throw new ValidationError("Edge 'id' is required and must be a non-empty string");
  }
  if (edgeIds.has(edge.id)) {
    throw new ValidationError(
      `Edge id '${edge.id}' is declared more than once; edge ids must be unique`
    );
  }
  if (!isGraphEndpoint(edge.source)) {
    throw new ValidationError(
      `Edge '${edge.id}' source endpoint is not a valid GraphEndpoint`
    );
  }
  if (!isGraphEndpoint(edge.target)) {
    throw new ValidationError(
      `Edge '${edge.id}' target endpoint is not a valid GraphEndpoint`
    );
  }
  if (edge.type !== "data" && edge.type !== "connection") {
    throw new ValidationError(
      `Edge '${edge.id}' type '${String(edge.type)}' is not a valid edge type (data or connection are allowed)`
    );
  }
  edgeIds.add(edge.id);
  if (!isGraphJsonSafeValue(edge)) {
    throw new ValidationError(
      `Edge '${edge.id}' contains values that are not JSON-safe: functions, class instances, undefined, NaN/Infinity, symbol keys, or unsafe prototype keys are not allowed`
    );
  }
}

function assertEdgeEndpoint(
  endpoint: GraphEndpoint,
  document: GraphWorkflowDocument,
  workflowPorts: Set<string>,
  nodeIds: Set<string>,
  context: string
): void {
  if (isGraphWorkflowEndpoint(endpoint)) {
    if (!workflowPorts.has(endpoint.port)) {
      throw new ValidationError(
        `${context} references workflow port '${endpoint.port}' which is not declared on the document`
      );
    }
    return;
  }
  if (isGraphNodeEndpoint(endpoint)) {
    if (!nodeIds.has(endpoint.nodeId)) {
      throw new ValidationError(
        `${context} references node '${endpoint.nodeId}' which is not part of the document`
      );
    }
    if (typeof endpoint.port !== "string" || !endpoint.port) {
      throw new ValidationError(
        `${context} node endpoints must reference a non-empty port identifier`
      );
    }
  }
}

export type { GraphWorkflowEndpoint, GraphNodeEndpoint };
