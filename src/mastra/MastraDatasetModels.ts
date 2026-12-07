/**
 * @module as-graph/mastra/MastraDatasetModels
 * @summary Read-only Mastra dataset/eval-dataset model projections (P2-06 / report 05 §2.4).
 * @description Projects Mastra-owned dataset, dataset-item, and dataset-version
 * storage rows onto JSON-safe Decaf models. Reads only: a row that cannot be
 * projected is skipped, never fabricated. The raw storage row shapes and the
 * row-to-model converters are exported for the eval-run service.
 */

import {
  date,
  list,
  model,
  required,
  type,
} from "@decaf-ts/decorator-validation";
import { description } from "@decaf-ts/decoration";
import { BaseModel, column, index, pk, table } from "@decaf-ts/core";
import {
  uielement,
  uilistmodel,
  uilistprop,
  uimodel,
} from "@decaf-ts/ui-decorators";

import {
  cloneGraphJsonValue,
  isGraphJsonSafeValue,
  type GraphJsonValue,
} from "../shared/graph/document/GraphJsonValue";

/**
 * Fallback dataset version for a row that exposes none. Mastra always sets a
 * version, so this only guards a malformed or partial read.
 */
export const MASTRA_DATASET_VERSION_DEFAULT = 0;

function jsonSafeValueOrNull(value: unknown): unknown {
  if (value === undefined || value === null) return undefined;
  if (!isGraphJsonSafeValue(value)) return undefined;
  return cloneGraphJsonValue(value as GraphJsonValue);
}

function jsonSafeObjectOrNull(
  value: unknown
): Record<string, unknown> | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "object" || Array.isArray(value)) return undefined;
  if (!isGraphJsonSafeValue(value)) return undefined;
  return cloneGraphJsonValue(value as GraphJsonValue) as Record<string, unknown>;
}

function jsonSafeObjectArrayOrNull(
  value: unknown
): Record<string, unknown>[] | undefined {
  if (!Array.isArray(value) || value.length === 0) return undefined;
  const out: Record<string, unknown>[] = [];
  for (const member of value) {
    const projected = jsonSafeObjectOrNull(member);
    if (!projected) return undefined;
    out.push(projected);
  }
  return out;
}

function stringOrNull(value: unknown): string | undefined {
  return typeof value === "string" && value ? value : undefined;
}

function stringArrayOrNull(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  if (!value.every((member) => typeof member === "string")) return undefined;
  return value as string[];
}

function numberOrNull(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : undefined;
}

function integerOrNull(value: unknown): number | undefined {
  const num = numberOrNull(value);
  return num === undefined ? undefined : Math.trunc(num);
}

function toDateOrNull(value: unknown): Date | undefined {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? undefined : value;
  }
  if (typeof value === "string" || typeof value === "number") {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? undefined : parsed;
  }
  return undefined;
}

/**
 * Read-only Mastra dataset row: one row per dataset Mastra storage holds.
 *
 * @example
 * ```typescript
 * const model = mastraDatasetRowToModel(storageRow);
 * if (model) console.log(model.name, model.version);
 * ```
 */
@uilistmodel("ngx-decaf-list-item", { icon: "ti-database" })
@uimodel("ngx-decaf-crud-form")
@description("Read-only mastra dataset row")
@table("mastra_eval_dataset")
@model()
export class MastraDatasetModel extends BaseModel {
  /** Mastra dataset id (primary key). */
  @pk({ type: String, generated: false })
  @description("Mastra dataset id")
  @uielement("ngx-decaf-crud-field", {
    label: "graph.evals.dataset.datasetId.label",
    readonly: true,
  })
  datasetId!: string;

  /** Dataset name. */
  @column()
  @index()
  @description("Dataset name")
  @uilistprop("name")
  @uielement("ngx-decaf-crud-field", {
    label: "graph.evals.dataset.name.label",
    readonly: true,
  })
  name!: string;

  /** Dataset description. */
  @column()
  @description("Dataset description")
  @uielement("ngx-decaf-crud-field", {
    label: "graph.evals.dataset.description.label",
    readonly: true,
  })
  description?: string;

