/**
 * @module as-graph/engine/workspaces/GraphWorkspaceRepository
 * @summary Adapter-backed repository for graph workspace rows (P2-01).
 * @description Persists {@link GraphWorkspaceModel} rows through the configured
 * Decaf adapter. Callers provide the adapter (a `RamAdapter` in tests, a durable
 * adapter in production); the repository never creates one implicitly.
 */
import {
  Repository,
  repository,
  type Adapter,
} from "@decaf-ts/core";
import { DefaultFlavour } from "@decaf-ts/decoration";
import { GraphWorkspaceModel } from "./GraphWorkspaceModel";

/** Repository for {@link GraphWorkspaceModel} rows. */
@repository(GraphWorkspaceModel, DefaultFlavour)
export class GraphWorkspaceRepository extends Repository<
  GraphWorkspaceModel,
  Adapter<any, any, any, any>
> {
  /**
   * Builds the repository over an adapter (or the flavour-registered default).
   *
   * @param adapter - The adapter backing workspace persistence.
   */
  constructor(adapter?: Adapter<any, any, any, any>) {
    // `force` allows the factory below to bind a fresh instance to a given
    // adapter after `Repository.forModel` has registered its own, matching the
    // verified `GraphValueRepository` pattern.
    super(adapter, GraphWorkspaceModel, true);
  }
}

/**
 * Creates a fresh {@link GraphWorkspaceRepository} bound to the provided
 * adapter.
 *
 * The class-level `@repository` decoration wraps the constructor in an
 * injectable proxy, so a direct `new GraphWorkspaceRepository(adapter)` does not
 * reliably forward the adapter. Resolving the registered constructor through
 * `Repository.forModel` guarantees the returned instance is bound to the given
 * adapter, mirroring `createGraphValueRepository`.
 *
 * @param adapter - The adapter backing workspace persistence.
 * @returns A repository bound to the adapter.
 */
export function createGraphWorkspaceRepository(
  adapter: Adapter<any, any, any, any>
): GraphWorkspaceRepository {
  const Registered = Repository.forModel(
    GraphWorkspaceModel,
    adapter.alias
  ).constructor as new (
    adapter: Adapter<any, any, any, any>
  ) => GraphWorkspaceRepository;
  return new Registered(adapter);
}
