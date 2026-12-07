/**
 * @module as-graph/tests/unit/graph/workspaces/GraphWorkspaceService
 * @summary Unit coverage for the P2-01 first-class workspace persistence layer:
 * `GraphWorkspaceModel`, `GraphWorkspaceRepository`, and
 * `GraphWorkspaceService` CRUD over a RAM adapter.
 * @description Proves the repository-backed service really persists workspace
 * rows (create/get/list/update/delete), keeps the JSON-safe `filesystem`,
 * `sandbox`, and typed `metadata` columns intact, derives a safe default local
 * base path when none is authored, validates the name/basePath/isolation inputs
 * before writing, and fails closed when it is constructed without persistence.
 */
import { describe, it, expect, beforeEach } from "@jest/globals";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NotFoundError } from "@decaf-ts/db-decorators";
import type { Adapter } from "@decaf-ts/core";

import {
  GRAPH_WORKSPACE_DEFAULT_ROOT_DIR,
  GRAPH_WORKSPACE_MAX_NAME_LENGTH,
  GraphWorkspaceModel,
  GraphWorkspaceRepository,
  GraphWorkspaceService,
  createGraphWorkspaceRepository,
  graphWorkspaceConfigFromModel,
  graphWorkspaceModelFromConfig,
  normalizeGraphWorkspaceConfig,
} from "../../../../src/engine/workspaces";
import { GraphInputError } from "../../../../src/engine/errors/GraphInputError";
import { createRamGraphAdapter } from "../../../../src/ram";

let adapterCounter = 0;

