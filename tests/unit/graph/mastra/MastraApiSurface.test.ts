/**
 * @module as-graph/tests/unit/graph/mastra/MastraApiSurface
 * @summary SAA-2668 / SAA-2779 P2-09 unit evidence: every public
 * `@mastra/core` export subpath is classified exactly once.
 * @description Real-vs-injected note. **Real**: the pinned `@mastra/core`
 * export map (read from the installed package's `package.json` at test time),
 * the production `MASTRA_API_SURFACE_COVERAGE` and
 * `MASTRA_FEATURE_CAPABILITIES` tables, and the production
 * `mastraApiSurfaceAreaOf`, `mastraApiSurfaceExportPaths`, and
 * `mastraCapabilityOf` helpers. Nothing is stubbed and the export map is not
 * copied into the test, so a version bump that adds an unclassified subpath
 * fails here until it is classified.
 */
import { describe, it, expect } from "@jest/globals";
import mastraPackage from "@mastra/core/package.json";
import {
  MASTRA_API_SURFACE_COVERAGE,
  MASTRA_FEATURE_CAPABILITIES,
  mastraApiSurfaceAreaOf,
  mastraApiSurfaceExportPaths,
  mastraCapabilityOf,
  type MastraApiSurfaceArea,
  type MastraAreaWrapVerdict,
} from "../../../../src/mastra/MastraCapabilities";
import type { MastraFeatureVerdict } from "../../../../src/mastra/MastraCapabilities";

/** The four honest wrap verdicts the area table may use. */
const AREA_VERDICTS: readonly MastraAreaWrapVerdict[] = [
  "WRAPPED",
  "PARTIAL",
  "EXTENSION-POINT",
  "NOT-SUPPORTED",
];

/** How an area wrap verdict must project onto the capability verdict. */
const CAPABILITY_VERDICT_BY_AREA: Record<
  MastraAreaWrapVerdict,
  MastraFeatureVerdict
> = {
  WRAPPED: "SUPPORTED",
  PARTIAL: "PARTIAL",
  "EXTENSION-POINT": "EXTENSION-POINT",
  "NOT-SUPPORTED": "NOT-SUPPORTED",
};

/** The P2-08 areas this test must keep treating as not wrapped. */
const PRESERVED_P2_08_AREAS: ReadonlyArray<{
  subpath: string;
  area: string;
  verdict: MastraAreaWrapVerdict;
  capability: string;
}> = [
  {
    subpath: "@mastra/core/classifier",
    area: "classifier",
    verdict: "EXTENSION-POINT",
    capability: "classifier",
  },
  {
    subpath: "@mastra/core/relevance",
    area: "relevance",
    verdict: "EXTENSION-POINT",
    capability: "relevance",
  },
  {
    subpath: "@mastra/core/signals",
    area: "signals",
    verdict: "NOT-SUPPORTED",
    capability: "signals",
  },
  {
    subpath: "@mastra/core/notifications",
    area: "notifications",
    verdict: "NOT-SUPPORTED",
    capability: "notifications",
  },
];

/**
 * Converts one `@mastra/core` `exports` key to the table's subpath form:
 * `.` becomes `@mastra/core`, `./x` becomes `@mastra/core/x`.
 */
function toSubpath(exportKey: string): string {
  if (exportKey === ".") return "@mastra/core";
  if (exportKey.startsWith("./")) return `@mastra/core/${exportKey.slice(2)}`;
  return exportKey;
}

/** The pinned package's export map, read at test time rather than copied. */
const PINNED_EXPORTS = (mastraPackage as { exports?: Record<string, unknown> })
  .exports;
const PINNED_SUBPATHS = Object.keys(PINNED_EXPORTS ?? {}).map(toSubpath);
const CLASSIFIED_SUBPATHS = mastraApiSurfaceExportPaths();

/** Every row that points at a capability feature. */
function rowsWithCapability(): Array<
  MastraApiSurfaceArea & { capability: string }
> {
  return MASTRA_API_SURFACE_COVERAGE.filter(
    (row): row is MastraApiSurfaceArea & { capability: string } =>
      row.capability !== undefined
  );
}

