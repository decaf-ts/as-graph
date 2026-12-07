/**
 * @module as-graph/tests/unit/graph/GraphErrorMatrix.test
 * @summary SAA-2590 / report 08 §2.4 table-driven error matrix: every thrown
 * `GRAPH_*` code resolves to the registered typed Decaf class, keeps its code,
 * and carries the documented HTTP status.
 * @description
 * Drives the legacy `new GraphExecutionError(message, code, details)` entry
 * point (the shape every existing throw site uses) across one representative
 * code per semantic family and asserts:
 * - the instance is an `instanceof` the expected Decaf base class;
 * - `graphCode` is unchanged;
 * - the numeric Decaf `code` field equals the report 08 §2.2 HTTP status;
 * - `instanceof GraphExecutionError` still matches through `Symbol.hasInstance`.
 *
 * A second block pins the registry/factory contracts (unknown-code fallback,
 * control-signal exclusion, class caching) and the `GraphRunCancelledError`
 * cancellation migration to `ConflictError`/`409`.
 */
import { describe, it, expect } from "@jest/globals";
import {
  ConflictError,
  InternalError,
  NotFoundError,
  ValidationError,
} from "@decaf-ts/db-decorators";
import {
  AuthorizationError,
  ConnectionError,
  ForbiddenError,
  UnsupportedError,
} from "@decaf-ts/core";

import {
  GraphExecutionError,
  GraphRunCancelledError,
  graphError,
  graphErrorSpec,
  isRegisteredGraphErrorCode,
  resolveGraphErrorClass,
  type GraphErrorBaseCtor,
} from "../../../src/engine/errors";

/** One representative failure per documented HTTP status family. */
interface MatrixRow {
  /** Unchanged machine-readable `GRAPH_*` code. */
  code: string;
  /** Semantic Decaf base class the code must resolve to. */
  base: GraphErrorBaseCtor;
  /** Documented HTTP status carried in Decaf's numeric `code` field. */
  status: number;
}

/**
 * Representative codes per family (report 08 §2.4 / plan P1-01). Every family
 * the acceptance criteria name is covered at least once.
 */
const MATRIX: readonly MatrixRow[] = [
  // 422 — validation
  { code: "GRAPH_INPUT_ERROR", base: ValidationError, status: 422 },
  { code: "GRAPH_HTTP_URL_REQUIRED", base: ValidationError, status: 422 },
  { code: "GRAPH_DAGSTER_RUN_CONFIG_INVALID", base: ValidationError, status: 422 },
  // 404 — not found
  { code: "GRAPH_BINARY_NOT_FOUND", base: NotFoundError, status: 404 },
  { code: "GRAPH_SUB_WORKFLOW_NOT_FOUND", base: NotFoundError, status: 404 },
  { code: "GRAPH_NODE_NOT_FOUND", base: NotFoundError, status: 404 },
  // 409 — conflict
  { code: "GRAPH_PINNING_ERROR", base: ConflictError, status: 409 },
  { code: "GRAPH_RUN_CANCELLED", base: ConflictError, status: 409 },
  { code: "GRAPH_RUN_IDEMPOTENCY_CONFLICT", base: ConflictError, status: 409 },
  { code: "GRAPH_RUN_CONCURRENCY_LIMIT", base: ConflictError, status: 409 },
  // 401 — authorization
  { code: "GRAPH_CREDENTIAL_MISSING", base: AuthorizationError, status: 401 },
  { code: "GRAPH_CREDENTIAL_EXPIRED", base: AuthorizationError, status: 401 },
  // 403 — forbidden
  { code: "GRAPH_MASTRA_WORKFLOW_FORBIDDEN", base: ForbiddenError, status: 403 },
  {
    code: "GRAPH_DAGSTER_RUN_WORKFLOW_MISMATCH",
    base: ForbiddenError,
    status: 403,
  },
  // 501 — unsupported
  { code: "GRAPH_MASTRA_UNSUPPORTED_KIND", base: UnsupportedError, status: 501 },
  { code: "GRAPH_RUN_DELETE_UNSUPPORTED", base: UnsupportedError, status: 501 },
  // 502 — bad gateway / upstream failure
  { code: "GRAPH_DAGSTER_RUN_FAILED", base: InternalError, status: 502 },
  // 503 — connection / unavailable
  { code: "GRAPH_HTTP_REQUEST_FAILED", base: ConnectionError, status: 503 },
  { code: "GRAPH_REDIS_OPERATION_FAILED", base: ConnectionError, status: 503 },
  // 500 — internal
  { code: "GRAPH_STORE_ERROR", base: InternalError, status: 500 },
];

