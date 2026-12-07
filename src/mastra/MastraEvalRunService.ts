/**
 * @module as-graph/mastra/MastraEvalRunService
 * @summary Facade over Mastra's eval datasets/experiments runtime.
 * @description Projects Mastra dataset, dataset-item, dataset-version,
 * experiment, and result rows onto JSON-safe Decaf models, and forwards CRUD and
 * experiment lifecycle calls to the bound Mastra datasets manager. Every input
 * is JSON-sanitised and scoped by organization/project; an unbound runtime fails
 * closed with `GRAPH_MASTRA_EXECUTION_SERVICE_UNAVAILABLE`.
 */
import { Logging, type Logger } from "@decaf-ts/logging";

import { GraphExecutionError } from "../engine/errors/GraphExecutionError";
import { GraphInputError } from "../engine/errors/GraphInputError";
import {
  cloneGraphJsonValue,
  isGraphJsonSafeValue,
  type GraphJsonValue,
} from "../shared/graph/document/GraphJsonValue";
import {
  MastraDatasetItemModel,
  MastraDatasetModel,
  MastraDatasetVersionModel,
  mastraDatasetItemRowToModel,
  mastraDatasetRowToModel,
  mastraDatasetVersionRowToModel,
  type MastraStorageDatasetItemRow,
  type MastraStorageDatasetRow,
  type MastraStorageDatasetVersionRow,
} from "./MastraDatasetModels";
import {
  MastraEvalExperimentModel,
  MastraEvalResultModel,
  mastraExperimentResultRowToModel,
  mastraExperimentRowToModel,
  type MastraStorageExperimentResultRow,
  type MastraStorageExperimentRow,
} from "./MastraEvalModels";

const GRAPH_MASTRA_EVAL_RUN_UNAVAILABLE =
  "GRAPH_MASTRA_EXECUTION_SERVICE_UNAVAILABLE";

/** Organization/project scope applied to eval-run operations. */
export interface MastraEvalRunScope {
  /** Owning organization scope. */
  organizationId?: string;
  /** Owning project scope. */
  projectId?: string;
}

/** Pagination metadata returned with list operations. */
export interface MastraPaginationInfo {
  /** Total matching rows. */
  total: number;
  /** Current page number. */
  page: number;
  /** Page size, or `false` when unpaginated. */
  perPage: number | false;
  /** Whether more pages remain. */
  hasMore: boolean;
}

/** A page of dataset projections. */
export interface MastraDatasetPage {
  /** The dataset projections. */
  datasets: MastraDatasetModel[];
  /** Pagination metadata. */
  pagination: MastraPaginationInfo;
}

/** A page of dataset-item projections. */
export interface MastraDatasetItemPage {
  /** The item projections. */
  items: MastraDatasetItemModel[];
  /** Pagination metadata. */
  pagination: MastraPaginationInfo;
}

/** A page of dataset-version projections. */
export interface MastraDatasetVersionPage {
  /** The version projections. */
  versions: MastraDatasetVersionModel[];
  /** Pagination metadata. */
  pagination: MastraPaginationInfo;
}

/** A page of experiment projections. */
export interface MastraEvalRunPage {
  /** The experiment projections. */
  experiments: MastraEvalExperimentModel[];
  /** Pagination metadata. */
  pagination: MastraPaginationInfo;
}

/** A page of experiment-result projections. */
export interface MastraEvalRunResultPage {
  /** The result projections. */
  results: MastraEvalResultModel[];
  /** Pagination metadata. */
  pagination: MastraPaginationInfo;
}

/** Summary returned when a synchronous experiment finishes. */
export interface MastraEvalRunSummary {
  /** Experiment id. */
  experimentId: string;
  /** Terminal status. */
  status: string;
  /** Total items in the experiment. */
  totalItems: number;
  /** Items that succeeded. */
  succeededCount: number;
  /** Items that failed. */
  failedCount: number;
  /** Items skipped. */
  skippedCount: number;
  /** Whether the run completed with errors. */
  completedWithErrors: boolean;
  /** Count of persistence failures, when reported. */
  persistenceFailures?: number;
  /** ISO start time. */
  startedAt?: string;
  /** ISO completion time. */
  completedAt?: string;
}

/** Receipt returned when an experiment is started asynchronously. */
export interface MastraEvalRunAsyncReceipt {
  /** Experiment id. */
  experimentId: string;
  /** Initial status. */
  status: string;
  /** Total items scheduled. */
  totalItems: number;
}

/** Comparison of experiments against a baseline. */
export interface MastraEvalRunComparison {
  /** Baseline experiment id. */
  baselineId: string;
  /** Per-item comparison rows. */
  items: unknown[];
}

/** Input for creating a dataset. */
export interface MastraDatasetCreateInput {
  /** Optional caller-supplied dataset id. */
  id?: string;
  /** Dataset name. */
  name: string;
  /** Dataset description. */
  description?: string;
  /** Dataset metadata. */
  metadata?: Record<string, unknown>;
  /** Input JSON schema. */
  inputSchema?: unknown;
  /** Ground-truth JSON schema. */
  groundTruthSchema?: unknown;
  /** Request-context JSON schema. */
  requestContextSchema?: Record<string, unknown>;
  /** Dataset tags. */
  tags?: string[];
  /** Target executor kind. */
  targetType?: string;
  /** Target executor ids. */
  targetIds?: string[];
  /** Scorer ids. */
  scorerIds?: string[];
  /** Owning organization scope. */
  organizationId?: string;
  /** Owning project scope. */
  projectId?: string;
  /** Recurring-problem fingerprint. */
  candidateKey?: string;
  /** Incident identifier. */
  candidateId?: string;
}

/** Input for updating a dataset. */
export interface MastraDatasetUpdateInput {
  /** Dataset name. */
  name?: string;
  /** Dataset description. */
  description?: string;
  /** Dataset metadata. */
  metadata?: Record<string, unknown>;
  /** Input JSON schema. */
  inputSchema?: unknown;
  /** Ground-truth JSON schema. */
  groundTruthSchema?: unknown;
  /** Request-context JSON schema. */
  requestContextSchema?: Record<string, unknown>;
  /** Dataset tags. */
  tags?: string[];
  /** Target executor kind. */
  targetType?: string;
  /** Target executor ids. */
  targetIds?: string[];
  /** Scorer ids. */
  scorerIds?: string[];
}