describe("Mastra @mastra/core API-surface coverage (P2-09)", () => {
  it("reads a non-empty pinned @mastra/core export map", () => {
    expect(PINNED_EXPORTS).toBeDefined();
    expect(PINNED_SUBPATHS.length).toBeGreaterThan(0);
    expect(new Set(PINNED_SUBPATHS).size).toBe(PINNED_SUBPATHS.length);
  });

  it.each(PINNED_SUBPATHS)(
    "classifies the pinned export %s in exactly one row",
    (subpath) => {
      const row = mastraApiSurfaceAreaOf(subpath);
      expect(row).toBeDefined();
      expect(row!.exports).toContain(subpath);
    }
  );

  it("classifies exactly the pinned export set (no unclassified subpaths)", () => {
    expect([...CLASSIFIED_SUBPATHS].sort()).toEqual([...PINNED_SUBPATHS].sort());
  });

  it("has no duplicate or stale classified subpaths", () => {
    const duplicates = CLASSIFIED_SUBPATHS.filter(
      (subpath, index) => CLASSIFIED_SUBPATHS.indexOf(subpath) !== index
    );
    expect(duplicates).toEqual([]);
    expect(new Set(CLASSIFIED_SUBPATHS).size).toBe(
      CLASSIFIED_SUBPATHS.length
    );

    const pinned = new Set(PINNED_SUBPATHS);
    const stale = CLASSIFIED_SUBPATHS.filter((subpath) => !pinned.has(subpath));
    expect(stale).toEqual([]);
  });

  it("has a valid shape and unique area name for every row", () => {
    const areas = MASTRA_API_SURFACE_COVERAGE.map((row) => row.area);
    const duplicateAreas = areas.filter(
      (area, index) => areas.indexOf(area) !== index
    );
    expect(duplicateAreas).toEqual([]);
    expect(new Set(areas).size).toBe(areas.length);

    for (const row of MASTRA_API_SURFACE_COVERAGE) {
      expect(typeof row.area).toBe("string");
      expect(row.area.trim().length).toBeGreaterThan(0);
      expect(typeof row.reason).toBe("string");
      expect(row.reason.trim().length).toBeGreaterThan(0);
      expect(Array.isArray(row.exports)).toBe(true);
      expect(row.exports.length).toBeGreaterThan(0);
      for (const subpath of row.exports) {
        expect(typeof subpath).toBe("string");
        expect(subpath.trim().length).toBeGreaterThan(0);
      }
      expect(AREA_VERDICTS).toContain(row.verdict);
    }
  });

  it("agrees with the feature table for every row that names a capability", () => {
    const rows = rowsWithCapability();
    expect(rows.length).toBeGreaterThan(0);

    for (const row of rows) {
      const feature = mastraCapabilityOf(row.capability);
      expect(feature).toBeDefined();
      expect(feature!.feature).toBe(row.capability);
      expect(feature!.verdict).toBe(CAPABILITY_VERDICT_BY_AREA[row.verdict]);
    }
  });

  it("preserves the P2-08 classifier/relevance/signals/notifications verdicts", () => {
    for (const expected of PRESERVED_P2_08_AREAS) {
      const row = mastraApiSurfaceAreaOf(expected.subpath);
      expect(row).toBeDefined();
      expect(row!.area).toBe(expected.area);
      expect(row!.verdict).toBe(expected.verdict);
      expect(row!.reason.trim().length).toBeGreaterThan(0);
      expect(row!.exports).toContain(expected.subpath);

      const feature = mastraCapabilityOf(expected.capability);
      expect(feature).toBeDefined();
      expect(feature!.feature).toBe(expected.capability);
      expect(feature!.verdict).toBe(expected.verdict);
    }
  });

  it("resolves every row by area name and by each classified subpath", () => {
    for (const row of MASTRA_API_SURFACE_COVERAGE) {
      expect(mastraApiSurfaceAreaOf(row.area)).toBe(row);
      for (const subpath of row.exports) {
        expect(mastraApiSurfaceAreaOf(subpath)).toBe(row);
      }
    }
  });

  it("returns undefined for an unknown subpath or area name", () => {
    expect(
      mastraApiSurfaceAreaOf("@mastra/core/not-a-real-subpath")
    ).toBeUndefined();
    expect(mastraApiSurfaceAreaOf("not-a-real-area")).toBeUndefined();
  });

  it("names every capability it references in the exported feature table", () => {
    const featureNames = new Set(
      MASTRA_FEATURE_CAPABILITIES.map((row) => row.feature)
    );
    for (const row of rowsWithCapability()) {
      expect(featureNames.has(row.capability)).toBe(true);
    }
  });
});
