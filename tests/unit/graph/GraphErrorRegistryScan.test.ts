/**
 * @module as-graph/tests/unit/graph/GraphErrorRegistryScan.test
 * @summary SAA-2590 / report 08 §2.4 registry coverage scan: every `GRAPH_*`
 * literal under `src/**` is either a registered error code or an explicitly
 * documented non-error literal, and every registered failure code resolves to a
 * concrete typed class (never a bare `GraphExecutionError` fallback).
 * @description
 * Walks the TypeScript AST (not raw text, so docstring examples such as
 * `"GRAPH_X"` are ignored) and:
 * - collects every `GRAPH_*` string literal in `src/**`;
 * - separately collects throw-position codes — the 2nd argument of
 *   `new GraphExecutionError(...)` / `graphError(...)`, `?? "GRAPH_..."` default
 *   fallbacks, and hand-written `graphCode` class fields — to prove the
 *   production throw surface is registered;
 * - asserts the non-error allowlist is disjoint from the registry and that every
 *   unaccounted literal fails the scan.
 *
 * The scan is the regression guard the acceptance criteria require: a new
 * thrown code that is not registered, or a code dropped from the registry, fails
 * here instead of silently degrading to the InternalError 500 fallback.
 */
import { describe, it, expect } from "@jest/globals";
import * as fs from "node:fs";
import * as path from "node:path";
import ts from "typescript";

import {
  GRAPH_ERROR_SPECS,
  GRAPH_NON_ERROR_LITERALS,
  GraphExecutionError,
  graphErrorSpec,
  isRegisteredGraphErrorCode,
  resolveGraphErrorClass,
} from "../../../src/engine/errors";

/** Absolute path to the backend package `src` tree. */
const SRC_DIR = path.resolve(__dirname, "../../../src");

const GRAPH_LITERAL = /^GRAPH_[A-Z0-9_]+$/;

/** Recursively lists every non-declaration `.ts` file under `src`. */
function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...sourceFiles(full));
    } else if (entry.name.endsWith(".ts") && !entry.name.endsWith(".d.ts")) {
      out.push(full);
    }
  }
  return out;
}

/** Returns the literal `GRAPH_*` value of a node, when it is one. */
function graphLiteralOf(node: ts.Node | undefined): string | undefined {
  if (
    node &&
    (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) &&
    GRAPH_LITERAL.test(node.text)
  ) {
    return node.text;
  }
  return undefined;
}

/** Codes found in the three throw-position shapes the acceptance criteria name. */
interface ExtractedCodes {
  /** Every `GRAPH_*` string literal anywhere in `src`. */
  literals: Set<string>;
  /** 2nd argument of `new GraphExecutionError(...)` / `graphError(...)`. */
  thrown: Set<string>;
  /** `?? "GRAPH_..."` default fallbacks. */
  fallbacks: Set<string>;
  /** Hand-written `graphCode` field/parameter initializers. */
  classCodes: Set<string>;
}

/** Walks one source file and accumulates the code sets. */
function extractFromFile(
  file: string,
  acc: ExtractedCodes
): void {
  const source = ts.createSourceFile(
    file,
    fs.readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true
  );

  const visit = (node: ts.Node): void => {
    const literal = graphLiteralOf(node);
    if (literal) acc.literals.add(literal);

    if (ts.isNewExpression(node)) {
      const callee = node.expression.getText(source);
      if (callee === "GraphExecutionError") {
        const codeArg = node.arguments?.[1];
        const code = graphLiteralOf(codeArg);
        if (code) acc.thrown.add(code);
        else if (codeArg === undefined) {
          // The constructor default is `"GRAPH_EXECUTION_ERROR"`.
          acc.thrown.add("GRAPH_EXECUTION_ERROR");
        }
      }
    }

    if (ts.isCallExpression(node)) {
      const callee = node.expression.getText(source);
      if (callee === "graphError") {
        const codeArg = node.arguments?.[1];
        const code = graphLiteralOf(codeArg);
        if (code) acc.thrown.add(code);
        else if (codeArg === undefined) {
          acc.thrown.add("GRAPH_EXECUTION_ERROR");
        }
      }
    }

    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken
    ) {
      const code = graphLiteralOf(node.right);
      if (code) acc.fallbacks.add(code);
    }

    if (
      ts.isPropertyDeclaration(node) &&
      node.name.getText(source) === "graphCode" &&
      node.initializer
    ) {
      const code = graphLiteralOf(node.initializer);
      if (code) acc.classCodes.add(code);
    }

    if (
      ts.isParameter(node) &&
      node.name.getText(source) === "graphCode" &&
      node.initializer
    ) {
      const code = graphLiteralOf(node.initializer);
      if (code) acc.classCodes.add(code);
    }

    if (
      ts.isBinaryExpression(node) &&
      node.left.getText(source) === "this.graphCode"
    ) {
      const code = graphLiteralOf(node.right);
      if (code) acc.classCodes.add(code);
    }

    ts.forEachChild(node, visit);
  };

  visit(source);
}

/** Runs the scan once for the whole suite. */
const scan: ExtractedCodes = (() => {
  const acc: ExtractedCodes = {
    literals: new Set<string>(),
    thrown: new Set<string>(),
    fallbacks: new Set<string>(),
    classCodes: new Set<string>(),
  };
  for (const file of sourceFiles(SRC_DIR)) extractFromFile(file, acc);
  return acc;
})();

