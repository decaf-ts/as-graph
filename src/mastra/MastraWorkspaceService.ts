/**
 * @module as-graph/mastra/MastraWorkspaceService
 * @summary Decaf facade over mastra's `Workspace`/`LocalSandbox` (P2-01 / report 05 §2.1).
 * @description Builds a live `@mastra/core` `Workspace` from a JSON-safe
 * {@link GraphWorkspaceConfig} and provides the default `resolveWorkspace`
 * resolver used when a `core.agent.workspace` node is wired onto an agent's
 * `workspace` port. Persistence (CRUD) is delegated to the engine-level
 * {@link GraphWorkspaceService}, so config rows live on the Decaf
 * adapter/repository layer while live Mastra instances are only ever created at
 * execution time.
 *
 * The built-in `local` filesystem and sandbox providers are materialized
 * directly. Any other provider id is an explicit host extension: it fails closed
 * unless a resolver is supplied, matching the wrapper module's
 * "fail closed on unbound extension points" rule.
 *
 * Every CRUD and resolution entry point takes the caller's derived
 * {@link GraphWorkspaceScope}. The scope is derived from the authenticated run
 * context (never from authored `metadata.owner`/`metadata.namespace`, which stay
 * descriptive only) and is enforced over persisted rows by
 * {@link GraphWorkspaceService}. A referenced persisted `workspaceId` in another
 * owner/namespace is rejected; on paths that do not yet thread the run principal
 * (the Mastra step adapter and the agent factory's default resolver) the scope is
 * empty, so a scoped persisted `workspaceId` fails closed pending the auth
 * workstream (P1-05).
 *
 * @mermaid
 * sequenceDiagram
 *   autonumber
 *   participant Node as AgentWorkspaceNode
 *   participant Svc as MastraWorkspaceService
 *   participant Persist as GraphWorkspaceService
 *   participant Mastra as "@mastra/core" Workspace
 *   Node->>Svc: resolveWorkspaceConfig(wiring, scope)
 *   activate Svc
 *   opt wiring references workspaceId
 *     Svc->>Persist: getWorkspaceConfig(workspaceId, scope)
 *     Persist-->>Svc: stored config (cross-scope → ForbiddenError)
 *     Svc->>Svc: mergeGraphWorkspaceConfig(stored, inline)
 *   end
 *   Svc-->>Node: normalized GraphWorkspaceConfig (JSON-safe)
 *   deactivate Svc
 *   Node-->>Node: emit resource = graphWorkspaceResourceDescriptorOf(config)
 *   Note over Node,Mastra: the agent runtime builds the live workspace at execution time
 *   Node->>Svc: resolveWorkspace(wiring, scope)
 *   activate Svc
 *   Svc->>Svc: buildWorkspace(config, { initialize: true })
 *   alt local provider
 *     Svc->>Mastra: new Workspace({ filesystem: LocalFilesystem, sandbox: LocalSandbox })
 *   else non-local provider without resolver
 *     Svc-->>Node: GraphExecutionError (GRAPH_MASTRA_AGENT_ZONE_UNSUPPORTED)
 *   end
 *   Mastra-->>Svc: initialized workspace
 *   Svc-->>Node: live workspace
 *   deactivate Svc
 */
import {
  LocalFilesystem,
  LocalSandbox,
  Workspace,
  getRecommendedIsolation,
  type WorkspaceConfig,
} from "@mastra/core/workspace";
import { Logging, type Logger } from "@decaf-ts/logging";
import { GraphExecutionError } from "../engine/errors/GraphExecutionError";
import type { GraphSecretServicePort } from "../engine/credentials/GraphNodeCredentials";
import {
  GRAPH_WORKSPACE_FILESYSTEM_PROVIDER_LOCAL,
  GRAPH_WORKSPACE_SANDBOX_PROVIDER_LOCAL,
  ensureGraphWorkspaceBasePath,
  graphWorkspaceConfigFromParameters,
  graphWorkspaceText,
  mergeGraphWorkspaceConfig,
  normalizeGraphWorkspaceConfig,
  type GraphWorkspaceConfig,
  type GraphWorkspaceFilesystemConfig,
  type GraphWorkspaceIsolation,
  type GraphWorkspaceSandboxConfig,
} from "../engine/workspaces/GraphWorkspaceConfig";
import {
  GraphWorkspaceService,
  type GraphWorkspaceServiceOptions,
} from "../engine/workspaces/GraphWorkspaceService";
import type { GraphWorkspaceModel } from "../engine/workspaces/GraphWorkspaceModel";
import type { GraphWorkspaceScope } from "../engine/workspaces/GraphWorkspaceScope";