  /** Dataset metadata. */
  @column()
  @description("Dataset metadata")
  metadata?: Record<string, unknown>;

  /** Input JSON schema. */
  @column()
  @description("Input JSON schema")
  inputSchema?: Record<string, unknown>;

  /** Ground-truth JSON schema. */
  @column()
  @description("Ground-truth JSON schema")
  groundTruthSchema?: Record<string, unknown>;

  /** Request-context JSON schema. */
  @column()
  @description("Request-context JSON schema")
  requestContextSchema?: Record<string, unknown>;

  /** Dataset tags. */
  @column()
  @list(() => String)
  @description("Dataset tags")
  tags?: string[];

  /** Target executor kind the dataset replays against. */
  @column()
  @index()
  @description("Target executor kind the dataset replays against")
  @uilistprop("targetType")
  @uielement("ngx-decaf-crud-field", {
    label: "graph.evals.dataset.targetType.label",
    readonly: true,
  })
  targetType?: string;

  /** Target executor ids the dataset replays against. */
  @column()
  @list(() => String)
  @description("Target executor ids the dataset replays against")
  targetIds?: string[];

  /** Scorer ids attached to the dataset. */
  @column()
  @list(() => String)
  @description("Scorer ids attached to the dataset")
  scorerIds?: string[];

  /** Owning organization scope. */
  @column()
  @index()
  @description("Owning organization scope")
  organizationId?: string;

  /** Owning project scope. */
  @column()
  @index()
  @description("Owning project scope")
  projectId?: string;

  /** Recurring-problem fingerprint. */
  @column()
  @description("Recurring-problem fingerprint")
  candidateKey?: string;

  /** Incident identifier. */
  @column()
  @description("Incident identifier")
  candidateId?: string;

  /** Dataset version. */
  @column()
  @required()
  @type(Number)
  @index()
  @description("Dataset version")
  @uilistprop("version")
  @uielement("ngx-decaf-crud-field", {
    label: "graph.evals.dataset.version.label",
    readonly: true,
  })
  version!: number;

  /** Dataset creation timestamp. */
  @date()
  @column()
  @description("Dataset creation timestamp")
  override createdAt!: Date;

  /** Dataset last-update timestamp. */
  @date()
  @column()
  @description("Dataset last-update timestamp")
  override updatedAt!: Date;

  constructor(arg?: Partial<MastraDatasetModel>) {
    super(arg);
  }
}

/**
 * Read-only Mastra dataset item row: one row per item at a dataset version.
 */
@uilistmodel("ngx-decaf-list-item", { icon: "ti-list" })
@uimodel("ngx-decaf-crud-form")
@description("Read-only mastra dataset item row")
@table("mastra_eval_dataset_item")
@model()
export class MastraDatasetItemModel extends BaseModel {
  /** Mastra dataset item id (primary key). */
  @pk({ type: String, generated: false })
  @description("Mastra dataset item id")
  @uielement("ngx-decaf-crud-field", {
    label: "graph.evals.datasetItem.itemId.label",
    readonly: true,
  })
  itemId!: string;

  /** Parent dataset id. */
  @column()
  @required()
  @index()
  @description("Parent dataset id")
  @uilistprop("datasetId")
  @uielement("ngx-decaf-crud-field", {
    label: "graph.evals.datasetItem.datasetId.label",
    readonly: true,
  })
  datasetId!: string;

  /** Dataset version the item was read from. */
  @column()
  @required()
  @type(Number)
  @description("Dataset version the item was read from")
  @uilistprop("datasetVersion")
  @uielement("ngx-decaf-crud-field", {
    label: "graph.evals.datasetItem.datasetVersion.label",
    readonly: true,
  })
  datasetVersion!: number;

  /** Caller-defined dataset-local logical identity. */
  @column()
  @description("Caller-defined dataset-local logical identity")
  @uielement("ngx-decaf-crud-field", {
    label: "graph.evals.datasetItem.externalId.label",
    readonly: true,
  })
  externalId?: string;

  /** JSON-safe eval input. */
  @column()
  @description("JSON-safe eval input")
  input?: unknown;

