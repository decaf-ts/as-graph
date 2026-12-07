/**
 * @module as-graph/tests/integration/mastra/MastraEvalRunIntegration
 * @summary Integration evidence for the P2-06 eval-run facade against a real
 * `@mastra/core` `Mastra` runtime backed by an `InMemoryStore` (no live
 * Postgres stack required).
 * @description Proves the service drives the real mastra datasets/experiments
 * surface end-to-end: dataset + item CRUD, version listing, experiment
 * execution with an inline task, experiment/result projection from real mastra
 * rows, tenant scoping, comparison, and deletion. Uses a fresh in-memory store
 * per test so the suites are independent.
 */
import { describe, it, expect } from "@jest/globals";
import { Mastra } from "@mastra/core/mastra";
import { InMemoryStore } from "@mastra/core/storage";

import { MastraEvalRunService } from "../../../src/mastra/MastraEvalRunService";

// Jest's node environment builds the `structuredClone` dates used by
// `@mastra/core`'s in-memory experiment store in Node's outer realm, so those
// dates are `[object Date]` but not `instanceof Date` inside the test VM. A real
// Node process keeps the clone in the same realm, so this is a jest VM artifact,
// not service behaviour. The wrapper below revives such cloned dates into this
// realm at the storage boundary (real `Mastra` + `InMemoryStore` still back the
// suite); it changes only the realm, never the values or the service logic.
type AnyFn = (...args: unknown[]) => unknown;

function isForeignDate(value: unknown): value is Date {
  return (
    typeof value === "object" &&
    value !== null &&
    !(value instanceof Date) &&
    Object.prototype.toString.call(value) === "[object Date]" &&
    typeof (value as { getTime?: unknown }).getTime === "function"
  );
}

function reviveDates<T>(value: T): T {
  if (isForeignDate(value)) {
    return new Date(value.getTime()) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((entry) => reviveDates(entry)) as unknown as T;
  }
  // Mastra returns some rows as class instances (e.g. the experiment record),
  // so match any plain-record-like object by tag rather than by prototype.
  if (value && typeof value === "object" && Object.prototype.toString.call(value) === "[object Object]") {
    const out = Object.create(Object.getPrototypeOf(value)) as Record<string, unknown>;
    for (const [key, entry] of Object.entries(value)) {
      out[key] = reviveDates(entry);
    }
    return out as unknown as T;
  }
  return value;
}

function wrapDatasetHandle(handle: object): object {
  return new Proxy(handle, {
    get(target, property, receiver) {
      const value = Reflect.get(target, property, receiver);
      if (typeof value !== "function") return value;
      return async (...args: unknown[]) =>
        reviveDates(await (value as AnyFn).apply(target, args));
    },
  });
}

function wrapDatasetsManager(manager: object): object {
  return new Proxy(manager, {
    get(target, property, receiver) {
      const value = Reflect.get(target, property, receiver);
      if (typeof value !== "function") return value;
      if (property === "get" || property === "create") {
        return async (...args: unknown[]) =>
          wrapDatasetHandle(await (value as AnyFn).apply(target, args));
      }
      return async (...args: unknown[]) =>
        reviveDates(await (value as AnyFn).apply(target, args));
    },
  });
}

let nameCounter = 0;

function uniqueName(base: string): string {
  nameCounter += 1;
  return `${base}-${Date.now()}-${nameCounter}`;
}

function newService(): MastraEvalRunService {
  const mastra = new Mastra({ storage: new InMemoryStore() });
  return new MastraEvalRunService({
    mastra: { datasets: wrapDatasetsManager(mastra.datasets) },
  });
}