/** Input for listing datasets. */
export interface MastraDatasetListInput {
  /** Page number. */
  page?: number;
  /** Page size, or `false` for no pagination. */
  perPage?: number | false;
  /** Scope and dataset filters. */
  filters?: MastraEvalRunScope & {
    candidateKey?: string;
    candidateId?: string;
    targetType?: string;
    targetIds?: string[];
    datasetIds?: string[];
    name?: string;
  };
  /** Sort order descriptor. */
  orderBy?: unknown;
}

/** Input for adding a dataset item. */
export interface MastraDatasetItemInput {
  /** Dataset-local logical identity. */
  externalId?: string;
  /** Eval input. */
  input: unknown;
  /** Ground truth. */
  groundTruth?: unknown;
  /** Expected trajectory. */
  expectedTrajectory?: unknown;
  /** Static tool mocks. */
  toolMocks?: Record<string, unknown>[];
  /** Policy for unmocked tool calls. */
  unmockedToolPolicy?: string;
  /** Item-level scorer ids. */
  scorerIds?: string[];
  /** Per-item request context. */
  requestContext?: Record<string, unknown>;
  /** Item metadata. */
  metadata?: Record<string, unknown>;
  /** Item source descriptor. */
  source?: Record<string, unknown>;
}

/** Input for updating a dataset item. */
export interface MastraDatasetItemUpdateInput {
  /** Eval input. */
  input?: unknown;
  /** Ground truth. */
  groundTruth?: unknown;
  /** Expected trajectory. */
  expectedTrajectory?: unknown;
  /** Static tool mocks. */
  toolMocks?: Record<string, unknown>[];
  /** Policy for unmocked tool calls. */
  unmockedToolPolicy?: string;
  /** Item-level scorer ids. */
  scorerIds?: string[];
  /** Per-item request context. */
  requestContext?: Record<string, unknown>;
  /** Item metadata. */
  metadata?: Record<string, unknown>;
  /** Item source descriptor. */
  source?: Record<string, unknown>;
}

/** Input for listing dataset items. */
export interface MastraDatasetItemListInput {
  /** Dataset version to read. */
  version?: number;
  /** Page number. */
  page?: number;
  /** Page size. */
  perPage?: number;
  /** Free-text search. */
  search?: string;
  /** Sort order descriptor. */
  orderBy?: unknown;
}

/** Target executor selector shared by experiment operations. */
export interface MastraEvalRunTarget {
  /** Target executor kind. */
  targetType?: string;
  /** Target executor id. */
  targetId?: string;
}

/** Arguments passed to the experiment's task function per item. */
export interface MastraEvalRunTaskArgs<I = unknown> {
  /** The item input. */
  input: I;
  /** The item ground truth. */
  groundTruth?: unknown;
  /** The item metadata. */
  metadata?: Record<string, unknown>;
  /** Abort signal for the run. */
  signal?: AbortSignal;
}

/** Input for starting an eval experiment synchronously or asynchronously. */
export interface MastraEvalRunStartInput<I = unknown, O = unknown>
  extends MastraEvalRunTarget {
  /** Per-item task executed by the experiment. */
  task?: (args: MastraEvalRunTaskArgs<I>) => O | Promise<O>;
  /** Scorer definitions applied to results. */
  scorers?: unknown;
  /** Dataset version to run. */
  version?: number;
  /** Maximum concurrent items. */
  maxConcurrency?: number;
  /** Per-item timeout in milliseconds. */
  itemTimeout?: number;
  /** Per-item retry budget. */
  maxRetries?: number;
  /** Policy for unmocked tool calls. */
  unmockedToolPolicy?: string;
  /** Experiment name. */
  name?: string;
  /** Experiment description. */
  description?: string;
  /** Experiment metadata. */
  metadata?: Record<string, unknown>;
  /** Provenance metadata. */
  provenance?: Record<string, unknown>;
  /** Grouping metadata. */
  grouping?: Record<string, unknown>;
  /** Request context. */
  requestContext?: Record<string, unknown>;
  /** Agent version label. */
  agentVersion?: string;
  /** Agent model descriptor. */
  agentModel?: unknown;
  /** Version metadata map. */
  versions?: Record<string, unknown>;
  /** Abort signal for the run. */
  signal?: AbortSignal;
  /** Runs once before the experiment. */
  beforeAll?: (args: { experimentId: string; signal?: AbortSignal }) => void | Promise<void>;
  /** Runs once after the experiment. */
  afterAll?: (args: {
    experimentId: string;
    signal?: AbortSignal;
    summary: MastraEvalRunSummary;
  }) => void | Promise<void>;
  /** Runs before each item. */
  beforeEach?: (args: {
    experimentId: string;
    signal?: AbortSignal;
    item: { id: string; input: I; groundTruth?: unknown };
  }) => void | Promise<void>;
  /** Runs after each item. */
  afterEach?: (args: {
    experimentId: string;
    signal?: AbortSignal;
    item: { id: string; input: I; groundTruth?: unknown };
  }) => void | Promise<void>;
  /** Event callback descriptor. */
  onEvent?: unknown;
  /** Persistence options. */
  persistence?: Record<string, unknown>;
}

/** Input for listing experiments. */
export interface MastraEvalRunListInput extends MastraEvalRunTarget {
  /** Agent version filter. */
  agentVersion?: string;
  /** Status filter. */
  status?: string;
  /** Experiment-set filter. */
  experimentSetId?: string;
  /** Comparison filter. */
  comparisonId?: string;
  /** Variant filter. */
  variantId?: string;
  /** Trial index filter. */
  trialIndex?: number;
  /** Page number. */
  page?: number;
  /** Page size. */
  perPage?: number;
  /** Sort order descriptor. */
  orderBy?: unknown;
}

/** Input for listing experiment results. */
export interface MastraEvalRunResultListInput {
  /** Experiment id whose results are listed. */
  experimentId: string;
  /** Trace id filter. */
  traceId?: string;
  /** Status filter. */
  status?: string;
  /** Tag filter. */
  tags?: string[];
  /** Page number. */
  page?: number;
  /** Page size. */
  perPage?: number;
  /** Sort order descriptor. */
  orderBy?: unknown;
}

/** Input for updating an experiment result. */
export interface MastraEvalRunResultUpdateInput {
  /** Result id to update. */
  resultId: string;
  /** New status. */
  status?: string;
  /** Replacement tags. */
  tags?: string[];
  /** Reviewer comment. */
  comment?: string;
}