  /** JSON-safe ground truth. */
  @column()
  @description("JSON-safe ground truth")
  groundTruth?: unknown;

  /** JSON-safe expected trajectory. */
  @column()
  @description("JSON-safe expected trajectory")
  expectedTrajectory?: unknown;

  /** Static tool mocks authored on the item. */
  @column()
  @description("Static tool mocks authored on the item")
  toolMocks?: Record<string, unknown>[];

  /** Handling for tool calls not declared in `toolMocks`. */
  @column()
  @description("Handling for tool calls not declared in toolMocks")
  unmockedToolPolicy?: string;

  /** Item-level scorer ids. */
  @column()
  @list(() => String)
  @description("Item-level scorer ids")
  scorerIds?: string[];

  /** JSON-safe per-item request context. */
  @column()
  @description("JSON-safe per-item request context")
  requestContext?: Record<string, unknown>;

  /** Item metadata. */
  @column()
  @description("Item metadata")
  metadata?: Record<string, unknown>;

  /** Item source descriptor. */
  @column()
  @description("Item source descriptor")
  source?: Record<string, unknown>;

  /** Owning organization scope. */
  @column()
  @index()
  @description("Owning organization scope")
  organizationId?: string;

  /** Owning project scope. */
  @column()
  @index()
  @description("Owning project scope")
  projectId?: string;

  /** Item creation timestamp. */
  @date()
  @column()
  @description("Item creation timestamp")
  override createdAt!: Date;

  /** Item last-update timestamp. */
  @date()
  @column()
  @description("Item last-update timestamp")
  override updatedAt!: Date;

  constructor(arg?: Partial<MastraDatasetItemModel>) {
    super(arg);
  }
}

/**
 * Read-only Mastra dataset version row.
 */
@uilistmodel("ngx-decaf-list-item", { icon: "ti-versions" })
@uimodel("ngx-decaf-crud-form")
@description("Read-only mastra dataset version row")
@table("mastra_eval_dataset_version")
@model()
export class MastraDatasetVersionModel extends BaseModel {
  /** Mastra dataset version row id (primary key). */
  @pk({ type: String, generated: false })
  @description("Mastra dataset version row id")
  @uielement("ngx-decaf-crud-field", {
    label: "graph.evals.datasetVersion.versionId.label",
    readonly: true,
  })
  versionId!: string;

  /** Parent dataset id. */
  @column()
  @required()
  @index()
  @description("Parent dataset id")
  @uilistprop("datasetId")
  @uielement("ngx-decaf-crud-field", {
    label: "graph.evals.datasetVersion.datasetId.label",
    readonly: true,
  })
  datasetId!: string;

  /** Dataset version number. */
  @column()
  @required()
  @type(Number)
  @description("Dataset version number")
  @uilistprop("version")
  @uielement("ngx-decaf-crud-field", {
    label: "graph.evals.datasetVersion.version.label",
    readonly: true,
  })
  version!: number;

  /** Version creation timestamp. */
  @date()
  @column()
  @required()
  @description("Version creation timestamp")
  override createdAt!: Date;

  constructor(arg?: Partial<MastraDatasetVersionModel>) {
    super(arg);
  }
}

/** Union of the read-only dataset model projections. */
export type MastraDatasetReadModel =
  | MastraDatasetModel
  | MastraDatasetItemModel
  | MastraDatasetVersionModel;

/** Raw Mastra storage dataset row projected by {@link mastraDatasetRowToModel}. */
export interface MastraStorageDatasetRow {
  /** Dataset id. */
  id?: unknown;
  /** Dataset name. */
  name?: unknown;
  /** Dataset description. */
  description?: unknown;
  /** Dataset metadata. */
  metadata?: unknown;
  /** Input JSON schema. */
  inputSchema?: unknown;
  /** Ground-truth JSON schema. */
  groundTruthSchema?: unknown;
  /** Request-context JSON schema. */
  requestContextSchema?: unknown;
  /** Dataset tags. */
  tags?: unknown;
  /** Target executor kind. */
  targetType?: unknown;
  /** Target executor ids. */
  targetIds?: unknown;
  /** Scorer ids. */
  scorerIds?: unknown;
  /** Owning organization scope. */
  organizationId?: unknown;
  /** Owning project scope. */
  projectId?: unknown;
  /** Recurring-problem fingerprint. */
  candidateKey?: unknown;
  /** Incident identifier. */
  candidateId?: unknown;
  /** Dataset version. */
  version?: unknown;
  /** Creation timestamp. */
  createdAt?: unknown;
  /** Last-update timestamp. */
  updatedAt?: unknown;
}

