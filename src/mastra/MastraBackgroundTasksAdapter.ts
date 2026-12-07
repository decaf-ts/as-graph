/**
 * @module as-graph/mastra/MastraBackgroundTasksAdapter
 * @summary Bridges Mastra background tasks and the Decaf `core/tasks` engine.
 * @description Projects a Mastra background task into a Decaf `TaskModel` (and
 * back) without leaking live Mastra objects; unbound operations fail closed.
 */

import type {
  BackgroundTask,
  BackgroundTaskStatus,
  TaskFilter,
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
  GraphExecutionError,
  GraphInputError,
} from "../engine/errors";
import {
  cloneGraphJsonValue,
  isGraphJsonSafeValue,
  type GraphJsonValue,
} from "../shared/graph/document/GraphJsonValue";

/** Every Mastra background-task status. */
export const MASTRA_BACKGROUND_TASK_STATUSES = [
  "pending",
  "running",
  "suspended",
  "completed",
  "failed",
  "cancelled",
  "timed_out",
] as const;

/** The JSON-safe subset of a Mastra background task the adapter projects. */
export interface MastraBackgroundTaskRecord {
  id: string;
  status: BackgroundTaskStatus;
  toolName: string;
  toolCallId?: string;
  args: Record<string, unknown>;
  agentId?: string;
  threadId?: string;
  resourceId?: string;
  runId?: string;
  result?: unknown;
  error?: { message: string; stack?: string };
  createdAt: Date;
  startedAt?: Date;
  suspendedAt?: Date;
  completedAt?: Date;
  ownerId?: string;
  leaseExpiresAt?: Date;
  retryCount: number;
  maxRetries: number;
  timeoutMs: number;
  suspendPayload?: unknown;
  expiresAt?: Date;
  metadata?: Record<string, unknown>;
}

/** The subset of Mastra's `BackgroundTaskManager` the adapter uses. */
export interface MastraBackgroundTaskManagerLike {
  enqueue(
    payload: TaskPayload,
    context?: unknown,
    options?: unknown
  ): Promise<{ task: BackgroundTask; fallbackToSync?: boolean }>;
  cancel(taskId: string): Promise<void>;
  getTask(taskId: string): Promise<BackgroundTask | null>;
  listTasks(filter?: TaskFilter): Promise<TaskListResult>;
  resume?(taskId: string, resumeData?: unknown): Promise<BackgroundTask>;
  restart?(taskId: string): Promise<BackgroundTask>;
  waitForNextTask?(
    taskIds: string[],
    options?: {
      timeoutMs?: number;
      onProgress?: (elapsedMs: number) => void;
      progressIntervalMs?: number;
      abortSignal?: AbortSignal;
    }
  ): Promise<BackgroundTask>;
  cleanup?(): Promise<void>;
}

/** The subset of the Decaf `TaskEngine`/`TaskService` the adapter uses. */
export interface DecafTaskEngineLike {
  push(task: TaskModel): Promise<TaskModel>;
  track(id: string): Promise<{ task: TaskModel }>;
  cancel(id: string): Promise<TaskModel>;
  retry(id: string, options?: unknown): Promise<TaskModel>;
}

/** Options accepted by {@link MastraBackgroundTasksAdapter}. */
export interface MastraBackgroundTasksAdapterOptions {
  /** Bound Mastra background-task manager. */
  manager?: MastraBackgroundTaskManagerLike;
  /** Bound Decaf task engine/service used as the Decaf side of the bridge. */
  engine?: DecafTaskEngineLike;
}

function jsonValueOrUndefined(value: unknown): unknown {
  if (value === undefined || value === null) return undefined;
  if (!isGraphJsonSafeValue(value)) return undefined;
  return cloneGraphJsonValue(value as GraphJsonValue);
}

function jsonObjectOrEmpty(value: unknown): Record<string, unknown> {
  const cloned = jsonValueOrUndefined(value);
  return cloned !== null && typeof cloned === "object" && !Array.isArray(cloned)
    ? (cloned as Record<string, unknown>)
    : {};
}

/** Maps a Mastra background-task status onto a Decaf `TaskStatus`. */
export function mastraBackgroundTaskStatusToTaskStatus(
  status: BackgroundTaskStatus
): TaskStatus {
  switch (status) {
    case "pending":
      return TaskStatus.PENDING;
    case "running":
      return TaskStatus.RUNNING;
    case "suspended":
      // Decaf has no suspended state; a suspended task waits to be resumed.
      return TaskStatus.WAITING_RETRY;
    case "completed":
      return TaskStatus.SUCCEEDED;
    case "failed":
    case "timed_out":
      return TaskStatus.FAILED;
    case "cancelled":
      return TaskStatus.CANCELED;
    default:
      throw new GraphInputError(
        `Unknown Mastra background-task status '${String(status)}'`
      );
  }
}

