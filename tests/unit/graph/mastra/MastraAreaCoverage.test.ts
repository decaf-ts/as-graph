/**
 * @module as-graph/tests/unit/graph/mastra/MastraAreaCoverage
 * @summary SAA-2667 / SAA-2775 unit evidence: the P2-08
 * signals/notifications/classifier/relevance area-coverage classification.
 * @description Real-vs-injected note. **Real**: the production
 * `MASTRA_AREA_COVERAGE` table, the production `MASTRA_FEATURE_CAPABILITIES`
 * table, and the production `mastraAreaCoverageOf`, `mastraCapabilityOf`, and
 * `mastraCapabilityStatusOf` helpers. Nothing is stubbed.
 */
import { describe, it, expect } from "@jest/globals";
import {
  MASTRA_AREA_COVERAGE,
  MASTRA_FEATURE_CAPABILITIES,
  mastraAreaCoverageOf,
  mastraCapabilityOf,
  mastraCapabilityStatusOf,
  type MastraAreaCoverage,
  type MastraAreaWrapVerdict,
} from "../../../../src/mastra/MastraCapabilities";

/** The exact four P2-08 areas the coverage table must classify. */
const EXPECTED_AREAS: ReadonlyArray<{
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

/** Finds an area row by subpath, typed against the production interface. */
function findArea(subpath: string): MastraAreaCoverage | undefined {
  return MASTRA_AREA_COVERAGE.find((row) => row.subpath === subpath);
}

describe("Mastra area coverage (P2-08 signals/notifications/classifier/relevance)", () => {
  it("classifies all four areas with the exact honest verdict and a reason", () => {
    for (const expected of EXPECTED_AREAS) {
      const row = findArea(expected.subpath);
      expect(row).toBeDefined();
      expect(row!.subpath).toBe(expected.subpath);
      expect(row!.area).toBe(expected.area);
      expect(row!.verdict).toBe(expected.verdict);
      expect(typeof row!.reason).toBe("string");
      expect(row!.reason.trim().length).toBeGreaterThan(0);
    }

    // OD5: none of these P3 areas may be reported as wrapped or supported.
    for (const row of MASTRA_AREA_COVERAGE) {
      expect(row.verdict).not.toBe("WRAPPED");
      expect(row.verdict).not.toBe("SUPPORTED");
    }

    // signals/notifications are deliberately not exposed at all.
    expect(findArea("@mastra/core/signals")!.verdict).toBe("NOT-SUPPORTED");
    expect(findArea("@mastra/core/notifications")!.verdict).toBe(
      "NOT-SUPPORTED"
    );
    expect(findArea("@mastra/core/classifier")!.verdict).toBe("EXTENSION-POINT");
    expect(findArea("@mastra/core/relevance")!.verdict).toBe("EXTENSION-POINT");
  });

  it("declares the four matching feature rows with the same verdict and a detail", () => {
    for (const expected of EXPECTED_AREAS) {
      const feature = mastraCapabilityOf(expected.capability);
      expect(feature).toBeDefined();
      expect(feature!.feature).toBe(expected.capability);
      expect(feature!.verdict).toBe(expected.verdict);
      expect(typeof feature!.detail).toBe("string");
      expect(feature!.detail!.trim().length).toBeGreaterThan(0);
    }
  });

  it("covers exactly the four subpaths once and agrees with the feature table", () => {
    const subpaths = MASTRA_AREA_COVERAGE.map((row) => row.subpath);
    expect(subpaths).toHaveLength(EXPECTED_AREAS.length);
    expect(new Set(subpaths).size).toBe(subpaths.length);
    expect([...subpaths].sort()).toEqual(
      EXPECTED_AREAS.map((expected) => expected.subpath).sort()
    );

    for (const row of MASTRA_AREA_COVERAGE) {
      const feature = mastraCapabilityOf(row.capability);
      expect(feature).toBeDefined();
      expect(row.verdict).toBe(feature!.verdict);
      expect(row.reason.trim().length).toBeGreaterThan(0);
    }
  });

  it("looks up each row by subpath and by short area and misses unknown values", () => {
    for (const expected of EXPECTED_AREAS) {
      const bySubpath = mastraAreaCoverageOf(expected.subpath);
      const byArea = mastraAreaCoverageOf(expected.area);
      expect(bySubpath).toBeDefined();
      expect(byArea).toBeDefined();
      expect(bySubpath).toBe(byArea);
      expect(bySubpath!.subpath).toBe(expected.subpath);
      expect(bySubpath!.area).toBe(expected.area);
      expect(bySubpath!.verdict).toBe(expected.verdict);
    }

    expect(mastraAreaCoverageOf("@mastra/core/does-not-exist")).toBeUndefined();
    expect(mastraAreaCoverageOf("does-not-exist")).toBeUndefined();
  });

  it("maps the four features onto statuses without ever reporting supported", () => {
    expect(mastraCapabilityStatusOf("classifier")).toBe("extension_point");
    expect(mastraCapabilityStatusOf("relevance")).toBe("extension_point");
    expect(mastraCapabilityStatusOf("signals")).toBe("not_supported");
    expect(mastraCapabilityStatusOf("notifications")).toBe("not_supported");

    for (const expected of EXPECTED_AREAS) {
      expect(mastraCapabilityStatusOf(expected.capability)).not.toBe(
        "supported"
      );
    }
  });

  it("has no duplicate feature names in the exported capability table", () => {
    const names = MASTRA_FEATURE_CAPABILITIES.map((row) => row.feature);
    const duplicates = names.filter(
      (name, index) => names.indexOf(name) !== index
    );
    expect(duplicates).toEqual([]);
    expect(new Set(names).size).toBe(names.length);
  });
});
