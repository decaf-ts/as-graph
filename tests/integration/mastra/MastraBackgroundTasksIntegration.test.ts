/**
 * @module as-graph/tests/integration/mastra/MastraBackgroundTasksIntegration
 * @summary Integration evidence for the Mastra background-tasks <-> Decaf task
 * bridge over fake manager/engine ports (P2-07).
 * @description Proves the adapter routes each operation to the correct binding,
 * projects Mastra background tasks into Decaf `TaskModel` documents, enqueues
 * Decaf tasks through the Mastra manager with the expected payload, and prefers
 * the manager where a binding exists while falling back for restart.
 */
import { describe, it, expect } from "@jest/globals";
import type {
  BackgroundTask,
  BackgroundTaskStatus,
  TaskPayload,
} from "@mastra/core/background-tasks";
import {
  TaskBackoffModel,
  TaskModel,
  TaskStatus,
  TaskType,
} from "@decaf-ts/core/tasks";
import {
  MastraBackgroundTasksAdapter,
  type DecafTaskEngineLike,
  type MastraBackgroundTaskManagerLike,
} from "../../../src/mastra/MastraBackgroundTasksAdapter";
import { GraphInputError } from "../../../src/engine/errors";

const CREATED = new Date("2026-01-01T00:00:00Z");
const STARTED = new Date("2026-01-01T00:00:05Z");