const REGISTERED = new Set(GRAPH_ERROR_SPECS.map((spec) => spec.code));
const NON_ERROR = new Set(GRAPH_NON_ERROR_LITERALS);

/** `true` when the code is accounted for by the registry or the allowlist. */
function isAccountedFor(code: string): boolean {
  return REGISTERED.has(code) || NON_ERROR.has(code);
}

describe("GraphError registry scan (SAA-2590)", () => {
  it("found a substantial throw surface to scan", () => {
    expect(scan.literals.size).toBeGreaterThan(300);
    expect(scan.thrown.size).toBeGreaterThan(200);
  });

  it("accounts for every GRAPH_* literal under src as a registered code or a non-error literal", () => {
    const unaccounted = [...scan.literals]
      .filter((code) => !isAccountedFor(code))
      .sort();
    expect(unaccounted).toEqual([]);
  });

  it("registers every code used in throw position (constructor/helper, fallbacks, hand-written classes)", () => {
    for (const code of scan.thrown) {
      expect(isRegisteredGraphErrorCode(code) || NON_ERROR.has(code)).toBe(true);
    }
    for (const code of scan.fallbacks) {
      expect(isRegisteredGraphErrorCode(code) || NON_ERROR.has(code)).toBe(true);
    }
    for (const code of scan.classCodes) {
      expect(isRegisteredGraphErrorCode(code) || NON_ERROR.has(code)).toBe(true);
    }
    // The throw-position shapes really were exercised; otherwise the scan would
    // pass vacuously against an empty extraction.
    expect(scan.fallbacks.size).toBeGreaterThan(0);
    expect(scan.classCodes.size).toBeGreaterThan(0);
  });

  it("keeps the non-error allowlist disjoint from the registered error codes", () => {
    for (const literal of GRAPH_NON_ERROR_LITERALS) {
      expect(isRegisteredGraphErrorCode(literal)).toBe(false);
    }
  });

  it("resolves every registered failure code to a concrete typed class (no bare fallback)", () => {
    for (const spec of GRAPH_ERROR_SPECS) {
      if (spec.controlSignal) continue;
      const cls = resolveGraphErrorClass(spec.code);
      expect(cls).toBeDefined();

      const error = new GraphExecutionError("matrix probe", spec.code);
      expect(error.graphCode).toBe(spec.code);
      expect(error).toBeInstanceOf(GraphExecutionError);
      expect(error.constructor.name).not.toBe("GraphExecutionError");
      expect((error as unknown as { code: number }).code).toBe(spec.status);
    }
  });

  it("guards the registry size and critical entries against accidental removal", () => {
    // 392 typed codes + 49 documented non-error literals (SAA-2590; +1 for
    // GRAPH_BUS_TRANSPORT registered by SAA-2658; +6 P4-01 GRAPH_STOP_AND_ERROR
    // and GRAPH_WAIT_RESUME_* specs; +17 P4-03 compression/file-trigger/ical/
    // imap/rss codes registered by SAA-2877; +10 P4-04 TOTP/SSH/local-Git
    // codes registered by SAA-2881; +7 SAA-4582 driver-selection codes).
    expect(GRAPH_ERROR_SPECS.length).toBe(409);
    expect(REGISTERED.size).toBe(GRAPH_ERROR_SPECS.length);
    expect(GRAPH_NON_ERROR_LITERALS.length).toBe(49);

    expect(graphErrorSpec("GRAPH_RUN_CANCELLED")).toMatchObject({
      status: 409,
      name: "GraphRunCancelledError",
    });
    expect(graphErrorSpec("GRAPH_RUN_IDEMPOTENCY_CONFLICT")).toMatchObject({
      status: 409,
    });
    expect(graphErrorSpec("GRAPH_RUN_CONCURRENCY_LIMIT")).toMatchObject({
      status: 409,
    });
    expect(graphErrorSpec("GRAPH_QUOTA_EXCEEDED")).toMatchObject({ status: 429 });
    expect(graphErrorSpec("GRAPH_RUN_SHUTTING_DOWN")).toMatchObject({
      status: 503,
    });
    expect(graphErrorSpec("GRAPH_STORE_ERROR")).toMatchObject({ status: 500 });
    expect(graphErrorSpec("GRAPH_BREAK_SIGNAL")).toMatchObject({
      controlSignal: true,
    });
    // SAA-4582: the admission-time driver-selection failure surface.
    expect(graphErrorSpec("GRAPH_DRIVER_UNKNOWN")).toMatchObject({
      status: 422,
      name: "GraphDriverUnknownError",
    });
    expect(graphErrorSpec("GRAPH_DRIVER_UNAVAILABLE")).toMatchObject({
      status: 501,
    });
    expect(graphErrorSpec("GRAPH_DRIVER_INVALID_SELECTOR")).toMatchObject({
      status: 422,
    });
    expect(graphErrorSpec("GRAPH_DRIVER_RESOLVER_FAILED")).toMatchObject({
      status: 500,
    });
    expect(graphErrorSpec("GRAPH_DRIVER_INELIGIBLE")).toMatchObject({
      status: 501,
    });
    expect(graphErrorSpec("GRAPH_DRIVER_FEATURE_UNSUPPORTED")).toMatchObject({
      status: 501,
    });
    expect(graphErrorSpec("GRAPH_DRIVER_RESUME_MISMATCH")).toMatchObject({
      status: 409,
    });
  });
});
