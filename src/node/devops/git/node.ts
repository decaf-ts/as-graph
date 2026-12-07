/**
 * @module as-graph/nodes/devops/git
 * @summary Local Git DevOps node declaration (`core.devops.git`).
 * @description Drives local repository operations (clone, init, status, add,
 * commit, pull, push, checkout, branch, log, currentBranch, remote) through the
 * reusable `@decaf-ts/integrations/devops/git` service. Commands run as argv
 * arrays in the configured `directory`; the optional `git` credential supplies
 * HTTPS username/token material, which is applied only to the individual
 * network command (and stripped from `origin` immediately after a credentialed
 * clone). Local commit/status operations need no credential.
 */
import { dirname, basename } from "node:path";
import { model, required, option } from "@decaf-ts/decorator-validation";
import { uielement } from "@decaf-ts/ui-decorators";
import { input, node, output } from "../../../shared/graph";
import { GraphNode } from "../../base";
import type {
  GraphExecutionValues,
  GraphNodeExecutionRequest,
} from "../../../engine/types";
import { GraphExecutionError } from "../../../engine/errors/GraphExecutionError";
import type { GraphExecutionContext } from "../../../engine/execution/GraphExecutionContext";
import {
  GitError,
  GitService,
  type GitCommitSummary,
} from "@decaf-ts/integrations/devops/git";
import {
  asBoolean,
  asNonEmptyString,
  asNumber,
  asRecord,
  parseCredentialJson,
  resolveNodeCredential,
} from "../../storage/support";

/** Operation the node performs on the local repository. */
export type GitOperation =
  | "clone"
  | "init"
  | "status"
  | "add"
  | "commit"
  | "pull"
  | "push"
  | "checkout"
  | "branch"
  | "log"
  | "currentBranch"
  | "remote";

/** Inputs accepted by the Git node. */
export type GitNodeInput = Record<string, unknown>;

/** Outputs produced by the Git node. */
export interface GitNodeOutput {
  /** Raw operation result (or parsed summary). */
  result: unknown;
  stdout?: string;
  stderr?: string;
  branch?: string;
  changes?: string[];
  commits?: GitCommitSummary[];
  commit?: string;
}

const OPERATIONS: GitOperation[] = [
  "clone",
  "init",
  "status",
  "add",
  "commit",
  "pull",
  "push",
  "checkout",
  "branch",
  "log",
  "currentBranch",
  "remote",
];

/** Normalizes the optional `git` credential into auth material. */
function gitAuth(
  secret: string | Record<string, unknown> | undefined
): { username?: string; token?: string } {
  if (!secret) return {};
  if (typeof secret !== "string") {
    return {
      username: asNonEmptyString(secret["username"]) ?? asNonEmptyString(secret["user"]),
      token:
        asNonEmptyString(secret["token"]) ??
        asNonEmptyString(secret["password"]),
    };
  }
  if (!secret.trim().startsWith("{")) return { token: secret };
  const parsed = parseCredentialJson(secret, "Git");
  return {
    username: asNonEmptyString(parsed["username"]) ?? asNonEmptyString(parsed["user"]),
    token:
      asNonEmptyString(parsed["token"]) ?? asNonEmptyString(parsed["password"]),
  };
}

/** Applies username/token material to an HTTPS URL; other URLs pass through unchanged. */
function authenticatedUrl(
  url: string,
  auth: { username?: string; token?: string }
): string {
  if (!auth.token && !auth.username) return url;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return url;
  }
  if (parsed.protocol !== "https:") return url;
  if (auth.username) parsed.username = auth.username;
  else if (!parsed.username) parsed.username = "git";
  if (auth.token) parsed.password = auth.token;
  return parsed.toString();
}

/** Parses the `files` config (array or comma-separated string). */
function filesOf(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((entry) => String(entry)).filter((entry) => entry.length > 0);
  }
  if (typeof value === "string") {
    return value
      .split(",")
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0);
  }
  return ["."];
}

/** Coerces an env config value (JSON string or object) into a string map. */
function envOf(value: unknown): Record<string, string> | undefined {
  if (value === undefined || value === null) return undefined;
  let record: Record<string, unknown> | undefined;
  if (typeof value === "string") {
    try {
      record = asRecord(JSON.parse(value) as unknown);
    } catch {
      throw new GraphExecutionError(
        "Git node env must be a JSON object",
        "GRAPH_GIT_OPERATION_FAILED"
      );
    }
  } else {
    record = asRecord(value);
  }
  if (!record) return undefined;
  const env: Record<string, string> = {};
  for (const [key, entry] of Object.entries(record)) {
    if (entry === undefined || entry === null) continue;
    env[key] = String(entry);
  }
  return env;
}

/**
 * Git node (`core.devops.git`): local repository automation.
 */
@node("core.devops.git", {
  kind: "core.devops.git",
  category: "DevOps",
  color: "#f1502f",
  icon: "ti-git-branch",
  width: 96,
  height: 96,
  labels: ["devops", "git", "repository", "commit", "clone"],
  metadata: {
    title: "graph.node.devops.git.name",
    description: "graph.node.devops.git.description",
  },
})
@model()
export class GitNode extends GraphNode<GitNodeInput, GitNodeOutput> {
  /** Default data input: used as the commit message when `message` is unset. */
  @input({ handle: "value" })
  value?: unknown;

