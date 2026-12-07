/**
 * @module as-graph/tests/unit/graph/GraphPinningServiceMutations.test
 * @summary Pinning-service mutation coverage added for the Mastra pinning
 * layer (SAA-2616 / P1-03, report 08 §4).
 * @description Exercises the shared `GraphPinningService` operations the Mastra
 * backend now routes through: removing every pin for a node across
 * fingerprints (n8n-style unpin), namespace-scoped removal, dependency
 * fingerprints computed from captured inputs, and binary holders that outlive
 * the producing run until the pin is removed or overwritten.
 *
 * This complements `GraphPinning.test.ts` (fingerprint + single-key pin/unpin)
 * and `binaryStreaming.test.ts` (expiry sweep). It is engine-agnostic: the same
 * service backs both the local and the Mastra lanes.
 */
import { describe, expect, it } from "@jest/globals";

import { GraphExecutionPlanner } from "../../../src/engine/planning/GraphExecutionPlanner";
import { GraphPinningDependencyResolver } from "../../../src/engine/pinning/GraphPinningDependencyResolver";
import { GraphPinningPolicy } from "../../../src/engine/pinning/GraphPinningPolicy";
import { GraphPinningService } from "../../../src/engine/pinning/GraphPinningService";
import { createGraphValueRepository } from "../../../src/engine/store/GraphValueRepository";
import {
  InMemoryGraphBinaryStore,
  type GraphBinaryStore,
} from "../../../src/engine/binary/GraphBinaryStore";
import { createRamGraphAdapter } from "../../../src/ram";
import type {
  GraphExecutionResult,
  GraphNodeExecutionResult,
} from "../../../src/engine/types";

import { linearDocument, resolveDocument } from "./engine-fixtures";

const PINNABLE = {
  enabled: true,
  strategy: "manual",
  includeDependencies: true,
} as const;

/** Marks every plan node pinnable, as the UI/@pinnable decorator would. */
async function pinnedLinearPlan() {
  const resolved = await resolveDocument(linearDocument());
  const plan = await new GraphExecutionPlanner().plan(resolved);
  for (const node of plan.nodes) {
    node.metadata = { ...(node.metadata ?? {}), pinnable: PINNABLE };
    node.instance.metadata = {
      ...(node.instance.metadata ?? {}),
      pinnable: PINNABLE,
    };
  }
  return plan;
}

interface FakeNode {
  inputs?: Record<string, unknown>;
  outputs?: Record<string, unknown>;
}

/** Builds a result-shaped snapshot from per-node inputs/outputs. */
function fakeResult(
  plan: { resolved: { document: unknown }; workflowId: string },
  nodes: Record<string, FakeNode>
): GraphExecutionResult {
  const nodeResults: Record<string, GraphNodeExecutionResult> = {};
  for (const [nodeId, node] of Object.entries(nodes)) {
    nodeResults[nodeId] = {
      nodeId,
      status: "succeeded",
      inputs: node.inputs ?? {},
      outputs: node.outputs ?? {},
      startedAt: new Date(),
      events: [],
    } as unknown as GraphNodeExecutionResult;
  }
  return {
    runId: "run-1",
    workflowId: plan.workflowId,
    status: "succeeded",
    document: plan.resolved.document,
    inputs: {},
    outputs: {},
    nodeResults,
    events: [],
    startedAt: new Date(),
  } as unknown as GraphExecutionResult;
}

async function makeService(binaryStore?: GraphBinaryStore): Promise<{
  service: GraphPinningService;
  store: ReturnType<typeof createGraphValueRepository>;
}> {
  const store = createGraphValueRepository(
    (await createRamGraphAdapter(`pin-mutations-${Math.random()}`)) as never
  );
  return {
    store,
    service: new GraphPinningService(
      store,
      new GraphPinningPolicy(),
      new GraphPinningDependencyResolver(),
      binaryStore
    ),
  };
}

