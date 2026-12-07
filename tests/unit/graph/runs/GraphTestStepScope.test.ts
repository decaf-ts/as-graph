/**
 * @module as-graph/tests/unit/graph/runs/GraphTestStepScope
 * @summary SAA-2595 (P1-06 / UI1) verification: the isolated Test-step scope
 *   builder.
 * @description Proves the "Test step" isolator: edges inside the selection are
 * preserved, incoming data edges become seeded workflow boundary inputs,
 * outgoing data edges become Test-step outputs, an edge-less selected node
 * gets a coverage edge, explicit `nodeInputs` win over `upstream`, and the
 * source document is never mutated (deep-equal before/after, cloned nodes).
 */
import { describe, it, expect } from "@jest/globals";
import type { GraphWorkflowDocument } from "../../../../src/shared/graph";
import { buildGraphTestStepScope } from "../../../../src/engine/runs/GraphTestStep";
import {
  documentEdge,
  documentNode,
  documentPort,
  handResolvedWorkflow,
} from "../../../unit/graph/engine-fixtures";

/** A document whose resolved nodes are `a -> b -> c`, seeded from the boundary. */
function sourceDocument(): GraphWorkflowDocument {
  return {
    id: "gts-source",
    name: "gts-source",
    inputs: [
      documentPort("seed"),
      documentPort("boundaryIn", { defaultValue: 9 }),
    ],
    outputs: [documentPort("result")],
    nodes: [
      documentNode("a", "test.src"),
      documentNode("b", "test.mid"),
      documentNode("c", "test.sink"),
    ],
    edges: [
      documentEdge("e_seed", ["workflow", "seed"], ["node", "a", "in"]),
      documentEdge("e_ab", ["node", "a", "out"], ["node", "b", "x"]),
      documentEdge("e_bnd", ["workflow", "boundaryIn"], ["node", "b", "extra"]),
      documentEdge("e_bc", ["node", "b", "out"], ["node", "c", "in"]),
      documentEdge("e_out", ["node", "c", "out"], ["workflow", "result"]),
    ],
  };
}

/** Hand-resolves the source document so the builder can be unit-tested directly. */
function resolvedSource() {
  const doc = sourceDocument();
  return handResolvedWorkflow(
    doc,
    [
      { id: "a", kind: "test.src", inputs: ["in"], outputs: ["out"] },
      { id: "b", kind: "test.mid", inputs: ["x", "extra"], outputs: ["out"] },
      { id: "c", kind: "test.sink", inputs: ["in"], outputs: ["out"] },
    ],
    [
      ["e_seed", "$workflow", "seed", "a", "in"],
      ["e_ab", "a", "out", "b", "x"],
      ["e_bnd", "$workflow", "boundaryIn", "b", "extra"],
      ["e_bc", "b", "out", "c", "in"],
      ["e_out", "c", "out", "$workflow", "result"],
    ]
  );
}