/** Input for creating an experiment without starting it. */
export interface MastraEvalRunCreateExperimentInput extends MastraEvalRunTarget {
  /** Optional experiment id. */
  id?: string;
  /** Scorer ids. */
  scorers?: string[];
  /** Experiment name. */
  name?: string;
  /** Experiment description. */
  description?: string;
  /** Experiment metadata. */
  metadata?: Record<string, unknown>;
  /** Provenance metadata. */
  provenance?: Record<string, unknown>;
  /** Grouping metadata. */
  grouping?: Record<string, unknown>;
  /** Dataset version. */
  version?: number;
}

/** Input for running one experiment item. */
export interface MastraEvalRunItemInput {
  /** Experiment id. */
  experimentId: string;
  /** Item id. */
  itemId: string;
  /** Attempt number. */
  attempt?: number;
  /** Per-item request context. */
  requestContext?: Record<string, unknown>;
}

/** Input for submitting an externally produced experiment result. */
export interface MastraEvalRunSubmitResultInput {
  /** Experiment id. */
  experimentId: string;
  /** Item id. */
  itemId: string;
  /** Attempt number. */
  attempt?: number;
  /** The item input. */
  input?: unknown;
  /** The produced output. */
  output?: unknown;
  /** The item ground truth. */
  groundTruth?: unknown;
  /** Error record, when the attempt failed. */
  error?: Record<string, unknown> | null;
  /** Start timestamp. */
  startedAt?: Date;
  /** Completion timestamp. */
  completedAt?: Date;
  /** Trace id. */
  traceId?: string;
  /** Score records. */
  scores?: Record<string, unknown>[];
}

/** Input for comparing experiments. */
export interface MastraEvalRunCompareInput {
  /** Experiment ids to compare. */
  experimentIds: string[];
  /** Baseline experiment id. */
  baselineId?: string;
}

interface MastraDatasetHandleLike {
  getDetails(): Promise<unknown>;
  update(input: Record<string, unknown>): Promise<unknown>;
  addItem(input: Record<string, unknown>): Promise<unknown>;
  addItems(input: { items: Record<string, unknown>[] }): Promise<unknown[]>;
  getItem(args: { itemId: string; version?: number }): Promise<unknown | null>;
  listItems(args?: Record<string, unknown>): Promise<unknown>;
  updateItem(input: Record<string, unknown>): Promise<unknown>;
  deleteItem(args: { itemId: string }): Promise<void>;
  purgeItem(args: { itemId: string }): Promise<void>;
  deleteItems(args: { itemIds: string[] }): Promise<void>;
  listVersions(args?: Record<string, unknown>): Promise<unknown>;
  startExperiment(config: Record<string, unknown>): Promise<unknown>;
  startExperimentAsync(config: Record<string, unknown>): Promise<unknown>;
  createExperiment(args?: Record<string, unknown>): Promise<unknown>;
  runExperimentItem(args: Record<string, unknown>): Promise<unknown>;
  submitExperimentResult(args: Record<string, unknown>): Promise<unknown>;
  finalizeExperiment(args: Record<string, unknown>): Promise<unknown>;
  listExperiments(args?: Record<string, unknown>): Promise<unknown>;
  getExperiment(args: { experimentId: string }): Promise<unknown | null>;
  updateExperiment(args: Record<string, unknown>): Promise<unknown>;
  listExperimentResults(args: Record<string, unknown>): Promise<unknown>;
  updateExperimentResult(input: Record<string, unknown>): Promise<unknown>;
  deleteExperiment(args: { experimentId: string }): Promise<void>;
}

interface MastraDatasetsManagerLike {
  create(input: Record<string, unknown>): Promise<MastraDatasetHandleLike>;
  get(args: { id: string } & MastraEvalRunScope): Promise<MastraDatasetHandleLike>;
  list(args?: Record<string, unknown>): Promise<unknown>;
  delete(args: { id: string } & MastraEvalRunScope): Promise<void>;
  getExperiment(
    args: { experimentId: string } & MastraEvalRunScope
  ): Promise<unknown | null>;
  deleteExperiment(
    args: { experimentId: string } & MastraEvalRunScope
  ): Promise<void>;
  compareExperiments(args: Record<string, unknown>): Promise<unknown>;
}

/** Options accepted by {@link MastraEvalRunService}. */
export interface MastraEvalRunServiceOptions {
  /** The bound Mastra runtime exposing a datasets manager. */
  mastra: unknown;
  /** Optional logger; defaults to the scoped Decaf logger. */
  logger?: Logger;
  /** Scope applied when a call omits one. */
  defaultScope?: MastraEvalRunScope;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function isoOrUndefined(value: unknown): string | undefined {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? undefined : value.toISOString();
  }
  if (typeof value === "string" && value) {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
  }
  return undefined;
}

function paginationOf(value: unknown): MastraPaginationInfo {
  const record = asRecord(value);
  const total = typeof record?.["total"] === "number" ? record["total"] : 0;
  const page = typeof record?.["page"] === "number" ? record["page"] : 0;
  const perPageValue = record?.["perPage"];
  const perPage =
    perPageValue === false || typeof perPageValue === "number"
      ? (perPageValue as number | false)
      : 0;
  const hasMore = record?.["hasMore"] === true;
  return { total, page, perPage, hasMore };
}

function projectDataset(value: unknown): MastraDatasetModel | undefined {
  const record = asRecord(value);
  if (!record) return undefined;
  return mastraDatasetRowToModel(record as MastraStorageDatasetRow);
}

function projectDatasetItem(value: unknown): MastraDatasetItemModel | undefined {
  const record = asRecord(value);
  if (!record) return undefined;
  return mastraDatasetItemRowToModel(record as MastraStorageDatasetItemRow);
}

function projectDatasetVersion(
  value: unknown
): MastraDatasetVersionModel | undefined {
  const record = asRecord(value);
  if (!record) return undefined;
  return mastraDatasetVersionRowToModel(record as MastraStorageDatasetVersionRow);
}

function projectExperiment(
  value: unknown
): MastraEvalExperimentModel | undefined {
  const record = asRecord(value);
  if (!record) return undefined;
  return mastraExperimentRowToModel(record as MastraStorageExperimentRow);
}

function projectExperimentResult(
  value: unknown
): MastraEvalResultModel | undefined {
  const record = asRecord(value);
  if (!record) return undefined;
  return mastraExperimentResultRowToModel(
    record as MastraStorageExperimentResultRow
  );
}

