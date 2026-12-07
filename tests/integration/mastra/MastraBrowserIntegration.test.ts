/**
 * @module as-graph/tests/integration/mastra/MastraBrowserIntegration
 * @summary P2-05: a declarative workflow document authored through the builder and
 * carrying a `core.io.browser` node round-trips through JSON unchanged,
 * validates against the built-in + Mastra catalogue, and compiles to a Mastra
 * workflow with one step.
 */
import { describe, it, expect } from "@jest/globals";
import {
  GraphWorkflowDocumentBuilder,
  graphWorkflowDocumentDeserializer,
  graphWorkflowDocumentSerializer,
  isGraphJsonSafeValue,
} from "../../../src/shared/graph";
import { BrowserNode } from "../../../src/mastra/nodes/browser/node";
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

describe("Mastra declarative browser document (P2-05)", () => {
  it("round-trips, validates and compiles a builder-authored browser node", async () => {
    const builder = new GraphWorkflowDocumentBuilder(
      "browser-builder",
      "Browser Builder"
    );
    builder.addDerivedNode(BrowserNode as never, { id: "browser" });
    builder.getNode("browser")!.parameters = {
      name: "builder-browser",
      provider: "playwright",
      headless: true,
      viewportWidth: 1024,
      viewportHeight: 768,
      action: "snapshot",
      includeText: true,
    } as never;
    builder.addInput({ id: "url" });
    builder.addOutput({ id: "resource" });
    builder.addEdge({
      id: "url-in",
      type: "data",
      source: { scope: "workflow", port: "url" },
      target: { scope: "node", nodeId: "browser", port: "url" },
    });
    builder.addEdge({
      id: "resource-out",
      type: "data",
      source: { scope: "node", nodeId: "browser", port: "resource" },
      target: { scope: "workflow", port: "resource" },
    });

    const built = builder.build();
    expect(built.nodes.map((entry) => entry.kind)).toEqual(["core.io.browser"]);
    expect(built.nodes[0].parameters).toMatchObject({
      name: "builder-browser",
      provider: "playwright",
      headless: true,
      viewportWidth: 1024,
      viewportHeight: 768,
      action: "snapshot",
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

    // And it compiles to a Mastra workflow with one step for the browser node.
    const compiled = new MastraWorkflowCompiler({
      stepHandlers: createMastraNodeStepHandlers(),
    }).compile(built);
    expect([...compiled.steps.keys()]).toEqual(["browser"]);
  }, 60_000);
});
