/**
 * @module as-graph/mastra/MastraMemory
 * @summary Mastra memory layer for the agent `memory` zone (SAA-836 M2).
 * @description The memory provider node resolves its **config** into a live
 * mastra-native `Memory`, selecting a storage backend by config. Mastra-first
 * (R3): `libsql` and `pg` are mastra's **native** memory storage backends
 * (`@mastra/libsql`'s `LibSQLStore` and `@mastra/pg`'s `PostgresStore`), and
 * `memory` is mastra's own `InMemoryStore` baseline (no external service — the
 * offline path the memory driver tests and the config-only fallback use). The
 * concrete `Memory` class is mastra's `@mastra/memory` package: `@mastra/core`
 * 1.x ships only the abstract `MastraMemory` base, so wrapping the concrete
 * implementation is the direct-library wrap (R2) — reimplementing memory
 * semantics (conversation history, semantic recall, working memory) in as-graph
 * would be invention. Every path fails closed with
 * {@link GRAPH_MASTRA_MEMORY_UNAVAILABLE} when a provider's connection options
 * are incomplete, so no engine fabricates a memory.
 *
 * Credential gate (SAA-911 F4, gate C): backend configs never carry credential
 * values. Plaintext credential members in `connection` options are refused —
 * never stripped — with {@link GRAPH_MASTRA_PLAIN_CREDENTIAL_REFUSED}, and `pg`
 * requires a `credentialRef` whose `credentialId` NAMES the environment
 * variable (user-supplied `.env.secret`) carrying the password; the value is
 * resolved from the host environment only at backend-construction time and is
 * never logged, persisted, or held by the graph layer.
 *
 * R9 resource-output semantics: the node's step emits the JSON-safe, secret-free
 * {@link MastraMemoryDescriptor} on its `resource` output; the live `Memory`
 * instance is resolved in-process where it is consumed (the agent runtime) and
 * is **never** persisted — the run store carries the descriptor only.
 *
 * The mastra memory packages are declared peer dependencies and statically
 * imported — C11 forbids dynamic imports under `src/mastra/**` — exactly like
 * `@mastra/core` itself: the `core.agent.memory`/`core.agent.memorySelector`
 * kinds are mastra-only (`graphNodeRequiresMastraEngine`), so every surface
 * that can reach this module already runs on the mastra engine.
 */
import { InMemoryStore, type MastraCompositeStore } from "@mastra/core/storage";
import type {
  MastraMemory,
  SharedMemoryConfig,
} from "@mastra/core/memory";
import type { MastraVector } from "@mastra/core/vector";
import { Memory } from "@mastra/memory";
import { LibSQLStore, type LibSQLConfig } from "@mastra/libsql";
import {
  PostgresStore,
  type PostgresStoreConfig,
} from "@mastra/pg";
import type { GraphNodeInstance } from "../shared/graph/document/GraphNodeInstance";
import type { GraphWorkflowDocument } from "../shared/graph/document/GraphWorkflowDocument";
import {
  isGraphCredentialReference,
  type GraphCredentialReference,
} from "../shared/graph/catalog/GraphCredentialReference";
import {
  mergeGraphMemoryConfig,
  normalizeGraphMemoryConfig,
  graphMemoryConfigFromParameters,
  type GraphMemoryConfig,
} from "../engine/memory/GraphMemoryConfig";
import {
  GraphMemoryService,
  type GraphMemoryServiceOptions,
} from "../engine/memory/GraphMemoryService";
import type { GraphMemoryModel } from "../engine/memory/GraphMemoryModel";
import type { GraphMemoryScope } from "../engine/memory/GraphMemoryScope";
import { GraphExecutionError } from "../engine/errors/GraphExecutionError";
import {
  GRAPH_MASTRA_MEMORY_PROVIDER_UNKNOWN,
  GRAPH_MASTRA_MEMORY_UNAVAILABLE,
  GRAPH_MASTRA_MEMORY_VECTOR_REQUIRED,
  GRAPH_MASTRA_MEMORY_EMBEDDER_REQUIRED,
  GRAPH_MASTRA_MEMORY_EMBEDDING_INVALID,
} from "./types";
import {
  assertNoMastraPlainConnectionCredentials,
  mastraCredentialEnvNameOf,
  resolveMastraCredentialValue,
} from "./MastraEnvironment";
import { MASTRA_AGENT_ZONE } from "./nodes/zones";

/**
 * The mastra-native memory storage providers the memory node can be
 * configured with, beyond the in-memory baseline. Every entry is backed by a
 * package exporting a mastra `MastraCompositeStore` subtype; the host binds
 * the constructor (see {@link MastraMemoryStorageBindings}) so as-graph never
 * imports an optional backend package.
 */
export type MastraNativeMemoryProvider =
  | "libsql"
  | "pg"
  | "mongodb"
  | "upstash"
  | "cloud"
  | "d1"
  | "dynamodb"
  | "convex"
  | "astra"
  | "redis";

/** The memory storage providers the memory node can be configured with. */
export type MastraMemoryProvider = "memory" | MastraNativeMemoryProvider;

/** Every supported memory provider, in palette order. */
export const MASTRA_MEMORY_PROVIDERS: readonly MastraMemoryProvider[] = [
  "memory",
  "libsql",
  "pg",
  "mongodb",
  "upstash",
  "cloud",
  "d1",
  "dynamodb",
  "convex",
  "astra",
  "redis",
];

/** The mastra-native memory providers (everything the host may bind). */
export const MASTRA_NATIVE_MEMORY_PROVIDERS: readonly MastraNativeMemoryProvider[] =
  [
    "libsql",
    "pg",
    "mongodb",
    "upstash",
    "cloud",
    "d1",
    "dynamodb",
    "convex",
    "astra",
    "redis",
  ];

/**
 * The package/class a mastra-native memory provider binds, used in fail-closed
 * error messages so a missing host binding names the constructor to supply.
 */
export const MASTRA_NATIVE_MEMORY_BINDING_HINTS: Readonly<
  Record<MastraNativeMemoryProvider, string>