describe("GraphWorkspaceService persistence (P2-01)", () => {
  let adapter: Adapter<any, any, any, any>;
  let repository: GraphWorkspaceRepository;
  let service: GraphWorkspaceService;

  beforeEach(async () => {
    adapter = await createRamGraphAdapter(
      `saa-2660-workspace-${adapterCounter++}`
    );
    repository = createGraphWorkspaceRepository(adapter);
    service = new GraphWorkspaceService({ repository });
  });

  it("creates, reads, lists, updates, and deletes a persisted workspace", async () => {
    const created = await service.createWorkspace({
      id: "ws-crud",
      name: "Crud Workspace",
      description: "created",
    });
    expect(created).toBeInstanceOf(GraphWorkspaceModel);
    expect(created.id).toBe("ws-crud");
    expect(created.name).toBe("Crud Workspace");
    expect(created.createdAt).toBeInstanceOf(Date);
    expect(created.updatedAt).toBeInstanceOf(Date);

    const read = await service.getWorkspace("ws-crud");
    expect(read.id).toBe("ws-crud");
    expect(read.name).toBe("Crud Workspace");

    const config = await service.getWorkspaceConfig("ws-crud");
    expect(config.id).toBe("ws-crud");
    expect(config.name).toBe("Crud Workspace");
    expect(config.description).toBe("created");

    const updated = await service.updateWorkspace("ws-crud", {
      name: "Renamed Workspace",
      description: "updated",
    });
    expect(updated.name).toBe("Renamed Workspace");
    expect(updated.description).toBe("updated");
    expect((await service.getWorkspace("ws-crud")).name).toBe(
      "Renamed Workspace"
    );

    await service.deleteWorkspace("ws-crud");
    await expect(service.getWorkspace("ws-crud")).rejects.toBeInstanceOf(
      NotFoundError
    );
  });

  it("generates a stable id when the authored config omits one", async () => {
    const created = await service.createWorkspace({ name: "Generated Id" });
    expect(created.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    );
    await expect(service.getWorkspace(created.id)).resolves.toMatchObject({
      id: created.id,
    });
  });

  it("lists persisted workspaces ordered by name", async () => {
    await service.createWorkspace({ name: "charlie" });
    await service.createWorkspace({ name: "alpha" });
    await service.createWorkspace({ name: "bravo" });
    const rows = await service.listWorkspaces();
    expect(rows.map((row) => row.name)).toEqual(["alpha", "bravo", "charlie"]);
  });

  it("persists the JSON-safe filesystem, sandbox secret refs, and typed metadata columns", async () => {
    const created = await service.createWorkspace({
      name: "typed-metadata",
      filesystem: {
        basePath: "/tmp/typed-workspace",
        contained: false,
        readOnly: true,
        allowedPaths: ["/tmp/shared"],
      },
      sandbox: {
        workingDirectory: "/tmp/typed-workspace",
        isolation: "none",
        timeoutMs: 5000,
        envRefs: { NODE_ENV: "secret://workspace/node-env" },
      },
      metadata: {
        graph: true,
        owner: "tester",
        namespace: "saa-2660",
        tags: ["workspace", "unit"],
      },
    });

    expect(created.filesystem).toEqual({
      provider: "local",
      basePath: "/tmp/typed-workspace",
      contained: false,
      readOnly: true,
      allowedPaths: ["/tmp/shared"],
    });
    // F1: only secret references persist; a raw `env` map never does.
    expect(created.sandbox).toEqual({
      provider: "local",
      workingDirectory: "/tmp/typed-workspace",
      isolation: "none",
      timeoutMs: 5000,
      envRefs: { NODE_ENV: "secret://workspace/node-env" },
    });
    expect((created.sandbox as Record<string, unknown>).env).toBeUndefined();
    expect(created.metadata).toEqual({
      graph: true,
      owner: "tester",
      namespace: "saa-2660",
      tags: ["workspace", "unit"],
    });

    const roundTripped = graphWorkspaceConfigFromModel(
      (await service.getWorkspace(created.id)) as GraphWorkspaceModel
    );
    expect(roundTripped.filesystem).toEqual(created.filesystem);
    expect(roundTripped.sandbox).toEqual(created.sandbox);
    expect(roundTripped.metadata).toEqual(created.metadata);
  });

  it("rejects raw sandbox env values before writing a row (F1)", async () => {
    await expect(
      service.createWorkspace({
        name: "raw-env",
        sandbox: {
          workingDirectory: "/tmp/raw-env",
          isolation: "none",
          env: { API_KEY: "sentinel-secret-value" },
        } as never,
      })
    ).rejects.toBeInstanceOf(GraphInputError);
    await expect(service.listWorkspaces()).resolves.toEqual([]);
  });

  it("derives a safe default local base path under the temp root when none is declared", async () => {
    const created = await service.createWorkspace({
      name: "defaults workspace",
    });
    const filesystem = created.filesystem as Record<string, unknown>;
    expect(filesystem.provider).toBe("local");
    expect(filesystem.contained).toBe(true);
    expect(String(filesystem.basePath)).toContain(
      join(tmpdir(), GRAPH_WORKSPACE_DEFAULT_ROOT_DIR)
    );
    // Sanitized to a single path segment; the space never reaches the path.
    expect(String(filesystem.basePath)).not.toContain(" ");
  });

  it("replaces supplied filesystem/sandbox/metadata wholesale on update and keeps omitted fields", async () => {
    const created = await service.createWorkspace({
      name: "partial-update",
      filesystem: { basePath: "/tmp/before", readOnly: false },
      sandbox: { isolation: "none" },
      metadata: { graph: true, owner: "before" },
    });

    const updated = await service.updateWorkspace(created.id, {
      metadata: { owner: "after" },
    });
    expect(updated.name).toBe("partial-update");
    expect(updated.filesystem).toEqual(created.filesystem);
    expect(updated.sandbox).toEqual(created.sandbox);
    // Metadata is replaced wholesale, matching the persisted JSON-safe shape.
    expect(updated.metadata).toEqual({ owner: "after" });

    // F4: the re-sandboxed working directory stays inside the contained root.
    const reSandboxed = await service.updateWorkspace(created.id, {
      sandbox: { workingDirectory: "/tmp/before/after", isolation: "bwrap" },
    });
    expect(reSandboxed.sandbox).toEqual({
      provider: "local",
      workingDirectory: "/tmp/before/after",
      isolation: "bwrap",
    });
    // An update never mutates the creation timestamp.
    expect(reSandboxed.createdAt).toEqual(created.createdAt);

    // A working directory outside the contained base path is rejected (F4).
    await expect(
      service.updateWorkspace(created.id, {
        sandbox: { workingDirectory: "/tmp/after", isolation: "bwrap" },
      })
    ).rejects.toBeInstanceOf(GraphInputError);
  });

  it("fails closed on invalid authored configuration before writing", async () => {
    await expect(
      service.createWorkspace({ name: "   " })
    ).rejects.toBeInstanceOf(GraphInputError);
    await expect(
      service.createWorkspace({ name: "x".repeat(GRAPH_WORKSPACE_MAX_NAME_LENGTH + 1) })
    ).rejects.toBeInstanceOf(GraphInputError);
    await expect(
      service.createWorkspace({
        name: "empty-base-path",
        filesystem: { basePath: "   " },
      })
    ).rejects.toBeInstanceOf(GraphInputError);
    await expect(
      service.createWorkspace({
        name: "null-byte-base-path",
        filesystem: { basePath: "/tmp/\u0000escape" },
      })
    ).rejects.toBeInstanceOf(GraphInputError);
    await expect(
      service.createWorkspace({
        name: "bad-isolation",
        sandbox: { isolation: "docker" as never },
      })
    ).rejects.toBeInstanceOf(GraphInputError);

    // Nothing was written for any rejected configuration.
    await expect(service.listWorkspaces()).resolves.toEqual([]);
  });
});

