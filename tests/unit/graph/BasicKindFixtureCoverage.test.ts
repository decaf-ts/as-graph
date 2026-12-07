/**
 * @module as-graph/tests/unit/graph/BasicKindFixtureCoverage.test
 * @summary P3-06 / SAA-2810 regression: the central basic fixture coverage
 * registry covers every one of the built-in node kinds and every config
 * combination, keeps documented stubs honest, passes the persistence boundary
 * gate, and derives its per-kind fixtures from the runtime manifests so the
 * fixture set cannot drift from the catalogue.
 * @description The `basic/` demo workflows exercise a curated subset of the
 * built-in catalogue. P3-06 added a manifest-derived coverage fixture for every
 * remaining built-in kind plus the central `basicFixtureRegistry` that folds the
 * demos and the per-kind fixtures into one reviewable list. These tests pin that
 * contract without changing source.
 */
import { describe, it, expect } from "@jest/globals";
import { Context } from "@decaf-ts/core";

import { validateGraphWorkflowDocumentAtBoundary } from "../../../src/engine/validation/GraphWorkflowBoundaryValidation";
import {
  ALL_BUILTIN_NODE_KINDS,
  ALL_CONFIG_COMBOS,
  assertBasicFixtureCoverage,
  basicFixtureCoverageReport,
  basicFixtureRegistry,
  basicFixtureRegistryById,
  basicKindFixtures,
  basicKindFixturesByKind,
  basicWorkflowFixtures,
  buildBuiltinFixtureMatrix,
  uncoveredBasicConfigCombos,
  uncoveredBasicKinds,
} from "../../../src/workflows";
import { mastraWorkflowFixtures } from "../../../src/workflows/mastra";

/** The built-in catalogue size pinned by P3-06 (SAA-2810), plus P4-01/P4-03/P4-05 additions. */
const P3_06_BUILTIN_KIND_COUNT = 100;

/** The six config combinations pinned by P3-06 (SAA-2810). */
const P3_06_CONFIG_COMBO_COUNT = 6;

/**
 * Walks a fixture value and fails on anything `JSON.stringify` would drop or
 * reject, so registry metadata can never smuggle a function into a persisted
 * document.
 *
 * @param value - The value to inspect.
 * @param path - The current traversal path, for the failure message.
 */
function assertJsonSafe(value: unknown, path = "fixture"): void {
  if (typeof value === "function" || typeof value === "symbol") {
    throw new Error(`${path} is a ${typeof value} (not JSON-safe)`);
  }
  if (typeof value === "bigint") {
    throw new Error(`${path} is a bigint (not JSON-safe)`);
  }
  if (Array.isArray(value)) {
    value.forEach((entry, index) => assertJsonSafe(entry, `${path}[${index}]`));
    return;
  }
  if (value && typeof value === "object") {
    for (const [key, entry] of Object.entries(
      value as Record<string, unknown>
    )) {
      assertJsonSafe(entry, `${path}.${key}`);
    }
  }
}

/**
 * Collects every kind the demo workflows already exercise, the input
 * `buildBasicKindFixtures` receives at module load.
 *
 * @returns The set of demo-covered kinds.
 */
function demoCoveredKinds(): Set<string> {
  return new Set(basicWorkflowFixtures.flatMap((fixture) => fixture.kinds));
}

describe("central basic fixture coverage — kind coverage (P3-06 / SAA-2810)", () => {
  it("publishes the 100 built-in kinds P3-06 pins", () => {
    expect(ALL_BUILTIN_NODE_KINDS).toHaveLength(P3_06_BUILTIN_KIND_COUNT);
  });

  it("generates a coverage fixture document for core.utility.debug", () => {
    const fixture = basicKindFixturesByKind["core.utility.debug"];
    expect(fixture).toBeDefined();
    expect(fixture.targetKinds).toEqual(["core.utility.debug"]);
    expect(fixture.document.nodes.map((node) => node.kind)).toContain(
      "core.utility.debug"
    );
    expect(fixture.document.inputs.length).toBeGreaterThan(0);
    expect(basicFixtureRegistryById[fixture.id]).toBe(fixture);
  });

  it("targets every built-in kind through both `kinds` and `targetKinds`", () => {
    const coveredKinds = new Set(
      basicFixtureRegistry.flatMap((fixture) => fixture.kinds)
    );
    const targetedKinds = new Set(
      basicFixtureRegistry.flatMap((fixture) => fixture.targetKinds ?? [])
    );
    const missingKinds = ALL_BUILTIN_NODE_KINDS.filter(
      (kind) => !coveredKinds.has(kind)
    );
    const missingTargets = ALL_BUILTIN_NODE_KINDS.filter(
      (kind) => !targetedKinds.has(kind)
    );
    expect(missingKinds).toEqual([]);
    expect(missingTargets).toEqual([]);
  });

  it("reports no uncovered built-in kind", () => {
    expect(uncoveredBasicKinds()).toEqual([]);
  });
});

