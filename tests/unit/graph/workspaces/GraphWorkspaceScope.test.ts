/**
 * @module as-graph/tests/unit/graph/workspaces/GraphWorkspaceScope
 * @summary Regression coverage for SAA-2676 F2 workspace owner/namespace
 * scoping: first-class `owner`/`namespace` columns are stamped from the caller
 * scope and enforced on every CRUD path, while `metadata.owner`/
 * `metadata.namespace` stay descriptive only.
 * @description Uses a filesystem-only workspace configuration over a RAM
 * adapter, so no repository path or external provider is touched.
 */
import { describe, it, expect, beforeEach } from "@jest/globals";
import { ForbiddenError } from "@decaf-ts/core";
import type { Adapter } from "@decaf-ts/core";

import {
  GraphWorkspaceRepository,
  GraphWorkspaceService,
  createGraphWorkspaceRepository,
  graphWorkspaceScopeOf,
  canAccessGraphWorkspace,
  assertGraphWorkspaceReadScope,
  assertGraphWorkspaceWriteScope,
  isGraphWorkspaceScopeEmpty,
  type GraphWorkspaceScope,
} from "../../../../src/engine/workspaces";
import { createRamGraphAdapter } from "../../../../src/ram";

const ALICE: GraphWorkspaceScope = { owner: "alice", namespace: "acme" };
const BOB: GraphWorkspaceScope = { owner: "bob", namespace: "beta" };
const CAROL: GraphWorkspaceScope = { owner: "carol", namespace: "acme" };
const SYSTEM: GraphWorkspaceScope = {};

const OPTIONS = { resourceKind: "Graph workspace", resourceId: "ws" };

let adapterCounter = 0;

describe("GraphWorkspaceScope helpers (SAA-2676 F2)", () => {
  it("derives owner/namespace from authenticated principal facts and treats a blank principal as system", () => {
    expect(
      graphWorkspaceScopeOf({ user: "alice", organization: " acme " })
    ).toEqual({ owner: "alice", namespace: "acme" });
    expect(graphWorkspaceScopeOf({ user: "alice" })).toEqual({
      owner: "alice",
    });
    expect(graphWorkspaceScopeOf({ organization: "acme" })).toEqual({
      namespace: "acme",
    });
    expect(graphWorkspaceScopeOf(undefined)).toEqual({});
    expect(graphWorkspaceScopeOf({ user: "", organization: "   " })).toEqual(
      {}
    );
  });

  it("treats only a scope with neither owner nor namespace as a system scope", () => {
    expect(isGraphWorkspaceScopeEmpty({})).toBe(true);
    expect(isGraphWorkspaceScopeEmpty(undefined)).toBe(true);
    expect(isGraphWorkspaceScopeEmpty(ALICE)).toBe(false);
    expect(isGraphWorkspaceScopeEmpty({ namespace: "acme" })).toBe(false);
  });

  it("reads tolerate owner-less rows but writes require strict owner equality", () => {
    const aliceRow = { owner: "alice", namespace: "acme" };
    expect(canAccessGraphWorkspace(aliceRow, ALICE)).toBe(true);
    expect(canAccessGraphWorkspace(aliceRow, CAROL)).toBe(false);
    expect(canAccessGraphWorkspace(aliceRow, SYSTEM)).toBe(false);
    expect(
      canAccessGraphWorkspace({ owner: null, namespace: "acme" }, CAROL)
    ).toBe(true);
    expect(
      canAccessGraphWorkspace({ owner: null, namespace: "acme" }, BOB)
    ).toBe(false);

    expect(() =>
      assertGraphWorkspaceReadScope(aliceRow, BOB, OPTIONS)
    ).toThrow(ForbiddenError);
    expect(() =>
      assertGraphWorkspaceWriteScope(
        { owner: null, namespace: null },
        ALICE,
        OPTIONS
      )
    ).toThrow(ForbiddenError);
    expect(() =>
      assertGraphWorkspaceWriteScope(aliceRow, ALICE, OPTIONS)
    ).not.toThrow();
  });
});