> = {
  libsql: "@mastra/libsql LibSQLStore",
  pg: "@mastra/pg PostgresStore",
  mongodb: "@mastra/mongodb MongoStore",
  upstash: "@mastra/upstash UpstashStore",
  cloud: "@mastra/cloud MastraCloudStore",
  d1: "@mastra/cloudflare-d1 D1Store",
  dynamodb: "@mastra/dynamodb DynamoDBStore",
  convex: "@mastra/convex ConvexStore",
  astra: "@mastra/astra AstraStore",
  redis: "@mastra/redis RedisStore",
};

/**
 * The default `connection` member a provider's resolved credential is injected
 * into. A config may override the name with
 * {@link MastraMemoryConfig.credentialKey}.
 */
export const MASTRA_MEMORY_DEFAULT_CREDENTIAL_KEYS: Readonly<
  Record<MastraNativeMemoryProvider, string>
> = {
  libsql: "authToken",
  pg: "password",
  mongodb: "password",
  upstash: "token",
  cloud: "apiKey",
  d1: "apiToken",
  dynamodb: "secretAccessKey",
  convex: "deployKey",
  astra: "token",
  redis: "password",
};

/**
 * Whether a provider names a mastra-native storage backend bound by the host.
 *
 * @param provider - The provider discriminator to test.
 * @returns `true` when the provider requires a host-bound constructor.
 */
export function isMastraNativeMemoryProvider(
  provider: string
): provider is MastraNativeMemoryProvider {
  return (MASTRA_NATIVE_MEMORY_PROVIDERS as readonly string[]).includes(
    provider
  );
}

/**
 * The memory configuration a `core.agent.memory` node carries. It is **config**,
 * never a live memory: the host (or the agent runtime) resolves it through
 * {@link resolveMastraMemory} at execution time. Secrets are never carried here
 * as plain values — a backend that needs credentials declares a `credentialRef`
 * instead (gate C).
 */
