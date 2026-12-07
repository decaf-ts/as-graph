/**
 * @module as-graph/tests/unit/graph/mastra/MastraWorkspaceService
 * @summary Unit coverage for the P2-01 Mastra workspace facade:
 * `MastraWorkspaceService` builds a live `@mastra/core` `Workspace` from the
 * JSON-safe decaf config, resolves a wired `core.agent.workspace` node (loading
 * a persisted row when `workspaceId` is set), delegates CRUD to
 * `GraphWorkspaceService`, and fails closed on unbound non-local providers.
 * @description Filesystem/sandbox base paths point at a per-test temp dir, so no
 * repository path is ever written.
 */
import { describe, it, expect, beforeEach, afterEach } from "@jest/globals";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  LocalFilesystem,
  LocalSandbox,
  getRecommendedIsolation,
} from "@mastra/core/workspace";
import { NotFoundError } from "@decaf-ts/db-decorators";

import {
  MastraWorkspaceService,
  defaultMastraWorkspaceResolver,
} from "../../../../src/mastra/MastraWorkspaceService";
import { createRamGraphAdapter } from "../../../../src/ram";
import { GraphInputError } from "../../../../src/engine/errors/GraphInputError";

const UNSUPPORTED = "GRAPH_MASTRA_AGENT_ZONE_UNSUPPORTED";
let adapterCounter = 0;

describe("MastraWorkspaceService.buildWorkspace (P2-01)", () => {
  let basePath: string;

  beforeEach(async () => {
    basePath = await mkdtemp(join(tmpdir(), "as-graph-workspace-"));
  });

  afterEach(async () => {
    await rm(basePath, { recursive: true, force: true });
  });

  it("builds an initialized local workspace with filesystem and sandbox providers", async () => {
    const service = new MastraWorkspaceService();
    const workspace = await service.buildWorkspace(
      {
        id: "local-ws",
        name: "Local Workspace",
        filesystem: { basePath, contained: true, readOnly: false },
        sandbox: {
          workingDirectory: basePath,
          isolation: "none",
          timeoutMs: 5000,
        },
      },
      { initialize: true }
    );

    expect(workspace.status).toBe("ready");
    expect(workspace.id).toBe("local-ws");
    expect(workspace.name).toBe("Local Workspace");
    expect(workspace.filesystem).toBeInstanceOf(LocalFilesystem);
    expect((workspace.filesystem as LocalFilesystem).provider).toBe("local");
    expect(workspace.sandbox).toBeInstanceOf(LocalSandbox);
    expect((workspace.sandbox as LocalSandbox).provider).toBe("local");
    await workspace.destroy();
    expect(workspace.status).toBe("destroyed");
  });

  it("honours the constructor's initialize default", async () => {
    const service = new MastraWorkspaceService({ initialize: true });
    const workspace = await service.buildWorkspace({
      name: "default-init",
      filesystem: { basePath },
    });
    expect(workspace.status).toBe("ready");
    await workspace.destroy();
  });

  it("fails closed for an unbound non-local filesystem provider", async () => {
    const service = new MastraWorkspaceService();
    await expect(
      service.buildWorkspace({
        name: "external-fs",
        filesystem: { provider: "s3", basePath },
      })
    ).rejects.toMatchObject({ graphCode: UNSUPPORTED });
  });

  it("fails closed for an unbound non-local sandbox provider", async () => {
    const service = new MastraWorkspaceService();
    await expect(
      service.buildWorkspace({
        name: "external-sandbox",
        sandbox: { provider: "e2b" },
      })
    ).rejects.toMatchObject({ graphCode: UNSUPPORTED });
  });

  it("materializes host-resolved non-local providers through the resolvers", async () => {
    const filesYstem = new LocalFilesystem({ basePath });
    const sandbox = new LocalSandbox({
      workingDirectory: basePath,
      isolation: "none",
    });
    const service = new MastraWorkspaceService({
      filesystemResolver: (config) =>
        config.provider === "custom-fs" ? filesYstem : undefined,
      sandboxResolver: (config) =>
        config.provider === "custom-sandbox" ? sandbox : undefined,
    });

    const workspace = await service.buildWorkspace({
      name: "resolved-providers",
      filesystem: { provider: "custom-fs", basePath },
      sandbox: { provider: "custom-sandbox" },
    });

    expect(workspace.filesystem).toBe(filesYstem);
    expect(workspace.sandbox).toBe(sandbox);
    await workspace.destroy();
  });

  it("raises GraphInputError on an invalid authored configuration", async () => {
    const service = new MastraWorkspaceService();
    await expect(
      service.buildWorkspace({ name: "   " })
    ).rejects.toBeInstanceOf(GraphInputError);
    await expect(
      service.buildWorkspace({
        name: "bad-isolation",
        sandbox: { isolation: "docker" as never },
      })
    ).rejects.toBeInstanceOf(GraphInputError);
  });

  it("destroys a workspace and tolerates an undefined workspace", async () => {
    const service = new MastraWorkspaceService();
    const workspace = await service.buildWorkspace(
      { name: "destroy-me", filesystem: { basePath } },
      { initialize: true }
    );
    await service.destroyWorkspace(workspace);
    expect(workspace.status).toBe("destroyed");
    await expect(service.destroyWorkspace(undefined)).resolves.toBeUndefined();
  });
});

