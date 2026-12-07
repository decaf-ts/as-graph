/**
 * @module as-graph/tests/integration/graph/nodes/devops/sshNode
 * @summary P4-04 integration coverage for the `core.devops.ssh` node.
 * @description The node is driven through the production instantiation
 * contract with the ctx-bound credential registry; the underlying
 * `@decaf-ts/integrations/devops/ssh` service is replaced with a local double
 * (`jest.mock`) so no network or live sshd is involved. This proves the node's
 * config/credential plumbing, output mirroring and typed error mapping. The
 * real transport/pooling is covered by the integrations SSH unit suite; a live
 * sshd leg is registered only when a booted host is supplied (see
 * `sshNodeLive.test.ts`).
 */
import { describe, it, expect, jest, beforeEach, afterEach } from "@jest/globals";

jest.mock("@decaf-ts/integrations/devops/ssh", () => {
  class MockSshError extends Error {
    readonly reason: string;
    readonly details?: Record<string, unknown>;

    constructor(
      message: string,
      reason: string,
      details?: Record<string, unknown>
    ) {
      super(message);
      this.name = "SshError";
      this.reason = reason;
      this.details = details;
    }
  }

  interface ExecResult {
    stdout: string;
    stderr: string;
    code: number | null;
    signal?: string;
    truncated: boolean;
  }

  const state: {
    config?: Record<string, unknown>;
    execArgs?: { command: string; options: Record<string, unknown> };
    execute: (command: string, options: Record<string, unknown>) => Promise<ExecResult>;
  } = {
    execute: async () => ({
      stdout: "",
      stderr: "",
      code: 0,
      truncated: false,
    }),
  };

  class MockSshService {
    constructor(config: Record<string, unknown>) {
      state.config = config;
    }

    async execute(
      command: string,
      options: Record<string, unknown>
    ): Promise<ExecResult> {
      state.execArgs = { command, options };
      return state.execute(command, options);
    }

    async connect(): Promise<Record<string, never>> {
      return {};
    }

    async close(): Promise<void> {
      return undefined;
    }
  }

  return { SshService: MockSshService, SshError: MockSshError, __state: state };
});

import * as sshModule from "@decaf-ts/integrations/devops/ssh";

import { SshNode } from "../../../../../src/node/devops/ssh/node";
import {
  clearCredentials,
  credential,
  runNode,
  setCredential,
} from "../real-service-support";

type MockSshState = {
  config?: Record<string, unknown>;
  execArgs?: { command: string; options: Record<string, unknown> };
  execute: (
    command: string,
    options: Record<string, unknown>
  ) => Promise<{
    stdout: string;
    stderr: string;
    code: number | null;
    signal?: string;
    truncated: boolean;
  }>;
};

const mockSsh = (sshModule as unknown as { __state: MockSshState }).__state;
const MockSshError = sshModule.SshError as unknown as new (
  message: string,
  reason: string,
  details?: Record<string, unknown>
) => Error & { reason: string };

const KIND = "core.devops.ssh";
let counter = 0;
const registered: string[] = [];

function sshCredential(secret: unknown): ReturnType<typeof credential> {
  counter += 1;
  const id = `it-ssh-${counter}`;
  setCredential(id, secret as never, { credentialType: "ssh" });
  registered.push(id);
  return credential(id, "ssh");
}

beforeEach(() => {
  mockSsh.config = undefined;
  mockSsh.execArgs = undefined;
  mockSsh.execute = async () => ({
    stdout: "",
    stderr: "",
    code: 0,
    truncated: false,
  });
});

afterEach(() => {
  clearCredentials(...registered.splice(0));
});

