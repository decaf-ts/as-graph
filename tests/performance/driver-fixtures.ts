/**
 * @module as-graph/tests/performance/driver-fixtures
 * @summary Fixed, hermetic workflow fixtures and boot helpers shared by the
 * local-driver performance suite.
 * @description The fixtures use engine-neutral data/flow nodes only (no code
 * sandbox, no network, no database), so their timings isolate the driver's
 * validate → plan → dispatch → state → event path rather than node-specific
 * work. Every fixture is a canonical `GraphWorkflowDocument`.
 */
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { cpus, platform, arch, release, totalmem } from "node:os";

import type { GraphWorkflowDocument } from "../../src/shared/graph";
import { GraphExecutionEngine } from "../../src/engine/execution/GraphExecutionEngine";
import { GraphNodeCatalogue } from "../../src/engine/catalog/GraphNodeCatalogue";
import { GraphNodeExecutorRegistry } from "../../src/engine/registry/GraphNodeExecutorRegistry";
import { registerBuiltInGraphNodes } from "../../src/engine/catalog/GraphBuiltInRegistrations";
import type { CodeSandboxEvaluator } from "../../src/engine/execution/CodeSandboxEvaluator";
import { bootEngine, freshCatalogue } from "../unit/graph/engine-fixtures";
import { document, edge, node, port } from "../../src/workflows/builders";

/** A fixed fixture: a canonical document plus its static run inputs. */
export interface DriverFixture {
  id: string;
  document: GraphWorkflowDocument;
  inputs: Record<string, unknown>;
  /** Logical node count used for normalisation in the report. */
  nodes: number;
}

/** Builds a `core.data.set` node that copies the input and assigns one number. */
function setNode(id: string, field: string, value: number) {
  return node(id, "core.data.set", {
    includeOtherFields: true,
    assignments: [{ name: field, type: "number", value }],
  });
}

/**
 * A trivial linear pipeline: workflow.value → 5 data-set steps → result.
 * Isolates fixed per-node dispatch/state/event cost with no fan-out.
 */
function linearFixture(): DriverFixture {
  const names = Array.from({ length: 5 }, (_, index) => `s${index}`);
  const nodes = names.map((name, index) => setNode(name, `f${index}`, index));
  const edges = [
    edge("e-in", ["workflow", "value"], ["node", names[0], "value"]),
    ...names.slice(0, -1).map((name, index) =>
      edge(`e${index}`, ["node", name, "result"], ["node", names[index + 1], "value"])
    ),
    edge("e-out", ["node", names[names.length - 1], "result"], ["workflow", "result"]),
  ];
  return {
    id: "linear-5",
    document: document({
      id: "bench-linear-5",
      name: "bench-linear-5",
      inputs: [port("value")],
      outputs: [port("result")],
      nodes,
      edges,
    }),
    inputs: { value: { seed: 1 } },
    nodes: names.length,
  };
}

/**
 * A fan-out/fan-in: one source list feeds four parallel chains, joined pairwise
 * with append merges. Exercises concurrent layer dispatch and fan-in routing.
 */
function fanOutFanInFixture(): DriverFixture {
  const lanes = ["a", "b", "c", "d"];
  const nodes = [
    node("src", "core.data.set", {
      includeOtherFields: true,
      assignments: [{ name: "seeded", type: "number", value: 1 }],
    }),
    ...lanes.flatMap((lane) => [
      setNode(`${lane}1`, `${lane}_one`, 1),
      setNode(`${lane}2`, `${lane}_two`, 2),
    ]),
    node("m1", "core.data.merge", { mode: "append" }),
    node("m2", "core.data.merge", { mode: "append" }),
    node("m3", "core.data.merge", { mode: "append" }),
  ];
  const edges = [
    edge("e-in", ["workflow", "value"], ["node", "src", "value"]),
    ...lanes.map((lane) => edge(`e-${lane}`, ["node", "src", "result"], ["node", `${lane}1`, "value"])),
    ...lanes.map((lane) => edge(`e-${lane}-2`, ["node", `${lane}1`, "result"], ["node", `${lane}2`, "value"])),
    edge("e-m1a", ["node", "a2", "result"], ["node", "m1", "input"]),
    edge("e-m1b", ["node", "b2", "result"], ["node", "m1", "input2"]),
    edge("e-m2a", ["node", "c2", "result"], ["node", "m2", "input"]),
    edge("e-m2b", ["node", "d2", "result"], ["node", "m2", "input2"]),
    edge("e-m3a", ["node", "m1", "result"], ["node", "m3", "input"]),
    edge("e-m3b", ["node", "m2", "result"], ["node", "m3", "input2"]),
    edge("e-out", ["node", "m3", "result"], ["workflow", "result"]),
  ];
  return {
    id: "fanout-fanin",
    document: document({
      id: "bench-fanout-fanin",
      name: "bench-fanout-fanin",
      inputs: [port("value")],
      outputs: [port("result")],
      nodes,
      edges,
    }),
    inputs: {
      value: Array.from({ length: 8 }, (_, index) => ({ id: index })),
    },
    nodes: nodes.length,
  };
}

