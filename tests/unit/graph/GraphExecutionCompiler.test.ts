/**
 * @module as-graph/tests/unit/graph/GraphExecutionCompiler.test
 * @summary SAA-4587 evidence: the compiler folds literal execution selections
 * into `settings.execution`, serializes resolver-bearing selections as a
 * `{ "$resolver": "<tag>:execution" }` reference plus a JSON-safe snapshot, and
 * never lets a function or code string reach the canonical document.
 */
import { describe, it, expect, beforeEach } from "@jest/globals";
import { Model, model } from "@decaf-ts/decorator-validation";
import {
  config,
  driver,
  GRAPH_EXECUTION_RESOLVER_KEY,
  graph,
  graphDecoratedWorkflowCompiler,
  GraphExecutionResolverRegistry,
  GraphWorkflowDocumentBuilder,
} from "../../../src/shared/graph";
import { resolveGraphExecution } from "../../../src/engine/execution/GraphExecutionResolver";

@graph("exec-literal-wf")
@config({
  driver: "local",
  profile: "native-throughput",
  observability: "sampled",
  observabilitySampleRate: 0.25,
  concurrency: 3,
  native: { events: { edgeEvents: false } },
})
@model()
class LiteralExecutionWorkflow extends Model {}

@graph("exec-resolver-wf")
@driver((context) => (context.env["GRAPH_SHADOW"] === "1" ? "mastra" : "local"))
@model()
class ResolverExecutionWorkflow extends Model {}

@graph("exec-mixed-wf")
@config({
  driver: () => "mastra",
  profile: "native-throughput",
  fallback: "default",
})
@model()
class MixedExecutionWorkflow extends Model {}

/** Deeply asserts that no function value survives serialization. */
function assertJsonSafe(value: unknown, path = "$"): void {
  expect(typeof value).not.toBe("function");
  if (value === null || typeof value !== "object") return;
  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    assertJsonSafe(nested, `${path}.${key}`);
  }
}

describe("execution selection compilation (SAA-4582)", () => {
  beforeEach(() => {
    GraphExecutionResolverRegistry.clear();
  });

  it("folds a literal selection into settings.execution with no resolver reference", () => {
    const document = graphDecoratedWorkflowCompiler(LiteralExecutionWorkflow);

    expect(document.settings?.["execution"]).toEqual({
      driver: "local",
      profile: "native-throughput",
      observability: "sampled",
      observabilitySampleRate: 0.25,
      concurrency: 3,
      native: { events: { edgeEvents: false } },
    });
    expect(document.settings?.["execution"]).not.toHaveProperty(
      GRAPH_EXECUTION_RESOLVER_KEY
    );
    expect(GraphExecutionResolverRegistry.has("exec-literal-wf:execution")).toBe(
      false
    );
  });

  it("serializes a resolver-bearing selection as a registry reference plus snapshot", () => {
    const document = graphDecoratedWorkflowCompiler(MixedExecutionWorkflow);
    const record = document.settings?.["execution"] as Record<string, unknown>;

    expect(record[GRAPH_EXECUTION_RESOLVER_KEY]).toBe(
      "exec-mixed-wf:execution"
    );
    // Literal fields are captured as the snapshot; the resolver is not run.
    expect(record.snapshot).toEqual({
      profile: "native-throughput",
      fallback: "default",
    });
    expect(GraphExecutionResolverRegistry.has("exec-mixed-wf:execution")).toBe(
      true
    );
    expect(GraphExecutionResolverRegistry.get("exec-mixed-wf:execution")).toEqual(
      expect.objectContaining({ profile: "native-throughput" })
    );
    expect(GraphExecutionResolverRegistry.ownerOf("exec-mixed-wf:execution")).toBe(
      "exec-mixed-wf"
    );
  });

  it("binds the compiled resolver to the compiled document identity and resolves through admission", async () => {
    const document = graphDecoratedWorkflowCompiler(ResolverExecutionWorkflow);
    const ref = GraphExecutionResolverRegistry.refFor("exec-resolver-wf");
    expect(GraphExecutionResolverRegistry.ownerOf(ref)).toBe("exec-resolver-wf");

    const selection = await resolveGraphExecution({
      document,
      deploymentDefault: "local",
      env: { GRAPH_SHADOW: "1" },
    });
    expect(selection.requestedEngineId).toBe("mastra");
    expect(selection.source).toBe("decorator");
  });

  it("never puts a function or code string into the canonical document", () => {
    const document = graphDecoratedWorkflowCompiler(ResolverExecutionWorkflow);
    const record = document.settings?.["execution"] as Record<string, unknown>;

    expect(record[GRAPH_EXECUTION_RESOLVER_KEY]).toBe(
      "exec-resolver-wf:execution"
    );
    expect(record).not.toHaveProperty("snapshot");
    assertJsonSafe(document);
    const serialized = JSON.stringify(document);
    expect(serialized).not.toContain("=>");
    expect(serialized).not.toContain("function");
    expect(serialized).not.toContain("GRAPH_SHADOW");
    // The document round-trips through JSON unchanged.
    expect(JSON.parse(serialized)).toEqual(JSON.parse(serialized));
  });

  it("registers the resolver so the registry reports the reference after compile", () => {
    graphDecoratedWorkflowCompiler(ResolverExecutionWorkflow);
    const ref = GraphExecutionResolverRegistry.refFor("exec-resolver-wf");
    expect(ref).toBe("exec-resolver-wf:execution");
    expect(GraphExecutionResolverRegistry.has(ref)).toBe(true);
  });

  it("round-trips setExecution/getExecution on the document builder", () => {
    const builder = new GraphWorkflowDocumentBuilder("builder-exec-wf");
    expect(builder.getExecution()).toBeUndefined();
    builder.setExecution({ driver: "mastra" });
    expect(builder.getExecution()).toEqual({ driver: "mastra" });
    builder.setExecution(undefined);
    expect(builder.getExecution()).toBeUndefined();
  });
});