describe("central basic fixture coverage — config-combo coverage (P3-06 / SAA-2810)", () => {
  it("pins the six config combinations", () => {
    expect(ALL_CONFIG_COMBOS).toHaveLength(P3_06_CONFIG_COMBO_COUNT);
  });

  it("reports no uncovered config combination", () => {
    expect(uncoveredBasicConfigCombos()).toEqual([]);
  });

  it("exercises every config combination somewhere in the central registry", () => {
    const covered = new Set(basicFixtureRegistry.flatMap((f) => f.combos));
    const missing = ALL_CONFIG_COMBOS.filter((combo) => !covered.has(combo));
    expect(missing).toEqual([]);
  });

  it("keeps every fixture's declared combos inside ALL_CONFIG_COMBOS", () => {
    for (const fixture of basicFixtureRegistry) {
      const unknown = fixture.combos.filter(
        (combo) => !ALL_CONFIG_COMBOS.includes(combo)
      );
      expect({ id: fixture.id, unknown }).toEqual({ id: fixture.id, unknown: [] });
    }
  });
});

describe("central basic fixture coverage — report and assertion (P3-06 / SAA-2810)", () => {
  const report = basicFixtureCoverageReport();

  it("builds a basic report over every built-in kind", () => {
    expect(report.registry).toBe("basic");
    expect(report.targetKinds).toEqual([...ALL_BUILTIN_NODE_KINDS]);
    expect(report.targetKinds).toHaveLength(P3_06_BUILTIN_KIND_COUNT);
    expect(report.uncoveredKinds).toEqual([]);
    expect(report.uncoveredCombos).toEqual([]);
  });

  it("reports every registry fixture id", () => {
    expect(report.fixtureIds).toEqual(
      basicFixtureRegistry.map((fixture) => fixture.id).sort()
    );
  });

  it("lists every non-executable registry fixture with a skip reason as a stub", () => {
    const expectedStubs = basicFixtureRegistry.filter(
      (fixture) => !fixture.executable && fixture.skipReason
    );
    expect(expectedStubs.length).toBeGreaterThan(0);
    for (const fixture of expectedStubs) {
      expect(report.stubs[fixture.id]).toBe(fixture.skipReason);
    }
  });

  it("gives every kind in the matrix at least one workflow and combo", () => {
    const matrix = buildBuiltinFixtureMatrix();
    expect(Object.keys(matrix)).toHaveLength(P3_06_BUILTIN_KIND_COUNT);
    for (const kind of ALL_BUILTIN_NODE_KINDS) {
      expect({ kind, workflows: matrix[kind].workflows.length > 0 }).toEqual({
        kind,
        workflows: true,
      });
      expect({ kind, combos: matrix[kind].combos.length > 0 }).toEqual({
        kind,
        combos: true,
      });
    }
  });

  it("passes assertBasicFixtureCoverage()", () => {
    expect(() => assertBasicFixtureCoverage()).not.toThrow();
  });
});

describe("central basic fixture coverage — boundary gate (P3-06 / SAA-2810)", () => {
  it("passes the persistence boundary gate for every generated kind fixture", async () => {
    for (const fixture of basicKindFixtures) {
      const result = await validateGraphWorkflowDocumentAtBoundary(
        fixture.document,
        {},
        new Context()
      );
      expect({ id: fixture.id, valid: result.valid, issues: result.issues }).toEqual(
        { id: fixture.id, valid: true, issues: [] }
      );
    }
  });
});

