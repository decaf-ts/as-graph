# 08 — Architecture Amendments (authoritative decisions)

> Amendment to SAA-2539 requested by the user on 2026-12-05. This file is the **authoritative edit**: it records the decisions, the current-state evidence, the target design, and the implementation/test work that follows. It does not implement product code (the task remains report-only). Where the user made a decision, it is stated as a decision, not as an option. Codes named below are unchanged; only their type/semantics change.

## 1. Decision summary

| Area | Decision |
|:--|:--|
| Graph errors | Every thrown graph failure must be a **concrete Decaf error class**, not a bare `GraphExecutionError` with a string code. Codes stay the same. Each class extends the semantic Decaf base (`ValidationError`, `NotFoundError`, `ConflictError`, `AuthorizationError`, `ForbiddenError`, `UnsupportedError`, `ConnectionError`, `SerializationError`, `InternalError`). |
| Mastra step observability | **All nodes must execute under a Mastra `createStep`** (at least one), including loop/branch/break nodes, so every node is visible to Mastra observability/tracing. No node may exist only as a raw `.map()`/`.parallel()`/`foreach()`/`dowhile()` construct. |
| Pinning | Pinning is a **decaf layer over Mastra** and must work like n8n: pin a node, reuse its pinned outputs, include upstream dependencies, invalidate on fingerprint/input change, show pinned state in the editor, unpin explicitly. Mastra must stop declaring `pinning: NOT-SUPPORTED`. |
| n8n parity | Use the **approved port list** in `03-n8n-parity.md` §9. n8n-style node versioning is **excluded for now** and tracked as backlog. |
| UI | Publish/draft is **excluded for now** (backlog, same family as n8n-style versioning). **All other UI gaps must be implemented** (per-node test, disable toggle, expression UX, run-data modes, import/export, templates, expand/collapse, zoom). Every new UI control must pass the **editor option ⇒ declarative counterpart** gate (handbook §3.8), recorded in the report and copied to the skills/technical docs. |
| Mastra wrappers | The proposals are approved. New wrappers **must live in `as-graph/mastra`**, not in `for-angular` or a new package. Plan decaf-first: what can be declarative is declarative. The wrapper must be able to cover the **full original Mastra API**, adding decaf security layers. |
| Integration tests | Everything must be integration-tested. Dependency updates require Jest transform/config work; the report records the working transform set and the evidence runs. |
| Redis/BullMQ pub/sub | The run queue already defaults to BullMQ (the most performant durable option). The run **bus** must use the most performant **integration** transport, not the most decaf-native one; choose it by benchmark and wire it through `@decaf-ts/integrations/redis`, not a duplicate raw client. |
| Credentials/crypto | `GraphNodeCredential` must extend a generic credentials/secrets service from integrations. User/runtime credentials use the best `@decaf-ts/crypto` option with **per-credential random salt + server-provided pepper stored in the DB**. Infrastructure credentials use a hot-swappable secret service (default `FsSecretService`, AWS planned). |
| Scope | Report-only. No product code, no n8n source change. The implementation items below are **open tasks** to be picked up after the graph engine/node architecture is stable. |

## 2. Graph errors: from code-carrying base to typed Decaf hierarchy

### 2.1 Observed current state (correcting the premise)

Graph errors are **not** all one generic class. The repository already has concrete classes in `src/engine/errors/` and `src/engine/validation/`:

| Class | Current base | Current code |
|:--|:--|:--|
| `GraphExecutionError` | `InternalError` (500) | `GRAPH_EXECUTION_ERROR` |
| `GraphCycleError` | `GraphExecutionError` | `GRAPH_CYCLE_ERROR` |
| `GraphInputError` | `GraphExecutionError` | `GRAPH_INPUT_ERROR` |
| `GraphLoopLimitError` | `GraphExecutionError` | `GRAPH_LOOP_LIMIT_ERROR` |
| `GraphPinningError` | `GraphExecutionError` | `GRAPH_PINNING_ERROR` |
| `GraphPortError` | `GraphExecutionError` | `GRAPH_PORT_ERROR` |
| `GraphStoreError` | `GraphExecutionError` | `GRAPH_STORE_ERROR` |
| `GraphTopologyError` | `GraphExecutionError` | `GRAPH_TOPOLOGY_ERROR` |
| `GraphBreakSignal` | `GraphExecutionError` | `GRAPH_BREAK_SIGNAL` (control signal) |
| `GraphRunCancelledError` | `GraphExecutionError` | `GRAPH_RUN_CANCELLED` |
| `GraphWorkflowDocumentRejectedError` | `ValidationError` | `GRAPH_WORKFLOW_DOCUMENT_REJECTED` |
| `GraphDocumentValidationError` | `ValidationError` | structured issues |
| `GraphConnectionValidationError` | `ValidationError` | structured issue |
| `GraphCredentialAuthorizationError` | `AuthorizationError` | credential auth |
| `GraphNodeRegistrationError` | `InternalError` | catalogue registration |
| `GraphNodeNotFoundError` | `NotFoundError` | catalogue lookup |
| `GraphNodeMethodNotFoundError` | `NotFoundError` | catalogue method |

