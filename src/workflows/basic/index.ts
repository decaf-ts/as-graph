/**
 * @module as-graph/workflows/basic
 * @summary Engine-neutral demo workflow fixture registry (SAA-2049,
 * SAA-1545 §5.1).
 * @description The basic fixture set contains only engine-neutral node kinds.
 * It is the registry the local/general engine seeds at boot; Mastra capability
 * fixtures live under `../mastra` and are never merged into this array.
 */
import { manualLogFixture } from "./manual-log.workflow";
import { eventMapFixture } from "./event-map.workflow";
import { webhookFormFixture } from "./webhook-form.workflow";
import { scheduleCodeFixture } from "./schedule-code.workflow";
import { ifSwitchFixture } from "./if-switch.workflow";
import { foreachBreakFixture } from "./foreach-break.workflow";
import { humanApprovalFixture } from "./human-approval.workflow";
import { errorBoundaryFixture } from "./error-boundary.workflow";
import { loopsWhileUntilFixture } from "./loops-while-until.workflow";
import { valueTemplatesFixture } from "./value-templates.workflow";
import { boundaryValueFixture } from "./boundary-value.workflow";
import { orderAnalyticsFixture } from "./order-analytics.workflow";
import { spreadsheetFilesFixture } from "./spreadsheet-files.workflow";
import { httpFileDownloadFixture } from "./http-file-download.workflow";
import {
  ALL_CONFIG_COMBOS,
  buildFixtureMatrix,
  normalizeFixture,
  uncoveredConfigCombos,
  uncoveredKinds,
} from "../coverage";
import type { GraphConfigCombo, GraphWorkflowFixture } from "../types";
import { ALL_BUILTIN_NODE_KINDS, buildBasicKindFixtures } from "./kind-fixtures";

export * from "./manual-log.workflow";
export * from "./event-map.workflow";
export * from "./webhook-form.workflow";
export * from "./schedule-code.workflow";
export * from "./if-switch.workflow";
export * from "./foreach-break.workflow";
export * from "./human-approval.workflow";
export * from "./error-boundary.workflow";
export * from "./loops-while-until.workflow";
export * from "./value-templates.workflow";
export * from "./boundary-value.workflow";
export * from "./order-analytics.workflow";
export * from "./spreadsheet-files.workflow";
export * from "./http-file-download.workflow";
export * from "./kind-fixtures";

/** Every engine-neutral built-in node kind the basic fixture registry covers. */
export const ALL_BASIC_NODE_KINDS = [
  "value",
  "result",
  "core.flow.break",
  "core.flow.errorBoundary",
  "core.flow.humanApproval",
  "core.flow.if",
  "core.loop.foreach",
  "core.loop.until",
  "core.loop.while",
  "core.flow.switch",
  "core.trigger.chat",
  "core.trigger.event",
  "core.trigger.form",
  "core.trigger.manual",
  "core.trigger.schedule",
  "core.trigger.webhook",
  "core.utility.code",
  "core.flow.delay",
  "core.flow.log",
  "core.utility.map",
  "core.utility.log",
] as const;

/** Every config-combination the basic registry must cover. */
export { ALL_CONFIG_COMBOS };
export type { GraphConfigCombo };

/** The engine-neutral demo workflow fixtures. */
export const basicWorkflowFixtures: GraphWorkflowFixture[] = [
  manualLogFixture,
  eventMapFixture,
  webhookFormFixture,
  scheduleCodeFixture,
  ifSwitchFixture,
  foreachBreakFixture,
  humanApprovalFixture,
  errorBoundaryFixture,
  loopsWhileUntilFixture,
  valueTemplatesFixture,
  boundaryValueFixture,
  orderAnalyticsFixture,
  spreadsheetFilesFixture,
  httpFileDownloadFixture,
].map((fixture) => normalizeFixture(fixture, "basic", "local"));

/** The basic fixtures keyed by id. */
export const basicWorkflowFixturesById: Record<string, GraphWorkflowFixture> =
  Object.fromEntries(
    basicWorkflowFixtures.map((fixture) => [fixture.id, fixture])
  );

/**
 * Kinds already exercised by a demo workflow, so the per-kind coverage
 * registry only fills the remaining built-in kinds.
 */
const demoCoveredKinds = basicWorkflowFixtures.flatMap(
  (fixture) => fixture.kinds
);

/**
 * Focused per-kind coverage fixtures for every built-in kind the demo set does
 * not exercise (P3-06). Generated from the runtime manifests, so the list never
 * drifts from the catalogue. These keep the demo boot set (14 workflows) stable
 * while giving every built-in kind a persisted document to open.
 */
export const basicKindFixtures: GraphWorkflowFixture[] = buildBasicKindFixtures(
  demoCoveredKinds
).map((fixture) => normalizeFixture(fixture, "basic", "local"));

