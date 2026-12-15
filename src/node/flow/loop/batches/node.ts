/**
 * @module as-graph/nodes/flow/loop/batches
 * @summary Split-in-batches loop node declaration.
 * @description Shared declaration for the `core.loop.batches` system node kind
 * (decorator id `graph-batches-loop-node`). It is the decaf port of n8n's
 * *Split In Batches* loop: the input collection is split into fixed-size
 * batches, the body workflow runs once per batch, and after the last batch the
 * node emits its terminal `done` branch. The body-entry port (`batch`) is
 * visible to the loop body only and is never routed to downstream nodes; the
 * `done` output is the branch that continues after batching. The loop-body
 * workflow is demo/app-side content and stays on the canonical node instance
 * (`node.loop.body`).
 */
import { model, required } from "@decaf-ts/decorator-validation";
import { uielement } from "@decaf-ts/ui-decorators";
import { connection, input, node, output } from "../../../../shared/graph";
import { GraphNode } from "../../../base";
import type { GraphExecutionContext } from "../../../../engine/execution/GraphExecutionContext";
import type {
  GraphExecutionValues,
  GraphLoopMetadata,
  GraphNodeExecutionRequest,
} from "../../../../engine/types";
import { GraphExecutionEventType } from "../../../../shared/graph";
import { GraphExecutionError } from "../../../../engine/errors/GraphExecutionError";
import { assertChildRunSucceeded } from "../../child-run";
import { GraphInputError } from "../../../../engine/errors/GraphInputError";
import { GraphLoopLimitError } from "../../../../engine/errors/GraphLoopLimitError";
import { extractLoopMetadata, resolveLoopMaxIterations } from "../loop-metadata";
import { GRAPH_DEFAULT_MAX_FOREACH_ITERATIONS } from "../../../../engine/constants";
import { GraphBreakSignal } from "../../../../engine/errors/GraphBreakSignal";

/** Inputs accepted by the split-in-batches loop node. */
export type GraphBatchesLoopInput = Record<string, unknown>;

/**
 * Split-in-batches loop node (`core.loop.batches`): runs the body once per
 * fixed-size batch and emits a terminal `done` branch.
 */
@node("graph-batches-loop-node", {
  kind: "core.loop.batches",
  category: "Loop",
  color: "#eab308",
  icon: "ti-layers-intersect",
  width: 120,
  height: 140,
  labels: ["loop", "iteration", "batches", "split"],
  metadata: {
    title: "graph.node.loop.batches.name",
    description:
      "graph.node.loop.batches.description",
    loop: {
      maxIterations: 1000,
      itemPort: "batch",
      resultPort: "result",
    },
  },
})
@model()
export class GraphBatchesLoopNode extends GraphNode<
  GraphBatchesLoopInput,
  GraphExecutionValues