The real gap is therefore **semantic mapping and coverage**, not the absence of classes:

1. Almost every execution error inherits `InternalError`, so HTTP/API clients see **500** for validation, not-found, conflict, unsupported-driver and cancellation failures. The code is the only discriminator.
2. Only ~12 of the **410 distinct `GRAPH_*` literals** in `src/**` have a dedicated class. The rest are node failure reasons embedded in generic `GraphExecutionError` throws (for example `GRAPH_HTTP_REQUEST_FAILED`, `GRAPH_MASTRA_TOOL_UNAVAILABLE`, `GRAPH_CREDENTIAL_EXPIRED`).
3. The nine-stage validator accumulates **48 distinct structured issue codes** (`document.*`, `kind.*`, `edge.*`, `connection.*`, `credential.*`, `topology.*`, `capability.*`). Those are correct as batch issues, but the fail-fast path that throws a document rejection collapses them under one class.

### 2.2 Target taxonomy (codes unchanged)

The mapping is by **failure semantics**, not by subsystem. A class may keep its existing `graphCode`; `instanceof` and HTTP status become meaningful.

| Failure family | Examples of codes | Target Decaf base | HTTP | Notes |
|:--|:--|:--|:--:|:--|
| Document/input/parameter/port/edge/connection/topology/cycle | `GRAPH_INPUT_ERROR`, `GRAPH_PORT_ERROR`, `GRAPH_TOPOLOGY_ERROR`, `GRAPH_CYCLE_ERROR`, `document.shape`, `binding.unknown-port`, `edge.type-mismatch`, `connection.duplicate-edge`, `capability.invalid` | `ValidationError` | 422 | The validator's 48 issue codes stay as `issues[]`; the fail-fast wrapper is a `GraphDocumentValidationError`. |
| Missing resource: kind, method, sub-workflow, credential, binary, run, node | `GRAPH_NODE_NOT_FOUND`, `GRAPH_SUB_WORKFLOW_NOT_FOUND`, `GRAPH_CREDENTIAL_NOT_FOUND`, `GRAPH_BINARY_NOT_FOUND`, `GRAPH_RUN_*` not-found | `NotFoundError` | 404 | `GraphNodeNotFoundError` / `GraphNodeMethodNotFoundError` already do this; extend the pattern. |
| Credential/auth/tenancy | `GRAPH_CREDENTIAL_DISABLED`, `GRAPH_CREDENTIAL_EXPIRED`, `GRAPH_CREDENTIAL_TYPE_MISMATCH`, `GRAPH_CREDENTIAL_MISSING`, `GRAPH_CREDENTIAL_PROVIDER_UNSUPPORTED` | `AuthorizationError` (401) for missing/expired/disabled; `ForbiddenError` (403) for tenancy/owner denial | 401/403 | `GraphCredentialAuthorizationError` already extends `AuthorizationError`; add the missing credential-specific subclasses. |
| Conflict: pin/idempotency/queue full/active-delete/run already terminal | `GRAPH_PINNING_ERROR`, `GRAPH_RUN_IDEMPOTENCY_CONFLICT`, `GRAPH_RUN_QUEUE_FULL`, `GRAPH_RUN_DELETE_ACTIVE`, `GRAPH_RUN_CONCURRENCY_LIMIT` | `ConflictError` | 409 | Pinning is an all-or-nothing conflict when a dependency is not pinnable. |
| Cancelled/aborted/timeout/interrupted | `GRAPH_RUN_CANCELLED`, `GRAPH_DELAY_ABORTED`, `GRAPH_MASTRA_EXECUTE_ABORTED`, `GRAPH_HTTP_REQUEST_TIMEOUT`, `GRAPH_DAGSTER_OBSERVE_TIMEOUT`, `GRAPH_RUN_TIMEOUT`, `GRAPH_TRIGGER_TIMEOUT` | `ConflictError` for cancellation/abort; `InternalError` with 408/504 for timeout (no dedicated Decaf class) | 409/408/504 | Keep `GraphBreakSignal` as a control-flow signal, not a failure; it should not be caught by generic failure handling. |
| Unsupported driver/capability/operation | `GRAPH_LOCAL_UNSUPPORTED_NODE_KIND`, `GRAPH_MASTRA_UNSUPPORTED_KIND`, `GRAPH_MASTRA_PERSIST_NOT_SUPPORTED`, `GRAPH_DAGSTER_*_NOT_SUPPORTED`, `GRAPH_*_UNSUPPORTED_OPERATION` | `UnsupportedError` | 501/500 | This is where “Mastra cannot do X” belongs; it must not be a 500 internal error. |
| External service/transport failure | `GRAPH_HTTP_REQUEST_FAILED`, `GRAPH_*_OPERATION_FAILED` (Slack, Jira, S3, etc.), `GRAPH_REDIS_OPERATION_FAILED`, `GRAPH_DAGSTER_RUN_FAILED` | `ConnectionError` (503) for transport/connection; `InternalError` (502/500) for a provider's own failure | 502/503 | A provider 4xx should remain a provider error mapped to `BadRequestError`/`ValidationError`; do not flatten every vendor error to 500. |
| Serialization/parse/schema | `GRAPH_CRYPTO_INVALID_PAYLOAD`, `GRAPH_EXCEL_VALUES_INVALID`, `GRAPH_MASTRA_STRUCTURED_OUTPUT_MALFORMED`, `GRAPH_JSON_*`, `GRAPH_XML_PARSE_FAILED` | `SerializationError` | 500 | Parse failures are not input validation when the payload came from a provider. |
| Code sandbox | `GRAPH_CODE_SANDBOX_*` | `BadRequestError` for user code too long/empty/forbidden token; `InternalError` for compile/runtime/sandbox infrastructure | 400/500 | User code errors should be 400, not 500. |
| Internal invariants/store | `GRAPH_STORE_ERROR`, `GRAPH_EXECUTION_FRAME_MISSING`, `GRAPH_EXECUTOR_NOT_FOUND`, `GRAPH_BACKEND_*` | `InternalError` | 500 | Keep. |

