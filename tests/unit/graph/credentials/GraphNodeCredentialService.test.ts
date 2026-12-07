/**
 * @module as-graph/tests/unit/graph/credentials/GraphNodeCredentialService
 * @summary Unit coverage for the graph node credential model/service.
 * @description Verifies graph credential CRUD, provider defaults/overrides,
 * graph metadata (usage/allowed node kinds), tenant/orgUnit/owner scoping, graph
 * filtering and the fail-closed node-kind assertion.
 */
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from "@jest/globals";
import { NotFoundError } from "@decaf-ts/db-decorators";
import {
  Credential,
  CredentialProvider,
} from "@decaf-ts/integrations/namespaces";
import { SecretServiceRegistry } from "@decaf-ts/integrations/secrets";
import {
  GraphNodeCredential,
  GraphNodeCredentialService,
} from "../../../../src/engine/credentials/GraphNodeCredential";

interface StoreCall {
  name: string;
  value: unknown;
  options: any;
}

class FakeSecretStore {
  readonly calls: StoreCall[] = [];

  constructor(readonly provider: string) {}

  async store(name: string, value: unknown, options: any = {}) {
    this.calls.push({ name, value, options });
    return { provider: this.provider as any, name };
  }

  async rotate(name: string, value: unknown, options: any = {}) {
    this.calls.push({ name, value, options });
    return { provider: this.provider as any, name };
  }

  async delete(): Promise<void> {}

  async exists(): Promise<boolean> {
    return false;
  }
}

const noopLogger = {
  for() {
    return this;
  },
  verbose() {},
  info() {},
  warn() {},
  error() {},
  debug() {},
  action() {},
};

class FakeCredentialRepository {
  readonly rows = new Map<string, Credential>();
  private sequence = 0;

  readonly class = Credential;
  readonly _overrides = {};
  readonly _adapter = {
    logCtx: (args: unknown[]) => {
      const ctxArgs = args.filter((arg) => typeof arg !== "undefined");
      return {
        log: noopLogger,
        ctxArgs,
        for: () => ({ log: noopLogger, ctxArgs }),
      };
    },
  };

  seed(row: Credential): Credential {
    this.rows.set(row.id, row);
    return row;
  }

  async create(model: Partial<Credential>): Promise<Credential> {
    const row = Object.assign({}, model, {
      id: (model as Credential).id ?? `credential-${++this.sequence}`,
    }) as Credential;
    this.rows.set(row.id, row);
    return row;
  }

  async read(id: string): Promise<Credential> {
    const row = this.rows.get(id);
    if (!row) throw new NotFoundError(`Credential ${id} not found`);
    return row;
  }

  async update(model: Credential): Promise<Credential> {
    this.rows.set(model.id, model);
    return model;
  }

  async delete(id: string): Promise<Credential> {
    const row = this.rows.get(id);
    if (!row) throw new NotFoundError(`Credential ${id} not found`);
    this.rows.delete(id);
    return row;
  }

  select(): { execute: () => Promise<Credential[]> } {
    return { execute: async () => Array.from(this.rows.values()) };
  }
}

function harness(providerOverrides?: Record<string, CredentialProvider>) {
  const modelStore = new FakeSecretStore("model");
  const fsStore = new FakeSecretStore("filesystem");
  const registry = new SecretServiceRegistry()
    .register(modelStore as any)
    .register(fsStore as any);
  const repository = new FakeCredentialRepository();
  const service = new GraphNodeCredentialService({
    secretService: modelStore as any,
    repository: repository as any,
    secretServices: registry,
    providerOverrides,
  });
  return { service, repository, modelStore, fsStore };
}