function backgroundTask(
  overrides: Partial<BackgroundTask> = {}
): BackgroundTask {
  return {
    id: "task-1",
    status: "running" as BackgroundTaskStatus,
    toolName: "sendEmail",
    toolCallId: "call-1",
    args: { to: "a@example.com" },
    agentId: "agent-7",
    runId: "run-1",
    result: { delivered: true },
    createdAt: CREATED,
    startedAt: STARTED,
    retryCount: 2,
    maxRetries: 4,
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

class FakeManager implements MastraBackgroundTaskManagerLike {
  readonly tasks = new Map<string, BackgroundTask>();
  readonly enqueued: TaskPayload[] = [];
  readonly waited: Array<{ ids: string[]; options: unknown }> = [];
  readonly cancelled: string[] = [];
  cleanupCount = 0;

  constructor(tasks: BackgroundTask[] = []) {
    for (const task of tasks) this.tasks.set(task.id, task);
  }

  async enqueue(payload: TaskPayload) {
    this.enqueued.push(payload);
    const task = backgroundTask({
      id: payload.runId,
      toolName: payload.toolName,
      toolCallId: payload.toolCallId,
      args: payload.args,
      agentId: payload.agentId,
      status: "pending",
      startedAt: undefined,
      result: undefined,
      retryCount: 0,
    });
    this.tasks.set(task.id, task);
    return { task };
  }

  async cancel(id: string): Promise<void> {
    this.cancelled.push(id);
    const task = this.tasks.get(id);
    if (task) task.status = "cancelled";
  }

  async getTask(id: string): Promise<BackgroundTask | null> {
    return this.tasks.get(id) ?? null;
  }

  async listTasks() {
    const tasks = [...this.tasks.values()];
    return { tasks, total: tasks.length };
  }

  async waitForNextTask(
    ids: string[],
    options?: unknown
  ): Promise<BackgroundTask> {
    this.waited.push({ ids, options });
    return this.tasks.get(ids[0])!;
  }

  async cleanup(): Promise<void> {
    this.cleanupCount += 1;
  }
}

class FakeManagerWithRestart extends FakeManager {
  readonly restarted: string[] = [];

  async restart(id: string): Promise<BackgroundTask> {
    this.restarted.push(id);
    const task = this.tasks.get(id);
    if (!task) throw new Error(`missing task '${id}'`);
    task.status = "running";
    return task;
  }
}

class FakeEngine implements DecafTaskEngineLike {
  readonly tasks = new Map<string, TaskModel>();
  readonly pushed: TaskModel[] = [];

  constructor(tasks: TaskModel[] = []) {
    for (const task of tasks) this.tasks.set(task.id, task);
  }

  async push(task: TaskModel): Promise<TaskModel> {
    this.pushed.push(task);
    this.tasks.set(task.id, task);
    return task;
  }

  async track(id: string): Promise<{ task: TaskModel }> {
    const task = this.tasks.get(id);
    if (!task) throw new Error(`missing task '${id}'`);
    return { task };
  }

  async cancel(id: string): Promise<TaskModel> {
    const task = this.tasks.get(id);
    if (!task) throw new Error(`missing task '${id}'`);
    task.status = TaskStatus.CANCELED;
    return task;
  }

  async retry(id: string): Promise<TaskModel> {
    const task = this.tasks.get(id);
    if (!task) throw new Error(`missing task '${id}'`);
    task.status = TaskStatus.WAITING_RETRY;
    return task;
  }
}

describe("MastraBackgroundTasksAdapter over fake ports (P2-07)", () => {
  it("projects a manager task into a Decaf TaskModel", async () => {
    const manager = new FakeManager([backgroundTask()]);
    const adapter = new MastraBackgroundTasksAdapter({ manager });

    const model = await adapter.get("task-1");
    expect(model).toBeInstanceOf(TaskModel);
    expect(model).toMatchObject({
      id: "task-1",
      atomicity: TaskType.ATOMIC,
      classification: "sendEmail",
      name: "sendEmail",
      status: TaskStatus.RUNNING,
      input: { to: "a@example.com" },
      output: { delivered: true },
      attempt: 2,
      maxAttempts: 5,
      createdBy: "agent-7",
    });
    expect(model.createdAt).toEqual(CREATED);
  });

  it("lists and projects every manager task", async () => {
    const manager = new FakeManager([
      backgroundTask({ id: "task-1", status: "running" }),
      backgroundTask({ id: "task-2", status: "completed", completedAt: STARTED }),
    ]);
    const adapter = new MastraBackgroundTasksAdapter({ manager });

    const listed = await adapter.list({ status: "running" });
    expect(listed.total).toBe(2);
    expect(listed.tasks.map((task) => task.id)).toEqual(["task-1", "task-2"]);
    expect(listed.tasks[1].status).toBe(TaskStatus.SUCCEEDED);
  });

  it("enqueues a Decaf task through the manager with the derived payload", async () => {
    const manager = new FakeManager();
    const adapter = new MastraBackgroundTasksAdapter({ manager });
    const model = decafTask({ id: "decaf-9", classification: "doThing" });

    const projected = await adapter.enqueueDecafTask(model, { trace: "t1" });

    expect(manager.enqueued[0]).toMatchObject({
      runId: "decaf-9",
      toolName: "doThing",
      toolCallId: "decaf-9",
      args: { to: "a@example.com" },
      agentId: "agent-7",
    });
    expect(projected.id).toBe("decaf-9");
    expect(projected.classification).toBe("doThing");
    expect(projected.status).toBe(TaskStatus.PENDING);
  });

  it("cancels through the manager and returns the projected terminal task", async () => {
    const manager = new FakeManager([backgroundTask()]);
    const adapter = new MastraBackgroundTasksAdapter({ manager });

    const cancelled = await adapter.cancel("task-1");
    expect(manager.cancelled).toEqual(["task-1"]);
    expect(cancelled.status).toBe(TaskStatus.CANCELED);
  });

  it("restarts through the manager when it supports restart", async () => {
    const manager = new FakeManagerWithRestart([
      backgroundTask({ status: "failed" }),
    ]);
    const adapter = new MastraBackgroundTasksAdapter({ manager });

    const restarted = await adapter.restart("task-1");
    expect(manager.restarted).toEqual(["task-1"]);
    expect(restarted.status).toBe(TaskStatus.RUNNING);
  });

  it("falls back to the Decaf engine for restart when the manager cannot restart", async () => {
    const manager = new FakeManager([backgroundTask({ status: "failed" })]);
    const engine = new FakeEngine([decafTask({ id: "task-1" })]);
    const adapter = new MastraBackgroundTasksAdapter({ manager, engine });

    const restarted = await adapter.restart("task-1");
    expect(restarted.status).toBe(TaskStatus.WAITING_RETRY);
  });

  it("waits for the next task and delegates cleanup to the manager", async () => {
    const manager = new FakeManager([
      backgroundTask({ id: "task-1", status: "completed", completedAt: STARTED }),
    ]);
    const adapter = new MastraBackgroundTasksAdapter({ manager });

    const next = await adapter.waitForNext(["task-1", "task-2"], {
      timeoutMs: 100,
    });
    expect(next.id).toBe("task-1");
    expect(next.status).toBe(TaskStatus.SUCCEEDED);
    expect(manager.waited[0]).toEqual({
      ids: ["task-1", "task-2"],
      options: { timeoutMs: 100 },
    });

    await adapter.cleanup();
    expect(manager.cleanupCount).toBe(1);
  });

  it("uses the Decaf engine when only it is bound", async () => {
    const engine = new FakeEngine([decafTask({ id: "decaf-1" })]);
    const adapter = new MastraBackgroundTasksAdapter({ engine });

    expect(adapter.hasMastraManager).toBe(false);
    expect(adapter.hasDecafEngine).toBe(true);

    expect((await adapter.get("decaf-1")).id).toBe("decaf-1");

    const pushed = decafTask({ id: "decaf-2" });
    expect(await adapter.pushTask(pushed)).toBe(pushed);
    expect(engine.pushed).toEqual([pushed]);

    expect((await adapter.cancel("decaf-1")).status).toBe(TaskStatus.CANCELED);
  });

  it("prefers the manager for reads while pushes go through the engine", async () => {
    const manager = new FakeManager([backgroundTask({ id: "m1" })]);
    const engine = new FakeEngine([decafTask({ id: "e1" })]);
    const adapter = new MastraBackgroundTasksAdapter({ manager, engine });

    expect((await adapter.get("m1")).id).toBe("m1");
    // With a manager bound, a task the manager does not own is a hard miss.
    await expect(adapter.get("e1")).rejects.toBeInstanceOf(GraphInputError);

    const pushed = decafTask({ id: "e2" });
    await adapter.pushTask(pushed);
    expect(engine.pushed).toEqual([pushed]);
  });
});