describe("core.devops.ssh exec", () => {
  it("runs a command and mirrors stdout/stderr/exit code", async () => {
    mockSsh.execute = async () => ({
      stdout: "Linux host 6.0\n",
      stderr: "warn\n",
      code: 0,
      truncated: false,
    });
    const creds = sshCredential("hunter2");

    const output = await runNode(
      SshNode,
      KIND,
      {
        host: "example.test",
        port: 2222,
        username: "ada",
        command: "uname -a",
        cwd: "/srv/app",
        timeoutMs: 5000,
        maxOutputBytes: 4096,
        hostFingerprint: "aa:bb:cc",
        env: { FOO: "bar" },
      },
      {},
      creds
    );

    expect(mockSsh.config).toMatchObject({
      host: "example.test",
      port: 2222,
      username: "ada",
      password: "hunter2",
      hostFingerprint: "aa:bb:cc",
    });
    expect(mockSsh.execArgs).toEqual({
      command: "uname -a",
      options: {
        cwd: "/srv/app",
        env: { FOO: "bar" },
        timeoutMs: 5000,
        maxOutputBytes: 4096,
      },
    });
    expect(output.stdout).toBe("Linux host 6.0\n");
    expect(output.stderr).toBe("warn\n");
    expect(output.exitCode).toBe(0);
    expect(output.result).toEqual({
      stdout: "Linux host 6.0\n",
      stderr: "warn\n",
      code: 0,
      signal: undefined,
      truncated: false,
    });
  });

  it("passes a truncated flag through", async () => {
    mockSsh.execute = async () => ({
      stdout: "abcd",
      stderr: "",
      code: 0,
      truncated: true,
    });
    const output = await runNode(
      SshNode,
      KIND,
      { host: "h", username: "u", command: "big", maxOutputBytes: 4 },
      {},
      sshCredential("pw")
    );
    expect((output.result as { truncated: boolean }).truncated).toBe(true);
  });

  it("parses JSON credential auth material (private key + passphrase)", async () => {
    const creds = sshCredential(
      JSON.stringify({ privateKey: "PRIVATE", passphrase: "phrase" })
    );
    await runNode(
      SshNode,
      KIND,
      { host: "h", username: "u", command: "id" },
      {},
      creds
    );
    expect(mockSsh.config).toMatchObject({
      privateKey: "PRIVATE",
      passphrase: "phrase",
    });
    expect(mockSsh.config?.password).toBeUndefined();
  });

  it("fails with GRAPH_SSH_CONNECTION_REQUIRED when host or username is missing", async () => {
    await expect(
      runNode(SshNode, KIND, { username: "u", command: "id" }, {}, sshCredential("pw"))
    ).rejects.toMatchObject({ graphCode: "GRAPH_SSH_CONNECTION_REQUIRED" });
    await expect(
      runNode(SshNode, KIND, { host: "h", command: "id" }, {}, sshCredential("pw"))
    ).rejects.toMatchObject({ graphCode: "GRAPH_SSH_CONNECTION_REQUIRED" });
    expect(mockSsh.execArgs).toBeUndefined();
  });

  it("fails with GRAPH_SSH_COMMAND_REQUIRED when no command is set", async () => {
    await expect(
      runNode(
        SshNode,
        KIND,
        { host: "h", username: "u", command: "   " },
        {},
        sshCredential("pw")
      )
    ).rejects.toMatchObject({ graphCode: "GRAPH_SSH_COMMAND_REQUIRED" });
  });

  it("fails with GRAPH_SSH_CONNECTION_REQUIRED when the credential has no auth material", async () => {
    await expect(
      runNode(SshNode, KIND, { host: "h", username: "u", command: "id" }, {}, sshCredential({}))
    ).rejects.toMatchObject({ graphCode: "GRAPH_SSH_CONNECTION_REQUIRED" });
  });

  it("requires the ssh credential reference", async () => {
    await expect(
      runNode(SshNode, KIND, { host: "h", username: "u", command: "id" }, {}, {})
    ).rejects.toMatchObject({ graphCode: "GRAPH_CREDENTIAL_MISSING" });
  });

  it("maps an invalid env config to GRAPH_SSH_OPERATION_FAILED", async () => {
    await expect(
      runNode(
        SshNode,
        KIND,
        { host: "h", username: "u", command: "id", env: "not-json" },
        {},
        sshCredential("pw")
      )
    ).rejects.toMatchObject({ graphCode: "GRAPH_SSH_OPERATION_FAILED" });
  });

  it("maps service connection failures to GRAPH_SSH_CONNECTION_REQUIRED", async () => {
    mockSsh.execute = async () => {
      throw new MockSshError("refused", "SSH_CONNECTION_FAILED");
    };
    await expect(
      runNode(SshNode, KIND, { host: "h", username: "u", command: "id" }, {}, sshCredential("pw"))
    ).rejects.toMatchObject({ graphCode: "GRAPH_SSH_CONNECTION_REQUIRED" });
  });

  it.each(["SSH_COMMAND_FAILED", "SSH_TIMEOUT"])(
    "maps service %s failures to GRAPH_SSH_OPERATION_FAILED",
    async (reason) => {
      mockSsh.execute = async () => {
        throw new MockSshError("failed", reason);
      };
      await expect(
        runNode(SshNode, KIND, { host: "h", username: "u", command: "id" }, {}, sshCredential("pw"))
      ).rejects.toMatchObject({ graphCode: "GRAPH_SSH_OPERATION_FAILED" });
    }
  );
});
