/**
 * @module as-graph/nodes/devops/totp
 * @summary TOTP DevOps node declaration (`core.devops.totp`).
 * @description Time-based one-time password node over the reusable
 * `@decaf-ts/integrations/devops/totp` service. `generate` produces the current
 * code from a base32 shared secret held in the `totp` credential; `verify`
 * checks a supplied token against the current step with a ±`window`
 * tolerance; `secret` mints a fresh random base32 secret and (when `issuer`
 * and/or `account` are set) an `otpauth://` provisioning URI. Secrets are never
 * accepted inline — they are resolved from the credential reference.
 */
import { model, option } from "@decaf-ts/decorator-validation";
import { uielement } from "@decaf-ts/ui-decorators";
import { input, node, output } from "../../../shared/graph";
import { GraphNode } from "../../base";
import type {
  GraphExecutionValues,
  GraphNodeExecutionRequest,
} from "../../../engine/types";
import { GraphExecutionError } from "../../../engine/errors/GraphExecutionError";
import type { GraphExecutionContext } from "../../../engine/execution/GraphExecutionContext";
import {
  TotpService,
  TotpError,
  type TotpAlgorithm,
} from "@decaf-ts/integrations/devops/totp";
import {
  asNonEmptyString,
  asNumber,
  resolveNodeCredential,
} from "../../storage/support";
import { credentialSecret } from "../../credentials";

/** Operation the node performs. */
export type TotpOperation = "generate" | "verify" | "secret";

/** Inputs accepted by the TOTP node. */
export type TotpNodeInput = Record<string, unknown>;

/** Outputs produced by the TOTP node. */
export interface TotpNodeOutput {
  /** Token (`generate`), verification outcome (`verify`), or `{ secret, otpauthUrl }` (`secret`). */
  result: unknown;
  /** Generated token (`generate`). */
  token?: string;
  /** Verification outcome (`verify`). */
  valid?: boolean;
  /** Freshly generated base32 secret (`secret`). */
  secret?: string;
  /** `otpauth://` provisioning URI (`secret` with issuer/account). */
  otpauthUrl?: string;
  /** Time step in seconds. */
  period?: number;
  /** Seconds until the current code rotates. */
  remaining?: number;
}

const OPERATIONS: TotpOperation[] = ["generate", "verify", "secret"];

/** Maps a service failure onto a typed graph error. */
function fail(error: unknown, operation: TotpOperation): never {
  if (error instanceof GraphExecutionError) throw error;
  if (error instanceof TotpError) {
    const code =
      error.reason === "TOTP_SECRET_REQUIRED" ||
      error.reason === "TOTP_SECRET_INVALID"
        ? "GRAPH_TOTP_SECRET_REQUIRED"
        : error.reason === "TOTP_TOKEN_INVALID"
          ? "GRAPH_TOTP_TOKEN_REQUIRED"
          : "GRAPH_TOTP_OPERATION_FAILED";
    throw new GraphExecutionError(error.message, code, {
      operation,
      reason: error.reason,
    });
  }
  throw new GraphExecutionError(
    `TOTP node operation '${operation}' failed: ${
      error instanceof Error ? error.message : String(error)
    }`,
    "GRAPH_TOTP_OPERATION_FAILED",
    { operation }
  );
}

/**
 * TOTP node (`core.devops.totp`): generate, verify, or mint TOTP secrets.
 */
@node("core.devops.totp", {
  kind: "core.devops.totp",
  category: "DevOps",
  color: "#0891b2",
  icon: "ti-shield-lock",
  width: 96,
  height: 96,
  labels: ["devops", "totp", "otp", "2fa", "mfa", "auth"],
  metadata: {
    title: "graph.node.devops.totp.name",
    description: "graph.node.devops.totp.description",
  },
})
@model()
export class TotpNode extends GraphNode<TotpNodeInput, TotpNodeOutput> {
  /** Default data input: used as the token to verify when `token` is unset. */
  @input({ handle: "value" })
  value?: unknown;

