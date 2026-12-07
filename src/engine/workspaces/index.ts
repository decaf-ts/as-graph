/**
 * @module as-graph/engine/workspaces
 * @summary First-class graph workspace contract and persistence (P2-01).
 * @description Exports the JSON-safe workspace configuration, its persistence
 * model/repository, and the repository-backed CRUD service. The Mastra wrapper
 * that turns a configuration into a live `@mastra/core` `Workspace` lives in
 * `@decaf-ts/as-graph/mastra` (`MastraWorkspaceService`).
 */
export * from "./GraphWorkspaceConfig";
export * from "./GraphWorkspaceModel";
export * from "./GraphWorkspaceRepository";
export * from "./GraphWorkspaceScope";
export * from "./GraphWorkspaceService";