/** The registered fail-closed code for a zone the factory cannot honour. */
const GRAPH_MASTRA_WORKSPACE_ZONE_UNSUPPORTED =
  "GRAPH_MASTRA_AGENT_ZONE_UNSUPPORTED";

/**
 * Minimal structural view of a node wired onto an agent zone: the id, kind, and
 * authored (JSON-safe) parameters. Matches `MastraAgentZoneNodeWiring` without
 * creating a module cycle with `MastraAgentZones`.
 */
export interface MastraWorkspaceWiring {
  nodeId: string;
  kind: string;
  parameters: Record<string, unknown>;
}

/** Options for building a live workspace. */
export interface MastraWorkspaceBuildOptions {
  /** Initialize the workspace (mastra `init()`) after construction. */
  initialize?: boolean;
}

/**
 * A live workspace plus its idempotent disposer.
 *
 * The disposer destroys the workspace exactly once, releasing its filesystem
 * mounts, sandbox directory, and any background processes. It is the lifecycle
 * contract returned to hosts that own workspace teardown (SAA-2672 F6).
 */
export interface MastraWorkspaceHandle {
  /** The initialized live workspace. */
  workspace: Workspace;
  /** Destroys the workspace once; safe to call more than once. */
  dispose: () => Promise<void>;
}

/** Options accepted by {@link MastraWorkspaceService}. */
export interface MastraWorkspaceServiceOptions
  extends GraphWorkspaceServiceOptions {
  /** Pre-built persistence service; takes precedence over repository/adapter. */
  workspaces?: GraphWorkspaceService;
  /** Resolver for host-provided, non-local filesystem providers. */
  filesystemResolver?: (
    config: GraphWorkspaceFilesystemConfig
  ) => unknown | Promise<unknown>;
  /** Resolver for host-provided, non-local sandbox providers. */
  sandboxResolver?: (
    config: GraphWorkspaceSandboxConfig
  ) => unknown | Promise<unknown>;
  /**
   * Secret service used to resolve `sandbox.envRefs` into environment values at
   * build time. The references (never the values) are what persist; without a
   * secret service a workspace that declares `envRefs` fails closed.
   */
  secretService?: GraphSecretServicePort;
  /**
   * Host-approved absolute path roots that may widen a contained filesystem
   * (`allowedPaths`/`workingDirectory`). Omitted means fail closed.
   */
  allowedPathAllowlist?: string[];
  /** Default for {@link MastraWorkspaceBuildOptions.initialize}. */
  initialize?: boolean;
  /**
   * Logger used for structured audit warnings (for example when sandbox
   * isolation defaults to `"none"`). Defaults to the module logger.
   */
  logger?: Logger;
}

/**
 * Decaf facade over mastra's workspace provider stack.
 *
 * The service has two independent capabilities:
 * 1. **Persistence** — CRUD of {@link GraphWorkspaceModel} rows through
 *    {@link GraphWorkspaceService} (only available when persistence is
 *    configured).
 * 2. **Resolution** — turning a JSON-safe config/wiring into an initialized
 *    live `Workspace` (always available for the built-in local providers).
 */
export class MastraWorkspaceService {
  private readonly workspaces: GraphWorkspaceService;
  private readonly filesystemResolver?: MastraWorkspaceServiceOptions["filesystemResolver"];
  private readonly sandboxResolver?: MastraWorkspaceServiceOptions["sandboxResolver"];
  private readonly secretService?: GraphSecretServicePort;
  private readonly allowedPathAllowlist?: string[];
  private readonly initializeByDefault: boolean;
  private readonly logger: Logger;
  private isolationNoneWarned = false;

  /**
   * Builds the facade.
   *
   * @param options - Persistence service/repository/adapter plus optional host
   *   provider resolvers, a secret service for env references, and a widening
   *   allowlist.
   */
  constructor(options: MastraWorkspaceServiceOptions = {}) {
    this.workspaces = options.workspaces ?? new GraphWorkspaceService(options);
    this.filesystemResolver = options.filesystemResolver;
    this.sandboxResolver = options.sandboxResolver;
    this.secretService = options.secretService;
    this.allowedPathAllowlist = options.allowedPathAllowlist;
    this.initializeByDefault = options.initialize ?? false;
    this.logger = options.logger ?? Logging.for("MastraWorkspaceService");
  }

