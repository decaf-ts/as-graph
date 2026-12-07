/**
 * @module as-graph/tests/unit/graph/credentials/GraphNodeCredentials.providers
 * @summary Unit coverage for provider-registry routing in the node credential resolver.
 * @description Verifies the resolver routes through a host-provided
 * {@link SecretServiceRegistry} when it knows the provider, still falls back to
 * the model/filesystem secret services, honors a default provider, and fails
 * closed with `GRAPH_CREDENTIAL_PROVIDER_UNSUPPORTED` for unknown providers.
 */
import { describe, expect, it, jest } from "@jest/globals";
import {
  GraphNodeCredentialResolver,
  type GraphCredentialRecord,
  type GraphNodeCredentialServices,
  type GraphSecretServicePort,
  type GraphSecretServiceRegistryPort,
} from "../../../../src/engine/credentials/GraphNodeCredentials";
import type { GraphCredentialReference } from "../../../../src/shared/graph";

const CREDENTIAL_ID = "cred-provider";
const REFERENCE: GraphCredentialReference = {
  credentialId: CREDENTIAL_ID,
  credentialType: "github",
};

function record(
  overrides: Partial<GraphCredentialRecord> = {}
): GraphCredentialRecord {
  return {
    id: CREDENTIAL_ID,
    name: "GitHub token",
    credentialType: "github",
    secretName: "github-token",
    provider: "model",
    enabled: true,
    ...overrides,
  };
}

interface HarnessOptions {
  provider?: string;
  registryProviders?: string[];
  registryPayload?: unknown;
  defaultProvider?: string;
  includeFs?: boolean;
}

function harness(options: HarnessOptions = {}) {
  const getCredential = jest.fn(
    async () => record({ provider: options.provider ?? "model" })
  );
  const markCredentialUsed = jest.fn(async () => undefined);
  const modelRetrieve = jest.fn(async () => "model-secret");
  const fsRetrieve = jest.fn(async () => "fs-secret");

  const registryRetrieve = jest.fn(
    async () => options.registryPayload ?? "registry-secret"
  );
  const registryService: GraphSecretServicePort = {
    provider: "registry",
    retrieve: registryRetrieve,
  };
  const known = new Set(options.registryProviders ?? []);
  const registry: GraphSecretServiceRegistryPort = {
    has: jest.fn((provider: string) => known.has(provider)),
    resolve: jest.fn(async () => registryService),
  };

  const services: GraphNodeCredentialServices = {
    credentialService: { getCredential, markCredentialUsed },
    modelSecretService: { provider: "model", retrieve: modelRetrieve },
    ...(options.includeFs === false
      ? {}
      : { fsSecretService: { provider: "filesystem", retrieve: fsRetrieve } }),
    secretServices: registry,
    ...(options.defaultProvider
      ? { defaultProvider: options.defaultProvider }
      : {}),
  };

  return {
    resolver: new GraphNodeCredentialResolver(services),
    getCredential,
    markCredentialUsed,
    modelRetrieve,
    fsRetrieve,
    registryRetrieve,
    registry,
  };
}

async function graphCodeOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    return (error as { graphCode?: string }).graphCode ?? "<missing-code>";
  }
  throw new Error("expected the credential resolution to fail closed");
}

describe("GraphNodeCredentialResolver — registry routing", () => {
  it("routes an AWS credential through the registry", async () => {
    const { resolver, registry, registryRetrieve, modelRetrieve, fsRetrieve } =
      harness({
        provider: "aws-secrets-manager",
        registryProviders: ["aws-secrets-manager"],
        registryPayload: "aws-secret",
      });

    await expect(
      resolver.resolve(REFERENCE, "github", true, "GitHub")
    ).resolves.toBe("aws-secret");

    expect(registry.has).toHaveBeenCalledWith("aws-secrets-manager");
    expect(registry.resolve).toHaveBeenCalledWith("aws-secrets-manager");
    expect(registryRetrieve).toHaveBeenCalledWith("github-token", {}, undefined);
    expect(modelRetrieve).not.toHaveBeenCalled();
    expect(fsRetrieve).not.toHaveBeenCalled();
  });

  it("fails GRAPH_CREDENTIAL_PROVIDER_UNSUPPORTED for an unregistered provider", async () => {
    const { resolver, modelRetrieve, fsRetrieve, registryRetrieve } = harness({
      provider: "aws-secrets-manager",
      registryProviders: [],
    });

    await expect(
      graphCodeOf(resolver.resolve(REFERENCE, "github", true, "GitHub"))
    ).resolves.toBe("GRAPH_CREDENTIAL_PROVIDER_UNSUPPORTED");
    expect(modelRetrieve).not.toHaveBeenCalled();
    expect(fsRetrieve).not.toHaveBeenCalled();
    expect(registryRetrieve).not.toHaveBeenCalled();
  });

  it("falls back to the model secret service when the registry lacks model", async () => {
    const { resolver, modelRetrieve } = harness({
      provider: "model",
      registryProviders: ["aws-secrets-manager"],
    });

    await expect(
      resolver.resolve(REFERENCE, "github", true, "GitHub")
    ).resolves.toBe("model-secret");
    expect(modelRetrieve).toHaveBeenCalledTimes(1);
  });

  it("falls back to the filesystem secret service when the registry lacks filesystem", async () => {
    const { resolver, fsRetrieve } = harness({
      provider: "filesystem",
      registryProviders: ["aws-secrets-manager"],
    });

    await expect(
      resolver.resolve(REFERENCE, "github", true, "GitHub")
    ).resolves.toBe("fs-secret");
    expect(fsRetrieve).toHaveBeenCalledTimes(1);
  });

  it("uses the configured default provider when the record has none", async () => {
    const getCredential = jest.fn(async () => {
      const { provider, ...rest } = record();
      void provider;
      return rest as GraphCredentialRecord;
    });
    const registryRetrieve = jest.fn(async () => "default-provider-secret");
    const registry: GraphSecretServiceRegistryPort = {
      has: jest.fn(() => true),
      resolve: jest.fn(async () => ({
        provider: "aws-secrets-manager",
        retrieve: registryRetrieve,
      })),
    };
    const resolver = new GraphNodeCredentialResolver({
      credentialService: { getCredential },
      modelSecretService: { provider: "model", retrieve: jest.fn() },
      secretServices: registry,
      defaultProvider: "aws-secrets-manager",
    });

    await expect(
      resolver.resolve(REFERENCE, "github", true, "GitHub")
    ).resolves.toBe("default-provider-secret");
    expect(registry.has).toHaveBeenCalledWith("aws-secrets-manager");
  });

  it("fails closed when a configured default provider is unknown", async () => {
    const getCredential = jest.fn(async () => {
      const { provider, ...rest } = record();
      void provider;
      return rest as GraphCredentialRecord;
    });
    const resolver = new GraphNodeCredentialResolver({
      credentialService: { getCredential },
      modelSecretService: { provider: "model", retrieve: jest.fn() },
      secretServices: {
        has: jest.fn(() => false),
        resolve: jest.fn(),
      },
      defaultProvider: "aws-secrets-manager",
    });

    await expect(
      graphCodeOf(resolver.resolve(REFERENCE, "github", true, "GitHub"))
    ).resolves.toBe("GRAPH_CREDENTIAL_PROVIDER_UNSUPPORTED");
  });
});