### 2.3 Implementation blueprint (class-per-code, no code changes)

**Step 1 — add a code registry and a class factory.**

```ts
// src/engine/errors/GraphErrorRegistry.ts (new)
import { ValidationError, NotFoundError, ConflictError,
         InternalError, SerializationError } from "@decaf-ts/db-decorators";
import { AuthorizationError, ForbiddenError,
         ConnectionError, UnsupportedError } from "@decaf-ts/core";

export type GraphErrorBase =
  | typeof ValidationError | typeof NotFoundError | typeof ConflictError
  | typeof AuthorizationError | typeof ForbiddenError | typeof ConnectionError
  | typeof UnsupportedError | typeof SerializationError | typeof InternalError;

export interface GraphErrorSpec {
  code: string;                 // existing GRAPH_* literal, unchanged
  name: string;                 // class name
  base: GraphErrorBase;
  status?: number;              // only for timeout/502 variants
}

export function createGraphErrorClass(spec: GraphErrorSpec) {
  return class extends (spec.base as any) {
    readonly graphCode = spec.code;
    constructor(message: string, details?: unknown) {
      super(message, spec.name, spec.status ?? (spec.base as any).prototype?.code);
      this.name = spec.name;
      (this as any).details = details;
    }
  };
}
```

**Step 2 — define the classes for the 12 throw sites and the 410 codes.** Keep the hand-written classes (`GraphCycleError`, `GraphInputError`, …) as named exports and change only their base. For node-level codes, define a `GRAPH_NODE_ERROR_SPECS` table keyed by the existing literal and export a generated class per code, then replace the generic throw helper with `graphError(code, message, details)`. The helper resolves the class from the registry; unknown codes fall back to `GraphExecutionError` (so a new node code cannot break the build, but a test fails if it is unregistered).

**Step 3 — keep structured issues separate.** The nine-stage validator should continue to return `GraphValidationIssue[]`; only the fail-fast `GraphWorkflowDocumentRejectedError` wraps them. Do not turn every issue into a thrown class during batch validation.

**Step 4 — map at the HTTP boundary.** The Nest error filter should use the class's `code` (HTTP status) and expose `graphCode` + `details` in the JSON body. `parseError`-style mapping already exists in `for-http`; reuse it rather than a parallel switch.

**Step 5 — tests.**

- A table-driven test asserts every class's `instanceof` base, `graphCode`, and HTTP status.
- A registry test asserts every `GRAPH_*` literal in `src/**` resolves to a registered class (or an explicitly allowed control signal).
- HTTP contract tests assert 422/404/409/401/403/501/503 for representative failures.
- A compatibility test asserts `GraphBreakSignal` still short-circuits loops and is not reported as a failed run.
- A migration test asserts `GraphRunCancelledError` is a `ConflictError` and cancelling a run does not emit a failure terminal.

### 2.4 Acceptance criteria

- No production throw site uses `new GraphExecutionError(message, "GRAPH_X", details)` for a code that has a typed class.
- Every `GRAPH_*` code is either a class or an explicitly documented control signal/internal fallback.
- HTTP status follows the table above; `graphCode` is unchanged.
- The full error matrix is covered by unit + HTTP integration tests.
- Class names and codes are exported from `src/engine/errors/index.ts`; no consumer breaks.

## 3. Mastra step observability: every node under a step

### 3.1 Observed current state

`MastraWorkflowCompiler` compiles the canonical document into a `@mastra/core` workflow. The current translation is:

| Node family | Current Mastra representation | Step? |
|:--|:--|:--|
| Engine-neutral leaves (data, IO, storage, comms, devops, utility, triggers) | `createStep` via `MastraEngineNeutralStepHandlers.createStep` | **Yes** |
| Mastra-owned `core.agent.*` leaves | `MastraNodeStepAdapter` / `MastraDefaultStepHandlers` `createStep` | **Yes** |
| If / Switch | `createStep` (built-in `buildIfStep`/`buildSwitchStep`, or the class handler) | **Yes** |
| Human approval | `createStep` with `suspend`/`resume` | **Yes** |
| ForEach / While / Until | Native Mastra sub-workflow built with `.map().foreach()/.dowhile()/.dountil()`; the loop node itself is **not** a step | **No (gap)** |
| `core.flow.break` | Unsupported on Mastra (`MASTRA_UNSUPPORTED_NODE_KINDS`) | **No (gap)** |
| Layer routing | `.map(buildLayerRouter)` and `.parallel(steps)` | Not a node step (routing only) |