  /** The persistence service backing CRUD (may be unconfigured). */
  get persistence(): GraphWorkspaceService {
    return this.workspaces;
  }

  /** Whether CRUD operations have a persistence backend configured. */
  get hasPersistence(): boolean {
    return this.workspaces.hasPersistence;
  }

  /**
   * Creates a persisted workspace row.
   *
   * @param input - The authored workspace configuration.
   * @returns The persisted row.
   */
  async createWorkspace(
    input: GraphWorkspaceConfig,
    scope?: GraphWorkspaceScope
  ): Promise<GraphWorkspaceModel> {
    return this.workspaces.createWorkspace(input, scope);
  }

  /**
   * Reads a persisted workspace row by id.
   *
   * @param id - The workspace id.
   * @param scope - The caller's derived owner/namespace scope.
   * @returns The persisted row.
   */
  async getWorkspace(
    id: string,
    scope?: GraphWorkspaceScope
  ): Promise<GraphWorkspaceModel> {
    return this.workspaces.getWorkspace(id, scope);
  }

  /**
   * Lists the persisted workspace rows visible to the caller's scope, ordered
   * by name.
   *
   * @param scope - The caller's derived owner/namespace scope.
   * @returns The visible persisted rows.
   */
  async listWorkspaces(
    scope?: GraphWorkspaceScope
  ): Promise<GraphWorkspaceModel[]> {
    return this.workspaces.listWorkspaces(scope);
  }

  /**
   * Applies a partial update to a persisted workspace row.
   *
   * @param id - The workspace id.
   * @param patch - The fields to update.
   * @param scope - The caller's derived owner/namespace scope.
   * @returns The updated row.
   */
  async updateWorkspace(
    id: string,
    patch: Partial<GraphWorkspaceConfig>,
    scope?: GraphWorkspaceScope
  ): Promise<GraphWorkspaceModel> {
    return this.workspaces.updateWorkspace(id, patch, scope);
  }

  /**
   * Deletes a persisted workspace row by id.
   *
   * @param id - The workspace id.
   * @param scope - The caller's derived owner/namespace scope.
   */
  async deleteWorkspace(
    id: string,
    scope?: GraphWorkspaceScope
  ): Promise<void> {
    return this.workspaces.deleteWorkspace(id, scope);
  }

  /**
   * Builds (and optionally initializes) a live mastra `Workspace`.
   *
   * @param config - The JSON-safe workspace configuration.
   * @param options - Initialization override.
   * @returns The live workspace.
   * @throws {GraphInputError} when the configuration is invalid.
   * @throws {GraphExecutionError} when a non-local provider has no resolver.
   */
  async buildWorkspace(
    config: GraphWorkspaceConfig,
    options: MastraWorkspaceBuildOptions = {}
  ): Promise<Workspace> {
    const normalized = normalizeGraphWorkspaceConfig(
      config,
      this.normalizeDefaults()
    );
    this.warnOnDefaultedNoIsolation(config, normalized);
    if (normalized.filesystem) {
      // F7: create the controlled root with restrictive permissions and reject
      // a planted tmp symlink before any provider resolves containment from it.
      await ensureGraphWorkspaceBasePath(normalized.filesystem.basePath);
    }
    const filesystem = normalized.filesystem
      ? await this.filesystemOf(normalized.filesystem, normalized.name)
      : undefined;
    const sandbox = normalized.sandbox
      ? await this.sandboxOf(normalized.sandbox, normalized.name)
      : undefined;
    const workspace = new Workspace({
      ...(normalized.id ? { id: normalized.id } : {}),
      name: normalized.name,
      ...(filesystem ? { filesystem } : {}),
      ...(sandbox ? { sandbox } : {}),
    } as WorkspaceConfig);
    if (options.initialize ?? this.initializeByDefault) {
      await workspace.init();
    }
    return workspace;
  }