/** Maps a Decaf `TaskStatus` onto a Mastra background-task status. */
export function taskStatusToMastraBackgroundTaskStatus(
  status: TaskStatus
): BackgroundTaskStatus {
  switch (status) {
    case TaskStatus.PENDING:
    case TaskStatus.SCHEDULED:
      return "pending";
    case TaskStatus.RUNNING:
      return "running";
    case TaskStatus.SUCCEEDED:
      return "completed";
    case TaskStatus.FAILED:
      return "failed";
    case TaskStatus.CANCELED:
      return "cancelled";
    case TaskStatus.WAITING_RETRY:
      return "suspended";
    default:
      throw new GraphInputError(
        `Unknown Decaf task status '${String(status)}'`
      );
  }
}

/**
 * Projects a Mastra background task into a Decaf `TaskModel`. The model is a
 * read projection (it is not persisted by this function); all JSON-bearing
 * members are sanitized and a member that is not JSON-safe is omitted rather
 * than fabricated.
 */
export function mastraBackgroundTaskToTaskModel(
  task: MastraBackgroundTaskRecord | BackgroundTask
): TaskModel {
  const record = task as MastraBackgroundTaskRecord;
  const model = new TaskModel();
  model.id = record.id;
  model.atomicity = TaskType.ATOMIC;
  model.classification = record.toolName;
  model.name = record.toolName;
  model.status = mastraBackgroundTaskStatusToTaskStatus(record.status);
  model.input = jsonValueOrUndefined(record.args);
  model.output = jsonValueOrUndefined(record.result);
  model.error = record.error
    ? new TaskErrorModel({
        message: record.error.message,
        stack: record.error.stack,
      })
    : undefined;
  model.attempt = Number.isFinite(record.retryCount)
    ? Math.max(0, record.retryCount)
    : 0;
  model.maxAttempts = Number.isFinite(record.maxRetries)
    ? Math.max(1, record.maxRetries + 1)
    : 1;
  model.backoff = new TaskBackoffModel();
  model.nextRunAt = record.suspendedAt ?? record.startedAt;
  model.leaseOwner = record.ownerId;
  model.leaseExpiry = record.leaseExpiresAt;
  model.createdAt = record.createdAt;
  model.updatedAt =
    record.completedAt ??
    record.suspendedAt ??
    record.startedAt ??
    record.createdAt;
  model.createdBy = record.agentId ?? "mastra-background-task";
  model.updatedBy = record.agentId ?? "mastra-background-task";
  return model;
}

/**
 * Projects a Decaf `TaskModel` into a Mastra background-task record. Fields the
 * Decaf task does not carry (tool call id, run id, timeout) are left optional
 * rather than invented.
 */
export function taskModelToMastraBackgroundTask(
  model: TaskModel
): MastraBackgroundTaskRecord {
  const terminal =
    model.status === TaskStatus.SUCCEEDED ||
    model.status === TaskStatus.FAILED ||
    model.status === TaskStatus.CANCELED;
  return {
    id: model.id,
    status: taskStatusToMastraBackgroundTaskStatus(model.status),
    toolName: model.classification,
    args: jsonObjectOrEmpty(model.input),
    agentId: model.createdBy,
    result: jsonValueOrUndefined(model.output),
    error: model.error
      ? { message: model.error.message, stack: model.error.stack }
      : undefined,
    createdAt: model.createdAt,
    startedAt: model.status === TaskStatus.RUNNING ? model.updatedAt : undefined,
    completedAt: terminal ? model.updatedAt : undefined,
    ownerId: model.leaseOwner,
    leaseExpiresAt: model.leaseExpiry,
    retryCount: model.attempt,
    maxRetries: Math.max(0, model.maxAttempts - 1),
    timeoutMs: 0,
    metadata: {
      decafTaskId: model.id,
      decafClassification: model.classification,
      decafStatus: model.status,
    },
  };
}

/**
 * Builds the Mastra enqueue payload for a Decaf task. The Decaf task id supplies
 * the run/tool-call identity (a Decaf task is a single background invocation);
 * the original classification and status are carried in metadata.
 */
export function taskModelToBackgroundTaskPayload(
  model: TaskModel
): TaskPayload {
  return {
    runId: model.id,
    toolName: model.classification,
    toolCallId: model.id,
    args: jsonObjectOrEmpty(model.input),
    agentId: model.createdBy ?? "decaf-task",
    timeoutMs: 0,
    maxRetries: Math.max(0, model.maxAttempts - 1),
    metadata: {
      decafTaskId: model.id,
      decafClassification: model.classification,
      decafStatus: model.status,
    },
  };
}

/**
 * The bridge between Mastra background tasks and the Decaf `core/tasks` engine.
 * A manager binding serves Mastra-owned tasks; an engine binding serves the
 * Decaf task lifecycle. Operations whose binding is absent fail closed.
 */