export interface MastraMemoryConfig {
  /** The selected storage provider. */
  provider: MastraMemoryProvider;
  /**
   * True when `provider` was defaulted because the authored node omitted it.
   * A persisted `memoryConfigId` then keeps the stored provider instead of
   * being overridden by the baseline default.
   */
  providerDefaulted?: boolean;
  /** Optional memory id (defaults to the provider). */
  id?: string;
  /**
   * Reference to a persisted `GraphMemoryConfig` row. When set, the stored
   * configuration is loaded and these inline fields override it before the
   * live memory is built. `id` stays the backend memory id; this is the
   * persistence reference.
   */
  memoryConfigId?: string;
  /** The conversation thread id the agent's invocations bind to. */
  threadId?: string;
  /** The resource id scoping resource-level memory (working memory scope). */
  resourceId?: string;
  /** How many recent messages the agent context keeps (mastra `lastMessages`). */
  lastMessages?: number;
  /** Whether semantic recall is enabled (mastra `semanticRecall`). */
  semanticRecall?: boolean;
  /**
   * The working-memory template (mastra `workingMemory.template`). Setting it
   * enables mastra working memory with this template.
   */
  workingMemoryTemplate?: string;
  /**
   * Whether working memory is enabled when no template is configured. A
   * configured template always enables working memory.
   */
  workingMemoryEnabled?: boolean;
  /** Whether mastra generates thread titles (mastra `generateTitle`). */
  generateTitle?: boolean;
  /**
   * Advanced mastra `MemoryConfig` options not surfaced as named fields,
   * forwarded verbatim. Named fields override the same key here.
   */
  memoryOptions?: Record<string, unknown>;
  /**
   * Provider connection options. Never carries credential material (gate C,
   * SAA-911 F4): plaintext credential members are refused at resolution time.
   */
  connection?: Record<string, unknown>;
  /**
   * The `connection` member the resolved credential is injected into. Defaults
   * to the provider's native option name (see
   * {@link MASTRA_MEMORY_DEFAULT_CREDENTIAL_KEYS}); only used when a
   * {@link credentialRef} is configured.
   */
  credentialKey?: string;
  /**
   * Credential reference resolved by document validation stage 8 (SAA-911
   * F4, gate C): `credentialId` names the environment variable that carries
   * the provider credential; the value is resolved from the host environment
   * (`.env.secret`) only at backend-construction time and is never carried by
   * the config.
   */
  credentialRef?: GraphCredentialReference;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

/**
 * Structural guard for {@link MastraMemoryConfig}: requires a known provider
 * and, when present, well-formed optional fields.
 *
 * @param value - The candidate memory config.
 * @returns `true` when the value is a valid memory configuration.
 */
export function isMastraMemoryConfig(
  value: unknown
): value is MastraMemoryConfig {
  if (!isPlainRecord(value)) return false;
  if (
    typeof value["provider"] !== "string" ||
    !(MASTRA_MEMORY_PROVIDERS as readonly string[]).includes(value["provider"])
  ) {
    return false;
  }
  const credentialRef = value["credentialRef"];
  if (
    credentialRef !== undefined &&
    !isGraphCredentialReference(credentialRef)
  ) {
    return false;
  }
  const credentialKey = value["credentialKey"];
  if (credentialKey !== undefined && typeof credentialKey !== "string") {
    return false;
  }
  return true;
}

/**
 * Reads the memory config carried by a document node. Looks at the canonical
 * `memory` parameter first, then the flat node parameter shape; a node that
 * omits `provider` defaults to the in-memory baseline. An absent or malformed
 * value (including an unknown provider) returns `undefined` so the caller
 * fails closed instead of resolving a bogus memory.
 *
 * @param node - The canonical node instance.
 * @returns The validated memory config, or `undefined` when none is present.
 */
export function mastraMemoryConfigOf(
  node: GraphNodeInstance
): MastraMemoryConfig | undefined {
  const parameters = node.parameters ?? {};
  const memoryParam = parameters["memory"];
  const candidate = memoryParam !== undefined ? memoryParam : parameters;
  if (!isPlainRecord(candidate)) return undefined;
  // A memory node may omit `provider`; the baseline is mastra's in-memory
  // store. An unknown provider is never defaulted — it stays invalid so the
  // caller fails closed instead of fabricating a memory backend.
  const providerDefaulted = candidate["provider"] === undefined;
  const withProvider = providerDefaulted
    ? { ...candidate, provider: "memory" }
    : candidate;
  if (!isMastraMemoryConfig(withProvider)) return undefined;
  // Flat node-parameter shape: the flat `memoryId` handle maps onto the
  // canonical config `id` so descriptors and the backend `memories` map
  // resolve by the configured id. A persisted `memoryConfigId` reference is
  // carried through untouched. A copy is returned so the node instance's
  // parameters are never mutated.
  const id =
    withProvider.id === undefined && typeof withProvider.memoryId === "string"
      ? withProvider.memoryId
      : withProvider.id;
  const memoryConfigId =
    nonEmptyText(withProvider["memoryConfigId"]) ??
    nonEmptyText(withProvider["memory_config_id"]) ??
    nonEmptyText(withProvider["memoryRefId"]);
  return {
    ...withProvider,
    ...(id !== undefined ? { id } : {}),
    ...(memoryConfigId ? { memoryConfigId } : {}),
    ...(providerDefaulted ? { providerDefaulted: true } : {}),
  };
}

/**
 * Converts a first-class {@link GraphMemoryConfig} into the mastra memory
 * config the resolver consumes. Both shapes share the canonical fields; this
 * preserves the persisted-reference `memoryConfigId` and normalizes the rest.
 */
export function mastraMemoryConfigFromGraphMemory(
  config: GraphMemoryConfig
): MastraMemoryConfig {
  const normalized = normalizeGraphMemoryConfig(config);
  return {
    provider: (normalized.provider ??
      "memory") as MastraMemoryProvider,
    ...(normalized.id ? { id: normalized.id } : {}),
    ...(normalized.memoryConfigId
      ? { memoryConfigId: normalized.memoryConfigId }
      : {}),
    ...(normalized.threadId ? { threadId: normalized.threadId } : {}),
    ...(normalized.resourceId ? { resourceId: normalized.resourceId } : {}),
    ...(normalized.lastMessages !== undefined
      ? { lastMessages: normalized.lastMessages }
      : {}),
    ...(normalized.semanticRecall !== undefined
      ? { semanticRecall: normalized.semanticRecall }
      : {}),
    ...(normalized.workingMemoryTemplate
      ? { workingMemoryTemplate: normalized.workingMemoryTemplate }
      : {}),
    ...(normalized.workingMemoryEnabled !== undefined
      ? { workingMemoryEnabled: normalized.workingMemoryEnabled }
      : {}),
    ...(normalized.generateTitle !== undefined
      ? { generateTitle: normalized.generateTitle }
      : {}),
    ...(normalized.memoryOptions
      ? { memoryOptions: { ...normalized.memoryOptions } }
      : {}),
    ...(normalized.connection
      ? { connection: { ...normalized.connection } }
      : {}),
    ...(normalized.credentialKey
      ? { credentialKey: normalized.credentialKey }
      : {}),
    ...(normalized.credentialRef
      ? { credentialRef: normalized.credentialRef }
      : {}),
  };
}

/**
 * Converts a mastra memory config into the first-class {@link GraphMemoryConfig}
 * shape used for persistence/reference merging.
 */
export function graphMemoryConfigFromMastraMemory(
  config: MastraMemoryConfig
): GraphMemoryConfig {
  return {
    provider: config.provider,
    ...(config.id ? { id: config.id } : {}),
    ...(config.memoryConfigId ? { memoryConfigId: config.memoryConfigId } : {}),
    ...(config.threadId ? { threadId: config.threadId } : {}),
    ...(config.resourceId ? { resourceId: config.resourceId } : {}),
    ...(config.lastMessages !== undefined
      ? { lastMessages: config.lastMessages }
      : {}),
    ...(config.semanticRecall !== undefined
      ? { semanticRecall: config.semanticRecall }
      : {}),
    ...(config.workingMemoryTemplate
      ? { workingMemoryTemplate: config.workingMemoryTemplate }
      : {}),
    ...(config.workingMemoryEnabled !== undefined
      ? { workingMemoryEnabled: config.workingMemoryEnabled }
      : {}),
    ...(config.generateTitle !== undefined
      ? { generateTitle: config.generateTitle }
      : {}),
    ...(config.memoryOptions
      ? { memoryOptions: { ...config.memoryOptions } }
      : {}),
    ...(config.connection ? { connection: { ...config.connection } } : {}),
    ...(config.credentialKey ? { credentialKey: config.credentialKey } : {}),
    ...(config.credentialRef ? { credentialRef: config.credentialRef } : {}),
  };
}

/**
 * The JSON-safe, secret-free descriptor of a resolved memory (R9): the live
 * `MastraMemory` instance is never persisted, only this reference is.
 */
export interface MastraMemoryDescriptor {
  /** Stable discriminator for the resolved-reference descriptor. */
  type: "mastra.memory";
  /** The selected storage provider. */
  provider: MastraMemoryProvider;
  /** The resolved memory id. */
  id: string;
  /** The configured conversation thread id. */
  threadId?: string;
  /** The configured resource id. */
  resourceId?: string;
  /** The configured recent-message window. */
  lastMessages?: number;
  /** The configured semantic-recall flag. */
  semanticRecall?: boolean;
  /** The configured working memory (enabled plus the template, when set). */
  workingMemory?: { enabled: boolean; template?: string };
  /** The configured thread-title generation flag. */
  generateTitle?: boolean;
  /** The credential reference, when one is configured (a reference, not a secret). */
  credentialRef?: GraphCredentialReference;
}

/**
 * Builds the JSON-safe descriptor for a memory config without resolving a live
 * memory. Used by the node's `execute` projection and the step handler so no
 * non-JSON value or secret ever reaches a persisted result.
 *
 * @param config - The validated memory config.
 * @returns The resolved-reference descriptor.
 */
export function mastraMemoryDescriptorOf(
  config: MastraMemoryConfig
): MastraMemoryDescriptor {
  const descriptor: MastraMemoryDescriptor = {
    type: "mastra.memory",
    provider: config.provider,
    id: config.id ?? config.provider,
  };
  if (config.threadId !== undefined) descriptor.threadId = config.threadId;
  if (config.resourceId !== undefined) descriptor.resourceId = config.resourceId;
  if (config.lastMessages !== undefined) {
    descriptor.lastMessages = config.lastMessages;
  }
  if (config.semanticRecall !== undefined) {
    descriptor.semanticRecall = config.semanticRecall;
  }
  if (
    config.workingMemoryTemplate !== undefined ||
    config.workingMemoryEnabled !== undefined
  ) {
    descriptor.workingMemory = {
      enabled: config.workingMemoryEnabled ?? true,
      ...(config.workingMemoryTemplate
        ? { template: config.workingMemoryTemplate }
        : {}),
    };
  }
  if (config.generateTitle !== undefined) {
    descriptor.generateTitle = config.generateTitle;
  }
  if (config.credentialRef !== undefined) {
    descriptor.credentialRef = config.credentialRef;
  }
  return descriptor;
}

/**
 * Assembles the mastra `MemoryConfig` options object a resolved `Memory` is
 * constructed with. The named config fields override the same key in the
 * advanced {@link MastraMemoryConfig.memoryOptions} passthrough; a configured
 * working-memory template enables mastra working memory with that template.
 *
 * @param config - The validated memory config.
 * @returns The mastra memory options, or `undefined` when nothing is configured.
 */
export function mastraMemoryOptionsOf(
  config: MastraMemoryConfig
): Record<string, unknown> | undefined {
  const options: Record<string, unknown> = {
    ...(config.memoryOptions ?? {}),
  };
  if (config.lastMessages !== undefined) {
    options["lastMessages"] = config.lastMessages;
  }
  if (config.semanticRecall !== undefined) {
    options["semanticRecall"] = config.semanticRecall;
  }
  if (config.generateTitle !== undefined) {
    options["generateTitle"] = config.generateTitle;
  }
  if (
    typeof config.workingMemoryTemplate === "string" &&
    config.workingMemoryTemplate.trim().length > 0
  ) {
    options["workingMemory"] = {
      enabled: true,
      template: config.workingMemoryTemplate,
    };
  } else if (config.workingMemoryEnabled !== undefined) {
    options["workingMemory"] = { enabled: config.workingMemoryEnabled };
  }
  return Object.keys(options).length > 0 ? options : undefined;
}

/**
 * Wraps a failure into the fail-closed memory-unavailable error.
 *
 * @param provider - The provider whose backend could not be resolved.
 * @param id - The resolved memory id.
 * @param cause - The underlying failure message.
 * @returns The {@link GraphExecutionError} to throw.
 */
function memoryUnavailable(
  provider: MastraMemoryProvider,
  id: string,
  cause: string
): GraphExecutionError {
  return new GraphExecutionError(
    `The '${provider}' memory provider could not be resolved: ${cause}`,
    GRAPH_MASTRA_MEMORY_UNAVAILABLE,
    { provider, id }
  );
}

/**
 * A mastra-native memory-storage constructor the host binds for a provider
 * (`@mastra/mongodb`'s `MongoStore`, `@mastra/upstash`'s `UpstashStore`, …).
 * The store is constructed with the config's connection options and id.
 */
export type MastraMemoryStorageConstructor = new (
  options: Record<string, unknown>
) => MastraCompositeStore;

/**
 * Host-provided mastra-native memory-storage bindings, keyed by provider.
 * `memory`, `libsql`, and `pg` have built-in resolution; every other provider
 * requires its binding here and fails closed without it. The index signature
 * keeps the map open to a host extension.
 */
export interface MastraMemoryStorageBindings {
  /** Reserved: libsql resolves through the built-in `LibSQLStore` path. */
  libsql?: MastraMemoryStorageConstructor;
  /** Reserved: pg resolves through the built-in `PostgresStore` path. */
  pg?: MastraMemoryStorageConstructor;
  /** The `@mastra/mongodb` `MongoStore` binding. */
  mongodb?: MastraMemoryStorageConstructor;
  /** The `@mastra/upstash` `UpstashStore` binding. */
  upstash?: MastraMemoryStorageConstructor;
  /** The `@mastra/cloud` cloud storage binding. */
  cloud?: MastraMemoryStorageConstructor;
  /** The `@mastra/cloudflare-d1` `D1Store` binding. */
  d1?: MastraMemoryStorageConstructor;
  /** The `@mastra/dynamodb` `DynamoDBStore` binding. */
  dynamodb?: MastraMemoryStorageConstructor;
  /** The `@mastra/convex` `ConvexStore` binding. */
  convex?: MastraMemoryStorageConstructor;
  /** The `@mastra/astra` `AstraStore` binding. */
  astra?: MastraMemoryStorageConstructor;
  /** The `@mastra/redis` `RedisStore` binding. */
  redis?: MastraMemoryStorageConstructor;
  /** Additional host-native provider bindings. */
  [provider: string]: MastraMemoryStorageConstructor | undefined;
}

/** Options {@link resolveMastraMemoryStorage} resolves a store with. */
export interface MastraMemoryStorageResolveOptions {
  /** Host-provided native storage bindings for the non-built-in providers. */
  storageBindings?: MastraMemoryStorageBindings;
}

/**
 * Resolves a memory config into a live mastra storage backend.
 *
 * Mastra-first (R3): `memory` uses mastra's own `InMemoryStore`; `libsql` and
 * `pg` construct mastra's native memory storage stores (`@mastra/libsql`'s
 * `LibSQLStore` / `@mastra/pg`'s `PostgresStore`); every other native backend
 * (Mongo, Upstash, cloud, D1, DynamoDB, Convex, Astra, Redis) is constructed
 * from the host's {@link MastraMemoryStorageBindings} entry — never imported by
 * as-graph. Every path fails closed with
 * {@link GRAPH_MASTRA_MEMORY_UNAVAILABLE} when the connection options or host
 * binding are incomplete; an unknown provider fails with
 * {@link GRAPH_MASTRA_MEMORY_PROVIDER_UNKNOWN} — never a fabricated store.
 *
 * Credential gate (SAA-911 F4, gate C): the `pg` connection options must carry
 * a complete non-secret host config (`host`, `port`, `database`, `user`) and a
 * `credentialRef` naming the environment variable that carries the pg
 * password — plaintext credential members in the connection are refused and
 * the credential value is host-resolved from the git-ignored `.env.secret`
 * only at construction time. A host-bound native provider resolves a
 * credential the same way when a `credentialRef` is configured, injecting the
 * value into the member named by {@link MastraMemoryConfig.credentialKey} or
 * the provider's default key (see {@link MASTRA_MEMORY_DEFAULT_CREDENTIAL_KEYS}).
 * `libsql` stays credential-free by configuration (its `url` member is
 * required; credentials embedded in the URL are a host-owned residual risk
 * this resolution does not validate).
 *
 * @param config - The validated memory config.
 * @param id - The resolved memory id the store is constructed with.
 * @param options - The host-provided native storage bindings.
 * @returns The live storage instance.
 * @throws {GraphExecutionError} {@link GRAPH_MASTRA_PLAIN_CREDENTIAL_REFUSED}
 *   when the connection options carry plaintext credential material.
 * @throws {GraphExecutionError} {@link GRAPH_MASTRA_CREDENTIALS_UNAVAILABLE}
 *   when a required credential reference is absent, malformed, or its
 *   environment variable is unset or empty.
 * @throws {GraphExecutionError} when the backend options are incomplete, the
 *   host binding is missing, or the provider is unknown.
 */
export async function resolveMastraMemoryStorage(
  config: MastraMemoryConfig,
  id: string,
  options: MastraMemoryStorageResolveOptions = {}
): Promise<MastraCompositeStore> {
  switch (config.provider) {
    case "memory":
      return new InMemoryStore();
    case "libsql": {
      const url = config.connection?.["url"];
      if (typeof url !== "string" || url.length === 0) {
        throw memoryUnavailable(
          config.provider,
          id,
          "the connection options must carry a 'url' (for example 'file:./agent-memory.db')"
        );
      }
      const connection = { ...(config.connection ?? {}) };
      assertNoMastraPlainConnectionCredentials(connection, {
        provider: "libsql",
        id,
        surface: "memory",
      });
      const options: Record<string, unknown> = {
        id,
        url,
        ...connection,
      };
      return new LibSQLStore(options as LibSQLConfig);
    }
    case "pg": {
      const context = { provider: "pg", id, surface: "memory" };
      const connection = { ...(config.connection ?? {}) };
      assertNoMastraPlainConnectionCredentials(connection, context);
      const fullHostConfig =
        typeof connection["host"] === "string" &&
        typeof connection["port"] === "number" &&
        typeof connection["database"] === "string" &&
        typeof connection["user"] === "string";
      if (!fullHostConfig) {
        throw memoryUnavailable(
          config.provider,
          id,
          "the connection options must carry a complete non-secret host config ('host', 'port', 'database', 'user') and a credentialRef naming the environment variable that carries the pg password — credential values are host-resolved from the git-ignored .env.secret (gate C, SAA-911 F4)"
        );
      }
      const credentialEnv = mastraCredentialEnvNameOf(
        config,
        context,
        "pg password"
      );
      const password = resolveMastraCredentialValue(credentialEnv);
      const options: Record<string, unknown> = {
        ...connection,
        id,
        password,
      };
      return new PostgresStore(options as unknown as PostgresStoreConfig);
    }
    default: {
      if (!isMastraNativeMemoryProvider(config.provider)) {
        throw new GraphExecutionError(
          `Unknown mastra memory provider '${String(config.provider)}'`,
          GRAPH_MASTRA_MEMORY_PROVIDER_UNKNOWN,
          { provider: String(config.provider) }
        );
      }
      const binding = options.storageBindings?.[config.provider];
      if (!binding) {
        throw memoryUnavailable(
          config.provider,
          id,
          `the host must bind the ${MASTRA_NATIVE_MEMORY_BINDING_HINTS[config.provider]} constructor for this provider`
        );
      }
      const context = { provider: config.provider, id, surface: "memory" };
      const connection = { ...(config.connection ?? {}) };
      assertNoMastraPlainConnectionCredentials(connection, context);
      const storeOptions: Record<string, unknown> = { ...connection, id };
      if (config.credentialRef !== undefined) {
        const credentialEnv = mastraCredentialEnvNameOf(
          config,
          context,
          `${config.provider} credential`
        );
        const credentialKey =
          config.credentialKey ??
          MASTRA_MEMORY_DEFAULT_CREDENTIAL_KEYS[config.provider];
        storeOptions[credentialKey] = resolveMastraCredentialValue(credentialEnv);
      }
      return new binding(storeOptions);
    }
  }
}

/**
 * The mastra embedding model semantic recall consumes: a registered model id
 * string or a live mastra/AI-SDK embedding model.
 */
export type MastraMemoryEmbedder = SharedMemoryConfig["embedder"];

/** Options {@link resolveMastraMemory} resolves a memory with. */
export interface MastraMemoryResolveOptions {
  /**
   * A pre-resolved storage instance to construct the memory with, instead of
   * resolving one from the config's provider. Used by hosts that own their
   * storage lifecycle.
   */
  storage?: MastraCompositeStore;
  /** Host-provided native storage bindings for non-built-in providers. */
  storageBindings?: MastraMemoryStorageBindings;
  /**
   * A live mastra vector store the memory uses for semantic recall (R1
   * adapter-in-config: the store carries its own embedding adapter). Required
   * when the config enables {@link MastraMemoryConfig.semanticRecall}; the
   * resolver fails closed with {@link GRAPH_MASTRA_MEMORY_VECTOR_REQUIRED}
   * without it instead of surfacing mastra's raw error.
   */
  vector?: MastraVector;
  /**
   * The mastra embedding model semantic recall uses. Required when the vector
   * store does not generate embeddings itself; forwarded to mastra verbatim.
   */
  embedder?: MastraMemoryEmbedder;
  /**
   * Service used to resolve a persisted {@link MastraMemoryConfig.memoryConfigId}
   * reference. Defaults to the module default service, which a host configures
   * with persistence before running documents that reference stored configs.
   */
  memoryService?: MastraMemoryService;
  /** Scope used when loading a persisted memory-configuration row. */
  memoryScope?: GraphMemoryScope;
  /**
   * Internal: skip persisted-reference resolution. Set by the memory service
   * after it has already merged the stored configuration into the inline one.
   */
  resolveMemoryReference?: boolean;
}

/** A resolved memory: the live mastra `Memory` plus its JSON-safe descriptor. */
export interface ResolvedMastraMemory {
  /** The live mastra memory. */
  memory: MastraMemory;
  /** The JSON-safe, secret-free descriptor (R9). */
  descriptor: MastraMemoryDescriptor;
}

/**
 * Resolves a memory config into a live mastra-native `Memory`.
 *
 * The concrete `Memory` class is mastra's `@mastra/memory` package (R2 direct
 * wrap: `@mastra/core` 1.x ships only the abstract `MastraMemory` base, and
 * reimplementing memory semantics in as-graph would be invention). The package
 * is a declared peer dependency, statically imported like `@mastra/core`
 * itself (C11).
 *
 * Semantic recall requires a live vector store (mastra's `MemoryConstructorConfig.vector`);
 * the host supplies it through {@link MastraMemoryResolveOptions.vector}. A
 * config that enables semantic recall without one fails closed with
 * {@link GRAPH_MASTRA_MEMORY_VECTOR_REQUIRED} instead of forwarding the request
 * and surfacing mastra's raw `Error`.
 *
 * @param config - The validated memory config.
 * @param options - Optional pre-resolved storage/vector overrides.
 * @returns The live memory and its JSON-safe descriptor.
 * @throws {GraphExecutionError} when the storage backend cannot be resolved,
 *   when semantic recall is enabled without a vector store
 *   ({@link GRAPH_MASTRA_MEMORY_VECTOR_REQUIRED}), or when the vector store does
 *   not embed itself and no embedder is supplied
 *   ({@link GRAPH_MASTRA_MEMORY_EMBEDDER_REQUIRED}).
 */
export async function resolveMastraMemory(
  config: MastraMemoryConfig,
  options: MastraMemoryResolveOptions = {}
): Promise<ResolvedMastraMemory> {
  // A persisted reference is resolved first: the stored configuration is the
  // base and the inline config overrides it. This keeps a document JSON-safe
  // (it carries only the reference) while the live backend config is loaded at
  // execution time. The service calls back with `resolveMemoryReference: false`
  // after merging, so this never recurses.
  let effective = config;
  if (config.memoryConfigId && options.resolveMemoryReference !== false) {
    const service = options.memoryService ?? defaultMastraMemoryService();
    if (!service.hasPersistence) {
      throw new GraphExecutionError(
        `Memory configuration '${config.memoryConfigId}' is a persisted reference but no memory persistence is configured; bind a GraphMemoryService`,
        GRAPH_MASTRA_MEMORY_UNAVAILABLE,
        { memoryConfigId: config.memoryConfigId }
      );
    }
    const stored = await service.getMemoryConfig(
      config.memoryConfigId,
      options.memoryScope
    );
    const inline = graphMemoryConfigFromMastraMemory(config);
    // A defaulted provider is not an authored override.
    if (config.providerDefaulted) delete inline.provider;
    const merged = mergeGraphMemoryConfig(stored, inline);
    effective = {
      ...mastraMemoryConfigFromGraphMemory(merged),
      memoryConfigId: undefined,
    };
  }
  const descriptor = mastraMemoryDescriptorOf(effective);
  const memoryOptions = mastraMemoryOptionsOf(effective);
  // The advanced passthrough (`memoryOptions`) can also enable semantic recall;
  // the merged options honor the named field's override, so this is the
  // effective value mastra constructs the memory with.
  if (memoryOptions?.["semanticRecall"] === true) {
    if (options.vector === undefined) {
      throw new GraphExecutionError(
        `The '${effective.provider}' memory provider enables semantic recall but no vector store is available; supply a mastra vector store through the host memory seam`,
        GRAPH_MASTRA_MEMORY_VECTOR_REQUIRED,
        { provider: effective.provider, id: descriptor.id }
      );
    }
    const isSelfEmbedding = (
      options.vector as { isSelfEmbedding?: boolean }
    ).isSelfEmbedding;
    if (options.embedder === undefined && isSelfEmbedding !== true) {
      throw new GraphExecutionError(
        `The '${effective.provider}' memory provider enables semantic recall but its vector store does not generate embeddings and no embedder is available; supply a mastra embedding model through the host memory seam`,
        GRAPH_MASTRA_MEMORY_EMBEDDER_REQUIRED,
        { provider: effective.provider, id: descriptor.id }
      );
    }
  }
  const storage =
    options.storage ??
    (await resolveMastraMemoryStorage(effective, descriptor.id, {
      ...(options.storageBindings
        ? { storageBindings: options.storageBindings }
        : {}),
    }));
  const memory = new Memory({
    storage,
    ...(options.vector ? { vector: options.vector } : {}),
    ...(options.embedder !== undefined ? { embedder: options.embedder } : {}),
    ...(memoryOptions ? { options: memoryOptions } : {}),
  });
  return { memory, descriptor };
}

/**
 * Minimal structural view of a node wired onto an agent memory zone: the id,
 * kind, and authored (JSON-safe) parameters.
 */
export interface MastraMemoryWiring {
  nodeId: string;
  kind: string;
  parameters: Record<string, unknown>;
}

/** Options accepted by {@link MastraMemoryService}. */
export interface MastraMemoryServiceOptions extends GraphMemoryServiceOptions {
  /** Pre-built persistence service; takes precedence over repository/adapter. */
  memories?: GraphMemoryService;
}

/**
 * Decaf facade over mastra memory: persists first-class `GraphMemoryConfig`
 * rows through {@link GraphMemoryService} and resolves a wired node (inline
 * config or a persisted `memoryConfigId` reference) into a live mastra
 * `Memory`. Persistence and live resolution stay separate: no live mastra
 * instance is ever stored.
 */
export class MastraMemoryService {
  private readonly memories: GraphMemoryService;

