/**
 * @module as-graph/tests/unit/graph/mastra/MastraBackgroundTasksAdapter
 * @summary Unit evidence for the Mastra background-tasks <-> Decaf task bridge
 * (P2-07).
 * @description Pins both status maps, the Mastra-task -> `TaskModel` and
 * `TaskModel` -> Mastra-record projections (including JSON sanitization that
 * omits rather than fabricates), the enqueue payload, and fail-closed behavior
 * for every operation whose manager/engine binding is absent.
 */
import { describe, it, expect } from "@jest/globals";
import type {
  BackgroundTask,
  BackgroundTaskStatus,
  TaskListResult,
  TaskPayload,
} from "@mastra/core/background-tasks";
import {
  TaskBackoffModel,
  TaskErrorModel,
  TaskModel,
  TaskStatus,
  TaskType,
} from "@decaf-ts/core/tasks";
import {
  MASTRA_BACKGROUND_TASK_STATUSES,
  MastraBackgroundTasksAdapter,
  mastraBackgroundTaskStatusToTaskStatus,
  mastraBackgroundTaskToTaskModel,
  taskModelToBackgroundTaskPayload,
  taskModelToMastraBackgroundTask,
  taskStatusToMastraBackgroundTaskStatus,
  type DecafTaskEngineLike,
  type MastraBackgroundTaskManagerLike,
  type MastraBackgroundTaskRecord,
} from "../../../../src/mastra/MastraBackgroundTasksAdapter";
import {
  GraphExecutionError,
  GraphInputError,
} from "../../../../src/engine/errors";

const CREATED = new Date("2026-01-01T00:00:00Z");
const STARTED = new Date("2026-01-01T00:00:05Z");
const SUSPENDED = new Date("2026-01-01T00:00:10Z");
const COMPLETED = new Date("2026-01-01T00:00:20Z");
const LEASE = new Date("2026-01-01T00:01:00Z");

function mastraRecord(
  overrides: Partial<MastraBackgroundTaskRecord> = {}
): MastraBackgroundTaskRecord {
  return {
    id: "task-1",
    status: "running",
    toolName: "sendEmail",
    toolCallId: "call-1",
    args: { to: "a@example.com" },
    agentId: "agent-7",
    threadId: "thread-1",
    resourceId: "resource-1",
    runId: "run-1",
    result: { delivered: true },
    createdAt: CREATED,
    startedAt: STARTED,
    ownerId: "worker-1",
    leaseExpiresAt: LEASE,
    retryCount: 1,
    maxRetries: 3,
    timeoutMs: 1000,
    ...overrides,
  };
}

function decafTask(overrides: Partial<TaskModel> = {}): TaskModel {
  const model = new TaskModel();
  model.id = "decaf-1";
  model.atomicity = TaskType.ATOMIC;
  model.classification = "sendEmail";
  model.name = "sendEmail";
  model.status = TaskStatus.PENDING;
  model.input = { to: "a@example.com" };
  model.attempt = 0;
  model.maxAttempts = 3;
  model.backoff = new TaskBackoffModel();
  model.createdAt = CREATED;
  model.updatedAt = CREATED;
  model.createdBy = "agent-7";
  model.updatedBy = "agent-7";
  Object.assign(model, overrides);
  return model;
}

async function captureError(fn: () => Promise<unknown>): Promise<unknown> {
  try {
    await fn();
  } catch (error) {
    return error;
  }
  throw new Error("expected the call to reject");
}