describe("central basic fixture coverage — registry hygiene (P3-06 / SAA-2810)", () => {
  it("keeps kind-fixture ids unique and equal to their document id", () => {
    const ids = basicKindFixtures.map((fixture) => fixture.id);
    const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
    expect(duplicates).toEqual([]);
    for (const fixture of basicKindFixtures) {
      expect(fixture.document.id).toBe(fixture.id);
    }
    expect(Object.keys(basicKindFixturesByKind).sort()).toEqual(
      basicKindFixtures.map((fixture) => fixture.targetKinds![0]).sort()
    );
  });

  it("keeps kind-fixture ids disjoint from the demo and Mastra fixtures", () => {
    const kindIds = basicKindFixtures.map((fixture) => fixture.id);
    const demoIds = basicWorkflowFixtures.map((fixture) => fixture.id);
    const mastraIds = mastraWorkflowFixtures.map((fixture) => fixture.id);
    expect(kindIds.filter((id) => demoIds.includes(id))).toEqual([]);
    expect(kindIds.filter((id) => mastraIds.includes(id))).toEqual([]);
  });

  it("keys every kind fixture by its single target kind", () => {
    for (const kind of Object.keys(basicKindFixturesByKind)) {
      const fixture = basicKindFixturesByKind[kind];
      expect(fixture.targetKinds).toEqual([kind]);
      expect(fixture.kinds).toEqual([kind]);
    }
  });

  it("keeps the central registry addressable by id", () => {
    const ids = basicFixtureRegistry.map((fixture) => fixture.id);
    expect(Object.keys(basicFixtureRegistryById).sort()).toEqual([...ids].sort());
    for (const fixture of basicFixtureRegistry) {
      expect(basicFixtureRegistryById[fixture.id]).toBe(fixture);
    }
  });

  it("keeps kind fixtures and their documents JSON-safe", () => {
    for (const fixture of basicKindFixtures) {
      assertJsonSafe(fixture, fixture.id);
      expect(() => JSON.stringify(fixture)).not.toThrow();
      expect(JSON.parse(JSON.stringify(fixture))).toEqual(fixture);
      expect(JSON.parse(JSON.stringify(fixture.document))).toEqual(
        fixture.document
      );
    }
  });
});

describe("central basic fixture coverage — stub honesty (P3-06 / SAA-2810)", () => {
  it("marks every generated kind fixture non-executable with a documented reason", () => {
    for (const fixture of basicKindFixtures) {
      expect({ id: fixture.id, executable: fixture.executable }).toEqual({
        id: fixture.id,
        executable: false,
      });
      expect(
        typeof fixture.skipReason === "string" &&
          fixture.skipReason.trim().length > 0
      ).toBe(true);
    }
  });

  it("gives every kind document at least one node and one edge (no loose node)", () => {
    for (const fixture of basicKindFixtures) {
      expect({ id: fixture.id, nodes: fixture.document.nodes.length > 0 }).toEqual(
        { id: fixture.id, nodes: true }
      );
      expect({ id: fixture.id, edges: fixture.document.edges.length > 0 }).toEqual(
        { id: fixture.id, edges: true }
      );
    }
  });
});

describe("central basic fixture coverage — anti-drift (P3-06 / SAA-2810 R8)", () => {
  it("targets exactly the built-in kinds the demo workflows do not cover", () => {
    const demoCovered = demoCoveredKinds();
    const expectedKinds = ALL_BUILTIN_NODE_KINDS.filter(
      (kind) => !demoCovered.has(kind)
    ).sort();
    const actualKinds = basicKindFixtures
      .flatMap((fixture) => fixture.targetKinds ?? [])
      .sort();
    expect(actualKinds).toEqual(expectedKinds);
  });

  it("derives one kind fixture per uncovered built-in kind with no duplicates", () => {
    const demoCovered = demoCoveredKinds();
    const expectedKinds = ALL_BUILTIN_NODE_KINDS.filter(
      (kind) => !demoCovered.has(kind)
    );
    expect(basicKindFixtures).toHaveLength(expectedKinds.length);
    expect(
      basicKindFixtures.map((fixture) => fixture.targetKinds?.[0]).sort()
    ).toEqual([...expectedKinds].sort());
  });
});