/** A binary reference descriptor pointing at `id`. */
function binaryRef(id: string, fileName = "p.txt") {
  return {
    id,
    fileName,
    mimeType: "text/plain",
    byteLength: 6,
  };
}

describe("GraphPinningService — unpinNodeValues (n8n-style unpin)", () => {
  it("removes every pin for a node across fingerprints and leaves other nodes pinned", async () => {
    const plan = await pinnedLinearPlan();
    const { service } = await makeService();
    const adder = plan.nodes.find((n) => n.id === "adder")!;
    const multiplier = plan.nodes.find((n) => n.id === "multiplier")!;

    await service.pinNode({
      document: plan.resolved.document,
      plan,
      result: fakeResult(plan, { adder: { inputs: { a: 1, b: 2 }, outputs: { sum: 3 } } }),
      nodeId: "adder",
      includeDependencies: false,
    });
    // A second pin under a different input fingerprint (a re-run with new data).
    await service.pinNode({
      document: plan.resolved.document,
      plan,
      result: fakeResult(plan, { adder: { inputs: { a: 2, b: 5 }, outputs: { sum: 7 } } }),
      nodeId: "adder",
      includeDependencies: false,
    });
    await service.pinNode({
      document: plan.resolved.document,
      plan,
      result: fakeResult(plan, {
        adder: { inputs: { a: 1, b: 2 }, outputs: { sum: 3 } },
        multiplier: { inputs: { x: 3 }, outputs: { product: 6 } },
      }),
      nodeId: "multiplier",
      includeDependencies: false,
    });

    const adderFp1 = service.computeFingerprint(plan.workflowId, adder, { a: 1, b: 2 }, {});
    const adderFp2 = service.computeFingerprint(plan.workflowId, adder, { a: 2, b: 5 }, {});
    const multiplierDeps = service.computeDependencyFingerprints(plan, "multiplier", (nodeId) =>
      nodeId === "adder" ? { a: 1, b: 2 } : { x: 3 }
    );
    expect(await service.readPinnedValue(plan.workflowId, adder, { a: 1, b: 2 }, {})).toBeDefined();
    expect(await service.readPinnedValue(plan.workflowId, adder, { a: 2, b: 5 }, {})).toBeDefined();
    expect(adderFp1).not.toBe(adderFp2);

    const removed = await service.unpinNodeValues(plan.workflowId, "adder");

    expect(removed).toBe(2);
    expect(await service.readPinnedValue(plan.workflowId, adder, { a: 1, b: 2 }, {})).toBeUndefined();
    expect(await service.readPinnedValue(plan.workflowId, adder, { a: 2, b: 5 }, {})).toBeUndefined();
    expect(
      await service.readPinnedValue(plan.workflowId, multiplier, { x: 3 }, multiplierDeps)
    ).toMatchObject({ pinned: true, outputs: { product: 6 } });
  });

  it("restricts removal to the requested namespace", async () => {
    const plan = await pinnedLinearPlan();
    const { service } = await makeService();
    const adder = plan.nodes.find((n) => n.id === "adder")!;
    const result = fakeResult(plan, {
      adder: { inputs: { a: 1, b: 2 }, outputs: { sum: 3 } },
    });

    await service.pinNode({
      document: plan.resolved.document,
      plan,
      result,
      nodeId: "adder",
      includeDependencies: false,
      namespace: "tenant-a",
    });
    await service.pinNode({
      document: plan.resolved.document,
      plan,
      result,
      nodeId: "adder",
      includeDependencies: false,
    });

    expect(
      await service.readPinnedValue(plan.workflowId, adder, { a: 1, b: 2 }, {}, "tenant-a")
    ).toBeDefined();

    const removed = await service.unpinNodeValues(plan.workflowId, "adder", "tenant-a");

    expect(removed).toBe(1);
    expect(
      await service.readPinnedValue(plan.workflowId, adder, { a: 1, b: 2 }, {}, "tenant-a")
    ).toBeUndefined();
    // The default namespace pin is untouched.
    expect(
      await service.readPinnedValue(plan.workflowId, adder, { a: 1, b: 2 }, {})
    ).toBeDefined();
  });
});