  constructor(options: MastraMemoryServiceOptions = {}) {
    this.memories = options.memories ?? new GraphMemoryService(options);
  }

  /** The persistence service backing CRUD (may be unconfigured). */
  get persistence(): GraphMemoryService {
    return this.memories;
  }

  /** Whether CRUD operations have a persistence backend configured. */
  get hasPersistence(): boolean {
    return this.memories.hasPersistence;
  }

  /**
   * Persists a new memory configuration.
   *
   * @param input - The authored memory configuration.
   * @param scope - Optional owner/namespace scope.
   * @returns The persisted memory row.
   */
  createMemory(
    input: GraphMemoryConfig,
    scope?: GraphMemoryScope
  ): Promise<GraphMemoryModel> {
    return this.memories.createMemory(input, scope);
  }

  /**
   * Loads a memory row by id.
   *
   * @param id - The memory id.
   * @param scope - Optional owner/namespace scope.
   * @returns The persisted memory row.
   */
  getMemory(id: string, scope?: GraphMemoryScope): Promise<GraphMemoryModel> {
    return this.memories.getMemory(id, scope);
  }

  /**
   * Loads a memory configuration by id.
   *
   * @param id - The memory id.
   * @param scope - Optional owner/namespace scope.
   * @returns The authored memory configuration.
   */
  getMemoryConfig(
    id: string,
    scope?: GraphMemoryScope
  ): Promise<GraphMemoryConfig> {
    return this.memories.getMemoryConfig(id, scope);
  }