  /**
   * Builds a live workspace together with its idempotent disposer.
   *
   * @param config - The JSON-safe workspace configuration.
   * @param options - Initialization override.
   * @returns The workspace handle; `dispose()` destroys the workspace once.
   */
  async buildWorkspaceHandle(
    config: GraphWorkspaceConfig,
    options: MastraWorkspaceBuildOptions = {}
  ): Promise<MastraWorkspaceHandle> {
    return this.workspaceHandleOf(await this.buildWorkspace(config, options));
  }

  /**
   * Resolves a wired node into a live workspace together with its disposer.
   *
   * This is the lifecycle-aware form of {@link resolveWorkspace}; callers own
   * the returned workspace and must invoke `dispose()` when the run teardown
   * completes.
   *
   * @param wiring - The node wired onto the agent's workspace port.
   * @returns The workspace handle.
   */
  async resolveWorkspaceHandle(
    wiring: MastraWorkspaceWiring,
    scope?: GraphWorkspaceScope
  ): Promise<MastraWorkspaceHandle> {
    return this.workspaceHandleOf(await this.resolveWorkspace(wiring, scope));
  }

  /**
   * Wraps a workspace in an idempotent disposer.
   *
   * @param workspace - The live workspace.
   * @returns The handle.
   */
  private workspaceHandleOf(workspace: Workspace): MastraWorkspaceHandle {
    let disposed = false;
    return {
      workspace,
      dispose: async () => {
        if (disposed) return;
        disposed = true;
        await this.destroyWorkspace(workspace);
      },
    };
  }

  /** Normalization defaults supplied by this runtime layer (best-available isolation). */
  private normalizeDefaults(): {
    isolation: GraphWorkspaceIsolation;
    allowedPathAllowlist?: string[];
  } {
    return {
      isolation: getRecommendedIsolation(),
      ...(this.allowedPathAllowlist
        ? { allowedPathAllowlist: this.allowedPathAllowlist }
        : {}),
    };
  }

  /**
   * Emits a one-time structured audit warning when a sandbox's isolation is
   * defaulted to `"none"` because no OS sandbox backend is available
   * (SAA-2675 R3).
   *
   * A host that explicitly authored `isolation: "none"` has made a visible
   * opt-out and is not warned; only the silent, host-dependent default is
   * surfaced so the residual risk of direct host execution stays observable.
   *
   * @param authored - The caller-supplied configuration, before normalization.
   * @param normalized - The normalized configuration about to be built.
   */
  private warnOnDefaultedNoIsolation(
    authored: GraphWorkspaceConfig,
    normalized: GraphWorkspaceConfig
  ): void {
    if (this.isolationNoneWarned) return;
    if (normalized.sandbox?.isolation !== "none") return;
    if (authored.sandbox?.isolation === "none") return;
    this.isolationNoneWarned = true;
    this.logger.warn(
      "[graph-workspace] sandbox isolation defaulted to 'none' (no OS sandbox backend such as bwrap/seatbelt is available); sandboxed commands run directly on the host. Set an explicit isolation or run on a host with a sandbox backend.",
      { workspace: normalized.name }
    );
  }

  /**
   * Resolves a wired `core.agent.workspace` node into an initialized live
   * `Workspace`.
   *
   * When the wiring references a persisted workspace (`workspaceId`), its stored
   * configuration is loaded and inline node fields override it. Without a
   * reference the inline configuration is used as-is.
   *
   * @param wiring - The node wired onto the agent's workspace port.
   * @param scope - The caller's derived owner/namespace scope; required to load
   *   a scoped persisted `workspaceId` (a cross-scope reference is rejected).
   * @returns The initialized live workspace.
   * @remarks
   * The default agent-factory resolver and the Mastra step adapter do not yet
   * thread the run principal, so they reach this path with an empty scope and a
   * scoped persisted `workspaceId` fails closed until the auth workstream
   * (P1-05) threads it through.
   * @throws {GraphInputError} when the referenced row does not exist / persistence is unconfigured.
   * @throws {ForbiddenError} when the referenced row is outside the caller's scope.
   */
  async resolveWorkspace(
    wiring: MastraWorkspaceWiring,
    scope?: GraphWorkspaceScope
  ): Promise<Workspace> {
    const config = await this.resolveWorkspaceConfig(wiring, scope);
    return this.buildWorkspace(config, { initialize: true });
  }

