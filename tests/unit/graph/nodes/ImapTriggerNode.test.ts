/**
 * @module as-graph/tests/unit/graph/nodes/ImapTriggerNode.test
 * @summary P4-03 unit coverage for the `core.trigger.imap` node's manifest and
 * credential fail-closed path (no server connection is attempted).
 */
import { describe, it, expect } from "@jest/globals";

import {
  GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND,
  ImapTriggerNode,
} from "../../../../src/node";
import { executeNode, nodeExecutionRequest } from "../engine-fixtures";
import { buildNodeContext } from "./node-test-utils";

async function graphCodeOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    return (error as { graphCode?: string }).graphCode ?? "unknown";
  }
  throw new Error("expected the node execution to reject");
}

function run(parameters: Record<string, unknown>) {
  const context = buildNodeContext("core.trigger.imap", { parameters });
  return executeNode(ImapTriggerNode, nodeExecutionRequest({}), context);
}

describe("core.trigger.imap manifest", () => {
  it("publishes the Trigger category", () => {
    const manifest = GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND["core.trigger.imap"];
    expect(manifest).toBeDefined();
    expect(manifest.display.category).toBe("Trigger");
    expect(manifest.outputs.map((port) => port.id)).toEqual(
      expect.arrayContaining(["payload", "message", "uid", "subject", "from"])
    );
  });

  it("exposes credentialRef as a non-port credential parameter", () => {
    const manifest = GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND["core.trigger.imap"];
    const credential = manifest.parameters.find(
      (parameter) => parameter.id === "credentialRef"
    );
    expect(credential).toBeDefined();
    expect(credential?.type).toBe("credential");
    expect(manifest.inputs.map((port) => port.id)).not.toContain(
      "credentialRef"
    );
    expect(manifest.outputs.map((port) => port.id)).not.toContain(
      "credentialRef"
    );
  });
});

describe("core.trigger.imap credential fail-closed", () => {
  it("requires a host before connecting", async () => {
    await expect(graphCodeOf(run({}))).resolves.toBe(
      "GRAPH_IMAP_HOST_REQUIRED"
    );
  });

  it("requires a user and password/token before connecting", async () => {
    await expect(
      graphCodeOf(run({ host: "imap.example.test" }))
    ).resolves.toBe("GRAPH_IMAP_CREDENTIALS_REQUIRED");
  });

  it("rejects a partial credential (user but no secret)", async () => {
    await expect(
      graphCodeOf(run({ host: "imap.example.test", mailbox: "INBOX" }))
    ).resolves.toBe("GRAPH_IMAP_CREDENTIALS_REQUIRED");
  });
});
