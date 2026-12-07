/**
 * @module as-graph/tests/unit/graph/mastra/MastraDatasetModels
 * @summary Unit evidence for the read-only mastra dataset models and their
 * row→model converters (P2-06).
 * @description Pins the R7 contract on the dataset converters: every populated
 * field is projected, an invalid member degrades to `undefined` (or the
 * documented default version), and a row missing a required id/name/date is
 * skipped (`undefined`) — never fabricated. Also proves the item/dataset
 * converters project the tenancy scope (`organizationId`/`projectId`) and the
 * version converter requires id/datasetId/version/createdAt.
 */
import { describe, it, expect } from "@jest/globals";

import {
  MASTRA_DATASET_VERSION_DEFAULT,
  mastraDatasetItemRowToModel,
  mastraDatasetRowToModel,
  mastraDatasetVersionRowToModel,
  type MastraStorageDatasetItemRow,
  type MastraStorageDatasetRow,
  type MastraStorageDatasetVersionRow,
} from "../../../../src/mastra/MastraDatasetModels";

const CREATED_AT = new Date("2026-02-01T10:00:00Z");
const UPDATED_AT = new Date("2026-02-02T11:30:00Z");

describe("MastraDatasetModels converters (P2-06)", () => {
  describe("mastraDatasetRowToModel", () => {
    it("projects every populated dataset field", () => {
      const model = mastraDatasetRowToModel({
        id: "ds-1",
        name: "support-replays",
        description: "replay the support inbox",
        metadata: { team: "support", nested: { a: [1, 2] } },
        inputSchema: { type: "object", properties: { prompt: { type: "string" } } },
        groundTruthSchema: { type: "object", properties: { answer: { type: "string" } } },
        requestContextSchema: { type: "object", properties: { userId: { type: "string" } } },
        tags: ["support", "replay"],
        targetType: "agent",
        targetIds: ["agent-1", "agent-2"],
        scorerIds: ["scorer-a"],
        organizationId: "org-1",
        projectId: "proj-1",
        candidateKey: "candidate-key",
        candidateId: "incident-9",
        version: 4,
        createdAt: CREATED_AT,
        updatedAt: UPDATED_AT,
      });

      expect(model).toBeDefined();
      expect(model!.datasetId).toBe("ds-1");
      expect(model!.name).toBe("support-replays");
      expect(model!.description).toBe("replay the support inbox");
      expect(model!.metadata).toEqual({ team: "support", nested: { a: [1, 2] } });
      expect(model!.inputSchema).toEqual({
        type: "object",
        properties: { prompt: { type: "string" } },
      });
      expect(model!.groundTruthSchema).toEqual({
        type: "object",
        properties: { answer: { type: "string" } },
      });
      expect(model!.requestContextSchema).toEqual({
        type: "object",
        properties: { userId: { type: "string" } },
      });
      expect(model!.tags).toEqual(["support", "replay"]);
      expect(model!.targetType).toBe("agent");
      expect(model!.targetIds).toEqual(["agent-1", "agent-2"]);
      expect(model!.scorerIds).toEqual(["scorer-a"]);
      expect(model!.organizationId).toBe("org-1");
      expect(model!.projectId).toBe("proj-1");
      expect(model!.candidateKey).toBe("candidate-key");
      expect(model!.candidateId).toBe("incident-9");
      expect(model!.version).toBe(4);
      expect(model!.createdAt).toEqual(CREATED_AT);
      expect(model!.updatedAt).toEqual(UPDATED_AT);
    });

    it("degrades invalid members to undefined without losing the row", () => {
      const model = mastraDatasetRowToModel({
        id: "ds-1",
        name: "degraded",
        description: "",
        metadata: { when: new Date(0) },
        inputSchema: ["not", "an", "object"],
        groundTruthSchema: 42,
        requestContextSchema: { fn: () => undefined },
        tags: ["ok", 7],
        targetType: "",
        targetIds: ["ok", null],
        scorerIds: "not-an-array",
        organizationId: 9,
        projectId: { not: "a string" },
        candidateKey: "",
        candidateId: 0,
        version: Number.NaN,
        createdAt: CREATED_AT,
      });

      expect(model).toBeDefined();
      expect(model!.datasetId).toBe("ds-1");
      expect(model!.name).toBe("degraded");
      expect(model!.description).toBeUndefined();
      expect(model!.metadata).toBeUndefined();
      expect(model!.inputSchema).toBeUndefined();
      expect(model!.groundTruthSchema).toBeUndefined();
      expect(model!.requestContextSchema).toBeUndefined();
      expect(model!.tags).toBeUndefined();
      expect(model!.targetType).toBeUndefined();
      expect(model!.targetIds).toBeUndefined();
      expect(model!.scorerIds).toBeUndefined();
      expect(model!.organizationId).toBeUndefined();
      expect(model!.projectId).toBeUndefined();
      expect(model!.candidateKey).toBeUndefined();
      expect(model!.candidateId).toBeUndefined();
      expect(model!.version).toBe(MASTRA_DATASET_VERSION_DEFAULT);
      expect(model!.updatedAt).toEqual(CREATED_AT);
    });

    it("defaults version to the documented constant when the row exposes none", () => {
      expect(MASTRA_DATASET_VERSION_DEFAULT).toBe(0);
      const model = mastraDatasetRowToModel({
        id: "ds-1",
        name: "no-version",
        createdAt: CREATED_AT,
      });
      expect(model!.version).toBe(0);
    });

    it("parses string/number storage dates and truncates the version", () => {
      const model = mastraDatasetRowToModel({
        id: "ds-1",
        name: "dates",
        version: 7.9,
        createdAt: "2026-02-01T10:00:00Z",
        updatedAt: UPDATED_AT.getTime(),
      });
      expect(model!.createdAt).toEqual(CREATED_AT);
      expect(model!.updatedAt).toEqual(UPDATED_AT);
      expect(model!.version).toBe(7);
    });

    it("skips a row missing its required id, name, or creation date", () => {
      const base: MastraStorageDatasetRow = {
        id: "ds-1",
        name: "valid",
        createdAt: CREATED_AT,
      };
      expect(mastraDatasetRowToModel({ ...base, id: "" })).toBeUndefined();
      expect(mastraDatasetRowToModel({ ...base, id: 7 })).toBeUndefined();
      expect(mastraDatasetRowToModel({ ...base, name: "" })).toBeUndefined();
      expect(mastraDatasetRowToModel({ ...base, name: null })).toBeUndefined();
      expect(mastraDatasetRowToModel({ ...base, createdAt: undefined })).toBeUndefined();
      expect(mastraDatasetRowToModel({ ...base, createdAt: "not-a-date" })).toBeUndefined();
      expect(
        mastraDatasetRowToModel({ ...base, createdAt: new Date("not-a-date") })
      ).toBeUndefined();
      expect(mastraDatasetRowToModel({})).toBeUndefined();
    });
  });

  describe("mastraDatasetItemRowToModel", () => {
    it("projects every populated item field including tenancy", () => {
      const model = mastraDatasetItemRowToModel({
        id: "item-1",
        datasetId: "ds-1",
        datasetVersion: 4,
        externalId: "ext-1",
        input: { prompt: "hello" },
        groundTruth: { answer: "world" },
        expectedTrajectory: { steps: ["a"] },
        toolMocks: [{ toolName: "lookup", args: { id: 1 } }],
        unmockedToolPolicy: "fail",
        scorerIds: ["scorer-a"],
        requestContext: { userId: "u-1" },
        metadata: { source: "csv" },
        source: { file: "items.csv", row: 2 },
        organizationId: "org-1",
        projectId: "proj-1",
        createdAt: CREATED_AT,
        updatedAt: UPDATED_AT,
      });

      expect(model).toBeDefined();
      expect(model!.itemId).toBe("item-1");
      expect(model!.datasetId).toBe("ds-1");
      expect(model!.datasetVersion).toBe(4);
      expect(model!.externalId).toBe("ext-1");
      expect(model!.input).toEqual({ prompt: "hello" });
      expect(model!.groundTruth).toEqual({ answer: "world" });
      expect(model!.expectedTrajectory).toEqual({ steps: ["a"] });
      expect(model!.toolMocks).toEqual([{ toolName: "lookup", args: { id: 1 } }]);
      expect(model!.unmockedToolPolicy).toBe("fail");
      expect(model!.scorerIds).toEqual(["scorer-a"]);
      expect(model!.requestContext).toEqual({ userId: "u-1" });
      expect(model!.metadata).toEqual({ source: "csv" });
      expect(model!.source).toEqual({ file: "items.csv", row: 2 });
      expect(model!.organizationId).toBe("org-1");
      expect(model!.projectId).toBe("proj-1");
      expect(model!.createdAt).toEqual(CREATED_AT);
      expect(model!.updatedAt).toEqual(UPDATED_AT);
    });

    it("preserves JSON-safe array/primitive payloads and degrades unsafe ones", () => {
      const model = mastraDatasetItemRowToModel({
        id: "item-1",
        datasetId: "ds-1",
        datasetVersion: 4,
        input: [1, "two", { three: 3 }],
        groundTruth: 42,
        expectedTrajectory: "plain",
        toolMocks: [{ ok: true }],
        scorerIds: "not-an-array",
        requestContext: ["not", "an", "object"],
        metadata: { when: new Date(0) },
        source: { fn: () => undefined },
        createdAt: CREATED_AT,
      });

      expect(model).toBeDefined();
      expect(model!.input).toEqual([1, "two", { three: 3 }]);
      expect(model!.groundTruth).toBe(42);
      expect(model!.expectedTrajectory).toBe("plain");
      expect(model!.toolMocks).toEqual([{ ok: true }]);
      expect(model!.scorerIds).toBeUndefined();
      expect(model!.requestContext).toBeUndefined();
      expect(model!.metadata).toBeUndefined();
      expect(model!.source).toBeUndefined();
    });

    it("drops the whole toolMocks projection when any member is not a JSON-safe object", () => {
      const model = mastraDatasetItemRowToModel({
        id: "item-1",
        datasetId: "ds-1",
        datasetVersion: 1,
        input: { x: 1 },
        toolMocks: [{ ok: true }, { bad: new Date(0) }],
        createdAt: CREATED_AT,
      });
      expect(model).toBeDefined();
      expect(model!.toolMocks).toBeUndefined();
    });

    it("defaults version to the documented constant when the item exposes none", () => {
      const model = mastraDatasetItemRowToModel({
        id: "item-1",
        datasetId: "ds-1",
        input: "bare",
        createdAt: CREATED_AT,
      });
      expect(model!.datasetVersion).toBe(MASTRA_DATASET_VERSION_DEFAULT);
      expect(model!.updatedAt).toEqual(CREATED_AT);
    });

    it("skips a row missing its required id, datasetId, or creation date", () => {
      const base: MastraStorageDatasetItemRow = {
        id: "item-1",
        datasetId: "ds-1",
        input: { x: 1 },
        createdAt: CREATED_AT,
      };
      expect(mastraDatasetItemRowToModel({ ...base, id: "" })).toBeUndefined();
      expect(mastraDatasetItemRowToModel({ ...base, datasetId: "" })).toBeUndefined();
      expect(mastraDatasetItemRowToModel({ ...base, createdAt: null })).toBeUndefined();
      expect(
        mastraDatasetItemRowToModel({ ...base, createdAt: "not-a-date" })
      ).toBeUndefined();
      expect(mastraDatasetItemRowToModel({})).toBeUndefined();
    });
  });

  describe("mastraDatasetVersionRowToModel", () => {
    it("projects a full version row", () => {
      const model = mastraDatasetVersionRowToModel({
        id: "ver-1",
        datasetId: "ds-1",
        version: 4,
        createdAt: CREATED_AT,
      });
      expect(model).toBeDefined();
      expect(model!.versionId).toBe("ver-1");
      expect(model!.datasetId).toBe("ds-1");
      expect(model!.version).toBe(4);
      expect(model!.createdAt).toEqual(CREATED_AT);
    });

    it("requires id, datasetId, version, and createdAt (never fabricated)", () => {
      const base: MastraStorageDatasetVersionRow = {
        id: "ver-1",
        datasetId: "ds-1",
        version: 1,
        createdAt: CREATED_AT,
      };
      expect(mastraDatasetVersionRowToModel(base)).toBeDefined();
      expect(mastraDatasetVersionRowToModel({ ...base, id: "" })).toBeUndefined();
      expect(mastraDatasetVersionRowToModel({ ...base, datasetId: "" })).toBeUndefined();
      expect(mastraDatasetVersionRowToModel({ ...base, version: undefined })).toBeUndefined();
      expect(mastraDatasetVersionRowToModel({ ...base, version: Number.NaN })).toBeUndefined();
      expect(mastraDatasetVersionRowToModel({ ...base, createdAt: undefined })).toBeUndefined();
      expect(mastraDatasetVersionRowToModel({})).toBeUndefined();
    });
  });
});