/** The kind's coverage fixtures keyed by their single target kind. */
export const basicKindFixturesByKind: Record<string, GraphWorkflowFixture> =
  Object.fromEntries(
    basicKindFixtures.map((fixture) => [fixture.targetKinds![0], fixture])
  );

/**
 * The central basic fixture registry: the demo workflows plus the focused
 * per-kind coverage fixtures. This is the single list the coverage report and
 * reviewers read; the boot loader still seeds only {@link basicWorkflowFixtures}
 * so the demo set stays curated.
 */
export const basicFixtureRegistry: GraphWorkflowFixture[] = [
  ...basicWorkflowFixtures,
  ...basicKindFixtures,
];

/** The central basic registry keyed by fixture id. */
export const basicFixtureRegistryById: Record<string, GraphWorkflowFixture> =
  Object.fromEntries(
    basicFixtureRegistry.map((fixture) => [fixture.id, fixture])
  );

/** Basic fixtures the local engine executes end to end. */
export const executableBasicWorkflowFixtures = basicWorkflowFixtures.filter(
  (fixture) => fixture.executable
);

/** Basic fixtures blocked by a production gap. */
export const nonExecutableBasicWorkflowFixtures = basicWorkflowFixtures.filter(
  (fixture) => !fixture.executable
);

/** Node → workflow → combo matrix for the demo registry. */
export function buildBasicFixtureMatrix(): Record<
  string,
  { workflows: string[]; combos: GraphConfigCombo[] }
> {
  return buildFixtureMatrix(basicWorkflowFixtures, ALL_BASIC_NODE_KINDS);
}

/**
 * Node → workflow → combo matrix for every built-in kind, computed from the
 * central registry (demos + per-kind coverage fixtures).
 */
export function buildBuiltinFixtureMatrix(): Record<
  string,
  { workflows: string[]; combos: GraphConfigCombo[] }
> {
  return buildFixtureMatrix(basicFixtureRegistry, ALL_BUILTIN_NODE_KINDS);
}

/**
 * Built-in node kinds with no fixture coverage in the central registry. Empty
 * when every published built-in kind has a fixture or documented stub.
 */
export function uncoveredBasicKinds(): string[] {
  return uncoveredKinds(basicFixtureRegistry, ALL_BUILTIN_NODE_KINDS);
}

/** Config combinations the central basic registry does not exercise. */
export function uncoveredBasicConfigCombos(): GraphConfigCombo[] {
  return uncoveredConfigCombos(basicFixtureRegistry);
}

/** The central basic fixture coverage report (P3-06 / SAA-2810). */
export interface BasicFixtureCoverageReport {
  /** Stable registry id. */
  registry: "basic";
  /** Every fixture id in the central registry. */
  fixtureIds: string[];
  /** Every published built-in kind the registry must cover. */
  targetKinds: string[];
  /** Built-in kinds with no fixture or documented stub. */
  uncoveredKinds: string[];
  /** Config combinations with no fixture in the registry. */
  uncoveredCombos: GraphConfigCombo[];
  /** Per-kind node → workflow → combo matrix. */
  matrix: Record<string, { workflows: string[]; combos: GraphConfigCombo[] }>;
  /** Fixture ids that are documented non-executable stubs, keyed by reason. */
  stubs: Record<string, string>;
}

/**
 * Builds the deterministic coverage report for the central basic registry.
 *
 * @returns The coverage report.
 */
export function basicFixtureCoverageReport(): BasicFixtureCoverageReport {
  const stubs: Record<string, string> = {};
  for (const fixture of basicFixtureRegistry) {
    if (!fixture.executable && fixture.skipReason) {
      stubs[fixture.id] = fixture.skipReason;
    }
  }
  return {
    registry: "basic",
    fixtureIds: basicFixtureRegistry.map((fixture) => fixture.id).sort(),
    targetKinds: [...ALL_BUILTIN_NODE_KINDS],
    uncoveredKinds: uncoveredBasicKinds(),
    uncoveredCombos: uncoveredBasicConfigCombos(),
    matrix: buildBuiltinFixtureMatrix(),
    stubs,
  };
}

/**
 * Asserts the central basic registry covers every built-in kind and every
 * config combination. Intended for tests and boot-time verification; it does
 * not mutate or build the registry.
 *
 * @throws {Error} listing the uncovered kinds or combos when coverage is
 *   incomplete.
 */
export function assertBasicFixtureCoverage(): void {
  const report = basicFixtureCoverageReport();
  if (report.uncoveredKinds.length > 0) {
    throw new Error(
      `Basic fixture registry is missing per-kind workflows: ${report.uncoveredKinds.join(", ")}`
    );
  }
  if (report.uncoveredCombos.length > 0) {
    throw new Error(
      `Basic fixture registry is missing config-combo coverage: ${report.uncoveredCombos.join(", ")}`
    );
  }
}