  /**
   * Lists memory rows in scope.
   *
   * @param scope - Optional owner/namespace scope.
   * @returns The matching memory rows.
   */
  listMemories(scope?: GraphMemoryScope): Promise<GraphMemoryModel[]> {
    return this.memories.listMemories(scope);
  }

  /**
   * Applies a partial update to a memory row.
   *
   * @param id - The memory id.
   * @param patch - Fields to update.
   * @param scope - Optional owner/namespace scope.
   * @returns The updated memory row.
   */
  updateMemory(
    id: string,
    patch: Partial<GraphMemoryConfig>,
    scope?: GraphMemoryScope
  ): Promise<GraphMemoryModel> {
    return this.memories.updateMemory(id, patch, scope);
  }

  /**
   * Deletes a memory row.
   *
   * @param id - The memory id.
   * @param scope - Optional owner/namespace scope.
   */
  deleteMemory(id: string, scope?: GraphMemoryScope): Promise<void> {
    return this.memories.deleteMemory(id, scope);
  }

  /**
   * Resolves the effective memory config for a wiring: the inline config,
   * with a referenced persisted row loaded as its base when `memoryConfigId`
   * is set. Inline fields override the stored ones.
   */
  async resolveMemoryConfig(
    wiring: MastraMemoryWiring,
    scope?: GraphMemoryScope
  ): Promise<MastraMemoryConfig> {
    const parameters = wiring.parameters ?? {};
    const inline = graphMemoryConfigFromParameters(parameters, wiring.nodeId);
    let resolved = inline;
    if (inline.memoryConfigId) {
      if (!this.hasPersistence) {
        throw new GraphExecutionError(
          `Memory configuration '${inline.memoryConfigId}' is a persisted reference but no memory persistence is configured; bind a GraphMemoryService`,
          GRAPH_MASTRA_MEMORY_UNAVAILABLE,
          { memoryConfigId: inline.memoryConfigId }
        );
      }
      const stored = await this.memories.getMemoryConfig(
        inline.memoryConfigId,
        scope
      );
      resolved = mergeGraphMemoryConfig(stored, inline);
    }
    return mastraMemoryConfigFromGraphMemory(resolved);
  }