export class MastraBackgroundTasksAdapter {
  private readonly manager?: MastraBackgroundTaskManagerLike;
  private readonly engine?: DecafTaskEngineLike;

  constructor(options: MastraBackgroundTasksAdapterOptions = {}) {
    this.manager = options.manager;
    this.engine = options.engine;
  }

  /** Whether a Mastra background-task manager is bound. */
  get hasMastraManager(): boolean {
    return this.manager !== undefined;
  }

  /** Whether a Decaf task engine/service is bound. */
  get hasDecafEngine(): boolean {
    return this.engine !== undefined;
  }

  private requireManager(operation: string): MastraBackgroundTaskManagerLike {
    if (!this.manager) {
      throw new GraphExecutionError(
        `No Mastra background-task manager is bound; cannot ${operation}`,
        "GRAPH_MASTRA_EXECUTION_SERVICE_UNAVAILABLE"
      );
    }
    return this.manager;
  }

  private requireEngine(operation: string): DecafTaskEngineLike {
    if (!this.engine) {
      throw new GraphExecutionError(
        `No Decaf task engine is bound; cannot ${operation}`,
        "GRAPH_MASTRA_EXECUTION_SERVICE_UNAVAILABLE"
      );
    }
    return this.engine;
  }

  /** Projects a Mastra background task into a Decaf task document. */
  toTaskModel(task: MastraBackgroundTaskRecord | BackgroundTask): TaskModel {
    return mastraBackgroundTaskToTaskModel(task);
  }

  /** Projects a Decaf task document into a Mastra background-task record. */
  toBackgroundTask(model: TaskModel): MastraBackgroundTaskRecord {
    return taskModelToMastraBackgroundTask(model);
  }

  /** Reads one task from the Mastra manager, else from the Decaf engine. */
  async get(id: string): Promise<TaskModel> {
    if (this.manager) {
      const task = await this.manager.getTask(id);
      if (!task) {
        throw new GraphInputError(`Background task '${id}' was not found`);
      }
      return this.toTaskModel(task);
    }
    const tracked = await this.requireEngine("read a task").track(id);
    return tracked.task;
  }

  /** Lists Mastra-owned tasks projected into Decaf task documents. */
  async list(
    filter?: TaskFilter
  ): Promise<{ tasks: TaskModel[]; total: number }> {
    const manager = this.requireManager("list background tasks");
    const result = await manager.listTasks(filter);
    return {
      tasks: result.tasks.map((task) => this.toTaskModel(task)),
      total: result.total,
    };
  }

  /** Enqueues a Decaf task through the Mastra manager. */
  async enqueueDecafTask(
    model: TaskModel,
    context?: unknown
  ): Promise<TaskModel> {
    const manager = this.requireManager("enqueue a background task");
    const result = await manager.enqueue(
      taskModelToBackgroundTaskPayload(model),
      context
    );
    return this.toTaskModel(result.task);
  }

  /** Pushes a Decaf task into the Decaf engine (no Mastra manager needed). */
  async pushTask(model: TaskModel): Promise<TaskModel> {
    return this.requireEngine("push a Decaf task").push(model);
  }

  /** Cancels a task on whichever side is bound. */
  async cancel(id: string): Promise<TaskModel> {
    if (this.manager) {
      await this.manager.cancel(id);
      return this.get(id);
    }
    return this.requireEngine("cancel a task").cancel(id);
  }

  /**
   * Restarts a task on the Mastra manager, or re-queues it through the Decaf
   * engine when only the engine is bound.
   */
  async restart(id: string): Promise<TaskModel> {
    if (this.manager?.restart) {
      return this.toTaskModel(await this.manager.restart(id));
    }
    if (this.engine) {
      return this.engine.retry(id);
    }
    throw new GraphExecutionError(
      "No Mastra background-task manager or Decaf task engine is bound; cannot restart a task",
      "GRAPH_MASTRA_EXECUTION_SERVICE_UNAVAILABLE"
    );
  }

  /** Waits for the next terminal task among `taskIds` (Mastra manager only). */
  async waitForNext(
    taskIds: string[],
    options?: {
      timeoutMs?: number;
      onProgress?: (elapsedMs: number) => void;
      progressIntervalMs?: number;
      abortSignal?: AbortSignal;
    }
  ): Promise<TaskModel> {
    const manager = this.requireManager("wait for a background task");
    if (!manager.waitForNextTask) {
      throw new GraphExecutionError(
        "Bound Mastra background-task manager does not support waitForNextTask",
        "GRAPH_MASTRA_EXECUTION_SERVICE_UNAVAILABLE"
      );
    }
    return this.toTaskModel(await manager.waitForNextTask(taskIds, options));
  }

  /** Runs the Mastra manager cleanup when bound. */
  async cleanup(): Promise<void> {
    const manager = this.requireManager("clean up background tasks");
    if (manager.cleanup) await manager.cleanup();
  }
}
