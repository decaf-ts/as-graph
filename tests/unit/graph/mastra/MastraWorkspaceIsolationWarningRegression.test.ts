/**
 * @module as-graph/tests/unit/graph/mastra/MastraWorkspaceIsolationWarningRegression
 * @summary SAA-2698 R3 security regression: the Mastra workspace facade emits a
 * one-time audit warning only when sandbox isolation is *defaulted* to `"none"`
 * because no OS sandbox backend is available.
 * @description `getRecommendedIsolation` is pinned to `"none"` so the test is
 * deterministic regardless of whether the host has bwrap/seatbelt. A host that
 * explicitly authors `isolation: "none"` has opted out visibly and must not be
 * warned; the silent, host-dependent default must be surfaced exactly once per
 * service so the residual direct-host execution risk stays observable.
 */
import {
  describe,
  it,
  expect,
  beforeEach,
  afterEach,
  jest,
} from "@jest/globals";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Logger } from "@decaf-ts/logging";

import { MastraWorkspaceService } from "../../../../src/mastra/MastraWorkspaceService";

/**
 * The real `@mastra/core/workspace` module object. `MastraWorkspaceService`
 * reads `getRecommendedIsolation` off this same `require` cache entry at call
 * time, so patching it here drives the service's normalization default.
 */
const workspaceModule = jest.requireActual<
  typeof import("@mastra/core/workspace")
>("@mastra/core/workspace");

let basePath: string;
let restoreIsolation: (() => void) | undefined;

beforeEach(async () => {
  basePath = await mkdtemp(join(tmpdir(), "saa-2698-isolation-"));
  const spy = jest
    .spyOn(workspaceModule, "getRecommendedIsolation")
    .mockReturnValue("none");
  restoreIsolation = () => spy.mockRestore();
});

afterEach(async () => {
  restoreIsolation?.();
  restoreIsolation = undefined;
  await rm(basePath, { recursive: true, force: true });
});

/** A logger double recording every `.warn()` call. */
function recordingLogger(): {
  logger: Logger;
  warnings: Array<{ message: unknown; meta?: unknown }>;
} {
  const warnings: Array<{ message: unknown; meta?: unknown }> = [];
  const logger = {
    warn: (message: unknown, meta?: unknown) => {
      warnings.push({ message, meta });
    },
  } as unknown as Logger;
  return { logger, warnings };
}

describe("F4/R3 defaulted sandbox isolation audit warning", () => {
  it("warns exactly once when isolation is defaulted to 'none'", async () => {
    const { logger, warnings } = recordingLogger();
    const service = new MastraWorkspaceService({ logger });

    await service.buildWorkspace({
      name: "defaulted-none",
      filesystem: { basePath },
      sandbox: { workingDirectory: basePath },
    });

    expect(warnings).toHaveLength(1);
    expect(String(warnings[0].message)).toContain(
      "isolation defaulted to 'none'"
    );

    await service.buildWorkspace({
      name: "defaulted-none-again",
      filesystem: { basePath },
      sandbox: { workingDirectory: basePath },
    });

    expect(warnings).toHaveLength(1);
  });

  it("does not warn when the host explicitly authors isolation: 'none'", async () => {
    const { logger, warnings } = recordingLogger();
    const service = new MastraWorkspaceService({ logger });

    await service.buildWorkspace({
      name: "explicit-none",
      filesystem: { basePath },
      sandbox: { workingDirectory: basePath, isolation: "none" },
    });

    expect(warnings).toHaveLength(0);
  });
});

/**
 * Builds a `core.agent.workspace` wiring that declares a sandbox working
 * directory but omits `isolation`, so the service's host-recommended default
 * (`"none"`, pinned in the outer `beforeEach`) is applied.
 */
function defaultedIsolationWiring(nodeId: string) {
  return {
    nodeId,
    kind: "core.agent.workspace",
    parameters: { name: nodeId, basePath, workingDirectory: basePath },
  };
}

describe("SAA-2675 R3-A resolver-path defaulted isolation warning", () => {
  it("resolveWorkspaceConfig warns exactly once on the production resolver path", async () => {
    const { logger, warnings } = recordingLogger();
    const service = new MastraWorkspaceService({ logger });

    const config = await service.resolveWorkspaceConfig(
      defaultedIsolationWiring("resolver-defaulted")
    );

    expect(config.sandbox?.isolation).toBe("none");
    expect(warnings).toHaveLength(1);
    expect(String(warnings[0].message)).toContain(
      "isolation defaulted to 'none'"
    );
  });

  it("resolveWorkspaceConfig is one-time per service across repeated resolves", async () => {
    const { logger, warnings } = recordingLogger();
    const service = new MastraWorkspaceService({ logger });

    await service.resolveWorkspaceConfig(
      defaultedIsolationWiring("resolver-defaulted-first")
    );
    await service.resolveWorkspaceConfig(
      defaultedIsolationWiring("resolver-defaulted-second")
    );

    expect(warnings).toHaveLength(1);
  });

  it("resolveWorkspaceHandle (default resolver handle path) warns exactly once", async () => {
    const { logger, warnings } = recordingLogger();
    const service = new MastraWorkspaceService({ logger });

    const handle = await service.resolveWorkspaceHandle(
      defaultedIsolationWiring("resolver-handle")
    );
    try {
      expect(handle.workspace.status).toBe("ready");
      expect(warnings).toHaveLength(1);
      expect(String(warnings[0].message)).toContain(
        "isolation defaulted to 'none'"
      );
    } finally {
      await handle.dispose();
    }
  });

  it("does not warn on the resolver path when isolation is explicitly authored 'none'", async () => {
    const { logger, warnings } = recordingLogger();
    const service = new MastraWorkspaceService({ logger });

    const config = await service.resolveWorkspaceConfig({
      nodeId: "resolver-explicit",
      kind: "core.agent.workspace",
      parameters: {
        name: "resolver-explicit",
        basePath,
        workingDirectory: basePath,
        isolation: "none",
      },
    });

    expect(config.sandbox?.isolation).toBe("none");
    expect(warnings).toHaveLength(0);
  });
});
