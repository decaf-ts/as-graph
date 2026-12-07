/**
 * @module as-graph/tests/integration/mastra/MastraKnowledgeIntegration
 * @summary P2-03 D6: a declarative workflow document authored through the
 * builder and carrying a `core.agent.knowledge` node round-trips through JSON
 * unchanged, validates against the built-in + Mastra catalogue, and compiles to
 * a Mastra workflow with one step per node.
 */
import { describe, it, expect } from "@jest/globals";
import {
  GraphWorkflowDocumentBuilder,
  graphWorkflowDocumentDeserializer,
  graphWorkflowDocumentSerializer,
  isGraphJsonSafeValue,
} from "../../../src/shared/graph";
import { AgentKnowledgeNode } from "../../../src/mastra/nodes/knowledge/node";
import { createMastraNodeStepHandlers } from "../../../src/mastra/nodes";
import { MastraGraphExecutionBackend } from "../../../src/mastra/MastraGraphExecutionBackend";
import { MastraWorkflowCompiler } from "../../../src/mastra/MastraWorkflowCompiler";
import { GraphWorkflowDocumentValidator } from "../../../src/engine/validation/GraphWorkflowDocumentValidator";
import { registerBuiltInGraphNodes } from "../../../src/engine/catalog/GraphBuiltInRegistrations";
import { freshCatalogue } from "../../unit/graph/engine-fixtures";

async function catalogue() {
  const built = freshCatalogue();
  await registerBuiltInGraphNodes(built);
  for (const registration of new MastraGraphExecutionBackend().nodeRegistrations()) {
    await built.register(registration);
  }
  return built;
}

describe("Mastra declarative knowledge document (P2-03 D6)", () => {
  it("round-trips, validates and compiles a builder-authored knowledge node", async () => {
    const builder = new GraphWorkflowDocumentBuilder(
      "knowledge-builder",
      "Knowledge Builder"
    );
    builder.addDerivedNode(AgentKnowledgeNode as never, { id: "kb" });
    builder.getNode("kb")!.parameters = {
      name: "builder-kb",
      provider: "memory",
      chunkSize: 40,
      chunkOverlap: 8,
      topK: 2,
    } as never;
    builder.addInput({ id: "documents" });
    builder.addOutput({ id: "resource" });
    builder.addEdge({
      id: "documents-in",
      type: "data",
      source: { scope: "workflow", port: "documents" },
      target: { scope: "node", nodeId: "kb", port: "documents" },
    });
    builder.addEdge({
      id: "resource-out",
      type: "data",
      source: { scope: "node", nodeId: "kb", port: "resource" },
      target: { scope: "workflow", port: "resource" },
    });

    const built = builder.build();
    expect(built.nodes.map((entry) => entry.kind)).toEqual([
      "core.agent.knowledge",
    ]);
    expect(built.nodes[0].parameters).toMatchObject({
      name: "builder-kb",
      provider: "memory",
      chunkSize: 40,
      chunkOverlap: 8,
      topK: 2,
    });

    // The document survives a JSON round-trip unchanged.
    expect(isGraphJsonSafeValue(built)).toBe(true);
    const roundTripped = graphWorkflowDocumentDeserializer(
      graphWorkflowDocumentSerializer(built)
    );
    expect(roundTripped).toEqual(built);

    // The full validation gate over the built-in + Mastra catalogue accepts it.
    const validator = new GraphWorkflowDocumentValidator({
      catalogue: await catalogue(),
    });
    const validation = await validator.validate(built);
    expect(validation.valid).toBe(true);
    expect(validation.issues).toEqual([]);

    // And it compiles to a Mastra workflow with one step for the knowledge node.
    const compiled = new MastraWorkflowCompiler({
      stepHandlers: createMastraNodeStepHandlers(),
    }).compile(built);
    expect([...compiled.steps.keys()]).toEqual(["kb"]);
  }, 60_000);
});
