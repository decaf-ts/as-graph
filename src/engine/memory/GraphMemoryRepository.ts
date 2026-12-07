/**
 * @module as-graph/engine/memory/GraphMemoryRepository
 * @summary Adapter-backed repository for graph memory rows (P2-02).
 * @description Binds {@link GraphMemoryModel} to the configured persistence
 * adapter; {@link createGraphMemoryRepository} resolves the registered repository
 * flavour for an adapter.
 */
import { Repository, repository, type Adapter } from "@decaf-ts/core";
import { DefaultFlavour } from "@decaf-ts/decoration";
import { GraphMemoryModel } from "./GraphMemoryModel";

/** Repository for {@link GraphMemoryModel} rows. */
@repository(GraphMemoryModel, DefaultFlavour)
export class GraphMemoryRepository extends Repository<
  GraphMemoryModel,
  Adapter<any, any, any, any>
> {
  constructor(adapter?: Adapter<any, any, any, any>) {
    super(adapter, GraphMemoryModel, true);
  }
}

/**
 * Creates a fresh {@link GraphMemoryRepository} bound to the provided adapter.
 */
export function createGraphMemoryRepository(
  adapter: Adapter<any, any, any, any>
): GraphMemoryRepository {
  const Registered = Repository.forModel(
    GraphMemoryModel,
    adapter.alias
  ).constructor as new (
    adapter: Adapter<any, any, any, any>
  ) => GraphMemoryRepository;
  return new Registered(adapter);
}
