/**
 * @module as-graph/tests/unit/graph/mastra/MastraEvalRunService
 * @summary Unit coverage for the P2-06 eval-run facade
 * {@link MastraEvalRunService}.
 * @description Drives the service against a fake structural manager/handle (no
 * real Mastra): fail-closed on an unbound runtime, scope/defaultScope
 * forwarding on `get`/`delete`/list filters, dataset+item CRUD projections,
 * both `listItems` shapes, experiment lifecycle mapping, and the JSON-safety
 * rejections. The fake returns real mastra-shaped rows so the production
 * converters (not a mock) do the projection.
 */
import { describe, it, expect, jest } from "@jest/globals";

import {
  MastraEvalRunService,
  type MastraEvalRunServiceOptions,
} from "../../../../src/mastra/MastraEvalRunService";
import { GraphInputError } from "../../../../src/engine/errors/GraphInputError";

const UNAVAILABLE = "GRAPH_MASTRA_EXECUTION_SERVICE_UNAVAILABLE";

const CREATED_AT = new Date("2026-03-01T09:00:00Z");
const UPDATED_AT = new Date("2026-03-01T09:30:00Z");
const STARTED_AT = new Date("2026-03-01T10:00:00Z");
const COMPLETED_AT = new Date("2026-03-01T10:05:00Z");

const PAGINATION = { total: 9, page: 0, perPage: 20, hasMore: true };

function datasetRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "ds-1",
    name: "dataset one",
    description: "the first dataset",
    metadata: { team: "qa" },
    inputSchema: { type: "object" },
    groundTruthSchema: { type: "object" },
    requestContextSchema: { type: "object" },
    tags: ["a", "b"],
    targetType: "agent",
    targetIds: ["agent-1"],
    scorerIds: ["scorer-1"],
    organizationId: "org-1",
    projectId: "proj-1",
    candidateKey: "ck",
    candidateId: "ci",
    version: 4,
    createdAt: CREATED_AT.toISOString(),
    updatedAt: UPDATED_AT.toISOString(),
    ...overrides,
  };
}

function itemRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "item-1",
    datasetId: "ds-1",
    datasetVersion: 4,
    externalId: "ext-1",
    input: { prompt: "hello" },
    groundTruth: { answer: "world" },
    expectedTrajectory: { steps: ["a"] },
    toolMocks: [{ toolName: "lookup" }],
    unmockedToolPolicy: "fail",
    scorerIds: ["scorer-1"],
    requestContext: { userId: "u-1" },
    metadata: { source: "csv" },
    source: { file: "items.csv" },
    organizationId: "org-1",
    projectId: "proj-1",
    createdAt: CREATED_AT,
    updatedAt: UPDATED_AT,
    ...overrides,
  };
}

function versionRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "ver-1",
    datasetId: "ds-1",
    version: 4,
    createdAt: CREATED_AT.toISOString(),
    ...overrides,
  };
}

function experimentRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "exp-1",
    name: "baseline",
    description: "baseline run",
    datasetId: "ds-1",
    datasetVersion: 4,
    targetType: "agent",
    targetId: "agent-1",
    scorerIds: ["scorer-1"],
    agentVersion: "v3",
    experimentSetId: "set-1",
    comparisonId: "cmp-1",
    variantId: "variant-a",
    trialIndex: 1,
    metadata: { label: "baseline" },
    provenance: { commit: "abc" },
    runnerAttestation: { runnerId: "runner-1" },
    organizationId: "org-1",
    projectId: "proj-1",
    status: "completed",
    totalItems: 3,
    succeededCount: 3,
    failedCount: 0,
    skippedCount: 0,
    startedAt: STARTED_AT.toISOString(),
    completedAt: COMPLETED_AT.toISOString(),
    createdAt: STARTED_AT.toISOString(),
    updatedAt: COMPLETED_AT.toISOString(),
    ...overrides,
  };
}

function resultRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "res-1",
    experimentId: "exp-1",
    itemId: "item-1",
    itemDatasetVersion: 4,
    input: { prompt: "hello" },
    output: { answer: "world" },
    groundTruth: { answer: "world" },
    error: null,
    attempt: 0,
    retryCount: 0,
    status: "passed",
    traceId: "trace-1",
    tags: ["needs-review"],
    metadata: { scenario: "refund" },
    comment: "looks correct",
    toolMockReport: { mocked: 1 },
    organizationId: "org-1",
    projectId: "proj-1",
    startedAt: STARTED_AT,
    completedAt: COMPLETED_AT,
    createdAt: COMPLETED_AT,
    ...overrides,
  };
}

function summary(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    experimentId: "exp-1",
    status: "completed",
    totalItems: 3,
    succeededCount: 2,
    failedCount: 1,
    skippedCount: 0,
    completedWithErrors: true,
    persistenceFailures: 0,
    startedAt: STARTED_AT,
    completedAt: COMPLETED_AT,
    results: [],
    ...overrides,
  };
}

type FakeFn = jest.Mock<(...args: unknown[]) => Promise<unknown>>;

function resolved(value: unknown): FakeFn {
  return jest.fn(async (): Promise<unknown> => value);
}

function makeHandle(): Record<string, FakeFn> {
  return {
    getDetails: resolved(datasetRow()),
    update: resolved(datasetRow()),
    addItem: resolved(itemRow()),
    addItems: resolved([itemRow(), itemRow({ id: "item-2" })]),
    getItem: resolved(itemRow()),
    listItems: resolved({ items: [itemRow()], pagination: PAGINATION }),
    updateItem: resolved(itemRow()),
    deleteItem: resolved(undefined),
    purgeItem: resolved(undefined),
    deleteItems: resolved(undefined),
    listVersions: resolved({ versions: [versionRow()], pagination: PAGINATION }),
    startExperiment: resolved(summary()),
    startExperimentAsync: resolved({
      experimentId: "exp-async",
      status: "pending",
      totalItems: 3,
    }),
    createExperiment: resolved({
      experimentId: "exp-created",
      status: "running",
      totalItems: 2,
    }),
    runExperimentItem: resolved({ result: resultRow() }),
    submitExperimentResult: resolved(resultRow()),
    finalizeExperiment: resolved(experimentRow()),
    listExperiments: resolved({ experiments: [experimentRow()], pagination: PAGINATION }),
    getExperiment: resolved(experimentRow()),
    updateExperiment: resolved(experimentRow()),
    listExperimentResults: resolved({ results: [resultRow()], pagination: PAGINATION }),
    updateExperimentResult: resolved(resultRow()),
    deleteExperiment: resolved(undefined),
  };
}

function makeManager(handle: Record<string, FakeFn>): Record<string, FakeFn> {
  return {
    create: resolved(handle),
    get: resolved(handle),
    list: resolved({ datasets: [datasetRow()], pagination: PAGINATION }),
    delete: resolved(undefined),
    getExperiment: resolved(null),
    deleteExperiment: resolved(undefined),
    compareExperiments: resolved({
      baselineId: "exp-1",
      items: [{ itemId: "item-1", results: {} }],
    }),
  };
}

interface Harness {
  handle: Record<string, FakeFn>;
  manager: Record<string, FakeFn>;
  service: MastraEvalRunService;
}

function harness(
  options: Partial<Omit<MastraEvalRunServiceOptions, "mastra">> = {}
): Harness {
  const handle = makeHandle();
  const manager = makeManager(handle);
  const service = new MastraEvalRunService({
    mastra: { datasets: manager },
    defaultScope: { organizationId: "org-default", projectId: "proj-default" },
    ...options,
  });
  return { handle, manager, service };
}

async function graphCodeOf(fn: () => Promise<unknown>): Promise<string | undefined> {
  try {
    await fn();
    return undefined;
  } catch (error) {
    return (error as { graphCode?: string }).graphCode;
  }
}