/**
 * A branch: `core.flow.if` selects the `then` branch and leaves `else`
 * unexecuted. Locks branch activation + skipped-node semantics.
 */
function branchFixture(): DriverFixture {
  const nodes = [
    node("branch", "core.flow.if", {
      else: true,
      condition: { op: "gte", left: { path: "n" }, right: { const: 3 } },
    }),
    setNode("thenStep", "then", 1),
    setNode("elseStep", "else", 0),
  ];
  const edges = [
    edge("e-in", ["workflow", "value"], ["node", "branch", "value"]),
    edge("e-then", ["node", "branch", "then"], ["node", "thenStep", "value"]),
    edge("e-else", ["node", "branch", "else"], ["node", "elseStep", "value"]),
    edge("e-out1", ["node", "thenStep", "result"], ["workflow", "result"]),
    edge("e-out2", ["node", "elseStep", "result"], ["workflow", "result"]),
  ];
  return {
    id: "branch-if",
    document: document({
      id: "bench-branch-if",
      name: "bench-branch-if",
      inputs: [port("value")],
      outputs: [port("result")],
      nodes,
      edges,
    }),
    inputs: { value: { n: 7 } },
    nodes: nodes.length,
  };
}

/**
 * A wide 50-node fan-out/fan-in: one source fans out to 48 independent data-set
 * lanes, whose outputs all converge on a single join step. Exercises the
 * concurrent layer dispatch path and a large fan-in merge without any external
 * IO.
 */
function fanOut50Fixture(): DriverFixture {
  const lanes = Array.from({ length: 48 }, (_, index) => `lane${index}`);
  const nodes = [
    node("src", "core.data.set", {
      includeOtherFields: true,
      assignments: [{ name: "seeded", type: "number", value: 1 }],
    }),
    ...lanes.map((lane, index) => setNode(lane, `lane${index}`, index)),
    node("join", "core.data.set", {
      includeOtherFields: true,
      assignments: [{ name: "joined", type: "boolean", value: true }],
    }),
  ];
  const edges = [
    edge("e-in", ["workflow", "value"], ["node", "src", "value"]),
    ...lanes.map((lane) => edge(`e-${lane}`, ["node", "src", "result"], ["node", lane, "value"])),
    ...lanes.map((lane) => edge(`j-${lane}`, ["node", lane, "result"], ["node", "join", "value"])),
    edge("e-out", ["node", "join", "result"], ["workflow", "result"]),
  ];
  return {
    id: "fanout-50",
    document: document({
      id: "bench-fanout-50",
      name: "bench-fanout-50",
      inputs: [port("value")],
      outputs: [port("result")],
      nodes,
      edges,
    }),
    inputs: { value: { seed: 1 } },
    nodes: nodes.length,
  };
}

/**
 * A 20-node mixed data/flow pipeline: split-out → twelve data-set transforms →
 * `core.flow.if` branch → per-branch set → append merge → filter → sort.
 */
