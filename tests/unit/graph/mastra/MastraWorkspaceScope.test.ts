/**
 * @module as-graph/tests/unit/graph/mastra/MastraWorkspaceScope
 * @summary Regression coverage for SAA-2676 F2 workspace scoping in
 * `MastraWorkspaceService`: a persisted `workspaceId` is resolved through the
 * scope-enforcing `GraphWorkspaceService`, so a cross-scope wiring is rejected
 * with `ForbiddenError` while the owning scope resolves it.
 * @description Uses a filesystem-only workspace configuration over a RAM
 * adapter; no live workspace is built, so no repository or temp path is
 * written.
 */
import { describe, it, expect, beforeEach } from "@jest/globals";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { ForbiddenError } from "@decaf-ts/core";
import type { Adapter } from "@decaf-ts/core";

import { MastraWorkspaceService } from "../../../../src/mastra/MastraWorkspaceService";
import { createRamGraphAdapter } from "../../../../src/ram";
import type { GraphWorkspaceScope } from "../../../../src/engine/workspaces";

const ALICE: GraphWorkspaceScope = { owner: "alice", namespace: "acme" };
const BOB: GraphWorkspaceScope = { owner: "bob", namespace: "beta" };
const CAROL: GraphWorkspaceScope = { owner: "carol", namespace: "acme" };

const WIRING = {
  nodeId: "workspace-node",
  kind: "core.agent.workspace",
  parameters: { workspaceId: "ws-mastra-alice" },
};

let adapterCounter = 0;

describe("MastraWorkspaceService workspace scoping (SAA-2676 F2)", () => {
  let adapter: Adapter<any, any, any, any>;
  let service: MastraWorkspaceService;

  beforeEach(async () => {
    adapter = await createRamGraphAdapter(
      `saa-2680-mastra-scope-${adapterCounter++}`
    );
    service = new MastraWorkspaceService({ adapter });
  });

  it("rejects a cross-scope workspaceId and resolves it for the owning scope", async () => {
    const basePath = join(tmpdir(), "as-graph-saa-2680-mastra-scope");
    const created = await service.createWorkspace(
      {
        id: "ws-mastra-alice",
        name: "Mastra Alice Workspace",
        filesystem: { basePath },
      },
      ALICE
    );
    expect(created.owner).toBe("alice");
    expect(created.namespace).toBe("acme");

    await expect(
      service.resolveWorkspaceConfig(WIRING, BOB)
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      service.resolveWorkspaceConfig(WIRING, CAROL)
    ).rejects.toBeInstanceOf(ForbiddenError);

    const resolved = await service.resolveWorkspaceConfig(WIRING, ALICE);
    expect(resolved.id).toBe("ws-mastra-alice");
    expect(resolved.filesystem).toMatchObject({
      provider: "local",
      basePath,
    });
  });
});
