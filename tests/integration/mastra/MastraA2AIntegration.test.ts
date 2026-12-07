/**
 * @module as-graph/tests/integration/mastra/MastraA2AIntegration
 * @summary P2-04: a declarative workflow document authored through the builder
 * and carrying a `core.agent.a2a` node round-trips through JSON unchanged,
 * validates against the built-in + Mastra catalogue, and compiles to a Mastra
 * workflow with one step per node.
 */
import { describe, it, expect } from "@jest/globals";
import {
  GraphWorkflowDocumentBuilder,
  graphWorkflowDocumentDeserializer,
  graphWorkflowDocumentSerializer,
  isGraphJsonSafeValue,
} from "../../../src/shared/graph";
import { AgentA2ANode } from "../../../src/mastra/nodes/a2a/node";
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

describe("Mastra declarative A2A document (P2-04)", () => {
  it("round-trips, validates and compiles a builder-authored A2A node", async () => {
    const builder = new GraphWorkflowDocumentBuilder(
      "a2a-builder",
      "A2A Builder"
    );
    builder.addDerivedNode(AgentA2ANode as never, { id: "a2a" });
    builder.getNode("a2a")!.parameters = {
      name: "builder-a2a",
      description: "external agent",
      url: "https://agent.example.com",
      protocolVersion: "0.3",
      retries: 1,
      timeoutMs: 5000,
    } as never;
    builder.addInput({ id: "message" });
    builder.addOutput({ id: "resource" });
    builder.addEdge({
      id: "message-in",
      type: "data",
      source: { scope: "workflow", port: "message" },
      target: { scope: "node", nodeId: "a2a", port: "message" },
    });
    builder.addEdge({
      id: "resource-out",
      type: "data",
      source: { scope: "node", nodeId: "a2a", port: "resource" },
      target: { scope: "workflow", port: "resource" },
    });

    const built = builder.build();
    expect(built.nodes.map((entry) => entry.kind)).toEqual([
      "core.agent.a2a",
    ]);
    expect(built.nodes[0].parameters).toMatchObject({
      name: "builder-a2a",
      url: "https://agent.example.com",
      protocolVersion: "0.3",
      retries: 1,
      timeoutMs: 5000,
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

    // And it compiles to a Mastra workflow with one step for the A2A node.
    const compiled = new MastraWorkflowCompiler({
      stepHandlers: createMastraNodeStepHandlers(),
    }).compile(built);
    expect([...compiled.steps.keys()]).toEqual(["a2a"]);
  }, 60_000);
});
