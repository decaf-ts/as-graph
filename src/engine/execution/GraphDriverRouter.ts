/**
 * @module as-graph/execution/GraphDriverRouter
 * @summary Run-admission driver routing across registered backends.
 * @description Given a resolved {@link GraphExecutionSelection} and the
 * workflows document, selects the registered backend that will execute the run.
 * The router enforces the node-dialect gate (a `native`/`local` driver admits
 * only engine-agnostic nodes; Mastra-only kinds force Mastra) and fails closed
 * with a typed `GRAPH_DRIVER_*` error instead of silently downgrading. An
 * explicitly configured `fallback: "default"` may admit on the deployment
 * default backend and reports the substitution.
 */
import type { GraphWorkflowDocument } from "../../shared/graph";
import type { GraphExecutionBackend } from "./GraphExecutionBackend";
import { graphNodeRequiresMastraEngine } from "./GraphNodeEngineRequirements";
import type { GraphExecutionSelection } from "./GraphExecutionResolver";
import { GraphExecutionError } from "../errors";
import { GRAPH_LOCAL_UNSUPPORTED_NODE_KIND } from "../constants";

/** Wiring the router needs from the engine/backend host. */
export interface GraphDriverRouterOptions {
  /** Registered backends keyed by driver id. */
  backends: ReadonlyMap<string, GraphExecutionBackend>;
  /** The deployment default backend (used when fallback admits). */
  defaultBackend: GraphExecutionBackend;
  /** The deployment default engine id. */
  defaultEngineId: string;
  /** Driver ids the deployment recognises (registered or installable). */
  knownDriverIds: ReadonlySet<string>;
}

/** The backend a run will be executed on. */
export interface GraphDriverRouting {
  /** The selected backend. */
  backend: GraphExecutionBackend;
  /** The driver id the workflow requested. */
  requestedEngineId: string;
  /** The driver id actually executing the run. */
  effectiveEngineId: string;
  /** Whether the admission fallback policy supplied the default backend. */
  fallbackUsed: boolean;
}

/**
 * @description Selects the backend that executes a run and enforces the admission gates.
 * @summary Resolves the requested driver against the registered backends, applies the explicit
 * `fallback: "default"` admission fallback when configured, and rejects unknown, unavailable, or
 * node-ineligible drivers with a typed `GRAPH_DRIVER_*` error instead of silently downgrading.
 * @param {GraphDriverRouterOptions} options - The routable backends, deployment default, and known driver ids.
 * @class GraphDriverRouter
 * @example
 * ```ts
 * import { GraphDriverRouter, LocalGraphExecutionBackend } from "@decaf-ts/as-graph";
 * const local = new LocalGraphExecutionBackend();
 * const router = new GraphDriverRouter({
 *   backends: new Map([["local", local]]),
 *   defaultBackend: local,
 *   defaultEngineId: "local",
 *   knownDriverIds: new Set(["local", "mastra", "dagster"]),
 * });
 * const routing = router.route(document);
 * ```
 */
export class GraphDriverRouter {
  constructor(private readonly options: GraphDriverRouterOptions) {}

