/**
 * @module as-graph/tests/unit/graph/nodes/FileTriggerNode.test
 * @summary P4-03 unit coverage for the `core.trigger.file` node under a temp
 * `GRAPH_FILE_IO_BASE`: emits the change descriptor, fails closed on unsafe
 * paths, maps the wait timeout to `GRAPH_TRIGGER_TIMEOUT`, and follows abort.
 */
import { describe, it, expect, beforeEach, afterEach } from "@jest/globals";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { FileTriggerNode } from "../../../../src/node";
import { executeNode, nodeExecutionRequest } from "../engine-fixtures";
import { buildNodeContext } from "./node-test-utils";

let base: string;
let previousBase: string | undefined;

beforeEach(async () => {
  previousBase = process.env["GRAPH_FILE_IO_BASE"];
  base = await mkdtemp(join(tmpdir(), "p4-03-file-node-"));
  process.env["GRAPH_FILE_IO_BASE"] = base;
  await mkdir(join(base, "watched"), { recursive: true });
});

afterEach(async () => {
  if (previousBase === undefined) delete process.env["GRAPH_FILE_IO_BASE"];
  else process.env["GRAPH_FILE_IO_BASE"] = previousBase;
  await rm(base, { recursive: true, force: true });
});

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function graphCodeOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    return (error as { graphCode?: string }).graphCode ?? "unknown";
  }
  throw new Error("expected the node execution to reject");
}

function run(
  parameters: Record<string, unknown>,
  options: { abortSignal?: AbortSignal } = {}
) {
  const context = buildNodeContext("core.trigger.file", {
    parameters,
    abortSignal: options.abortSignal,
  });
  return executeNode(FileTriggerNode, nodeExecutionRequest({}), context);
}

describe("core.trigger.file under GRAPH_FILE_IO_BASE", () => {
  it("emits the watched-file change descriptor", async () => {
    const pending = run({
      paths: "watched",
      match: "**/*.txt",
      recursive: true,
      debounceMs: 10,
      timeoutMs: 5_000,
    });
    await delay(50);
    await writeFile(join(base, "watched", "report.txt"), "hello");
    const result = (await pending) as {
      event: string;
      path: string;
      absolutePath: string;
      size?: number;
      modifiedAt?: string;
      payload: { event: string; absolutePath: string };
    };
    const expected = join(base, "watched", "report.txt");
    expect(result.event).toBe("change");
    expect(result.absolutePath).toBe(expected);
    expect(result.path.endsWith(join("watched", "report.txt"))).toBe(true);
    expect(result.size).toBe(5);
    expect(typeof result.modifiedAt).toBe("string");
    expect(result.payload.event).toBe("change");
    expect(result.payload.absolutePath).toBe(expected);
  });

  it("fails closed on a traversal path", async () => {
    await expect(
      graphCodeOf(run({ paths: "../evil", timeoutMs: 2_000 }))
    ).resolves.toBe("GRAPH_FILE_PATH_FORBIDDEN");
  });

  it("fails closed on an absolute forbidden path", async () => {
    await expect(
      graphCodeOf(run({ paths: "/etc/passwd", timeoutMs: 2_000 }))
    ).resolves.toBe("GRAPH_FILE_PATH_FORBIDDEN");
  });

  it("requires at least one path", async () => {
    await expect(graphCodeOf(run({ timeoutMs: 2_000 }))).resolves.toBe(
      "GRAPH_FILE_TRIGGER_PATH_REQUIRED"
    );
  });

  it("maps the wait timeout to GRAPH_TRIGGER_TIMEOUT", async () => {
    await expect(
      graphCodeOf(run({ paths: "watched", timeoutMs: 80 }))
    ).resolves.toBe("GRAPH_TRIGGER_TIMEOUT");
  });

  it("maps an aborted wait to GRAPH_TRIGGER_ABORTED", async () => {
    const controller = new AbortController();
    const pending = run(
      { paths: "watched", timeoutMs: 5_000 },
      { abortSignal: controller.signal }
    );
    setTimeout(() => controller.abort(), 20);
    await expect(graphCodeOf(pending)).resolves.toBe("GRAPH_TRIGGER_ABORTED");
  });
});
