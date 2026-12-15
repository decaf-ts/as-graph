import {
  apply,
  Decoration,
  Metadata,
  metadata,
  propMetadata,
} from "@decaf-ts/decoration";
import type { Constructor } from "@decaf-ts/decoration";
import { uimodel } from "@decaf-ts/ui-decorators";
import { GraphKeys, PortDirection } from "./constants";
import type {
  GraphNodeMetadata,
  GraphPortMetadata,
  GraphStateMetadata,
  GraphWorkflowMetadata,
} from "./constants";
import type { GraphValueSchema } from "./catalog/GraphValueSchema";
import type { GraphJsonValue } from "./document/GraphJsonValue";
import type {
  GraphExecutionConfig,
  GraphExecutionValueOrResolver,
  GraphObservabilityLevel,
  GraphConfiguredDriverId,
} from "./execution";
import { graphPortsOf } from "./reader";
import { registerNode, registerWorkflow } from "./registry";

/**
 * Marks a class as a graph node kind and registers it in the node registry.
 */
export function node(
  tag?: string,
  graph?: GraphNodeMetadata,
  props?: Record<string, any>
) {
  function node(
    tag?: string,
    graph?: GraphNodeMetadata,
    props?: Record<string, any>
  ) {
    const meta: GraphNodeMetadata = {
      kind: graph?.kind || tag,
      ...graph,
    };
    return function innerNode(target: object) {
      const result = apply(uimodel(tag, props), metadata(GraphKeys.NODE, meta))(target);
      registerNode(target as Constructor);
      return result;
    };
  }

  return Decoration.for(GraphKeys.NODE)
    .define({
      decorator: node,
      args: [tag, graph, props],
    })
    .apply();
}

/**
 * @description Marks a class as a workflow, registers it in the workflow registry, and stores its workflow metadata.
 * @summary Class decorator that derives the workflow's input, output, and connection ports and preserves any
 * `@driver`/`@config`/`@observability` execution metadata attached before the `uimodel` wrapper replaces the
 * constructor.
 * @param {string} [tag] - Optional workflow tag; defaults to `graph.kind`.
 * @param {GraphWorkflowMetadata} [graph] - Optional workflow metadata; declared ports are derived from the class when omitted.
 * @param {Record<string, any>} [props] - Optional UI model properties forwarded to `uimodel`.
 * @returns {Function} The reusable Decaf decoration for `GraphKeys.GRAPH`.
 * @function graph
 * @example
 * ```ts
 * @graph("nightly-etl")
 * @driver("local")
 * export class NightlyEtlWorkflow {}
 * ```
 * @category Class Decorators
 */
export function graph(
  tag?: string,
  graph?: GraphWorkflowMetadata,
  props?: Record<string, any>
) {
  function graphDecorator(
    tag?: string,
    graph?: GraphWorkflowMetadata,
    props?: Record<string, any>
  ) {
    return function innerGraph(target: object) {
      const ports = graphPortsOf(target as any);
      const meta: GraphWorkflowMetadata = {
        ...(graph || {}),
        kind: graph?.kind || tag,
        inputs:
          graph?.inputs ||
          ports.filter((port) => port.direction === PortDirection.INPUT),
        outputs:
          graph?.outputs ||
          ports.filter((port) => port.direction === PortDirection.OUTPUT),
        connections:
          graph?.connections ||
          ports.filter((port) => port.direction === PortDirection.CONNECTION),
      };
      // `@driver`/`@config`/`@observability` may run before `@graph` (class
      // decorators apply bottom-up). Their selection lives under a separate
      // metadata key; capture it before the uimodel wrapper can replace the
      // constructor, then re-attach it to the final decorated constructor.
      const execution = Metadata.get(
        target as any,
        GraphKeys.EXECUTION
      ) as GraphExecutionConfig | undefined;
      const result = apply(uimodel(tag, props), metadata(GraphKeys.GRAPH, meta))(target);
      const decorated = (result ?? target) as object;
      if (execution !== undefined) {
        Metadata.set(decorated as any, GraphKeys.EXECUTION, execution);
      }
      registerWorkflow(target as Constructor);
      return result;
    };
  }

  return Decoration.for(GraphKeys.GRAPH)
    .define({
      decorator: graphDecorator,
      args: [tag, graph, props],
    })
    .apply();
}

/**
 * @description Merges a partial execution configuration into the target's execution metadata.
 * @summary Writes the target's {@link GraphKeys.EXECUTION} metadata so `@driver` and `@observability` are
 * exact wrappers over `@config` and share a single resolution path.
 * @param {object} target - The decorated workflow class or constructor.
 * @param {GraphExecutionConfig} patch - The partial execution configuration fields to merge.
 * @returns {void}
 * @function mergeExecutionMetadata
 */