describe("Mastra background-task status maps (P2-07)", () => {
  it("maps every Mastra status onto a Decaf TaskStatus", () => {
    const expected: Array<[BackgroundTaskStatus, TaskStatus]> = [
      ["pending", TaskStatus.PENDING],
      ["running", TaskStatus.RUNNING],
      ["suspended", TaskStatus.WAITING_RETRY],
      ["completed", TaskStatus.SUCCEEDED],
      ["failed", TaskStatus.FAILED],
      ["cancelled", TaskStatus.CANCELED],
      ["timed_out", TaskStatus.FAILED],
    ];
    expect(MASTRA_BACKGROUND_TASK_STATUSES).toEqual(expected.map(([s]) => s));
    for (const [mastra, decaf] of expected) {
      expect(mastraBackgroundTaskStatusToTaskStatus(mastra)).toBe(decaf);
    }
  });

  it("maps every Decaf TaskStatus onto a Mastra status", () => {
    const expected: Array<[TaskStatus, BackgroundTaskStatus]> = [
      [TaskStatus.PENDING, "pending"],
      [TaskStatus.SCHEDULED, "pending"],
      [TaskStatus.RUNNING, "running"],
      [TaskStatus.SUCCEEDED, "completed"],
      [TaskStatus.FAILED, "failed"],
      [TaskStatus.CANCELED, "cancelled"],
      [TaskStatus.WAITING_RETRY, "suspended"],
    ];
    for (const [decaf, mastra] of expected) {
      expect(taskStatusToMastraBackgroundTaskStatus(decaf)).toBe(mastra);
    }
  });

  it("fails closed on an unknown status in either direction", async () => {
    const toDecaf = await captureError(async () =>
      mastraBackgroundTaskStatusToTaskStatus("bogus" as never)
    );
    expect(toDecaf).toBeInstanceOf(GraphInputError);

    const toMastra = await captureError(async () =>
      taskStatusToMastraBackgroundTaskStatus("bogus" as never)
    );
    expect(toMastra).toBeInstanceOf(GraphInputError);
  });
});

describe("Mastra task -> TaskModel projection (P2-07)", () => {
  it("projects identity, status, io, attempts, timestamps, and lease", () => {
    const model = mastraBackgroundTaskToTaskModel(mastraRecord());

    expect(model).toBeInstanceOf(TaskModel);
    expect(model.id).toBe("task-1");
    expect(model.atomicity).toBe(TaskType.ATOMIC);
    expect(model.classification).toBe("sendEmail");
    expect(model.name).toBe("sendEmail");
    expect(model.status).toBe(TaskStatus.RUNNING);
    expect(model.input).toEqual({ to: "a@example.com" });
    expect(model.output).toEqual({ delivered: true });
    expect(model.error).toBeUndefined();
    expect(model.attempt).toBe(1);
    expect(model.maxAttempts).toBe(4);
    expect(model.backoff).toBeInstanceOf(TaskBackoffModel);
    expect(model.nextRunAt).toEqual(STARTED);
    expect(model.leaseOwner).toBe("worker-1");
    expect(model.leaseExpiry).toEqual(LEASE);
    expect(model.createdAt).toEqual(CREATED);
    expect(model.updatedAt).toEqual(STARTED);
    expect(model.createdBy).toBe("agent-7");
    expect(model.updatedBy).toBe("agent-7");
  });

  it("maps suspended to WAITING_RETRY and prefers suspendedAt for recency", () => {
    const model = mastraBackgroundTaskToTaskModel(
      mastraRecord({ status: "suspended", suspendedAt: SUSPENDED })
    );
    expect(model.status).toBe(TaskStatus.WAITING_RETRY);
    expect(model.nextRunAt).toEqual(SUSPENDED);
    expect(model.updatedAt).toEqual(SUSPENDED);
  });

  it("maps terminal statuses and prefers completedAt", () => {
    const completed = mastraBackgroundTaskToTaskModel(
      mastraRecord({
        status: "completed",
        completedAt: COMPLETED,
      })
    );
    expect(completed.status).toBe(TaskStatus.SUCCEEDED);
    expect(completed.updatedAt).toEqual(COMPLETED);

    expect(
      mastraBackgroundTaskToTaskModel(mastraRecord({ status: "failed" })).status
    ).toBe(TaskStatus.FAILED);
    expect(
      mastraBackgroundTaskToTaskModel(mastraRecord({ status: "timed_out" }))
        .status
    ).toBe(TaskStatus.FAILED);
    expect(
      mastraBackgroundTaskToTaskModel(mastraRecord({ status: "cancelled" }))
        .status
    ).toBe(TaskStatus.CANCELED);
  });

  it("projects the error record and defaults identity/attempts fail-safe", () => {
    const model = mastraBackgroundTaskToTaskModel(
      mastraRecord({
        status: "failed",
        agentId: undefined,
        error: { message: "boom", stack: "stack trace" },
        retryCount: Number.POSITIVE_INFINITY,
        maxRetries: Number.POSITIVE_INFINITY,
        leaseExpiresAt: undefined,
        ownerId: undefined,
        result: undefined,
        startedAt: undefined,
      })
    );
    expect(model.error?.message).toBe("boom");
    expect(model.error?.stack).toBe("stack trace");
    expect(model.attempt).toBe(0);
    expect(model.maxAttempts).toBe(1);
    expect(model.createdBy).toBe("mastra-background-task");
    expect(model.updatedBy).toBe("mastra-background-task");
    expect(model.leaseOwner).toBeUndefined();
    expect(model.leaseExpiry).toBeUndefined();
    expect(model.output).toBeUndefined();
    expect(model.nextRunAt).toBeUndefined();
  });

  it("omits non-JSON-safe args/result instead of fabricating them", () => {
    const model = mastraBackgroundTaskToTaskModel(
      mastraRecord({
        args: { run: () => 1 },
        result: 10n as unknown,
      })
    );
    expect(model.input).toBeUndefined();
    expect(model.output).toBeUndefined();
  });
});

