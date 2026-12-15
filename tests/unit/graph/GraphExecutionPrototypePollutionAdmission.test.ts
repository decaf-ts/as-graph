/**
 * @module as-graph/tests/unit/graph/GraphExecutionPrototypePollutionAdmission
 * @summary SAA-4620 item 5 regression: a document carrying prototype-polluting
 * keys in `settings.execution.native` is rejected at `GraphExecutionEngine`
 * admission with `GRAPH_DRIVER_INVALID_SELECTOR` before any driver executes, and
 * never mutates `Object.prototype`.
 */
import { describe, it, expect, afterEach, jest } from "@jest/globals";
import type { GraphWorkflowDocument } from "../../../src/shared/graph";
import { GraphExecutionBackendRegistry } from "../../../src/engine/execution/GraphExecutionBackendRegistry";
import { LocalGraphExecutionBackend } from "../../../src/engine/execution/LocalGraphExecutionBackend";
import { GraphNodeExecutorRegistry } from "../../../src/engine/registry/GraphNodeExecutorRegistry";
import {
  bootEngine,
  demoCatalogue,
  linearDocument,
} from "./engine-fixtures";

const UNSAFE_KEYS = ["__proto__", "constructor", "prototype"] as const;
const POLLUTED_MARKER = "saa4620Polluted";

function documentWithNativeUnsafeKey(key: string): GraphWorkflowDocument {
  const execution = JSON.parse(
    `{"driver":"local","native":{"${key}":{"${POLLUTED_MARKER}":"yes"}}}`
  ) as Record<string, unknown>;
  const native = execution["native"] as Record<string, unknown>;
  expect(Object.prototype.hasOwnProperty.call(native, key)).toBe(true);
  const document = linearDocument();
  document.settings = { execution: execution as never };
  return document;
}

async function bootLocalEngine(): Promise<{
  engine: Awaited<ReturnType<typeof bootEngine>>;
  local: LocalGraphExecutionBackend;
}> {
  const local = new LocalGraphExecutionBackend();
  const catalogue = await demoCatalogue();
  const engine = await bootEngine({
    registry: new GraphNodeExecutorRegistry(catalogue),
    backend: local,
    defaultEngineId: "local",
  });
  return { engine, local };
}

describe("engine admission prototype-pollution regression (SAA-4620)", () => {
  afterEach(() => {
    GraphExecutionBackendRegistry.clear();
  });

  it.each(UNSAFE_KEYS)(
    "rejects own '%s' key in settings.execution.native before any driver runs",
    async (key) => {
      const before = Object.getOwnPropertyNames(Object.prototype).sort();
      const { engine, local } = await bootLocalEngine();
      const executeSpy = jest.spyOn(local, "execute");

      await expect(
        engine.execute(documentWithNativeUnsafeKey(key), {
          a: 1,
          b: 1,
        })
      ).rejects.toMatchObject({
        graphCode: "GRAPH_DRIVER_INVALID_SELECTOR",
        details: expect.objectContaining({ key }),
      });

      expect(executeSpy).not.toHaveBeenCalled();
      expect(({} as Record<string, unknown>)[POLLUTED_MARKER]).toBeUndefined();
      expect(Object.getOwnPropertyNames(Object.prototype).sort()).toEqual(before);
    }
  );
});

