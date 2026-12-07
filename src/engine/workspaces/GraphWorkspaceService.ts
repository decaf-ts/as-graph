/**
 * @module as-graph/engine/workspaces/GraphWorkspaceService
 * @summary Repository-backed CRUD service for graph workspaces (P2-01).
 * @description Owns workspace persistence: create/read/list/update/delete of
 * {@link GraphWorkspaceModel} rows through {@link GraphWorkspaceRepository}. The
 * service never builds a live `@mastra/core` `Workspace`; that is the Mastra
 * layer's job (`MastraWorkspaceService`), which delegates persistence here.
 *
 * Every CRUD method accepts the caller's derived {@link GraphWorkspaceScope}
 * (SAA-2676 F2). A create stamps `owner`/`namespace` from that scope — never
 * from authored `metadata`, which stays descriptive only — and reads/lists/writes
 * enforce it fail-closed through {@link GraphWorkspaceScope}'s predicates.
 */
import { randomUUID } from "node:crypto";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { OrderDirection, type Adapter } from "@decaf-ts/core";
import { GraphInputError } from "../errors/GraphInputError";
import {
  normalizeGraphWorkspaceConfig,
  type GraphWorkspaceConfig,
} from "./GraphWorkspaceConfig";
import {
  GraphWorkspaceModel,
  graphWorkspaceConfigFromModel,
  graphWorkspaceModelFromConfig,
} from "./GraphWorkspaceModel";
import {
  createGraphWorkspaceRepository,
  type GraphWorkspaceRepository,
} from "./GraphWorkspaceRepository";
import {
  assertGraphWorkspaceReadScope,
  assertGraphWorkspaceWriteScope,
  canAccessGraphWorkspace,
  type GraphWorkspaceScope,
} from "./GraphWorkspaceScope";

/** Options accepted by {@link GraphWorkspaceService}. */
export interface GraphWorkspaceServiceOptions {
  /** A ready repository (caller-owned). */
  repository?: GraphWorkspaceRepository;
  /** An adapter used to create a repository when none is supplied. */
  adapter?: Adapter<any, any, any, any>;
}

/**
 * CRUD service over persisted workspace rows.
 *
 * Construction never creates an adapter implicitly: a caller supplies either a
 * repository or an adapter. Build/live behavior without persistence belongs to
 * `MastraWorkspaceService`.
 */
export class GraphWorkspaceService {
  private readonly repository?: GraphWorkspaceRepository;

  /**
   * Builds the service over a repository or an adapter.
   *
   * @param options - The repository (preferred) or the adapter to bind.
   */
  constructor(options: GraphWorkspaceServiceOptions = {}) {
    this.repository =
      options.repository ??
      (options.adapter
        ? createGraphWorkspaceRepository(options.adapter)
        : undefined);
  }

  /** Whether the service has a persistence backend configured. */
  get hasPersistence(): boolean {
    return this.repository !== undefined;
  }

  /**
   * Requires a repository, failing closed when persistence was not configured.
   *
   * @returns The configured repository.
   * @throws {GraphInputError} when neither a repository nor an adapter was supplied.
   */
  private requireRepository(): GraphWorkspaceRepository {
    if (!this.repository) {
      throw new GraphInputError(
        "Graph workspace persistence requires a repository or an adapter"
      );
    }
    return this.repository;
  }

  /**
   * Creates a workspace row, stamping the caller's derived owner/namespace.
   *
   * A fresh create is unconditional: the service stamps the owner and namespace
   * from the authenticated scope, never from authored metadata (SAA-2676 F2). A
   * caller-supplied `id` that already exists is treated as an overwrite and must
   * pass the strict write-scope gate, so a cross-scope create cannot replace
   * another tenant's row.
   *
   * @param input - The authored workspace configuration.
   * @param scope - The caller's derived owner/namespace scope.
   * @returns The persisted row.
   * @throws {GraphInputError} when the configuration is invalid or persistence is unconfigured.
   * @throws {ForbiddenError} when a supplied `id` names a row owned by another scope.
   */
  async createWorkspace(
    input: GraphWorkspaceConfig,
    scope?: GraphWorkspaceScope
  ): Promise<GraphWorkspaceModel> {
    const repository = this.requireRepository();
    const normalized = normalizeGraphWorkspaceConfig(input);
    const id = normalized.id ?? randomUUID();
    if (normalized.id) {
      const existing = await this.readExisting(normalized.id);
      if (existing) {
        assertGraphWorkspaceWriteScope(existing, scope, {
          resourceKind: "Graph workspace",
          resourceId: normalized.id,
        });
      }
    }
    const now = new Date();
    const model = graphWorkspaceModelFromConfig({ ...normalized, id });
    // Owner and namespace are derived enforcement columns, never authored
    // metadata; a create by a scoped caller stamps its own scope.
    if (scope?.owner) model.owner = scope.owner;
    if (scope?.namespace) model.namespace = scope.namespace;
    model.createdAt = now;
    model.updatedAt = now;
    return (await repository.create(model)) as GraphWorkspaceModel;
  }

