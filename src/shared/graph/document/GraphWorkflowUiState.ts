import type { GraphCanvasAnnotation } from "./GraphCanvasAnnotation";
import type { GraphJsonValue } from "./GraphJsonValue";

/**
 * Canvas viewport state (pan and zoom) stored on the workflow document.
 */
export type GraphWorkflowViewport = {
  x: number;
  y: number;
  zoom: number;
};

/**
 * Per-node UI state (position, collapsed/expanded, notes) stored on the workflow document.
 */
export type GraphNodeUiState = {
  position: { x: number; y: number };
  size?: { width?: number; height?: number };
  /**
   * Explicit user resize flag (D1, DECAF-50 §4.5). Only a genuine user resize
   * sets this; a carried default or template CSS never wins over the manifest
   * display. `ui.size` is honoured by projection only when this is `true`.
   */
  resized?: boolean;
  /** Explicit user per-node colour override (D7, DECAF-50 §4.5), when any. */
  color?: string;
  expanded?: boolean;
  selectedTab?: string;
};

/**
 * Per-edge UI state stored on the workflow document.
 */
export type GraphEdgeUiState = {
  points?: Array<{ x: number; y: number }>;
};

/**
 * Document-level UI state: viewport, per-node and per-edge UI, canvas
 * annotations, and free-form keys.
 */
export type GraphWorkflowUiState = {
  viewport?: GraphWorkflowViewport;
  /**
   * Persisted canvas annotations (P4-13 / UI12), e.g. sticky notes. Editor-only
   * like every other `ui` key: the engine ignores them and they are excluded
   * from semantic/pin surfaces. Authored from the canvas *and* through the
   * builder/JSON paths (declarative coverage rule).
   */
  annotations?: GraphCanvasAnnotation[];
} & {
  [key: string]: GraphJsonValue | undefined;
};