function requireId(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new GraphInputError(`mastra eval ${field} must be a non-empty string`, {
      field,
    });
  }
  return value;
}

function optionalString(value: unknown, field: string): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string" || !value.trim()) {
    throw new GraphInputError(
      `mastra eval ${field} must be a non-empty string when provided`,
      { field }
    );
  }
  return value;
}

function jsonSafe<T>(value: T, field: string): T | undefined {
  if (value === undefined || value === null) return undefined;
  if (!isGraphJsonSafeValue(value)) {
    throw new GraphInputError(
      `mastra eval ${field} must be a JSON-safe value`,
      { field }
    );
  }
  return cloneGraphJsonValue(value as GraphJsonValue) as T;
}

function jsonSafeStringArray(
  value: unknown,
  field: string
): string[] | undefined {
  if (value === undefined || value === null) return undefined;
  if (!Array.isArray(value) || !value.every((entry) => typeof entry === "string")) {
    throw new GraphInputError(
      `mastra eval ${field} must be an array of strings`,
      { field }
    );
  }
  return [...value] as string[];
}

function jsonSafeObjectArray(
  value: unknown,
  field: string
): Record<string, unknown>[] | undefined {
  if (value === undefined || value === null) return undefined;
  if (!Array.isArray(value)) {
    throw new GraphInputError(`mastra eval ${field} must be an array`, { field });
  }
  return value.map((entry, index) => {
    const projected = jsonSafe(entry, `${field}[${index}]`);
    const record = asRecord(projected);
    if (!record) {
      throw new GraphInputError(
        `mastra eval ${field}[${index}] must be a JSON-safe object`,
        { field, index }
      );
    }
    return record;
  });
}

function compact<T extends Record<string, unknown>>(record: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (value !== undefined) out[key] = value;
  }
  return out;
}

/**
 * Facade over Mastra's eval datasets and experiments runtime.
 *
 * Every operation projects Mastra rows onto read-only Decaf models, sanitises
 * inputs to JSON-safe values, and applies organization/project scope. The
 * service fails closed with `GRAPH_MASTRA_EXECUTION_SERVICE_UNAVAILABLE` when
 * no datasets manager is bound.
 *
 * @example
 * ```typescript
 * const service = new MastraEvalRunService({ mastra });
 * const page = await service.listDatasets({ page: 1, perPage: 20 });
 * console.log(page.datasets.map((dataset) => dataset.name));
 * ```
 */
export class MastraEvalRunService {
  private readonly runtime: unknown;
  private readonly logger: Logger;
  private readonly defaultScope: MastraEvalRunScope;

  constructor(options: MastraEvalRunServiceOptions) {
    this.runtime = options.mastra;
    this.logger = options.logger ?? Logging.for("MastraEvalRunService");
    this.defaultScope = options.defaultScope ?? {};
  }

  /** Whether a Mastra datasets manager is bound. */
  get hasRuntime(): boolean {
    return this.datasetsManager() !== undefined;
  }

  private datasetsManager(): MastraDatasetsManagerLike | undefined {
    const runtime = asRecord(this.runtime);
    const datasets = runtime?.["datasets"];
    if (!datasets || typeof datasets !== "object") return undefined;
    return datasets as MastraDatasetsManagerLike;
  }

  private requireManager(): MastraDatasetsManagerLike {
    const manager = this.datasetsManager();
    if (!manager) {
      throw new GraphExecutionError(
        "mastra datasets runtime is not bound; configure the Mastra runtime with storage before running eval datasets",
        GRAPH_MASTRA_EVAL_RUN_UNAVAILABLE,
        { capability: "datasets" }
      );
    }
    return manager;
  }

  private scopeOf(scope?: MastraEvalRunScope): MastraEvalRunScope {
    const organizationId =
      optionalString(scope?.organizationId, "scope.organizationId") ??
      optionalString(this.defaultScope.organizationId, "defaultScope.organizationId");
    const projectId =
      optionalString(scope?.projectId, "scope.projectId") ??
      optionalString(this.defaultScope.projectId, "defaultScope.projectId");
    return compact({ organizationId, projectId });
  }

  private async dataset(
    datasetId: string,
    scope?: MastraEvalRunScope
  ): Promise<MastraDatasetHandleLike> {
    const id = requireId(datasetId, "datasetId");
    return this.requireManager().get({ id, ...this.scopeOf(scope) });
  }

  private datasetCreateInput(input: MastraDatasetCreateInput): Record<string, unknown> {
    const name = requireId(input.name, "name");
    return compact({
      id: optionalString(input.id, "id"),
      name,
      description: optionalString(input.description, "description"),
      metadata: jsonSafe(input.metadata, "metadata"),
      inputSchema: jsonSafe(input.inputSchema, "inputSchema"),
      groundTruthSchema: jsonSafe(input.groundTruthSchema, "groundTruthSchema"),
      requestContextSchema: jsonSafe(
        input.requestContextSchema,
        "requestContextSchema"
      ),
      tags: jsonSafeStringArray(input.tags, "tags"),
      targetType: optionalString(input.targetType, "targetType"),
      targetIds: jsonSafeStringArray(input.targetIds, "targetIds"),
      scorerIds: jsonSafeStringArray(input.scorerIds, "scorerIds"),
      organizationId: optionalString(input.organizationId, "organizationId"),
      projectId: optionalString(input.projectId, "projectId"),
      candidateKey: optionalString(input.candidateKey, "candidateKey"),
      candidateId: optionalString(input.candidateId, "candidateId"),
    });
  }

  private datasetUpdateInput(input: MastraDatasetUpdateInput): Record<string, unknown> {
    return compact({
      name: optionalString(input.name, "name"),
      description: optionalString(input.description, "description"),
      metadata: jsonSafe(input.metadata, "metadata"),
      inputSchema: jsonSafe(input.inputSchema, "inputSchema"),
      groundTruthSchema: jsonSafe(input.groundTruthSchema, "groundTruthSchema"),
      requestContextSchema: jsonSafe(
        input.requestContextSchema,
        "requestContextSchema"
      ),
      tags: jsonSafeStringArray(input.tags, "tags"),
      targetType: optionalString(input.targetType, "targetType"),
      targetIds: jsonSafeStringArray(input.targetIds, "targetIds"),
      scorerIds: jsonSafeStringArray(input.scorerIds, "scorerIds"),
    });
  }