Evidence: `src/mastra/MastraWorkflowCompiler.ts` `buildNodeStep` (loop branch), `buildLoopWorkflow`/`buildForeach` (native constructs), `wrapStep` (adds `metadata.decafNode` only to non-loop steps), `MASTRA_UNSUPPORTED_NODE_KINDS` in `MastraEngineNeutralStepHandlers.ts`. The engine-neutral and agent leaves do carry `metadata.decafNode = {id, kind}` from `wrapStep`; the loop sub-workflow does not.

### 3.2 Target design

1. **Outer step per loop.** Wrap `buildLoopWorkflow(node)` in a `createStep({ id: node.id, inputSchema, outputSchema, execute: args => loopWorkflow.run(args) })` (or the equivalent Mastra sub-workflow invocation) with `metadata.decafNode`. The body remains a workflow of steps. This gives the loop node its own span/step and preserves the native iteration primitive.
2. **Break as a step.** Implement `core.flow.break` on Mastra as a `createStep` that returns a typed break sentinel/state; the loop executor checks it and exits early. Do not rely on throwing through a native `foreach` body. Add a `GraphBreakSignal`-equivalent to the step result and test it.
3. **Routing is not a node.** Keep `.map(buildLayerRouter)` and `.parallel` as routing, but make the route map carry `decafNode` for the layer so traces show which nodes were skipped/activated. The node step remains the unit of observability.
4. **No node without a step.** Add a compiler assertion: after `compile`, `steps.size === document.nodes.length` and every node id has a step (or a loop wrapper step). The existing `steps` map is the check.
5. **Observability assertions.** In integration tests, assert that every node id appears in the compiled `steps` map and that a run emits a step/span per node (where Mastra exposes the trace). For loops, assert the outer loop step and each body node step.
6. **Capabilities.** Remove `core.flow.break` from `MASTRA_UNSUPPORTED_NODE_KINDS`; update `MASTRA_FEATURE_CAPABILITIES` (`pinning` becomes `SUPPORTED` after §4; `dynamicTopology` remains `NOT-SUPPORTED`; `errorBoundary` can stay `PARTIAL` until proven).

### 3.3 Tests

- Compiler unit test: every document node has a step (128-kind matrix; loop docs included).
- Mastra integration: run a foreach/while/until fixture and assert the loop step plus body steps in the event/trace stream.
- Break test: a foreach body with `core.flow.break` exits early on Mastra and returns collected results.
- Observability test: `MastraEventBridge` maps only real node ids (control/mapping entries filtered) and the per-node span exists.
- Regression: `core.flow.if`/`switch`/`humanApproval` remain steps and still route correctly.

## 4. Pinning on Mastra: decaf layer, n8n semantics

### 4.1 Observed current state

- Local backend: `GraphPinningService` + `GraphPinningPolicy` + `GraphPinningDependencyResolver`; pin/unpin, dependency pin set, all-or-nothing validation, fingerprint keys, binary holders, expiry sweep, `readPinnedValue` on cache hit (`LocalGraphExecutionBackend.ts:529`, `1093`). `GraphExecutionEngine.pinNode/unpinNode/sweepExpiredPins` are public.
- Mastra: `MASTRA_FEATURE_CAPABILITIES` declares `pinning: NOT-SUPPORTED` (“wrapper-managed value adapter only”). `MastraPersistence` routes a `pins` layer to `fs` by default, and the integration run logs show `mastra-pins-persistence-fs` being created, but the `MastraGraphExecutionBackend` never calls `GraphPinningService` and the capability stays negative.
- UI: the editor does not expose a pin control, and capability gating would hide it on Mastra.

### 4.2 Required n8n-like behaviour

| n8n behaviour | Decaf target |
|:--|:--|
| Pin a node's output data | `pinNode({document, plan, result, nodeId, includeDependencies})` through the engine; persist under the decaf value key. |
| Pinned data is reused on the next run | Before executing a node, `readPinnedValue(workflowId, node, inputs, dependencyFingerprints)`; if valid, emit a `pinned` cache hit and skip the step. |
| Pinning includes upstream dependencies | `GraphPinningDependencyResolver.getPinSet`, all-or-nothing; pin dependencies first in topological order. |
| Editing a node/input invalidates the pin | Fingerprint includes kind, parameters, bindings, effective inputs, relevant metadata, dependency fingerprints; UI `ui` state excluded. |
| Unpin explicitly | `unpinNode` deletes the cached value and releases binary holders. |
| Pinned indicator in the editor | Node/edge state from the run/result metadata (`pinned: true`) and a pin action in the node inspection/toolbar. |
| Pin survives restart | `pins` adapter (fs default; host override) writes durable JSON-safe values; binary holders keep files. |

### 4.3 Implementation

