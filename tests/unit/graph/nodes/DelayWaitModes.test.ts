/**
 * @module as-graph/tests/unit/graph/nodes/DelayWaitModes.test
 * @summary Unit tests for the `core.flow.delay` Wait node's resume modes
 * (`duration` / `date` / `webhook`) and their failure paths (P4-01 / SAA-2849).
 * @description Uses real timers, short durations, and the real
 * {@link LocalGraphExecutionBackend} cooperative-wait registry to prove the
 * webhook mode suspends, resumes with the caller payload, times out and follows
 * the run abort signal.
 */
import { describe, it, expect } from "@jest/globals";
import { DelayFlowNode } from "../../../../src/node";
import { GraphInputError } from "../../../../src/engine/errors/GraphInputError";
import { LocalGraphExecutionBackend } from "../../../../src/engine/execution/LocalGraphExecutionBackend";
import type { GraphExecutionEngine } from "../../../../src/engine/execution/GraphExecutionEngine";
import { executeNode, nodeExecutionRequest } from "../engine-fixtures";
import { buildNodeContext } from "./node-test-utils";

/** A fake engine exposing only the backend the webhook mode reads. */
function engineWithBackend(backend: unknown): GraphExecutionEngine {
  return { backend } as unknown as GraphExecutionEngine;
}

describe("DelayFlowNode resume modes", () => {
  describe("duration (default)", () => {
    it("waits and forwards the routed value unchanged", async () => {
      const context = buildNodeContext("core.flow.delay", {
        parameters: { timeoutMs: 1 },
      });
      const out = await executeNode(
        DelayFlowNode,
        nodeExecutionRequest({ value: "payload" }),
        context
      );
      expect(out).toEqual({ value: "payload" });
    });
  });

  describe("date", () => {
    it("waits until a near-future resumeAt then forwards the input", async () => {
      const resumeAt = new Date(Date.now() + 40).toISOString();
      const context = buildNodeContext("core.flow.delay", {
        parameters: { resumeOn: "date", resumeAt },
      });
      const started = Date.now();
      const out = await executeNode(
        DelayFlowNode,
        nodeExecutionRequest({ value: "after-date" }),
        context
      );
      expect(Date.now() - started).toBeGreaterThanOrEqual(25);
      expect(out).toEqual({ value: "after-date" });
    });

    it("continues immediately for an instant in the past", async () => {
      const context = buildNodeContext("core.flow.delay", {
        parameters: {
          resumeOn: "date",
          resumeAt: new Date(Date.now() - 1000).toISOString(),
        },
      });
      const out = await executeNode(
        DelayFlowNode,
        nodeExecutionRequest({ value: "past" }),
        context
      );
      expect(out).toEqual({ value: "past" });
    });

    it("rejects a missing resumeAt with GraphInputError", async () => {
      const context = buildNodeContext("core.flow.delay", {
        parameters: { resumeOn: "date" },
      });
      await expect(
        executeNode(
          DelayFlowNode,
          nodeExecutionRequest({ value: "x" }),
          context
        )
      ).rejects.toBeInstanceOf(GraphInputError);
    });

    it("rejects an invalid resumeAt with GraphInputError", async () => {
      const context = buildNodeContext("core.flow.delay", {
        parameters: { resumeOn: "date", resumeAt: "not-a-date" },
      });
      await expect(
        executeNode(
          DelayFlowNode,
          nodeExecutionRequest({ value: "x" }),
          context
        )
      ).rejects.toBeInstanceOf(GraphInputError);
    });
  });

  describe("resumeOn validation", () => {
    it("rejects an unsupported resumeOn with GraphInputError", async () => {
      const context = buildNodeContext("core.flow.delay", {
        parameters: { resumeOn: "sometimes" },
      });
      await expect(
        executeNode(
          DelayFlowNode,
          nodeExecutionRequest({ value: "x" }),
          context
        )
      ).rejects.toBeInstanceOf(GraphInputError);
    });
  });

  describe("webhook", () => {
    it("waits, resolves through the local backend, and forwards resumeData.value", async () => {
      const backend = new LocalGraphExecutionBackend();
      const context = buildNodeContext("core.flow.delay", {
        parameters: { resumeOn: "webhook", timeoutMs: 5000 },
        engine: engineWithBackend(backend),
      });
      const request = nodeExecutionRequest({ value: "initial" });

      const pending = executeNode(DelayFlowNode, request, context);
      await backend.resume(context.runId, {
        step: request.nodeId,
        resumeData: { value: "resumed" },
      });

      await expect(pending).resolves.toEqual({ value: "resumed" });
    });

    it("forwards the whole resumeData when it has no value member", async () => {
      const backend = new LocalGraphExecutionBackend();
      const context = buildNodeContext("core.flow.delay", {
        parameters: { resumeOn: "webhook", timeoutMs: 5000 },
        engine: engineWithBackend(backend),
      });
      const request = nodeExecutionRequest({ value: "initial" });

      const pending = executeNode(DelayFlowNode, request, context);
      await backend.resume(context.runId, {
        step: request.nodeId,
        resumeData: { payload: "whole" },
      });

      await expect(pending).resolves.toEqual({
        value: { payload: "whole" },
      });
    });

    it("rejects with GRAPH_WAIT_RESUME_TIMEOUT when not resumed in time", async () => {
      const backend = new LocalGraphExecutionBackend();
      const context = buildNodeContext("core.flow.delay", {
        parameters: { resumeOn: "webhook", timeoutMs: 15 },
        engine: engineWithBackend(backend),
      });

      await expect(
        executeNode(
          DelayFlowNode,
          nodeExecutionRequest({ value: "initial" }),
          context
        )
      ).rejects.toMatchObject({ graphCode: "GRAPH_WAIT_RESUME_TIMEOUT" });
    });

    it("rejects with GRAPH_DELAY_ABORTED when the run aborts", async () => {
      const backend = new LocalGraphExecutionBackend();
      const controller = new AbortController();
      const context = buildNodeContext("core.flow.delay", {
        parameters: { resumeOn: "webhook", timeoutMs: 5000 },
        engine: engineWithBackend(backend),
        abortSignal: controller.signal,
      });

      const pending = executeNode(
        DelayFlowNode,
        nodeExecutionRequest({ value: "initial" }),
        context
      );
      controller.abort();

      await expect(pending).rejects.toMatchObject({
        graphCode: "GRAPH_DELAY_ABORTED",
      });
    });

    it("fails closed with GRAPH_WAIT_RESUME_UNSUPPORTED when the backend cannot wait", async () => {
      const context = buildNodeContext("core.flow.delay", {
        parameters: { resumeOn: "webhook" },
        engine: engineWithBackend({}),
      });

      await expect(
        executeNode(
          DelayFlowNode,
          nodeExecutionRequest({ value: "initial" }),
          context
        )
      ).rejects.toMatchObject({
        graphCode: "GRAPH_WAIT_RESUME_UNSUPPORTED",
      });
    });
  });
});
