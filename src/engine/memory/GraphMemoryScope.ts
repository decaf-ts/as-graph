// Owner/namespace scope for graph memory persistence (P2-02).
import { ForbiddenError, type Context } from "@decaf-ts/core";
import type { GraphAuthData } from "../auth";
import { graphAuthDataOf } from "../auth";
import {
  assertGraphResourceWriteOwnership,
  canAccessGraphResource,
} from "../runs/ownership";

/** The owner/namespace tenancy scope a memory call runs under. */
export interface GraphMemoryScope {
  owner?: string;
  namespace?: string;
  namespaces?: string[];
}

/** Derives a memory scope from authenticated principal facts. */
export function graphMemoryScopeOf(
  auth?: GraphAuthData | null
): GraphMemoryScope {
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

/** Derives a memory scope from a Decaf execution context. */
export function graphMemoryScopeOfContext(
  ctx?: Context | null
): GraphMemoryScope {
  return graphMemoryScopeOf(graphAuthDataOf(ctx));
}

/** Whether the scope carries no principal/tenant at all. */
export function isGraphMemoryScopeEmpty(
  scope?: GraphMemoryScope | null
): boolean {
  return !scope || (!scope.owner && !scope.namespace);
}

function namespaceCovers(
  rowNamespace: string | null | undefined,
  scopeNamespace: string | undefined
): boolean {
  const row = rowNamespace ?? null;
  if (!row) return true;
  return row === (scopeNamespace ?? null);
}

/** Read-visibility predicate for a persisted memory row. */
export function canAccessGraphMemory(
  row: { owner?: string | null; namespace?: string | null } | null | undefined,
  scope?: GraphMemoryScope | null
): boolean {
  if (
    !canAccessGraphResource({ owner: row?.owner ?? null }, scope?.owner ?? null)
  ) {
    return false;
  }
  return namespaceCovers(row?.namespace, scope?.namespace);
}

/** Read-path scope assertion for a persisted memory row. */
export function assertGraphMemoryReadScope(
  row: { owner?: string | null; namespace?: string | null } | null | undefined,
  scope: GraphMemoryScope | null | undefined,
  options: { resourceKind: string; resourceId: string }
): void {
  if (canAccessGraphMemory(row, scope)) return;
  throw new ForbiddenError(
    `${options.resourceKind} '${options.resourceId}' is not accessible in this scope`
  );
}

/** Write-path scope assertion for a persisted memory row. */
export function assertGraphMemoryWriteScope(
  row: { owner?: string | null; namespace?: string | null } | null | undefined,
  scope: GraphMemoryScope | null | undefined,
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
