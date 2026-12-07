/**
 * @module as-graph/engine/workspaces/GraphWorkspaceScope
 * @summary Owner/namespace scope for graph workspace persistence (SAA-2676 F2).
 * @description Derives the tenancy scope a workspace CRUD/resolution call runs
 * under from the authenticated principal facts (the Decaf run context's
 * {@link GraphAuthData}) and enforces it over persisted rows. The scope is never
 * read from authored metadata: `metadata.owner`/`metadata.namespace` stay
 * descriptive only. Enforcement is fail-closed — a row that carries an owner or
 * namespace is only reachable by a caller whose scope matches it; owner-less,
 * namespace-less rows are system rows visible to every caller.
 *
 * Paths that do not yet thread the run principal (the Mastra step adapter and
 * the agent factory) derive an empty scope, so a scoped persisted `workspaceId`
 * **fails closed** there until the auth workstream (P1-05) threads the run
 * context through; a system row (no owner/namespace) stays reachable.
 */
import { ForbiddenError, type Context } from "@decaf-ts/core";
import type { GraphAuthData } from "../auth";
import { graphAuthDataOf } from "../auth";
import {
  assertGraphResourceWriteOwnership,
  canAccessGraphResource,
} from "../runs/ownership";

/**
 * The owner/namespace tenancy scope a workspace call runs under.
 *
 * `owner` is the authenticated principal (the Decaf context `user`), `namespace`
 * is the authenticated tenant/organization, and `namespaces` is the granted
 * namespace set (kept as a principal fact for future RLS/namespace matching).
 */
export interface GraphWorkspaceScope {
  /** Authenticated principal id (the context `user`). */
  owner?: string;
  /** Authenticated tenant/organization namespace (the context `organization`). */
  namespace?: string;
  /** Granted namespaces, retained as a principal fact. */
  namespaces?: string[];
}

/**
 * Derives a workspace scope from authenticated principal facts.
 *
 * @param auth - The run's authenticated principal facts, if any.
 * @returns The derived scope (empty when no principal is present).
 */
export function graphWorkspaceScopeOf(
  auth?: GraphAuthData | null
): GraphWorkspaceScope {
  if (!auth) return {};
  const owner =
    typeof auth.user === "string" && auth.user.length > 0
      ? auth.user
      : undefined;
  const namespace =
    typeof auth.organization === "string" && auth.organization.trim() !== ""
      ? auth.organization.trim()
      : undefined;
  const namespaces =
    auth.namespaces && auth.namespaces.length > 0
      ? [...auth.namespaces]
      : undefined;
  return {
    ...(owner ? { owner } : {}),
    ...(namespace ? { namespace } : {}),
    ...(namespaces ? { namespaces } : {}),
  };
}

/**
 * Derives a workspace scope from a Decaf execution context.
 *
 * @param ctx - The Decaf context bound by the host `AuthHandler`, if any.
 * @returns The derived scope (empty when no principal is present).
 */
export function graphWorkspaceScopeOfContext(
  ctx?: Context | null
): GraphWorkspaceScope {
  return graphWorkspaceScopeOf(graphAuthDataOf(ctx));
}

/**
 * Whether the scope carries no principal/tenant at all (a system/anonymous
 * caller).
 *
 * @param scope - The scope to test.
 * @returns `true` when neither an owner nor a namespace is set.
 */
export function isGraphWorkspaceScopeEmpty(
  scope?: GraphWorkspaceScope | null
): boolean {
  return !scope || (!scope.owner && !scope.namespace);
}

/** A row's namespace is reachable only by the same namespace (or unscoped). */
function namespaceCovers(
  rowNamespace: string | null | undefined,
  scopeNamespace: string | undefined
): boolean {
  const row = rowNamespace ?? null;
  if (!row) return true;
  return row === (scopeNamespace ?? null);
}

/**
 * Read-visibility predicate for a persisted workspace row.
 *
 * Owner-less rows remain readable by everyone; a row carrying an owner is only
 * readable by that owner (an anonymous caller is denied, matching the graph
 * resource read contract). A row carrying a namespace is only readable by a
 * caller in the same namespace.
 *
 * @param row - The persisted row (only `owner`/`namespace` are read).
 * @param scope - The caller's workspace scope.
 * @returns `true` when the caller may read the row.
 */
export function canAccessGraphWorkspace(
  row: { owner?: string | null; namespace?: string | null } | null | undefined,
  scope?: GraphWorkspaceScope | null
): boolean {
  if (
    !canAccessGraphResource(
      { owner: row?.owner ?? null },
      scope?.owner ?? null
    )
  ) {
    return false;
  }
  return namespaceCovers(row?.namespace, scope?.namespace);
}

/**
 * Read-path scope assertion for a persisted workspace row.
 *
 * @param row - The persisted row.
 * @param scope - The caller's workspace scope.
 * @param options - Resource kind/id used in the denial message.
 * @throws {ForbiddenError} when the row is not visible in the caller's scope.
 */
export function assertGraphWorkspaceReadScope(
  row: { owner?: string | null; namespace?: string | null } | null | undefined,
  scope: GraphWorkspaceScope | null | undefined,
  options: { resourceKind: string; resourceId: string }
): void {
  if (canAccessGraphWorkspace(row, scope)) return;
  throw new ForbiddenError(
    `${options.resourceKind} '${options.resourceId}' is not accessible in this scope`
  );
}

/**
 * Write-path scope assertion for a persisted workspace row.
 *
 * Writes are stricter than reads: owner equality is required (a named caller
 * cannot mutate an owner-less row, and the read tolerance never grants a
 * write), and a namespaced row may only be mutated from the same namespace.
 *
 * @param row - The persisted row.
 * @param scope - The caller's workspace scope.
 * @param options - Resource kind/id used in the denial message.
 * @throws {ForbiddenError} when the caller does not own the row or is outside
 *   its namespace.
 */
export function assertGraphWorkspaceWriteScope(
  row: { owner?: string | null; namespace?: string | null } | null | undefined,
  scope: GraphWorkspaceScope | null | undefined,
  options: { resourceKind: string; resourceId: string }
): void {
  assertGraphResourceWriteOwnership(
    { owner: row?.owner ?? null },
    scope?.owner ?? null,
    options
  );
  const rowNamespace = row?.namespace ?? null;
  if (rowNamespace && rowNamespace !== (scope?.namespace ?? null)) {
    throw new ForbiddenError(
      `${options.resourceKind} '${options.resourceId}' belongs to another namespace`
    );
  }
}
