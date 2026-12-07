/**
 * @module as-graph/engine/credentials/GraphNodeCredential
 * @summary Graph-aware credential model and service with usage scoping.
 * @description Extends the Decaf credential model with graph-specific metadata
 * (`graph`, `usage`, `allowedNodeKinds`) and a service that resolves the storage
 * provider per credential usage and enforces which node kinds may consume a
 * credential.
 */
import {
  Credential,
  CredentialProvider,
  CredentialService,
  type CreateCredentialInput,
  type CredentialServiceConfig,
  type CredentialSummary,
} from "@decaf-ts/integrations/namespaces";
import type { SecretServiceRegistry } from "@decaf-ts/integrations/secrets";
import { GraphExecutionError } from "../errors/GraphExecutionError";

/** Whether a credential is end-user supplied or infrastructure managed. */
export type GraphCredentialUsage = "user" | "infra";

/** Graph-specific metadata stored on a {@link GraphNodeCredential}. */
export interface GraphNodeCredentialMetadata extends Record<string, unknown> {
  /** Marks the credential as belonging to the graph credential registry. */
  graph?: boolean;
  /** Usage scope that selects the backing provider. */
  usage?: GraphCredentialUsage;
  /** Node kinds permitted to consume the credential; empty/omitted means all. */
  allowedNodeKinds?: string[];
}

/** Input accepted when creating a graph credential. */
export interface GraphNodeCredentialInput extends CreateCredentialInput {
  /** Usage scope that selects the backing provider; defaults to `user`. */
  usage?: GraphCredentialUsage;
  /** Node kinds permitted to consume the credential. */
  allowedNodeKinds?: string[];
}

/** Configuration for {@link GraphNodeCredentialService}. */
export interface GraphNodeCredentialServiceConfig extends CredentialServiceConfig {
  /** Secret-service backends available to external providers. */
  secretServices?: SecretServiceRegistry;
  /** Per-credential-type provider overrides. */
  providerOverrides?: Record<string, CredentialProvider>;
  /** Default provider for `user` credentials; defaults to `Model`. */
  userProvider?: CredentialProvider;
  /** Default provider for `infra` credentials; defaults to `Filesystem`. */
  infraProvider?: CredentialProvider;
}

/**
 * Credential model carrying graph usage scope and node-kind allow-lists.
 *
 * @example
 * ```typescript
 * const credential = GraphNodeCredential.from(existingCredential);
 * if (credential.usage === "infra") {
 *   console.log(credential.allowedNodeKinds);
 * }
 * ```
 */
export class GraphNodeCredential extends Credential {
  /** Graph-specific view over the underlying credential metadata. */
  get graphMetadata(): GraphNodeCredentialMetadata {
    return (this.metadata ?? {}) as GraphNodeCredentialMetadata;
  }

  /** Usage scope that selected the backing provider. */
  get usage(): GraphCredentialUsage | undefined {
    return this.graphMetadata.usage;
  }

  /** Node kinds permitted to consume the credential, if restricted. */
  get allowedNodeKinds(): string[] | undefined {
    return this.graphMetadata.allowedNodeKinds;
  }

  /**
   * Rehydrates a graph credential from a credential or credential summary.
   *
   * @param credential - The source credential or summary.
   * @returns A {@link GraphNodeCredential} carrying the same fields.
   */
  static from(credential: Credential | CredentialSummary): GraphNodeCredential {
    return Object.assign(new GraphNodeCredential(), credential);
  }
}

/**
 * Credential service that resolves graph providers and enforces node-kind
 * allow-lists.
 *
 * @example
 * ```typescript
 * const service = new GraphNodeCredentialService({ userProvider: CredentialProvider.Model });
 * const credential = await service.createGraphCredential({ credentialType: "apiKey", usage: "user" });
 * await service.assertNodeAllowed(credential.id, "core.io.http-request");
 * ```
 */
export class GraphNodeCredentialService extends CredentialService {
  private readonly providerOverrides?: Record<string, CredentialProvider>;
  private readonly userProvider: CredentialProvider;
  private readonly infraProvider: CredentialProvider;

