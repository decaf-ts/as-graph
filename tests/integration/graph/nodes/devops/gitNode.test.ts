/**
 * @module as-graph/tests/integration/graph/nodes/devops/gitNode
 * @summary P4-04 local-repository integration coverage for the
 * `core.devops.git` node: every local operation, clone from a local bare repo
 * (no network), and the typed error codes.
 * @description Drives the node through the production instantiation contract
 * against temporary directories and a `git init --bare` remote. Commits use an
 * explicit author/committer identity passed through the node `env` config, so
 * no global git state is touched.
 */
import { describe, it, expect, beforeAll, afterAll } from "@jest/globals";
import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { GitNode } from "../../../../../src/node/devops/git/node";
import { runNode } from "../real-service-support";

const KIND = "core.devops.git";
const ROOT = mkdtempSync(join(tmpdir(), "saa2881-git-node-"));

const IDENTITY = {
  GIT_AUTHOR_NAME: "SAA-2881 Tester",
  GIT_AUTHOR_EMAIL: "tester@example.test",
  GIT_COMMITTER_NAME: "SAA-2881 Tester",
  GIT_COMMITTER_EMAIL: "tester@example.test",
};

/** Runs git directly for fixture setup. */
function git(cwd: string, args: string[]): string {
  return execFileSync("git", args, {
    cwd,
    env: { ...process.env, ...IDENTITY },
    encoding: "utf8",
  }).trim();
}

beforeAll(() => {
  mkdirSync(ROOT, { recursive: true });
});

afterAll(() => {
  rmSync(ROOT, { recursive: true, force: true });
});

describe("core.devops.git local operations", () => {
  it("init → add → commit → status → log → currentBranch → branch → checkout", async () => {
    const directory = join(ROOT, "repo");
    mkdirSync(directory);

    const init = await runNode(GitNode, KIND, {
      operation: "init",
      directory,
      initialBranch: "main",
      env: IDENTITY,
    });
    expect(init.result).toBeDefined();

    writeFileSync(join(directory, "note.txt"), "hello\n", "utf8");
    const dirty = await runNode(GitNode, KIND, {
      operation: "status",
      directory,
      env: IDENTITY,
    });
    expect(dirty.changes).toContain("?? note.txt");
    expect((dirty.result as { clean: boolean }).clean).toBe(false);

    const added = await runNode(GitNode, KIND, {
      operation: "add",
      directory,
      files: ["."],
      env: IDENTITY,
    });
    expect(added.result).toEqual({ added: ["."] });

    const commit = await runNode(GitNode, KIND, {
      operation: "commit",
      directory,
      message: "initial commit",
      env: IDENTITY,
    });
    expect(typeof commit.commit).toBe("string");
    expect(commit.commit).toHaveLength(7);

    const clean = await runNode(GitNode, KIND, {
      operation: "status",
      directory,
      env: IDENTITY,
    });
    expect((clean.result as { clean: boolean }).clean).toBe(true);
    expect(clean.changes).toEqual([]);

    const current = await runNode(GitNode, KIND, {
      operation: "currentBranch",
      directory,
      env: IDENTITY,
    });
    expect(current.branch).toBe("main");
    expect(current.result).toBe("main");

    const branches = await runNode(GitNode, KIND, {
      operation: "branch",
      directory,
      env: IDENTITY,
    });
    expect(branches.branch).toBe("main");
    expect((branches.result as { branches: string[] }).branches).toContain(
      "main"
    );

    const log = await runNode(GitNode, KIND, {
      operation: "log",
      directory,
      limit: 5,
      env: IDENTITY,
    });
    expect(log.commits).toHaveLength(1);
    expect(log.commits?.[0]?.subject).toBe("initial commit");

    await runNode(GitNode, KIND, {
      operation: "checkout",
      directory,
      branch: "feature",
      create: true,
      env: IDENTITY,
    });
    const feature = await runNode(GitNode, KIND, {
      operation: "currentBranch",
      directory,
      env: IDENTITY,
    });
    expect(feature.branch).toBe("feature");

    await runNode(GitNode, KIND, {
      operation: "checkout",
      directory,
      branch: "main",
      env: IDENTITY,
    });
    const back = await runNode(GitNode, KIND, {
      operation: "currentBranch",
      directory,
      env: IDENTITY,
    });
    expect(back.branch).toBe("main");
  });

  it("clones/pushes/pulls through a local bare repository and reports status", async () => {
    const bare = join(ROOT, "bare.git");
    const seed = join(ROOT, "seed");
    execFileSync("git", ["init", "--bare", "-b", "main", bare], {
      env: { ...process.env, ...IDENTITY },
      encoding: "utf8",
    });
    mkdirSync(seed);
    git(seed, ["init", "-b", "main"]);
    writeFileSync(join(seed, "app.txt"), "v1\n", "utf8");
    git(seed, ["add", "."]);
    git(seed, ["commit", "-m", "seed"]);
    git(seed, ["remote", "add", "origin", bare]);
    git(seed, ["push", "-u", "origin", "main"]);

    const clones = join(ROOT, "clones");
    mkdirSync(clones);
    const directory = join(clones, "clone");
    const clone = await runNode(GitNode, KIND, {
      operation: "clone",
      directory,
      url: bare,
      env: IDENTITY,
    });
    expect(clone.result).toEqual({ directory, branch: undefined });
    expect(readFileSync(join(directory, "app.txt"), "utf8")).toBe("v1\n");

    const status = await runNode(GitNode, KIND, {
      operation: "status",
      directory,
      env: IDENTITY,
    });
    expect((status.result as { clean: boolean }).clean).toBe(true);

    const current = await runNode(GitNode, KIND, {
      operation: "currentBranch",
      directory,
      env: IDENTITY,
    });
    expect(current.branch).toBe("main");

    // Commit and push from the first clone, then clone again to prove the
    // commit reached the bare repo (no network).
    writeFileSync(join(directory, "app.txt"), "v2\n", "utf8");
    await runNode(GitNode, KIND, {
      operation: "add",
      directory,
      files: ["."],
      env: IDENTITY,
    });
    await runNode(GitNode, KIND, {
      operation: "commit",
      directory,
      message: "node push",
      env: IDENTITY,
    });
    await runNode(GitNode, KIND, {
      operation: "push",
      directory,
      branch: "main",
      setUpstream: true,
      env: IDENTITY,
    });

    const secondDirectory = join(clones, "clone2");
    await runNode(GitNode, KIND, {
      operation: "clone",
      directory: secondDirectory,
      url: bare,
      env: IDENTITY,
    });
    expect(readFileSync(join(secondDirectory, "app.txt"), "utf8")).toBe("v2\n");

    // Commit/push from the second clone, then pull it into the first.
    writeFileSync(join(secondDirectory, "app.txt"), "v3\n", "utf8");
    await runNode(GitNode, KIND, {
      operation: "add",
      directory: secondDirectory,
      files: ["."],
      env: IDENTITY,
    });
    await runNode(GitNode, KIND, {
      operation: "commit",
      directory: secondDirectory,
      message: "second push",
      env: IDENTITY,
    });
    await runNode(GitNode, KIND, {
      operation: "push",
      directory: secondDirectory,
      branch: "main",
      setUpstream: true,
      env: IDENTITY,
    });

    await runNode(GitNode, KIND, {
      operation: "pull",
      directory,
      remote: "origin",
      branch: "main",
      env: IDENTITY,
    });
    expect(readFileSync(join(directory, "app.txt"), "utf8")).toBe("v3\n");
  });
});

