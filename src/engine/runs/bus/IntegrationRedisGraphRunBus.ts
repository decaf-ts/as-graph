/**
 * @module as-graph/engine/runs/bus/IntegrationRedisGraphRunBus
 * @summary Redis/Dragonfly run bus built on the integration-owned transport.
 * @description Publishes run events and control messages across processes using
 * either pub/sub or Redis streams; streams are the benchmarked default.
 */
import { randomUUID } from "node:crypto";
import type { GraphRunEventEnvelope } from "../../../shared/graph";
import type { GraphRunBus, GraphRunControlMessage } from "./GraphRunBus";

/** Transports accepted by {@link IntegrationRedisGraphRunBus}. */
export type GraphRunBusTransport = "auto" | "pubsub" | "streams";

/** The benchmarked default: integration streams (fastest at the target workload). */
export const DEFAULT_GRAPH_RUN_BUS_TRANSPORT: Exclude<GraphRunBusTransport, "auto"> = "streams";

/**
 * Structural contract the bus needs from the integration transport. The
 * production implementation is `RedisTransport` from `@decaf-ts/integrations/redis`;
 * benchmarks/tests may inject an equivalent.
 */
export interface GraphRunBusRedisTransport {
  publish(channel: string, message: string): Promise<void>;
  subscribe(
    channel: string,
    listener: (message: string) => void
  ): Promise<() => void | Promise<void>>;
  streamAppend?(key: string, message: string): Promise<string>;
  streamSubscribe?(
    key: string,
    listener: (message: string, id: string) => void
  ): Promise<() => void | Promise<void>>;
  delete?(key: string): Promise<void>;
  ping(): Promise<boolean>;
  close(): Promise<void>;
}

/** Options of {@link IntegrationRedisGraphRunBus}. */
export interface IntegrationRedisGraphRunBusOptions {
  /** Redis/Dragonfly URL. */
  url: string;
  /** `auto` (benchmarked default), `pubsub` or `streams`. */
  transport?: GraphRunBusTransport;
  /** Injected transport (benchmarks/tests); defaults to the integrations transport. */
  transportImpl?: GraphRunBusRedisTransport;
}

const CONTROL_CHANNEL = "graph:runs:control";
const CONTROL_STREAM = "graph:runs:control:stream";
const eventChannel = (runId: string) => `graph:run:${runId}:events`;
const eventStream = (runId: string) => `graph:run:${runId}:events:stream`;

/**
 * Run bus over the integration-owned Redis transport (`@decaf-ts/integrations/redis`).
 *
 * `streams` is the benchmarked default (fastest integration transport at the
 * target workload); ordered replay still comes from the event store and
 * `BusGraphRunEventStore` de-duplicates by sequence. `pubsub` stays selectable
 * for low-latency/small fan-out: it shares one subscriber connection across
 * runs, while streams costs a reader connection per active run.
 */
export class IntegrationRedisGraphRunBus implements GraphRunBus {
  /** Implementation name reported by {@link GraphRunBus.kind}. */
  readonly kind = "redis";
  /** Resolved transport (`pubsub` or `streams`) after `auto` resolution. */
  readonly transportKind: Exclude<GraphRunBusTransport, "auto">;
  private readonly origin = randomUUID();
  private readonly listeners = new Map<string, Set<(event: GraphRunEventEnvelope) => void>>();
  private readonly eventSubscriptions = new Map<string, () => void | Promise<void>>();
  private readonly controlListeners = new Set<(message: GraphRunControlMessage) => void>();
  private controlSubscription?: () => void | Promise<void>;
  private transport?: GraphRunBusRedisTransport;
  private connecting?: Promise<GraphRunBusRedisTransport>;

  constructor(private readonly options: IntegrationRedisGraphRunBusOptions) {
    const requested = options.transport ?? "auto";
    this.transportKind =
      requested === "auto" ? DEFAULT_GRAPH_RUN_BUS_TRANSPORT : requested;
    this.transport = options.transportImpl;
  }

  private async connection(): Promise<GraphRunBusRedisTransport> {
    if (this.transport) return this.transport;
    this.connecting ??= (async () => {
      const mod = (await import("@decaf-ts/integrations/redis")) as {
        RedisTransport?: new (options: { url: string }) => GraphRunBusRedisTransport;
      };
      if (!mod.RedisTransport) {
        throw new Error(
          "@decaf-ts/integrations/redis does not export RedisTransport; rebuild the integrations package"
        );
      }
      this.transport = new mod.RedisTransport({ url: this.options.url });
      return this.transport;
    })();
    return this.connecting;
  }

  private deliverEvent(runId: string, raw: string): void {
    let event: GraphRunEventEnvelope;
    try {
      event = JSON.parse(raw) as GraphRunEventEnvelope;
    } catch {
      return;
    }
    for (const listener of this.listeners.get(runId) ?? []) {
      try {
        listener(event);
      } catch {
        // a misbehaving subscriber must not break delivery
      }
    }
  }