  /**
   * Resolves the effective, normalized workspace configuration for a wiring.
   *
   * Loads a referenced persisted row when `workspaceId` is set (requiring a
   * configured persistence backend), applies inline overrides, and validates the
   * result. This is the shared path both {@link resolveWorkspace} and the
   * workspace node's JSON-safe descriptor use, so the descriptor always matches
   * what the agent runtime builds.
   *
   * @param wiring - The node wired onto the agent's workspace port.
   * @param scope - The caller's derived owner/namespace scope; required to load
   *   a scoped persisted `workspaceId` (a cross-scope reference is rejected).
   * @returns The normalized workspace configuration.
   * @remarks
   * This is the shared configuration path for both {@link resolveWorkspace} and
   * the workspace node's descriptor. Callers that have not derived a run
   * principal pass an empty scope; a scoped persisted `workspaceId` then fails
   * closed pending P1-05.
   * @throws {ForbiddenError} when the referenced row is outside the caller's scope.
   */
  async resolveWorkspaceConfig(
    wiring: MastraWorkspaceWiring,
    scope?: GraphWorkspaceScope
  ): Promise<GraphWorkspaceConfig> {
    const config = await this.configFromWiring(wiring, scope);
    const normalized = normalizeGraphWorkspaceConfig(config, {
      ...this.normalizeDefaults(),
      name: wiring.nodeId,
    });
    // SAA-2675 R3-A: warn against the *authored* config here, before it is
    // normalized. The production resolver path normalizes first and then hands
    // the normalized config to buildWorkspace, so an un-normalized config is the
    // only point at which a host-defaulted "none" is still distinguishable from
    // an explicit opt-out.
    this.warnOnDefaultedNoIsolation(config, normalized);
    return normalized;
  }

  /**
   * Destroys a live workspace, releasing its providers. Safe to call once the
   * owning run (or resource host) is done with it.
   *
   * @param workspace - The live workspace to tear down.
   */
  async destroyWorkspace(workspace: Workspace | undefined): Promise<void> {
    if (workspace && typeof workspace.destroy === "function") {
      await workspace.destroy();
    }
  }

  /**
   * Materializes a filesystem provider from its configuration.
   *
   * @param config - The normalized filesystem configuration.
   * @param workspaceName - The workspace name, used for provider ids.
   * @returns The live filesystem provider.
   */
  private async filesystemOf(
    config: GraphWorkspaceFilesystemConfig,
    workspaceName: string
  ): Promise<unknown> {
    const provider =
      config.provider ?? GRAPH_WORKSPACE_FILESYSTEM_PROVIDER_LOCAL;
    if (provider === GRAPH_WORKSPACE_FILESYSTEM_PROVIDER_LOCAL) {
      return new LocalFilesystem({
        id: `graph-workspace-fs-${workspaceName}`,
        basePath: config.basePath,
        contained: config.contained !== false,
        ...(config.readOnly !== undefined ? { readOnly: config.readOnly } : {}),
        ...(config.allowedPaths ? { allowedPaths: config.allowedPaths } : {}),
      });
    }
    if (this.filesystemResolver) {
      return this.filesystemResolver(config);
    }
    throw new GraphExecutionError(
      `Graph workspace filesystem provider '${provider}' is not bound; supply a filesystemResolver`,
      GRAPH_MASTRA_WORKSPACE_ZONE_UNSUPPORTED,
      { provider, workspaceName }
    );
  }

  /**
   * Materializes a sandbox provider from its configuration.
   *
   * @param config - The normalized sandbox configuration.
   * @param workspaceName - The workspace name, used for provider ids.
   * @returns The live sandbox provider.
   */
  private async sandboxOf(
    config: GraphWorkspaceSandboxConfig,
    workspaceName: string
  ): Promise<unknown> {
    const provider = config.provider ?? GRAPH_WORKSPACE_SANDBOX_PROVIDER_LOCAL;
    if (provider === GRAPH_WORKSPACE_SANDBOX_PROVIDER_LOCAL) {
      const env = await this.resolveEnvRefs(config.envRefs);
      return new LocalSandbox({
        id: `graph-workspace-sandbox-${workspaceName}`,
        ...(config.workingDirectory
          ? { workingDirectory: config.workingDirectory }
          : {}),
        ...(config.isolation ? { isolation: config.isolation } : {}),
        ...(config.timeoutMs !== undefined
          ? { timeout: config.timeoutMs }
          : {}),
        ...(env ? { env } : {}),
      });
    }
    if (this.sandboxResolver) {
      return this.sandboxResolver(config);
    }
    throw new GraphExecutionError(
      `Graph workspace sandbox provider '${provider}' is not bound; supply a sandboxResolver`,
      GRAPH_MASTRA_WORKSPACE_ZONE_UNSUPPORTED,
      { provider, workspaceName }
    );
  }

