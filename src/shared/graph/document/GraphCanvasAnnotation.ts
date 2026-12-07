import { ValidationError } from "@decaf-ts/db-decorators";
import type { GraphJsonValue } from "./GraphJsonValue";

/**
 * The single canvas-annotation kind supported by the editor (P4-13 / UI12).
 *
 * A sticky note is an *editor annotation*, not an executable workflow node: it
 * carries no ports, never participates in planning or execution, and is
 * persisted on the document's UI block so the engine ignores it and the
 * semantic/pin surfaces can exclude it.
 */
export const GRAPH_CANVAS_ANNOTATION_TYPE = "sticky-note" as const;

/** Discriminator value identifying a sticky-note annotation. */
export type GraphCanvasAnnotationType = typeof GRAPH_CANVAS_ANNOTATION_TYPE;

/** Canvas-space position of an annotation (same coordinate space as node `ui.position`). */
export type GraphCanvasAnnotationPosition = { x: number; y: number };

/** Canvas-space size of an annotation. */
export type GraphCanvasAnnotationSize = { width: number; height: number };

/**
 * A persisted canvas annotation (DECAF-50 §4.5 UI block, P4-13 / UI12).
 *
 * Annotations live under `document.ui.annotations`, so they round-trip through
 * save/load and the canonical serializer while remaining invisible to the
 * engine, pinning fingerprints, and the semantic hash (all UI state is
 * excluded). The shape is pure JSON-safe data — no functions or class
 * instances.
 */
export type GraphCanvasAnnotation = {
  id: string;
  type: GraphCanvasAnnotationType;
  text: string;
  position: GraphCanvasAnnotationPosition;
  size: GraphCanvasAnnotationSize;
  /** Optional fill colour override (CSS colour string); defaults to the sticky-note tone. */
  color?: string;
  metadata?: Record<string, GraphJsonValue>;
};

/**
 * Declarative, numeric authoring input for a canvas annotation.
 *
 * This is the "declarative numeric counterpart" of the editor affordance: the
 * builder/JSON paths accept plain numeric geometry (`x`/`y`/`width`/`height`)
 * so a sticky note is authorable without the canvas, satisfying the
 * declarative-coverage rule (§ editor UI rules). A fully-formed
 * {@link GraphCanvasAnnotation} (`position`/`size`) is accepted too.
 */
export type GraphCanvasAnnotationInput = {
  id?: string;
  type?: GraphCanvasAnnotationType;
  text?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  position?: GraphCanvasAnnotationPosition;
  size?: GraphCanvasAnnotationSize;
  color?: string;
  metadata?: Record<string, GraphJsonValue>;
};

/** Patch accepted when updating an existing annotation. */
export type GraphCanvasAnnotationPatch = {
  text?: string;
  color?: string;
  position?: GraphCanvasAnnotationPosition;
  size?: GraphCanvasAnnotationSize;
};

/** Default size of a fresh sticky note, in canvas units. */
export const GRAPH_CANVAS_ANNOTATION_DEFAULT_SIZE: GraphCanvasAnnotationSize = {
  width: 240,
  height: 150,
};

/** Default fill colour of a fresh sticky note. */
export const GRAPH_CANVAS_ANNOTATION_DEFAULT_COLOR = "#fde68a";

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isPositiveNumber(value: unknown): value is number {
  return isFiniteNumber(value) && value > 0;
}

/**
 * Type guard for a persisted {@link GraphCanvasAnnotation}.
 *
 * @returns {boolean} Whether `value` is a well-formed sticky-note annotation.
 */
export function isGraphCanvasAnnotation(
  value: unknown
): value is GraphCanvasAnnotation {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  if (typeof record["id"] !== "string" || !record["id"]) return false;
  if (record["type"] !== GRAPH_CANVAS_ANNOTATION_TYPE) return false;
  if (typeof record["text"] !== "string") return false;
  const position = record["position"];
  if (!position || typeof position !== "object" || Array.isArray(position)) {
    return false;
  }
  if (
    !isFiniteNumber((position as Record<string, unknown>)["x"]) ||
    !isFiniteNumber((position as Record<string, unknown>)["y"])
  ) {
    return false;
  }
  const size = record["size"];
  if (!size || typeof size !== "object" || Array.isArray(size)) return false;
  if (
    !isPositiveNumber((size as Record<string, unknown>)["width"]) ||
    !isPositiveNumber((size as Record<string, unknown>)["height"])
  ) {
    return false;
  }
  const color = record["color"];
  return color === undefined || typeof color === "string";
}