  /**
   * Executes the configured local Git operation.
   *
   * @param request - Execution request carrying the optional `git` credential reference.
   * @param context - Node execution context forwarded to the ctx-bound credential resolver.
   * @returns Execution values with the raw/intermediate result and mirrored outputs.
   * @throws {GraphExecutionError} with code `GRAPH_GIT_DIRECTORY_REQUIRED`, `GRAPH_GIT_URL_REQUIRED`, `GRAPH_GIT_MESSAGE_REQUIRED`, or `GRAPH_GIT_OPERATION_FAILED`.
   */
  override async execute(
    request: GraphNodeExecutionRequest<GitNodeInput>,
    context: GraphExecutionContext
  ): Promise<GraphExecutionValues> {
    const directory = asNonEmptyString(this.directory);
    if (!directory) {
      throw new GraphExecutionError(
        "Git node requires a directory",
        "GRAPH_GIT_DIRECTORY_REQUIRED"
      );
    }
    const operation = OPERATIONS.includes(this.operation)
      ? this.operation
      : "status";
    const resolved = await resolveNodeCredential(
      context,
      request.credentials,
      "git",
      false,
      "Git"
    );
    const auth = gitAuth(resolved);
    const env = envOf(this.env);
    const service = new GitService({ cwd: directory, env });
    const remote = asNonEmptyString(this.remote) ?? "origin";
    const branch = asNonEmptyString(this.branch);
    try {
      switch (operation) {
        case "clone": {
          const url = asNonEmptyString(this.url);
          if (!url) {
            throw new GraphExecutionError(
              "Git node clone requires a URL",
              "GRAPH_GIT_URL_REQUIRED"
            );
          }
          const cloneService = new GitService({ cwd: dirname(directory), env });
          const cloned = await cloneService.clone(authenticatedUrl(url, auth), {
            directory: basename(directory),
            branch,
            depth: asNumber(this.depth),
          });
          if (auth.token || auth.username) {
            await service.setRemoteUrl("origin", url).catch(() => undefined);
          }
          return { result: cloned, branch: cloned.branch };
        }
        case "init": {
          await service.init({
            initialBranch: asNonEmptyString(this.initialBranch),
          });
          const status = await service.status();
          return { result: status, branch: status.branch };
        }
        case "status": {
          const status = await service.status();
          return {
            result: status,
            branch: status.branch,
            changes: status.changes,
          };
        }
        case "add": {
          const result = await service.add(filesOf(this.files));
          return { result: { added: filesOf(this.files) }, stdout: result.stdout, stderr: result.stderr };
        }
        case "commit": {
          const message =
            asNonEmptyString(this.message) ??
            asNonEmptyString(request.inputs?.["value"]);
          if (!message) {
            throw new GraphExecutionError(
              "Git node commit requires a message",
              "GRAPH_GIT_MESSAGE_REQUIRED"
            );
          }
          const result = await service.commit(message, {
            author: asNonEmptyString(this.author),
            allowEmpty: asBoolean(this.allowEmpty, false),
          });
          return {
            result,
            commit: result.commit,
            stdout: result.summary,
          };
        }
        case "pull": {
          const target = asNonEmptyString(this.url);
          const remoteOrUrl =
            target && (auth.token || auth.username)
              ? authenticatedUrl(target, auth)
              : target ??
                (auth.token || auth.username
                  ? authenticatedUrl(
                      await service
                        .remoteGetUrl(remote)
                        .catch(() => remote),
                      auth
                    )
                  : remote);
          const result = await service.pull({
            remote: remoteOrUrl,
            branch,
            rebase: asBoolean(this.rebase, false),
          });
          return { result, stdout: result.stdout, stderr: result.stderr };
        }
        case "push": {
          const target = asNonEmptyString(this.url);
          const result = await service.push({
            remote,
            branch,
            setUpstream: asBoolean(this.setUpstream, false),
            url: target
              ? authenticatedUrl(target, auth)
              : auth.token || auth.username
                ? authenticatedUrl(
                    await service.remoteGetUrl(remote).catch(() => remote),
                    auth
                  )
                : undefined,
          });
          return { result, stdout: result.stdout, stderr: result.stderr };
        }
        case "checkout": {
          const ref = asNonEmptyString(this.branch) ?? asNonEmptyString(this.ref);
          const result = await service.checkout(ref ?? "", {
            create: asBoolean(this.create, false),
          });
          return { result, stdout: result.stdout, stderr: result.stderr };
        }
        case "branch": {
          const result = await service.branch({
            all: asBoolean(this.all, false),
          });
          return { result, branch: result.current };
        }
        case "log": {
          const commits = await service.log({
            limit: asNumber(this.limit),
            ref: asNonEmptyString(this.ref),
          });
          return { result: commits, commits };
        }
        case "currentBranch": {
          const current = await service.currentBranch();
          return { result: current, branch: current };
        }
        case "remote": {
          const remotes = await service.remote();
          return { result: remotes };
        }
        default:
          throw new GraphExecutionError(
            `Git node operation '${operation}' is not supported`,
            "GRAPH_GIT_OPERATION_FAILED",
            { operation }
          );
      }
    } catch (error) {
      if (error instanceof GraphExecutionError) throw error;
      if (error instanceof GitError) {
        throw new GraphExecutionError(error.message, "GRAPH_GIT_OPERATION_FAILED", {
          reason: error.reason,
          operation: error.operation,
        });
      }
      throw new GraphExecutionError(
        `Git node operation '${operation}' failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
        "GRAPH_GIT_OPERATION_FAILED",
        { operation }
      );
    }
  }

  /** Operation to perform (default `status`). */
  @option(OPERATIONS)
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.devops.git.fields.operation.label",
    type: "select",
  })
  @input({ handle: "operation", userControlled: true })
  operation: GitOperation = "status";

  /** Working directory of the local repository (required). */
  @required()
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.devops.git.fields.directory.label",
    type: "string",
  })
  @input({ handle: "directory", userControlled: true })
  directory!: string;

  /** Repository URL for `clone` (and optional explicit target for `pull`/`push`). */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.devops.git.fields.url.label",
    type: "string",
  })
  @input({ handle: "url", userControlled: true })
  url?: string;

  /** Remote name (default `origin`). */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.devops.git.fields.remote.label",
    type: "string",
  })
  @input({ handle: "remote", userControlled: true })
  remote?: string;

  /** Branch or ref to use or check out. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.devops.git.fields.branch.label",
    type: "string",
  })
  @input({ handle: "branch", userControlled: true })
  branch?: string;

  /** Explicit ref for `checkout`/`log` when `branch` is not set. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.devops.git.fields.ref.label",
    type: "string",
  })
  @input({ handle: "ref", userControlled: true })
  ref?: string;

  /** Paths to stage for `add` (array or comma-separated; defaults to `.`). */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.devops.git.fields.files.label",
    type: "string",
  })
  @input({ handle: "files", userControlled: true })
  files?: string[] | string;

  /** Commit message for `commit` (falls back to the `value` input). */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.devops.git.fields.message.label",
    type: "textarea",
  })
  @input({ handle: "message", userControlled: true })
  message?: string;

  /** Commit author override as `"Name <email>"`. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.devops.git.fields.author.label",
    type: "string",
  })
  @input({ handle: "author", userControlled: true })
  author?: string;

  /** Allow an empty commit. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.devops.git.fields.allowEmpty.label",
    type: "boolean",
  })
  @input({ handle: "allowEmpty", userControlled: true })
  allowEmpty?: boolean;

  /** Set the upstream tracking reference on `push`. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.devops.git.fields.setUpstream.label",
    type: "boolean",
  })
  @input({ handle: "setUpstream", userControlled: true })
  setUpstream?: boolean;

  /** Rebase instead of merge on `pull`. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.devops.git.fields.rebase.label",
    type: "boolean",
  })
  @input({ handle: "rebase", userControlled: true })
  rebase?: boolean;

  /** Create a new branch on `checkout`. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.devops.git.fields.create.label",
    type: "boolean",
  })
  @input({ handle: "create", userControlled: true })
  create?: boolean;

  /** List all (including remote) branches for `branch`. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.devops.git.fields.all.label",
    type: "boolean",
  })
  @input({ handle: "all", userControlled: true })
  all?: boolean;

  /** Number of commits to return for `log` (default 20). */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.devops.git.fields.limit.label",
    type: "number",
  })
  @input({ handle: "limit", userControlled: true })
  limit?: number;

  /** Initial branch name for `init`. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.devops.git.fields.initialBranch.label",
    type: "string",
  })
  @input({ handle: "initialBranch", userControlled: true })
  initialBranch?: string;

  /** Shallow-clone depth for `clone`. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.devops.git.fields.depth.label",
    type: "number",
  })
  @input({ handle: "depth", userControlled: true })
  depth?: number;

  /** Extra environment variables for git (JSON object). */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.devops.git.fields.env.label",
    type: "textarea",
  })
  @input({ handle: "env", userControlled: true })
  env?: unknown;

  /** Operation result (raw or parsed summary). */
  @output({ handle: "result" })
  result?: unknown;

  /** Captured git standard output. */
  @output({ handle: "stdout" })
  stdout?: string;

  /** Captured git standard error. */
  @output({ handle: "stderr" })
  stderr?: string;

  /** Resolved/current branch. */
  @output({ handle: "branch" })
  branchOut?: string;

  /** Porcelain change lines (`status`). */
  @output({ handle: "changes", type: "array" })
  changes?: string[];

  /** Parsed commits (`log`). */
  @output({ handle: "commits", type: "array" })
  commits?: GitCommitSummary[];

  /** Short commit hash (`commit`). */
  @output({ handle: "commit" })
  commit?: string;
}