function mixedFlow20Fixture(): DriverFixture {
  const nodes: GraphWorkflowDocument["nodes"] = [
    node("split", "core.data.splitOut", {
      field: "group",
      include: "allOtherFields",
      destinationField: "member",
    }),
  ];
  const edges: GraphWorkflowDocument["edges"] = [
    edge("m-in", ["workflow", "value"], ["node", "split", "value"]),
  ];
  let previous = { id: "split", port: "result" };
  const chain = (id: string, kind: string, parameters: Record<string, unknown>) => {
    nodes.push(node(id, kind, parameters));
    edges.push(edge(`m-${id}`, ["node", previous.id, previous.port], ["node", id, "value"]));
    previous = { id, port: kind === "core.flow.if" ? "then" : "result" };
  };
  for (let index = 0; index < 12; index += 1) {
    chain(`set${index}`, "core.data.set", {
      includeOtherFields: true,
      assignments: [{ name: `f${index}`, type: "number", value: index }],
    });
  }
  nodes.push(
    node("branch", "core.flow.if", {
      else: true,
      condition: { op: "gte", left: { path: "f0" }, right: { const: 0 } },
    })
  );
  edges.push(edge("m-branch", ["node", previous.id, previous.port], ["node", "branch", "value"]));
  nodes.push(setNode("thenStep", "thenValue", 1));
  nodes.push(setNode("elseStep", "elseValue", 0));
  edges.push(edge("m-then", ["node", "branch", "then"], ["node", "thenStep", "value"]));
  edges.push(edge("m-else", ["node", "branch", "else"], ["node", "elseStep", "value"]));
  nodes.push(node("joined", "core.data.merge", { mode: "append" }));
  edges.push(edge("m-j1", ["node", "thenStep", "result"], ["node", "joined", "input"]));
  edges.push(edge("m-j2", ["node", "elseStep", "result"], ["node", "joined", "input2"]));
  nodes.push(
    node("filter", "core.data.filter", {
      condition: { op: "gte", left: { path: "f0" }, right: { const: 0 } },
    })
  );
  edges.push(edge("m-filter", ["node", "joined", "result"], ["node", "filter", "value"]));
  nodes.push(
    node("sort", "core.data.sort", {
      sortFields: [{ field: "f0", direction: "asc" }],
    })
  );
  edges.push(edge("m-sort", ["node", "filter", "result"], ["node", "sort", "value"]));
  edges.push(edge("m-out", ["node", "sort", "result"], ["workflow", "result"]));
  return {
    id: "mixed-flow-20",
    document: document({
      id: "bench-mixed-flow-20",
      name: "bench-mixed-flow-20",
      inputs: [port("value")],
      outputs: [port("result")],
      nodes,
      edges,
    }),
    inputs: {
      value: Array.from({ length: 8 }, (_, index) => ({
        group: index % 2 === 0 ? "even" : "odd",
        a: index,
      })),
    },
    nodes: nodes.length,
  };
}

/**
 * A code-node fixture: source → `core.utility.code` → set → result. The
 * benchmark boots a deterministic evaluator stub so the measurement covers the
 * driver's dispatch of a code node while excluding the separate, variable cost
 * of the real sandbox runtime.
 */
function codeNodeFixture(): DriverFixture {
  const nodes = [
    node("src", "core.data.set", {
      includeOtherFields: true,
      assignments: [{ name: "seeded", type: "number", value: 1 }],
    }),
    node(
      "code",
      "core.utility.code",
      { timeoutMs: 1000 },
      { inputBindings: { code: { mode: "literal", value: "return $input.data;" } } }
    ),
    setNode("after", "done", 1),
  ];
  const edges = [
    edge("c-in", ["workflow", "value"], ["node", "src", "value"]),
    edge("c-code", ["node", "src", "result"], ["node", "code", "data"]),
    edge("c-after", ["node", "code", "result"], ["node", "after", "value"]),
    edge("c-out", ["node", "after", "result"], ["workflow", "result"]),
  ];
  return {
    id: "code-node",
    document: document({
      id: "bench-code-node",
      name: "bench-code-node",
      inputs: [port("value")],
      outputs: [port("result")],
      nodes,
      edges,
    }),
    inputs: { value: { seed: 1 } },
    nodes: nodes.length,
  };
}

/**
 * A loop: `core.loop.foreach` executes a nested body document per item, so the
 * measurement includes the nested engine run a loop actually pays.
 */
function loopFixture(): DriverFixture {
  const body = document({
    id: "bench-loop-body",
    name: "bench-loop-body",
    inputs: [port("item")],
    outputs: [port("result")],
    nodes: [setNode("body1", "stamped", 1), setNode("body2", "stamped2", 2)],
    edges: [
      edge("b-in", ["workflow", "item"], ["node", "body1", "value"]),
      edge("b-1", ["node", "body1", "result"], ["node", "body2", "value"]),
      edge("b-out", ["node", "body2", "result"], ["workflow", "result"]),
    ],
  });
  const nodes = [
    node(
      "loop",
      "core.loop.foreach",
      { itemPort: "item", resultPort: "result" },
      { loop: { body } }
    ),
    setNode("after", "done", 1),
  ];
  const edges = [
    edge("e-in", ["workflow", "items"], ["node", "loop", "items"]),
    edge("e-loop", ["node", "loop", "completed"], ["node", "after", "value"]),
    edge("e-out", ["node", "after", "result"], ["workflow", "result"]),
  ];
  return {
    id: "loop-foreach",
    document: document({
      id: "bench-loop-foreach",
      name: "bench-loop-foreach",
      inputs: [port("items")],
      outputs: [port("result")],
      nodes,
      edges,
    }),
    inputs: {
      items: Array.from({ length: 5 }, (_, index) => ({ index })),
    },
    nodes: nodes.length + 2,
  };
}

/**
 * A mixed data/IO graph of 27 nodes: split-out expansion, eighteen set steps, a
 * rename, a sort, a limit and a filter chained into one pipeline, then a binary
 * round trip through the local filesystem (rows → CSV file → disk → file →
 * rows). Exercises many nodes, varying manifests, array-safe transforms and a
 * real (local, offline) IO boundary.
 */