> {
  /**
   * Splits `items` into batches of `batchSize` and runs the body workflow once
   * per batch, emitting `LOOP_*` events and executing each batch as a child run
   * through `engine.execute(bodyWorkflow, ...)`. After the last batch the node
   * emits the terminal `done` branch carrying the collected `results` and the
   * executed `iterations` count.
   *
   * @param {GraphNodeExecutionRequest<GraphBatchesLoopInput>} request - Execution request carrying the `items`/`batchSize`/`state` inputs.
   * @param {GraphExecutionContext} context - Execution context providing run metadata and engine access.
   * @return {Promise<GraphExecutionValues>} Collected per-batch results, the `done` terminal branch, and `iterations`/`broken` counters.
   * @throws {GraphInputError} When `items` is not an array or the batch size is not a positive number.
   * @throws {GraphLoopLimitError} When the projected batch count exceeds the configured maximum.
   * @throws {GraphExecutionError} When the context exposes no engine to execute the body workflow.
   */
  override async execute(
    request: GraphNodeExecutionRequest<GraphBatchesLoopInput>,
    context: GraphExecutionContext
  ): Promise<GraphExecutionValues> {
    const metadata = extractLoopMetadata(this, context, "batches");
    const input = request.inputs;
    const items = input["items"];

    if (!Array.isArray(items)) {
      throw new GraphInputError("batches input 'items' must be an array");
    }

    const engine = context.engine;
    if (!engine) {
      throw new GraphExecutionError(
        "batches node requires engine access",
        "GRAPH_ENGINE_NOT_AVAILABLE"
      );
    }

    const batchSize = resolveBatchSize(
      input["batchSize"] ?? this.batchSize ?? metadata.slice
    );
    const iterations =
      batchSize > 0 && items.length > 0 ? Math.ceil(items.length / batchSize) : 0;
    const maxIterations = resolveLoopMaxIterations(
      metadata.maxIterations,
      context.limits?.maxForeachIterations,
      GRAPH_DEFAULT_MAX_FOREACH_ITERATIONS,
      "batches"
    );

    if (iterations > maxIterations) {
      throw new GraphLoopLimitError(
        `batches exceeded max iterations (${iterations} > ${maxIterations})`
      );
    }

    const itemPort = metadata.itemPort ?? "batch";
    const resultPort = metadata.resultPort ?? "result";
    const statePort = metadata.statePort ?? "state";
    const bodyWorkflow = metadata.body;

    const results: unknown[] = [];
    let state = input["state"];
    let broken = false;

    await context.emit({ type: GraphExecutionEventType.LOOP_STARTED });

    for (let i = 0; i < iterations; i++) {
      await context.emit({
        type: GraphExecutionEventType.LOOP_ITERATION_STARTED,
        iteration: i,
      });

      const batch = items.slice(i * batchSize, (i + 1) * batchSize);
      const childInputs: GraphExecutionValues = {
        [itemPort]: batch,
        batch,
        index: i,
        batchIndex: i,
      };
      if (state !== undefined) childInputs[statePort] = state;

      try {
        const childResult = assertChildRunSucceeded(
          await engine.execute(
            bodyWorkflow,
            childInputs,
            {
              parentRunId: context.runId,
              path: [...context.path, `batch:${i}`],
              metadata: { batch, index: i, batchSize },
              auth: context.auth,
              inheritParentExecution: true,
            },
            context
          ),
          `batches iteration ${i}`
        );

        results.push(childResult.outputs[resultPort]);
        if (childResult.outputs[statePort] !== undefined) {
          state = childResult.outputs[statePort];
        }
      } catch (err) {
        if (err instanceof GraphBreakSignal) {
          const carried = (err.details as { value?: unknown } | undefined)
            ?.value;
          if (carried !== undefined) results.push(carried);
          broken = true;
          await context.emit({
            type: GraphExecutionEventType.LOOP_ITERATION_COMPLETED,
            iteration: i,
            metadata: { broken: true },
          });
          break;
        }
        throw err;
      }

      await context.emit({
        type: GraphExecutionEventType.LOOP_ITERATION_COMPLETED,
        iteration: i,
      });
    }

    await context.emit({
      type: GraphExecutionEventType.LOOP_COMPLETED,
      metadata: { broken },
    });

    // The terminal branch continues only after every batch has run. It carries
    // the aggregate so a downstream node does not need to read the loop's
    // individual aggregate ports.
    const done: GraphExecutionValues = {
      results,
      completed: results,
      iterations: results.length,
      broken,
    };
    if (state !== undefined) done[statePort] = state;

    const output: GraphExecutionValues = {
      done,
      results,
      completed: results,
      iterations: results.length,
      broken,
    };
    if (state !== undefined) output[statePort] = state;
    return output;
  }

  /** Collection split into fixed-size batches; each batch feeds the body workflow. */
  @required()
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.loop.batches.fields.items.label",
    placeholder: "graph.node.loop.batches.fields.items.placeholder",
    type: "textarea",
  })
  @input({ handle: "items" })
  items!: unknown[];

  /** Number of collection entries processed per batch; defaults to 1. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.loop.batches.fields.batchSize.label",
    placeholder: "graph.node.loop.batches.fields.batchSize.placeholder",
    type: "number",
  })
  @input({ handle: "batchSize", userControlled: true, type: "number" })
  batchSize?: number;

  /**
   * Body-entry port: the current batch, visible to the loop body only. The node
   * never emits it to downstream nodes.
   */
  @output({ handle: "batch" })
  batch!: unknown;

  /** Connection handle binding the body workflow executed once per batch. */
  @required()
  @connection({
    handle: "loop",
    connectionRules: { allowSelf: true, maxConnections: 1 },
  })
  loop!: unknown;

  /** Terminal branch emitted once every batch has run. */
  @required()
  @output({ handle: "done" })
  done!: unknown;

  /** Output collecting the body workflow's per-batch `result` values. */
  @required()
  @output({ handle: "completed" })
  completed!: unknown[];

  /** Every batch's body output, in order (alias of `completed`). */
  @output({ handle: "results" })
  results!: unknown[];

  /** How many batch iterations ran. */
  @output({ handle: "iterations", type: "number" })
  iterations!: number;

  /** Whether a break node ended the batching early. */
  @output({ handle: "broken", type: "boolean" })
  broken!: boolean;

  /** Initial value of the state carried from one batch to the next. */
  @input({ handle: "state" })
  state?: unknown;

  /** The carried state after the last batch. */
  @output({ handle: "state" })
  stateOut?: unknown;

  /** Upper bound on batch iterations; falls back to the engine default when unset. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.loop.batches.fields.maxIterations.label",
    type: "number",
  })
  @input({ handle: "maxIterations", userControlled: true })
  maxIterations?: number;

  /** Optional loop-exit condition evaluated against the accumulated state. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.loop.batches.fields.condition.label",
    type: "code",
  })
  @input({ handle: "condition", userControlled: true })
  condition?: GraphLoopMetadata["condition"];

  /** Overrides the output handle name the current batch is routed under. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.loop.batches.fields.itemPort.label",
    type: "text",
  })
  @input({ handle: "itemPort", userControlled: true })
  itemPort?: string;

  /** Overrides the output handle whose value is collected into `results`. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.loop.batches.fields.resultPort.label",
    type: "text",
  })
  @input({ handle: "resultPort", userControlled: true })
  resultPort?: string;

  /** Overrides the handle used to thread loop state across batches. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.loop.batches.fields.statePort.label",
    type: "text",
  })
  @input({ handle: "statePort", userControlled: true })
  statePort?: string;
}

/**
 * Normalises a batch size to a positive integer.
 *
 * @param value - The configured batch size (untrusted input/parameter).
 * @returns The floored batch size, defaulting to `1` when it is not a positive
 *   finite number.
 */
export function resolveBatchSize(value: unknown): number {
  const numeric = typeof value === "string" ? Number(value) : value;
  if (typeof numeric !== "number" || !Number.isFinite(numeric) || numeric <= 0) {
    return 1;
  }
  return Math.max(1, Math.floor(numeric));
}