describe("GraphWorkspaceService owner/namespace scoping (SAA-2676 F2)", () => {
  let adapter: Adapter<any, any, any, any>;
  let repository: GraphWorkspaceRepository;
  let service: GraphWorkspaceService;

  beforeEach(async () => {
    adapter = await createRamGraphAdapter(
      `saa-2680-workspace-scope-${adapterCounter++}`
    );
    repository = createGraphWorkspaceRepository(adapter);
    service = new GraphWorkspaceService({ repository });
  });

  it("stamps both columns on create and allows the same scope to read the row", async () => {
    const created = await service.createWorkspace(
      { id: "ws-alice", name: "Alice Workspace" },
      ALICE
    );

    expect(created.owner).toBe("alice");
    expect(created.namespace).toBe("acme");

    const read = await service.getWorkspace("ws-alice", ALICE);
    expect(read.owner).toBe("alice");
    expect(read.namespace).toBe("acme");

    const config = await service.getWorkspaceConfig("ws-alice", ALICE);
    expect(config.id).toBe("ws-alice");
    expect(config.name).toBe("Alice Workspace");
  });

  it("rejects get/getConfig/update/delete from a cross-scope caller and leaves the row untouched", async () => {
    const created = await service.createWorkspace(
      { id: "ws-alice", name: "Alice Workspace" },
      ALICE
    );

    await expect(
      service.getWorkspace(created.id, BOB)
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      service.getWorkspaceConfig(created.id, BOB)
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      service.updateWorkspace(created.id, { name: "Hijacked" }, BOB)
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      service.deleteWorkspace(created.id, BOB)
    ).rejects.toBeInstanceOf(ForbiddenError);

    const stillThere = await service.getWorkspace(created.id, ALICE);
    expect(stillThere.name).toBe("Alice Workspace");
    expect(stillThere.owner).toBe("alice");
    expect(stillThere.namespace).toBe("acme");
  });

  it("filters list by owner and namespace, denying same-tenant different-owner reads", async () => {
    const aliceRow = await service.createWorkspace(
      { id: "ws-alice", name: "Alice Workspace" },
      ALICE
    );
    const tenantRow = await service.createWorkspace(
      { id: "ws-tenant", name: "Tenant Workspace" },
      { namespace: "acme" }
    );
    expect(tenantRow.owner ?? undefined).toBeUndefined();
    expect(tenantRow.namespace).toBe("acme");

    await expect(service.listWorkspaces(BOB)).resolves.toEqual([]);

    const aliceList = await service.listWorkspaces(ALICE);
    expect(aliceList.map((row) => row.id).sort()).toEqual([
      "ws-alice",
      "ws-tenant",
    ]);

    await expect(
      service.getWorkspace(aliceRow.id, CAROL)
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      service.getWorkspace(tenantRow.id, CAROL)
    ).resolves.toMatchObject({ id: "ws-tenant", namespace: "acme" });
    await expect(
      service.getWorkspace(tenantRow.id, BOB)
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("makes a system row readable by any caller but not writable by a named caller", async () => {
    const system = await service.createWorkspace(
      { id: "ws-system", name: "System Workspace" },
      SYSTEM
    );
    expect(system.owner ?? undefined).toBeUndefined();
    expect(system.namespace ?? undefined).toBeUndefined();

    await expect(
      service.getWorkspace(system.id, ALICE)
    ).resolves.toMatchObject({ id: "ws-system" });
    await expect(
      service.getWorkspaceConfig(system.id, BOB)
    ).resolves.toMatchObject({ id: "ws-system" });
    await expect(
      service.getWorkspace(system.id, SYSTEM)
    ).resolves.toMatchObject({ id: "ws-system" });

    await expect(
      service.updateWorkspace(system.id, { name: "Nope" }, ALICE)
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      service.deleteWorkspace(system.id, BOB)
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      service.getWorkspace(system.id, SYSTEM)
    ).resolves.toMatchObject({ name: "System Workspace" });
  });

  it("rejects a cross-scope create over an existing row id without mutating the original", async () => {
    const original = await service.createWorkspace(
      { id: "ws-shared", name: "Original Workspace" },
      ALICE
    );

    await expect(
      service.createWorkspace(
        { id: "ws-shared", name: "Hijacked Workspace" },
        BOB
      )
    ).rejects.toBeInstanceOf(ForbiddenError);

    const read = await service.getWorkspace(original.id, ALICE);
    expect(read.name).toBe("Original Workspace");
    expect(read.owner).toBe("alice");
    expect(read.namespace).toBe("acme");
  });

  it("keeps metadata.owner/metadata.namespace descriptive: neither grants nor blocks access", async () => {
    const created = await service.createWorkspace(
      {
        id: "ws-metadata",
        name: "Metadata Workspace",
        metadata: { owner: "alice", namespace: "acme" },
      },
      BOB
    );

    expect(created.owner).toBe("bob");
    expect(created.namespace).toBe("beta");
    expect(created.metadata).toEqual({ owner: "alice", namespace: "acme" });

    await expect(
      service.getWorkspace(created.id, ALICE)
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      service.getWorkspace(created.id, BOB)
    ).resolves.toMatchObject({ owner: "bob", namespace: "beta" });

    const systemRow = await service.createWorkspace(
      {
        id: "ws-metadata-system",
        name: "System Metadata Workspace",
        metadata: { owner: "alice", namespace: "acme" },
      },
      SYSTEM
    );
    expect(systemRow.owner ?? undefined).toBeUndefined();
    expect(systemRow.namespace ?? undefined).toBeUndefined();
    await expect(
      service.getWorkspace(systemRow.id, BOB)
    ).resolves.toMatchObject({ id: "ws-metadata-system" });
  });
});
