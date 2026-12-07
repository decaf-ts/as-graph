/**
 * @module as-graph/tests/unit/graph/utility/debugRecord.test
 * @summary Unit tests for the structured debug record helpers
 * (`toDebugJson`, `buildDebugRecord`) delivered by P4-05 / SAA-2887.
 * @description Covers the JSON-safety projection (primitives, nesting, cycles,
 * Date/Error/Map/Set/BigInt, unsupported types, unsafe keys, depth cap) and the
 * record envelope built from a graph execution context.
 */
import { buildDebugRecord, toDebugJson } from "../../../../src/node/utility/debug/record";
import { buildNodeContext } from "../nodes/node-test-utils";

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

describe("toDebugJson", () => {
  it("passes through JSON primitives", () => {
    expect(toDebugJson("text")).toBe("text");
    expect(toDebugJson(42)).toBe(42);
    expect(toDebugJson(true)).toBe(true);
    expect(toDebugJson(null)).toBe(null);
  });

  it("maps non-finite numbers to their string form", () => {
    expect(toDebugJson(Number.POSITIVE_INFINITY)).toBe("Infinity");
    expect(toDebugJson(Number.NaN)).toBe("NaN");
  });

  it("converts bigint to a string", () => {
    expect(toDebugJson(10n)).toBe("10");
  });

  it("replaces undefined, functions and symbols with null", () => {
    expect(toDebugJson(undefined)).toBe(null);
    expect(toDebugJson(() => 1)).toBe(null);
    expect(toDebugJson(Symbol("s"))).toBe(null);
  });

  it("recurses through nested arrays and objects", () => {
    expect(
      toDebugJson({ outer: [{ a: 1 }, "x", [true, null]] })
    ).toEqual({ outer: [{ a: 1 }, "x", [true, null]] });
  });

  it("serializes a Date to an ISO string", () => {
    expect(toDebugJson(new Date("2020-05-01T12:00:00.000Z"))).toBe(
      "2020-05-01T12:00:00.000Z"
    );
  });

  it("serializes an Error to name and message", () => {
    expect(toDebugJson(new TypeError("boom"))).toEqual({
      name: "TypeError",
      message: "boom",
    });
  });

  it("serializes a Map to a plain object", () => {
    expect(
      toDebugJson(
        new Map<unknown, unknown>([
          ["a", 1],
          ["b", { c: 2 }],
        ])
      )
    ).toEqual({ a: 1, b: { c: 2 } });
  });

  it("serializes a Set to an array", () => {
    expect(toDebugJson(new Set([1, "x"]))).toEqual([1, "x"]);
  });

  it("marks a circular reference instead of recursing forever", () => {
    const value: Record<string, unknown> = { a: 1 };
    value.self = value;
    expect(toDebugJson(value)).toEqual({ a: 1, self: "[Circular]" });
  });

  it("drops __proto__, prototype and constructor keys", () => {
    const unsafe = JSON.parse(
      '{"__proto__":{"evil":true},"prototype":{"x":1},"constructor":"c","safe":4}'
    );
    expect(toDebugJson(unsafe)).toEqual({ safe: 4 });
  });

  it("caps recursion depth at 8 levels with [MaxDepth]", () => {
    const deep = {
      a: { b: { c: { d: { e: { f: { g: { h: { i: 1 } } } } } } } },
    };
    const projected = toDebugJson(deep) as Record<string, any>;
    expect(projected.a.b.c.d.e.f.g.h).toBe("[MaxDepth]");
  });

  it("does not treat sibling references as cycles", () => {
    const shared = { value: 1 };
    expect(toDebugJson({ left: shared, right: shared })).toEqual({
      left: { value: 1 },
      right: { value: 1 },
    });
  });
});

describe("buildDebugRecord", () => {
  const context = () =>
    buildNodeContext("core.utility.debug", {
      path: ["workflow", "step", "core.utility.debug"],
    });

  it("builds the full record envelope from the execution context", () => {
    const record = buildDebugRecord(context(), {
      level: "warn",
      label: "checkpoint",
      includeValue: true,
      value: { id: 1 },
      at: new Date("2021-01-02T03:04:05.000Z"),
    });
    expect(record).toEqual({
      kind: "core.utility.debug",
      level: "warn",
      timestamp: "2021-01-02T03:04:05.000Z",
      runId: "run-1",
      workflowId: "wf",
      nodeId: "core.utility.debug",
      path: ["workflow", "step", "core.utility.debug"],
      label: "checkpoint",
      value: { id: 1 },
    });
  });

  it("defaults the timestamp to the current time", () => {
    const record = buildDebugRecord(context(), {
      level: "debug",
      includeValue: false,
      value: undefined,
    });
    expect(record.timestamp).toMatch(ISO);
  });

  it("omits value when includeValue is false", () => {
    const record = buildDebugRecord(context(), {
      level: "debug",
      includeValue: false,
      value: "ignored",
    });
    expect(record).not.toHaveProperty("value");
  });

  it("omits label when not provided", () => {
    const record = buildDebugRecord(context(), {
      level: "info",
      includeValue: true,
      value: 1,
    });
    expect(record).not.toHaveProperty("label");
    expect(record.value).toBe(1);
  });

  it("projects the value through toDebugJson", () => {
    const cyclic: Record<string, unknown> = { n: 1 };
    cyclic.self = cyclic;
    const record = buildDebugRecord(context(), {
      level: "debug",
      includeValue: true,
      value: cyclic,
    });
    expect(record.value).toEqual({ n: 1, self: "[Circular]" });
  });
});
