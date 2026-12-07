/**
 * @module as-graph/tests/unit/graph/mastra/MastraCompilerStepMatrix
 * @summary SAA-2613 step-per-node acceptance: every document node compiles to a
 * step whose id is the node id and whose metadata carries its canonical
 * `{id, kind}` origin, including loops and `core.flow.break`.
 * @description Drives the production `MastraWorkflowCompiler` over a mixed
 * control/leaf document and over the full 143-kind built-in catalogue. The
 * only injected pieces are the step handler sets the host owns; the compiler,
 * control-step translation, metadata stamping, and topology planning are real.
 */
import { describe, it, expect } from "@jest/globals";
import {
  MastraWorkflowCompiler,
  GRAPH_MASTRA_BATCHES_KIND,
  GRAPH_MASTRA_BREAK_KIND,
  GRAPH_MASTRA_FOREACH_KIND,
  GRAPH_MASTRA_IF_KIND,
  GRAPH_MASTRA_SWITCH_KIND,
  GRAPH_MASTRA_UNTIL_KIND,
  GRAPH_MASTRA_WHILE_KIND,
  GRAPH_MASTRA_HUMAN_APPROVAL_KIND,
} from "../../../../src/mastra/MastraWorkflowCompiler";
import { createMastraDefaultStepHandlers } from "../../../../src/mastra/MastraDefaultStepHandlers";
import { createMastraEngineNeutralStepHandlers } from "../../../../src/mastra/MastraEngineNeutralStepHandlers";
import { createMastraNodeStepHandlers } from "../../../../src/mastra/nodes";
import { GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND } from "../../../../src/node";
import { MASTRA_NODE_MANIFESTS_BY_KIND } from "../../../../src/mastra/nodes";
import { document, edge, node, port } from "../../../../src/workflows/builders";
import type { GraphWorkflowDocument } from "../../../../src/shared/graph";

interface CompiledStep {
  id?: string;
  metadata?: { decafNode?: { id?: string; kind?: string } };
  execute?: unknown;
}

/** The stamp the compiler must put on every translated step. */
function decafNodeOf(step: unknown): { id?: string; kind?: string } | undefined {
  return (step as CompiledStep)?.metadata?.decafNode;
}

/** A one-node loop body used by every loop kind in the mixed document. */
function loopBody(id: string): GraphWorkflowDocument {
  return document({
    id,
    nodes: [node("inner", "value", { value: 1 })],
  });
}

/** A mixed document containing every compiler-owned control kind and leaves. */
function controlDocument(): GraphWorkflowDocument {
  return document({
    id: "mastra-step-matrix-control",
    name: "mastra-step-matrix-control",
    inputs: [port("n"), port("items")],
    outputs: [port("out")],
    nodes: [
      node("leaf-value", "value", { value: 1 }),
      node("leaf-result", "result"),
      node("leaf-log", "core.utility.log", { message: "hi" }),
      node(
        GRAPH_MASTRA_IF_KIND,
        GRAPH_MASTRA_IF_KIND,
        {
          else: true,
          condition: { op: "eq", left: { path: "value" }, right: { const: true } },
        }
      ),
      node(
        GRAPH_MASTRA_SWITCH_KIND,
        GRAPH_MASTRA_SWITCH_KIND,
        {
          cases: [
            {
              id: "high",
              label: "High",
              outputPort: "high",
              condition: {
                op: "gte",
                left: { path: "value" },
                right: { const: 50 },
              },
            },
          ],
          hasDefault: true,
          defaultPort: "default",
        }
      ),
      node(GRAPH_MASTRA_HUMAN_APPROVAL_KIND, GRAPH_MASTRA_HUMAN_APPROVAL_KIND, {
        message: "Approve?",
      }),
      node(
        GRAPH_MASTRA_FOREACH_KIND,
        GRAPH_MASTRA_FOREACH_KIND,
        { itemPort: "item", resultPort: "result" },
        { loop: { body: loopBody("mastra-step-matrix-foreach-body") } }
      ),
      node(
        GRAPH_MASTRA_WHILE_KIND,
        GRAPH_MASTRA_WHILE_KIND,
        {
          maxIterations: 3,
          inputPort: "state",
          outputPort: "state",
          condition: { op: "lt", left: { path: "n" }, right: { const: 3 } },
        },
        { loop: { body: loopBody("mastra-step-matrix-while-body") } }
      ),
      node(
        GRAPH_MASTRA_UNTIL_KIND,
        GRAPH_MASTRA_UNTIL_KIND,
        {
          maxIterations: 3,
          inputPort: "state",
          outputPort: "state",
          condition: {
            op: "gte",
            left: { path: "n" },
            right: { const: 3 },
          },
        },
        { loop: { body: loopBody("mastra-step-matrix-until-body") } }
      ),
      node(GRAPH_MASTRA_BREAK_KIND, GRAPH_MASTRA_BREAK_KIND),
    ],
    edges: [edge("e1", ["node", "leaf-result", "value"], ["workflow", "out"])],
  });
}

