/**
 * @module as-graph/nodes/devops/ssh
 * @summary Generic SSH command DevOps node declaration (`core.devops.ssh`).
 * @description Runs one non-interactive command over an SSH connection using
 * the reusable `@decaf-ts/integrations/devops/ssh` service (which wraps the
 * existing optional `ssh2` dependency). Connection details come from node
 * config; authentication material (password or private key + passphrase) is
 * resolved from the required `ssh` credential and never embedded in the
 * workflow document. Output is bounded per stream and a per-command timeout is
 * enforced. `hostFingerprint` enables strict SHA-256 host-key checking.
 */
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
  SshError,
  SshService,
  type SshExecResult,
} from "@decaf-ts/integrations/devops/ssh";
import {
  asNonEmptyString,
  asNumber,
  asRecord,
  parseCredentialJson,
  resolveNodeCredential,
} from "../../storage/support";

/** Operation the node supports (generic command execution). */
export type SshOperation = "exec";

/** Inputs accepted by the SSH node. */
export type SshNodeInput = Record<string, unknown>;

/** Outputs produced by the SSH node. */
export interface SshNodeOutput {
  /** `{ stdout, stderr, code, signal, truncated }` summary. */
  result: unknown;
  stdout?: string;
  stderr?: string;
  exitCode?: number | null;
}

