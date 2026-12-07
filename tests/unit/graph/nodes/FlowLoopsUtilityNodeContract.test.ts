/**
 * @module as-graph/tests/unit/graph/nodes/FlowLoopsUtilityNodeContract.test
 * @summary Per-kind manifest and port contract for the Flow/Loops/Utility node
 * kinds (SAA-2831 / P3-03).
 * @description Asserts, for each of the 14 Flow/Loops/Utility built-in kinds,
 * that `GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND[kind]` exists, publishes the
 * expected display category, declares the correct default data-in marker, the
 * full non-configurable (wireable) input port set, the configurable input
 * ports, the output ports and the parameter ids.
 *
 * For the ten compiler-derived kinds the published manifest is also compared
 * structurally with `graphNodeManifest(nodeClass)` (`{id,direction,
 * configurable,hidden}` per port plus parameter ids). The four structural
 * overlays (`core.flow.switch`, `core.loop.foreach`, `core.loop.until`,
 * `core.loop.while`) publish a hand-authored shape in `src/node/manifests.ts`
 * that deliberately differs from the class-derived manifest, so their published
 * shape is asserted directly instead of being reconciled with the class.
 *
 * Labels are intentionally not compared: the published catalogue applies the
 * P3-01 localization overlay (`withLocalizedValuePorts`) that rewrites `value`
 * port labels while the node-class manifest keeps the base labels. Only ids,
 * direction, category, the `defaultInput` marker and the dynamic-port hints are
 * contract surface here.
 *
 * Loop-overlay nuance: the `foreach`/`while`/`until` overlays carry no
 * `defaultInput` marker on any input port (the class-derived manifests do, on
 * `items`/`state`). That is a documented projection, not a port gap; this suite
 * asserts the published zero default data-in so the drift cannot regress
 * silently.
 */
import { describe, it, expect } from "@jest/globals";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  GRAPH_BUILT_IN_NODE_CLASSES_BY_KIND,
  GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND,
} from "../../../../src/node";
import { graphNodeManifest } from "../../../../src/shared/graph";
import type { GraphPortManifest } from "../../../../src/shared/graph";

const EN: unknown = JSON.parse(
  readFileSync(
    resolve(__dirname, "../../../../assets/i18n/en.json"),
    "utf8"
  )
);

function resolveLocale(tree: unknown, key: string): unknown {
  return key.split(".").reduce<unknown>((node, segment) => {
    if (!node || typeof node !== "object" || Array.isArray(node)) {
      return undefined;
    }
    return (node as Record<string, unknown>)[segment];
  }, tree);
}

type Category = "Flow Control" | "Loop" | "Utility";

interface KindContract {
  kind: string;
  category: Category;
  /** Input ports carrying `metadata.defaultInput === true`, in manifest order. */
  defaultDataIn: string[];
  /** Non-configurable (`configurable !== true`) wireable input ports, in manifest order. */
  dataIn: string[];
  /** Configurable input ports (`configurable === true`), in manifest order. */
  configurable: string[];
  outputs: string[];
  parameters: string[];
  /**
   * Whether the published manifest is derived from the node class (and must
   * stay structurally consistent with `graphNodeManifest`). `false` for the
   * structural overlays whose published shape is hand-authored.
   */
  compilerDerived: boolean;
}