describe("MastraWorkspaceService.resolveWorkspace (P2-01)", () => {
  let basePath: string;

  beforeEach(async () => {
    basePath = await mkdtemp(join(tmpdir(), "as-graph-workspace-"));
  });

  afterEach(async () => {
    await rm(basePath, { recursive: true, force: true });
  });

  async function persistedService() {
    const adapter = await createRamGraphAdapter(
      `saa-2660-mastra-workspace-${adapterCounter++}`
    );
    const service = new MastraWorkspaceService({ adapter });
    const stored = await service.createWorkspace({
      id: "stored-ws",
      name: "Stored Workspace",
      description: "persisted",
      filesystem: { basePath, readOnly: true },
      metadata: { graph: true, owner: "stored" },
    });
    return { service, stored };
  }

  it("loads a persisted workspaceId row and merges inline node overrides", async () => {
    const { service } = await persistedService();
    const config = await service.resolveWorkspaceConfig({
      nodeId: "workspace-node",
      kind: "core.agent.workspace",
      parameters: {
        workspaceId: "stored-ws",
        name: "Inline Workspace",
        description: "overridden inline",
        metadata: { owner: "inline" },
      },
    });

    expect(config.id).toBe("stored-ws");
    expect(config.name).toBe("Inline Workspace");
    expect(config.description).toBe("overridden inline");
    // An inline filesystem is absent, so the persisted filesystem is kept.
    expect(config.filesystem).toMatchObject({
      provider: "local",
      basePath,
      readOnly: true,
    });
    // Metadata merges: persisted keys stay, inline keys win on collision.
    expect(config.metadata).toEqual({ graph: true, owner: "inline" });
  });

  it("lets a full inline filesystem override the persisted one", async () => {
    const { service } = await persistedService();
    const other = await mkdtemp(join(tmpdir(), "as-graph-workspace-alt-"));
    try {
      const config = await service.resolveWorkspaceConfig({
        nodeId: "workspace-node",
        kind: "core.agent.workspace",
        parameters: {
          workspaceId: "stored-ws",
          name: "Inline Filesystem",
          basePath: other,
          readOnly: false,
        },
      });
      expect(config.filesystem).toMatchObject({
        provider: "local",
        basePath: other,
        readOnly: false,
      });
    } finally {
      await rm(other, { recursive: true, force: true });
    }
  });

  it("uses the inline configuration as-is when no workspaceId is referenced", async () => {
    const service = new MastraWorkspaceService();
    const config = await service.resolveWorkspaceConfig({
      nodeId: "inline-node",
      kind: "core.agent.workspace",
      parameters: { name: "Inline Only", basePath },
    });
    expect(config.id).toBeUndefined();
    expect(config.name).toBe("Inline Only");
    expect(config.filesystem).toMatchObject({ basePath });
  });

  it("defaults the sandbox isolation to the recommended backend (F4)", async () => {
    const service = new MastraWorkspaceService();
    const config = await service.resolveWorkspaceConfig({
      nodeId: "isolation-node",
      kind: "core.agent.workspace",
      parameters: { name: "Isolation Node", basePath, workingDirectory: basePath },
    });
    expect(config.sandbox?.isolation).toBeDefined();
    expect(config.sandbox?.isolation).toBe(getRecommendedIsolation());
    expect(["none", "seatbelt", "bwrap"]).toContain(config.sandbox?.isolation);
    // The working directory defaults into the controlled base path.
    expect(config.sandbox?.workingDirectory).toBe(basePath);
  });

  it("defaults the workspace name to the node id", async () => {
    const service = new MastraWorkspaceService();
    const config = await service.resolveWorkspaceConfig({
      nodeId: "workspace-with-no-name",
      kind: "core.agent.workspace",
      parameters: { basePath },
    });
    expect(config.name).toBe("workspace-with-no-name");
  });

  it("resolves a wired workspace node into an initialized live workspace", async () => {
    const { service } = await persistedService();
    const workspace = await service.resolveWorkspace({
      nodeId: "workspace-node",
      kind: "core.agent.workspace",
      parameters: { workspaceId: "stored-ws" },
    });
    expect(workspace.status).toBe("ready");
    expect(workspace.filesystem).toBeInstanceOf(LocalFilesystem);
    await workspace.destroy();
  });

  it("raises GraphInputError for an invalid resolved configuration", async () => {
    const service = new MastraWorkspaceService();
    await expect(
      service.resolveWorkspaceConfig({
        nodeId: "bad-node",
        kind: "core.agent.workspace",
        parameters: { isolation: "docker" },
      })
    ).rejects.toBeInstanceOf(GraphInputError);
  });

  it("fails closed when a referenced workspaceId does not exist", async () => {
    const { service } = await persistedService();
    await expect(
      service.resolveWorkspaceConfig({
        nodeId: "missing-node",
        kind: "core.agent.workspace",
        parameters: { workspaceId: "does-not-exist" },
      })
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("requires persistence when a workspaceId is referenced", async () => {
    const service = new MastraWorkspaceService();
    await expect(
      service.resolveWorkspaceConfig({
        nodeId: "unbound-node",
        kind: "core.agent.workspace",
        parameters: { workspaceId: "any" },
      })
    ).rejects.toBeInstanceOf(GraphInputError);
  });
});

describe("MastraWorkspaceService CRUD delegation (P2-01)", () => {
  it("delegates create/get/list/update/delete to the workspace service", async () => {
    const adapter = await createRamGraphAdapter(
      `saa-2660-mastra-crud-${adapterCounter++}`
    );
    const service = new MastraWorkspaceService({ adapter });
    expect(service.hasPersistence).toBe(true);
    expect(service.persistence.hasPersistence).toBe(true);

    const created = await service.createWorkspace({ name: "crud-ws" });
    await expect(service.getWorkspace(created.id)).resolves.toMatchObject({
      name: "crud-ws",
    });
    await expect(service.listWorkspaces()).resolves.toHaveLength(1);
    const updated = await service.updateWorkspace(created.id, {
      name: "crud-ws-renamed",
    });
    expect(updated.name).toBe("crud-ws-renamed");
    await service.deleteWorkspace(created.id);
    await expect(service.listWorkspaces()).resolves.toEqual([]);
  });

  it("reports no persistence when constructed without an adapter", () => {
    const service = new MastraWorkspaceService();
    expect(service.hasPersistence).toBe(false);
  });
});

describe("defaultMastraWorkspaceResolver (P2-01)", () => {
  it("resolves an inline wiring into an initialized workspace", async () => {
    const basePath = await mkdtemp(join(tmpdir(), "as-graph-workspace-"));
    try {
      const workspace = await defaultMastraWorkspaceResolver({
        nodeId: "default-node",
        kind: "core.agent.workspace",
        parameters: { name: "default-resolver", basePath },
      });
      expect(workspace.status).toBe("ready");
      expect(workspace.name).toBe("default-resolver");
      await workspace.destroy();
    } finally {
      await rm(basePath, { recursive: true, force: true });
    }
  });
});
