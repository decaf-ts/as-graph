/**
 * @module as-graph/mastra/nodes/a2a/node
 * @summary First-class A2A (agent-to-agent) node (P2-04 / report 05 §2.2).
 * @description Binds to an external A2A agent and delegates execution to an
 * injected run-scoped runtime or the integrations {@link A2AClient}. Unbound or
 * unreachable agents fail closed with a typed error.
 */

import { model, option } from "@decaf-ts/decorator-validation";
import { uielement } from "@decaf-ts/ui-decorators";
import {
  A2AClient,
  A2A_PROTOCOL_VERSIONS,
  A2A_REQUEST_CREDENTIAL_MODES,
  a2aAgentConfigFromParameters,
  a2aResourceDescriptorOf,
  normalizeA2AAgentConfig,
  type A2AAgentConfig,
  type A2AMessage,
  type A2AProtocolVersion,
  type A2AResourceDescriptor,
  type A2ARequestCredentialsMode,
  type A2ATask,
} from "@decaf-ts/integrations/a2a";
import { connection, input, node, output } from "../../../shared/graph";
import { GraphNode } from "../../../node/base";
import { mastraNodeRuntimeOf } from "../MastraNodeExecutionServices";
import type { GraphWorkflowDocument } from "../../../shared/graph/document/GraphWorkflowDocument";
import type {
  GraphExecutionValues,
  GraphNodeExecutionRequest,
} from "../../../engine/types";
import { MASTRA_AGENT_A2A_KIND, MASTRA_AGENT_A2A_ZONE } from "./constants";

/** Loose input record accepted by the A2A node. */
export type AgentA2AInput = Record<string, unknown>;

/** Output of the A2A node. */
export interface AgentA2AOutput {
  /** Descriptor of the bound external agent. */
  resource: A2AResourceDescriptor;
  /** Resulting A2A task, when one was produced. */
  task?: A2ATask;
  /** Resulting A2A message, when one was produced. */
  message?: A2AMessage;
  /** Resulting task id. */
  taskId?: string;
  /** Resulting task state. */
  state?: string;
}

/** Injectable run-scoped A2A runtime used by the node. */
export interface MastraA2ANodeRuntime {
  /**
   * Executes an A2A call for a node.
   *
   * @param nodeId - The executing node id.
   * @param config - The normalised A2A agent configuration.
   * @param inputs - The node's input values.
   * @param document - The owning workflow document, when available.
   * @param signal - Abort signal for the run.
   * @returns The node output values.
   */
  execute(
    nodeId: string,
    config: A2AAgentConfig,
    inputs: Record<string, unknown>,
    document?: GraphWorkflowDocument,
    signal?: AbortSignal
  ): Promise<GraphExecutionValues>;
}

interface A2ANodeServices {
  a2a?: MastraA2ANodeRuntime;
  a2aClient?: A2AClient;
}

function a2aServicesOf(
  request: GraphNodeExecutionRequest<AgentA2AInput>
): A2ANodeServices | undefined {
  return mastraNodeRuntimeOf(request)?.services as
    | A2ANodeServices
    | undefined;
}

/**
 * Graph node that invokes an external A2A agent.
 *
 * @example
 * ```typescript
 * const node = new AgentA2ANode();
 * node.url = "https://peer.example.com/a2a";
 * node.a2aAgentId = "peer-agent";
 * ```
 */
@node(MASTRA_AGENT_A2A_KIND, {
  kind: MASTRA_AGENT_A2A_KIND,
  category: "Agent",
  width: 168,
  height: 132,
  labels: ["agent", "ai", "a2a", "external", "sub-agent"],
  metadata: {
    title: "graph.node.agent.a2a.name",
    description: "graph.node.agent.a2a.description",
    shape: "rectangle",
  },
})
@model()
export class AgentA2ANode extends GraphNode<AgentA2AInput, AgentA2AOutput> {
  /**
   * Executes the A2A call through the injected runtime or the direct client.
   *
   * @param request - The execution request carrying the configured inputs.
   * @returns The A2A resource/task/message output.
   */
  override async execute(
    request: GraphNodeExecutionRequest<AgentA2AInput>
  ): Promise<GraphExecutionValues> {
    const parameters = { ...this.a2aParameters() };
    delete parameters["allowPrivateHosts"];
    const config = normalizeA2AAgentConfig(
      a2aAgentConfigFromParameters(parameters, request.nodeId),
      { allowPrivateHosts: false }
    );
    const services = a2aServicesOf(request);
    if (services?.a2a) {
      const mastra = mastraNodeRuntimeOf(request);
      return services.a2a.execute(
        request.nodeId,
        config,
        request.inputs ?? {},
        mastra?.document,
        mastra?.signal
      );
    }
    const client =
      services?.a2aClient ?? new A2AClient();
    return this.runClient(client, config, request);
  }