1. Wire `GraphPinningService`/`GraphPinningPolicy`/`GraphPinningDependencyResolver` into the Mastra backend (reuse the local implementation; no duplicate).
2. In the Mastra compiler, pass a `pinnedValues` map into the step wrapper: before `execute`, check the pin; after `execute`, write if auto-pin policy says so. For loop steps, pin the loop node’s outputs; body pins are separate keys (document/body node ids).
3. Use the `MastraPersistence` `pins` adapter as the value store (boot it through the existing `MastraEnvironment` config), with `namespace` support.
4. Change `MASTRA_FEATURE_CAPABILITIES.pinning` to `SUPPORTED`; remove the “host value-store wiring only” caveat.
5. Expose pin/unpin through the existing HTTP surface (engine methods already exist; confirm the Nest controller routes) and the editor control.
6. Add a **capability gate**: if a third driver later lacks pinning, the editor hides/disables it; Mastra must now show it.
7. Tests: pin→run→reuse (step not executed), edit parameter→invalidate, dependency pin set, unpin→delete, binary holder survival, restart with fs adapter, Mastra driver parity with local, UI story/Play assertion.

### 4.4 Acceptance criteria

- `pinning` is `SUPPORTED` on Mastra and the feature works through the same service as local.
- A pinned Mastra run executes zero calls for the pinned node and reports `pinned: true`.
- Changing a pinned node or its upstream inputs invalidates the pin.
- Pin/unpin is visible in the editor and documented in the node inspection.
- Tests cover local and Mastra parity plus restart durability.

## 5. Redis/BullMQ pub/sub: performance-first integration transport

### 5.1 Observed current state

- **Run queue:** `GraphRunQueue` defaults to `bullmq` when a Redis/Dragonfly URL exists; `BullMqGraphRunQueue` is documented as the most performant durable variant (`benchmark-run-queues.cjs`; the source comment cites ~851 runs/s vs ~13 for `task-engine`). `inline` is the no-Redis fallback. This part already meets the intent.
- **Run bus:** `RedisGraphRunBus` uses the raw `redis` package (`createClient`) and Redis PUB/SUB for run events/control. `GRAPH_BUS` defaults to `in-process`; `redis` is opt-in. `@decaf-ts/integrations/redis` already provides `RedisAdapter` and `RedisDispatch` (decaf observer pub/sub), but the run bus does not use it.
- There is a duplicate Redis client dependency risk: `as-graph` imports `redis` directly while integrations also owns a Redis client.

### 5.2 Decision

- Keep **BullMQ** for the durable run queue (it is already the performance default).
- For the **run bus**, benchmark the integration-backed candidates and choose the fastest that preserves the existing semantics (ordered replay from the event store, per-run subscription, cross-process cancel):
  1. `@decaf-ts/integrations/redis` `RedisAdapter`/`RedisDispatch` PUB/SUB (decaf-native but integration-owned);
  2. Redis Streams (`XADD`/`XREAD`) for durable fan-out;
  3. BullMQ `QueueEvents`/`Queue` as the event transport (reuse the queue connection);
  4. raw Redis PUB/SUB (current baseline).
- Default to the winner, not to “most decaf native”. If Streams wins, keep PUB/SUB as a low-latency mode behind config. If BullMQ wins, remove the separate bus dependency and share the queue connection.
- Do not change the event store contract: `BusGraphRunEventStore` still replays stored events and de-duplicates by sequence.

### 5.3 Implementation

1. Add a benchmark (extend `scripts/benchmark-run-queues.cjs` or a new `benchmark-run-bus.cjs`) measuring events/s, p50/p99 latency, reconnect/replay behavior, and memory for each candidate.
2. Add `IntegrationRedisGraphRunBus` (or make `RedisGraphRunBus` use the integrations client) with a `kind` and `ping()`; keep the in-process fallback.
3. Wire `GRAPH_BUS`/`GRAPH_BUS_REDIS_URL` through `GraphRunInfrastructure`; add a `GRAPH_BUS_TRANSPORT=auto|pubsub|streams|bullmq` override.
4. Remove direct `redis` usage from `as-graph` if the integrations client covers it; keep one connection pool.
5. Tests: event fan-out across two processes, cancel across processes, replay-from-sequence after a missed message, reconnect, ping/readiness, and a benchmark artifact in the report.
6. Document the chosen default and the fallback order in `03-n8n-parity.md`/engine docs.

### 5.4 Acceptance criteria

- The chosen bus is the fastest measured integration option for the target workload.
- No duplicate raw Redis client in `as-graph`; the bus uses the integration transport.
- Cross-process SSE/cancel tests pass; replay and de-dup semantics are unchanged.
- The benchmark result and the config matrix are recorded.

## 6. Credentials and crypto: generic service, per-credential salt + DB pepper, hot-swappable infra

### 6.1 Observed current state