describe("MastraEvalRunService — real Mastra + InMemoryStore (P2-06)", () => {
  it("drives dataset + item CRUD and version listing", async () => {
    const service = newService();
    const name = uniqueName("it-dataset");

    const created = await service.createDataset({
      name,
      description: "integration dataset",
      metadata: { team: "qa" },
      targetType: "agent",
      targetIds: ["agent-1"],
    });
    expect(created).toBeDefined();
    expect(created!.name).toBe(name);
    expect(created!.description).toBe("integration dataset");
    expect(created!.metadata).toEqual({ team: "qa" });
    expect(created!.targetType).toBe("agent");
    expect(created!.targetIds).toEqual(["agent-1"]);
    const datasetId = created!.datasetId;

    const list = await service.listDatasets({ filters: { name } });
    expect(list.datasets.map((dataset) => dataset.datasetId)).toContain(datasetId);

    const items = await service.addDatasetItems(datasetId, [
      { input: { n: 1 }, groundTruth: { n: 1 }, externalId: "one" },
      { input: { n: 2 }, externalId: "two" },
    ]);
    expect(items).toHaveLength(2);
    expect(items.map((item) => item.externalId)).toEqual(["one", "two"]);
    const itemId = items[0].itemId;
    const version = items[0].datasetVersion;
    expect(version).toBeGreaterThan(0);

    // Bare-array listItems shape (version-only).
    const bare = await service.listDatasetItems(datasetId, { version });
    expect(bare.items.map((item) => item.itemId).sort()).toEqual(
      items.map((item) => item.itemId).sort()
    );

    // Paginated listItems shape.
    const paged = await service.listDatasetItems(datasetId, { page: 0, perPage: 10 });
    expect(paged.items).toHaveLength(2);
    expect(paged.pagination.total).toBe(2);

    const fetched = await service.getDatasetItem(datasetId, itemId, { version });
    expect(fetched).toBeDefined();
    expect(fetched!.itemId).toBe(itemId);
    expect(fetched!.input).toEqual({ n: 1 });

    const updated = await service.updateDatasetItem(datasetId, itemId, {
      input: { n: 10 },
      metadata: { edited: true },
    });
    expect(updated).toBeDefined();
    expect(updated!.input).toEqual({ n: 10 });
    expect(updated!.metadata).toEqual({ edited: true });

    const versions = await service.listDatasetVersions(datasetId);
    expect(versions.versions.length).toBeGreaterThan(0);
    expect(versions.versions.every((row) => row.datasetId === datasetId)).toBe(true);
    expect(versions.versions.some((row) => row.version === version)).toBe(true);

    await service.deleteDatasetItem(datasetId, itemId);
    expect(await service.getDatasetItem(datasetId, itemId)).toBeUndefined();
    const remaining = await service.listDatasetItems(datasetId);
    expect(remaining.items.map((item) => item.itemId)).not.toContain(itemId);
  });

  it("runs an experiment with an inline task and projects real mastra rows", async () => {
    const service = newService();
    const name = uniqueName("it-experiment");

    const created = await service.createDataset({ name });
    const datasetId = created!.datasetId;
    const items = await service.addDatasetItems(datasetId, [
      { input: { n: 1 } },
      { input: { n: 2 } },
    ]);

    const summary = await service.startExperiment(datasetId, {
      name: "inline run",
      task: async ({ input }) => ({ doubled: (input as { n: number }).n * 2 }),
    });

    expect(summary.experimentId).toEqual(expect.any(String));
    expect(summary.status).toBe("completed");
    expect(summary.totalItems).toBe(2);
    expect(summary.succeededCount).toBe(2);
    expect(summary.failedCount).toBe(0);
    expect(summary.completedWithErrors).toBe(false);
    expect(summary.startedAt).toEqual(expect.any(String));
    expect(summary.completedAt).toEqual(expect.any(String));

    const experiments = await service.listExperiments(datasetId);
    expect(experiments.experiments.map((exp) => exp.experimentId)).toContain(
      summary.experimentId
    );
    expect(experiments.pagination.total).toBeGreaterThanOrEqual(1);

    const experiment = await service.getExperiment(datasetId, summary.experimentId);
    expect(experiment).toBeDefined();
    expect(experiment!.experimentId).toBe(summary.experimentId);
    expect(experiment!.status).toBe("completed");
    expect(experiment!.datasetId).toBe(datasetId);
    expect(experiment!.totalItems).toBe(2);
    expect(experiment!.succeededCount).toBe(2);

    const results = await service.listExperimentResults(datasetId, {
      experimentId: summary.experimentId,
    });
    expect(results.results).toHaveLength(2);
    expect(results.results.every((result) => result.experimentId === summary.experimentId)).toBe(
      true
    );
    expect(results.results.map((result) => result.itemId).sort()).toEqual(
      items.map((item) => item.itemId).sort()
    );
    expect(results.results.every((result) => result.resultId)).toBe(true);
  });

  it("scopes a dataset to matching tenancy only", async () => {
    const service = newService();
    const name = uniqueName("it-tenancy");

    const created = await service.createDataset({
      name,
      organizationId: "org-tenancy",
      projectId: "proj-tenancy",
    });
    expect(created).toBeDefined();
    expect(created!.organizationId).toBe("org-tenancy");
    expect(created!.projectId).toBe("proj-tenancy");
    const datasetId = created!.datasetId;

    const matching = await service.getDataset(datasetId, {
      organizationId: "org-tenancy",
      projectId: "proj-tenancy",
    });
    expect(matching).toBeDefined();
    expect(matching!.datasetId).toBe(datasetId);

    await expect(
      service.getDataset(datasetId, {
        organizationId: "org-other",
        projectId: "proj-tenancy",
      })
    ).rejects.toThrow(/not found/i);

    await expect(
      service.getDataset(datasetId, {
        organizationId: "org-tenancy",
        projectId: "proj-other",
      })
    ).rejects.toThrow(/not found/i);

    const otherScope = await service.listDatasets({
      filters: { organizationId: "org-other" },
    });
    expect(otherScope.datasets.map((dataset) => dataset.datasetId)).not.toContain(
      datasetId
    );

    const matchingScope = await service.listDatasets({
      filters: { organizationId: "org-tenancy", projectId: "proj-tenancy" },
    });
    expect(matchingScope.datasets.map((dataset) => dataset.datasetId)).toContain(
      datasetId
    );
  });

  it("compares experiments against a baseline", async () => {
    const service = newService();
    const name = uniqueName("it-compare");

    const created = await service.createDataset({ name });
    const datasetId = created!.datasetId;
    const items = await service.addDatasetItems(datasetId, [
      { input: { n: 1 } },
      { input: { n: 2 } },
    ]);

    const baseline = await service.startExperiment(datasetId, {
      task: async ({ input }) => ({ out: (input as { n: number }).n + 1 }),
    });
    const variant = await service.startExperiment(datasetId, {
      task: async ({ input }) => ({ out: (input as { n: number }).n * 10 }),
    });

    const comparison = await service.compareExperiments({
      experimentIds: [baseline.experimentId, variant.experimentId],
      baselineId: baseline.experimentId,
    });
    expect(comparison.baselineId).toBe(baseline.experimentId);
    expect(comparison.items).toHaveLength(items.length);
    expect(comparison.items.map((item) => (item as { itemId: string }).itemId).sort()).toEqual(
      items.map((item) => item.itemId).sort()
    );
  });

  it("deletes experiments and datasets so the rows are gone", async () => {
    const service = newService();
    const name = uniqueName("it-delete");

    const created = await service.createDataset({ name });
    const datasetId = created!.datasetId;
    await service.addDatasetItem(datasetId, { input: { n: 1 } });

    const summary = await service.startExperiment(datasetId, {
      task: async () => ({ ok: true }),
    });

    await service.deleteExperiment(datasetId, summary.experimentId);
    expect(await service.getExperiment(datasetId, summary.experimentId)).toBeUndefined();
    const afterExperimentDelete = await service.listExperiments(datasetId);
    expect(
      afterExperimentDelete.experiments.map((exp) => exp.experimentId)
    ).not.toContain(summary.experimentId);

    await service.deleteDataset(datasetId);
    await expect(service.getDataset(datasetId)).rejects.toThrow(/not found/i);
    const afterDatasetDelete = await service.listDatasets({ filters: { name } });
    expect(afterDatasetDelete.datasets.map((dataset) => dataset.datasetId)).not.toContain(
      datasetId
    );
  });
});