function mergeExecutionMetadata(
  target: object,
  patch: GraphExecutionConfig
): void {
  const existing =
    (Metadata.get(target as any, GraphKeys.EXECUTION) as
      | GraphExecutionConfig
      | undefined) ?? {};
  Metadata.set(target as any, GraphKeys.EXECUTION, { ...existing, ...patch });
}

/**
 * @description Sets the full execution configuration of a workflow class (driver, profile, observability,
 * fallback, concurrency, and the native feature bag).
 * @summary Workflow-class decorator that merges into `GraphKeys.EXECUTION` metadata. Literal values are folded
 * into the canonical document; resolver functions are registered in the process-local resolver registry and
 * serialized as a `{ "$resolver": "<ref>" }` reference plus a literal snapshot, so a function or code string
 * never enters the canonical document.
 * @param {GraphExecutionConfig} [options] - Partial execution configuration; every field accepts a literal or a
 * resolver evaluated once at run admission.
 * @returns {ClassDecorator} The class decorator that writes the execution metadata.
 * @function config
 * @example
 * ```ts
 * @graph("nightly-etl")
 * @config({ driver: "local", profile: "native-throughput", fallback: "strict" })
 * export class NightlyEtlWorkflow { ... }
 * ```
 * @category Class Decorators
 */
export function config(
  options: GraphExecutionConfig = {}
): ClassDecorator {
  return function innerConfig(target: any) {
    mergeExecutionMetadata(target, options);
    return target;
  };
}

/**
 * @description Selects the execution driver for a workflow class.
 * @summary Workflow-class decorator equivalent to `@config({ driver: selector })`. The selector is a literal
 * driver id/`"auto"` or a resolver evaluated once at run admission; it participates in the fixed precedence
 * (per-run override, decorator resolver, persisted snapshot, deployment default).
 * @param {GraphExecutionValueOrResolver<GraphConfiguredDriverId>} selector - The literal driver id/`"auto"` or
 * resolver returning one.
 * @returns {ClassDecorator} The class decorator that writes the driver selection.
 * @function driver
 * @example
 * ```ts
 * @graph("nightly-etl")
 * @driver("local")
 * export class NightlyEtlWorkflow {}
 * ```
 * @category Class Decorators
 */
export function driver(
  selector: GraphExecutionValueOrResolver<GraphConfiguredDriverId>
): ClassDecorator {
  return function innerDriver(target: any) {
    mergeExecutionMetadata(target, { driver: selector });
    return target;
  };
}

/**
 * @description Declares the workflow's observability level selector for a workflow class.
 * @summary Workflow-class decorator equivalent to `@config({ observability: level })`. At admission the
 * selector is resolved, validated, serialized, recorded on the run's execution selection and metadata, and
 * propagated to the selected backend on `GraphExecutionOptions.observability`: the local driver gates node
 * telemetry spans/metrics per run and the Mastra backend selects its per-run observability instance, both
 * via `graphObservabilityEnabled` (deterministic by run id). The graph event contract, run-bus/SSE, and
 * visual state stay on regardless of the level.
 * @param {GraphExecutionValueOrResolver<GraphObservabilityLevel>} level - The literal `"off"`, `"sampled"`, or
 * `"full"` level or a resolver returning one.
 * @returns {ClassDecorator} The class decorator that writes the observability selection.
 * @function observability
 * @example
 * ```ts
 * @graph("nightly-etl")
 * @observability("sampled")
 * export class NightlyEtlWorkflow {}
 * ```
 * @category Class Decorators
 */
export function observability(
  level: GraphExecutionValueOrResolver<GraphObservabilityLevel>
): ClassDecorator {
  return function innerObservability(target: any) {
    mergeExecutionMetadata(target, { observability: level });
    return target;
  };
}

/**
 * Declares a port on a node property with a direction and optional port metadata.
 */
export function port(
  direction: PortDirection,
  graph?: Partial<Omit<GraphPortMetadata, "direction">>
) {
  function port(
    direction: PortDirection,
    graph?: Partial<Omit<GraphPortMetadata, "direction">>
  ) {
    return function innerPort(target: object, propertyKey?: any) {
      const meta: GraphPortMetadata = {
        direction,
        ...graph,
      };
      return apply(
        propMetadata(Metadata.key(GraphKeys.PORT, propertyKey), meta)
      )(target, propertyKey);
    };
  }

  return Decoration.for(GraphKeys.PORT)
    .define({
      decorator: port,
      args: [direction, graph],
    })
    .apply();
}

/**
 * Declares a Schema `@input` port on a node property.
 */
export function input(graph?: Partial<Omit<GraphPortMetadata, "direction">>) {
  return port(PortDirection.INPUT, { ...graph, schema: true });
}

/**
 * Declares a Schema `@output` port on a node property.
 */
export function output(graph?: Partial<Omit<GraphPortMetadata, "direction">>) {
  return port(PortDirection.OUTPUT, { ...graph, schema: true });
}

