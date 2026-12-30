/**
 * @module as-graph/shared/graph/layout/GraphLayoutRoutes
 * @summary Pure route cleanup and separation for orthogonal graph edge routes.
 * @description Route geometry helpers shared by the editor canvas: simplify
 * duplicated and collinear points, jog one route segment perpendicular to
 * separate collinear edge overlaps without moving nodes, and build the lane
 * route a loop-return edge takes below the node boxes. Every helper is pure
 * except {@link separateRouteOverlaps}, which rewrites the passed routes record
 * in place.
 */
import type { GraphLayoutPoint } from "./GraphWorkflowLayout";

/** Perpendicular offset, in flow units, tried when two edge routes share a segment. */
const ROUTE_OVERLAP_OFFSET = 14;

/** Upper bound on route-separation passes so a pathological graph cannot loop. */
const MAX_ROUTE_SEPARATION_PASSES = 128;

/** Axis-aligned rectangle in flow coordinates, used to keep jogged routes clear of nodes. */
export interface GraphLayoutRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** One orthogonal route segment, from its first point to its second. */
export type GraphLayoutSegment = [GraphLayoutPoint, GraphLayoutPoint];

/** Collinear overlap between two orthogonal segments. */
interface GraphSegmentOverlap {
  axis: "horizontal" | "vertical";
  length: number;
}

/**
 * Measures the collinear overlap of two orthogonal route segments: two
 * horizontal segments on the same y, or two vertical segments on the same x,
 * sharing more than half a flow unit.
 */
function segmentOverlap(
  a: GraphLayoutSegment,
  b: GraphLayoutSegment
): GraphSegmentOverlap | null {
  const aHorizontal = Math.abs(a[0].y - a[1].y) < 0.01;
  const bHorizontal = Math.abs(b[0].y - b[1].y) < 0.01;
  const aVertical = Math.abs(a[0].x - a[1].x) < 0.01;
  const bVertical = Math.abs(b[0].x - b[1].x) < 0.01;
  if (aHorizontal && bHorizontal && Math.abs(a[0].y - b[0].y) < 0.5) {
    const lo = Math.max(Math.min(a[0].x, a[1].x), Math.min(b[0].x, b[1].x));
    const hi = Math.min(Math.max(a[0].x, a[1].x), Math.max(b[0].x, b[1].x));
    return hi - lo > 0.5 ? { axis: "horizontal", length: hi - lo } : null;
  }
  if (aVertical && bVertical && Math.abs(a[0].x - b[0].x) < 0.5) {
    const lo = Math.max(Math.min(a[0].y, a[1].y), Math.min(b[0].y, b[1].y));
    const hi = Math.min(Math.max(a[0].y, a[1].y), Math.max(b[0].y, b[1].y));
    return hi - lo > 0.5 ? { axis: "vertical", length: hi - lo } : null;
  }
  return null;
}

/** Segments of a route polyline. */
function routeSegments(
  points: readonly GraphLayoutPoint[]
): GraphLayoutSegment[] {
  const segments: GraphLayoutSegment[] = [];
  for (let index = 0; index < points.length - 1; index += 1) {
    segments.push([points[index], points[index + 1]]);
  }
  return segments;
}

/** Counts collinear overlaps between two routes. */
function routeOverlapCount(
  a: readonly GraphLayoutPoint[],
  b: readonly GraphLayoutPoint[]
): number {
  let count = 0;
  for (const first of routeSegments(a)) {
    for (const second of routeSegments(b)) {
      if (segmentOverlap(first, second)) count += 1;
    }
  }
  return count;
}

/** Whether an axis-aligned segment crosses the interior of a rectangle. */
function segmentCrossesRect(
  segment: GraphLayoutSegment,
  rect: GraphLayoutRect
): boolean {
  const minX = Math.min(segment[0].x, segment[1].x);
  const maxX = Math.max(segment[0].x, segment[1].x);
  const minY = Math.min(segment[0].y, segment[1].y);
  const maxY = Math.max(segment[0].y, segment[1].y);
  return (
    maxX > rect.x + 0.5 &&
    minX < rect.x + rect.width - 0.5 &&
    maxY > rect.y + 0.5 &&
    minY < rect.y + rect.height - 0.5
  );
}

