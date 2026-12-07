/**
 * @module as-graph/mastra/nodes/workspace
 * @summary First-class agent workspace node declaration (P2-01 / report 05 §2.1).
 * @description Authors a Mastra workspace on the canvas instead of host-wiring
 * it: the node carries a JSON-safe filesystem/sandbox configuration (or a
 * reference to a persisted {@link GraphWorkspaceModel}) and connects to the
 * agent node's bottom `workspace` port. `execute()` delegates to
 * {@link MastraWorkspaceService}, which builds a real `@mastra/core`
 * `Workspace` from the configuration — never a placeholder — and the agent
 * factory resolves the same wiring through the service's default
 * `resolveWorkspace`. `execute()` derives the owner/namespace scope from the
 * run context's authenticated principal, so a persisted `workspaceId` outside
 * that scope is rejected (SAA-2676 F2).
 */
import { model, option } from "@decaf-ts/decorator-validation";
import { uielement } from "@decaf-ts/ui-decorators";
import { connection, input, node, output } from "../../../shared/graph";
import { GraphNode } from "../../../node/base";
import type { GraphWorkflowDocument } from "../../../shared/graph/document/GraphWorkflowDocument";
import type {
  GraphExecutionValues,
  GraphNodeExecutionRequest,
} from "../../../engine/types";
import {
  graphWorkspaceConfigFromParameters,
  graphWorkspaceResourceDescriptorOf,
  type GraphWorkspaceConfig,
  type GraphWorkspaceResourceDescriptor,
} from "../../../engine/workspaces/GraphWorkspaceConfig";
import { graphWorkspaceScopeOfContext } from "../../../engine/workspaces/GraphWorkspaceScope";
import type { GraphExecutionContext } from "../../../engine/execution/GraphExecutionContext";
import {
  defaultMastraWorkspaceService,
  type MastraWorkspaceService,
} from "../../MastraWorkspaceService";
import { mastraNodeRuntimeOf } from "../MastraNodeExecutionServices";
import {
  MASTRA_AGENT_WORKSPACE_KIND,
  MASTRA_AGENT_WORKSPACE_ZONE,
} from "./constants";

/** Inputs accepted by the workspace node. */
export type AgentWorkspaceInput = Record<string, unknown>;

/** Outputs produced by the workspace node. */
export interface AgentWorkspaceOutput {
  /**
   * JSON-safe descriptor of the workspace the agent runtime will build. The
   * live `@mastra/core` `Workspace` never crosses the document/event boundary.
   */
  resource: GraphWorkspaceResourceDescriptor;
}

/**
 * Optional run-scoped workspace runtime injected by a host. When present, the
 * node delegates to it (so the host owns workspace lifecycle); otherwise the
 * node builds the workspace through {@link MastraWorkspaceService}.
 */
export interface MastraWorkspaceNodeRuntime {
  execute(
    nodeId: string,
    config: GraphWorkspaceConfig,
    document?: GraphWorkflowDocument,
    signal?: AbortSignal
  ): Promise<GraphExecutionValues>;
}

/** Reads an optional injected workspace runtime off the node request. */
function workspaceRuntimeOf(
  request: GraphNodeExecutionRequest<AgentWorkspaceInput>
): MastraWorkspaceNodeRuntime | undefined {
  const services = mastraNodeRuntimeOf(request)?.services as
    | { workspace?: MastraWorkspaceNodeRuntime }
    | undefined;
  return services?.workspace;
}

/**
 * Agent workspace node.
 *
 * The node declares:
 * - configurable input ports for the workspace name, filesystem, and sandbox
 *   settings (all JSON-safe; a `workspaceId` references a persisted row);
 * - one `resource` output carrying the JSON-safe
 *   {@link GraphWorkspaceResourceDescriptor} (never a live Mastra instance);
 * - one `workspace` connection port that wires it onto the agent node's
 *   `workspace` zone.
 */
@node(MASTRA_AGENT_WORKSPACE_KIND, {
  kind: MASTRA_AGENT_WORKSPACE_KIND,
  category: "Agent",
  width: 156,
  height: 128,
  labels: ["agent", "ai", "workspace", "filesystem", "sandbox"],
  metadata: {
    title: "graph.node.agent.workspace.name",
    description: "graph.node.agent.workspace.description",
    shape: "rectangle",
  },
})
@model()
export class AgentWorkspaceNode extends GraphNode<
  AgentWorkspaceInput,
  AgentWorkspaceOutput