  /**
   * Reads a workspace row by id, enforcing the caller's scope.
   *
   * @param id - The workspace id.
   * @param scope - The caller's derived owner/namespace scope.
   * @returns The persisted row.
   * @throws {NotFoundError} when no row exists for `id`.
   * @throws {ForbiddenError} when the row is outside the caller's scope.
   * @throws {GraphInputError} when persistence is unconfigured.
   */
  async getWorkspace(
    id: string,
    scope?: GraphWorkspaceScope
  ): Promise<GraphWorkspaceModel> {
    const model = (await this.requireRepository().read(
      id
    )) as GraphWorkspaceModel;
    assertGraphWorkspaceReadScope(model, scope, {
      resourceKind: "Graph workspace",
      resourceId: id,
    });
    return model;
  }

  /**
   * Reads a workspace configuration by id, enforcing the caller's scope.
   *
   * @param id - The workspace id.
   * @param scope - The caller's derived owner/namespace scope.
   * @returns The authored workspace configuration.
   */
  async getWorkspaceConfig(
    id: string,
    scope?: GraphWorkspaceScope
  ): Promise<GraphWorkspaceConfig> {
    return graphWorkspaceConfigFromModel(await this.getWorkspace(id, scope));
  }

  /**
   * Lists the workspace rows visible to the caller's scope, ordered by name.
   *
   * Rows carrying another owner or namespace are never returned (SAA-2676 F2).
   *
   * @param scope - The caller's derived owner/namespace scope.
   * @returns The visible persisted rows.
   * @throws {GraphInputError} when persistence is unconfigured.
   */
  async listWorkspaces(
    scope?: GraphWorkspaceScope
  ): Promise<GraphWorkspaceModel[]> {
    const models = (await this.requireRepository()
      .select()
      .orderBy("name", OrderDirection.ASC)
      .execute()) as GraphWorkspaceModel[];
    return models.filter((model) => canAccessGraphWorkspace(model, scope));
  }

  /**
   * Applies a partial update to a workspace row.
   *
   * `filesystem`, `sandbox`, and `metadata` are replaced wholesale when supplied
   * (matching the persisted JSON-safe shape); omitted fields keep their values.
   *
   * @param id - The workspace id.
   * @param patch - The fields to update.
   * @returns The updated row.
   * @throws {NotFoundError} when no row exists for `id`.
   * @throws {GraphInputError} when the resulting configuration is invalid.
   */
  async updateWorkspace(
    id: string,
    patch: Partial<GraphWorkspaceConfig>,
    scope?: GraphWorkspaceScope
  ): Promise<GraphWorkspaceModel> {
    const repository = this.requireRepository();
    const existing = await this.getWorkspace(id, scope);
    // An update is a write: it requires strict owner/namespace equality, so a
    // caller who may merely read an owner-less row cannot mutate it.
    assertGraphWorkspaceWriteScope(existing, scope, {
      resourceKind: "Graph workspace",
      resourceId: id,
    });
    const merged = normalizeGraphWorkspaceConfig({
      ...graphWorkspaceConfigFromModel(existing),
      ...patch,
      id,
    });
    existing.name = merged.name;
    existing.description = merged.description;
    existing.filesystem = merged.filesystem
      ? ({ ...merged.filesystem } as Record<string, unknown>)
      : undefined;
    existing.sandbox = merged.sandbox
      ? ({ ...merged.sandbox } as Record<string, unknown>)
      : undefined;
    existing.metadata = merged.metadata
      ? ({ ...merged.metadata } as Record<string, unknown>)
      : undefined;
    existing.updatedAt = new Date();
    return (await repository.update(existing)) as GraphWorkspaceModel;
  }

  /**
   * Deletes a workspace row by id.
   *
   * @param id - The workspace id.
   * @throws {NotFoundError} when no row exists for `id`.
   * @throws {GraphInputError} when persistence is unconfigured.
   */
  async deleteWorkspace(
    id: string,
    scope?: GraphWorkspaceScope
  ): Promise<void> {
    const repository = this.requireRepository();
    const existing = await this.getWorkspace(id, scope);
    assertGraphWorkspaceWriteScope(existing, scope, {
      resourceKind: "Graph workspace",
      resourceId: id,
    });
    await repository.delete(id);
  }

  /** Reads a row, resolving a genuine absence to `null` for create guards. */
  private async readExisting(
    id: string
  ): Promise<GraphWorkspaceModel | null> {
    try {
      return (await this.requireRepository().read(id)) as GraphWorkspaceModel;
    } catch (error) {
      if (error instanceof NotFoundError) return null;
      throw error;
    }
  }
}