describe("GraphWorkspaceService without persistence (P2-01)", () => {
  it("reports no persistence and fails closed on every operation", async () => {
    const service = new GraphWorkspaceService();
    expect(service.hasPersistence).toBe(false);
    await expect(
      service.createWorkspace({ name: "no-backend" })
    ).rejects.toBeInstanceOf(GraphInputError);
    await expect(service.getWorkspace("any")).rejects.toBeInstanceOf(
      GraphInputError
    );
    await expect(service.getWorkspaceConfig("any")).rejects.toBeInstanceOf(
      GraphInputError
    );
    await expect(service.listWorkspaces()).rejects.toBeInstanceOf(
      GraphInputError
    );
    await expect(
      service.updateWorkspace("any", { name: "renamed" })
    ).rejects.toBeInstanceOf(GraphInputError);
    await expect(service.deleteWorkspace("any")).rejects.toBeInstanceOf(
      GraphInputError
    );
  });

  it("binds a repository through the adapter factory path", async () => {
    const adapter = await createRamGraphAdapter("saa-2660-workspace-adapter");
    const service = new GraphWorkspaceService({ adapter });
    expect(service.hasPersistence).toBe(true);
    const created = await service.createWorkspace({ name: "adapter-bound" });
    await expect(service.getWorkspace(created.id)).resolves.toMatchObject({
      name: "adapter-bound",
    });
  });
});

describe("GraphWorkspace config/model converters (P2-01)", () => {
  it("round-trips a normalized config through its persistence model", () => {
    const normalized = normalizeGraphWorkspaceConfig({
      id: "convert",
      name: "Convert Workspace",
      description: "round-trip",
      filesystem: { basePath: "/tmp/convert", readOnly: true },
      sandbox: { isolation: "none", timeoutMs: 1000 },
      metadata: { graph: true, tags: ["a"] },
    });

    const model = graphWorkspaceModelFromConfig(normalized);
    expect(model.id).toBe("convert");
    expect(model.name).toBe("Convert Workspace");

    const config = graphWorkspaceConfigFromModel(
      Object.assign(model, { id: "convert" }) as GraphWorkspaceModel
    );
    expect(config).toEqual({ ...normalized, id: "convert" });
  });

  it("normalizes a workspace with neither filesystem nor sandbox to the local default", () => {
    const normalized = normalizeGraphWorkspaceConfig({ name: "only-name" });
    expect(normalized.filesystem).toMatchObject({
      provider: "local",
      contained: true,
    });
    expect(normalized.sandbox).toBeUndefined();
  });
});
