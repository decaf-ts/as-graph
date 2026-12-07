/**
 * @module as-graph/tests/integration/graph/nodes/devops/sshNodeLive
 * @summary P4-04 live SSH leg for the `core.devops.ssh` node.
 * @description No local sshd is booted in the agent environment, so this leg is
 * rung only when an operator supplies a real host/account/private key through
 * `AS_GRAPH_IT_SSH_HOST`, `AS_GRAPH_IT_SSH_USERNAME`, and
 * `AS_GRAPH_IT_SSH_PRIVATE_KEY`. When the variables are absent (the default
 * here) the case is an honest SKIP naming what is missing — it is never claimed
 * as a live PASS. Optional: `AS_GRAPH_IT_SSH_PORT`, `AS_GRAPH_IT_SSH_COMMAND`.
 */
import { describe } from "@jest/globals";
import { SshNode } from "../../../../../src/node/devops/ssh/node";
import {
  clearCredentials,
  credential,
  runNode,
  setCredential,
} from "../real-service-support";
import { credentialGatedIt, envValue } from "../credential-gated";

const REQUIRED_ENV = [
  "AS_GRAPH_IT_SSH_HOST",
  "AS_GRAPH_IT_SSH_USERNAME",
  "AS_GRAPH_IT_SSH_PRIVATE_KEY",
];

describe("core.devops.ssh live command execution", () => {
  credentialGatedIt(
    "executes a command against the operator-provided sshd",
    REQUIRED_ENV,
    async () => {
      const id = "it-ssh-live";
      setCredential(id, envValue("AS_GRAPH_IT_SSH_PRIVATE_KEY"), {
        credentialType: "ssh",
      });
      try {
        const command = process.env["AS_GRAPH_IT_SSH_COMMAND"] ?? "echo saa2881";
        const portRaw = process.env["AS_GRAPH_IT_SSH_PORT"];
        const output = await runNode(
          SshNode,
          "core.devops.ssh",
          {
            host: envValue("AS_GRAPH_IT_SSH_HOST"),
            username: envValue("AS_GRAPH_IT_SSH_USERNAME"),
            port: portRaw ? Number(portRaw) : undefined,
            command,
          },
          {},
          credential(id, "ssh")
        );
        expect(output.exitCode).toBe(0);
        expect(String(output.stdout).length).toBeGreaterThan(0);
      } finally {
        clearCredentials(id);
      }
    }
  );
});
