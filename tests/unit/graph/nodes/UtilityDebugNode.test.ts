/**
 * @module as-graph/tests/unit/graph/nodes/UtilityDebugNode.test
 * @summary Dedicated unit tests for the `core.utility.debug` structured debug
 * node's manifest and instance `execute` (P4-05 / SAA-2887).
 * @description Verifies the opt-in contract: disabled by default it only
 * forwards `value`; enabled it builds a JSON-safe structured record, logs it
 * through `ctx.logger` at the configured level, emits it on the `debug` output
 * and still forwards `value`.
 */
import { UtilityDebugNode } from "../../../../src/node";
import { graphNodeManifest } from "../../../../src/shared/graph";
import type { GraphDebugRecord } from "../../../../src/node/utility/debug/record";
import { executeNode, nodeExecutionRequest } from "../engine-fixtures";
import { buildNodeContext } from "./node-test-utils";

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

describe("UtilityDebugNode", () => {
  const manifest = graphNodeManifest(UtilityDebugNode);

  describe("manifest", () => {
    it("publishes the core.utility.debug kind in the Utility category", () => {
      expect(manifest.kind).toBe("core.utility.debug");
      expect(manifest.display.category).toBe("Utility");
    });

    it("declares value plus the opt-in configuration inputs", () => {
      expect(manifest.inputs.map((port) => port.id)).toEqual([
        "value",
        "enabled",
        "label",
        "level",
        "includeValue",
      ]);
      expect(manifest.outputs.map((port) => port.id)).toEqual([
        "value",
        "debug",
      ]);
    });
  });

  describe("execute — default (disabled)", () => {
    it("does not log and does not emit a debug record", async () => {
      const context = buildNodeContext("core.utility.debug");
      const debug = jest.spyOn(context.logger, "debug");
      const info = jest.spyOn(context.logger, "info");
      const warn = jest.spyOn(context.logger, "warn");
      const error = jest.spyOn(context.logger, "error");
      try {
        const result = await executeNode(
          UtilityDebugNode,
          nodeExecutionRequest({ value: "observed" }),
          context
        );
        expect(debug).not.toHaveBeenCalled();
        expect(info).not.toHaveBeenCalled();
        expect(warn).not.toHaveBeenCalled();
        expect(error).not.toHaveBeenCalled();
        expect(result).toEqual({ value: "observed" });
        expect(result).not.toHaveProperty("debug");
      } finally {
        debug.mockRestore();
        info.mockRestore();
        warn.mockRestore();
        error.mockRestore();
      }
    });

    it("forwards a routed null instead of the whole input record", async () => {
      const context = buildNodeContext("core.utility.debug");
      const debug = jest.spyOn(context.logger, "debug");
      try {
        const result = await executeNode(
          UtilityDebugNode,
          nodeExecutionRequest({ value: null }),
          context
        );
        expect(result).toEqual({ value: null });
        expect(debug).not.toHaveBeenCalled();
      } finally {
        debug.mockRestore();
      }
    });

    it("forwards the whole input record when the value port is not routed", async () => {
      const context = buildNodeContext("core.utility.debug");
      const debug = jest.spyOn(context.logger, "debug");
      try {
        const result = await executeNode(
          UtilityDebugNode,
          nodeExecutionRequest({ a: 1, b: "two" }),
          context
        );
        expect(result).toEqual({ value: { a: 1, b: "two" } });
        expect(debug).not.toHaveBeenCalled();
      } finally {
        debug.mockRestore();
      }
    });
  });

  describe("execute — enabled", () => {
    it("logs one structured record at the configured level and forwards value", async () => {
      const context = buildNodeContext("core.utility.debug", {
        parameters: { enabled: true, level: "warn", label: "Trace" },
      });
      const warn = jest.spyOn(context.logger, "warn");
      const debug = jest.spyOn(context.logger, "debug");
      try {
        const result = await executeNode(
          UtilityDebugNode,
          nodeExecutionRequest({ value: { id: 7 } }),
          context
        );
        expect(warn).toHaveBeenCalledTimes(1);
        expect(debug).not.toHaveBeenCalled();
        expect(result.value).toEqual({ id: 7 });
        const record = result.debug as GraphDebugRecord;
        expect(record).toBeDefined();
        expect(warn).toHaveBeenCalledWith("Trace", record);
      } finally {
        warn.mockRestore();
        debug.mockRestore();
      }
    });

    it("uses the default debug level when level is invalid", async () => {
      const context = buildNodeContext("core.utility.debug", {
        parameters: { enabled: true, level: "bogus" },
      });
      const debug = jest.spyOn(context.logger, "debug");
      const info = jest.spyOn(context.logger, "info");
      try {
        const result = await executeNode(
          UtilityDebugNode,
          nodeExecutionRequest({ value: "x" }),
          context
        );
        expect(debug).toHaveBeenCalledTimes(1);
        expect(info).not.toHaveBeenCalled();
        expect((result.debug as GraphDebugRecord).level).toBe("debug");
      } finally {
        debug.mockRestore();
        info.mockRestore();
      }
    });

    it("uses the default log message \"Debug\" when no label is set", async () => {
      const context = buildNodeContext("core.utility.debug", {
        parameters: { enabled: true },
      });
      const debug = jest.spyOn(context.logger, "debug");
      try {
        await executeNode(
          UtilityDebugNode,
          nodeExecutionRequest({ value: 1 }),
          context
        );
        expect(debug).toHaveBeenCalledTimes(1);
        expect(debug.mock.calls[0][0]).toBe("Debug");
        expect((debug.mock.calls[0][1] as GraphDebugRecord).label).toBeUndefined();
      } finally {
        debug.mockRestore();
      }
    });

    it("omits value from the record when includeValue is false", async () => {
      const context = buildNodeContext("core.utility.debug", {
        parameters: { enabled: true, includeValue: false },
      });
      const debug = jest.spyOn(context.logger, "debug");
      try {
        const result = await executeNode(
          UtilityDebugNode,
          nodeExecutionRequest({ value: { secret: "payload" } }),
          context
        );
        const record = result.debug as GraphDebugRecord;
        expect(record).not.toHaveProperty("value");
        // the value is still forwarded on the value port
        expect(result.value).toEqual({ secret: "payload" });
      } finally {
        debug.mockRestore();
      }
    });

    it("includes a JSON-safe value when includeValue is true (default)", async () => {
      const context = buildNodeContext("core.utility.debug", {
        parameters: { enabled: true },
      });
      const debug = jest.spyOn(context.logger, "debug");
      try {
        const result = await executeNode(
          UtilityDebugNode,
          nodeExecutionRequest({ value: { when: new Date(0), n: 2n } }),
          context
        );
        const record = result.debug as GraphDebugRecord;
        expect(record.value).toEqual({ when: "1970-01-01T00:00:00.000Z", n: "2" });
      } finally {
        debug.mockRestore();
      }
    });

    it("emits the full record envelope on the debug output", async () => {
      const context = buildNodeContext("core.utility.debug", {
        parameters: { enabled: true, level: "info", label: "envelope" },
        path: ["wf", "step", "core.utility.debug"],
      });
      const info = jest.spyOn(context.logger, "info");
      try {
        const result = await executeNode(
          UtilityDebugNode,
          nodeExecutionRequest({ value: "v" }),
          context
        );
        const record = result.debug as GraphDebugRecord;
        expect(record.kind).toBe("core.utility.debug");
        expect(record.level).toBe("info");
        expect(record.timestamp).toMatch(ISO);
        expect(record.runId).toBe("run-1");
        expect(record.workflowId).toBe("wf");
        expect(record.nodeId).toBe("core.utility.debug");
        expect(record.path).toEqual(["wf", "step", "core.utility.debug"]);
        expect(record.label).toBe("envelope");
        expect(record.value).toBe("v");
      } finally {
        info.mockRestore();
      }
    });
  });
});