  /**
   * Executes the configured TOTP operation.
   *
   * @param request - Execution request carrying the credential references; the `totp` secret is resolved for `generate`/`verify`.
   * @param context - Node execution context forwarded to the ctx-bound credential resolver.
   * @returns Execution values with the generated token, verification outcome, or freshly minted secret.
   * @throws {GraphExecutionError} with code `GRAPH_TOTP_SECRET_REQUIRED`, `GRAPH_TOTP_TOKEN_REQUIRED`, or `GRAPH_TOTP_OPERATION_FAILED`.
   */
  override async execute(
    request: GraphNodeExecutionRequest<TotpNodeInput>,
    context: GraphExecutionContext
  ): Promise<GraphExecutionValues> {
    const operation = OPERATIONS.includes(this.operation)
      ? this.operation
      : "generate";
    const service = new TotpService();
    try {
      if (operation === "secret") {
        const secret = service.generateSecret(
          Math.max(10, Math.floor(this.secretLength ?? 20))
        );
        const otpauthUrl =
          this.issuer || this.account
            ? service.otpauthUrl({
                secret,
                issuer: asNonEmptyString(this.issuer),
                account: asNonEmptyString(this.account),
                digits: this.digits,
                period: this.period,
                algorithm: this.algorithm,
              })
            : undefined;
        return { result: { secret, otpauthUrl }, secret, otpauthUrl };
      }
      const resolved = await resolveNodeCredential(
        context,
        request.credentials,
        "totp",
        true,
        "TOTP"
      );
      const secret = credentialSecret(
        resolved,
        ["secret", "token", "key"],
        "TOTP"
      );
      if (!secret) {
        throw new GraphExecutionError(
          "TOTP node credential must contain the base32 secret",
          "GRAPH_TOTP_SECRET_REQUIRED"
        );
      }
      const period = Math.floor(this.period ?? 30);
      const remaining = Math.floor(
        service.remaining({ secret, period }, Date.now())
      );
      if (operation === "verify") {
        const token =
          asNonEmptyString(this.token) ??
          asNonEmptyString(request.inputs?.["value"]);
        if (!token) {
          throw new GraphExecutionError(
            "TOTP node verify requires a token",
            "GRAPH_TOTP_TOKEN_REQUIRED"
          );
        }
        const valid = service.verify(
          token,
          {
            secret,
            digits: this.digits,
            period,
            algorithm: this.algorithm,
          },
          { window: asNumber(this.window) ?? 1 }
        );
        return { result: valid, valid, period, remaining };
      }
      const token = service.generate({
        secret,
        digits: this.digits,
        period,
        algorithm: this.algorithm,
      });
      return { result: token, token, period, remaining };
    } catch (error) {
      fail(error, operation);
    }
  }

  /** Operation to perform (default `generate`). */
  @option(["generate", "verify", "secret"])
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.devops.totp.fields.operation.label",
    type: "select",
  })
  @input({ handle: "operation", userControlled: true })
  operation: TotpOperation = "generate";

  /** Number of digits in the code (6 or 8; default 6). */
  @option([6, 8])
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.devops.totp.fields.digits.label",
    type: "select",
  })
  @input({ handle: "digits", userControlled: true })
  digits: 6 | 8 = 6;

  /** Time step in seconds (default 30). */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.devops.totp.fields.period.label",
    type: "number",
  })
  @input({ handle: "period", userControlled: true })
  period: number = 30;

  /** HMAC hash algorithm (default `SHA1`). */
  @option(["SHA1", "SHA256", "SHA512"])
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.devops.totp.fields.algorithm.label",
    type: "select",
  })
  @input({ handle: "algorithm", userControlled: true })
  algorithm: TotpAlgorithm = "SHA1";

  /** Token to verify (falls back to the `value` input). */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.devops.totp.fields.token.label",
    type: "string",
  })
  @input({ handle: "token", userControlled: true })
  token?: string;

  /** Verification tolerance in time steps (default 1). */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.devops.totp.fields.window.label",
    type: "number",
  })
  @input({ handle: "window", userControlled: true })
  window?: number;

  /** Issuer label used when minting an `otpauth://` URI. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.devops.totp.fields.issuer.label",
    type: "string",
  })
  @input({ handle: "issuer", userControlled: true })
  issuer?: string;

  /** Account name used when minting an `otpauth://` URI. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.devops.totp.fields.account.label",
    type: "string",
  })
  @input({ handle: "account", userControlled: true })
  account?: string;

  /** Random secret length in bytes for the `secret` operation (default 20 = 160 bits). */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.devops.totp.fields.secretLength.label",
    type: "number",
  })
  @input({ handle: "secretLength", userControlled: true })
  secretLength?: number;

  /** Generated token, verification outcome, or minted secret descriptor. */
  @output({ handle: "result" })
  result?: unknown;

  /** Generated token. */
  @output({ handle: "token" })
  tokenOut?: string;

  /** Verification outcome. */
  @output({ handle: "valid", type: "boolean" })
  valid?: boolean;

  /** Freshly generated base32 secret. */
  @output({ handle: "secret" })
  secretOut?: string;

  /** `otpauth://` provisioning URI. */
  @output({ handle: "otpauthUrl" })
  otpauthUrl?: string;

  /** Time step in seconds. */
  @output({ handle: "period", type: "number" })
  periodOut?: number;

  /** Seconds until the current code rotates. */
  @output({ handle: "remaining", type: "number" })
  remaining?: number;
}