/** Counts perpendicular crossings between two routes at interior points. */
function routeCrossingCount(
  a: readonly GraphLayoutPoint[],
  b: readonly GraphLayoutPoint[]
): number {
  let count = 0;
  for (const first of routeSegments(a)) {
    const firstHorizontal = Math.abs(first[0].y - first[1].y) < 0.01;
    for (const second of routeSegments(b)) {
      const secondHorizontal = Math.abs(second[0].y - second[1].y) < 0.01;
      if (firstHorizontal === secondHorizontal) continue;
      const horizontal = firstHorizontal ? first : second;
      const vertical = firstHorizontal ? second : first;
      const hLo = Math.min(horizontal[0].x, horizontal[1].x);
      const hHi = Math.max(horizontal[0].x, horizontal[1].x);
      const vLo = Math.min(vertical[0].y, vertical[1].y);
      const vHi = Math.max(vertical[0].y, vertical[1].y);
      const x = vertical[0].x;
      const y = horizontal[0].y;
      if (x > hLo + 0.5 && x < hHi - 0.5 && y > vLo + 0.5 && y < vHi - 0.5)
        count += 1;
    }
  }
  return count;
}

/**
 * Drops duplicate consecutive points and collinear intermediate points from an
 * orthogonal route.
 *
 * @param points - Route polyline to clean.
 * @returns The simplified polyline; input points are never mutated.
 */
export function simplifyRoute(
  points: GraphLayoutPoint[]
): GraphLayoutPoint[] {
  const deduped: GraphLayoutPoint[] = [];
  for (const point of points) {
    const previous = deduped[deduped.length - 1];
    if (
      previous &&
      Math.abs(previous.x - point.x) < 0.01 &&
      Math.abs(previous.y - point.y) < 0.01
    )
      continue;
    deduped.push({ x: point.x, y: point.y });
  }
  const simplified: GraphLayoutPoint[] = [];
  for (let index = 0; index < deduped.length; index += 1) {
    const previous = deduped[index - 1];
    const current = deduped[index];
    const next = deduped[index + 1];
    if (
      previous &&
      next &&
      ((Math.abs(previous.x - current.x) < 0.01 &&
        Math.abs(current.x - next.x) < 0.01) ||
        (Math.abs(previous.y - current.y) < 0.01 &&
          Math.abs(current.y - next.y) < 0.01))
    ) {
      continue;
    }
    simplified.push(current);
  }
  return simplified;
}

/**
 * Rewrites one segment of a route with a perpendicular jog at `delta`: the
 * segment moves to `coordinate + delta` and short connectors join it to the
 * original endpoints, so ports keep their handles and the route stays
 * orthogonal. Simplifying afterwards merges the connectors into the adjacent
 * segments when they are collinear.
 *
 * @param points - Route polyline containing the segment.
 * @param index - Start point index of the segment to jog.
 * @param delta - Perpendicular offset, in flow units.
 * @returns The rewritten and simplified polyline.
 */
export function jogRouteSegment(
  points: readonly GraphLayoutPoint[],
  index: number,
  delta: number
): GraphLayoutPoint[] {
  const start = points[index];
  const end = points[index + 1];
  const horizontal = Math.abs(start.y - end.y) < 0.01;
  const shifted: GraphLayoutPoint[] = horizontal
    ? [
        { x: start.x, y: start.y + delta },
        { x: end.x, y: end.y + delta },
      ]
    : [
        { x: start.x + delta, y: start.y },
        { x: end.x + delta, y: end.y },
      ];
  return simplifyRoute([
    ...points.slice(0, index + 1),
    ...shifted,
    ...points.slice(index + 1),
  ]);
}

/** Lexicographic score comparison for candidate route offsets. */
function compareScores(a: readonly number[], b: readonly number[]): number {
  for (let index = 0; index < Math.min(a.length, b.length); index += 1) {
    if (a[index] !== b[index]) return a[index] - b[index];
  }
  return 0;
}

/**
 * Separates collinear edge routes without touching the node layout: whenever
 * two different edges share a segment (parallel edges into one port, shared
 * corridors), the later edge gets a small perpendicular jog chosen to create
 * no new overlap, no new node-box crossing and the fewest new edge crossings.
 * Deterministic and bounded; a conflict that no offset resolves is left as is.
 *
 * @param routes - Route polyline per edge id; overlapped routes are rewritten in place.
 * @param edgeOrder - Document edge order; the later edge is the one that yields.
 * @param edgeNodeIds - Node ids each edge attaches to (exempt from node-box clearance).
 * @param nodeRects - Fully laid-out node rectangles in flow coordinates.
 */