- `GraphNodeCredentialResolver` (`src/engine/credentials/GraphNodeCredentials.ts`) resolves a `credentialId` through `CredentialService`, then retrieves the secret from `ModelSecretService` (`provider: "model"`) or `FsSecretService` (`provider: "filesystem"`). It fails closed with `GRAPH_CREDENTIAL_*` codes; `credentialRef` is parameter-only (not a wireable port).
- `CredentialService` (`@decaf-ts/integrations/namespaces`) manages `Credential` metadata (tenant/orgUnit/owner, type, secretName, provider, enabled, expiry) and stores the secret value in `ModelSecretService`.
- `ModelSecretService` derives a key from a master `keySecret` with PBKDF2-HMAC-SHA256 (150k default, 100k minimum) using a **per-secret random 16-byte salt** (`CryptoService.deriveKeyFromSecret`), stores `encryption: {keyId, iv, salt}` on the `Secret` row, and encrypts with AES-GCM-256. This is per-secret salt, but there is **no pepper**.
- `FsSecretService` uses the same `CryptoService`, per-secret salt in the envelope, and AES-GCM. `AwsSecretService` and `KubernetesSecretService`/`OnePasswordSecretService` exist in `integrations/src/secrets/**`; `InfraCredentialBootstrap` seeds infra credentials into an `InfraSecretStore` (FS by default).
- There is no `GraphNodeCredential` model in as-graph; the generic `Credential` model is the current metadata type.

### 6.2 Target design

**A. `GraphNodeCredential` model/service.**
- Define `GraphNodeCredential` as a namespaced **extension of the generic `Credential`** (same table or a `graph_node_credentials` table with the credential id as FK) carrying `credentialType`, `provider`, `secretName`, `enabled`, `expiresAt`, `tenant/orgUnit/owner`, and graph-specific `metadata` (e.g. allowed node kinds). It must not store secret values.
- `GraphNodeCredentialService` extends the generic `CredentialService`; the engine resolver depends on the **generic port** (`getCredential`, `markCredentialUsed`) and does not import a graph-only implementation. This keeps graph credentials reusable by any module.
- Provider resolution becomes a registry: `model` (user runtime), `filesystem` (infra default), `aws` (planned/available), `kubernetes`, `onepassword`. Unknown provider fails closed with `GRAPH_CREDENTIAL_PROVIDER_UNSUPPORTED`.

**B. Crypto: per-credential random salt + server pepper.**
- Keep AES-GCM-256 with a random 12-byte IV per encryption.
- Keep the per-credential random salt (already present) and make it explicit in the credential/secret metadata; never reuse a salt.
- Add a **server-provided pepper** stored in the DB (not next to the ciphertext in the same row if the DB is the threat boundary; the user’s requirement is DB-stored, so use a separate `secret_peppers` table with `id`, `scope` (global/tenant), `value` (encrypted with a KMS/master key), `createdAt`, `rotatedAt`, `enabled`). The KDF becomes `PBKDF2(secret, salt || pepper, 150k, sha256)` or `HKDF(PBKDF2(secret, salt), pepper)`; the exact composition is a security review decision, but it must be domain-separated and versioned.
- Persist `pepperId` + `kdf`/`version` in `Secret.encryption` so rotation is possible: decrypt with the recorded pepper version, re-encrypt with the active pepper. A pepper rotation job re-wraps secrets without changing the plaintext.
- Use `CryptoService` (the best `@decaf-ts/crypto` option) rather than the local `ModelSecretCrypto` copy; delete the duplicate `ModelSecretCrypto` or make it delegate to `CryptoService`.
- Add `CryptoService.deriveKeyFromSecret(secret, salt?, pepper?)` (or a new `deriveKeyWithPepper`) and tests for salt uniqueness, pepper change, wrong pepper, rotation, and AAD binding (credential id/type as AAD).

**C. Hot-swappable infra secret service.**
- Define a `InfraSecretService` port in `integrations/src/secrets/core` (store/retrieve/delete/exists/rotate) and a resolver that picks by provider.
- Default to `FsSecretService` for infra credentials (as today), with `AwsSecretService` as the planned production provider; add `KubernetesSecretService`/`OnePasswordSecretService` as available options.
- `GraphNodeCredentialResolver` must not hard-code `model|filesystem`; use the registry. User/runtime credentials default to `model`; infrastructure credentials default to `fs`; the host can override per credential type.
- `InfraCredentialBootstrap` stays the idempotent seeder; add the AWS backend and a config/env switch.

### 6.3 Tests

- Unit: `GraphNodeCredential` model/service CRUD, tenant/orgUnit/owner scoping, provider registry, fail-closed codes.
- Crypto: per-credential salt uniqueness, pepper required/mismatch, pepper rotation, AES-GCM tamper/AAD, versioned decrypt.
- Integration: model + FS + AWS (mocked/localstack) stores; credential-gated node execution; cross-tenant isolation; no secret in logs/results.
- Migration: existing `Secret` rows without `pepperId` decrypt with the legacy path and are re-wrapped on rotation.
- Negative: missing/disabled/expired/type-mismatch/unavailable provider all map to the typed GraphError classes from §2.

### 6.4 Acceptance criteria

- `GraphNodeCredential` extends the generic integrations credential/secrets service; the engine depends on the generic port.
- Every user/runtime credential uses a unique random salt plus a DB-stored server pepper; the pepper version is recorded and rotatable.
- Infra credentials use a hot-swappable secret service, default FS, with AWS planned/available.
- No secret is persisted in the workflow document or returned in a node result.
- Tests cover model/fs/aws, rotation, tenancy, and fail-closed paths.

## 7. Full Mastra API wrapping, in `as-graph/mastra`

### 7.1 Location and layering