  /** Resolves a wiring into a live mastra memory plus its descriptor. */
  async resolveMemory(
    wiring: MastraMemoryWiring,
    scope?: GraphMemoryScope,
    options: Omit<MastraMemoryResolveOptions, "resolveMemoryReference"> = {}
  ): Promise<ResolvedMastraMemory> {
    const config = await this.resolveMemoryConfig(wiring, scope);
    return resolveMastraMemory(config, {
      ...options,
      resolveMemoryReference: false,
    });
  }
}

let defaultMemoryService: MastraMemoryService | undefined;

/** Returns the lazily-created default memory service (no persistence). */
export function defaultMastraMemoryService(): MastraMemoryService {
  defaultMemoryService ??= new MastraMemoryService();
  return defaultMemoryService;
}

/**
 * Replaces the module default memory service. A host configures this with a
 * persistence-backed service before running documents that reference stored
 * memory configs; tests use it to bind a RAM-backed service.
 */
export function setDefaultMastraMemoryService(
  service: MastraMemoryService | undefined
): void {
  defaultMemoryService = service;
}

/** Clears the module default memory service (used by test teardown). */
export function resetDefaultMastraMemoryService(): void {
  defaultMemoryService = undefined;
}

/** The default resolver: resolves a wiring through the default service. */
export async function defaultMastraMemoryResolver(
  wiring: MastraMemoryWiring,
  scope?: GraphMemoryScope,
  options: Omit<MastraMemoryResolveOptions, "resolveMemoryReference"> = {}
): Promise<ResolvedMastraMemory> {
  return defaultMastraMemoryService().resolveMemory(wiring, scope, options);
}

/**
 * The memory wiring one memory provider node contributes to an agent node:
 * the source node instance plus its validated memory config.
 */
export interface MastraAgentMemoryWiring {
  /** The memory provider node wired to the agent. */
  node: GraphNodeInstance;
  /** The node's validated memory config. */
  config: MastraMemoryConfig;
  /**
   * The embedding model wired onto the memory's `embedding` zone, used by
   * semantic recall in place of the host's `memoryEmbedder`.
   */
  embedding?: MastraMemoryEmbeddingWiring;
}

/** An embedding node wired onto a memory node's `embedding` zone. */
export interface MastraMemoryEmbeddingWiring {
  /** The embedding node. */
  node: GraphNodeInstance;
  provider: string;
  modelId: string;
}

function nonEmptyText(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;
}

/**
 * Reads the embedding node wired onto a memory node's `embedding` zone.
 *
 * @param document - The document being executed.
 * @param memoryNode - The memory node.
 * @param config - The memory's validated config.
 * @returns The wired embedding model, or `undefined` when none is wired.
 * @throws {GraphExecutionError} {@link GRAPH_MASTRA_MEMORY_EMBEDDING_INVALID}
 *   when the embedding node names no model or the memory does not enable
 *   semantic recall.
 */
export function connectedMastraMemoryEmbeddingOf(
  document: GraphWorkflowDocument,
  memoryNode: GraphNodeInstance,
  config: MastraMemoryConfig
): MastraMemoryEmbeddingWiring | undefined {
  const byId = new Map((document.nodes ?? []).map((node) => [node.id, node]));
  const edge = (document.edges ?? []).find(
    (candidate) =>
      candidate.type === "connection" &&
      candidate.target.scope === "node" &&
      candidate.target.nodeId === memoryNode.id &&
      candidate.target.port === MASTRA_AGENT_ZONE.embedding &&
      candidate.source.scope === "node"
  );
  if (!edge || edge.source.scope !== "node") return undefined;
  const node = byId.get(edge.source.nodeId);
  if (!node) return undefined;
  const parameters = (node.parameters ?? {}) as Record<string, unknown>;
  const adapter = (
    parameters["modelAdapter"] && typeof parameters["modelAdapter"] === "object"
      ? parameters["modelAdapter"]
      : parameters
  ) as Record<string, unknown>;
  const provider = nonEmptyText(adapter["provider"]);
  const modelId = nonEmptyText(adapter["modelId"]);
  if (!provider || !modelId) {
    throw new GraphExecutionError(
      `Embedding node '${node.id}' wired to memory '${memoryNode.id}' declares no provider/modelId`,
      GRAPH_MASTRA_MEMORY_EMBEDDING_INVALID,
      { nodeId: node.id, memoryNodeId: memoryNode.id }
    );
  }
  if (mastraMemoryOptionsOf(config)?.["semanticRecall"] !== true) {
    throw new GraphExecutionError(
      `Embedding node '${node.id}' is wired to memory '${memoryNode.id}', which does not enable semantic recall; enable semanticRecall or remove the embedding`,
      GRAPH_MASTRA_MEMORY_EMBEDDING_INVALID,
      { nodeId: node.id, memoryNodeId: memoryNode.id }
    );
  }
  return { node, provider, modelId };
}

/**
 * Resolves the memory provider nodes wired to an agent node through the
 * `memory` zone: every connection edge whose target is the agent node's
 * `memory` port and whose source is a `core.agent.memory` node carrying a
 * valid memory config. Connection edges are structural and never route
 * values — this compile-time walk is how the agent runtime learns which memory
 * to resolve and bind. A wired `core.agent.memory` node whose config is absent
 * or malformed fails closed instead of being silently dropped.
 *
 * @param document - The document being compiled.
 * @param agentNode - The agent node whose `memory` zone to resolve.
 * @returns The wired memory nodes with their validated configs.
 * @throws {GraphExecutionError}
 *   {@link GRAPH_MASTRA_MEMORY_PROVIDER_UNKNOWN} when a wired
 *   `core.agent.memory` node declares an unknown or malformed memory provider.
 */
export function connectedMastraMemoryWiringOf(
  document: GraphWorkflowDocument,
  agentNode: GraphNodeInstance
): MastraAgentMemoryWiring[] {
  const nodes = document.nodes ?? [];
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const wiring: MastraAgentMemoryWiring[] = [];
  for (const edge of document.edges ?? []) {
    if (edge.type !== "connection") continue;
    const target = edge.target;
    const source = edge.source;
    if (target.scope !== "node" || target.nodeId !== agentNode.id) continue;
    if (target.port !== MASTRA_AGENT_ZONE.memory) continue;
    if (source.scope !== "node") continue;
    const sourceNode = byId.get(source.nodeId);
    if (!sourceNode) continue;
    const isProvider = sourceNode.kind === "core.agent.memory";
    const isSelector = sourceNode.kind === "core.agent.memorySelector";
    if (!isProvider && !isSelector) continue;
    const config = mastraMemoryConfigOf(sourceNode);
    if (!config) {
      throw new GraphExecutionError(
        `Memory provider node '${sourceNode.id}' wired to agent '${agentNode.id}' declares an unknown or malformed memory provider`,
        GRAPH_MASTRA_MEMORY_PROVIDER_UNKNOWN,
        { nodeId: sourceNode.id, provider: String(sourceNode.parameters?.["provider"]) }
      );
    }
    // A selector only contributes a static memory binding when it names a
    // persisted config; a decision-driven selector has no compile-time memory
    // to resolve, so it is left to its own step (legacy behaviour).
    if (isSelector && !config.memoryConfigId) continue;
    const embedding = connectedMastraMemoryEmbeddingOf(
      document,
      sourceNode,
      config
    );
    wiring.push({ node: sourceNode, config, ...(embedding ? { embedding } : {}) });
  }
  return wiring;
}
