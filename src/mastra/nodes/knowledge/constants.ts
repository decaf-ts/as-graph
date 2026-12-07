/**
 * @module as-graph/mastra/nodes/knowledge/constants
 * @summary Canonical `core.agent.knowledge` kind and zone identifiers (P2-03).
 * @description Kept in a dependency-free module so the knowledge node and any
 * future agent-zone wiring can share the kind/zone strings without an import
 * cycle. The agent node's `knowledge` port is added by the P2-10 integration
 * item; until then the node declares the connection metadata so the wiring is
 * declarative.
 */

/** The node kind that supplies an agent knowledge base. */
export const MASTRA_AGENT_KNOWLEDGE_KIND = "core.agent.knowledge";

/**
 * The agent connection-port category the knowledge node connects to. The
 * knowledge node wires onto the agent's `knowledge` zone under this category.
 */
export const MASTRA_AGENT_KNOWLEDGE_ZONE = "knowledge";
