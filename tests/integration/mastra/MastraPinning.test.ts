/**
 * @module as-graph/tests/integration/mastra/MastraPinning
 * @summary Mastra pinning as a decaf layer (SAA-2616 / P1-03, report 08 §4).
 * @description Boots the real `@mastra/core` engine host and drives the shared
 * `GraphPinningService` through the run-scoped pin context:
 *
 * - pin → run → reuse: the pinned node is served from the pin, its step is not
 *   executed, and the run reports `pinned: true` (mirrors the local-lane
 *   assertions in `engine-workflows.test.ts`);
 * - invalidation: an input change or a node edit produces a new fingerprint,
 *   so the pin is not reused;
 * - dependency pin set: pinning a node with `includeDependencies` pins and
 *   reuses its upstream subtree;
 * - unpin: removes the pin so the next run executes the node again;
 * - binary holders: a pinned file outlives the producing run's own hold until
 *   the pin is removed;
 * - restart durability: pins written through the routed `pins` fs layer are
 *   readable through a freshly constructed persistence surface.
 *
 * The local lane is already covered by
 * `tests/integration/graph/engine-workflows.test.ts` (same assertions on the
 * reference interpreter); this suite is the Mastra half of the parity.
 */
import { afterAll, beforeAll, describe, expect, it } from "@jest/globals";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Test, type TestingModule } from "@nestjs/testing";

import { GraphExecutionEngine } from "../../../src/engine/execution/GraphExecutionEngine";
import { GraphExecutionPlanner } from "../../../src/engine/planning/GraphExecutionPlanner";
import { GraphPinningDependencyResolver } from "../../../src/engine/pinning/GraphPinningDependencyResolver";
import { GraphPinningPolicy } from "../../../src/engine/pinning/GraphPinningPolicy";
import { GraphPinningService } from "../../../src/engine/pinning/GraphPinningService";
import { createGraphBackendHost } from "../../../src/nest/graph/GraphBackendHost";
import { GraphExecutionModule } from "../../../src/nest/graph/GraphExecutionModule";
import { createMastraPersistence } from "../../../src/mastra/MastraPersistence";
import { document, edge, node, port } from "../../../src/workflows/builders";
import type { GraphExecutionResult } from "../../../src/engine/types";
import type { GraphWorkflowDocument } from "../../../src/shared/graph";
import { GraphExecutionEventType } from "../../../src/shared/graph/constants";
import type { GraphRun } from "../../../src/engine/runs/types";
import {
  linearDocument,
  resetGraphAdapters,
  resetGraphInjectables,
  resetGraphValueAdapter,
  resolveDocument,
} from "../../unit/graph/engine-fixtures";

jest.setTimeout(120000);

const OBSERVABILITY = "MASTRA__OBSERVABILITY__ENABLED";
// The environment composes `fsRoot` with the segment formatter, so the actual
// variable is `MASTRA__PERSISTENCE__FS_ROOT` (the docs' `FS__ROOT` spelling is
// not read by the accumulator).
const FS_ROOT = "MASTRA__PERSISTENCE__FS_ROOT";
const FILE_IO_BASE = "GRAPH_FILE_IO_BASE";

const PINNABLE = {
  enabled: true,
  strategy: "manual",
  includeDependencies: true,
} as const;

let moduleRef: TestingModule;
let engine: GraphExecutionEngine;
let persistenceRoot: string;
let fileRoot: string;
const previous = {
  observability: undefined as string | undefined,
  fsRoot: undefined as string | undefined,
  fileBase: undefined as string | undefined,
};

/**
 * A two-step code pipeline: `produce` doubles the seed, `consume` adds one.
 * Both nodes are pinnable; the code binding is part of the fingerprint, so a
 * changed binding invalidates a pin.
 */