describe("TaskModel -> Mastra record projection (P2-07)", () => {
  it("projects identity, io, retry budget, status, and metadata", () => {
    const record = taskModelToMastraBackgroundTask(
      decafTask({
        status: TaskStatus.RUNNING,
        attempt: 2,
        maxAttempts: 5,
        input: { to: "b@example.com" },
        output: { delivered: false },
        updatedAt: STARTED,
        leaseOwner: "worker-9",
        leaseExpiry: LEASE,
      })
    );

    expect(record).toMatchObject({
      id: "decaf-1",
      status: "running",
      toolName: "sendEmail",
      args: { to: "b@example.com" },
      agentId: "agent-7",
      result: { delivered: false },
      createdAt: CREATED,
      startedAt: STARTED,
      ownerId: "worker-9",
      leaseExpiresAt: LEASE,
      retryCount: 2,
      maxRetries: 4,
      timeoutMs: 0,
      metadata: {
        decafTaskId: "decaf-1",
        decafClassification: "sendEmail",
        decafStatus: TaskStatus.RUNNING,
      },
    });
    expect(record.completedAt).toBeUndefined();
  });

  it("sets completedAt only for terminal tasks", () => {
    expect(
      taskModelToMastraBackgroundTask(
        decafTask({ status: TaskStatus.PENDING, updatedAt: STARTED })
      )
    ).toMatchObject({ status: "pending", startedAt: undefined, completedAt: undefined });

    expect(
      taskModelToMastraBackgroundTask(
        decafTask({ status: TaskStatus.SUCCEEDED, updatedAt: COMPLETED })
      )
    ).toMatchObject({ status: "completed", completedAt: COMPLETED });

    expect(
      taskModelToMastraBackgroundTask(
        decafTask({ status: TaskStatus.FAILED, updatedAt: COMPLETED })
      )
    ).toMatchObject({ status: "failed", completedAt: COMPLETED });
  });

  it("projects the error and sanitizes non-object input to {}", () => {
    const record = taskModelToMastraBackgroundTask(
      decafTask({
        input: [1, 2, 3],
        error: new TaskErrorModel({ message: "nope", stack: "trace" }),
      })
    );
    expect(record.args).toEqual({});
    expect(record.error).toEqual({ message: "nope", stack: "trace" });
  });
});