const CASES: KindContract[] = [
  {
    kind: "core.flow.break",
    category: "Flow Control",
    defaultDataIn: ["value"],
    dataIn: ["value"],
    configurable: [],
    outputs: [],
    parameters: ["value"],
    compilerDerived: true,
  },
  {
    kind: "core.flow.errorBoundary",
    category: "Flow Control",
    defaultDataIn: ["value"],
    dataIn: ["value"],
    configurable: [],
    outputs: ["result", "error"],
    parameters: ["value"],
    compilerDerived: true,
  },
  {
    kind: "core.flow.executeSubWorkflow",
    category: "Flow Control",
    defaultDataIn: ["value"],
    dataIn: ["value"],
    configurable: ["workflowId", "workflow", "mode", "inputPort"],
    outputs: ["result", "outputs", "childRunId"],
    parameters: ["value", "workflowId", "workflow", "mode", "inputPort"],
    compilerDerived: true,
  },
  {
    kind: "core.flow.humanApproval",
    category: "Flow Control",
    defaultDataIn: ["value"],
    dataIn: ["value"],
    configurable: ["message", "approved"],
    outputs: ["approved", "rejected"],
    parameters: ["value", "message", "approved"],
    compilerDerived: true,
  },
  {
    kind: "core.flow.if",
    category: "Flow Control",
    defaultDataIn: ["value"],
    dataIn: ["value"],
    configurable: ["condition", "else"],
    outputs: ["then"],
    parameters: ["value", "condition", "else"],
    compilerDerived: true,
  },
  {
    kind: "core.flow.switch",
    category: "Flow Control",
    defaultDataIn: ["value"],
    dataIn: ["value"],
    configurable: [],
    outputs: [],
    parameters: ["value", "defaultPort", "cases", "hasDefault", "switch"],
    compilerDerived: false,
  },
  {
    kind: "core.loop.foreach",
    category: "Loop",
    // The overlay publishes no `defaultInput` marker; the class-derived manifest
    // does (on `items`). Documented projection, asserted as zero here.
    defaultDataIn: [],
    dataIn: ["items", "slice", "state"],
    configurable: [],
    outputs: ["results", "completed", "iterations", "broken", "state", "item"],
    parameters: [
      "maxIterations",
      "condition",
      "itemPort",
      "resultPort",
      "statePort",
      "slice",
    ],
    compilerDerived: false,
  },
  {
    kind: "core.loop.until",
    category: "Loop",
    defaultDataIn: [],
    dataIn: ["state"],
    configurable: [],
    outputs: ["state", "iterations", "body"],
    parameters: [
      "maxIterations",
      "condition",
      "statePort",
      "inputPort",
      "outputPort",
    ],
    compilerDerived: false,
  },
  {
    kind: "core.loop.while",
    category: "Loop",
    defaultDataIn: [],
    dataIn: ["state"],
    configurable: [],
    outputs: ["state", "iterations", "body"],
    parameters: [
      "maxIterations",
      "condition",
      "statePort",
      "inputPort",
      "outputPort",
    ],
    compilerDerived: false,
  },
  {
    kind: "core.flow.delay",
    category: "Utility",
    defaultDataIn: ["value"],
    dataIn: ["value"],
    configurable: ["timeoutMs", "resumeOn", "resumeAt"],
    outputs: ["value"],
    parameters: ["value", "timeoutMs", "resumeOn", "resumeAt"],
    compilerDerived: true,
  },
  {
    kind: "core.flow.log",
    category: "Utility",
    defaultDataIn: ["value"],
    dataIn: ["value", "message"],
    configurable: ["level"],
    outputs: ["value"],
    parameters: ["value", "message", "level"],
    compilerDerived: true,
  },
  {
    kind: "core.utility.code",
    category: "Utility",
    defaultDataIn: ["code"],
    dataIn: ["code", "data", "timeoutMs"],
    configurable: ["defaultCode"],
    outputs: ["result"],
    parameters: ["code", "data", "timeoutMs", "defaultCode", "language"],
    compilerDerived: true,
  },
  {
    kind: "core.utility.log",
    category: "Utility",
    defaultDataIn: ["value"],
    dataIn: ["value", "message"],
    configurable: ["level"],
    outputs: ["value"],
    parameters: ["value", "message", "level"],
    compilerDerived: true,
  },
  {
    kind: "core.utility.debug",
    category: "Utility",
    defaultDataIn: ["value"],
    dataIn: ["value"],
    configurable: ["enabled", "label", "level", "includeValue"],
    outputs: ["value", "debug"],
    parameters: ["value", "enabled", "label", "level", "includeValue"],
    compilerDerived: true,
  },
  {
    kind: "core.utility.map",
    category: "Utility",
    defaultDataIn: ["value"],
    dataIn: ["value"],
    configurable: ["expression"],
    outputs: ["result", "count"],
    parameters: ["value", "expression"],
    compilerDerived: true,
  },
];

const COMPILER_DERIVED_CASES = CASES.filter((entry) => entry.compilerDerived);
const STRUCTURAL_OVERLAY_CASES = CASES.filter((entry) => !entry.compilerDerived);
const LOOP_KINDS = ["core.loop.foreach", "core.loop.until", "core.loop.while"];