> {
  /**
   * Resolves and validates the workspace declared by the node.
   *
   * The run-scoped workspace runtime is used when the host injected one;
   * otherwise the node resolves the configuration through
   * {@link MastraWorkspaceService}, which loads a referenced persisted row when
   * present, applies the built-in defaults, and fails closed on an invalid or
   * unbound configuration. The emitted `resource` is the JSON-safe descriptor
   * of the workspace the agent runtime builds — a real, typed resource, never a
   * fabricated placeholder, and never a live Mastra instance on the document
   * boundary.
   *
   * @param {GraphNodeExecutionRequest<AgentWorkspaceInput>} request - Execution request.
   * @param {GraphExecutionContext} context - The run context; its authenticated
   *   principal is derived into the owner/namespace scope so a persisted
   *   `workspaceId` outside that scope is rejected (SAA-2676 F2).
   * @return {Promise<GraphExecutionValues>} The `resource` descriptor output.
   */
  override async execute(
    request: GraphNodeExecutionRequest<AgentWorkspaceInput>,
    context?: GraphExecutionContext
  ): Promise<GraphExecutionValues> {
    const config = this.graphWorkspaceConfig(request.nodeId);
    const runtime = workspaceRuntimeOf(request);
    if (runtime) {
      const mastra = mastraNodeRuntimeOf(request);
      return runtime.execute(
        request.nodeId,
        config,
        mastra?.document,
        mastra?.signal
      );
    }
    const service: MastraWorkspaceService = defaultMastraWorkspaceService();
    const resolved = await service.resolveWorkspaceConfig(
      {
        nodeId: request.nodeId,
        kind: request.kind,
        parameters: this.graphWorkspaceParameters(),
      },
      graphWorkspaceScopeOfContext(context)
    );
    return { resource: graphWorkspaceResourceDescriptorOf(resolved) };
  }

  /**
   * Returns the node's authored fields as the JSON-safe parameter record the
   * workspace service reads.
   *
   * @returns The authored workspace parameters.
   */
  graphWorkspaceParameters(): Record<string, unknown> {
    return this as unknown as Record<string, unknown>;
  }

  /**
   * Derives the effective workspace configuration from the node's fields.
   *
   * @param nodeId - The workspace node id (default name).
   * @returns The unnormalized workspace configuration.
   */
  graphWorkspaceConfig(nodeId: string): GraphWorkspaceConfig {
    return graphWorkspaceConfigFromParameters(
      this.graphWorkspaceParameters(),
      nodeId
    );
  }

  // --- Workspace configuration (CRUD fields) ---

  /**
   * Reference to a persisted workspace row. When set, the stored configuration
   * is loaded and these inline fields override it.
   */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.agent.workspace.fields.workspaceId.label",
    type: "text",
  })
  @input({ handle: "workspaceId", userControlled: true })
  workspaceId?: string;

  /** Human-readable workspace name (defaults to the node id). */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.agent.workspace.fields.name.label",
    type: "text",
  })
  @input({ handle: "name", userControlled: true })
  name?: string;

  /** Optional workspace description. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.agent.workspace.fields.description.label",
    type: "textarea",
  })
  @input({ handle: "description", userControlled: true })
  description?: string;

  /** Local filesystem base directory. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.agent.workspace.fields.basePath.label",
    type: "text",
  })
  @input({ handle: "basePath", userControlled: true })
  basePath?: string;

  /** Restrict filesystem access to the base path/allowed paths. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.agent.workspace.fields.contained.label",
    type: "toggle",
  })
  @input({ handle: "contained", userControlled: true })
  contained?: boolean;

  /** Block every write operation on the workspace filesystem. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.agent.workspace.fields.readOnly.label",
    type: "toggle",
  })
  @input({ handle: "readOnly", userControlled: true })
  readOnly?: boolean;

  /** Additional directories accessible outside the base path. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.agent.workspace.fields.allowedPaths.label",
    type: "object",
  })
  @input({ handle: "allowedPaths", userControlled: true, type: "object" })
  allowedPaths?: string[];

  /** Sandbox working directory for command execution. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.agent.workspace.fields.workingDirectory.label",
    type: "text",
  })
  @input({ handle: "workingDirectory", userControlled: true })
  workingDirectory?: string;

  /** Local sandbox isolation backend. */
  @option(["none", "seatbelt", "bwrap"])
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.agent.workspace.fields.isolation.label",
    type: "select",
  })
  @input({ handle: "isolation", userControlled: true })
  isolation?: "none" | "seatbelt" | "bwrap";

  /** Default sandbox command timeout in milliseconds. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.agent.workspace.fields.timeoutMs.label",
    type: "number",
  })
  @input({ handle: "timeoutMs", userControlled: true })
  timeoutMs?: number;

  /**
   * Environment variables exposed to sandboxed commands, as secret references
   * only (`{ ENV_NAME: "secret-reference" }`). Raw values are rejected so a
   * secret never crosses the descriptor/persistence boundary (SAA-2672 F1).
   */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.agent.workspace.fields.envRefs.label",
    type: "object",
  })
  @input({ handle: "envRefs", userControlled: true, type: "object" })
  envRefs?: Record<string, string>;

  /** Typed JSON-safe workspace metadata. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.agent.workspace.fields.metadata.label",
    type: "object",
  })
  @input({ handle: "metadata", userControlled: true, type: "object" })
  metadata?: Record<string, unknown>;

  /** JSON-safe descriptor of the resolved workspace resource. */
  @output({ handle: "resource" })
  resource?: GraphWorkspaceResourceDescriptor;

  /** Connection to the agent node's `workspace` zone. */
  @connection({
    category: MASTRA_AGENT_WORKSPACE_ZONE,
    handle: "workspace",
  })
  workspace!: unknown;
}

/** All built-in workspace node constructors. */
export const GRAPH_AGENT_WORKSPACE_NODES = [AgentWorkspaceNode] as const;