/** Normalizes the resolved `ssh` credential into auth material. */
function sshAuth(
  secret: string | Record<string, unknown> | undefined
): { password?: string; privateKey?: string; passphrase?: string } {
  if (!secret) return {};
  if (typeof secret !== "string") {
    return {
      password: asNonEmptyString(secret["password"]),
      privateKey: asNonEmptyString(secret["privateKey"]),
      passphrase: asNonEmptyString(secret["passphrase"]),
    };
  }
  if (!secret.trim().startsWith("{")) return { password: secret };
  const parsed = parseCredentialJson(secret, "SSH");
  return {
    password: asNonEmptyString(parsed["password"]),
    privateKey: asNonEmptyString(parsed["privateKey"]),
    passphrase: asNonEmptyString(parsed["passphrase"]),
  };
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
        "SSH node env must be a JSON object",
        "GRAPH_SSH_OPERATION_FAILED"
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
 * SSH node (`core.devops.ssh`): executes a command on a remote host.
 *
 * Runs with the operator's SSH privileges, so the compiled catalogue marks the
 * kind `danger: true` / `requiresOptIn: true` (see `src/node/manifests.ts`).
 */
@node("core.devops.ssh", {
  kind: "core.devops.ssh",
  category: "DevOps",
  color: "#1e293b",
  icon: "ti-terminal",
  width: 96,
  height: 96,
  labels: ["devops", "ssh", "remote", "command"],
  metadata: {
    title: "graph.node.devops.ssh.name",
    description: "graph.node.devops.ssh.description",
  },
})
@model()
export class SshNode extends GraphNode<SshNodeInput, SshNodeOutput> {
  /** Default data input: piped to the remote command's standard input is not supported; kept for graph wiring consistency. */
  @input({ handle: "value" })
  value?: unknown;

  /**
   * Executes the configured SSH command.
   *
   * @param request - Execution request carrying the `ssh` credential reference.
   * @param context - Node execution context forwarded to the ctx-bound credential resolver.
   * @returns Execution values with the command `result` and mirrored `stdout`, `stderr`, `exitCode`.
   * @throws {GraphExecutionError} with code `GRAPH_SSH_CONNECTION_REQUIRED`, `GRAPH_SSH_COMMAND_REQUIRED`, or `GRAPH_SSH_OPERATION_FAILED`.
   */
  override async execute(
    request: GraphNodeExecutionRequest<SshNodeInput>,
    context: GraphExecutionContext
  ): Promise<GraphExecutionValues> {
    const host = asNonEmptyString(this.host);
    const username = asNonEmptyString(this.username);
    if (!host || !username) {
      throw new GraphExecutionError(
        "SSH node requires host and username",
        "GRAPH_SSH_CONNECTION_REQUIRED"
      );
    }
    const command = asNonEmptyString(this.command);
    if (!command) {
      throw new GraphExecutionError(
        "SSH node requires a command",
        "GRAPH_SSH_COMMAND_REQUIRED"
      );
    }
    const resolved = await resolveNodeCredential(
      context,
      request.credentials,
      "ssh",
      true,
      "SSH"
    );
    const auth = sshAuth(resolved);
    if (!auth.password && !auth.privateKey) {
      throw new GraphExecutionError(
        "SSH node credential must contain a password or private key",
        "GRAPH_SSH_CONNECTION_REQUIRED"
      );
    }
    const service = new SshService({
      host,
      port: asNumber(this.port) ?? 22,
      username,
      hostFingerprint: asNonEmptyString(this.hostFingerprint),
      ...auth,
    });
    let result: SshExecResult;
    try {
      result = await service.execute(command, {
        cwd: asNonEmptyString(this.cwd),
        env: envOf(this.env),
        timeoutMs: asNumber(this.timeoutMs) ?? 30_000,
        maxOutputBytes: asNumber(this.maxOutputBytes),
      });
    } catch (error) {
      if (error instanceof GraphExecutionError) throw error;
      if (error instanceof SshError) {
        const code =
          error.reason === "SSH_COMMAND_FAILED" ||
          error.reason === "SSH_TIMEOUT"
            ? "GRAPH_SSH_OPERATION_FAILED"
            : "GRAPH_SSH_CONNECTION_REQUIRED";
        throw new GraphExecutionError(error.message, code, {
          reason: error.reason,
        });
      }
      throw new GraphExecutionError(
        `SSH node command failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
        "GRAPH_SSH_OPERATION_FAILED"
      );
    }
    return {
      result: {
        stdout: result.stdout,
        stderr: result.stderr,
        code: result.code,
        signal: result.signal,
        truncated: result.truncated,
      },
      stdout: result.stdout,
      stderr: result.stderr,
      exitCode: result.code,
    };
  }

  /** Operation (only `exec` is supported). */
  @option(["exec"])
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.devops.ssh.fields.operation.label",
    type: "select",
  })
  @input({ handle: "operation", userControlled: true })
  operation: SshOperation = "exec";

  /** Remote host name or address (required). */
  @required()
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.devops.ssh.fields.host.label",
    type: "string",
  })
  @input({ handle: "host", userControlled: true })
  host!: string;

  /** Remote SSH port (default 22). */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.devops.ssh.fields.port.label",
    type: "number",
  })
  @input({ handle: "port", userControlled: true })
  port?: number;

  /** SSH account name (required). */
  @required()
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.devops.ssh.fields.username.label",
    type: "string",
  })
  @input({ handle: "username", userControlled: true })
  username!: string;

  /** Remote command to run (required). */
  @required()
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.devops.ssh.fields.command.label",
    type: "textarea",
  })
  @input({ handle: "command", userControlled: true })
  command!: string;

  /** Remote working directory (prefixed as a quoted `cd`). */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.devops.ssh.fields.cwd.label",
    type: "string",
  })
  @input({ handle: "cwd", userControlled: true })
  cwd?: string;

  /** Command timeout in milliseconds (default 30000). */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.devops.ssh.fields.timeoutMs.label",
    type: "number",
  })
  @input({ handle: "timeoutMs", userControlled: true })
  timeoutMs?: number;

  /** Maximum captured bytes per stream (default 1 MiB). */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.devops.ssh.fields.maxOutputBytes.label",
    type: "number",
  })
  @input({ handle: "maxOutputBytes", userControlled: true })
  maxOutputBytes?: number;

  /** Environment variables exported for the remote command (JSON object). */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.devops.ssh.fields.env.label",
    type: "textarea",
  })
  @input({ handle: "env", userControlled: true })
  env?: unknown;

  /** Expected SHA-256 host key fingerprint (hex, colons optional) for strict host checking. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.devops.ssh.fields.hostFingerprint.label",
    type: "string",
  })
  @input({ handle: "hostFingerprint", userControlled: true })
  hostFingerprint?: string;

  /** Command outcome summary. */
  @output({ handle: "result" })
  result?: unknown;

  /** Captured standard output (truncated to the configured cap). */
  @output({ handle: "stdout" })
  stdout?: string;

  /** Captured standard error (truncated to the configured cap). */
  @output({ handle: "stderr" })
  stderr?: string;

  /** Remote process exit code, or `null` when signalled. */
  @output({ handle: "exitCode", type: "number" })
  exitCode?: number | null;
}