/**
 * Declares a "connection" port on a node — a third port kind alongside
 * `@input()` and `@output()`. Connection ports are rendered on the **bottom**
 * side of the node (inputs are on the left, outputs on the right).
 *
 * Connections are typed by `category` (e.g. `"model"`, `"memory"`,
 * `"workspace"`). The category determines the port's color via the
 * {@link registerGraphCategoryStyle} registry.
 *
 * Unlike `@input` / `@output`, connection ports do NOT carry workflow data
 * values — they represent structural dependencies (e.g. an Agent node
 * connecting to a Model resource, a Memory store, or a Workspace). Nodes may
 * have zero or more `@connection()` ports.
 *
 * Usage:
 * ```ts
 * @node("ai.agent", { kind: "ai.agent", category: "Agent" })
 * @model()
 * export class AgentNode extends Model {
 *   @connection({ category: "model", handle: "model" })
 *   model!: unknown;
 *
 *   @connection({ category: "memory", handle: "memory" })
 *   memory!: unknown;
 * }
 * ```
 */
export function connection(graph?: Partial<Omit<GraphPortMetadata, "direction">>) {
  return port(PortDirection.CONNECTION, graph);
}

/**
 * Options for the `@state()` decorator: an optional value schema and an
 * optional default value folded into the node instance's `state` record.
 */
export interface GraphStateOptions {
  /** Optional value schema for the persisted state property. */
  schema?: GraphValueSchema;
  /** Default value folded into `state` when the node is authored from a class. */
  defaultValue?: GraphJsonValue;
}

/**
 * Declares a user-defined node property as persisted internal state.
 *
 * State is a first-class, JSON-safe record on the node instance
 * (`GraphNodeInstance.state`), distinct from `parameters` (I/O port values) and
 * `metadata` (editor/display data). The builder derives it from a node class's
 * declared defaults or from an already-constructed instance's property values, the
 * compiler emits it for decorated nodes, and the engine hydrates it onto `this.*`
 * so `execute` reads it unchanged.
 *
 * Usage:
 * ```ts
 * @node("ai.workspace", { kind: "ai.workspace" })
 * @model()
 * class WorkspaceNode extends GraphNode {
 *   @state({ schema: { type: "object" }, defaultValue: { files: [] } })
 *   index!: { files: string[] };
 *   @state() cursor!: number;
 * }
 * ```
 */
export function state(options?: GraphStateOptions) {
  function state(options?: GraphStateOptions) {
    return function innerState(target: object, propertyKey?: any) {
      const meta: GraphStateMetadata = {
        schema: options?.schema,
        defaultValue: options?.defaultValue,
      };
      return apply(
        propMetadata(Metadata.key(GraphKeys.STATE, propertyKey), meta)
      )(target, propertyKey);
    };
  }

  return Decoration.for(GraphKeys.STATE)
    .define({
      decorator: state,
      args: [options],
    })
    .apply();
}

/**
 * Options for the `@pinnable()` decorator.
 */
export interface GraphPinnableOptions {
  enabled?: boolean;
  ttlMs?: number;
  strategy?: "manual" | "automatic" | "disabled";
  includeDependencies?: boolean;
  metadata?: Record<string, unknown>;
}

/**
 * Pinning metadata stored on a node via `@pinnable()`.
 */
export interface GraphPinningMetadata {
  enabled: boolean;
  ttlMs?: number;
  strategy: "manual" | "automatic" | "disabled";
  includeDependencies: boolean;
  metadata?: Record<string, unknown>;
}

/**
 * Class decorator that marks a graph node as pinnable.
 *
 * The metadata is stored in the node's `graph.metadata.pinnable` field so the
 * Angular renderer and the core pinning policy can read it.
 *
 * Usage:
 * ```ts
 * @node("ai.expensiveCompletion", { kind: "ai.expensiveCompletion" })
 * @pinnable({ strategy: "manual", includeDependencies: true })
 * export class ExpensiveCompletionNode extends Model { ... }
 * ```
 */
export function pinnable(options: GraphPinnableOptions = {}) {
  function pinnable(target: object) {
    const existingMeta = Metadata.get(
      target as any,
      GraphKeys.NODE
    ) as GraphNodeMetadata | undefined;
    const meta: GraphNodeMetadata = existingMeta ?? {};
    meta.metadata = {
      ...(meta.metadata ?? {}),
      pinnable: {
        enabled: options.enabled ?? true,
        ttlMs: options.ttlMs,
        strategy: options.strategy ?? "manual",
        includeDependencies: options.includeDependencies ?? true,
        metadata: options.metadata,
      } as GraphPinningMetadata,
    };
    Metadata.set(target as any, GraphKeys.NODE, meta);
    return target;
  }

  return Decoration.for("graph.pinnable")
    .define({
      decorator: pinnable as any,
      args: [options],
    })
    .apply();
}