  private itemPayload(input: MastraDatasetItemInput): Record<string, unknown> {
    if (!("input" in input) || input.input === undefined) {
      throw new GraphInputError("mastra eval dataset item requires an input", {
        field: "input",
      });
    }
    return compact({
      externalId: optionalString(input.externalId, "externalId"),
      input: jsonSafe(input.input, "input"),
      groundTruth: jsonSafe(input.groundTruth, "groundTruth"),
      expectedTrajectory: jsonSafe(
        input.expectedTrajectory,
        "expectedTrajectory"
      ),
      toolMocks: jsonSafeObjectArray(input.toolMocks, "toolMocks"),
      unmockedToolPolicy: optionalString(
        input.unmockedToolPolicy,
        "unmockedToolPolicy"
      ),
      scorerIds: jsonSafeStringArray(input.scorerIds, "scorerIds"),
      requestContext: jsonSafe(input.requestContext, "requestContext"),
      metadata: jsonSafe(input.metadata, "metadata"),
      source: jsonSafe(input.source, "source"),
    });
  }

  private itemUpdateInput(
    input: MastraDatasetItemUpdateInput
  ): Record<string, unknown> {
    return compact({
      input: jsonSafe(input.input, "input"),
      groundTruth: jsonSafe(input.groundTruth, "groundTruth"),
      expectedTrajectory: jsonSafe(
        input.expectedTrajectory,
        "expectedTrajectory"
      ),
      toolMocks: jsonSafeObjectArray(input.toolMocks, "toolMocks"),
      unmockedToolPolicy: optionalString(
        input.unmockedToolPolicy,
        "unmockedToolPolicy"
      ),
      scorerIds: jsonSafeStringArray(input.scorerIds, "scorerIds"),
      requestContext: jsonSafe(input.requestContext, "requestContext"),
      metadata: jsonSafe(input.metadata, "metadata"),
      source: jsonSafe(input.source, "source"),
    });
  }

  private experimentStartInput(
    input: MastraEvalRunStartInput
  ): Record<string, unknown> {
    return compact({
      targetType: optionalString(input.targetType, "targetType"),
      targetId: optionalString(input.targetId, "targetId"),
      task: input.task,
      scorers: input.scorers,
      version: input.version,
      maxConcurrency: input.maxConcurrency,
      itemTimeout: input.itemTimeout,
      maxRetries: input.maxRetries,
      unmockedToolPolicy: optionalString(
        input.unmockedToolPolicy,
        "unmockedToolPolicy"
      ),
      name: optionalString(input.name, "name"),
      description: optionalString(input.description, "description"),
      metadata: jsonSafe(input.metadata, "metadata"),
      provenance: jsonSafe(input.provenance, "provenance"),
      grouping: jsonSafe(input.grouping, "grouping"),
      requestContext: jsonSafe(input.requestContext, "requestContext"),
      agentVersion: optionalString(input.agentVersion, "agentVersion"),
      agentModel: input.agentModel,
      versions: jsonSafe(input.versions, "versions"),
      signal: input.signal,
      beforeAll: input.beforeAll,
      afterAll: input.afterAll,
      beforeEach: input.beforeEach,
      afterEach: input.afterEach,
      onEvent: input.onEvent,
      persistence: jsonSafe(input.persistence, "persistence"),
    });
  }

  private runSummaryOf(value: unknown): MastraEvalRunSummary {
    const record = asRecord(value) ?? {};
    const experimentId = requireId(record["experimentId"], "experimentId");
    const summary: MastraEvalRunSummary = {
      experimentId,
      status: typeof record["status"] === "string" ? record["status"] : "unknown",
      totalItems: typeof record["totalItems"] === "number" ? record["totalItems"] : 0,
      succeededCount:
        typeof record["succeededCount"] === "number" ? record["succeededCount"] : 0,
      failedCount:
        typeof record["failedCount"] === "number" ? record["failedCount"] : 0,
      skippedCount:
        typeof record["skippedCount"] === "number" ? record["skippedCount"] : 0,
      completedWithErrors: record["completedWithErrors"] === true,
    };
    if (typeof record["persistenceFailures"] === "number") {
      summary.persistenceFailures = record["persistenceFailures"];
    }
    const startedAt = isoOrUndefined(record["startedAt"]);
    if (startedAt) summary.startedAt = startedAt;
    const completedAt = isoOrUndefined(record["completedAt"]);
    if (completedAt) summary.completedAt = completedAt;
    return summary;
  }

  /**
   * Creates a dataset.
   *
   * @param input - The dataset definition.
   * @returns The projected dataset, or `undefined` when the row cannot be
   *   projected.
   */
  async createDataset(input: MastraDatasetCreateInput): Promise<MastraDatasetModel | undefined> {
    const handle = await this.requireManager().create(this.datasetCreateInput(input));
    return projectDataset(await handle.getDetails());
  }

  /**
   * Loads a dataset by id.
   *
   * @param datasetId - The dataset id.
   * @param scope - Optional organization/project scope.
   * @returns The projected dataset, or `undefined`.
   */
  async getDataset(
    datasetId: string,
    scope?: MastraEvalRunScope
  ): Promise<MastraDatasetModel | undefined> {
    const handle = await this.dataset(datasetId, scope);
    return projectDataset(await handle.getDetails());
  }

  /**
   * Lists datasets with pagination and filters.
   *
   * @param input - Pagination, filters, and sort order.
   * @returns The dataset page.
   */
  async listDatasets(input: MastraDatasetListInput = {}): Promise<MastraDatasetPage> {
    const filters = input.filters ? this.scopeOf(input.filters) : undefined;
    const page = asRecord(
      await this.requireManager().list(
        compact({
          page: input.page,
          perPage: input.perPage,
          orderBy: jsonSafe(input.orderBy, "orderBy"),
          filters: compact({
            ...filters,
            candidateKey: optionalString(input.filters?.candidateKey, "candidateKey"),
            candidateId: optionalString(input.filters?.candidateId, "candidateId"),
            targetType: optionalString(input.filters?.targetType, "targetType"),
            targetIds: jsonSafeStringArray(input.filters?.targetIds, "targetIds"),
            datasetIds: jsonSafeStringArray(input.filters?.datasetIds, "datasetIds"),
            name: optionalString(input.filters?.name, "name"),
          }),
        })
      )
    );
    const datasets: MastraDatasetModel[] = [];
    for (const row of asArray(page?.["datasets"])) {
      const projected = projectDataset(row);
      if (projected) datasets.push(projected);
    }
    return { datasets, pagination: paginationOf(page?.["pagination"]) };
  }

