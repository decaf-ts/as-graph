/**
 * @module as-graph/engine/memory/GraphMemoryService
 * @summary Repository-backed CRUD service for graph memory configurations (P2-02).
 * @description Applies read/write scope checks and normalisation over persisted
 * {@link GraphMemoryModel} rows; a service without a repository fails closed on
 * persistence operations.
 */
import { randomUUID } from "node:crypto";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { OrderDirection, type Adapter } from "@decaf-ts/core";
import { GraphInputError } from "../errors/GraphInputError";
import {
  normalizeGraphMemoryConfig,
  type GraphMemoryConfig,
} from "./GraphMemoryConfig";
import {
  GraphMemoryModel,
  graphMemoryConfigFromModel,
  graphMemoryModelFromConfig,
} from "./GraphMemoryModel";
import {
  createGraphMemoryRepository,
  type GraphMemoryRepository,
} from "./GraphMemoryRepository";
import {
  assertGraphMemoryReadScope,
  assertGraphMemoryWriteScope,
  canAccessGraphMemory,
  type GraphMemoryScope,
} from "./GraphMemoryScope";

/** Options accepted by {@link GraphMemoryService}. */
export interface GraphMemoryServiceOptions {
  /** A ready repository (caller-owned). */
  repository?: GraphMemoryRepository;
  /** An adapter used to create a repository when none is supplied. */
  adapter?: Adapter<any, any, any, any>;
}

/** CRUD service over persisted memory-configuration rows. */
export class GraphMemoryService {
  private readonly repository?: GraphMemoryRepository;

  constructor(options: GraphMemoryServiceOptions = {}) {
    this.repository =
      options.repository ??
      (options.adapter
        ? createGraphMemoryRepository(options.adapter)
        : undefined);
  }

  /** Whether the service has a persistence backend configured. */
  get hasPersistence(): boolean {
    return this.repository !== undefined;
  }

  private requireRepository(): GraphMemoryRepository {
    if (!this.repository) {
      throw new GraphInputError(
        "Graph memory persistence requires a repository or an adapter"
      );
    }
    return this.repository;
  }

  /** Creates a memory row, stamping the caller's derived owner/namespace. */
  async createMemory(
    input: GraphMemoryConfig,
    scope?: GraphMemoryScope
  ): Promise<GraphMemoryModel> {
    const repository = this.requireRepository();
    const normalized = normalizeGraphMemoryConfig(input);
    const id = normalized.id ?? randomUUID();
    if (normalized.id) {
      const existing = await this.readExisting(normalized.id);
      if (existing) {
        assertGraphMemoryWriteScope(existing, scope, {
          resourceKind: "Graph memory",
          resourceId: normalized.id,
        });
      }
    }
    const now = new Date();
    const model = graphMemoryModelFromConfig({ ...normalized, id });
    if (scope?.owner) model.owner = scope.owner;
    if (scope?.namespace) model.namespace = scope.namespace;
    model.createdAt = now;
    model.updatedAt = now;
    return (await repository.create(model)) as GraphMemoryModel;
  }

  /** Reads a memory row by id, enforcing the caller's scope. */
  async getMemory(
    id: string,
    scope?: GraphMemoryScope
  ): Promise<GraphMemoryModel> {
    const model = (await this.requireRepository().read(id)) as GraphMemoryModel;
    assertGraphMemoryReadScope(model, scope, {
      resourceKind: "Graph memory",
      resourceId: id,
    });
    return model;
  }

  /** Reads a memory configuration by id, enforcing the caller's scope. */
  async getMemoryConfig(
    id: string,
    scope?: GraphMemoryScope
  ): Promise<GraphMemoryConfig> {
    return graphMemoryConfigFromModel(await this.getMemory(id, scope));
  }

  /** Lists the memory rows visible to the caller's scope, ordered by id. */
  async listMemories(scope?: GraphMemoryScope): Promise<GraphMemoryModel[]> {
    const models = (await this.requireRepository()
      .select()
      .orderBy("id", OrderDirection.ASC)
      .execute()) as GraphMemoryModel[];
    return models.filter((model) => canAccessGraphMemory(model, scope));
  }

  /** Applies a partial update to a memory row. */
  async updateMemory(
    id: string,
    patch: Partial<GraphMemoryConfig>,
    scope?: GraphMemoryScope
  ): Promise<GraphMemoryModel> {
    const repository = this.requireRepository();
    const existing = await this.getMemory(id, scope);
    assertGraphMemoryWriteScope(existing, scope, {
      resourceKind: "Graph memory",
      resourceId: id,
    });
    const merged = normalizeGraphMemoryConfig({
      ...graphMemoryConfigFromModel(existing),
      ...patch,
      id,
    });
    existing.provider = merged.provider ?? "memory";
    existing.name = merged.name;
    existing.description = merged.description;
    existing.threadId = merged.threadId;
    existing.resourceId = merged.resourceId;
    existing.lastMessages = merged.lastMessages;
    existing.semanticRecall = merged.semanticRecall;
    existing.workingMemoryTemplate = merged.workingMemoryTemplate;
    existing.workingMemoryEnabled = merged.workingMemoryEnabled;
    existing.generateTitle = merged.generateTitle;
    existing.memoryOptions = merged.memoryOptions
      ? { ...merged.memoryOptions }
      : undefined;
    existing.connection = merged.connection
      ? { ...merged.connection }
      : undefined;
    existing.credentialKey = merged.credentialKey;
    existing.credentialRef = merged.credentialRef
      ? { ...(merged.credentialRef as unknown as Record<string, unknown>) }
      : undefined;
    existing.metadata = merged.metadata ? { ...merged.metadata } : undefined;
    existing.updatedAt = new Date();
    return (await repository.update(existing)) as GraphMemoryModel;
  }

  /** Deletes a memory row by id. */
  async deleteMemory(id: string, scope?: GraphMemoryScope): Promise<void> {
    const repository = this.requireRepository();
    const existing = await this.getMemory(id, scope);
    assertGraphMemoryWriteScope(existing, scope, {
      resourceKind: "Graph memory",
      resourceId: id,
    });
    await repository.delete(id);
  }

  private async readExisting(id: string): Promise<GraphMemoryModel | null> {
    try {
      return (await this.requireRepository().read(id)) as GraphMemoryModel;
    } catch (error) {
      if (error instanceof NotFoundError) return null;
      throw error;
    }
  }
}