function codePipeline(
  id: string,
  produceCode = "return $input.data * 2;",
  consumeCode = "return $input.data + 1;"
): GraphWorkflowDocument {
  return document({
    id,
    name: id,
    inputs: [port("seed")],
    outputs: [port("produced"), port("consumed")],
    nodes: [
      node(
        "produce",
        "core.utility.code",
        {},
        {
          metadata: { pinnable: PINNABLE },
          inputBindings: {
            code: { mode: "literal", value: produceCode },
          },
        }
      ),
      node(
        "consume",
        "core.utility.code",
        {},
        {
          metadata: { pinnable: PINNABLE },
          inputBindings: {
            code: { mode: "literal", value: consumeCode },
          },
        }
      ),
    ],
    edges: [
      edge("e1", ["workflow", "seed"], ["node", "produce", "data"]),
      edge("e2", ["node", "produce", "result"], ["node", "consume", "data"]),
      edge("e3", ["node", "produce", "result"], ["workflow", "produced"]),
      edge("e4", ["node", "consume", "result"], ["workflow", "consumed"]),
    ],
  });
}

/** Pins `nodeId` from a completed run through the public engine entrypoint. */
async function pinFromRun(
  result: GraphExecutionResult,
  nodeId: string,
  includeDependencies = false
): Promise<void> {
  const plan = await engine.planDocument(result.document);
  await engine.pinNode({
    document: result.document,
    plan,
    result,
    nodeId,
    includeDependencies,
  });
}

/** Unpins a node by workflow id without needing the original run result. */
async function unpin(workflowId: string, nodeId: string): Promise<number> {
  return engine.unpinRunNode({ workflowId } as unknown as GraphRun, nodeId);
}

beforeAll(async () => {
  previous.observability = process.env[OBSERVABILITY];
  previous.fsRoot = process.env[FS_ROOT];
  previous.fileBase = process.env[FILE_IO_BASE];
  persistenceRoot = await mkdtemp(join(tmpdir(), "as-graph-mastra-pins-"));
  fileRoot = await mkdtemp(join(tmpdir(), "as-graph-mastra-pin-files-"));
  process.env[OBSERVABILITY] = "false";
  process.env[FS_ROOT] = persistenceRoot;
  process.env[FILE_IO_BASE] = fileRoot;
  await writeFile(join(fileRoot, "pin.bin"), Buffer.from("pinned-bytes"));

  resetGraphInjectables();
  resetGraphValueAdapter();
  resetGraphAdapters();
  const [{ Mastra }, { InMemoryStore }] = await Promise.all([
    import("@mastra/core/mastra"),
    import("@mastra/core/storage"),
  ]);
  const runtime = new (Mastra as unknown as new (
    options: Record<string, unknown>
  ) => unknown)({
    storage: new (InMemoryStore as unknown as new () => unknown)(),
  });
  const host = await createGraphBackendHost({
    variant: "mastra",
    mastra: { mastra: runtime },
    base: {
      initAdapter: true,
      runs: { auth: "optional", allowAnonymousAccess: true },
      workflows: { auth: "optional", allowAnonymousAccess: true },
      catalogue: { auth: "optional" },
      engines: { auth: "optional" },
    },
  });
  moduleRef = await Test.createTestingModule({
    imports: [GraphExecutionModule.forRoot(host.moduleOptions)],
  }).compile();
  await moduleRef.init();
  engine = moduleRef.get(GraphExecutionEngine);
});

afterAll(async () => {
  await moduleRef?.close();
  await rm(persistenceRoot, { recursive: true, force: true }).catch(() => undefined);
  await rm(fileRoot, { recursive: true, force: true }).catch(() => undefined);
  for (const [name, value] of [
    [OBSERVABILITY, previous.observability],
    [FS_ROOT, previous.fsRoot],
    [FILE_IO_BASE, previous.fileBase],
  ] as const) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  resetGraphAdapters();
});