  /**
   * Updates a dataset.
   *
   * @param datasetId - The dataset id.
   * @param input - Fields to update.
   * @param scope - Optional organization/project scope.
   * @returns The updated projection, or `undefined`.
   */
  async updateDataset(
    datasetId: string,
    input: MastraDatasetUpdateInput,
    scope?: MastraEvalRunScope
  ): Promise<MastraDatasetModel | undefined> {
    const handle = await this.dataset(datasetId, scope);
    return projectDataset(await handle.update(this.datasetUpdateInput(input)));
  }

  /**
   * Deletes a dataset.
   *
   * @param datasetId - The dataset id.
   * @param scope - Optional organization/project scope.
   */
  async deleteDataset(
    datasetId: string,
    scope?: MastraEvalRunScope
  ): Promise<void> {
    await this.requireManager().delete({
      id: requireId(datasetId, "datasetId"),
      ...this.scopeOf(scope),
    });
  }

  /**
   * Adds one item to a dataset.
   *
   * @param datasetId - The dataset id.
   * @param input - The item definition.
   * @param scope - Optional organization/project scope.
   * @returns The projected item, or `undefined`.
   */
  async addDatasetItem(
    datasetId: string,
    input: MastraDatasetItemInput,
    scope?: MastraEvalRunScope
  ): Promise<MastraDatasetItemModel | undefined> {
    const handle = await this.dataset(datasetId, scope);
    return projectDatasetItem(await handle.addItem(this.itemPayload(input)));
  }

  /**
   * Adds multiple items to a dataset.
   *
   * @param datasetId - The dataset id.
   * @param inputs - The item definitions.
   * @param scope - Optional organization/project scope.
   * @returns The projected items that could be built.
   */
  async addDatasetItems(
    datasetId: string,
    inputs: MastraDatasetItemInput[],
    scope?: MastraEvalRunScope
  ): Promise<MastraDatasetItemModel[]> {
    const handle = await this.dataset(datasetId, scope);
    const rows = await handle.addItems({ items: inputs.map((entry) => this.itemPayload(entry)) });
    const items: MastraDatasetItemModel[] = [];
    for (const row of rows) {
      const projected = projectDatasetItem(row);
      if (projected) items.push(projected);
    }
    return items;
  }

  /**
   * Loads a dataset item.
   *
   * @param datasetId - The dataset id.
   * @param itemId - The item id.
   * @param args - Optional dataset version to read.
   * @param scope - Optional organization/project scope.
   * @returns The projected item, or `undefined`.
   */
  async getDatasetItem(
    datasetId: string,
    itemId: string,
    args: { version?: number } = {},
    scope?: MastraEvalRunScope
  ): Promise<MastraDatasetItemModel | undefined> {
    const handle = await this.dataset(datasetId, scope);
    const row = await handle.getItem({
      itemId: requireId(itemId, "itemId"),
      version: args.version,
    });
    return row === null ? undefined : projectDatasetItem(row);
  }

  /**
   * Lists a dataset's items.
   *
   * @param datasetId - The dataset id.
   * @param input - Version, pagination, search, and sort order.
   * @param scope - Optional organization/project scope.
   * @returns The item page.
   */
  async listDatasetItems(
    datasetId: string,
    input: MastraDatasetItemListInput = {},
    scope?: MastraEvalRunScope
  ): Promise<MastraDatasetItemPage> {
    const handle = await this.dataset(datasetId, scope);
    const result = await handle.listItems(
      compact({
        version: input.version,
        page: input.page,
        perPage: input.perPage,
        search: optionalString(input.search, "search"),
        orderBy: jsonSafe(input.orderBy, "orderBy"),
      })
    );
    const rows = Array.isArray(result)
      ? result
      : asArray(asRecord(result)?.["items"]);
    const items: MastraDatasetItemModel[] = [];
    for (const row of rows) {
      const projected = projectDatasetItem(row);
      if (projected) items.push(projected);
    }
    return {
      items,
      pagination: paginationOf(Array.isArray(result) ? undefined : asRecord(result)?.["pagination"]),
    };
  }

  /**
   * Updates a dataset item.
   *
   * @param datasetId - The dataset id.
   * @param itemId - The item id.
   * @param input - Fields to update.
   * @param scope - Optional organization/project scope.
   * @returns The updated projection, or `undefined`.
   */
  async updateDatasetItem(
    datasetId: string,
    itemId: string,
    input: MastraDatasetItemUpdateInput,
    scope?: MastraEvalRunScope
  ): Promise<MastraDatasetItemModel | undefined> {
    const handle = await this.dataset(datasetId, scope);
    return projectDatasetItem(
      await handle.updateItem({
        itemId: requireId(itemId, "itemId"),
        ...this.itemUpdateInput(input),
      })
    );
  }

  /**
   * Deletes a dataset item.
   *
   * @param datasetId - The dataset id.
   * @param itemId - The item id.
   * @param scope - Optional organization/project scope.
   */
  async deleteDatasetItem(
    datasetId: string,
    itemId: string,
    scope?: MastraEvalRunScope
  ): Promise<void> {
    const handle = await this.dataset(datasetId, scope);
    await handle.deleteItem({ itemId: requireId(itemId, "itemId") });
  }

  /**
   * Deletes multiple dataset items.
   *
   * @param datasetId - The dataset id.
   * @param itemIds - The item ids to delete.
   * @param scope - Optional organization/project scope.
   */
  async deleteDatasetItems(
    datasetId: string,
    itemIds: string[],
    scope?: MastraEvalRunScope
  ): Promise<void> {
    const handle = await this.dataset(datasetId, scope);
    if (!Array.isArray(itemIds) || itemIds.length === 0) {
      throw new GraphInputError("mastra eval itemIds must be a non-empty array", {
        field: "itemIds",
      });
    }
    await handle.deleteItems({
      itemIds: itemIds.map((id, index) => requireId(id, `itemIds[${index}]`)),
    });
  }

  /**
   * Purges a dataset item.
   *
   * @param datasetId - The dataset id.
   * @param itemId - The item id.
   * @param scope - Optional organization/project scope.
   */
  async purgeDatasetItem(
    datasetId: string,
    itemId: string,
    scope?: MastraEvalRunScope
  ): Promise<void> {
    const handle = await this.dataset(datasetId, scope);
    await handle.purgeItem({ itemId: requireId(itemId, "itemId") });
  }

