/**
 * @module as-graph/errors/GraphExecutionError
 * @summary Fallback/base error for graph failures without a more specific class.
 * @description
 * `GraphExecutionError` remains the compatibility base for legacy call sites
 * that throw `new GraphExecutionError(message, "GRAPH_X", details)`. Its
 * constructor now resolves the registered typed class for `"GRAPH_X"`
 * ({@link resolveGraphErrorClass}) and returns that instance, so every thrown
 * graph failure is a concrete Decaf error class (ValidationError, NotFoundError,
 * ConflictError, AuthorizationError, ForbiddenError, ConnectionError,
 * UnsupportedError, SerializationError or InternalError) while the call site is
 * unchanged and `graphCode` stays the same (SAA-2590 / report 08 §2.3).
 *
 * Unknown codes and documented control-flow signals fall back to this class
 * (InternalError, 500). `instanceof GraphExecutionError` still recognises every
 * typed graph error through {@link GraphExecutionError[Symbol.hasInstance]}, so
 * existing catch sites keep working without inheritance.
 */
import { InternalError } from "@decaf-ts/db-decorators";

import { resolveGraphErrorClass } from "./GraphErrorRegistry";

/**
 * Fallback graph error and compatibility `instanceof` marker.
 *
 * Extends Decaf's {@link InternalError} (HTTP 500) when no typed class is
 * registered for the code. The `graphCode` property carries the machine-readable
 * string code such as `"GRAPH_CYCLE_ERROR"`.
 */
export class GraphExecutionError extends InternalError {
  /** Machine-readable graph error code such as `"GRAPH_CYCLE_ERROR"`. */
  readonly graphCode!: string;
  /** Optional structured details supplied by the throw site. */
  readonly details?: unknown;

  constructor(
    message: string,
    graphCode = "GRAPH_EXECUTION_ERROR",
    details?: unknown
  ) {
    super(message, GraphExecutionError.name, 500);

    if (new.target === GraphExecutionError) {
      const Typed = resolveGraphErrorClass(graphCode);
      if (Typed) {
        return new Typed(message, details) as unknown as GraphExecutionError;
      }
    }

    this.graphCode = graphCode;
    this.details = details;
    this.name = this.constructor.name;
  }

  /**
   * Treats every error carrying a string `graphCode` as a graph error, so
   * `instanceof GraphExecutionError` keeps recognising typed classes that no
   * longer extend this class. Subclasses that need stricter identity (e.g.
   * {@link GraphBreakSignal}) override this.
   */
  static override [Symbol.hasInstance](instance: unknown): boolean {
    return (
      typeof instance === "object" &&
      instance !== null &&
      typeof (instance as { graphCode?: unknown }).graphCode === "string"
    );
  }
}

/**
 * Throws/creates the registered typed graph error for `code`, falling back to
 * {@link GraphExecutionError} for unknown codes or control-flow signals.
 *
 * Signature mirrors the legacy `new GraphExecutionError(message, code, details)`
 * call so existing throw sites can migrate mechanically.
 */
export function graphError(
  message: string,
  code = "GRAPH_EXECUTION_ERROR",
  details?: unknown
): GraphExecutionError {
  return new GraphExecutionError(message, code, details);
}