const ids = (ports: GraphPortManifest[]): string[] => ports.map((port) => port.id);

const defaultDataInPorts = (ports: GraphPortManifest[]): GraphPortManifest[] =>
  ports.filter((port) => port.metadata?.["defaultInput"] === true);

const dataInPorts = (ports: GraphPortManifest[]): GraphPortManifest[] =>
  ports.filter((port) => port.configurable !== true);

const configurablePorts = (ports: GraphPortManifest[]): GraphPortManifest[] =>
  ports.filter((port) => port.configurable === true);

/**
 * Projection used for published-vs-class structural comparison: the fields that
 * form the port contract. `label` is deliberately excluded because the
 * `withLocalizedValuePorts` overlay rewrites it on the published catalogue.
 */
const portShape = (port: GraphPortManifest) => ({
  id: port.id,
  direction: port.direction,
  configurable: port.configurable === true,
  hidden: port.hidden === true,
});

describe("Flow/Loops/Utility per-kind manifest/port contract (SAA-2831)", () => {
  it("covers exactly the 15 scoped kinds (6 Flow Control, 3 Loop, 6 Utility)", () => {
    expect(CASES).toHaveLength(15);
    expect(new Set(CASES.map((entry) => entry.kind)).size).toBe(CASES.length);
    expect(CASES.filter((entry) => entry.category === "Flow Control")).toHaveLength(
      6
    );
    expect(CASES.filter((entry) => entry.category === "Loop")).toHaveLength(3);
    expect(CASES.filter((entry) => entry.category === "Utility")).toHaveLength(6);
  });

  it.each(CASES)("publishes $kind in both built-in maps", (entry) => {
    const manifest = GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND[entry.kind];
    expect(manifest).toBeDefined();
    expect(manifest.kind).toBe(entry.kind);
    expect(GRAPH_BUILT_IN_NODE_CLASSES_BY_KIND[entry.kind]).toBeDefined();
  });

  it.each(CASES)("publishes the $category display category for $kind", (entry) => {
    const manifest = GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND[entry.kind];
    expect(manifest.display.category).toBe(entry.category);
  });

  it.each(CASES)("publishes the default data-in marker for $kind", (entry) => {
    const manifest = GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND[entry.kind];
    const defaultDataIn = defaultDataInPorts(manifest.inputs);
    expect(defaultDataIn.every((port) => port.direction === "input")).toBe(true);
    expect(ids(defaultDataIn)).toEqual(entry.defaultDataIn);
  });

  it.each(CASES)(
    "publishes every non-configurable wireable input port for $kind",
    (entry) => {
      const manifest = GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND[entry.kind];
      const dataIn = dataInPorts(manifest.inputs);
      expect(dataIn.every((port) => port.direction === "input")).toBe(true);
      expect(ids(dataIn)).toEqual(entry.dataIn);
    }
  );

  it.each(CASES)("publishes the configurable input ports for $kind", (entry) => {
    const manifest = GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND[entry.kind];
    const configurable = configurablePorts(manifest.inputs);
    expect(configurable.every((port) => port.direction === "input")).toBe(true);
    expect(ids(configurable)).toEqual(entry.configurable);
  });

  it.each(CASES)("publishes the output ports for $kind", (entry) => {
    const manifest = GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND[entry.kind];
    expect(manifest.outputs.every((port) => port.direction === "output")).toBe(
      true
    );
    expect(ids(manifest.outputs)).toEqual(entry.outputs);
  });

  it.each(CASES)("publishes the parameter ids for $kind", (entry) => {
    const manifest = GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND[entry.kind];
    expect(manifest.parameters.map((parameter) => parameter.id)).toEqual(
      entry.parameters
    );
  });

  it.each(COMPILER_DERIVED_CASES)(
    "stays structurally consistent with graphNodeManifest for $kind",
    (entry) => {
      const published = GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND[entry.kind];
      const nodeClass = GRAPH_BUILT_IN_NODE_CLASSES_BY_KIND[entry.kind];
      const derived = graphNodeManifest(nodeClass);

      expect(derived.kind).toBe(entry.kind);
      expect(derived.display.category).toBe(published.display.category);

      expect(derived.inputs.map(portShape)).toEqual(
        published.inputs.map(portShape)
      );
      expect(derived.outputs.map(portShape)).toEqual(
        published.outputs.map(portShape)
      );
      expect(derived.parameters.map((parameter) => parameter.id)).toEqual(
        published.parameters.map((parameter) => parameter.id)
      );
    }
  );

  it.each(STRUCTURAL_OVERLAY_CASES)(
    "publishes the hand-authored overlay shape for $kind without class parity",
    (entry) => {
      const published = GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND[entry.kind];
      // Asserted directly: the overlay shape is authoritative for these kinds.
      expect(ids(dataInPorts(published.inputs))).toEqual(entry.dataIn);
      expect(ids(configurablePorts(published.inputs))).toEqual(entry.configurable);
      expect(ids(published.outputs)).toEqual(entry.outputs);
      expect(published.parameters.map((parameter) => parameter.id)).toEqual(
        entry.parameters
      );
    }
  );
});