describe("buildGraphTestStepScope (SAA-2595)", () => {
  it("isolates a single node: incoming edge becomes a seeded boundary input, outgoing edge becomes an output", () => {
    const source = sourceDocument();
    const resolved = resolvedSource();

    const scope = buildGraphTestStepScope(source, resolved, {
      target: { nodeIds: ["b"] },
      upstream: { a: { out: 5 } },
      inputs: { boundaryIn: 3 },
    });

    // Only the selected node is cloned into the isolated document.
    expect(scope.document.nodes.map((node) => node.id)).toEqual(["b"]);
    expect(scope.targetNodeIds).toEqual(["b"]);

    // e_ab (a.out -> b.x) becomes a boundary input edge seeded from upstream.
    const incoming = scope.document.edges.find(
      (edge) =>
        edge.type === "data" &&
        edge.target.scope === "node" &&
        edge.target.nodeId === "b" &&
        edge.target.port === "x"
    );
    expect(incoming).toBeDefined();
    expect(incoming!.source).toEqual({
      scope: "workflow",
      port: "test.step.in.a.out",
    });
    expect(scope.inputs["test.step.in.a.out"]).toBe(5);
    expect(scope.injectedNodeIds).toEqual(["a"]);
    expect(scope.missingUpstream).toEqual([]);

    // e_bnd (workflow.boundaryIn -> b.extra) keeps the original boundary port id
    // and is seeded from the request `inputs`.
    const boundary = scope.document.edges.find(
      (edge) =>
        edge.target.scope === "node" &&
        edge.target.nodeId === "b" &&
        edge.target.port === "extra"
    );
    expect(boundary!.source).toEqual({ scope: "workflow", port: "boundaryIn" });
    expect(scope.inputs["boundaryIn"]).toBe(3);

    // e_bc (b.out -> c.in) becomes a Test-step output (c is outside the selection).
    const outgoing = scope.document.edges.find(
      (edge) =>
        edge.source.scope === "node" &&
        edge.source.nodeId === "b" &&
        edge.source.port === "out"
    );
    expect(outgoing).toBeDefined();
    expect(outgoing!.target.scope).toBe("workflow");
    expect(scope.document.outputs.map((port) => port.id)).toContain(
      (outgoing!.target as { port: string }).port
    );

    // The source document id/name are carried over.
    expect(scope.document.id).toBe("gts-source");
    expect(scope.document.name).toBe("gts-source");
    expect(scope.document.metadata).toMatchObject({
      testStep: { targetNodeIds: ["b"] },
    });
  });

  it("preserves internal edges when a subgraph is selected", () => {
    const source = sourceDocument();
    const resolved = resolvedSource();

    const scope = buildGraphTestStepScope(source, resolved, {
      target: { nodeIds: ["a", "b"] },
      inputs: { seed: 1, boundaryIn: 2 },
    });

    expect(scope.targetNodeIds).toEqual(["a", "b"]);
    expect(scope.document.nodes.map((node) => node.id).sort()).toEqual([
      "a",
      "b",
    ]);

    // The a -> b internal edge is kept verbatim (same id/endpoints).
    const internal = scope.document.edges.find((edge) => edge.id === "e_ab");
    expect(internal).toEqual(
      source.edges.find((edge) => edge.id === "e_ab")
    );

    // Boundary seed edge uses the original workflow port id.
    expect(
      scope.document.edges.some(
        (edge) =>
          edge.source.scope === "workflow" &&
          edge.source.port === "seed" &&
          edge.target.scope === "node" &&
          edge.target.nodeId === "a"
      )
    ).toBe(true);

    // The b -> c edge (c outside) is surfaced as an output.
    expect(
      scope.document.edges.some(
        (edge) =>
          edge.source.scope === "node" &&
          edge.source.nodeId === "b" &&
          edge.source.port === "out" &&
          edge.target.scope === "workflow"
      )
    ).toBe(true);

    // No edge into or out of c leaks into the isolated document.
    expect(
      scope.document.edges.some((edge) => edge.id === "e_bc")
    ).toBe(false);
  });

  it("applies a workflow input port default value on the boundary port", () => {
    const source = sourceDocument();
    const resolved = resolvedSource();

    const scope = buildGraphTestStepScope(source, resolved, {
      target: { nodeIds: ["b"] },
    });

    const boundaryPort = scope.document.inputs.find(
      (port) => port.id === "boundaryIn"
    );
    expect(boundaryPort).toEqual({ id: "boundaryIn", defaultValue: 9 });
    // A default is not pre-seeded into the run's input values.
    expect(scope.inputs["boundaryIn"]).toBeUndefined();
    // The missing upstream edge is reported but does not fail the scope build.
    expect(scope.missingUpstream).toContain("a");
  });

  it("lets explicit nodeInputs override an injected upstream value for the same port", () => {
    const source = sourceDocument();
    const resolved = resolvedSource();

    const scope = buildGraphTestStepScope(source, resolved, {
      target: { nodeIds: ["b"] },
      upstream: { a: { out: 5 } },
      nodeInputs: { b: { x: 42 } },
    });

    const inbound = scope.document.edges.find(
      (edge) =>
        edge.target.scope === "node" &&
        edge.target.nodeId === "b" &&
        edge.target.port === "x"
    );
    const portId = (inbound!.source as { port: string }).port;
    expect(scope.inputs[portId]).toBe(42);
    // The explicit override satisfies the port, so it is not reported missing.
    expect(scope.missingUpstream).not.toContain("a");
  });

  it("injects nodeInputs for a port that has no original incoming edge", () => {
    const source = sourceDocument();
    const resolved = resolvedSource();

    const scope = buildGraphTestStepScope(source, resolved, {
      target: { nodeIds: ["b"] },
      nodeInputs: { b: { extra: 7 } },
    });

    const explicitEdge = scope.document.edges.find(
      (edge) =>
        edge.target.scope === "node" &&
        edge.target.nodeId === "b" &&
        edge.target.port === "extra"
    );
    expect(explicitEdge).toBeDefined();
    const portId = (explicitEdge!.source as { port: string }).port;
    expect(scope.inputs[portId]).toBe(7);
  });

  it("adds a coverage edge for a selected node left with no edges", () => {
    const doc: GraphWorkflowDocument = {
      id: "gts-solo",
      name: "gts-solo",
      inputs: [],
      outputs: [],
      nodes: [documentNode("solo", "test.solo")],
      edges: [],
    };
    const resolved = handResolvedWorkflow(
      doc,
      [{ id: "solo", kind: "test.solo", inputs: [], outputs: ["out"] }],
      []
    );

    const scope = buildGraphTestStepScope(doc, resolved, {
      target: { nodeIds: ["solo"] },
    });

    expect(scope.document.edges).toHaveLength(1);
    const coverage = scope.document.edges[0];
    expect(coverage.source).toEqual({
      scope: "node",
      nodeId: "solo",
      port: "out",
    });
    expect(coverage.target.scope).toBe("workflow");
    expect(scope.document.outputs).toHaveLength(1);
  });

  it("never mutates the source document (deep-equal before/after, cloned nodes)", () => {
    const source = sourceDocument();
    const resolved = resolvedSource();
    const before = JSON.parse(JSON.stringify(source)) as GraphWorkflowDocument;

    const scope = buildGraphTestStepScope(source, resolved, {
      target: { nodeIds: ["b"] },
      upstream: { a: { out: 5 } },
    });

    expect(source).toEqual(before);
    expect(scope.document).not.toBe(source);
    expect(scope.document.nodes[0]).not.toBe(source.nodes[1]);
  });

  it("rejects an unknown target node with GRAPH_NODE_NOT_FOUND", () => {
    const source = sourceDocument();
    const resolved = resolvedSource();

    expect(() =>
      buildGraphTestStepScope(source, resolved, {
        target: { nodeIds: ["missing"] },
      })
    ).toThrow(
      expect.objectContaining({ graphCode: "GRAPH_NODE_NOT_FOUND" })
    );
  });

  it("rejects an explicit input for an undeclared node port", () => {
    const source = sourceDocument();
    const resolved = resolvedSource();

    expect(() =>
      buildGraphTestStepScope(source, resolved, {
        target: { nodeIds: ["b"] },
        nodeInputs: { b: { notAPort: 1 } },
      })
    ).toThrow(
      expect.objectContaining({ graphCode: "GRAPH_DOCUMENT_VALIDATION_ERROR" })
    );
  });
});