describe("Mastra pinning — reuse, invalidation and unpin", () => {
  it("serves a pinned node from the pin without executing it and reports pinned: true", async () => {
    const doc = codePipeline("mastra-pin-reuse");

    const first = await engine.execute(doc, { seed: 42 });
    expect(first.status).toBe("succeeded");
    expect(first.outputs).toEqual({ produced: 84, consumed: 85 });
    expect(first.nodeResults.produce.status).toBe("succeeded");

    await pinFromRun(first, "produce");

    const cached = await engine.execute(doc, { seed: 42 });

    expect(cached.status).toBe("succeeded");
    expect(cached.outputs).toEqual({ produced: 84, consumed: 85 });
    // The pinned step is not re-executed: the frame records a cache hit.
    expect(cached.nodeResults.produce.status).toBe("cached");
    expect(cached.nodeResults.produce.fromCache).toBe(true);
    expect(cached.nodeResults.produce.pinned).toBe(true);
    expect(cached.nodeResults.consume.status).toBe("succeeded");
    expect(cached.metadata).toMatchObject({
      pinned: true,
      pinnedNodes: expect.arrayContaining(["produce"]),
    });
    expect(
      cached.events.some(
        (event) =>
          event.type === GraphExecutionEventType.NODE_CACHE_HIT &&
          event.nodeId === "produce" &&
          (event.payload as { pinned?: boolean } | undefined)?.pinned === true
      )
    ).toBe(true);
  });

  it("invalidates the pin when the node's upstream input changes", async () => {
    const doc = codePipeline("mastra-pin-invalidate-input");

    const first = await engine.execute(doc, { seed: 1 });
    expect(first.outputs.produced).toBe(2);
    await pinFromRun(first, "produce");

    const changed = await engine.execute(doc, { seed: 2 });

    expect(changed.status).toBe("succeeded");
    expect(changed.outputs.produced).toBe(4);
    expect(changed.nodeResults.produce.fromCache).not.toBe(true);
    expect(changed.nodeResults.produce.status).toBe("succeeded");
  });

  it("invalidates the pin when the node itself is edited", async () => {
    const original = codePipeline("mastra-pin-invalidate-edit", "return $input.data * 2;");
    const first = await engine.execute(original, { seed: 5 });
    expect(first.outputs.produced).toBe(10);
    await pinFromRun(first, "produce");

    // Same workflow id, edited code binding: the fingerprint must change.
    const edited = codePipeline("mastra-pin-invalidate-edit", "return $input.data * 3;");
    const after = await engine.execute(edited, { seed: 5 });

    expect(after.status).toBe("succeeded");
    expect(after.outputs.produced).toBe(15);
    expect(after.nodeResults.produce.fromCache).not.toBe(true);
  });

  it("pins and reuses the upstream dependency set", async () => {
    const doc = codePipeline("mastra-pin-deps");

    const first = await engine.execute(doc, { seed: 5 });
    expect(first.outputs).toEqual({ produced: 10, consumed: 11 });
    await pinFromRun(first, "consume", true);

    const cached = await engine.execute(doc, { seed: 5 });

    expect(cached.status).toBe("succeeded");
    expect(cached.outputs).toEqual({ produced: 10, consumed: 11 });
    expect(cached.nodeResults.produce.status).toBe("cached");
    expect(cached.nodeResults.consume.status).toBe("cached");
    expect(cached.metadata?.pinnedNodes).toEqual(
      expect.arrayContaining(["produce", "consume"])
    );
  });

  it("removes the pin so the next run executes the node again", async () => {
    const doc = codePipeline("mastra-pin-unpin");

    const first = await engine.execute(doc, { seed: 7 });
    await pinFromRun(first, "produce");
    expect((await engine.execute(doc, { seed: 7 })).nodeResults.produce.status).toBe("cached");

    const removed = await unpin(doc.id, "produce");
    expect(removed).toBeGreaterThanOrEqual(1);

    const after = await engine.execute(doc, { seed: 7 });

    expect(after.nodeResults.produce.status).toBe("succeeded");
    expect(after.nodeResults.produce.fromCache).not.toBe(true);
  });
});