  /**
   * Resolves the sandbox's secret references into environment values.
   *
   * Values are produced only at build time and are handed straight to the live
   * `LocalSandbox`; they never touch the persisted config or the descriptor.
   * A workspace that declares references without a bound secret service fails
   * closed, and a failed lookup maps to the registered credential-service
   * unavailable code.
   *
   * @param envRefs - The environment variable name → secret reference map.
   * @returns The resolved environment, or `undefined` when no references exist.
   * @throws {GraphExecutionError} when no secret service is bound or a reference
   *   cannot be resolved.
   */
  private async resolveEnvRefs(
    envRefs: GraphWorkspaceSandboxConfig["envRefs"]
  ): Promise<Record<string, string> | undefined> {
    if (!envRefs) return undefined;
    const entries = Object.entries(envRefs);
    if (!entries.length) return undefined;
    if (!this.secretService) {
      throw new GraphExecutionError(
        "Graph workspace sandbox declares secret env references but no secret service is bound; supply a secretService",
        "GRAPH_CREDENTIAL_SERVICE_UNAVAILABLE",
        { envKeys: entries.map(([key]) => key) }
      );
    }
    const env: Record<string, string> = {};
    for (const [key, reference] of entries) {
      let payload: unknown;
      try {
        payload = await this.secretService.retrieve(reference);
      } catch (error) {
        // SAA-2675 R4: never propagate the provider's raw error text — a
        // provider whose message embeds the secret would leak it into error
        // details/logs. Retain only the env key and a non-secret provider code.
        const rawCode =
          error && typeof error === "object"
            ? (error as { code?: unknown }).code
            : undefined;
        // SAA-2675 R4-A: a provider controls `code` too, so only forward it when
        // it is a known, non-secret symbolic provider code. Any other value — a
        // value-bearing string, a short alphanumeric token, or a hex run — is
        // dropped rather than risk leaking mirrored secret material.
        const providerCode = graphWorkspaceSafeProviderCode(rawCode);
        throw new GraphExecutionError(
          `Graph workspace sandbox secret for env '${key}' could not be resolved`,
          "GRAPH_CREDENTIAL_SERVICE_UNAVAILABLE",
          {
            envKey: key,
            ...(providerCode !== undefined ? { providerCode } : {}),
          }
        );
      }
      env[key] = graphWorkspaceSecretText(payload);
    }
    return env;
  }

  /**
   * Reads the effective workspace configuration for a wiring.
   *
   * @param wiring - The wired workspace node.
   * @param scope - The caller's derived owner/namespace scope. A referenced
   *   `workspaceId` is loaded through the scope-enforcing service, so a
   *   cross-scope reference is rejected (SAA-2676 F2).
   * @returns The merged configuration.
   * @remarks
   * An empty `scope` is the fail-closed case for paths that do not yet thread
   * the run principal: a referenced row that carries an owner or namespace is
   * denied (SAA-2676 F2 / P1-05).
   * @throws {ForbiddenError} when the referenced row is outside the caller's scope.
   */
  private async configFromWiring(
    wiring: MastraWorkspaceWiring,
    scope?: GraphWorkspaceScope
  ): Promise<GraphWorkspaceConfig> {
    const parameters = wiring.parameters ?? {};
    const inline = graphWorkspaceConfigFromParameters(
      parameters,
      wiring.nodeId
    );
    const workspaceId =
      graphWorkspaceText(parameters["workspaceId"]) ??
      graphWorkspaceText(parameters["workspace_id"]);
    if (!workspaceId) return inline;
    const stored = await this.workspaces.getWorkspaceConfig(workspaceId, scope);
    return mergeGraphWorkspaceConfig(stored, inline);
  }
}

/**
 * Symbolic secret-provider error codes that are safe to surface on a
 * {@link GraphExecutionError}'s `details` in place of the raw provider messages
 * (SAA-2675 R4-A). These are fixed, low-entropy vocabulary words from common
 * secret backends; they carry no secret material.
 */