- All new wrappers live under **`as-graph/src/mastra/**`** (the `as-graph/mastra` subpath), never in `for-angular`, never in a new package. Existing wrappers stay where they are; new code follows the same module.
- The wrapper is a **decaf facade over the full original Mastra API**, not a re-implementation: it exposes Mastra’s objects/behaviours through decaf models, services, contexts, repositories, validation and error types, and adds decaf security layers (credential resolution, tenancy/RLS, fail-closed capability checks, JSON-safe document boundary, observability).
- Declarative-first: every wrapper option must be expressible through `GraphWorkflowDocumentBuilder`/`GraphFlowBuilder` and the node decoration API; a wrapper option that is only a UI toggle is not allowed (handbook §3.8).

### 7.2 Coverage target

The full `@mastra/core` public surface must be mapped in a **single capability/coverage table** with one of: `WRAPPED`, `PARTIAL`, `EXTENSION-POINT`, `NOT-SUPPORTED` (with a reason). The current table in `05-mastra-wrappers.md` covers the main abstractions; the amendment adds the missing rows:

| Mastra area | Target |
|:--|:--|
| `Agent`, `Tool`, `Workflow`, `Step`, `Memory`, `Storage`, `VectorStore`, `RAG`, `Processors`, `Guardrail`, `Scorer`, `Eval`, `Observability`, `Channels`, `Voice`, `MCP`, `HITL` | Keep/complete existing wrappers; add missing options and tests. |
| `Workspace`/sandbox | First-class `GraphWorkspaceModel` + `MastraWorkspaceService` + `core.agent.workspace`; remove `workspace!: unknown`. |
| `Knowledge` | `GraphKnowledgeBase` model/service in integrations + `core.agent.knowledge`. |
| `A2A` | Integrations A2A client + `core.agent.a2a`. |
| `Browser` | Integrations browser service + `core.io.browser`. |
| `Datasets`/eval runs | Dataset models + eval-run service. |
| `Background tasks` | Adapter to decaf `core/tasks` (prefer reuse). |
| `Signals`/`notifications`/`classifier`/`relevance` | Wrapper + node/service only if a concrete workflow needs it; otherwise `NOT-SUPPORTED` with reason. |
| `Cache` | General decaf cache service over Mastra cache. |
| `Auth` | Engine auth + integrations Nest/Keycloak; document the boundary. |
| `Deployer`/`harness`/`editor`/`agent-builder/ee` | `NOT-SUPPORTED` or `EXTENSION-POINT` with reason; do not fake. |

### 7.3 Wrapping rules

1. Reuse decaf `Model`, `Repository`, `ModelService`, `Adapter`, `Context`, `Service`, `@decaf-ts/integrations`; no parallel stack.
2. JSON-safe config only in documents/manifests; live Mastra instances are built at execution time.
3. Credentials through `GraphNodeCredentialResolver`; never `process.env` inside a node.
4. Fail closed on unbound providers; map errors through §2.
5. Add a capability row for every wrapper; the editor gates controls by capability.
6. A wrapper is done only with unit + driver integration + declarative builder + (where applicable) Storybook/UI story + docs.

## 8. Integration testing and Jest configuration

### 8.1 Required matrix

| Layer | Scope | Gate |
|:--|:--|:--|
| Unit | Every node kind, manifest/port schema, planner, topology, conditions, value store, error registry, pinning, credentials/crypto, compiler step coverage | `npm run test:unit` (plus `test:unit:pdf`) |
| Integration — local | Real engine + nodes + fixtures; pinning; credentials; sub-workflows; error → HTTP mapping | `npm run test:integration:standard` |
| Integration — Mastra | Engine-neutral parity, agent family, loop/break steps, pinning parity, observability, resume/suspend | `npm run test:integration:mastra` |
| Integration — Dagster | Read/replay deployment surface | `npm run test:integration:dagster` |
| Integration — Backend | Nest controllers, auth, SSE, run queue/bus | `npm run test:integration:backend` |
| Live vendor | Credential-gated provider suites (S3, SMTP/IMAP, Slack, etc.) with loopback/live matrix labels | `npm run test:integration` with prepared secrets |
| E2E/UI | Graph run lifecycle, Storybook stories, i18n screenshots | `npm run test:e2e` + Storybook play + Playwright |
| Dist | `TEST_TARGET=lib|dist` | `npm run test:dist` |

### 8.2 Jest transform fix (validated in this audit)

The original 7 suites blocked on `https-proxy-agent` now pass with this transform set (the chain also pulls `agent-base`, `proxy-agent-negotiate`, `@typespec`, `@azure`, `@google-cloud`):

```js
transform: {
  ...base.transform,
  "node_modules/.*(proxy|agent|negotiate).*\\.js$": "ts-jest",
  "node_modules/@typespec/.+\\.(js|ts)$": "ts-jest",
  "node_modules/@azure/.+\\.(js|ts)$": "ts-jest",
  "node_modules/@google-cloud/.+\\.(js|ts)$": "ts-jest",
},
transformIgnorePatterns: [
  "node_modules/(?!(jose|@mastra|@ai-sdk|@workflow|@nestjs|@typespec|@azure|@google-cloud|.*proxy.*|.*agent.*|.*negotiate.*)/)",
],
```