describe("core.devops.git error codes", () => {
  it("requires a directory", async () => {
    await expect(
      runNode(GitNode, KIND, { operation: "status" })
    ).rejects.toMatchObject({ graphCode: "GRAPH_GIT_DIRECTORY_REQUIRED" });
  });

  it("requires a URL to clone", async () => {
    const directory = join(ROOT, "no-url");
    mkdirSync(directory);
    await expect(
      runNode(GitNode, KIND, { operation: "clone", directory })
    ).rejects.toMatchObject({ graphCode: "GRAPH_GIT_URL_REQUIRED" });
  });

  it("requires a message to commit", async () => {
    const directory = join(ROOT, "no-message");
    mkdirSync(directory);
    git(directory, ["init", "-b", "main"]);
    await expect(
      runNode(GitNode, KIND, { operation: "commit", directory })
    ).rejects.toMatchObject({ graphCode: "GRAPH_GIT_MESSAGE_REQUIRED" });
  });

  it("maps a missing checkout ref to GRAPH_GIT_OPERATION_FAILED", async () => {
    const directory = join(ROOT, "no-ref");
    mkdirSync(directory);
    git(directory, ["init", "-b", "main"]);
    await expect(
      runNode(GitNode, KIND, { operation: "checkout", directory })
    ).rejects.toMatchObject({ graphCode: "GRAPH_GIT_OPERATION_FAILED" });
  });

  it("maps a non-repository directory to GRAPH_GIT_OPERATION_FAILED", async () => {
    const directory = join(ROOT, "not-a-repo");
    mkdirSync(directory);
    await expect(
      runNode(GitNode, KIND, { operation: "status", directory })
    ).rejects.toMatchObject({ graphCode: "GRAPH_GIT_OPERATION_FAILED" });
  });

  // SOURCE DEFECT (reported on SAA-2881; root cause in `GitService.remote()`):
  // the node's `remote` operation returns `{}` because it calls
  // `service.remote()` without `verbose`, and the service parses plain
  // `git remote` output as if it were `git remote -v`. Kept red until the
  // source is fixed upstream.
  it("remote() should return the configured remotes as name→URL", async () => {
    const directory = join(ROOT, "remote-op");
    mkdirSync(directory);
    git(directory, ["init", "-b", "main"]);
    git(directory, [
      "remote",
      "add",
      "origin",
      "https://example.test/acme/widgets.git",
    ]);

    const remotes = await runNode(GitNode, KIND, {
      operation: "remote",
      directory,
      env: IDENTITY,
    });
    expect(remotes.result).toEqual({
      origin: "https://example.test/acme/widgets.git",
    });
  });
});