const GRAPH_WORKSPACE_SAFE_PROVIDER_CODES: ReadonlySet<string> = new Set([
  // HashiCorp Vault
  "EVAULT",
  // AWS Secrets Manager / KMS / STS
  "AccessDenied",
  "AccessDeniedException",
  "ResourceNotFoundException",
  "UnrecognizedClientException",
  "InvalidRequestException",
  "ThrottlingException",
  "ExpiredToken",
  "ExpiredTokenException",
  "IncompleteSignature",
  "InvalidClientTokenId",
  "RequestExpired",
  "ValidationException",
  // Azure Key Vault
  "Forbidden",
  "Unauthorized",
  "NotFound",
  "SecretNotFound",
  "KeyNotFound",
  "BadParameter",
  "Throttled",
  "ServiceUnavailable",
  // GCP Secret Manager
  "PERMISSION_DENIED",
  "NOT_FOUND",
  "UNAUTHENTICATED",
  "INVALID_ARGUMENT",
  "RESOURCE_EXHAUSTED",
  "INTERNAL",
  "UNAVAILABLE",
  // generic
  "Unavailable",
  "InternalError",
]);

/**
 * Narrows a provider-supplied error `code` to a known, non-secret symbolic
 * provider code safe to put on an error's `details` (SAA-2675 R4-A / R4-A
 * residual).
 *
 * A secret provider controls both the error message and its `code`, so a value-
 * bearing code must never be forwarded. Matching only the fixed
 * {@link GRAPH_WORKSPACE_SAFE_PROVIDER_CODES} vocabulary means a provider that
 * mirrors a secret into `code` — a short alphanumeric token, a hex run, an API
 * key — cannot leak it through error details; an unrecognized code is dropped
 * (`envKey` is retained for diagnosis).
 *
 * @param rawCode - The provider error's `code` field, of unknown type.
 * @returns The code when it is a known symbolic provider code, otherwise `undefined`.
 */
function graphWorkspaceSafeProviderCode(rawCode: unknown): string | undefined {
  if (typeof rawCode !== "string") {
    return undefined;
  }
  return GRAPH_WORKSPACE_SAFE_PROVIDER_CODES.has(rawCode)
    ? rawCode
    : undefined;
}

/** Coerces a resolved secret payload into the string env value mastra accepts. */
function graphWorkspaceSecretText(payload: unknown): string {
  if (typeof payload === "string") return payload;
  if (payload instanceof Uint8Array) return new TextDecoder().decode(payload);
  if (payload === undefined || payload === null) return "";
  if (typeof payload === "object") return JSON.stringify(payload);
  return String(payload);
}

let defaultService: MastraWorkspaceService | undefined;

/**
 * Returns the lazily-created default workspace service (no persistence, built-in
 * local providers only).
 *
 * @returns The shared default service.
 */
export function defaultMastraWorkspaceService(): MastraWorkspaceService {
  defaultService ??= new MastraWorkspaceService();
  return defaultService;
}

/**
 * The default `resolveWorkspace` resolver: builds an initialized live workspace
 * from the wired `core.agent.workspace` node using
 * {@link defaultMastraWorkspaceService}.
 *
 * @param wiring - The node wired onto the agent's workspace port.
 * @param scope - The caller's derived owner/namespace scope; required to load
 *   a scoped persisted `workspaceId`.
 * @returns The initialized live workspace.
 * @remarks
 * The agent factory invokes this without a scope today; hosting a referenced
 * scoped persisted `workspaceId` therefore fails closed until P1-05 threads the
 * run principal into the factory resolver.
 */
export async function defaultMastraWorkspaceResolver(
  wiring: MastraWorkspaceWiring,
  scope?: GraphWorkspaceScope
): Promise<Workspace> {
  return defaultMastraWorkspaceService().resolveWorkspace(wiring, scope);
}

/**
 * The lifecycle-aware default resolver: builds an initialized live workspace
 * and returns it with an idempotent disposer so the owning run can destroy it
 * on teardown (SAA-2672 F6).
 *
 * @param wiring - The node wired onto the agent's workspace port.
 * @param scope - The caller's derived owner/namespace scope.
 * @returns The workspace handle.
 */
export async function defaultMastraWorkspaceResolverHandle(
  wiring: MastraWorkspaceWiring,
  scope?: GraphWorkspaceScope
): Promise<MastraWorkspaceHandle> {
  return defaultMastraWorkspaceService().resolveWorkspaceHandle(wiring, scope);
}
