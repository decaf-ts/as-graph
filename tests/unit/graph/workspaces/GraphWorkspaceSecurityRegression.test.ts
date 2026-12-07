/**
 * @module as-graph/tests/unit/graph/workspaces/GraphWorkspaceSecurityRegression
 * @summary SAA-2677 security regressions for the workspace configuration gate:
 * F1 (secret leakage), F3 (containment bypass), F4 (insecure defaults),
 * F5 (unbounded timeout), and F7 (predictable/symlinked temp path).
 * @description Each case pins one hardening of `GraphWorkspaceConfig` and the
 * persistence projection so the pre-fix behavior fails. All filesystem paths
 * live under a per-test temp dir or the managed temp root; nothing under the
 * repository is written.
 */
import { describe, it, expect, afterEach } from "@jest/globals";
import { randomUUID } from "node:crypto";
import { lstat, mkdir, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import {
  GRAPH_WORKSPACE_DEFAULT_BASE_PATH_HASH_LENGTH,
  GRAPH_WORKSPACE_DEFAULT_DIR_MODE,
  GRAPH_WORKSPACE_DEFAULT_ROOT_DIR,
  GraphWorkspaceService,
  clampGraphWorkspaceTimeoutMs,
  ensureGraphWorkspaceBasePath,
  graphWorkspaceConfigFromParameters,
  graphWorkspaceDefaultBasePath,
  graphWorkspaceResourceDescriptorOf,
  normalizeGraphWorkspaceConfig,
  normalizeGraphWorkspaceFilesystem,
  normalizeGraphWorkspaceSandbox,
} from "../../../../src/engine/workspaces";
import { GraphInputError } from "../../../../src/engine/errors/GraphInputError";
import { createRamGraphAdapter } from "../../../../src/ram";

const SENTINEL_VALUE = "sentinel-secret-value-do-not-leak";
const SECRET_REF = "secret://workspace/api-key";

const created: string[] = [];

function temporaryBasePath(): string {
  const path = join(tmpdir(), `saa-2677-ws-${randomUUID()}`);
  created.push(path);
  return path;
}

afterEach(async () => {
  while (created.length) {
    await rm(created.pop()!, { recursive: true, force: true });
  }
});

describe("F1 secret leakage — configuration gate", () => {
  it("rejects a raw sandbox env map wherever it is authored", () => {
    expect(() =>
      normalizeGraphWorkspaceSandbox({
        env: { API_KEY: SENTINEL_VALUE },
      } as never)
    ).toThrow(GraphInputError);

    expect(() =>
      normalizeGraphWorkspaceConfig({
        name: "raw-env",
        sandbox: { env: { API_KEY: SENTINEL_VALUE } } as never,
      })
    ).toThrow(GraphInputError);

    expect(() =>
      graphWorkspaceConfigFromParameters(
        { env: { API_KEY: SENTINEL_VALUE } },
        "raw-env-node"
      )
    ).toThrow(GraphInputError);

    expect(() =>
      graphWorkspaceConfigFromParameters(
        { sandbox: { env: { API_KEY: SENTINEL_VALUE } } },
        "raw-env-node"
      )
    ).toThrow(GraphInputError);
  });

  it("emits only sorted envKeys on the JSON-safe descriptor", () => {
    const basePath = temporaryBasePath();
    const config = normalizeGraphWorkspaceConfig({
      name: "descriptor-only-keys",
      filesystem: { basePath },
      sandbox: {
        envRefs: {
          ZED_TOKEN: "secret://workspace/zed",
          API_KEY: SECRET_REF,
        },
      },
    });

    const descriptor = graphWorkspaceResourceDescriptorOf(config);
    const sandbox = descriptor.sandbox as Record<string, unknown>;
    expect(sandbox.envKeys).toEqual(["API_KEY", "ZED_TOKEN"]);
    expect(sandbox.env).toBeUndefined();
    expect(sandbox.envRefs).toBeUndefined();

    const serialized = JSON.stringify(descriptor);
    expect(serialized).not.toContain(SENTINEL_VALUE);
    expect(serialized).not.toContain(SECRET_REF);
    expect(serialized).not.toContain("secret://workspace/zed");
  });

  it("persists only envRefs and never a resolved secret value (F1 end-to-end)", async () => {
    const adapter = await createRamGraphAdapter(`saa-2677-f1-${randomUUID()}`);
    const service = new GraphWorkspaceService({ adapter });
    const basePath = temporaryBasePath();

    const row = await service.createWorkspace({
      name: "persisted-refs",
      filesystem: { basePath },
      sandbox: {
        workingDirectory: basePath,
        isolation: "none",
        envRefs: { API_KEY: SECRET_REF },
      },
    });

    const sandbox = row.sandbox as Record<string, unknown>;
    expect(sandbox.envRefs).toEqual({ API_KEY: SECRET_REF });
    expect(sandbox.env).toBeUndefined();
    const persisted = JSON.stringify(sandbox);
    expect(persisted).not.toContain(SENTINEL_VALUE);
    // The reference itself is the only env-shaped data that may persist.
    expect(persisted).toContain(SECRET_REF);
  });

  it("rejects a raw env secret before writing any row", async () => {
    const adapter = await createRamGraphAdapter(`saa-2677-f1-reject-${randomUUID()}`);
    const service = new GraphWorkspaceService({ adapter });
    await expect(
      service.createWorkspace({
        name: "raw-env-row",
        sandbox: { env: { API_KEY: SENTINEL_VALUE } } as never,
      })
    ).rejects.toBeInstanceOf(GraphInputError);
    await expect(service.listWorkspaces()).resolves.toEqual([]);
  });
});

describe("F3 containment bypass — allowedPaths", () => {
  const basePath = "/tmp/saa-2677-contained";

  it.each([
    ["an absolute path", "/etc"],
    ["a home-relative path", "~/secrets"],
    ["a home path", "~"],
    ["a parent traversal", "../escape"],
    ["a nested parent traversal", "sub/../../escape"],
  ])("rejects %s that widens a contained filesystem", (_label, entry) => {
    expect(() =>
      normalizeGraphWorkspaceFilesystem({ basePath, allowedPaths: [entry] })
    ).toThrow(GraphInputError);
  });

  it("keeps a safe relative entry inside the base path", () => {
    const normalized = normalizeGraphWorkspaceFilesystem({
      basePath,
      allowedPaths: ["sub"],
    });
    expect(normalized.allowedPaths).toEqual(["sub"]);
    expect(normalized.contained).toBe(true);
  });

  it("allows a widening entry only when a host allowlist covers it", () => {
    const normalized = normalizeGraphWorkspaceFilesystem(
      { basePath, allowedPaths: ["/opt/shared"] },
      { allowedPathAllowlist: ["/opt"] }
    );
    expect(normalized.allowedPaths).toEqual(["/opt/shared"]);
  });

  it("does not require an allowlist when containment is explicitly disabled", () => {
    const normalized = normalizeGraphWorkspaceFilesystem({
      basePath,
      contained: false,
      allowedPaths: ["/opt/shared"],
    });
    expect(normalized.allowedPaths).toEqual(["/opt/shared"]);
  });
});

describe("F4 insecure defaults — working directory", () => {
  it("defaults an omitted sandbox workingDirectory to the filesystem base path", () => {
    const basePath = temporaryBasePath();
    const config = normalizeGraphWorkspaceConfig({
      name: "default-working-directory",
      filesystem: { basePath },
      sandbox: {},
    });
    expect(config.sandbox?.workingDirectory).toBe(resolve(basePath));
    // Never the repository-relative `<cwd>/.sandbox` default.
    expect(config.sandbox?.workingDirectory).not.toContain(".sandbox");
  });

  it("rejects a workingDirectory outside the contained base path", () => {
    const basePath = temporaryBasePath();
    expect(() =>
      normalizeGraphWorkspaceConfig({
        name: "escape-working-directory",
        filesystem: { basePath },
        sandbox: { workingDirectory: "/etc" },
      })
    ).toThrow(GraphInputError);
  });

  it("rejects a '~' working directory outright", () => {
    const basePath = temporaryBasePath();
    expect(() =>
      normalizeGraphWorkspaceConfig({
        name: "tilde-working-directory",
        filesystem: { basePath },
        sandbox: { workingDirectory: "~" },
      })
    ).toThrow(GraphInputError);
  });

  it("resolves a relative workingDirectory inside the controlled root", () => {
    const basePath = temporaryBasePath();
    const config = normalizeGraphWorkspaceConfig({
      name: "relative-working-directory",
      filesystem: { basePath },
      sandbox: { workingDirectory: "sub/dir" },
    });
    expect(config.sandbox?.workingDirectory).toBe(resolve(basePath, "sub/dir"));
  });

  it("widens the working directory only through a host allowlist", () => {
    const basePath = temporaryBasePath();
    const approved = temporaryBasePath();
    const config = normalizeGraphWorkspaceConfig(
      {
        name: "allowlisted-working-directory",
        filesystem: { basePath },
        sandbox: { workingDirectory: approved },
      },
      { allowedPathAllowlist: [approved] }
    );
    expect(config.sandbox?.workingDirectory).toBe(resolve(approved));
  });
});

describe("F5 unbounded timeout — clamping", () => {
  it("clamps an enormous timeout to the backend ceiling (<= 30s)", () => {
    expect(clampGraphWorkspaceTimeoutMs(2_000_000_000)).toBeLessThanOrEqual(
      30_000
    );
    expect(clampGraphWorkspaceTimeoutMs(2_000_000_000)).toBe(30_000);
  });

  it("clamps a normalized sandbox timeout to the backend ceiling", () => {
    const sandbox = normalizeGraphWorkspaceSandbox(
      { timeoutMs: 2_000_000_000 },
      { filesystemBasePath: temporaryBasePath() }
    );
    expect(sandbox.timeoutMs).toBeLessThanOrEqual(30_000);
  });

  it("keeps a small positive timeout and defaults a non-positive one", () => {
    expect(clampGraphWorkspaceTimeoutMs(2_500)).toBe(2_500);
    expect(clampGraphWorkspaceTimeoutMs(0)).toBe(30_000);
    expect(clampGraphWorkspaceTimeoutMs(-1)).toBe(30_000);
    expect(clampGraphWorkspaceTimeoutMs("not-a-number")).toBe(30_000);
  });
});

describe("F7 predictable tmp path — collision resistance and permissions", () => {
  it("gives colliding slugs distinct base paths with a 12-char hash", () => {
    const slash = graphWorkspaceDefaultBasePath("a/b");
    const dash = graphWorkspaceDefaultBasePath("a-b");
    expect(slash).not.toBe(dash);
    const suffix = new RegExp(
      `-[0-9a-f]{${GRAPH_WORKSPACE_DEFAULT_BASE_PATH_HASH_LENGTH}}$`
    );
    expect(slash).toMatch(suffix);
    expect(dash).toMatch(suffix);
    expect(graphWorkspaceDefaultBasePath("a/b")).toBe(slash);
  });

  it("creates a managed default dir with mode 0o700", async () => {
    const target = join(
      tmpdir(),
      GRAPH_WORKSPACE_DEFAULT_ROOT_DIR,
      `mode-${randomUUID()}`
    );
    created.push(target);
    await ensureGraphWorkspaceBasePath(target);
    const stat = await lstat(target);
    expect(stat.isDirectory()).toBe(true);
    expect(stat.mode & 0o777).toBe(GRAPH_WORKSPACE_DEFAULT_DIR_MODE);
  });

  it("rejects a symlinked component under the managed root", async () => {
    const root = join(tmpdir(), GRAPH_WORKSPACE_DEFAULT_ROOT_DIR);
    await mkdir(root, { recursive: true });
    const link = join(root, `symlink-${randomUUID()}`);
    const real = temporaryBasePath();
    await mkdir(real, { recursive: true });
    await symlink(real, link, "dir");
    created.push(link);
    await expect(
      ensureGraphWorkspaceBasePath(join(link, "child"))
    ).rejects.toBeInstanceOf(GraphInputError);
  });
});