describe("Decaf task -> Mastra enqueue payload (P2-07)", () => {
  it("derives run/tool-call identity from the Decaf task id", () => {
    const payload = taskModelToBackgroundTaskPayload(
      decafTask({ attempt: 1, maxAttempts: 4 })
    );
    expect(payload).toEqual({
      runId: "decaf-1",
      toolName: "sendEmail",
      toolCallId: "decaf-1",
      args: { to: "a@example.com" },
      agentId: "agent-7",
      timeoutMs: 0,
      maxRetries: 3,
      metadata: {
        decafTaskId: "decaf-1",
        decafClassification: "sendEmail",
        decafStatus: TaskStatus.PENDING,
      },
    });
  });

  it("falls back to a decaf-task agent id and an empty object for non-object input", () => {
    const model = decafTask({ input: "not-an-object" });
    (model as { createdBy?: string }).createdBy = undefined;
    const payload = taskModelToBackgroundTaskPayload(model);
    expect(payload.agentId).toBe("decaf-task");
    expect(payload.args).toEqual({});
  });
});

describe("MastraBackgroundTasksAdapter fail-closed bindings (P2-07)", () => {
  it("reports no bindings and fails every operation closed", async () => {
    const adapter = new MastraBackgroundTasksAdapter();
    expect(adapter.hasMastraManager).toBe(false);
    expect(adapter.hasDecafEngine).toBe(false);

    const operations: Array<[string, () => Promise<unknown>]> = [
      ["get", () => adapter.get("id")],
      ["list", () => adapter.list()],
      ["enqueueDecafTask", () => adapter.enqueueDecafTask(decafTask())],
      ["pushTask", () => adapter.pushTask(decafTask())],
      ["cancel", () => adapter.cancel("id")],
      ["restart", () => adapter.restart("id")],
      ["waitForNext", () => adapter.waitForNext(["id"])],
      ["cleanup", () => adapter.cleanup()],
    ];

    for (const [, operation] of operations) {
      const error = await captureError(operation);
      expect(error).toBeInstanceOf(GraphExecutionError);
      expect((error as { graphCode?: string }).graphCode).toBe(
        "GRAPH_MASTRA_EXECUTION_SERVICE_UNAVAILABLE"
      );
    }
  });
});