  constructor(config: GraphNodeCredentialServiceConfig = {}) {
    super({
      ...config,
      model: config.model ?? GraphNodeCredential,
      allowExternalProviders: config.allowExternalProviders ?? true,
    });
    this.providerOverrides = config.providerOverrides;
    this.userProvider = config.userProvider ?? CredentialProvider.Model;
    this.infraProvider = config.infraProvider ?? CredentialProvider.Filesystem;
  }

  /**
   * Resolves the storage provider for a credential input.
   *
   * @param input - The credential input whose usage decides the default provider.
   * @returns The explicit, per-type override, or usage-default provider.
   */
  providerFor(input: GraphNodeCredentialInput): CredentialProvider {
    if (input.provider) return input.provider;
    const usage = input.usage ?? "user";
    const override = this.providerOverrides?.[input.credentialType];
    if (override) return override;
    return usage === "infra" ? this.infraProvider : this.userProvider;
  }

  /**
   * Creates a credential, stamping graph metadata and resolving its provider.
   *
   * @param input - The credential input; graph usage fields are honoured.
   * @param args - Additional arguments forwarded to the base service.
   * @returns The created credential.
   */
  override async createCredential(
    input: CreateCredentialInput,
    ...args: any[]
  ): Promise<Credential> {
    const graphInput = input as GraphNodeCredentialInput;
    const usage = graphInput.usage ?? "user";
    const provider = this.providerFor({ ...graphInput, usage });
    const metadata: GraphNodeCredentialMetadata = {
      ...(input.metadata ?? {}),
      graph: true,
      usage,
      ...(graphInput.allowedNodeKinds
        ? { allowedNodeKinds: graphInput.allowedNodeKinds }
        : {}),
    };
    return super.createCredential({ ...input, provider, metadata }, ...args);
  }

  /**
   * Creates a credential and returns it as a {@link GraphNodeCredential}.
   *
   * @param input - The graph credential input.
   * @param args - Additional arguments forwarded to the base service.
   * @returns The created graph credential.
   */
  async createGraphCredential(
    input: GraphNodeCredentialInput,
    ...args: any[]
  ): Promise<GraphNodeCredential> {
    const created = await this.createCredential(input, ...args);
    return GraphNodeCredential.from(created);
  }

  /**
   * Loads a credential by id as a {@link GraphNodeCredential}.
   *
   * @param credentialId - The credential id to load.
   * @param args - Additional arguments forwarded to the base service.
   * @returns The stored graph credential.
   */
  async getGraphCredential(
    credentialId: string,
    ...args: any[]
  ): Promise<GraphNodeCredential> {
    const credential = await this.getCredential(credentialId, ...args);
    return GraphNodeCredential.from(credential);
  }

  /**
   * Lists graph-scoped credentials for a tenant.
   *
   * @param tenantId - The tenant whose credentials are listed.
   * @param args - Additional arguments forwarded to the base service.
   * @returns Graph credentials only, excluding non-graph credentials.
   */
  async listGraphCredentials(
    tenantId: string,
    ...args: any[]
  ): Promise<GraphNodeCredential[]> {
    const credentials = await this.listCredentials(tenantId, ...args);
    return credentials
      .filter(
        (credential) =>
          (credential.metadata as GraphNodeCredentialMetadata | undefined)
            ?.graph === true
      )
      .map((credential) => GraphNodeCredential.from(credential));
  }

  /**
   * Asserts that a credential may be consumed by a node kind.
   *
   * @param credentialId - The credential to check.
   * @param nodeKind - The node kind requesting the credential.
   * @param args - Additional arguments forwarded to the base service.
   * @returns The credential when allowed.
   * @throws {GraphExecutionError} `GRAPH_CREDENTIAL_TYPE_MISMATCH` when the
   *   credential has an allow-list that excludes `nodeKind`.
   */
  async assertNodeAllowed(
    credentialId: string,
    nodeKind: string,
    ...args: any[]
  ): Promise<GraphNodeCredential> {
    const credential = await this.getGraphCredential(credentialId, ...args);
    const allowed = credential.allowedNodeKinds;
    if (allowed && allowed.length > 0 && !allowed.includes(nodeKind)) {
      throw new GraphExecutionError(
        `Credential '${credentialId}' is not allowed for node kind '${nodeKind}'`,
        "GRAPH_CREDENTIAL_TYPE_MISMATCH",
        { credentialId, nodeKind, allowedNodeKinds: allowed }
      );
    }
    return credential;
  }
}