/** Raw Mastra storage dataset-item row projected by {@link mastraDatasetItemRowToModel}. */
export interface MastraStorageDatasetItemRow {
  /** Item id. */
  id?: unknown;
  /** Parent dataset id. */
  datasetId?: unknown;
  /** Dataset version the item belongs to. */
  datasetVersion?: unknown;
  /** Dataset-local logical identity. */
  externalId?: unknown;
  /** Eval input. */
  input?: unknown;
  /** Ground truth. */
  groundTruth?: unknown;
  /** Expected trajectory. */
  expectedTrajectory?: unknown;
  /** Static tool mocks. */
  toolMocks?: unknown;
  /** Policy for unmocked tool calls. */
  unmockedToolPolicy?: unknown;
  /** Item-level scorer ids. */
  scorerIds?: unknown;
  /** Per-item request context. */
  requestContext?: unknown;
  /** Item metadata. */
  metadata?: unknown;
  /** Item source descriptor. */
  source?: unknown;
  /** Owning organization scope. */
  organizationId?: unknown;
  /** Owning project scope. */
  projectId?: unknown;
  /** Creation timestamp. */
  createdAt?: unknown;
  /** Last-update timestamp. */
  updatedAt?: unknown;
}

/** Raw Mastra storage dataset-version row projected by {@link mastraDatasetVersionRowToModel}. */
export interface MastraStorageDatasetVersionRow {
  /** Version row id. */
  id?: unknown;
  /** Parent dataset id. */
  datasetId?: unknown;
  /** Dataset version number. */
  version?: unknown;
  /** Creation timestamp. */
  createdAt?: unknown;
}

/**
 * Projects a raw Mastra dataset row onto {@link MastraDatasetModel}.
 *
 * @param row - The storage row to project.
 * @returns The model, or `undefined` when required fields are missing.
 */
export function mastraDatasetRowToModel(
  row: MastraStorageDatasetRow
): MastraDatasetModel | undefined {
  const datasetId = stringOrNull(row.id);
  const name = stringOrNull(row.name);
  const createdAt = toDateOrNull(row.createdAt);
  if (!datasetId || !name || !createdAt) return undefined;
  const updatedAt = toDateOrNull(row.updatedAt) ?? createdAt;
  const version =
    integerOrNull(row.version) ?? MASTRA_DATASET_VERSION_DEFAULT;
  return new MastraDatasetModel({
    datasetId,
    name,
    ...(stringOrNull(row.description)
      ? { description: stringOrNull(row.description) }
      : {}),
    ...(jsonSafeObjectOrNull(row.metadata)
      ? { metadata: jsonSafeObjectOrNull(row.metadata) }
      : {}),
    ...(jsonSafeObjectOrNull(row.inputSchema)
      ? { inputSchema: jsonSafeObjectOrNull(row.inputSchema) }
      : {}),
    ...(jsonSafeObjectOrNull(row.groundTruthSchema)
      ? { groundTruthSchema: jsonSafeObjectOrNull(row.groundTruthSchema) }
      : {}),
    ...(jsonSafeObjectOrNull(row.requestContextSchema)
      ? {
          requestContextSchema: jsonSafeObjectOrNull(row.requestContextSchema),
        }
      : {}),
    ...(stringArrayOrNull(row.tags) ? { tags: stringArrayOrNull(row.tags) } : {}),
    ...(stringOrNull(row.targetType)
      ? { targetType: stringOrNull(row.targetType) }
      : {}),
    ...(stringArrayOrNull(row.targetIds)
      ? { targetIds: stringArrayOrNull(row.targetIds) }
      : {}),
    ...(stringArrayOrNull(row.scorerIds)
      ? { scorerIds: stringArrayOrNull(row.scorerIds) }
      : {}),
    ...(stringOrNull(row.organizationId)
      ? { organizationId: stringOrNull(row.organizationId) }
      : {}),
    ...(stringOrNull(row.projectId)
      ? { projectId: stringOrNull(row.projectId) }
      : {}),
    ...(stringOrNull(row.candidateKey)
      ? { candidateKey: stringOrNull(row.candidateKey) }
      : {}),
    ...(stringOrNull(row.candidateId)
      ? { candidateId: stringOrNull(row.candidateId) }
      : {}),
    version,
    createdAt,
    updatedAt,
  });
}