describe("GraphPinningService — re-pinning an existing value key", () => {
  // Pinning the same node twice with the same effective inputs re-uses the same
  // value key, so `writeCached` takes its update branch. The fixed repository
  // preserves the persisted row's immutable `createdAt` while refreshing
  // `updatedAt` from the incoming pin, so the existing value is updated in
  // place instead of being rejected with:
  //   [ValidationError][422] createdAt - This cannot be updated
  // This guards manual and automatic-strategy re-pins of an existing key.
  it("updates outputs in place while preserving createdAt and refreshing updatedAt", async () => {
    const plan = await pinnedLinearPlan();
    const { service } = await makeService();
    const adder = plan.nodes.find((n) => n.id === "adder")!;

    await service.pinNode({
      document: plan.resolved.document,
      plan,
      result: fakeResult(plan, {
        adder: { inputs: { a: 1, b: 2 }, outputs: { sum: 3 } },
      }),
      nodeId: "adder",
      includeDependencies: false,
    });

    const firstPin = await service.readPinnedValue(
      plan.workflowId,
      adder,
      { a: 1, b: 2 },
      {}
    );
    expect(firstPin?.outputs.sum).toBe(3);

    // Same effective inputs -> same value key -> `writeCached` takes its update
    // branch. Let the clock advance so the refreshed `updatedAt` is observably
    // later than the preserved `createdAt`.
    await new Promise((resolve) => setTimeout(resolve, 5));

    await service.pinNode({
      document: plan.resolved.document,
      plan,
      result: fakeResult(plan, {
        adder: { inputs: { a: 1, b: 2 }, outputs: { sum: 9 } },
      }),
      nodeId: "adder",
      includeDependencies: false,
    });

    const rePinned = await service.readPinnedValue(
      plan.workflowId,
      adder,
      { a: 1, b: 2 },
      {}
    );
    expect(rePinned?.outputs.sum).toBe(9);
    expect(rePinned?.createdAt).toBe(firstPin?.createdAt);
    expect(new Date(rePinned!.updatedAt).getTime()).toBeGreaterThan(
      new Date(firstPin!.updatedAt).getTime()
    );
  });
});

describe("GraphPinningService — dependency fingerprints", () => {
  it("computes the same upstream fingerprints pinNode wrote, so a captured run reuses the pin", async () => {
    const plan = await pinnedLinearPlan();
    const { service } = await makeService();
    const multiplier = plan.nodes.find((n) => n.id === "multiplier")!;

    // The pin is written from a completed run: adder ran with {a:1,b:2},
    // multiplier with {x:3} (which is adder's output).
    await service.pinNode({
      document: plan.resolved.document,
      plan,
      result: fakeResult(plan, {
        adder: { inputs: { a: 1, b: 2 }, outputs: { sum: 3 } },
        multiplier: { inputs: { x: 3 }, outputs: { product: 6 } },
      }),
      nodeId: "multiplier",
      includeDependencies: false,
    });

    // A translated backend captures per-node inputs as steps run; fingerprint
    // them with the same service and read the pin back.
    const inputsByNode: Record<string, Record<string, unknown>> = {
      adder: { a: 1, b: 2 },
      multiplier: { x: 3 },
    };
    const dependencyFingerprints = service.computeDependencyFingerprints(
      plan,
      "multiplier",
      (nodeId: string) => inputsByNode[nodeId]
    );

    expect(Object.keys(dependencyFingerprints)).toEqual(["adder"]);
    expect(dependencyFingerprints["adder"]).toEqual(
      service.computeFingerprint(plan.workflowId, plan.nodes.find((n) => n.id === "adder")!, { a: 1, b: 2 }, {})
    );

    const cached = await service.readPinnedValue(
      plan.workflowId,
      multiplier,
      { x: 3 },
      dependencyFingerprints
    );
    expect(cached).toMatchObject({ pinned: true, outputs: { product: 6 } });
  });

  it("does not match when an upstream input changed", async () => {
    const plan = await pinnedLinearPlan();
    const { service } = await makeService();
    const multiplier = plan.nodes.find((n) => n.id === "multiplier")!;

    await service.pinNode({
      document: plan.resolved.document,
      plan,
      result: fakeResult(plan, {
        adder: { inputs: { a: 1, b: 2 }, outputs: { sum: 3 } },
        multiplier: { inputs: { x: 3 }, outputs: { product: 6 } },
      }),
      nodeId: "multiplier",
      includeDependencies: false,
    });

    // The upstream input changed, so the dependency fingerprint no longer
    // matches even though the node's own input looks the same.
    const dependencyFingerprints = service.computeDependencyFingerprints(
      plan,
      "multiplier",
      (nodeId: string) => (nodeId === "adder" ? { a: 9, b: 2 } : { x: 3 })
    );

    expect(
      await service.readPinnedValue(plan.workflowId, multiplier, { x: 3 }, dependencyFingerprints)
    ).toBeUndefined();
  });
});

