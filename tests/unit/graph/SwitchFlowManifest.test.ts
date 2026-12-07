/**
 * @module as-graph/tests/unit/graph/SwitchFlowManifest.test
 * @summary Manifest contract for the `core.flow.switch` effective output ports
 * (06-findings F7/§2.1).
 * @description Asserts that the published switch manifest declares no static
 * outputs, publishes the case/default dynamic-port hints, and expands the
 * configured cases plus the optional default port through the backend resolver.
 * "No static outputs" is a structural declaration, not a terminal node.
 */
import { describe, it, expect } from "@jest/globals";
import { GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND } from "../../../src/node";
import { resolveGraphNodeManifest } from "../../../src";
import type { GraphJsonValue } from "../../../src/shared/graph";

const SWITCH_MANIFEST =
  GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND["core.flow.switch"];

const CASES: GraphJsonValue[] = [
  {
    id: "case-one",
    label: "Case One",
    outputPort: "first",
    condition: { op: "eq", left: { path: "value" }, right: { const: 1 } },
  },
  {
    id: "case-two",
    label: "Case Two",
    outputPort: "second",
    condition: { op: "eq", left: { path: "value" }, right: { const: 2 } },
  },
];

describe("core.flow.switch effective-port contract", () => {
  it("publishes no static outputs and declares the case/default dynamic-port hints", () => {
    expect(SWITCH_MANIFEST.outputs).toEqual([]);

    const repeat = SWITCH_MANIFEST.dynamicPorts?.find(
      (rule) => rule.type === "repeatFromParameter"
    );
    expect(repeat?.type).toBe("repeatFromParameter");
    if (repeat?.type !== "repeatFromParameter") return;
    expect(repeat.parameter).toBe("cases");
    expect(repeat.itemIdPath).toBe("outputPort");
    expect(repeat.itemLabelPath).toBe("label");
    expect(repeat.direction).toBe("output");
    expect(repeat.portIdTemplate).toBe("${id}");

    const toggle = SWITCH_MANIFEST.dynamicPorts?.find(
      (rule) => rule.type === "togglePort"
    );
    expect(toggle?.type).toBe("togglePort");
    if (toggle?.type !== "togglePort") return;
    expect(toggle.parameter).toBe("hasDefault");
    expect(toggle.equals).toBe(true);
    expect(toggle.port).toMatchObject({ id: "default", direction: "output" });
  });

  it("expands the configured cases and the default port into effective outputs", () => {
    const resolved = resolveGraphNodeManifest(SWITCH_MANIFEST, {
      cases: CASES,
      hasDefault: true,
    });

    expect(resolved.outputs.map((port) => port.id)).toEqual([
      "first",
      "second",
      "default",
    ]);
    expect(resolved.outputs.map((port) => port.label)).toEqual([
      "Case One",
      "Case Two",
      "graph.node.flow_control.switch.ports.output.default.label",
    ]);
    expect(
      resolved.outputs.every((port) => port.direction === "output")
    ).toBe(true);
    // The dynamic-port declaration is carried on the resolved manifest.
    expect(resolved.dynamicPorts).toEqual(SWITCH_MANIFEST.dynamicPorts);
  });

  it("omits the default port when hasDefault is false", () => {
    const resolved = resolveGraphNodeManifest(SWITCH_MANIFEST, {
      cases: CASES,
      hasDefault: false,
    });

    expect(resolved.outputs.map((port) => port.id)).toEqual([
      "first",
      "second",
    ]);
    expect(resolved.outputs.some((port) => port.id === "default")).toBe(false);
  });

  it("emits no case ports when the cases list is empty", () => {
    const withoutDefault = resolveGraphNodeManifest(SWITCH_MANIFEST, {
      cases: [],
      hasDefault: false,
    });
    expect(withoutDefault.outputs).toEqual([]);

    const withDefault = resolveGraphNodeManifest(SWITCH_MANIFEST, {
      cases: [],
      hasDefault: true,
    });
    expect(withDefault.outputs.map((port) => port.id)).toEqual(["default"]);
    expect(
      withDefault.outputs.some((port) => port.id === "first" || port.id === "second")
    ).toBe(false);
  });
});