  /**
   * Lists a dataset's versions.
   *
   * @param datasetId - The dataset id.
   * @param args - Optional pagination.
   * @param scope - Optional organization/project scope.
   * @returns The version page.
   */
  async listDatasetVersions(
    datasetId: string,
    args: { page?: number; perPage?: number } = {},
    scope?: MastraEvalRunScope
  ): Promise<MastraDatasetVersionPage> {
    const handle = await this.dataset(datasetId, scope);
    const page = asRecord(await handle.listVersions(compact(args)));
    const versions: MastraDatasetVersionModel[] = [];
    for (const row of asArray(page?.["versions"])) {
      const projected = projectDatasetVersion(row);
      if (projected) versions.push(projected);
    }
    return { versions, pagination: paginationOf(page?.["pagination"]) };
  }

  /**
   * Runs an experiment to completion.
   *
   * @param datasetId - The dataset to run.
   * @param input - Experiment configuration.
   * @param scope - Optional organization/project scope.
   * @returns The run summary.
   */
  async startExperiment(
    datasetId: string,
    input: MastraEvalRunStartInput,
    scope?: MastraEvalRunScope
  ): Promise<MastraEvalRunSummary> {
    const handle = await this.dataset(datasetId, scope);
    return this.runSummaryOf(await handle.startExperiment(this.experimentStartInput(input)));
  }

  /**
   * Starts an experiment without waiting for completion.
   *
   * @param datasetId - The dataset to run.
   * @param input - Experiment configuration.
   * @param scope - Optional organization/project scope.
   * @returns The async receipt.
   */
  async startExperimentAsync(
    datasetId: string,
    input: MastraEvalRunStartInput,
    scope?: MastraEvalRunScope
  ): Promise<MastraEvalRunAsyncReceipt> {
    const handle = await this.dataset(datasetId, scope);
    const record = asRecord(
      await handle.startExperimentAsync(this.experimentStartInput(input))
    ) ?? {};
    return {
      experimentId: requireId(record["experimentId"], "experimentId"),
      status: typeof record["status"] === "string" ? record["status"] : "pending",
      totalItems: typeof record["totalItems"] === "number" ? record["totalItems"] : 0,
    };
  }

  /**
   * Creates an experiment without starting it.
   *
   * @param datasetId - The dataset to attach the experiment to.
   * @param input - Experiment definition.
   * @param scope - Optional organization/project scope.
   * @returns The pending experiment receipt.
   */
  async createExperiment(
    datasetId: string,
    input: MastraEvalRunCreateExperimentInput = {},
    scope?: MastraEvalRunScope
  ): Promise<MastraEvalRunAsyncReceipt> {
    const handle = await this.dataset(datasetId, scope);
    const record = asRecord(
      await handle.createExperiment(
        compact({
          id: optionalString(input.id, "id"),
          targetType: optionalString(input.targetType, "targetType"),
          targetId: optionalString(input.targetId, "targetId"),
          scorers: jsonSafeStringArray(input.scorers, "scorers"),
          name: optionalString(input.name, "name"),
          description: optionalString(input.description, "description"),
          metadata: jsonSafe(input.metadata, "metadata"),
          provenance: jsonSafe(input.provenance, "provenance"),
          grouping: jsonSafe(input.grouping, "grouping"),
          version: input.version,
        })
      )
    ) ?? {};
    return {
      experimentId: requireId(record["experimentId"], "experimentId"),
      status: typeof record["status"] === "string" ? record["status"] : "pending",
      totalItems: typeof record["totalItems"] === "number" ? record["totalItems"] : 0,
    };
  }

  /**
   * Runs one item inside an experiment.
   *
   * @param datasetId - The dataset id.
   * @param input - Experiment and item identifiers.
   * @param scope - Optional organization/project scope.
   * @returns The projected result, or `undefined`.
   */
  async runExperimentItem(
    datasetId: string,
    input: MastraEvalRunItemInput,
    scope?: MastraEvalRunScope
  ): Promise<MastraEvalResultModel | undefined> {
    const handle = await this.dataset(datasetId, scope);
    const record = asRecord(
      await handle.runExperimentItem(
        compact({
          experimentId: requireId(input.experimentId, "experimentId"),
          itemId: requireId(input.itemId, "itemId"),
          attempt: input.attempt,
          requestContext: jsonSafe(input.requestContext, "requestContext"),
        })
      )
    );
    return projectExperimentResult(record?.["result"]);
  }

  /**
   * Submits an externally produced experiment result.
   *
   * @param datasetId - The dataset id.
   * @param input - Result payload.
   * @param scope - Optional organization/project scope.
   * @returns The projected result, or `undefined`.
   */
  async submitExperimentResult(
    datasetId: string,
    input: MastraEvalRunSubmitResultInput,
    scope?: MastraEvalRunScope
  ): Promise<MastraEvalResultModel | undefined> {
    const handle = await this.dataset(datasetId, scope);
    return projectExperimentResult(
      await handle.submitExperimentResult(
        compact({
          experimentId: requireId(input.experimentId, "experimentId"),
          itemId: requireId(input.itemId, "itemId"),
          attempt: input.attempt,
          input: jsonSafe(input.input, "input"),
          output: jsonSafe(input.output, "output"),
          groundTruth: jsonSafe(input.groundTruth, "groundTruth"),
          error: jsonSafe(input.error, "error"),
          startedAt: input.startedAt,
          completedAt: input.completedAt,
          traceId: optionalString(input.traceId, "traceId"),
          scores: jsonSafeObjectArray(input.scores, "scores"),
        })
      )
    );
  }

  /**
   * Finalizes an experiment.
   *
   * @param datasetId - The dataset id.
   * @param experimentId - The experiment id.
   * @param scope - Optional organization/project scope.
   * @returns The finalized experiment projection, or `undefined`.
   */
  async finalizeExperiment(
    datasetId: string,
    experimentId: string,
    scope?: MastraEvalRunScope
  ): Promise<MastraEvalExperimentModel | undefined> {
    const handle = await this.dataset(datasetId, scope);
    return projectExperiment(
      await handle.finalizeExperiment({
        experimentId: requireId(experimentId, "experimentId"),
      })
    );
  }