describe("MastraBackgroundTasksAdapter delegation over fakes (P2-07)", () => {
  it("delegates get/list/enqueue/cancel/restart/waitForNext/cleanup to the manager", async () => {
    const calls: string[] = [];
    let current: BackgroundTask = mastraRecord() as unknown as BackgroundTask;
    const enqueued: TaskPayload[] = [];
    const waited: Array<{ ids: string[]; options: unknown }> = [];

    const manager: MastraBackgroundTaskManagerLike = {
      async getTask(id) {
        calls.push(`get:${id}`);
        return current;
      },
      async listTasks() {
        calls.push("list");
        return {
          tasks: [mastraRecord({ id: "task-1" }), mastraRecord({ id: "task-2" })],
          total: 2,
        } as TaskListResult;
      },
      async enqueue(payload) {
        calls.push("enqueue");
        enqueued.push(payload);
        return { task: mastraRecord({ id: "task-3" }) as unknown as BackgroundTask };
      },
      async cancel(id) {
        calls.push(`cancel:${id}`);
        current = mastraRecord({
          id,
          status: "cancelled",
          completedAt: COMPLETED,
        }) as unknown as BackgroundTask;
      },
      async restart(id) {
        calls.push(`restart:${id}`);
        return mastraRecord({ id, status: "running" }) as unknown as BackgroundTask;
      },
      async waitForNextTask(ids, options) {
        calls.push("wait");
        waited.push({ ids, options });
        return mastraRecord({ id: ids[0], status: "completed", completedAt: COMPLETED }) as unknown as BackgroundTask;
      },
      async cleanup() {
        calls.push("cleanup");
      },
    };

    const adapter = new MastraBackgroundTasksAdapter({ manager });
    expect(adapter.hasMastraManager).toBe(true);

    expect((await adapter.get("task-1")).id).toBe("task-1");
    const listed = await adapter.list({ status: "running" });
    expect(listed.total).toBe(2);
    expect(listed.tasks.map((task) => task.id)).toEqual(["task-1", "task-2"]);

    const projected = await adapter.enqueueDecafTask(
      decafTask({ id: "decaf-9", classification: "doThing" }),
      { trace: "t1" }
    );
    expect(projected.id).toBe("task-3");
    expect(enqueued[0]).toMatchObject({
      runId: "decaf-9",
      toolName: "doThing",
      toolCallId: "decaf-9",
    });

    expect((await adapter.cancel("task-1")).status).toBe(TaskStatus.CANCELED);
    expect((await adapter.restart("task-1")).status).toBe(TaskStatus.RUNNING);

    const waitedTask = await adapter.waitForNext(["task-1", "task-2"], {
      timeoutMs: 50,
    });
    expect(waitedTask.status).toBe(TaskStatus.SUCCEEDED);
    expect(waited[0].ids).toEqual(["task-1", "task-2"]);
    expect(waited[0].options).toEqual({ timeoutMs: 50 });

    await adapter.cleanup();

    expect(calls).toEqual([
      "get:task-1",
      "list",
      "enqueue",
      "cancel:task-1",
      "get:task-1",
      "restart:task-1",
      "wait",
      "cleanup",
    ]);
  });

  it("uses the Decaf engine for get/push/cancel/restart when only it is bound", async () => {
    const calls: string[] = [];
    const pushed: TaskModel[] = [];
    const engine: DecafTaskEngineLike = {
      async push(task) {
        calls.push("push");
        pushed.push(task);
        return task;
      },
      async track(id) {
        calls.push(`track:${id}`);
        return { task: decafTask({ id }) };
      },
      async cancel(id) {
        calls.push(`cancel:${id}`);
        return decafTask({ id, status: TaskStatus.CANCELED });
      },
      async retry(id) {
        calls.push(`retry:${id}`);
        return decafTask({ id, status: TaskStatus.WAITING_RETRY });
      },
    };
    const adapter = new MastraBackgroundTasksAdapter({ engine });
    expect(adapter.hasDecafEngine).toBe(true);
    expect(adapter.hasMastraManager).toBe(false);

    expect((await adapter.get("decaf-1")).id).toBe("decaf-1");
    const task = decafTask({ id: "decaf-2" });
    expect(await adapter.pushTask(task)).toBe(task);
    expect((await adapter.cancel("decaf-2")).status).toBe(TaskStatus.CANCELED);
    expect((await adapter.restart("decaf-2")).status).toBe(
      TaskStatus.WAITING_RETRY
    );

    expect(calls).toEqual([
      "track:decaf-1",
      "push",
      "cancel:decaf-2",
      "retry:decaf-2",
    ]);
    expect(pushed).toEqual([task]);
  });

  it("fails closed when the manager reports a missing task", async () => {
    const manager: MastraBackgroundTaskManagerLike = {
      async getTask() {
        return null;
      },
      async listTasks() {
        return { tasks: [], total: 0 };
      },
      async enqueue() {
        throw new Error("unused");
      },
      async cancel() {},
    };
    const adapter = new MastraBackgroundTasksAdapter({ manager });
    const error = await captureError(() => adapter.get("missing"));
    expect(error).toBeInstanceOf(GraphInputError);
  });

  it("fails waitForNext closed when the manager lacks waitForNextTask", async () => {
    const manager: MastraBackgroundTaskManagerLike = {
      async getTask() {
        return null;
      },
      async listTasks() {
        return { tasks: [], total: 0 };
      },
      async enqueue() {
        throw new Error("unused");
      },
      async cancel() {},
    };
    const adapter = new MastraBackgroundTasksAdapter({ manager });
    const error = await captureError(() => adapter.waitForNext(["id"]));
    expect(error).toBeInstanceOf(GraphExecutionError);
  });
});
