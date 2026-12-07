/**
 * @module as-graph/tests/unit/graph/nodes/TotpNode
 * @summary P4-04 unit coverage for the `core.devops.totp` node: the
 * generate/verify/secret operations over a resolved `totp` credential, typed
 * error mapping, and the rule that the shared secret is never accepted inline.
 * @description Drives the production instantiation/execution contract through
 * `runNode` with the in-memory ctx-bound credential registry. The node's real
 * `TotpService` (from `@decaf-ts/integrations/devops/totp`) is used to mint the
 * tokens it then verifies, so the test exercises interoperable codes rather than
 * fixed values.
 */
import { describe, it, expect, afterEach } from "@jest/globals";
import {
  TotpService,
  base32Encode,
} from "@decaf-ts/integrations/devops/totp";

import { TotpNode } from "../../../../src/node/devops/totp/node";
import {
  clearCredentials,
  credential,
  runNode,
  setCredential,
} from "../../../integration/graph/nodes/real-service-support";

const KIND = "core.devops.totp";
const SECRET = base32Encode(Buffer.from("12345678901234567890", "ascii"));

let counter = 0;
const registered: string[] = [];

/** Registers a test credential and remembers it for cleanup. */
function totpCredential(secret: unknown): { id: string; ref: ReturnType<typeof credential> } {
  counter += 1;
  const id = `it-totp-${counter}`;
  setCredential(id, secret as never, { credentialType: "totp" });
  registered.push(id);
  return { id, ref: credential(id, "totp") };
}

afterEach(() => {
  clearCredentials(...registered.splice(0));
});

describe("core.devops.totp generate", () => {
  it("generates a verifiable code from the resolved totp credential", async () => {
    const { ref } = totpCredential(SECRET);
    const output = await runNode(
      TotpNode,
      KIND,
      { operation: "generate", digits: 8, period: 30, algorithm: "SHA1" },
      {},
      ref
    );

    expect(typeof output.token).toBe("string");
    expect(output.token).toMatch(/^\d{8}$/);
    expect(output.result).toBe(output.token);
    expect(output.period).toBe(30);
    expect(output.remaining).toBeGreaterThanOrEqual(0);
    expect(output.remaining).toBeLessThanOrEqual(30);

    expect(
      new TotpService().verify(
        output.token as string,
        { secret: SECRET, digits: 8, period: 30, algorithm: "SHA1" }
      )
    ).toBe(true);
  });

  it("honours the configured algorithm (SHA-512)", async () => {
    const { ref } = totpCredential(SECRET);
    const output = await runNode(
      TotpNode,
      KIND,
      { operation: "generate", digits: 8, algorithm: "SHA512" },
      {},
      ref
    );
    expect(
      new TotpService().verify(
        output.token as string,
        { secret: SECRET, digits: 8, algorithm: "SHA512" }
      )
    ).toBe(true);
  });
});

describe("core.devops.totp verify", () => {
  it("verifies a token supplied on the token parameter", async () => {
    const { ref } = totpCredential(SECRET);
    const token = new TotpService().generate({ secret: SECRET, digits: 6 });
    const output = await runNode(
      TotpNode,
      KIND,
      { operation: "verify", digits: 6, token },
      {},
      ref
    );
    expect(output.valid).toBe(true);
    expect(output.result).toBe(true);
  });

  it("falls back to the value input for the token", async () => {
    const { ref } = totpCredential(SECRET);
    const token = new TotpService().generate({ secret: SECRET, digits: 6 });
    const output = await runNode(
      TotpNode,
      KIND,
      { operation: "verify", digits: 6 },
      { value: token },
      ref
    );
    expect(output.valid).toBe(true);
  });

  it("rejects a token minted from a different secret", async () => {
    const { ref } = totpCredential(SECRET);
    const otherSecret = base32Encode(Buffer.from("09876543210987654321"));
    const foreign = new TotpService().generate({
      secret: otherSecret,
      digits: 6,
    });
    const output = await runNode(
      TotpNode,
      KIND,
      { operation: "verify", digits: 6, token: foreign, window: 0 },
      {},
      ref
    );
    expect(output.valid).toBe(false);
  });

  it("fails with GRAPH_TOTP_TOKEN_REQUIRED when no token is supplied", async () => {
    const { ref } = totpCredential(SECRET);
    await expect(
      runNode(TotpNode, KIND, { operation: "verify" }, {}, ref)
    ).rejects.toMatchObject({ graphCode: "GRAPH_TOTP_TOKEN_REQUIRED" });
  });
});

describe("core.devops.totp secret", () => {
  it("mints a base32 secret and an otpauth URL without a credential", async () => {
    const output = await runNode(
      TotpNode,
      KIND,
      {
        operation: "secret",
        issuer: "with-ai",
        account: "ada@example.test",
        digits: 6,
        period: 30,
      },
      {},
      {}
    );

    expect(typeof output.secret).toBe("string");
    const parsed = new TotpService().parseUri(output.otpauthUrl as string);
    expect(parsed.secret).toBe(output.secret);
    expect(parsed.issuer).toBe("with-ai");
    expect(parsed.account).toBe("ada@example.test");
    expect(parsed.digits).toBe(6);
    expect(output.result).toEqual({
      secret: output.secret,
      otpauthUrl: output.otpauthUrl,
    });
  });

  it("mints only the secret when no issuer/account is configured", async () => {
    const output = await runNode(
      TotpNode,
      KIND,
      { operation: "secret", secretLength: 32 },
      {},
      {}
    );
    expect(output.otpauthUrl).toBeUndefined();
    expect(output.secret).toBeDefined();
  });
});

describe("core.devops.totp credential errors", () => {
  it("fails with GRAPH_TOTP_SECRET_REQUIRED when the credential has no secret", async () => {
    const { ref } = totpCredential({});
    await expect(
      runNode(TotpNode, KIND, { operation: "generate" }, {}, ref)
    ).rejects.toMatchObject({ graphCode: "GRAPH_TOTP_SECRET_REQUIRED" });
  });

  it("never accepts the shared secret inline (credential reference required)", async () => {
    // Passing a `secret` parameter cannot satisfy the required `totp`
    // credential: the node resolves only the credential reference.
    await expect(
      runNode(
        TotpNode,
        KIND,
        { operation: "generate", secret: SECRET },
        {},
        {}
      )
    ).rejects.toMatchObject({ graphCode: "GRAPH_CREDENTIAL_MISSING" });
  });

  it("rejects a credential of the wrong type", async () => {
    counter += 1;
    const id = `it-totp-wrong-${counter}`;
    setCredential(id, SECRET, { credentialType: "ssh" });
    registered.push(id);
    await expect(
      runNode(
        TotpNode,
        KIND,
        { operation: "generate" },
        {},
        credential(id, "ssh")
      )
    ).rejects.toMatchObject({ graphCode: "GRAPH_CREDENTIAL_TYPE_MISMATCH" });
  });
});