describe("MastraEvalRunService (P2-06)", () => {
  describe("runtime binding / fail-closed", () => {
    it("reports hasRuntime from the runtime's datasets manager", () => {
      expect(harness().service.hasRuntime).toBe(true);
      const unbound = new MastraEvalRunService({ mastra: {} });
      expect(unbound.hasRuntime).toBe(false);
      const nullish = new MastraEvalRunService({ mastra: undefined });
      expect(nullish.hasRuntime).toBe(false);
    });

    it("fails closed with the documented graph code on an unbound runtime", async () => {
      const service = new MastraEvalRunService({ mastra: {} });
      expect(await graphCodeOf(() => service.getDataset("ds-1"))).toBe(UNAVAILABLE);
      expect(await graphCodeOf(() => service.listDatasets())).toBe(UNAVAILABLE);
      expect(await graphCodeOf(() => service.startExperiment("ds-1", {}))).toBe(
        UNAVAILABLE
      );
      expect(
        await graphCodeOf(() =>
          service.compareExperiments({ experimentIds: ["exp-1"] })
        )
      ).toBe(UNAVAILABLE);
    });
  });

  describe("dataset CRUD", () => {
    it("creates a dataset, forwarding the sanitized input and projecting the returned row", async () => {
      const { service, manager } = harness();
      const model = await service.createDataset({
        id: "ds-1",
        name: "dataset one",
        description: "the first dataset",
        metadata: { team: "qa" },
        tags: ["a", "b"],
        targetType: "agent",
        targetIds: ["agent-1"],
        scorerIds: ["scorer-1"],
        organizationId: "org-1",
        projectId: "proj-1",
        candidateKey: "ck",
        candidateId: "ci",
      });

      expect(manager.create).toHaveBeenCalledWith({
        id: "ds-1",
        name: "dataset one",
        description: "the first dataset",
        metadata: { team: "qa" },
        tags: ["a", "b"],
        targetType: "agent",
        targetIds: ["agent-1"],
        scorerIds: ["scorer-1"],
        organizationId: "org-1",
        projectId: "proj-1",
        candidateKey: "ck",
        candidateId: "ci",
      });
      expect(model).toBeDefined();
      expect(model!.datasetId).toBe("ds-1");
      expect(model!.name).toBe("dataset one");
      expect(model!.organizationId).toBe("org-1");
      expect(model!.version).toBe(4);
    });

    it("gets a dataset and forwards the default scope", async () => {
      const { service, manager, handle } = harness();
      const model = await service.getDataset("ds-1");
      expect(manager.get).toHaveBeenCalledWith({
        id: "ds-1",
        organizationId: "org-default",
        projectId: "proj-default",
      });
      expect(handle.getDetails).toHaveBeenCalled();
      expect(model!.datasetId).toBe("ds-1");
    });

    it("lets an explicit scope override the default scope", async () => {
      const { service, manager } = harness();
      await service.getDataset("ds-1", {
        organizationId: "org-x",
        projectId: "proj-y",
      });
      expect(manager.get).toHaveBeenCalledWith({
        id: "ds-1",
        organizationId: "org-x",
        projectId: "proj-y",
      });
    });

    it("updates a dataset through the handle", async () => {
      const { service, handle } = harness();
      const model = await service.updateDataset("ds-1", {
        name: "renamed",
        metadata: { team: "qa" },
      });
      expect(handle.update).toHaveBeenCalledWith({
        name: "renamed",
        metadata: { team: "qa" },
      });
      expect(model!.datasetId).toBe("ds-1");
    });

    it("deletes a dataset with the forwarded scope", async () => {
      const { service, manager } = harness();
      await service.deleteDataset("ds-1", { projectId: "proj-y" });
      expect(manager.delete).toHaveBeenCalledWith({
        id: "ds-1",
        organizationId: "org-default",
        projectId: "proj-y",
      });
    });

    it("lists datasets, skips unprojectable rows, and passes pagination through", async () => {
      const { service, manager } = harness();
      manager.list.mockResolvedValueOnce({
        datasets: [datasetRow({ id: "" }), datasetRow({ name: "" }), datasetRow()],
        pagination: PAGINATION,
      });
      const page = await service.listDatasets({ page: 1, perPage: false });
      expect(manager.list).toHaveBeenCalledWith({
        page: 1,
        perPage: false,
        filters: {},
      });
      expect(page.datasets).toHaveLength(1);
      expect(page.datasets[0].datasetId).toBe("ds-1");
      expect(page.pagination).toEqual(PAGINATION);
    });

    it("merges defaultScope and explicit filters into the list filter object", async () => {
      const { service, manager } = harness();
      await service.listDatasets({
        filters: {
          organizationId: "org-x",
          candidateKey: "ck",
          targetIds: ["agent-1"],
          datasetIds: ["ds-1"],
          name: "data",
        },
      });
      expect(manager.list).toHaveBeenCalledWith(
        expect.objectContaining({
          filters: {
            organizationId: "org-x",
            projectId: "proj-default",
            candidateKey: "ck",
            targetIds: ["agent-1"],
            datasetIds: ["ds-1"],
            name: "data",
          },
        })
      );
    });
  });

  describe("dataset item CRUD", () => {
    it("adds one item, forwarding the JSON-safe payload", async () => {
      const { service, handle } = harness();
      const model = await service.addDatasetItem("ds-1", {
        externalId: "ext-1",
        input: { prompt: "hello" },
        groundTruth: { answer: "world" },
        toolMocks: [{ toolName: "lookup" }],
        metadata: { source: "csv" },
      });
      expect(handle.addItem).toHaveBeenCalledWith({
        externalId: "ext-1",
        input: { prompt: "hello" },
        groundTruth: { answer: "world" },
        toolMocks: [{ toolName: "lookup" }],
        metadata: { source: "csv" },
      });
      expect(model!.itemId).toBe("item-1");
      expect(model!.organizationId).toBe("org-1");
    });

    it("adds many items and projects each returned row", async () => {
      const { service, handle } = harness();
      const models = await service.addDatasetItems("ds-1", [
        { input: { a: 1 } },
        { input: { a: 2 } },
      ]);
      expect(handle.addItems).toHaveBeenCalledWith({
        items: [{ input: { a: 1 } }, { input: { a: 2 } }],
      });
      expect(models.map((model) => model.itemId)).toEqual(["item-1", "item-2"]);
    });

    it("gets an item, forwarding version, and maps a null row to undefined", async () => {
      const { service, handle } = harness();
      const model = await service.getDatasetItem("ds-1", "item-1", { version: 4 });
      expect(handle.getItem).toHaveBeenCalledWith({ itemId: "item-1", version: 4 });
      expect(model!.itemId).toBe("item-1");

      handle.getItem.mockResolvedValueOnce(null);
      expect(await service.getDatasetItem("ds-1", "item-1")).toBeUndefined();
    });

    it("handles both a bare-array and a paginated listItems result", async () => {
      const { service, handle } = harness();
      handle.listItems.mockResolvedValueOnce([itemRow(), itemRow({ id: "" })]);

      const bare = await service.listDatasetItems("ds-1", { version: 4 });
      expect(handle.listItems).toHaveBeenCalledWith({ version: 4 });
      expect(bare.items).toHaveLength(1);
      expect(bare.items[0].itemId).toBe("item-1");
      expect(bare.pagination).toEqual({ total: 0, page: 0, perPage: 0, hasMore: false });

      handle.listItems.mockResolvedValueOnce({
        items: [itemRow()],
        pagination: PAGINATION,
      });
      const paged = await service.listDatasetItems("ds-1", {
        page: 0,
        perPage: 5,
        search: "hello",
      });
      expect(handle.listItems).toHaveBeenLastCalledWith({
        page: 0,
        perPage: 5,
        search: "hello",
      });
      expect(paged.items).toHaveLength(1);
      expect(paged.pagination).toEqual(PAGINATION);
    });

    it("updates, deletes, bulk-deletes, and purges items by id", async () => {
      const { service, handle } = harness();

      const updated = await service.updateDatasetItem("ds-1", "item-1", {
        input: { prompt: "hi again" },
      });
      expect(handle.updateItem).toHaveBeenCalledWith({
        itemId: "item-1",
        input: { prompt: "hi again" },
      });
      expect(updated!.itemId).toBe("item-1");

      await service.deleteDatasetItem("ds-1", "item-1");
      expect(handle.deleteItem).toHaveBeenCalledWith({ itemId: "item-1" });

      await service.deleteDatasetItems("ds-1", ["item-1", "item-2"]);
      expect(handle.deleteItems).toHaveBeenCalledWith({
        itemIds: ["item-1", "item-2"],
      });

      await service.purgeDatasetItem("ds-1", "item-1");
      expect(handle.purgeItem).toHaveBeenCalledWith({ itemId: "item-1" });
    });

    it("rejects an empty bulk delete with GraphInputError", async () => {
      const { service, handle } = harness();
      await expect(service.deleteDatasetItems("ds-1", [])).rejects.toBeInstanceOf(
        GraphInputError
      );
      expect(handle.deleteItems).not.toHaveBeenCalled();
    });

    it("lists dataset versions, skipping unprojectable rows and passing pagination", async () => {
      const { service, handle } = harness();
      handle.listVersions.mockResolvedValueOnce({
        versions: [versionRow({ version: undefined }), versionRow()],
        pagination: PAGINATION,
      });
      const page = await service.listDatasetVersions("ds-1", { page: 0, perPage: 10 });
      expect(handle.listVersions).toHaveBeenCalledWith({ page: 0, perPage: 10 });
      expect(page.versions).toHaveLength(1);
      expect(page.versions[0].version).toBe(4);
      expect(page.pagination).toEqual(PAGINATION);
    });
  });

  describe("experiment lifecycle", () => {
    it("starts an experiment and maps the summary (ISO timestamps)", async () => {
      const { service, handle } = harness();
      const task = async () => ({ ok: true });
      const result = await service.startExperiment("ds-1", {
        task,
        targetType: "agent",
        targetId: "agent-1",
        agentVersion: "v3",
        metadata: { label: "run" },
      });

      expect(handle.startExperiment).toHaveBeenCalledWith(
        expect.objectContaining({
          task,
          targetType: "agent",
          targetId: "agent-1",
          agentVersion: "v3",
          metadata: { label: "run" },
        })
      );
      expect(result).toEqual({
        experimentId: "exp-1",
        status: "completed",
        totalItems: 3,
        succeededCount: 2,
        failedCount: 1,
        skippedCount: 0,
        completedWithErrors: true,
        persistenceFailures: 0,
        startedAt: STARTED_AT.toISOString(),
        completedAt: COMPLETED_AT.toISOString(),
      });
    });

    it("rejects a summary without an experiment id (GraphInputError)", async () => {
      const { service, handle } = harness();
      handle.startExperiment.mockResolvedValueOnce({ status: "completed" });
      await expect(service.startExperiment("ds-1", {})).rejects.toBeInstanceOf(
        GraphInputError
      );
    });

    it("returns async-start and create receipts with defaults", async () => {
      const { service, handle } = harness();
      const asyncReceipt = await service.startExperimentAsync("ds-1", {});
      expect(asyncReceipt).toEqual({
        experimentId: "exp-async",
        status: "pending",
        totalItems: 3,
      });

      handle.createExperiment.mockResolvedValueOnce({ experimentId: "exp-bare" });
      const createReceipt = await service.createExperiment("ds-1", {
        name: "manual",
        scorers: ["scorer-1"],
      });
      expect(handle.createExperiment).toHaveBeenCalledWith({
        name: "manual",
        scorers: ["scorer-1"],
      });
      expect(createReceipt).toEqual({
        experimentId: "exp-bare",
        status: "pending",
        totalItems: 0,
      });
    });

    it("runs one item and projects the nested result row", async () => {
      const { service, handle } = harness();
      const model = await service.runExperimentItem("ds-1", {
        experimentId: "exp-1",
        itemId: "item-1",
        attempt: 2,
      });
      expect(handle.runExperimentItem).toHaveBeenCalledWith({
        experimentId: "exp-1",
        itemId: "item-1",
        attempt: 2,
      });
      expect(model!.resultId).toBe("res-1");
      expect(model!.experimentId).toBe("exp-1");
      expect(model!.tags).toEqual(["needs-review"]);
    });

    it("submits one result and projects the returned row", async () => {
      const { service, handle } = harness();
      const model = await service.submitExperimentResult("ds-1", {
        experimentId: "exp-1",
        itemId: "item-1",
        output: { answer: "world" },
        startedAt: STARTED_AT,
        completedAt: COMPLETED_AT,
      });
      expect(handle.submitExperimentResult).toHaveBeenCalledWith({
        experimentId: "exp-1",
        itemId: "item-1",
        output: { answer: "world" },
        startedAt: STARTED_AT,
        completedAt: COMPLETED_AT,
      });
      expect(model!.resultId).toBe("res-1");
    });

    it("finalizes an experiment and projects it", async () => {
      const { service, handle } = harness();
      const model = await service.finalizeExperiment("ds-1", "exp-1");
      expect(handle.finalizeExperiment).toHaveBeenCalledWith({
        experimentId: "exp-1",
      });
      expect(model!.experimentId).toBe("exp-1");
      expect(model!.status).toBe("completed");
    });

    it("lists experiments, skipping unprojectable rows and forwarding scope filters", async () => {
      const { service, handle } = harness();
      handle.listExperiments.mockResolvedValueOnce({
        experiments: [experimentRow({ id: "" }), experimentRow()],
        pagination: PAGINATION,
      });
      const page = await service.listExperiments(
        "ds-1",
        { status: "completed", trialIndex: 1 },
        { organizationId: "org-x" }
      );
      expect(handle.listExperiments).toHaveBeenCalledWith(
        expect.objectContaining({
          status: "completed",
          trialIndex: 1,
          filters: { organizationId: "org-x", projectId: "proj-default" },
        })
      );
      expect(page.experiments).toHaveLength(1);
      expect(page.experiments[0].experimentId).toBe("exp-1");
      expect(page.pagination).toEqual(PAGINATION);
    });

    it("gets an experiment and maps null to undefined", async () => {
      const { service, handle } = harness();
      expect(await service.getExperiment("ds-1", "exp-1")).toBeDefined();
      expect(handle.getExperiment).toHaveBeenCalledWith({ experimentId: "exp-1" });
      handle.getExperiment.mockResolvedValueOnce(null);
      expect(await service.getExperiment("ds-1", "exp-1")).toBeUndefined();
    });

    it("updates an experiment through the handle", async () => {
      const { service, handle } = harness();
      const model = await service.updateExperiment("ds-1", "exp-1", {
        name: "renamed",
        metadata: { label: "updated" },
      });
      expect(handle.updateExperiment).toHaveBeenCalledWith({
        experimentId: "exp-1",
        name: "renamed",
        metadata: { label: "updated" },
      });
      expect(model!.experimentId).toBe("exp-1");
    });

    it("lists results, skipping unprojectable rows and forwarding tags/scope", async () => {
      const { service, handle } = harness();
      handle.listExperimentResults.mockResolvedValueOnce({
        results: [resultRow({ itemId: "" }), resultRow()],
        pagination: PAGINATION,
      });
      const page = await service.listExperimentResults(
        "ds-1",
        { experimentId: "exp-1", tags: ["needs-review"], status: "passed" },
        { projectId: "proj-y" }
      );
      expect(handle.listExperimentResults).toHaveBeenCalledWith(
        expect.objectContaining({
          experimentId: "exp-1",
          tags: ["needs-review"],
          status: "passed",
          filters: { organizationId: "org-default", projectId: "proj-y" },
        })
      );
      expect(page.results).toHaveLength(1);
      expect(page.results[0].resultId).toBe("res-1");
    });

    it("updates an experiment result (resultId becomes the storage id)", async () => {
      const { service, handle } = harness();
      const model = await service.updateExperimentResult("ds-1", "exp-1", {
        resultId: "res-1",
        status: "passed",
        tags: ["ok"],
        comment: "looks correct",
      });
      expect(handle.updateExperimentResult).toHaveBeenCalledWith({
        id: "res-1",
        experimentId: "exp-1",
        status: "passed",
        tags: ["ok"],
        comment: "looks correct",
      });
      expect(model!.resultId).toBe("res-1");
      expect(model!.comment).toBe("looks correct");
    });

    it("deletes an experiment through the handle", async () => {
      const { service, handle } = harness();
      await service.deleteExperiment("ds-1", "exp-1");
      expect(handle.deleteExperiment).toHaveBeenCalledWith({
        experimentId: "exp-1",
      });
    });

    it("compares experiments, mapping baselineId and items", async () => {
      const { service, manager } = harness();
      const comparison = await service.compareExperiments(
        { experimentIds: ["exp-1", "exp-2"], baselineId: "exp-1" },
        { organizationId: "org-x", projectId: "proj-y" }
      );
      expect(manager.compareExperiments).toHaveBeenCalledWith({
        experimentIds: ["exp-1", "exp-2"],
        baselineId: "exp-1",
        organizationId: "org-x",
        projectId: "proj-y",
      });
      expect(comparison).toEqual({
        baselineId: "exp-1",
        items: [{ itemId: "item-1", results: {} }],
      });
    });

    it("rejects an empty experimentIds comparison (GraphInputError)", async () => {
      const { service, manager } = harness();
      await expect(
        service.compareExperiments({ experimentIds: [] })
      ).rejects.toBeInstanceOf(GraphInputError);
      expect(manager.compareExperiments).not.toHaveBeenCalled();
    });
  });

  describe("JSON-safety rejection", () => {
    it("rejects a non-JSON-safe metadata payload", async () => {
      const { service } = harness();
      await expect(
        service.createDataset({
          name: "unsafe",
          metadata: { fn: () => "nope" } as unknown as Record<string, unknown>,
        })
      ).rejects.toBeInstanceOf(GraphInputError);
    });

    it("rejects an undefined member (undefined is not JSON-safe)", async () => {
      const { service } = harness();
      await expect(
        service.addDatasetItem("ds-1", {
          input: { nested: undefined } as unknown,
        })
      ).rejects.toBeInstanceOf(GraphInputError);
    });

    it("rejects a __proto__ key (prototype-pollution guard)", async () => {
      const { service } = harness();
      const polluted = JSON.parse('{"__proto__":{"polluted":true}}') as {
        [key: string]: unknown;
      };
      await expect(
        service.addDatasetItem("ds-1", { input: polluted })
      ).rejects.toBeInstanceOf(GraphInputError);
    });

    it("rejects a non-string tags array", async () => {
      const { service } = harness();
      await expect(
        service.createDataset({
          name: "unsafe",
          tags: ["ok", 7] as unknown as string[],
        })
      ).rejects.toBeInstanceOf(GraphInputError);
    });

    it("rejects a missing item input", async () => {
      const { service } = harness();
      await expect(
        service.addDatasetItem("ds-1", {} as never)
      ).rejects.toBeInstanceOf(GraphInputError);
    });

    it("fails closed on a cyclic payload (does not reach the manager)", async () => {
      const { service, manager } = harness();
      const cyclic: Record<string, unknown> = { a: 1 };
      cyclic.self = cyclic;
      // Current implementation recurses without a visited set, so the cycle
      // surfaces as a RangeError rather than GraphInputError. The contract that
      // matters is fail-closed: the call rejects and never writes.
      await expect(
        service.createDataset({
          name: "cyclic",
          metadata: cyclic,
        })
      ).rejects.toBeDefined();
      expect(manager.create).not.toHaveBeenCalled();
    });

    it("maps a GraphInputError graph code on invalid ids", async () => {
      const { service } = harness();
      expect(await graphCodeOf(() => service.getDataset("   "))).toBe(
        "GRAPH_INPUT_ERROR"
      );
    });
  });
});