describe("Flow/Loops/Utility dynamic-port contract (SAA-2831)", () => {
  it("core.flow.if declares exactly one togglePort for `else`", () => {
    const rule = GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND["core.flow.if"];
    const toggles = (rule.dynamicPorts ?? []).filter(
      (candidate) => candidate.type === "togglePort"
    );
    expect(toggles).toHaveLength(1);
    const toggle = toggles[0];
    if (toggle?.type !== "togglePort") throw new Error("expected togglePort");
    expect(toggle.parameter).toBe("else");
    expect(toggle.port).toMatchObject({ id: "else", direction: "output" });
  });

  it("core.flow.switch declares the cases repeat + hasDefault toggle and no static outputs", () => {
    const manifest = GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND["core.flow.switch"];
    expect(manifest.outputs).toEqual([]);

    const rules = manifest.dynamicPorts ?? [];
    const repeat = rules.find(
      (candidate) => candidate.type === "repeatFromParameter"
    );
    if (repeat?.type !== "repeatFromParameter") {
      throw new Error("expected repeatFromParameter");
    }
    expect(repeat.parameter).toBe("cases");
    expect(repeat.direction).toBe("output");

    const toggle = rules.find((candidate) => candidate.type === "togglePort");
    if (toggle?.type !== "togglePort") {
      throw new Error("expected togglePort");
    }
    expect(toggle.parameter).toBe("hasDefault");
    expect(toggle.port).toMatchObject({ id: "default", direction: "output" });
  });

  it.each(LOOP_KINDS)(
    "%s publishes exactly one loop-body exit connection",
    (kind) => {
      const manifest = GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND[kind];
      const connections = manifest.connections ?? [];
      expect(connections).toHaveLength(1);
      expect(connections[0]?.id).toBe("loop");
      expect(connections[0]?.metadata?.["loopBody"]).toBe("exit");
    }
  );
});

describe("core.utility.debug structured opt-in manifest (P4-05 / SAA-2887)", () => {
  const manifest = GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND["core.utility.debug"];

  it("publishes the structured debug role and opt-in flag", () => {
    expect(manifest).toBeDefined();
    expect(manifest.metadata?.debugRole).toBe("structured");
    expect(manifest.metadata?.optIn).toBe(true);
  });

  it("declares value passthrough plus the debug record outputs", () => {
    expect(ids(manifest.inputs)).toEqual([
      "value",
      "enabled",
      "label",
      "level",
      "includeValue",
    ]);
    expect(ids(manifest.outputs)).toEqual(["value", "debug"]);
    expect(
      manifest.inputs.find((port) => port.id === "value")?.metadata
        ?.defaultInput
    ).toBe(true);
  });

  it("publishes localized, non-bare port labels", () => {
    for (const port of [...manifest.inputs, ...manifest.outputs]) {
      expect(typeof port.label).toBe("string");
      if (port.label.startsWith("graph.")) {
        const resolved = resolveLocale(EN, port.label);
        expect(typeof resolved).toBe("string");
        expect((resolved as string).length).toBeGreaterThan(0);
      }
      // No port may fall back to the bare lower-case property label.
      expect(port.label).not.toBe("value");
    }
  });
});