describe("Mastra compiler step-per-node matrix (SAA-2613)", () => {
  it("compiles every control and leaf node to its own step with a decafNode stamp", () => {
    const compiler = new MastraWorkflowCompiler({
      stepHandlers: createMastraDefaultStepHandlers(),
    });
    const source = controlDocument();
    const compiled = compiler.compile(source);

    expect(compiled.steps.size).toBe(source.nodes.length);
    for (const documentNode of source.nodes) {
      const step = compiled.steps.get(documentNode.id);
      expect({ id: documentNode.id, defined: step !== undefined }).toEqual({
        id: documentNode.id,
        defined: true,
      });
      const compiledStep = step as CompiledStep;
      expect(compiledStep.id).toBe(documentNode.id);
      expect(decafNodeOf(step)).toEqual({
        id: documentNode.id,
        kind: documentNode.kind,
      });
    }
  });

  it("compiles the full 143-kind built-in catalogue to one step per kind", () => {
    const allKinds = [
      ...Object.keys(GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND),
      ...Object.keys(MASTRA_NODE_MANIFESTS_BY_KIND),
    ];
    expect(allKinds).toHaveLength(143);
    expect(new Set(allKinds).size).toBe(allKinds.length);

    const failures: Array<{ kind: string; error: string }> = [];
    const steps: Array<{ kind: string; step: CompiledStep }> = [];

    for (const [index, kind] of allKinds.entries()) {
      try {
        const compiler = new MastraWorkflowCompiler({
          stepHandlers: [
            ...createMastraEngineNeutralStepHandlers(),
            ...createMastraNodeStepHandlers(),
          ],
        });
        const source = new KindDocumentFactory(index, kind).build();
        const compiled = compiler.compile(source);
        const step = compiled.steps.get("subject") as CompiledStep;
        expect(compiled.steps.size).toBe(1);
        steps.push({ kind, step });
      } catch (error) {
        failures.push({
          kind,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    expect(failures).toEqual([]);
    for (const { kind, step } of steps) {
      expect({ kind, id: step.id, decafNode: decafNodeOf(step) }).toEqual({
        kind,
        id: "subject",
        decafNode: { id: "subject", kind },
      });
    }
  });
});

/** Builds a single-node document for one catalogue kind with compile-safe parameters. */
class KindDocumentFactory {
  constructor(
    private readonly index: number,
    private readonly kind: string
  ) {}

  build(): GraphWorkflowDocument {
    const { parameters, extra } = this.shape();
    return document({
      id: `mastra-step-matrix-${this.index}`,
      name: `mastra-step-matrix-${this.kind}`,
      nodes: [node("subject", this.kind, parameters, extra)],
    });
  }

  private shape(): {
    parameters: Record<string, unknown>;
    extra?: { loop: { body: GraphWorkflowDocument } };
  } {
    switch (this.kind) {
      case GRAPH_MASTRA_FOREACH_KIND:
        return {
          parameters: { itemPort: "item", resultPort: "result" },
          extra: { loop: { body: this.body() } },
        };
      case GRAPH_MASTRA_BATCHES_KIND:
        return {
          parameters: { batchSize: 2, itemPort: "batch", resultPort: "result" },
          extra: { loop: { body: this.body() } },
        };
      case GRAPH_MASTRA_WHILE_KIND:
      case GRAPH_MASTRA_UNTIL_KIND:
        return {
          parameters: {
            maxIterations: 3,
            inputPort: "state",
            outputPort: "state",
            condition: { op: "lt", left: { path: "n" }, right: { const: 3 } },
          },
          extra: { loop: { body: this.body() } },
        };
      case "core.trigger.schedule":
        return { parameters: { cron: "0 * * * *" } };
      case "core.agent.hitl":
        return {
          parameters: {
            resumeSchema: {
              type: "object",
              properties: { approved: { type: "boolean" } },
            },
          },
        };
      default:
        return { parameters: {} };
    }
  }

  private body(): GraphWorkflowDocument {
    return document({
      id: `mastra-step-matrix-body-${this.index}`,
      nodes: [node("inner", "value", { value: 1 })],
    });
  }
}
