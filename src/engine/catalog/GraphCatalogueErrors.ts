import { InternalError, NotFoundError } from "@decaf-ts/db-decorators";

/** Thrown when a node registration or its manifest fails catalogue validation (e.g. invalid ports, unsafe ids, duplicate kinds). */
export class GraphNodeRegistrationError extends InternalError {
  /** Registry graph error code for catalogue registration failures. */
  readonly graphCode = "GRAPH_NODE_REGISTRATION_ERROR";

  constructor(msg: string | Error | unknown) {
    super(msg, GraphNodeRegistrationError.name, 500);
  }
}

/** Thrown when a node kind is not registered in the backend catalogue. */
export class GraphNodeNotFoundError extends NotFoundError {
  /** Registry graph error code for unknown node kinds. */
  readonly graphCode = "GRAPH_NODE_NOT_FOUND";

  constructor(msg: string | Error | unknown) {
    super(msg);
    this.name = GraphNodeNotFoundError.name;
  }
}

/** Thrown when a declared node method is not registered for a node kind. */
export class GraphNodeMethodNotFoundError extends NotFoundError {
  /** Registry graph error code for unknown node methods. */
  readonly graphCode = "GRAPH_NODE_METHOD_NOT_FOUND";

  constructor(msg: string | Error | unknown) {
    super(msg);
    this.name = GraphNodeMethodNotFoundError.name;
  }
}
