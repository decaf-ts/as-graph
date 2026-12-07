/**
 * @module as-graph/mastra/nodes/workspace/constants
 * @summary Canonical `core.agent.workspace` kind and zone identifiers (P2-01).
 * @description Kept in a dependency-free module so both the workspace node and
 * `MastraAgentZones` can share the kind/zone strings without an import cycle.
 */

/** The node kind that supplies an agent workspace. */
export const MASTRA_AGENT_WORKSPACE_KIND = "core.agent.workspace";

/**
 * The agent connection-port category the workspace node connects to. The agent
 * node already declares a bottom `workspace` `@connection()` port under this
 * category.
 */
export const MASTRA_AGENT_WORKSPACE_ZONE = "workspace";
