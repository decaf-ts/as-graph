/**
 * @module as-graph/store/GraphValueRepository
 * @summary Repository for cached/pinned graph values (DECAF-50 §4.9).
 * @description Replaces the former `GraphValueStore` adapter wrapper. Cached and
 * pinned values are {@link GraphValueModel} rows persisted through the
 * configured Decaf adapter/repository; the per-run runtime values (workflow
 * inputs, node outputs, workflow outputs for the current execution) are
 * explicitly NOT persisted in production and therefore stay in an in-process map
 * on this repository. Persisted rows are converted back to
 * {@link GraphCachedValue} records with true ISO-8601 timestamp strings so
 * consumers can parse `createdAt`, `updatedAt`, and `expiresAt` reliably.
 */
import {
  Condition,
  OrderDirection,
  Repository,
  repository,
  type Adapter,
  type Context,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { DefaultFlavour } from "@decaf-ts/decoration";
import { GRAPH_WORKFLOW_BOUNDARY } from "../constants";
import type { GraphExecutionValues } from "../types";
import type { GraphValueKey } from "./GraphValueKey";
import type { GraphCachedValue } from "./GraphCachedValue";
import { GraphValueModel } from "./GraphValueModel";

/**
 * Serializes a value key into the stable string used as the persisted primary
 * key, matching the runtime addressing of cached values.
 *
 * @description Joins the namespace, workflow id, node id, version, and
 * fingerprint with `:` separators. Missing `namespace` and `version` values
 * fall back to `"default"` so equivalent keys always produce the same row id.
 * @summary Builds the colon-separated primary key for a cached value.
 * @param {GraphValueKey} key - The cache key to serialize.
 * @returns {string} The stable, colon-separated primary key.
 * @function
 * @example
 * ```ts
 * serializeGraphValueKey({
 *   workflowId: "wf",
 *   nodeId: "adder",
 *   fingerprint: "fp",
 * });
 * // "default:wf:adder:default:fp"
 * ```
 */
export function serializeGraphValueKey(key: GraphValueKey): string {
  return [
    key.namespace ?? "default",
    key.workflowId,
    key.nodeId,
    key.version ?? "default",
    key.fingerprint,
  ].join(":");
}

/**
 * Converts a cached value into its persistable {@link GraphValueModel} row.
 *
 * @description Maps the key partitions onto columns and parses the ISO-8601
 * `createdAt`, `updatedAt`, and optional `expiresAt` strings into `Date`
 * instances. Optional namespace, version, expiry, and metadata fields are only
 * set when present.
 * @summary Maps a {@link GraphCachedValue} to a {@link GraphValueModel}.
 * @param {GraphCachedValue} value - The cached value to persist.
 * @returns {GraphValueModel} The corresponding persistence model row.
 * @function
 */
function toModel(value: GraphCachedValue): GraphValueModel {
  return new GraphValueModel({
    id: serializeGraphValueKey(value.key),
    workflowId: value.key.workflowId,
    nodeId: value.key.nodeId,
    fingerprint: value.key.fingerprint,
    ...(value.key.namespace !== undefined
      ? { namespace: value.key.namespace }
      : {}),
    ...(value.key.version !== undefined ? { version: value.key.version } : {}),
    pinned: value.pinned,
    outputs: value.outputs as Record<string, unknown>,
    createdAt: new Date(value.createdAt),
    updatedAt: new Date(value.updatedAt),
    ...(value.expiresAt ? { expiresAt: new Date(value.expiresAt) } : {}),
    ...(value.metadata ? { metadata: value.metadata } : {}),
  });
}

/**
 * Serializes a date-model timestamp as a true ISO-8601 string.
 *
 * @description Decaf `@timestamp`/`@date` properties bind `toISOString` to the
 * model's locale format (`dd/MM/yyyy HH:mm:ss:S`), so calling `toISOString`
 * directly on a bound field value does not produce a parseable ISO timestamp.
 * Round-tripping through `new Date(value.getTime())` yields a plain `Date`
 * whose `toISOString()` emits true ISO-8601 (for example
 * `2026-01-02T03:04:05.000Z`), which consumers such as pin re-validation can
 * parse.
 * @summary Emits a true ISO-8601 string from a Decaf-bound date field.
 * @param {Date} value - The bound date value to serialize.
 * @returns {string} The ISO-8601 representation of the instant.
 * @function
 */
function toIsoTimestamp(value: Date): string {
  return new Date(value.getTime()).toISOString();
}

/**
 * Converts a persisted {@link GraphValueModel} row into a cached value.
 *
 * @description Rebuilds the {@link GraphValueKey} from the row partitions and
 * maps `createdAt`, `updatedAt`, and optional `expiresAt` through
 * {@link toIsoTimestamp} so the returned timestamps are true ISO-8601 strings
 * rather than the model locale format. Optional namespace, version, expiry,
 * and metadata fields are only included when present.
 * @summary Maps a persisted row back to a {@link GraphCachedValue}.
 * @param {GraphValueModel} model - The persisted row to convert.
 * @returns {GraphCachedValue} The cached value with ISO-8601 timestamp strings.
 * @function
 */
function toCached(model: GraphValueModel): GraphCachedValue {
  const key: GraphValueKey = {
    workflowId: model.workflowId,
    nodeId: model.nodeId,
    fingerprint: model.fingerprint,
    ...(model.namespace !== undefined ? { namespace: model.namespace } : {}),
    ...(model.version !== undefined ? { version: model.version } : {}),
  };
  return {
    key,
    outputs: model.outputs as GraphExecutionValues,
    pinned: model.pinned,
    createdAt: toIsoTimestamp(model.createdAt),
    updatedAt: toIsoTimestamp(model.updatedAt),
    ...(model.expiresAt ? { expiresAt: toIsoTimestamp(model.expiresAt) } : {}),
    ...(model.metadata ? { metadata: model.metadata } : {}),
  };
}

/**
 * Adapter-backed repository managing cached/pinned graph values as
 * {@link GraphValueModel} rows, plus the ephemeral runtime values for the
 * current execution.
 *
 * @description Persisted cached/pinned values go through the Decaf
 * repository/adapter APIs (`create`/`read`/`update`/`delete`/`select`). Runtime
 * values are held in a per-execution in-process map and are documented as not
 * persisted in production: they exist only for the duration of a single run.
 * Values read back from persistence have their `createdAt`, `updatedAt`, and
 * `expiresAt` fields serialized as true ISO-8601 strings via
 * {@link toIsoTimestamp}.
 * @summary Repository for persisted cached/pinned values plus ephemeral run values.
 * @param {Adapter<any, any, any, any>} [adapter] - The Decaf adapter backing
 *   cached/pinned value persistence. A fresh repository instance is created per
 *   execution (sharing the adapter) so runtime values stay isolated; `force`
 *   allows re-registration.
 * @class
 * @example
 * ```ts
 * import { createGraphValueRepository } from "@decaf-ts/as-graph";
 * import type { Adapter } from "@decaf-ts/core";
 *
 * async function cacheResult(adapter: Adapter<any, any, any, any>) {
 *   const repository = createGraphValueRepository(adapter);
 *   const key = { workflowId: "wf", nodeId: "n1", fingerprint: "fp" };
 *   const now = new Date().toISOString();
 *   await repository.writeCached(key, {
 *     key,
 *     outputs: { sum: 3 },
 *     pinned: false,
 *     createdAt: now,
 *     updatedAt: now,
 *   });
 *   return repository.readCached(key);
 * }
 * ```
 */
@repository(GraphValueModel, DefaultFlavour)
export class GraphValueRepository extends Repository<
  GraphValueModel,
  Adapter<any, any, any, any>
> {
  /** In-process runtime values keyed by node id, including the workflow boundary. */
  private readonly runtimeValues = new Map<string, GraphExecutionValues>();
  /** Snapshot of the inputs the current execution was started with. */
  private workflowInputs: GraphExecutionValues = {};

  constructor(adapter?: Adapter<any, any, any, any>) {
    super(adapter, GraphValueModel, true);
  }

  /**
   * Seeds the workflow input values for the current execution.
   *
   * @description Stores a shallow copy of the inputs as the workflow-inputs
   * snapshot used by {@link getWorkflowInputs} and initializes the workflow
   * boundary runtime record with the same values.
   * @summary Seeds workflow inputs and resets the workflow boundary record.
   * @param {GraphExecutionValues} inputs - The inputs the run was started with.
   */
  seedWorkflowInputs(inputs: GraphExecutionValues): void {
    this.workflowInputs = { ...inputs };
    this.runtimeValues.set(GRAPH_WORKFLOW_BOUNDARY, { ...inputs });
  }

  /**
   * Returns the values the run was started with, exactly as seeded.
   *
   * @description The workflow boundary record also accumulates routed workflow
   * outputs, so it cannot answer "what did the caller send". Entry (trigger)
   * nodes read the run payload from here.
   * @summary Returns a copy of the seeded workflow inputs.
   * @returns {GraphExecutionValues} A shallow copy of the seeded workflow inputs.
   */
  getWorkflowInputs(): GraphExecutionValues {
    return { ...this.workflowInputs };
  }

  /**
   * Stores the outputs produced by a node for the current execution.
   *
   * @description Replaces the node's runtime record with a shallow copy of the
   * provided outputs; this does not persist anything.
   * @summary Stores a node's runtime outputs for the current execution.
   * @param {string} nodeId - The node id to store outputs under.
   * @param {GraphExecutionValues} outputs - The node's output values.
   */
  setNodeOutputs(nodeId: string, outputs: GraphExecutionValues): void {
    this.runtimeValues.set(nodeId, { ...outputs });
  }

  /**
   * Reads a single port value from a node's runtime outputs.
   *
   * @summary Reads one runtime port value for a node.
   * @param {string} nodeId - The node whose runtime values are queried.
   * @param {string} port - The output port name.
   * @returns {unknown} The port value, or `undefined` when the node or port is absent.
   */
  getPort(nodeId: string, port: string): unknown {
    return this.runtimeValues.get(nodeId)?.[port];
  }

  /**
   * Returns whether a node has a runtime value for the given port.
   *
   * @description Uses an own-property check, so a port explicitly set to
   * `undefined` is still reported as present.
   * @summary Reports whether a node has a runtime value for a port.
   * @param {string} nodeId - The node whose runtime values are queried.
   * @param {string} port - The output port name.
   * @returns {boolean} `true` when the node's runtime record defines the port.
   */
  hasPort(nodeId: string, port: string): boolean {
    return Object.prototype.hasOwnProperty.call(
      this.runtimeValues.get(nodeId) ?? {},
      port
    );
  }

  /**
   * Sets a single workflow output port value for the current execution.
   *
   * @description Merges the port value into the workflow boundary record and
   * records the port as a routed workflow output for {@link getWorkflowOutputs}.
   * @summary Routes a value to a workflow output port.
   * @param {string} port - The workflow output port name.
   * @param {unknown} value - The value routed to the port.
   */
  setWorkflowOutput(port: string, value: unknown): void {
    const current = this.runtimeValues.get(GRAPH_WORKFLOW_BOUNDARY) ?? {};
    current[port] = value;
    this.runtimeValues.set(GRAPH_WORKFLOW_BOUNDARY, current);
    this.workflowOutputPorts.add(port);
  }

  /** Workflow output ports a value was routed to during this run. */
  private readonly workflowOutputPorts = new Set<string>();

  /**
   * Returns only the values routed to workflow output ports.
   *
   * @description Reports what a run result exposes as its outputs; the run
   * inputs are reported separately by {@link getWorkflowInputs}.
   * @summary Returns the routed workflow output values.
   * @returns {GraphExecutionValues} The routed workflow outputs keyed by port.
   */
  getWorkflowOutputs(): GraphExecutionValues {
    const boundary = this.runtimeValues.get(GRAPH_WORKFLOW_BOUNDARY) ?? {};
    return Object.fromEntries(
      [...this.workflowOutputPorts].map((port) => [port, boundary[port]])
    );
  }

  /**
   * Returns all workflow-level values (inputs merged with outputs).
   *
   * @summary Returns a copy of the workflow boundary record.
   * @returns {GraphExecutionValues} The merged workflow inputs and routed outputs.
   */
  getWorkflowValues(): GraphExecutionValues {
    return {
      ...(this.runtimeValues.get(GRAPH_WORKFLOW_BOUNDARY) ?? {}),
    };
  }

  /**
   * Returns a snapshot of all runtime values for the current execution.
   *
   * @summary Returns all runtime value records keyed by node id.
   * @returns {Record<string, GraphExecutionValues>} A shallow snapshot of the runtime map.
   */
  snapshot(): Record<string, GraphExecutionValues> {
    return Object.fromEntries(this.runtimeValues.entries());
  }

  /**
   * Reads a cached value through the repository/adapter APIs.
   *
   * @description Reads the row whose id is {@link serializeGraphValueKey} of
   * `key` and converts it with {@link toCached}, which emits true ISO-8601
   * timestamp strings for `createdAt`, `updatedAt`, and optional `expiresAt`.
   * A missing row (or a read error) resolves to `undefined`.
   * @summary Reads and deserializes a cached value by key.
   * @param {GraphValueKey} key - The cache key to read.
   * @param {...MaybeContextualArg<Context>} args - Forwarded Decaf contextual arguments.
   * @returns {Promise<GraphCachedValue | undefined>} The cached value, or `undefined` when absent.
   */
  async readCached(
    key: GraphValueKey,
    ...args: MaybeContextualArg<Context>
  ): Promise<GraphCachedValue | undefined> {
    try {
      const model = await this.read(serializeGraphValueKey(key), ...args);
      return toCached(model as GraphValueModel);
    } catch {
      return undefined;
    }
  }

  /**
   * Writes (creates or updates) a cached value through the repository APIs.
   *
   * @description Creates a new row when no row exists for the serialized key.
   * When the row already exists, updates it in place with the incoming outputs
   * and metadata while preserving the stored immutable `createdAt` and
   * refreshing `updatedAt` from `value`. This makes re-pinned values update in
   * place instead of being rejected as an immutable `createdAt` change.
   * @summary Creates or updates the cached value row for a key.
   * @param {GraphValueKey} key - The cache key identifying the row.
   * @param {GraphCachedValue} value - The cached value to persist.
   * @param {...MaybeContextualArg<Context>} args - Forwarded Decaf contextual arguments.
   * @returns {Promise<void>} Resolves once the row is written.
   */
  async writeCached(
    key: GraphValueKey,
    value: GraphCachedValue,
    ...args: MaybeContextualArg<Context>
  ): Promise<void> {
    const id = serializeGraphValueKey(key);
    let existing: GraphValueModel | undefined;
    try {
      existing = (await this.read(id, ...args)) as GraphValueModel;
    } catch {
      existing = undefined;
    }
    if (existing) {
      const next = toModel(value);
      // `createdAt` is immutable on the persisted row; preserve the stored
      // value so re-writes under an existing key update outputs in place
      // instead of being rejected as an immutable update. `updatedAt` stays
      // fresh from the incoming value.
      next.createdAt = existing.createdAt;
      await this.update(Object.assign(existing, next), ...args);
      return;
    }
    await this.create(toModel(value), ...args);
  }

  /**
   * Deletes a cached value through the repository/adapter APIs.
   *
   * @description Deleting a key that has no persisted row is treated as a
   * no-op.
   * @summary Deletes the cached value row for a key, if present.
   * @param {GraphValueKey} key - The cache key to delete.
   * @param {...MaybeContextualArg<Context>} args - Forwarded Decaf contextual arguments.
   * @returns {Promise<void>} Resolves once the delete attempt completes.
   */
  async deleteCached(
    key: GraphValueKey,
    ...args: MaybeContextualArg<Context>
  ): Promise<void> {
    try {
      await this.delete(serializeGraphValueKey(key), ...args);
    } catch {
      // deleting a missing cached value is a no-op
    }
  }

  /**
   * Returns whether a cached value exists.
   *
   * @summary Reports whether a readable cached value exists for a key.
   * @param {GraphValueKey} key - The cache key to check.
   * @param {...MaybeContextualArg<Context>} args - Forwarded Decaf contextual arguments.
   * @returns {Promise<boolean>} `true` when {@link readCached} returns a value.
   */
  async hasCached(
    key: GraphValueKey,
    ...args: MaybeContextualArg<Context>
  ): Promise<boolean> {
    return (await this.readCached(key, ...args)) !== undefined;
  }

  /**
   * One batch of pinned values whose `expiresAt` has passed.
   *
   * @description Runs an indexed query on `expiresAt`, oldest first, returning
   * the converted cached values with ISO-8601 timestamp strings.
   * @summary Lists expired pinned values in expiry order.
   * @param {Date} now - The reference time; rows with `expiresAt` before it match.
   * @param {number} limit - Maximum batch size.
   * @param {...MaybeContextualArg<Context>} args - Forwarded Decaf contextual arguments.
   * @returns {Promise<GraphCachedValue[]>} Up to `limit` expired pinned values.
   */
  async listExpiredPins(
    now: Date,
    limit: number,
    ...args: MaybeContextualArg<Context>
  ): Promise<GraphCachedValue[]> {
    const models = (await this.select()
      .where(
        Condition.attr<GraphValueModel>("pinned")
          .eq(true)
          .and(Condition.attr<GraphValueModel>("expiresAt").lt(now))
      )
      .orderBy("expiresAt", OrderDirection.ASC)
      .limit(limit)
      .execute(...args)) as GraphValueModel[];
    return models.map((model) => toCached(model));
  }

  /**
   * Lists cached values matching a prefix of the key.
   *
   * @description Selects every persisted row, converts each with
   * {@link toCached}, and keeps those whose key matches every defined field of
   * `prefix` (undefined prefix fields act as wildcards).
   * @summary Lists cached values matching a partial key.
   * @param {Partial<GraphValueKey>} prefix - Fields that must match; omitted fields match any value.
   * @param {...MaybeContextualArg<Context>} args - Forwarded Decaf contextual arguments.
   * @returns {Promise<GraphCachedValue[]>} Matching cached values with ISO-8601 timestamps.
   */
  async listCached(
    prefix: Partial<GraphValueKey>,
    ...args: MaybeContextualArg<Context>
  ): Promise<GraphCachedValue[]> {
    const models = (await this.select().execute(...args)) as GraphValueModel[];
    return models
      .map((model) => toCached(model))
      .filter((value) => matchesPrefix(value.key, prefix));
  }

  /**
   * Clears every cached value for a run.
   *
   * @description `runId` is retained for call-site compatibility; cached values
   * are keyed by workflow/node/fingerprint rather than by run, so this clears
   * the repository's cached rows.
   * @summary Deletes all cached value rows in the repository.
   * @param {string} runId - Retained for call-site compatibility; not used for filtering.
   * @param {...MaybeContextualArg<Context>} args - Forwarded Decaf contextual arguments.
   * @returns {Promise<void>} Resolves once all cached rows are deleted.
   */
  async clearRun(
    runId: string,
    ...args: MaybeContextualArg<Context>
  ): Promise<void> {
    void runId;
    const models = (await this.select().execute(...args)) as GraphValueModel[];
    for (const model of models) {
      await this.delete(model.id, ...args);
    }
  }

  /**
   * Reads runtime values for a node in the current execution.
   *
   * @summary Reads the in-process runtime record for a node.
   * @param {string} nodeId - The node whose runtime values are read.
   * @returns {GraphExecutionValues | undefined} The runtime values, or `undefined` when absent.
   */
  readRuntimeValues(nodeId: string): GraphExecutionValues | undefined {
    return this.runtimeValues.get(nodeId);
  }

  /**
   * Writes runtime values for a node in the current execution.
   *
   * @description Stores a shallow copy of `values` in the in-process runtime
   * map without persisting anything.
   * @summary Replaces the in-process runtime record for a node.
   * @param {string} nodeId - The node whose runtime values are written.
   * @param {GraphExecutionValues} values - The runtime values to store.
   */
  writeRuntimeValues(nodeId: string, values: GraphExecutionValues): void {
    this.runtimeValues.set(nodeId, { ...values });
  }

  /**
   * Returns the underlying adapter.
   *
   * @summary Returns the Decaf adapter bound to this repository.
   * @returns {Adapter<any, any, any, any>} The repository's adapter.
   */
  getAdapter(): Adapter<any, any, any, any> {
    return this.adapter;
  }
}

/**
 * Creates a fresh {@link GraphValueRepository} bound to the provided adapter.
 *
 * @description The class-level `@repository(GraphValueModel)` decoration
 * registers the repository for the model and replaces its constructor with the
 * injectable factory, so a direct `new GraphValueRepository(adapter)` no longer
 * forwards the adapter. This factory resolves the registered constructor and
 * instantiates it directly, guaranteeing a per-execution instance that shares
 * the provided adapter while keeping its runtime values isolated from other
 * executions.
 * @summary Creates an execution-isolated repository sharing an adapter.
 * @param {Adapter<any, any, any, any>} adapter - The Decaf adapter backing cached/pinned value persistence.
 * @returns {GraphValueRepository} A fresh repository instance bound to the adapter.
 * @function
 */
export function createGraphValueRepository(
  adapter: Adapter<any, any, any, any>
): GraphValueRepository {
  const Registered = Repository.forModel(GraphValueModel, adapter.alias)
    .constructor as new (
    adapter: Adapter<any, any, any, any>
  ) => GraphValueRepository;
  return new Registered(adapter);
}

/**
 * Checks whether a key matches every defined field of a partial key prefix.
 *
 * @description Undefined fields in `prefix` act as wildcards; every defined
 * field must equal the corresponding key field.
 * @summary Tests a key against a partial-key filter.
 * @param {GraphValueKey} key - The candidate key to test.
 * @param {Partial<GraphValueKey>} prefix - The filter fields to match.
 * @returns {boolean} `true` when every defined prefix field matches.
 * @function
 */
function matchesPrefix(
  key: GraphValueKey,
  prefix: Partial<GraphValueKey>
): boolean {
  if (prefix.workflowId !== undefined && key.workflowId !== prefix.workflowId)
    return false;
  if (prefix.nodeId !== undefined && key.nodeId !== prefix.nodeId) return false;
  if (prefix.namespace !== undefined && key.namespace !== prefix.namespace)
    return false;
  if (prefix.version !== undefined && key.version !== prefix.version)
    return false;
  if (
    prefix.fingerprint !== undefined &&
    key.fingerprint !== prefix.fingerprint
  )
    return false;
  return true;
}