describe("Mastra pinning — binary holders", () => {
  it("keeps a pinned file after the run's own hold is released, and deletes it on unpin", async () => {
    const doc = document({
      id: "mastra-pin-binary",
      name: "mastra-pin-binary",
      outputs: [port("file")],
      nodes: [
        node(
          "read",
          "core.io.readBinaryFile",
          { filePath: "pin.bin" },
          { metadata: { pinnable: PINNABLE } }
        ),
      ],
      edges: [edge("e1", ["node", "read", "result"], ["workflow", "file"])],
    });

    const first = await engine.execute(doc, {});
    expect(first.status).toBe("succeeded");
    const reference = first.outputs.file as { id: string };
    expect(reference?.id).toEqual(expect.any(String));
    const binaries = engine.binaryStore;
    expect(binaries).toBeDefined();
    expect(await binaries!.read(reference.id)).toBeDefined();

    await pinFromRun(first, "read");

    // Releasing the producing run's hold must not delete a file the pin holds.
    await binaries!.deleteRun(first.runId);
    expect(await binaries!.read(reference.id)).toBeDefined();

    const cached = await engine.execute(doc, {});
    expect(cached.nodeResults.read.status).toBe("cached");
    expect((cached.outputs.file as { id: string }).id).toBe(reference.id);
    // The reusing run also holds the file; release it so only the pin remains.
    await binaries!.deleteRun(cached.runId);
    expect(await binaries!.read(reference.id)).toBeDefined();

    await unpin(doc.id, "read");
    expect(await binaries!.read(reference.id)).toBeUndefined();
  });
});

describe("Mastra pinning — restart durability on the fs pins layer", () => {
  it("reads a pin written before the process restart through a fresh persistence surface", async () => {
    // Simulate a process restart: a new persistence surface is built against
    // the same fs root, with the decaf adapter registry cleared first so a new
    // filesystem adapter is constructed (not the previous, shut-down one).
    const root = await mkdtemp(join(tmpdir(), "as-graph-mastra-pins-restart-"));
    const previousRoot = process.env[FS_ROOT];
    process.env[FS_ROOT] = root;
    try {
      // Build a pinnable plan + result without an engine (the pins layer is
      // exactly what the Mastra backend reads and writes).
      const resolved = await resolveDocument(linearDocument());
      const plan = await new GraphExecutionPlanner().plan(resolved);
      for (const planNode of plan.nodes) {
        planNode.metadata = { ...(planNode.metadata ?? {}), pinnable: PINNABLE };
        planNode.instance.metadata = {
          ...(planNode.instance.metadata ?? {}),
          pinnable: PINNABLE,
        };
      }
      const adder = plan.nodes.find((n) => n.id === "adder")!;
      const result = {
        runId: "restart-run",
        workflowId: plan.workflowId,
        status: "succeeded",
        document: resolved.document,
        inputs: {},
        outputs: {},
        nodeResults: {
          adder: {
            nodeId: "adder",
            status: "succeeded",
            inputs: { a: 1, b: 2 },
            outputs: { sum: 3 },
            startedAt: new Date(),
            events: [],
          },
        },
        events: [],
        startedAt: new Date(),
      } as unknown as GraphExecutionResult;

      resetGraphAdapters();
      const before = await createMastraPersistence();
      try {
        const service = new GraphPinningService(
          before.pins,
          new GraphPinningPolicy(),
          new GraphPinningDependencyResolver()
        );
        await service.pinNode({
          document: resolved.document,
          plan,
          result,
          nodeId: "adder",
          includeDependencies: false,
        });
      } finally {
        await before.shutdown();
      }

      // Restart: drop the adapter cache so construction rebuilds the fs adapter
      // over the same root.
      resetGraphAdapters();
      const after = await createMastraPersistence();
      try {
        const service = new GraphPinningService(
          after.pins,
          new GraphPinningPolicy(),
          new GraphPinningDependencyResolver()
        );
        const cached = await service.readPinnedValue(
          plan.workflowId,
          adder,
          { a: 1, b: 2 },
          {}
        );
        expect(cached).toMatchObject({ pinned: true, outputs: { sum: 3 } });
      } finally {
        await after.shutdown();
      }
    } finally {
      if (previousRoot === undefined) delete process.env[FS_ROOT];
      else process.env[FS_ROOT] = previousRoot;
      await rm(root, { recursive: true, force: true }).catch(() => undefined);
    }
  });
});