  private async runClient(
    client: A2AClient,
    config: A2AAgentConfig,
    request: GraphNodeExecutionRequest<AgentA2AInput>
  ): Promise<GraphExecutionValues> {
    const inputs = request.inputs ?? {};
    const resource = a2aResourceDescriptorOf(config);
    const taskId =
      typeof inputs["taskId"] === "string" && inputs["taskId"].trim() !== ""
        ? inputs["taskId"].trim()
        : undefined;
    const cancel = inputs["cancel"] === true || inputs["cancel"] === "true";
    const message = inputs["message"];
    if (cancel && taskId) {
      const task = await client.cancelTask(config, taskId);
      return {
        resource,
        task,
        taskId: task.id,
        state: task.status.state,
      };
    }
    if (taskId && (message === undefined || message === null || message === "")) {
      const task = await client.getTask(config, taskId);
      return {
        resource,
        task,
        taskId: task.id,
        state: task.status.state,
      };
    }
    if (typeof message === "string" || (message && typeof message === "object")) {
      const result = await client.sendMessage(
        config,
        message as string | A2AMessage
      );
      if (result.task) {
        return {
          resource,
          task: result.task,
          taskId: result.task.id,
          state: result.task.status.state,
        };
      }
      if (result.message) {
        return {
          resource,
          message: result.message,
          ...(result.message.taskId ? { taskId: result.message.taskId } : {}),
        };
      }
    }
    return { resource };
  }

  /**
   * Returns the node's own fields as the A2A parameter record.
   *
   * @returns A shallow view of the node's configurable properties.
   */
  a2aParameters(): Record<string, unknown> {
    return this as unknown as Record<string, unknown>;
  }

  /** Stable id of the bound external A2A agent. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.agent.a2a.fields.a2aAgentId.label",
    type: "text",
  })
  @input({ handle: "a2aAgentId", userControlled: true })
  a2aAgentId?: string;

  /** Human-readable agent name. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.agent.a2a.fields.name.label",
    type: "text",
  })
  @input({ handle: "name", userControlled: true })
  name?: string;

  /** Human-readable agent description. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.agent.a2a.fields.description.label",
    type: "textarea",
  })
  @input({ handle: "description", userControlled: true })
  description?: string;

  /** Base URL of the external A2A agent. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.agent.a2a.fields.url.label",
    type: "text",
  })
  @input({ handle: "url", userControlled: true })
  url?: string;

  /** A2A protocol version to speak. */
  @option([...A2A_PROTOCOL_VERSIONS])
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.agent.a2a.fields.protocolVersion.label",
    type: "select",
  })
  @input({ handle: "protocolVersion", userControlled: true })
  protocolVersion?: A2AProtocolVersion;

  /** Path of the agent card, when not the protocol default. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.agent.a2a.fields.cardPath.label",
    type: "text",
  })
  @input({ handle: "cardPath", userControlled: true })
  cardPath?: string;

  /** Credential forwarding mode for requests. */
  @option([...A2A_REQUEST_CREDENTIAL_MODES])
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.agent.a2a.fields.credentials.label",
    type: "select",
  })
  @input({ handle: "credentials", userControlled: true })
  credentials?: A2ARequestCredentialsMode;

  /** Request timeout in milliseconds. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.agent.a2a.fields.timeoutMs.label",
    type: "number",
  })
  @input({ handle: "timeoutMs", userControlled: true })
  timeoutMs?: number;

  /** Number of retries for transient failures. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.agent.a2a.fields.retries.label",
    type: "number",
  })
  @input({ handle: "retries", userControlled: true })
  retries?: number;

  /** Whether private network hosts are permitted (forced off in execution). */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.agent.a2a.fields.allowPrivateHosts.label",
    type: "boolean",
  })
  @input({ handle: "allowPrivateHosts", userControlled: true })
  allowPrivateHosts?: boolean;

  /** Opaque agent metadata forwarded to the A2A client. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.agent.a2a.fields.metadata.label",
    type: "object",
  })
  @input({ handle: "metadata", userControlled: true, type: "object" })
  metadata?: Record<string, unknown>;

  /** Runtime message input. */
  @input({ handle: "message" })
  messageInput?: unknown;

  /** Runtime task id input. */
  @input({ handle: "taskId" })
  taskIdInput?: unknown;

  /** Runtime cancel flag input. */
  @input({ handle: "cancel" })
  cancelInput?: unknown;

  /** Descriptor of the bound external agent. */
  @output({ handle: "resource" })
  resource?: A2AResourceDescriptor;

  /** Resulting A2A task. */
  @output({ handle: "task" })
  taskOut?: A2ATask;

  /** Resulting A2A message. */
  @output({ handle: "message" })
  messageOut?: A2AMessage;

  /** Resulting task id. */
  @output({ handle: "taskId" })
  taskIdOut?: string;

  /** Resulting task state. */
  @output({ handle: "state" })
  stateOut?: string;

  /** Parent agent connection in the `a2a` zone. */
  @connection({ category: MASTRA_AGENT_A2A_ZONE, handle: "parent" })
  parent!: unknown;
}

/** Built-in A2A node registrations. */
export const GRAPH_AGENT_A2A_NODES = [AgentA2ANode] as const;
