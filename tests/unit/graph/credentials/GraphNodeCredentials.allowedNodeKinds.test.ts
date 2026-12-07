/**
 * @module as-graph/tests/unit/graph/credentials/GraphNodeCredentials.allowedNodeKinds
 * @summary SAA-2981 / P6-01 F-5 regression for node-kind restricted credentials.
 * @description Pins the central resolver enforcement that prevents a credential
 * restricted via `metadata.allowedNodeKinds` from being bound to a disallowed
 * (or undeterminable) executing node kind. The check must run before the secret
 * is retrieved/attached, must fail closed with
 * `GRAPH_CREDENTIAL_TYPE_MISMATCH`, and must not rely solely on the optional
 * credential-service `assertNodeAllowed` hook (a no-op service assertion must
 * not disable enforcement).
 */
import { describe, expect, it, jest } from "@jest/globals";
import { Context } from "@decaf-ts/core";
import {
  GraphNodeCredentialResolver,
  type GraphCredentialRecord,
  type GraphNodeCredentialServices,
} from "../../../../src/engine/credentials/GraphNodeCredentials";
import type { GraphCredentialReference } from "../../../../src/shared/graph";
import { buildNodeContext } from "../nodes/node-test-utils";

/** Stored credential id used across the restricted-kind cases. */
const CREDENTIAL_ID = "cred-2981";

/** A `github` credential reference as a resolved node would carry it. */
const GITHUB_REFERENCE: GraphCredentialReference = {
  credentialId: CREDENTIAL_ID,
  credentialType: "github",
};

/** Disallowed executing node kind from the finding. */
const DISALLOWED_KIND = "core.devops.github";

/** Allowed executing node kind for the restricted record. */
const ALLOWED_KIND = "core.io.jira";

/** Stored credential record restricted to the Jira node kind. */
function restrictedRecord(
  overrides: Partial<GraphCredentialRecord> = {}
): GraphCredentialRecord {
  return {
    id: CREDENTIAL_ID,
    name: "GitHub token",
    credentialType: "github",
    secretName: "github/token",
    provider: "model",
    enabled: true,
    metadata: { graph: true, allowedNodeKinds: [ALLOWED_KIND] },
    ...overrides,
  };
}

/** Stored credential record without a node-kind restriction. */
function unrestrictedRecord(): GraphCredentialRecord {
  return {
    id: CREDENTIAL_ID,
    name: "GitHub token",
    credentialType: "github",
    secretName: "github/token",
    provider: "model",
    enabled: true,
    metadata: { graph: true },
  };
}

interface HarnessOptions {
  record?: GraphCredentialRecord;
  includeAssertNodeAllowed?: boolean;
  assertNodeAllowed?: (...args: unknown[]) => Promise<unknown>;
}

/** Builds credential/secret service doubles with observable spies. */
function harness(options: HarnessOptions = {}) {
  const getCredential = jest.fn(async () => options.record ?? restrictedRecord());
  const markCredentialUsed = jest.fn(async () => undefined);
  const modelRetrieve = jest.fn(async () => "model-secret");
  const assertNodeAllowed = jest.fn(
    options.assertNodeAllowed ?? (async () => undefined)
  );

  const credentialService: GraphNodeCredentialServices["credentialService"] = {
    getCredential,
    markCredentialUsed,
    ...(options.includeAssertNodeAllowed === false
      ? {}
      : { assertNodeAllowed }),
  };

  const services: GraphNodeCredentialServices = {
    credentialService,
    modelSecretService: { provider: "model", retrieve: modelRetrieve },
  };

  return { services, getCredential, markCredentialUsed, modelRetrieve, assertNodeAllowed };
}

describe("GraphNodeCredentialResolver — allowedNodeKinds enforcement (SAA-2981 F-5)", () => {
  it("rejects a disallowed executing node kind before touching the secret", async () => {
    const { services, modelRetrieve, markCredentialUsed } = harness({
      includeAssertNodeAllowed: false,
    });
    const resolver = new GraphNodeCredentialResolver(services);
    const context = buildNodeContext(DISALLOWED_KIND);

    await expect(
      resolver.resolve(GITHUB_REFERENCE, "github", true, "GitHub", context)
    ).rejects.toMatchObject({
      graphCode: "GRAPH_CREDENTIAL_TYPE_MISMATCH",
      details: {
        credentialId: CREDENTIAL_ID,
        nodeKind: DISALLOWED_KIND,
        allowedNodeKinds: [ALLOWED_KIND],
      },
    });
    expect(modelRetrieve).not.toHaveBeenCalled();
    expect(markCredentialUsed).not.toHaveBeenCalled();
  });

  it("still binds a credential to an allowed executing node kind", async () => {
    const { services, modelRetrieve } = harness();
    const resolver = new GraphNodeCredentialResolver(services);
    const context = buildNodeContext(ALLOWED_KIND);

    await expect(
      resolver.resolve(GITHUB_REFERENCE, "github", true, "GitHub", context)
    ).resolves.toBe("model-secret");
    expect(modelRetrieve).toHaveBeenCalledTimes(1);
  });

  it("leaves an unrestricted credential usable under any node kind", async () => {
    const { services, modelRetrieve } = harness({
      record: unrestrictedRecord(),
      includeAssertNodeAllowed: false,
    });
    const resolver = new GraphNodeCredentialResolver(services);
    const context = buildNodeContext(DISALLOWED_KIND);

    await expect(
      resolver.resolve(GITHUB_REFERENCE, "github", true, "GitHub", context)
    ).resolves.toBe("model-secret");
    expect(modelRetrieve).toHaveBeenCalledTimes(1);
  });

  it("fails closed when the restricted credential has no determinable node kind", async () => {
    const { services, modelRetrieve, markCredentialUsed } = harness({
      includeAssertNodeAllowed: false,
    });
    const resolver = new GraphNodeCredentialResolver(services);

    await expect(
      resolver.resolve(GITHUB_REFERENCE, "github", true, "GitHub", new Context())
    ).rejects.toMatchObject({
      graphCode: "GRAPH_CREDENTIAL_TYPE_MISMATCH",
      details: {
        credentialId: CREDENTIAL_ID,
        allowedNodeKinds: [ALLOWED_KIND],
      },
    });
    expect(modelRetrieve).not.toHaveBeenCalled();
    expect(markCredentialUsed).not.toHaveBeenCalled();
  });

  it("rejects a disallowed kind even when the credential service assertion is a no-op", async () => {
    const { services, modelRetrieve } = harness();
    const resolver = new GraphNodeCredentialResolver(services);
    const context = buildNodeContext(DISALLOWED_KIND);

    await expect(
      resolver.resolve(GITHUB_REFERENCE, "github", true, "GitHub", context)
    ).rejects.toMatchObject({
      graphCode: "GRAPH_CREDENTIAL_TYPE_MISMATCH",
      details: { credentialId: CREDENTIAL_ID, nodeKind: DISALLOWED_KIND },
    });
    expect(modelRetrieve).not.toHaveBeenCalled();
  });

  it("delegates to the credential service assertion with the executing node kind", async () => {
    const { services, assertNodeAllowed } = harness();
    const resolver = new GraphNodeCredentialResolver(services);
    const context = buildNodeContext(ALLOWED_KIND);

    await expect(
      resolver.resolve(GITHUB_REFERENCE, "github", true, "GitHub", context)
    ).resolves.toBe("model-secret");
    expect(assertNodeAllowed).toHaveBeenCalledWith(
      CREDENTIAL_ID,
      ALLOWED_KIND,
      context
    );
  });
});