function mixedFixture(): DriverFixture {
  const rows = Array.from({ length: 6 }, (_, index) => ({
    group: index % 2 === 0 ? "even" : "odd",
    a: index,
    b: index * 2,
  }));
  const nodes: GraphWorkflowDocument["nodes"] = [
    node("split", "core.data.splitOut", {
      field: "group",
      include: "allOtherFields",
      destinationField: "member",
    }),
  ];
  const edges: GraphWorkflowDocument["edges"] = [
    edge("m-in", ["workflow", "value"], ["node", "split", "value"]),
  ];
  let previous = { id: "split", port: "result" };
  const chain = (id: string, kind: string, parameters: Record<string, unknown>) => {
    nodes.push(node(id, kind, parameters));
    edges.push(edge(`m-${id}`, ["node", previous.id, previous.port], ["node", id, "value"]));
    previous = { id, port: "result" };
  };
  for (let index = 0; index < 18; index += 1) {
    chain(`set${index}`, "core.data.set", {
      includeOtherFields: true,
      assignments: [{ name: `f${index}`, type: "number", value: index }],
    });
  }
  chain("rename", "core.data.renameKeys", {
    renames: [{ from: "a", to: "alpha" }],
  });
  chain("sort", "core.data.sort", {
    sortFields: [{ field: "alpha", direction: "asc" }],
  });
  chain("limit", "core.data.limit", { maxItems: 20 });
  chain("filter", "core.data.filter", {
    condition: { op: "gte", left: { path: "alpha" }, right: { const: 0 } },
  });
  chain("csv", "core.io.convertToFile", {
    operation: "csv",
    fileName: "bench-drivers.csv",
  });
  chain("write", "core.io.writeBinaryFile", {
    fileName: "var/as-graph-demo/bench-drivers.csv",
  });
  chain("read", "core.io.readBinaryFile", {});
  chain("parsed", "core.io.extractFromFile", { format: "csv" });
  edges.push(edge("m-out", ["node", previous.id, previous.port], ["workflow", "result"]));
  return {
    id: "mixed-io-27",
    document: document({
      id: "bench-mixed-io-27",
      name: "bench-mixed-io-27",
      inputs: [port("value")],
      outputs: [port("result")],
      nodes,
      edges,
    }),
    inputs: { value: rows },
    nodes: nodes.length,
  };
}

/** The fixed fixture set, in report order. */
export const DRIVER_FIXTURES: DriverFixture[] = [
  linearFixture(),
  mixedFlow20Fixture(),
  fanOut50Fixture(),
  codeNodeFixture(),
  fanOutFanInFixture(),
  branchFixture(),
  loopFixture(),
  mixedFixture(),
];

/**
 * Deterministic, in-process code sandbox stub used only by the code-node
 * fixture. It returns the routed `$input` unchanged (plus a marker) so the
 * code-node dispatch path is measured without the separate, variable cost of
 * the real `isolated-vm` sandbox.
 */
export const benchmarkCodeSandboxEvaluator: CodeSandboxEvaluator = {
  evaluate(context) {
    return { ...(context.input as Record<string, unknown>), evaluated: true };
  },
};

/** Boots one engine over the built-in catalogue (no sandbox, no services). */
export async function bootDriverEngine(): Promise<{
  engine: GraphExecutionEngine;
  catalogue: GraphNodeCatalogue;
}> {
  const catalogue = freshCatalogue();
  const engine = await bootEngine({
    registry: new GraphNodeExecutorRegistry(catalogue),
    codeSandboxEvaluator: benchmarkCodeSandboxEvaluator,
  });
  await registerBuiltInGraphNodes(catalogue);
  return { engine, catalogue };
}

/** Reads a git revision without failing the benchmark if git is unavailable. */
export function gitHead(cwd: string): string {
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], {
      cwd,
      encoding: "utf8",
    }).trim();
  } catch {
    return "unknown";
  }
}

const asGraphRoot = join(__dirname, "..", "..");
const umbrellaRoot = join(asGraphRoot, "..");

/** The machine and pin facts recorded alongside every result. */
export function machineInfo() {
  const cpuList = cpus();
  return {
    platform: platform(),
    arch: arch(),
    release: release(),
    cpuModel: cpuList[0]?.model ?? "unknown",
    cpuCount: cpuList.length,
    totalMemMb: Math.round(totalmem() / (1024 * 1024)),
    nodeVersion: process.version,
  };
}

/** The git pins recorded alongside every result. */
export function pins() {
  return {
    asGraph: gitHead(asGraphRoot),
    umbrella: gitHead(umbrellaRoot),
  };
}