  /**
   * @description Routes one run to its backend.
   * @summary Selects the requested driver's registered backend (or the deployment default when the
   * selection explicitly allows fallback), enforces the selected backend's node-dialect gate, and
   * fails closed with a typed error when the driver is unknown, unavailable, or ineligible.
   * @param {GraphWorkflowDocument} document - The canonical document being admitted.
   * @param {GraphExecutionSelection} [selection] - The resolved execution selection, when the workflow opted in.
   * @returns {GraphDriverRouting} The selected backend plus requested/effective ids and fallback flag.
   * @throws {GraphExecutionError} `GRAPH_DRIVER_UNKNOWN`, `GRAPH_DRIVER_UNAVAILABLE`,
   *   `GRAPH_DRIVER_INELIGIBLE`, `GRAPH_DRIVER_FEATURE_UNSUPPORTED`, or
   *   `GRAPH_LOCAL_UNSUPPORTED_NODE_KIND`.
   * @mermaid
   * %%{init: {"theme":"base","themeVariables":{"actorBkg":"#eef4ff","actorBorder":"#a9c4f5","actorTextColor":"#1f2937","activationBkgColor":"#eef4ff","activationBorderColor":"#a9c4f5","signalColor":"#1f2937","signalTextColor":"#1f2937"}}}%%
   * sequenceDiagram
   *   autonumber
   *   participant Engine as GraphExecutionEngine
   *   participant Router as GraphDriverRouter
   *   participant Backends as Registered backends
   *   Engine->>Router: route(document, selection)
   *   activate Router
   *   Router->>Backends: get(requestedEngineId)
   *   activate Backends
   *   Backends-->>Router: backend or undefined
   *   deactivate Backends
   *   alt backend missing and fallback = default
   *     Router->>Router: use defaultBackend, fallbackUsed = true
   *   else backend missing and driver unknown
   *     Router-->>Engine: throw GRAPH_DRIVER_UNKNOWN
   *   else backend missing and known but unregistered
   *     Router-->>Engine: throw GRAPH_DRIVER_UNAVAILABLE
   *   else backend registered
   *     Router->>Router: assertDialect(document, effectiveEngineId, backend)
   *     alt node kind unsupported by backend
   *       Router-->>Engine: throw GRAPH_DRIVER_FEATURE_UNSUPPORTED
   *     else Mastra-only kind routed to local
   *       Router-->>Engine: throw GRAPH_LOCAL_UNSUPPORTED_NODE_KIND
   *     else Mastra-only kind routed to non-mastra
   *       Router-->>Engine: throw GRAPH_DRIVER_INELIGIBLE
   *     else dialect admitted
   *       Router-->>Engine: GraphDriverRouting
   *     end
   *   end
   *   deactivate Router
   */
  route(
    document: GraphWorkflowDocument,
    selection?: GraphExecutionSelection
  ): GraphDriverRouting {
    const requestedEngineId =
      selection?.requestedEngineId ?? this.options.defaultEngineId;
    let effectiveEngineId = requestedEngineId;
    let backend = this.options.backends.get(requestedEngineId);
    let fallbackUsed = false;

    if (!backend) {
      const canFallback =
        selection?.fallback === "default" &&
        requestedEngineId !== this.options.defaultEngineId;
      if (canFallback) {
        backend = this.options.defaultBackend;
        effectiveEngineId = this.options.defaultEngineId;
        fallbackUsed = true;
      } else if (!this.options.knownDriverIds.has(requestedEngineId)) {
        throw new GraphExecutionError(
          `Unknown graph execution driver '${requestedEngineId}'`,
          "GRAPH_DRIVER_UNKNOWN",
          {
            driver: requestedEngineId,
            known: [...this.options.knownDriverIds],
          }
        );
      } else {
        throw new GraphExecutionError(
          `Graph execution driver '${requestedEngineId}' is not registered in this deployment`,
          "GRAPH_DRIVER_UNAVAILABLE",
          { driver: requestedEngineId }
        );
      }
    }

    this.assertDialect(document, effectiveEngineId, backend);
    return {
      backend,
      requestedEngineId,
      effectiveEngineId,
      fallbackUsed: fallbackUsed || selection?.fallbackUsed === true,
    };
  }

  /**
   * @description Enforces the node-dialect gate for the selected driver.
   * @summary A local/native driver admits only engine-agnostic nodes; a Mastra-only kind routes to Mastra
   * and fails closed on any other driver. A backend's declared `unsupportedNodeKinds()` are rejected per
   * selected backend so one driver's registrations never make an ineligible document pass.
   * @param {GraphWorkflowDocument} document - The canonical document being admitted.
   * @param {string} driverId - The effective driver id executing the run.
   * @param {GraphExecutionBackend} backend - The backend selected for that driver.
   * @returns {void}
   * @throws {GraphExecutionError} `GRAPH_DRIVER_FEATURE_UNSUPPORTED`, `GRAPH_DRIVER_INELIGIBLE`, or
   *   `GRAPH_LOCAL_UNSUPPORTED_NODE_KIND` when a node kind is not admitted by the selected driver.
   */
  private assertDialect(
    document: GraphWorkflowDocument,
    driverId: string,
    backend: GraphExecutionBackend
  ): void {
    const unsupported = new Set(backend.unsupportedNodeKinds?.() ?? []);
    for (const node of document.nodes) {
      if (unsupported.has(node.kind)) {
        throw new GraphExecutionError(
          `Node '${node.id}' of kind '${node.kind}' is not supported by the selected '${driverId}' driver`,
          "GRAPH_DRIVER_FEATURE_UNSUPPORTED",
          { driver: driverId, nodeId: node.id, kind: node.kind }
        );
      }
      if (graphNodeRequiresMastraEngine(node.kind) && driverId !== "mastra") {
        if (driverId === "local") {
          throw new GraphExecutionError(
            `Node '${node.id}' of kind '${node.kind}' requires the mastra engine, which the local driver does not provide`,
            GRAPH_LOCAL_UNSUPPORTED_NODE_KIND,
            { nodeId: node.id, kind: node.kind, driver: driverId }
          );
        }
        throw new GraphExecutionError(
          `Node '${node.id}' of kind '${node.kind}' is ineligible for the selected '${driverId}' driver; it requires the mastra engine`,
          "GRAPH_DRIVER_INELIGIBLE",
          { driver: driverId, nodeId: node.id, kind: node.kind }
        );
      }
    }
  }
}