  /**
   * Lists a dataset's experiments.
   *
   * @param datasetId - The dataset id.
   * @param input - Filters, pagination, and sort order.
   * @param scope - Optional organization/project scope.
   * @returns The experiment page.
   */
  async listExperiments(
    datasetId: string,
    input: MastraEvalRunListInput = {},
    scope?: MastraEvalRunScope
  ): Promise<MastraEvalRunPage> {
    const handle = await this.dataset(datasetId, scope);
    const page = asRecord(
      await handle.listExperiments(
        compact({
          targetType: optionalString(input.targetType, "targetType"),
          targetId: optionalString(input.targetId, "targetId"),
          agentVersion: optionalString(input.agentVersion, "agentVersion"),
          status: optionalString(input.status, "status"),
          experimentSetId: optionalString(input.experimentSetId, "experimentSetId"),
          comparisonId: optionalString(input.comparisonId, "comparisonId"),
          variantId: optionalString(input.variantId, "variantId"),
          trialIndex: input.trialIndex,
          filters: this.scopeOf(scope),
          page: input.page,
          perPage: input.perPage,
          orderBy: jsonSafe(input.orderBy, "orderBy"),
        })
      )
    );
    const experiments: MastraEvalExperimentModel[] = [];
    for (const row of asArray(page?.["experiments"])) {
      const projected = projectExperiment(row);
      if (projected) experiments.push(projected);
    }
    return { experiments, pagination: paginationOf(page?.["pagination"]) };
  }

  /**
   * Loads an experiment by id.
   *
   * @param datasetId - The dataset id.
   * @param experimentId - The experiment id.
   * @param scope - Optional organization/project scope.
   * @returns The experiment projection, or `undefined`.
   */
  async getExperiment(
    datasetId: string,
    experimentId: string,
    scope?: MastraEvalRunScope
  ): Promise<MastraEvalExperimentModel | undefined> {
    const handle = await this.dataset(datasetId, scope);
    const row = await handle.getExperiment({
      experimentId: requireId(experimentId, "experimentId"),
    });
    return row === null ? undefined : projectExperiment(row);
  }

  /**
   * Updates an experiment's descriptive fields.
   *
   * @param datasetId - The dataset id.
   * @param experimentId - The experiment id.
   * @param input - Name, description, and metadata updates.
   * @param scope - Optional organization/project scope.
   * @returns The updated projection, or `undefined`.
   */
  async updateExperiment(
    datasetId: string,
    experimentId: string,
    input: { name?: string; description?: string; metadata?: Record<string, unknown> },
    scope?: MastraEvalRunScope
  ): Promise<MastraEvalExperimentModel | undefined> {
    const handle = await this.dataset(datasetId, scope);
    return projectExperiment(
      await handle.updateExperiment(
        compact({
          experimentId: requireId(experimentId, "experimentId"),
          name: optionalString(input.name, "name"),
          description: optionalString(input.description, "description"),
          metadata: jsonSafe(input.metadata, "metadata"),
        })
      )
    );
  }

  /**
   * Lists an experiment's results.
   *
   * @param datasetId - The dataset id.
   * @param input - Result filters, pagination, and sort order.
   * @param scope - Optional organization/project scope.
   * @returns The result page.
   */
  async listExperimentResults(
    datasetId: string,
    input: MastraEvalRunResultListInput,
    scope?: MastraEvalRunScope
  ): Promise<MastraEvalRunResultPage> {
    const handle = await this.dataset(datasetId, scope);
    const page = asRecord(
      await handle.listExperimentResults(
        compact({
          experimentId: requireId(input.experimentId, "experimentId"),
          traceId: optionalString(input.traceId, "traceId"),
          status: optionalString(input.status, "status"),
          tags: jsonSafeStringArray(input.tags, "tags"),
          filters: this.scopeOf(scope),
          page: input.page,
          perPage: input.perPage,
          orderBy: jsonSafe(input.orderBy, "orderBy"),
        })
      )
    );
    const results: MastraEvalResultModel[] = [];
    for (const row of asArray(page?.["results"])) {
      const projected = projectExperimentResult(row);
      if (projected) results.push(projected);
    }
    return { results, pagination: paginationOf(page?.["pagination"]) };
  }

  /**
   * Updates an experiment result.
   *
   * @param datasetId - The dataset id.
   * @param experimentId - The experiment id.
   * @param input - Result id and fields to update.
   * @param scope - Optional organization/project scope.
   * @returns The updated projection, or `undefined`.
   */
  async updateExperimentResult(
    datasetId: string,
    experimentId: string,
    input: MastraEvalRunResultUpdateInput,
    scope?: MastraEvalRunScope
  ): Promise<MastraEvalResultModel | undefined> {
    const handle = await this.dataset(datasetId, scope);
    return projectExperimentResult(
      await handle.updateExperimentResult(
        compact({
          id: requireId(input.resultId, "resultId"),
          experimentId: requireId(experimentId, "experimentId"),
          status: optionalString(input.status, "status"),
          tags: jsonSafeStringArray(input.tags, "tags"),
          comment: optionalString(input.comment, "comment"),
        })
      )
    );
  }

  /**
   * Deletes an experiment.
   *
   * @param datasetId - The dataset id.
   * @param experimentId - The experiment id.
   * @param scope - Optional organization/project scope.
   */
  async deleteExperiment(
    datasetId: string,
    experimentId: string,
    scope?: MastraEvalRunScope
  ): Promise<void> {
    const handle = await this.dataset(datasetId, scope);
    await handle.deleteExperiment({
      experimentId: requireId(experimentId, "experimentId"),
    });
  }

  /**
   * Compares experiments against a baseline.
   *
   * @param input - Experiment ids and optional baseline id.
   * @param scope - Optional organization/project scope.
   * @returns The comparison rows.
   */
  async compareExperiments(
    input: MastraEvalRunCompareInput,
    scope?: MastraEvalRunScope
  ): Promise<MastraEvalRunComparison> {
    const experimentIds = jsonSafeStringArray(input.experimentIds, "experimentIds");
    if (!experimentIds || experimentIds.length === 0) {
      throw new GraphInputError(
        "mastra eval experimentIds must be a non-empty array",
        { field: "experimentIds" }
      );
    }
    const record = asRecord(
      await this.requireManager().compareExperiments({
        experimentIds,
        baselineId: optionalString(input.baselineId, "baselineId"),
        ...this.scopeOf(scope),
      })
    ) ?? {};
    return {
      baselineId: requireId(record["baselineId"], "baselineId"),
      items: asArray(record["items"]).map((item) => jsonSafe(item, "items")),
    };
  }
}