/**
 * Projects a raw Mastra dataset-item row onto {@link MastraDatasetItemModel}.
 *
 * @param row - The storage row to project.
 * @returns The model, or `undefined` when required fields are missing.
 */
export function mastraDatasetItemRowToModel(
  row: MastraStorageDatasetItemRow
): MastraDatasetItemModel | undefined {
  const itemId = stringOrNull(row.id);
  const datasetId = stringOrNull(row.datasetId);
  const createdAt = toDateOrNull(row.createdAt);
  if (!itemId || !datasetId || !createdAt) return undefined;
  const updatedAt = toDateOrNull(row.updatedAt) ?? createdAt;
  const datasetVersion =
    integerOrNull(row.datasetVersion) ?? MASTRA_DATASET_VERSION_DEFAULT;
  const toolMocks = jsonSafeObjectArrayOrNull(row.toolMocks);
  const requestContext = jsonSafeObjectOrNull(row.requestContext);
  const metadata = jsonSafeObjectOrNull(row.metadata);
  const source = jsonSafeObjectOrNull(row.source);
  return new MastraDatasetItemModel({
    itemId,
    datasetId,
    datasetVersion,
    ...(stringOrNull(row.externalId)
      ? { externalId: stringOrNull(row.externalId) }
      : {}),
    ...(jsonSafeValueOrNull(row.input) !== undefined
      ? { input: jsonSafeValueOrNull(row.input) }
      : {}),
    ...(jsonSafeValueOrNull(row.groundTruth) !== undefined
      ? { groundTruth: jsonSafeValueOrNull(row.groundTruth) }
      : {}),
    ...(jsonSafeValueOrNull(row.expectedTrajectory) !== undefined
      ? { expectedTrajectory: jsonSafeValueOrNull(row.expectedTrajectory) }
      : {}),
    ...(toolMocks ? { toolMocks } : {}),
    ...(stringOrNull(row.unmockedToolPolicy)
      ? { unmockedToolPolicy: stringOrNull(row.unmockedToolPolicy) }
      : {}),
    ...(stringArrayOrNull(row.scorerIds)
      ? { scorerIds: stringArrayOrNull(row.scorerIds) }
      : {}),
    ...(requestContext ? { requestContext } : {}),
    ...(metadata ? { metadata } : {}),
    ...(source ? { source } : {}),
    ...(stringOrNull(row.organizationId)
      ? { organizationId: stringOrNull(row.organizationId) }
      : {}),
    ...(stringOrNull(row.projectId)
      ? { projectId: stringOrNull(row.projectId) }
      : {}),
    createdAt,
    updatedAt,
  });
}

/**
 * Projects a raw Mastra dataset-version row onto
 * {@link MastraDatasetVersionModel}.
 *
 * @param row - The storage row to project.
 * @returns The model, or `undefined` when required fields are missing.
 */
export function mastraDatasetVersionRowToModel(
  row: MastraStorageDatasetVersionRow
): MastraDatasetVersionModel | undefined {
  const versionId = stringOrNull(row.id);
  const datasetId = stringOrNull(row.datasetId);
  const createdAt = toDateOrNull(row.createdAt);
  const version = integerOrNull(row.version);
  if (!versionId || !datasetId || !createdAt || version === undefined) {
    return undefined;
  }
  return new MastraDatasetVersionModel({
    versionId,
    datasetId,
    version,
    createdAt,
  });
}