describe("typed GraphError matrix (SAA-2590)", () => {
  it.each(MATRIX.map((row) => [row.code, row] as const))(
    "%s resolves to its semantic base, keeps its code and carries its HTTP status",
    (_code, row) => {
      const details = { sentinel: "matrix-details-should-not-affect-class" };
      const error = new GraphExecutionError("graph failure", row.code, details);

      // Semantic base (report 08 §2.2).
      expect(error).toBeInstanceOf(row.base);
      // Backwards-compatible marker for every typed graph error.
      expect(error).toBeInstanceOf(GraphExecutionError);

      // Code unchanged.
      expect(error.graphCode).toBe(row.code);

      // HTTP status carried in Decaf's numeric `code` field.
      expect((error as unknown as { code: number }).code).toBe(row.status);

      // The registry row agrees with the runtime class.
      expect(isRegisteredGraphErrorCode(row.code)).toBe(true);
      const spec = graphErrorSpec(row.code);
      expect(spec).toBeDefined();
      expect(spec?.status).toBe(row.status);
      expect(spec?.base).toBe(row.base);
      expect(error.constructor.name).toBe(spec?.name);
    }
  );

  it("the graphError() helper resolves the same typed class as the constructor", () => {
    const error = graphError("graph failure", "GRAPH_REDIS_OPERATION_FAILED");
    expect(error).toBeInstanceOf(ConnectionError);
    expect(error.graphCode).toBe("GRAPH_REDIS_OPERATION_FAILED");
    expect((error as unknown as { code: number }).code).toBe(503);
  });

  it("keeps GRAPH_QUOTA_EXCEEDED at 429 and GRAPH_RUN_SHUTTING_DOWN at 503", () => {
    const quota = new GraphExecutionError("quota", "GRAPH_QUOTA_EXCEEDED");
    expect(quota).toBeInstanceOf(ConflictError);
    expect((quota as unknown as { code: number }).code).toBe(429);

    const shuttingDown = new GraphExecutionError(
      "shutting down",
      "GRAPH_RUN_SHUTTING_DOWN"
    );
    expect(shuttingDown).toBeInstanceOf(ConnectionError);
    expect((shuttingDown as unknown as { code: number }).code).toBe(503);
  });
});

describe("GraphErrorRegistry factory contracts (SAA-2590)", () => {
  it("falls back to a plain GraphExecutionError (InternalError 500) for an unknown code", () => {
    const error = new GraphExecutionError(
      "unknown failure",
      "GRAPH_NOT_A_REGISTERED_CODE"
    );
    expect(error.constructor.name).toBe("GraphExecutionError");
    expect(error).toBeInstanceOf(GraphExecutionError);
    expect(error).toBeInstanceOf(InternalError);
    expect(error.graphCode).toBe("GRAPH_NOT_A_REGISTERED_CODE");
    expect((error as unknown as { code: number }).code).toBe(500);
    expect(resolveGraphErrorClass("GRAPH_NOT_A_REGISTERED_CODE")).toBeUndefined();
    expect(isRegisteredGraphErrorCode("GRAPH_NOT_A_REGISTERED_CODE")).toBe(false);
  });

  it("does not materialise a failure class for the GRAPH_BREAK_SIGNAL control signal", () => {
    const spec = graphErrorSpec("GRAPH_BREAK_SIGNAL");
    expect(spec?.controlSignal).toBe(true);
    expect(resolveGraphErrorClass("GRAPH_BREAK_SIGNAL")).toBeUndefined();
  });

  it("caches one generated class per code", () => {
    const first = resolveGraphErrorClass("GRAPH_HTTP_URL_REQUIRED");
    const second = resolveGraphErrorClass("GRAPH_HTTP_URL_REQUIRED");
    expect(first).toBeDefined();
    expect(first).toBe(second);
  });
});

describe("GraphRunCancelledError cancellation migration (SAA-2590)", () => {
  it("is a ConflictError carrying 409 and the unchanged GRAPH_RUN_CANCELLED code", () => {
    const error = new GraphRunCancelledError("run-1");
    expect(error).toBeInstanceOf(ConflictError);
    expect(error).toBeInstanceOf(GraphExecutionError);
    expect(error.graphCode).toBe("GRAPH_RUN_CANCELLED");
    expect((error as unknown as { code: number }).code).toBe(409);
    expect(error.message).toContain("run-1");
  });

  it("accepts an explicit message without rewriting it", () => {
    const error = new GraphRunCancelledError("Graph run 'run-2' was cancelled");
    expect(error.message).toContain("Graph run 'run-2' was cancelled");
    expect((error as unknown as { code: number }).code).toBe(409);
  });
});