  private deliverControl(raw: string): void {
    let message: GraphRunControlMessage & { origin?: string };
    try {
      message = JSON.parse(raw);
    } catch {
      return;
    }
    if (message.origin === this.origin) return;
    for (const listener of this.controlListeners) {
      try {
        listener({ type: message.type, runId: message.runId });
      } catch {
        // ignore
      }
    }
  }

  /**
   * Publishes an event envelope on the run's channel or stream.
   *
   * @param event - The appended event envelope.
   */
  async publishEvent(event: GraphRunEventEnvelope): Promise<void> {
    const transport = await this.connection();
    const raw = JSON.stringify(event);
    if (this.transportKind === "streams" && transport.streamAppend) {
      await transport.streamAppend(eventStream(event.runId), raw);
      return;
    }
    await transport.publish(eventChannel(event.runId), raw);
  }

  /**
   * Subscribes to a run's events across processes.
   *
   * @param runId - The run whose events are delivered.
   * @param listener - Receives each published envelope.
   * @returns An unsubscribe callback that releases the transport subscription
   *   once the last listener for the run is removed.
   */
  async subscribeEvents(
    runId: string,
    listener: (event: GraphRunEventEnvelope) => void
  ): Promise<() => void> {
    const transport = await this.connection();
    let set = this.listeners.get(runId);
    if (!set) {
      set = new Set();
      this.listeners.set(runId, set);
      const deliver = (raw: string) => this.deliverEvent(runId, raw);
      const unsubscribe =
        this.transportKind === "streams" && transport.streamSubscribe
          ? await transport.streamSubscribe(eventStream(runId), deliver)
          : await transport.subscribe(eventChannel(runId), deliver);
      this.eventSubscriptions.set(runId, unsubscribe);
    }
    set.add(listener);
    return () => {
      const current = this.listeners.get(runId);
      if (!current) return;
      current.delete(listener);
      if (current.size === 0) {
        this.listeners.delete(runId);
        const unsubscribe = this.eventSubscriptions.get(runId);
        this.eventSubscriptions.delete(runId);
        void Promise.resolve(unsubscribe?.()).catch(() => undefined);
      }
    };
  }

  /**
   * Publishes a control message across processes and to local listeners.
   *
   * @param message - The control message to broadcast.
   */
  async publishControl(message: GraphRunControlMessage): Promise<void> {
    const transport = await this.connection();
    const raw = JSON.stringify({ ...message, origin: this.origin });
    if (this.transportKind === "streams" && transport.streamAppend) {
      await transport.streamAppend(CONTROL_STREAM, raw);
    } else {
      await transport.publish(CONTROL_CHANNEL, raw);
    }
    for (const listener of this.controlListeners) {
      try {
        listener(message);
      } catch {
        // ignore
      }
    }
  }

  /**
   * Subscribes to control messages, ignoring ones this instance published.
   *
   * @param listener - Receives each control message from other processes.
   * @returns An unsubscribe callback that releases the transport subscription
   *   once the last control listener is removed.
   */
  async onControl(listener: (message: GraphRunControlMessage) => void): Promise<() => void> {
    const transport = await this.connection();
    this.controlListeners.add(listener);
    if (!this.controlSubscription) {
      const deliver = (raw: string) => this.deliverControl(raw);
      this.controlSubscription =
        this.transportKind === "streams" && transport.streamSubscribe
          ? await transport.streamSubscribe(CONTROL_STREAM, deliver)
          : await transport.subscribe(CONTROL_CHANNEL, deliver);
    }
    return () => {
      this.controlListeners.delete(listener);
      if (this.controlListeners.size === 0 && this.controlSubscription) {
        const unsubscribe = this.controlSubscription;
        this.controlSubscription = undefined;
        void Promise.resolve(unsubscribe()).catch(() => undefined);
      }
    };
  }

  /**
   * Releases per-run transport state and, for streams, deletes the run's stream.
   *
   * @param runId - The run whose transport state is released.
   */
  async release(runId: string): Promise<void> {
    const unsubscribe = this.eventSubscriptions.get(runId);
    this.eventSubscriptions.delete(runId);
    this.listeners.delete(runId);
    await Promise.resolve(unsubscribe?.()).catch(() => undefined);
    if (this.transportKind === "streams" && this.transport?.delete) {
      await this.transport.delete(eventStream(runId)).catch(() => undefined);
    }
  }

  /**
   * Checks transport liveness.
   *
   * @returns `true` when the transport responds to `ping`, otherwise `false`.
   */
  async ping(): Promise<boolean> {
    try {
      return await (await this.connection()).ping();
    } catch {
      return false;
    }
  }

  /**
   * Releases every subscription and closes the transport.
   */
  async close(): Promise<void> {
    const subscriptions = [...this.eventSubscriptions.values()];
    this.eventSubscriptions.clear();
    this.listeners.clear();
    const control = this.controlSubscription;
    this.controlSubscription = undefined;
    this.controlListeners.clear();
    await Promise.all(
      [...subscriptions, ...(control ? [control] : [])].map((unsubscribe) =>
        Promise.resolve(unsubscribe()).catch(() => undefined)
      )
    );
    const transport = this.transport;
    this.transport = undefined;
    this.connecting = undefined;
    await transport?.close().catch(() => undefined);
  }
}