This was applied as a **scratch config** (`/tmp/jest.saa2539.cjs`) to avoid changing product code; the recommendation is to merge it into `as-graph/jest.config.cjs` as the first implementation task. A narrower alternative is to upgrade to Node ≥24.9 (native `require(esm)`) or pin the affected integrations dependency tree.

### 8.3 Evidence runs in this amendment (2026-12-05)

| Run | Result |
|:--|:--|
| Previously blocked unit suites: `GeneralEngineNodeManifests`, `IoNodeKinds`, `GraphExecutionEngine`, `GraphBuiltInRegistrations`, `SwitchFlowNode`, `GraphValidationContracts`, `GraphBuiltInPortSchemas` | **6 suites / 162 tests passed** with the transform fix |
| Integration: `engineContracts`, `engine-workflows`, `MastraEngineNeutralParity`, `MastraParallelTopology`, `validate-run-parity` | **5 suites / 40 tests passed** |
| Integration: `GraphPinning` unit, `GraphNodeCredentials` unit, `MastraFixtureExecution`, `MastraFixtureTerminalRuns`, `GeneralEngineFlowLive` | **5 suites / 111 tests passed** |
| Integration: `DataTransformLive`, `ioNodes` | **PASS** |
| Integration: `commsNodes`, `credentialFailClosed` | **2 suites failed** on live-service connection refusal (`ECONNREFUSED 127.0.0.1:59000`, SMTP/IMAP), not node logic; 29 passed, 3 failed, 6 skipped |
| n8n UI | **Booted Docker `n8nio/n8n:2.48.0`** and captured 13 screenshots (see `09-ui-expert-review.md`); no n8n source changed |

### 8.4 Test work to add

- Registry test for every `GRAPH_*` code and error class (§2).
- Compiler step-coverage test for every node kind on Mastra (§3).
- Pinning parity tests local vs Mastra (§4).
- Bus benchmark + cross-process fan-out/cancel/replay (§5).
- Credential/crypto salt+pepper/rotation/provider tests (§6).
- Storybook coverage test (backend kinds vs `NODE_WORKFLOWS`) (§7/`07`).
- UI play tests for the must-implement controls (§9).
- A CI job that runs the live matrix only when the credential gate is set, and marks stub vs live explicitly.

## 9. Implementation backlog (open tasks after the architecture is stable)

These are **open tasks**, not report deliverables. They are ordered so the architecture items land before breadth items.

| ID | Task | Layer | Depends on | Acceptance |
|:--|:--|:--|:--|:--|
| A1 | Typed GraphError hierarchy + code registry | as-graph/errors | — | §2 acceptance |
| A2 | Mastra step-per-node (loops + break) | as-graph/mastra | A1 | §3 acceptance |
| A3 | Pinning on Mastra (decaf layer) | as-graph/mastra + engine | A2 | §4 acceptance |
| A4 | Bus benchmark + integration transport | as-graph/engine + integrations/redis | — | §5 acceptance |
| A5 | `GraphNodeCredential` + salt/pepper + infra resolver | as-graph + integrations/secrets | A1 | §6 acceptance |
| A6 | Full Mastra API wrapper coverage table + missing wrappers | as-graph/mastra | A2/A3/A5 | §7 acceptance |
| B1 | Approved n8n core ports: SplitInBatches, Wait modes, Merge modes, StopAndError, Compression, TOTP, generic SSH, IMAP, RSS/iCalendar/local-file triggers, local Git | nodes + integrations | A2 | `03-n8n-parity.md` §9 |
| B2 | Fixtures + Storybook story for every node kind | as-graph/workflows + for-angular/stories | B1 per family | `07` acceptance |
| B3 | Long-tail SaaS connectors (demand-driven; start Notion/ClickUp/Trello, Salesforce/HubSpot) | integrations + nodes | B1 | one service + thin node + fixture + contract test each |
| C1 | UI must-implement list (per-node test, disable, expression UX, run-data modes, import/export, templates, expand/collapse, zoom) | for-angular | A2/A3 | §9/`09-ui-expert-review` acceptance |
| C2 | Editor option ⇒ declarative counterpart checklist enforced | for-angular + as-graph builders + docs | C1 | every control has a builder/decoration path + test |
| C3 | Publish/draft UI (backlog; exclude versioning) | for-angular + backend | C1 | explicit publish lifecycle or remove the dead control |
| D1 | n8n-style node versioning (backlog; excluded for now) | as-graph document/model | B1 | decision + migration story |
| D2 | Live vendor matrix in CI | tests/integration | A5 | credential-gated job + report |

## 10. Cross-references

- Per-node Storybook mapping and gap recipe: `07-storybook-coverage.md`.
- Approved n8n port list and backlog: `03-n8n-parity.md` §9.
- UI expert review, n8n boot evidence, minimalism directions, and the declarative gate: `09-ui-expert-review.md` and `04-ui-analysis.md`.
- Mastra wrapper inventory and the new-wrappers-live-in-`as-graph/mastra` rule: `05-mastra-wrappers.md`.
- Findings and per-node gaps: `06-findings.md`.