describe("GraphNodeCredentialService", () => {
  let harnessed: ReturnType<typeof harness>;

  beforeEach(() => {
    harnessed = harness();
  });

  afterEach(() => {
    harnessed.repository.rows.clear();
  });

  it("creates a user credential through the model secret service", async () => {
    const created = await harnessed.service.createGraphCredential({
      tenantId: "tenant-1",
      orgUnitId: "org-1",
      ownerPrincipalId: "principal-1",
      name: "graph-token",
      credentialType: "api-token",
      secret: "s3cr3t",
      allowedNodeKinds: ["core.devops.github", "core.io.jira"],
    });

    expect(created).toBeInstanceOf(GraphNodeCredential);
    expect(created).toMatchObject({
      tenant: "tenant-1",
      orgUnit: "org-1",
      owner: "principal-1",
      provider: CredentialProvider.Model,
    });
    expect(created.metadata).toMatchObject({
      graph: true,
      usage: "user",
      allowedNodeKinds: ["core.devops.github", "core.io.jira"],
    });
    expect(harnessed.modelStore.calls).toHaveLength(1);
    expect(harnessed.modelStore.calls[0].options.aad).toBe(
      "credential:tenant-1:api-token:graph-token"
    );
  });

  it("creates an infra credential through the filesystem secret service", async () => {
    const created = await harnessed.service.createGraphCredential({
      tenantId: "tenant-1",
      name: "db-infra",
      credentialType: "database",
      secret: { user: "svc", password: "s3cr3t" },
      usage: "infra",
    });

    expect(created.provider).toBe(CredentialProvider.Filesystem);
    expect(created.metadata).toMatchObject({ graph: true, usage: "infra" });
    expect(harnessed.modelStore.calls).toHaveLength(0);
    expect(harnessed.fsStore.calls).toHaveLength(1);
  });

  it("resolves provider defaults, per-type overrides and explicit providers", () => {
    const overridden = harness({
      database: CredentialProvider.AwsSecretsManager,
    }).service;
    const input = {
      tenantId: "tenant-1",
      name: "credential",
      credentialType: "api-token",
      secret: "value",
    };

    expect(harnessed.service.providerFor({ ...input, usage: "user" })).toBe(
      CredentialProvider.Model
    );
    expect(harnessed.service.providerFor({ ...input, usage: "infra" })).toBe(
      CredentialProvider.Filesystem
    );
    expect(overridden.providerFor({ ...input, usage: "user" })).toBe(
      CredentialProvider.Model
    );
    expect(
      overridden.providerFor({
        ...input,
        credentialType: "database",
        usage: "user",
      })
    ).toBe(CredentialProvider.AwsSecretsManager);
    expect(
      harnessed.service.providerFor({
        ...input,
        provider: CredentialProvider.Kubernetes,
      })
    ).toBe(CredentialProvider.Kubernetes);
  });

  it("reads graph metadata through the typed credential", async () => {
    const created = await harnessed.service.createGraphCredential({
      tenantId: "tenant-1",
      name: "typed",
      credentialType: "api-token",
      secret: "value",
      usage: "user",
      allowedNodeKinds: ["core.io.jira"],
    });

    const read = await harnessed.service.getGraphCredential(created.id);
    expect(read).toBeInstanceOf(GraphNodeCredential);
    expect(read.usage).toBe("user");
    expect(read.allowedNodeKinds).toEqual(["core.io.jira"]);
  });

  it("lists only graph credentials", async () => {
    await harnessed.service.createGraphCredential({
      tenantId: "tenant-1",
      name: "graph-one",
      credentialType: "api-token",
      secret: "value",
    });
    harnessed.repository.seed(
      Object.assign(new Credential(), {
        id: "plain-row",
        tenant: "tenant-1",
        name: "plain",
        credentialType: "api-token",
        secretName: "plain-secret",
        provider: CredentialProvider.Model,
        enabled: true,
        metadata: { graph: false },
      })
    );

    const listed = await harnessed.service.listGraphCredentials("tenant-1");
    expect(listed).toHaveLength(1);
    expect(listed[0]).toBeInstanceOf(GraphNodeCredential);
    expect(listed[0].name).toBe("graph-one");
  });

  it("lists only the requested tenant's graph credentials", async () => {
    await harnessed.service.createGraphCredential({
      tenantId: "tenant-1",
      name: "tenant-one-graph",
      credentialType: "api-token",
      secret: "value-one",
    });
    await harnessed.service.createGraphCredential({
      tenantId: "tenant-2",
      name: "tenant-two-graph",
      credentialType: "api-token",
      secret: "value-two",
    });

    const listedOne = await harnessed.service.listGraphCredentials("tenant-1");
    const listedTwo = await harnessed.service.listGraphCredentials("tenant-2");

    expect(listedOne.map((credential) => credential.name)).toEqual([
      "tenant-one-graph",
    ]);
    expect(listedTwo.map((credential) => credential.name)).toEqual([
      "tenant-two-graph",
    ]);
    expect(
      listedOne.every(
        (credential) =>
          (credential as { tenantId?: string }).tenantId === "tenant-1"
      )
    ).toBe(true);
    expect(
      listedTwo.every(
        (credential) =>
          (credential as { tenantId?: string }).tenantId === "tenant-2"
      )
    ).toBe(true);
  });

  it("allows a node kind when the credential does not restrict kinds", async () => {
    const created = await harnessed.service.createGraphCredential({
      tenantId: "tenant-1",
      name: "unrestricted",
      credentialType: "api-token",
      secret: "value",
    });

    await expect(
      harnessed.service.assertNodeAllowed(created.id, "core.io.jira")
    ).resolves.toBeInstanceOf(GraphNodeCredential);
  });

  it("allows an explicitly permitted node kind", async () => {
    const created = await harnessed.service.createGraphCredential({
      tenantId: "tenant-1",
      name: "restricted",
      credentialType: "api-token",
      secret: "value",
      allowedNodeKinds: ["core.io.jira", "core.devops.github"],
    });

    await expect(
      harnessed.service.assertNodeAllowed(created.id, "core.io.jira")
    ).resolves.toBeInstanceOf(GraphNodeCredential);
  });

  it("denies a node kind outside the allow-list", async () => {
    const created = await harnessed.service.createGraphCredential({
      tenantId: "tenant-1",
      name: "restricted",
      credentialType: "api-token",
      secret: "value",
      allowedNodeKinds: ["core.io.jira"],
    });

    const failure = await harnessed.service
      .assertNodeAllowed(created.id, "core.devops.github")
      .catch((error) => error);

    expect(failure).toMatchObject({
      graphCode: "GRAPH_CREDENTIAL_TYPE_MISMATCH",
      details: {
        credentialId: created.id,
        nodeKind: "core.devops.github",
        allowedNodeKinds: ["core.io.jira"],
      },
    });
  });

  it("fails a missing credential as not found", async () => {
    await expect(
      harnessed.service.getGraphCredential("missing")
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});
