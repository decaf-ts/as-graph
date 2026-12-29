/**
 * @module as-graph/shared/graph/category-styles
 * @summary Built-in node/connection category style registrations.
 * @description Registers default colors and icons for the built-in node and
 * connection categories (DECAF-32 §21.2). The `color` / `icon` on a node's
 * `@node()` metadata are optional overrides — when omitted, the effective
 * style is resolved from the category registry.
 */
import type { GraphCategoryStyle } from "./constants";
import "./overrides/overrides";

/**
 * Registry mapping category names to their default style (color + icon).
 * Consumers register categories via {@link registerGraphCategoryStyle}.
 *
 * The engine and renderer resolve the "effective" color/icon for a node from
 * the category's registered style first, then the node's explicit `color` /
 * `icon` when the category has no registered style, then the default fallback.
 */
const GRAPH_CATEGORY_STYLE_REGISTRY: Record<string, GraphCategoryStyle> = {};

/**
 * Default fallback style when no category is registered and no explicit
 * color/icon is set on the node.
 */
export const GRAPH_DEFAULT_CATEGORY_STYLE: GraphCategoryStyle = {
  color: "#64748b",
  icon: "ti-pointer",
};

/**
 * Registers a category style (color + optional icon) in the global registry.
 * Call this at module init time (e.g. in the engine's node declarations) to
 * define the visual style for a category of nodes or connections.
 */
export function registerGraphCategoryStyle(
  category: string,
  style: GraphCategoryStyle
): void {
  GRAPH_CATEGORY_STYLE_REGISTRY[category] = style;
}

/**
 * Returns the style registered for `category`, or the default fallback style.
 */
export function graphCategoryStyleOf(category?: string): GraphCategoryStyle {
  if (category && GRAPH_CATEGORY_STYLE_REGISTRY[category]) {
    return GRAPH_CATEGORY_STYLE_REGISTRY[category];
  }
  return GRAPH_DEFAULT_CATEGORY_STYLE;
}

/**
 * Resolves the effective color for a node (D7/G3-22, DECAF-50 §4.5).
 *
 * The **category base colour is authoritative**: every node of a registered
 * category renders that one base colour, so same-category nodes never diverge.
 * An explicit per-node `color` is an override applied at this single precedence
 * point — it only wins when the category has no registered base style.
 *
 * @param explicitColor - The node's explicit per-node colour override, when any.
 * @param category - The node's display category.
 * @param override - A user-applied per-node colour override; wins over everything.
 * @returns The resolved colour.
 */
export function resolveEffectiveColor(
  explicitColor?: string,
  category?: string,
  override?: string
): string {
  if (override) return override;
  const base = category ? GRAPH_CATEGORY_STYLE_REGISTRY[category] : undefined;
  if (base?.color) return base.color;
  if (explicitColor) return explicitColor;
  return GRAPH_DEFAULT_CATEGORY_STYLE.color;
}

/**
 * Resolves the effective icon for a node (D7/G3-22, DECAF-50 §4.5). The
 * **category base icon is authoritative**; an explicit per-node `icon` is an
 * override applied at this single precedence point.
 *
 * @param explicitIcon - The node's explicit per-node icon override, when any.
 * @param category - The node's display category.
 * @param override - A user-applied per-node icon override; wins over everything.
 * @returns The resolved icon name.
 */
export function resolveEffectiveIcon(
  explicitIcon?: string,
  category?: string,
  override?: string
): string {
  if (override) return override;
  const base = category ? GRAPH_CATEGORY_STYLE_REGISTRY[category] : undefined;
  if (base?.icon) return base.icon;
  if (explicitIcon) return explicitIcon;
  return GRAPH_DEFAULT_CATEGORY_STYLE.icon!;
}

/**
 * Registers all built-in category styles. Called once at module init.
 *
 * Categories define the default visual style for nodes and connection ports.
 * A node's explicit `color` / `icon` (on `@node()`) overrides the category
 * style; when omitted, the category style is used.
 */
export function registerBuiltinCategoryStyles(): void {
  // Node categories
  registerGraphCategoryStyle("Trigger", { color: "#3b82f6", icon: "ti-bolt" });
  registerGraphCategoryStyle("Flow Control", { color: "#f59e0b", icon: "ti-arrows-split-2" });
  registerGraphCategoryStyle("Utility", { color: "#0d9488", icon: "ti-tool" });
  registerGraphCategoryStyle("Loop", { color: "#eab308", icon: "ti-repeat" });
  registerGraphCategoryStyle("Workflow", { color: "#f97316", icon: "ti-sitemap" });
  registerGraphCategoryStyle("Pipeline", { color: "#0ea5e9", icon: "ti-git-merge" });
  registerGraphCategoryStyle("Node", { color: "#8b5cf6", icon: "ti-point-filled" });
  registerGraphCategoryStyle("Agent", { color: "#7c3aed", icon: "ti-robot" });
  registerGraphCategoryStyle("Data", { color: "#8b5cf6", icon: "ti-table" });
  registerGraphCategoryStyle("IO", { color: "#0ea5e9", icon: "ti-world-www" });
  registerGraphCategoryStyle("Storage", { color: "#0f766e", icon: "ti-database" });
  registerGraphCategoryStyle("DevOps", { color: "#475569", icon: "ti-terminal-2" });
  registerGraphCategoryStyle("Comms", { color: "#d946ef", icon: "ti-message-circle" });

  // Connection categories (for @connection() ports)
  registerGraphCategoryStyle("model", { color: "#3b82f6", icon: "ti-cpu" });
  registerGraphCategoryStyle("memory", { color: "#10b981", icon: "ti-database" });
  registerGraphCategoryStyle("workspace", { color: "#f59e0b", icon: "ti-folder" });
  // Mastra agent port zones (SAA-836 M3)
  registerGraphCategoryStyle("tools", { color: "#0ea5e9", icon: "ti-tools" });
  registerGraphCategoryStyle("hooks", { color: "#f97316", icon: "ti-webhook" });
  registerGraphCategoryStyle("skill", { color: "#8b5cf6", icon: "ti-bulb" });
  registerGraphCategoryStyle("sandbox", { color: "#14b8a6", icon: "ti-box" });
  registerGraphCategoryStyle("scorers", { color: "#ec4899", icon: "ti-star" });
  registerGraphCategoryStyle("embedding", { color: "#6366f1", icon: "ti-vector" });
  registerGraphCategoryStyle("subagents", { color: "#84cc16", icon: "ti-hierarchy-2" });
}

// Register at module load so the styles are available immediately.
registerBuiltinCategoryStyles();
