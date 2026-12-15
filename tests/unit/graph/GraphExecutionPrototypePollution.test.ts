/**
 * @module as-graph/tests/unit/graph/GraphExecutionPrototypePollution
 * @summary SAA-4625 regression: prototype-polluting keys in a native feature
 * override or a document's `settings.execution` selection are rejected
 * recursively with `GRAPH_DRIVER_INVALID_SELECTOR`, before any merge or
 * resolver runs, and never mutate `Object.prototype`.
 */
import { describe, it, expect } from "@jest/globals";
import type { GraphWorkflowDocument } from "../../../src/shared/graph";
import { mergeGraphNativeFeatures } from "../../../src/shared/graph";
import { resolveGraphExecution } from "../../../src/engine/execution/GraphExecutionResolver";

const UNSAFE_KEYS = ["__proto__", "constructor", "prototype"] as const;

const POLLUTED_MARKER = "saa4625Polluted";
const POLLUTED_VALUE = "polluted-by-graph-execution";

function payload(json: string): Record<string, unknown> {
  return JSON.parse(json) as Record<string, unknown>;
}

function objectPrototypeOwnNames(): string[] {
  return Object.getOwnPropertyNames(Object.prototype).sort();
}

function expectObjectPrototypeUnpolluted(before: string[]): void {
  expect(Object.getOwnPropertyNames(Object.prototype).sort()).toEqual(before);
  expect(
    Object.prototype.hasOwnProperty.call(Object.prototype, POLLUTED_MARKER)
  ).toBe(false);
  expect(({} as Record<string, unknown>)[POLLUTED_MARKER]).toBeUndefined();
}

function documentWithExecution(execution: unknown): GraphWorkflowDocument {
  return {
    id: "saa4625-prototype-pollution-wf",
    name: "saa4625-prototype-pollution-wf",
    inputs: [],
    outputs: [],
    nodes: [],
    edges: [],
    settings: { execution: execution as never },
  };
}

function mergeWithOwnUnsafeKey(
  key: string,
  placement: "top-level" | "nested-events" | "nested-plan"
): Record<string, unknown> {
  if (placement === "top-level") {
    return payload(
      `{"${key}":{"${POLLUTED_MARKER}":"${POLLUTED_VALUE}"}}`
    );
  }
  const section = placement === "nested-events" ? "events" : "plan";
  return payload(
    `{"${section}":{"${key}":{"${POLLUTED_MARKER}":"${POLLUTED_VALUE}"}}}`
  );
}

function executionWithOwnUnsafeKey(
  key: string,
  placement: "top-level" | "native" | "snapshot" | "snapshot.native"
): { execution: Record<string, unknown>; container: Record<string, unknown> } {
  if (placement === "top-level") {
    const execution = payload(
      `{"driver":"local","${key}":{"${POLLUTED_MARKER}":"${POLLUTED_VALUE}"}}`
    );
    return { execution, container: execution };
  }
  if (placement === "native") {
    const execution = payload(
      `{"driver":"local","native":{"${key}":{"${POLLUTED_MARKER}":"${POLLUTED_VALUE}"}}}`
    );
    return {
      execution,
      container: execution["native"] as Record<string, unknown>,
    };
  }
  if (placement === "snapshot") {
    const execution = payload(
      `{"$resolver":"saa4625-missing-ref","snapshot":{"${key}":{"${POLLUTED_MARKER}":"${POLLUTED_VALUE}"}}}`
    );
    return {
      execution,
      container: execution["snapshot"] as Record<string, unknown>,
    };
  }
  const execution = payload(
    `{"$resolver":"saa4625-missing-ref","snapshot":{"native":{"${key}":{"${POLLUTED_MARKER}":"${POLLUTED_VALUE}"}}}}`
  );
  const snapshot = execution["snapshot"] as Record<string, unknown>;
  return {
    execution,
    container: snapshot["native"] as Record<string, unknown>,
  };
}

describe("graph execution prototype-pollution regressions (SAA-4625)", () => {
  describe("mergeGraphNativeFeatures", () => {
    const placements = [
      "top-level",
      "nested-events",
      "nested-plan",
    ] as const;

    it.each(
      UNSAFE_KEYS.flatMap((key) =>
        placements.map((placement) => [key, placement] as const)
      )
    )(
      "rejects own '%s' key at %s with GRAPH_DRIVER_INVALID_SELECTOR",
      (key, placement) => {
        const before = objectPrototypeOwnNames();
        const override = mergeWithOwnUnsafeKey(key, placement);

        if (placement === "top-level") {
          expect(Object.prototype.hasOwnProperty.call(override, key)).toBe(true);
        } else {
          const section = placement === "nested-events" ? "events" : "plan";
          const nested = override[section] as Record<string, unknown>;
          expect(
            Object.prototype.hasOwnProperty.call(nested, key)
          ).toBe(true);
        }

        expect(() =>
          mergeGraphNativeFeatures(undefined, override as never)
        ).toThrow(
          expect.objectContaining({
            graphCode: "GRAPH_DRIVER_INVALID_SELECTOR",
            details: expect.objectContaining({ key }),
          })
        );

        expectObjectPrototypeUnpolluted(before);
      }
    );
  });

  describe("resolveGraphExecution", () => {
    const placements = [
      "top-level",
      "native",
      "snapshot",
      "snapshot.native",
    ] as const;

    it.each(
      UNSAFE_KEYS.flatMap((key) =>
        placements.map((placement) => [key, placement] as const)
      )
    )(
      "rejects own '%s' key at %s with GRAPH_DRIVER_INVALID_SELECTOR",
      async (key, placement) => {
        const before = objectPrototypeOwnNames();
        const { execution, container } = executionWithOwnUnsafeKey(
          key,
          placement
        );

        expect(
          Object.prototype.hasOwnProperty.call(container, key)
        ).toBe(true);

        await expect(
          resolveGraphExecution({
            document: documentWithExecution(execution),
            deploymentDefault: "local",
          })
        ).rejects.toMatchObject({
          graphCode: "GRAPH_DRIVER_INVALID_SELECTOR",
          details: expect.objectContaining({ key }),
        });

        expectObjectPrototypeUnpolluted(before);
      }
    );
  });
});