describe("GraphPinningService — binary holders", () => {
  it("keeps a pinned node's files after the producing run is pruned, and releases them on unpin", async () => {
    const plan = await pinnedLinearPlan();
    const binaries = new InMemoryGraphBinaryStore();
    const { service } = await makeService(binaries);
    const bytes = Buffer.from("pinned");
    const id = await binaries.write("run-1", bytes, {
      fileName: "p.txt",
      mimeType: "text/plain",
      byteLength: bytes.length,
    });

    await service.pinNode({
      document: plan.resolved.document,
      plan,
      result: fakeResult(plan, {
        adder: { inputs: { a: 1, b: 2 }, outputs: { sum: 3, file: binaryRef(id) } },
      }),
      nodeId: "adder",
      includeDependencies: false,
    });

    // Run pruning releases only the run's own hold; the pin still holds the file.
    await binaries.deleteRun("run-1");
    expect(await binaries.read(id)).toBeDefined();

    const removed = await service.unpinNodeValues(plan.workflowId, "adder");

    expect(removed).toBe(1);
    expect(await binaries.read(id)).toBeUndefined();
  });

  it("holds every pinned node's file independently, and unpin releases only that node's", async () => {
    const plan = await pinnedLinearPlan();
    const binaries = new InMemoryGraphBinaryStore();
    const { service } = await makeService(binaries);
    const adderId = await binaries.write("run-1", Buffer.from("adder-file"), {
      fileName: "adder.txt",
      mimeType: "text/plain",
      byteLength: 10,
    });
    const multiplierId = await binaries.write("run-1", Buffer.from("mult-file"), {
      fileName: "mult.txt",
      mimeType: "text/plain",
      byteLength: 9,
    });

    await service.pinNode({
      document: plan.resolved.document,
      plan,
      result: fakeResult(plan, {
        adder: { inputs: { a: 1, b: 2 }, outputs: { sum: 3, file: binaryRef(adderId) } },
        multiplier: { inputs: { x: 3 }, outputs: { product: 6, file: binaryRef(multiplierId) } },
      }),
      nodeId: "adder",
      includeDependencies: false,
    });
    await service.pinNode({
      document: plan.resolved.document,
      plan,
      result: fakeResult(plan, {
        adder: { inputs: { a: 1, b: 2 }, outputs: { sum: 3, file: binaryRef(adderId) } },
        multiplier: { inputs: { x: 3 }, outputs: { product: 6, file: binaryRef(multiplierId) } },
      }),
      nodeId: "multiplier",
      includeDependencies: false,
    });

    await binaries.deleteRun("run-1");
    expect(await binaries.read(adderId)).toBeDefined();
    expect(await binaries.read(multiplierId)).toBeDefined();

    const removed = await service.unpinNodeValues(plan.workflowId, "adder");

    expect(removed).toBe(1);
    expect(await binaries.read(adderId)).toBeUndefined();
    expect(await binaries.read(multiplierId)).toBeDefined();
  });
});