/**
 * Returns the first id in the `base`, `base-2`, `base-3`, … sequence that is
 * not already used, so declarative authoring never collides with a note the
 * editor already placed.
 */
function uniqueGraphCanvasAnnotationId(
  base: string,
  used: ReadonlySet<string>
): string {
  if (!used.has(base)) return base;
  let counter = 2;
  while (used.has(`${base}-${counter}`)) counter += 1;
  return `${base}-${counter}`;
}

/**
 * Normalises a {@link GraphCanvasAnnotationInput} (numeric geometry or a full
 * annotation) into a validated {@link GraphCanvasAnnotation}.
 *
 * @param input - Numeric or structural annotation input.
 * @param usedIds - Ids already present on the document, used to derive a unique id.
 * @returns {GraphCanvasAnnotation} The normalised annotation.
 * @throws {ValidationError} When the resulting geometry is not finite/positive.
 */
export function graphCanvasAnnotationOf(
  input: GraphCanvasAnnotationInput,
  usedIds: ReadonlySet<string> = new Set<string>()
): GraphCanvasAnnotation {
  const position = input.position ?? {
    x: isFiniteNumber(input.x) ? input.x : 0,
    y: isFiniteNumber(input.y) ? input.y : 0,
  };
  const size = input.size ?? {
    width: isPositiveNumber(input.width)
      ? input.width
      : GRAPH_CANVAS_ANNOTATION_DEFAULT_SIZE.width,
    height: isPositiveNumber(input.height)
      ? input.height
      : GRAPH_CANVAS_ANNOTATION_DEFAULT_SIZE.height,
  };
  if (
    !isFiniteNumber(position.x) ||
    !isFiniteNumber(position.y) ||
    !isPositiveNumber(size.width) ||
    !isPositiveNumber(size.height)
  ) {
    throw new ValidationError(
      "Canvas annotation requires a finite position and a positive size."
    );
  }
  const baseId = typeof input.id === "string" && input.id ? input.id : "note";
  const annotation: GraphCanvasAnnotation = {
    id: uniqueGraphCanvasAnnotationId(baseId, usedIds),
    type: input.type ?? GRAPH_CANVAS_ANNOTATION_TYPE,
    text: typeof input.text === "string" ? input.text : "",
    position: { x: position.x, y: position.y },
    size: { width: size.width, height: size.height },
  };
  if (input.color !== undefined) annotation.color = input.color;
  if (input.metadata !== undefined) {
    annotation.metadata = cloneGraphMetadata(input.metadata);
  }
  return annotation;
}

/**
 * Returns a defensive clone of `annotation` so callers never share mutable
 * references with a stored document.
 */
export function graphCanvasAnnotationCloneOf(
  annotation: GraphCanvasAnnotation
): GraphCanvasAnnotation {
  const clone: GraphCanvasAnnotation = {
    id: annotation.id,
    type: annotation.type,
    text: annotation.text,
    position: { ...annotation.position },
    size: { ...annotation.size },
  };
  if (annotation.color !== undefined) clone.color = annotation.color;
  if (annotation.metadata !== undefined) {
    clone.metadata = cloneGraphMetadata(annotation.metadata);
  }
  return clone;
}

/**
 * Merges `patch` into `annotation`, returning a new validated annotation.
 *
 * @throws {ValidationError} When the patched geometry becomes invalid.
 */
export function graphCanvasAnnotationPatchedOf(
  annotation: GraphCanvasAnnotation,
  patch: GraphCanvasAnnotationPatch
): GraphCanvasAnnotation {
  const next: GraphCanvasAnnotation = {
    ...graphCanvasAnnotationCloneOf(annotation),
    ...(patch.text !== undefined ? { text: patch.text } : {}),
    ...(patch.color !== undefined ? { color: patch.color } : {}),
    ...(patch.position !== undefined
      ? { position: { ...patch.position } }
      : {}),
    ...(patch.size !== undefined ? { size: { ...patch.size } } : {}),
  };
  if (!isGraphCanvasAnnotation(next)) {
    throw new ValidationError(
      `Canvas annotation '${annotation.id}' patch produced an invalid annotation.`
    );
  }
  return next;
}

function cloneGraphMetadata(
  metadata: Record<string, GraphJsonValue>
): Record<string, GraphJsonValue> {
  return JSON.parse(JSON.stringify(metadata)) as Record<string, GraphJsonValue>;
}