export function separateRouteOverlaps(
  routes: Record<string, GraphLayoutPoint[]>,
  edgeOrder: readonly string[],
  edgeNodeIds: ReadonlyMap<string, ReadonlySet<string>>,
  nodeRects: ReadonlyMap<string, GraphLayoutRect>
): void {
  const orderOf = (id: string): number => {
    const index = edgeOrder.indexOf(id);
    return index < 0 ? edgeOrder.length : index;
  };
  const orderedIds = (): string[] =>
    Object.keys(routes)
      .filter((id) => routes[id]?.length)
      .sort((a, b) => orderOf(a) - orderOf(b) || a.localeCompare(b));
  for (let pass = 0; pass < MAX_ROUTE_SEPARATION_PASSES; pass += 1) {
    const ids = orderedIds();
    let moved = false;
    for (let firstIndex = 0; firstIndex < ids.length && !moved; firstIndex += 1) {
      for (
        let secondIndex = firstIndex + 1;
        secondIndex < ids.length && !moved;
        secondIndex += 1
      ) {
        const firstId = ids[firstIndex];
        const secondId = ids[secondIndex];
        const firstSegments = routeSegments(routes[firstId]);
        const secondSegments = routeSegments(routes[secondId]);
        let conflictFirst = -1;
        let conflictSecond = -1;
        for (let index = 0; index < firstSegments.length && conflictFirst < 0; index += 1) {
          for (let other = 0; other < secondSegments.length; other += 1) {
            if (segmentOverlap(firstSegments[index], secondSegments[other])) {
              conflictFirst = index;
              conflictSecond = other;
              break;
            }
          }
        }
        if (conflictFirst < 0) continue;
        // The later edge yields: earlier edges keep the route ELK chose.
        const loserId = secondId;
        const loserSegmentIndex = conflictSecond;
        const loserPoints = routes[loserId];
        const protectedNodes = edgeNodeIds.get(loserId) ?? new Set<string>();
        let best: { route: GraphLayoutPoint[]; score: number[] } | null = null;
        for (const multiple of [1, -1, 2, -2, 3, -3]) {
          const candidate = jogRouteSegment(
            loserPoints,
            loserSegmentIndex,
            multiple * ROUTE_OVERLAP_OFFSET
          );
          if (candidate.length < 2) continue;
          const repeated = candidate.some((point, index) =>
            candidate
              .slice(0, index)
              .some(
                (other) =>
                  Math.abs(point.x - other.x) < 0.01 &&
                  Math.abs(point.y - other.y) < 0.01
              )
          );
          if (repeated) continue;
          let overlaps = 0;
          let crossings = 0;
          for (const otherId of ids) {
            if (otherId === loserId) continue;
            overlaps += routeOverlapCount(candidate, routes[otherId]);
            crossings += routeCrossingCount(candidate, routes[otherId]);
          }
          let nodeCrossings = 0;
          for (const [nodeId, rect] of nodeRects) {
            if (protectedNodes.has(nodeId)) continue;
            if (
              routeSegments(candidate).some((segment) =>
                segmentCrossesRect(segment, rect)
              )
            )
              nodeCrossings += 1;
          }
          const score = [overlaps, nodeCrossings, crossings, Math.abs(multiple)];
          if (!best || compareScores(score, best.score) < 0)
            best = { route: candidate, score };
        }
        if (best) {
          routes[loserId] = best.route;
          moved = true;
        }
      }
    }
    if (!moved) break;
  }
}

/**
 * Builds the lane route of a loop-return edge: from `source` right to its own
 * `rightLane`, down to its `bottomLane` under every node, left to the target
 * column and straight up into `target` (the south loop handle). Simplified so
 * collinear legs merge.
 *
 * @param source - Route start point (source port handle center).
 * @param target - Route end point (target south loop handle center).
 * @param rightLane - X coordinate of the edge's vertical lane.
 * @param bottomLane - Y coordinate of the edge's horizontal lane below the nodes.
 * @returns The simplified orthogonal lane route.
 */
export function graphLoopReturnLaneRoute(
  source: GraphLayoutPoint,
  target: GraphLayoutPoint,
  rightLane: number,
  bottomLane: number
): GraphLayoutPoint[] {
  return simplifyRoute([
    source,
    { x: rightLane, y: source.y },
    { x: rightLane, y: bottomLane },
    { x: target.x, y: bottomLane },
    target,
  ]);
}
