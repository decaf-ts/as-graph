/**
 * @module as-graph/tests/unit/graph/GraphExecutionDecorators.test
 * @summary SAA-4587 evidence: `@driver`/`@config`/`@observability` merge under
 * `GraphKeys.EXECUTION`, are exact wrappers over `@config`, and survive both
 * decorator orderings relative to `@graph`.
 */
import { describe, it, expect } from "@jest/globals";
import { Metadata } from "@decaf-ts/decoration";
import { Model, model } from "@decaf-ts/decorator-validation";
import {
  config,
  driver,
  graph,
  GraphKeys,
  graphExecutionMetadataOf,
  observability,
} from "../../../src/shared/graph";

function executionOf(target: unknown) {
  return Metadata.get(target as never, GraphKeys.EXECUTION);
}

@graph("exec-driver-wf")
@driver("mastra")
@model()
class DriverWorkflow extends Model {}

@graph("exec-config-driver-wf")
@config({ driver: "mastra" })
@model()
class ConfigDriverWorkflow extends Model {}

@graph("exec-observability-wf")
@observability("full")
@model()
class ObservabilityWorkflow extends Model {}

@graph("exec-config-observability-wf")
@config({ observability: "full" })
@model()
class ConfigObservabilityWorkflow extends Model {}

@graph("exec-merged-wf")
@config({ profile: "native-throughput", fallback: "default", concurrency: 2 })
@driver("dagster")
@observability("sampled")
@model()
class MergedWorkflow extends Model {}

// `@graph` applies first (it is drawn above `@driver`), and `@driver` writes to
// the already-wrapped constructor.
@driver("mastra")
@graph("exec-driver-above-graph-wf")
@model()
class DriverAboveGraphWorkflow extends Model {}

// `@driver` applies first (bottom-up) and `@graph` must re-attach it across the
// uimodel wrapper.
@graph("exec-driver-below-graph-wf")
@driver("mastra")
@model()
class DriverBelowGraphWorkflow extends Model {}

describe("@driver/@config/@observability metadata (SAA-4582)", () => {
  it("@driver is exactly @config({ driver })", () => {
    expect(executionOf(DriverWorkflow)).toEqual({ driver: "mastra" });
    expect(executionOf(DriverWorkflow)).toEqual(
      executionOf(ConfigDriverWorkflow)
    );
  });

  it("@observability is exactly @config({ observability })", () => {
    expect(executionOf(ObservabilityWorkflow)).toEqual({
      observability: "full",
    });
    expect(executionOf(ObservabilityWorkflow)).toEqual(
      executionOf(ConfigObservabilityWorkflow)
    );
  });

  it("merges every decorator into one EXECUTION record", () => {
    expect(executionOf(MergedWorkflow)).toEqual({
      profile: "native-throughput",
      fallback: "default",
      concurrency: 2,
      driver: "dagster",
      observability: "sampled",
    });
  });

  it("keeps the selection under the EXECUTION key, not node display metadata", () => {
    const graphMetadata = Metadata.get(
      MergedWorkflow as never,
      GraphKeys.GRAPH
    ) as Record<string, unknown> | undefined;
    // The selection is a child of the graph root under `execution` (the key
    // hierarchy of GraphKeys.EXECUTION), never a top-level display field.
    expect(graphMetadata).not.toHaveProperty("driver");
    expect(graphMetadata?.execution).toEqual(executionOf(MergedWorkflow));
    expect(Metadata.get(MergedWorkflow as never, GraphKeys.NODE)).toBeUndefined();
  });

  it("reads the same execution metadata through the public reader", () => {
    expect(graphExecutionMetadataOf(MergedWorkflow as never)).toEqual(
      executionOf(MergedWorkflow)
    );
  });

  it("preserves the selection regardless of @graph decoration order", () => {
    expect(executionOf(DriverAboveGraphWorkflow)).toEqual({
      driver: "mastra",
    });
    expect(executionOf(DriverBelowGraphWorkflow)).toEqual({
      driver: "mastra",
    });
    expect(
      graphExecutionMetadataOf(DriverAboveGraphWorkflow as never)
    ).toEqual({ driver: "mastra" });
    expect(
      graphExecutionMetadataOf(DriverBelowGraphWorkflow as never)
    ).toEqual({ driver: "mastra" });
  });
});
