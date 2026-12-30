/**
 * @module as-graph/tests/unit/graph/layout/GraphLayoutRoutes.test
 * @summary Headless unit tests for the canvas layout helpers moved from
 * for-angular (`buildGraphCanvasLayoutOptions`, `simplifyRoute`,
 * `jogRouteSegment`, `separateRouteOverlaps`, `graphLoopReturnLaneRoute`).
 * @description Covers the option merge (fixed flags override, spacing floors),
 * route simplification, jogging, overlap separation and the loop-return lane
 * route shape. No `src/**` file is edited.
 */
import {
  buildGraphCanvasLayoutOptions,
  buildLayoutOptions,
  GRAPH_CANVAS_ELK_LAYOUT_OPTIONS,
  graphLoopReturnLaneRoute,
  GraphLayoutMode,
  GraphLayoutSpacing,
  jogRouteSegment,
  separateRouteOverlaps,
  simplifyRoute,
  type GraphLayoutPoint,
  type GraphLayoutRect,
} from "../../../../src/shared/graph";

describe("buildGraphCanvasLayoutOptions", () => {
  it("applies the fixed canvas flags over the shared preset", () => {
    const result = buildGraphCanvasLayoutOptions({
      mode: GraphLayoutMode.READABILITY,
    });
    expect(result["elk.layered.mergeEdges"]).toBe("false");
    expect(result["elk.layered.considerModelOrder.strategy"]).toBe(
      "NODES_AND_EDGES"
    );
    expect(result["elk.algorithm"]).toBe("layered");
    expect(result["elk.direction"]).toBe("RIGHT");
    expect(result["elk.edgeRouting"]).toBe("ORTHOGONAL");
  });

  it("keeps the larger of the shared spacing and the canvas floor", () => {
    for (const spacing of [
      GraphLayoutSpacing.TIGHT,
      GraphLayoutSpacing.NORMAL,
      GraphLayoutSpacing.COMFORTABLE,
    ]) {
      const shared = buildLayoutOptions({ spacing }) as Record<string, string>;
      const result = buildGraphCanvasLayoutOptions({ spacing });
      for (const [key, floor] of Object.entries(
        GRAPH_CANVAS_ELK_LAYOUT_OPTIONS
      )) {
        if (!key.includes("spacing")) continue;
        const current = Number(shared[key]);
        const expected = String(
          Number.isFinite(current) && current > Number(floor)
            ? current
            : Number(floor)
        );
        expect(result[key]).toBe(expected);
      }
    }
  });
});

describe("simplifyRoute", () => {
  it("drops duplicate consecutive and collinear intermediate points", () => {
    const points: GraphLayoutPoint[] = [
      { x: 0, y: 0 },
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 10 },
      { x: 20, y: 20 },
    ];
    expect(simplifyRoute(points)).toEqual([
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 20 },
    ]);
  });
});

describe("jogRouteSegment", () => {
  it("shifts one horizontal segment vertically and keeps endpoints", () => {
    const points: GraphLayoutPoint[] = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 50 },
    ];
    expect(jogRouteSegment(points, 0, 14)).toEqual([
      { x: 0, y: 0 },
      { x: 0, y: 14 },
      { x: 100, y: 14 },
      { x: 100, y: 50 },
    ]);
  });
});

describe("separateRouteOverlaps", () => {
  const overlappingRoutes = (): Record<string, GraphLayoutPoint[]> => ({
    e1: [
      { x: 0, y: 0 },
      { x: 200, y: 0 },
    ],
    e2: [
      { x: 0, y: 0 },
      { x: 200, y: 0 },
    ],
  });

  it("jogs the later edge so overlapping routes no longer share a segment", () => {
    const routes = overlappingRoutes();
    separateRouteOverlaps(
      routes,
      ["e1", "e2"],
      new Map(),
      new Map<string, GraphLayoutRect>()
    );
    expect(routes.e1).toEqual([
      { x: 0, y: 0 },
      { x: 200, y: 0 },
    ]);
    expect(routes.e2).not.toEqual(routes.e1);
    expect(routes.e2.length).toBeGreaterThan(2);
  });

  it("is deterministic and leaves non-overlapping routes untouched", () => {
    const first = overlappingRoutes();
    const second = overlappingRoutes();
    const edgeNodeIds = new Map<string, ReadonlySet<string>>();
    const nodeRects = new Map<string, GraphLayoutRect>();
    separateRouteOverlaps(first, ["e1", "e2"], edgeNodeIds, nodeRects);
    separateRouteOverlaps(second, ["e1", "e2"], edgeNodeIds, nodeRects);
    expect(first).toEqual(second);

    const clean: Record<string, GraphLayoutPoint[]> = {
      e1: [
        { x: 0, y: 0 },
        { x: 200, y: 0 },
      ],
      e2: [
        { x: 0, y: 80 },
        { x: 200, y: 80 },
      ],
    };
    const snapshot = structuredClone(clean);
    separateRouteOverlaps(
      clean,
      ["e1", "e2"],
      edgeNodeIds,
      nodeRects
    );
    expect(clean).toEqual(snapshot);
  });
});

describe("graphLoopReturnLaneRoute", () => {
  it("routes through the right and bottom lanes into the target", () => {
    const route = graphLoopReturnLaneRoute(
      { x: 10, y: 20 },
      { x: 50, y: 60 },
      300,
      400
    );
    expect(route).toEqual([
      { x: 10, y: 20 },
      { x: 300, y: 20 },
      { x: 300, y: 400 },
      { x: 50, y: 400 },
      { x: 50, y: 60 },
    ]);
  });
});
