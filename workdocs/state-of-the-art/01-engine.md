# 01 — How the GraphEngine Works (and its drivers)

> Revision-pinned audit for SAA-2539. Sources: `as-graph/src/**` at `d776999`, architecture handbook `08-frontend-engines.md` §3.8 and `07-integrations.md`, and the runtime manifest dump. Observed evidence is separated from inference and recommendation throughout.

## 1. Where the engine sits

`@decaf-ts/as-graph` is the **single canonical home** of the graph execution engine. Per the architecture handbook (`07-integrations.md` §2.8/§11, `08-frontend-engines.md` §3.8) and the SAA-503/SAA-509 cutover:

- the frontend-safe contracts (`GraphWorkflowDocument`, manifests, port schemas, run wire contracts, `GraphExecutionStateMapper`) are exported only from `@decaf-ts/as-graph/shared`;
- the execution engine and NestJS serving layer are backend-only (`@decaf-ts/as-graph`, entry `lib/cjs/nest/graph/main.cjs` via `bin.as-graph-server`);
- `for-angular` imports **only** `/shared` and reaches execution over HTTP/SSE. No node constructor, adapter, or engine code may reach the browser (enforced by the for-angular bundle wall).

The engine is a Decaf `ClientBasedService` (`src/engine/execution/GraphExecutionEngine.ts:306`). Node behaviour is declared once, as an `@node`-decorated `GraphNode` class; the catalogue derives the manifest **and** the executor from the same class (`src/node/base.ts`). This is the structural guarantee that palette shape and runtime behaviour cannot drift.

```
GraphWorkflowDocument (canonical, persisted)
      │  nine-stage validation + resolution against a trusted catalogue
      ▼
GraphResolvedWorkflow
      │  planner → topological layers
      ▼
GraphExecutionPlan (nodes, edges, layers, in/out maps)
      │  delegated to a pluggable GraphExecutionBackend
      ▼
GraphExecutionResult (+ sequenced events, persisted run, snapshots)
```

## 2. Execution model

### 2.1 The document is the only source of truth

The editor projects a `GraphWorkflowDocument`; every canvas gesture is a document command; the same document is POSTed to `POST /graph/runs`. The engine never re-implements editor semantics — it validates and resolves the document it is given. This is why "displayed state" and "executed state" cannot silently diverge (handbook §3.8).

### 2.2 Node behaviour: one class per kind

Each built-in kind is a class extending `GraphNode` (`src/node/base.ts`), decorated with `@node(kind, {...})` for catalogue metadata and `@input`/`@output`/`@port` for ports. `execute(request, context)` is an **instance** method so configuration is hydrated from the workflow document into decorated properties (`graphNodeConfig()` flattens `metadata` ← `parameters` ← persisted `state`, with `loop` appended). Nodes read `this.*`, not hardcoded workflow values.

### 2.3 Lifecycle of a run

`GraphExecutionEngine.execute()` (`src/engine/execution/GraphExecutionEngine.ts:655`) performs, in order:

1. **Auth & abort** — resolves the caller, checks workflow/node namespace authorization when enabled, honours cancellation/budget.
2. **Nine-stage validation** — `GraphWorkflowDocumentValidator` (`src/engine/validation/GraphWorkflowDocumentValidator.ts:205`), see §3.
3. **Planning** — `GraphExecutionPlanner.plan()` (`src/engine/planning/GraphExecutionPlanner.ts:62`) builds `GraphExecutionPlan` with topological layers.
4. **Input seeding** — workflow input values enter the value store.
5. **Delegate to backend** — the facade passes `{document, plan, inputs, options, events}` to the active `GraphExecutionBackend`; it owns validation, resolution, auth, planning and event sequencing for **every** backend.
6. **Result assembly** — the backend returns a `GraphExecutionResult`; binaries are dehydrated to store references at serialization boundaries.

### 2.4 How a node's inputs are assembled (local backend)

`LocalGraphExecutionBackend.executeNode()` (`src/engine/execution/LocalGraphExecutionBackend.ts:489`) and its helpers implement the reference semantics:

- **Routed edges** — values are read from the producing node's output port. Branch joins use `mergeFanInValues()`: mutually-exclusive branch outputs pass through; multiple list fan-ins flatten in edge order; mixed/scalar fan-ins take the last defined value (`LocalGraphExecutionBackend.ts:171`).
- **Literal bindings, value templates, expression bindings** — resolved through `GraphNodeRequestResolution`, with user code evaluated only in the configured `CodeSandboxEvaluator` (isolate), never in the host.
- **Manifest defaults** — used only when no incoming value exists.
- **Configuration vs data separation** — parameters and credentials are kept separate from input data; ports the manifest marks `configurable` may be overridden by an incoming edge value.
- **Disabled nodes** — execute in "disabled" semantics (pass-through/emit per kind) without being treated as errors.
- **Inactive branch nodes** — skipped, with an explicit skipped state event, when a branch predicate did not activate them.
- **Output validation** — executor outputs are validated against the effective output manifest before routing.
- **Binary hydration** — incoming binary references hydrate to payloads; outgoing payloads dehydrate to store references.

### 2.5 Events, runs, snapshots

- **Events** — every transition is a `Partial<GraphExecutionEvent>` reported to a facade-owned sink; the facade enriches with run/node/path, assigns id/sequence/timestamp, records it, and dispatches to observers (`GraphExecutionBackend.ts:156`). The run log is a `GRAPH_RUN_LOG` event streamed over SSE.
- **Runs** — `GraphRunService`/`GraphRunExecutor` (`src/engine/runs/`) create, track, cancel, observe; queues and buses are pluggable (`TaskEngineGraphRunQueue`, `BullMqGraphRunQueue`, `RedisGraphRunBus`).
- **Snapshots** — `GraphExecutionSnapshotMapper` maps run state for inspection.
- **Pinning** — `GraphPinningService` with dependency fingerprinting; pinned values short-circuit execution and invalidate when dependency fingerprints change (`src/engine/pinning/`).

## 3. The nine-stage validation gate

`GraphWorkflowDocumentValidator.validate()` runs these stages in normative order (`GraphWorkflowDocumentValidator.ts:286` onward) and returns structured `issues` plus a `resolved` workflow only when valid:

| Stage | What it checks |
|:--|:--|
| 1 | Document structure: unique node/edge/input/output ids, document size/nesting limits, recursive validation of every loop body |
| 2 | Kind resolution against the **trusted** backend catalogue (unknown kind fails) |
| 3 | Parameters: declared-ness, required presence, typing, enum membership, credential-reference shape, cross-satisfaction (a required parameter may be satisfied by an incoming configurable port) |
| 4 | Dynamic ports: binding ids refer to effective (expanded) ports |
| 5 | Edge endpoints: existence, direction, type compatibility |
| 6 | Connection policies and connection counts (manifest `connectionPolicy`) |
| 7 | Topology: acyclicity (Kahn), binding satisfaction, required-value satisfiability (every required workflow output reachable) |
| 8 | Credential-reference authorization (pluggable `credentialAuthorizer`) |
| 9 | Capability validation: declared manifest capabilities permitted by the active backend |

Loop-body graphs are validated recursively with merged, path-prefixed issues. This is the reason a document that runs on the local interpreter can be proven runnable (or honestly rejected) on a remote driver before any side effect.

## 4. Drivers (execution backends)

A driver implements `GraphExecutionBackend` (`src/engine/execution/GraphExecutionBackend.ts:226`): `initialize`, `local`, optional `nodeRegistrations`, `unsupportedNodeKinds`, `documentValidation`, required `codeMode`, optional `capabilities`, `listWorkflows`/`getWorkflow`/`seedWorkflows`, `execute`, `cancel`, `resume`, `release`, `dispose`. Backends register in `GraphExecutionBackendRegistry`; a host selects one through `GraphExecutionEngineConfig.backend`.

### 4.1 Local driver — the reference interpreter

`LocalGraphExecutionBackend` (`src/engine/execution/LocalGraphExecutionBackend.ts:184`).

| Property | Value |
|:--|:--|
| `local` | `true` (in-process) |
| `codeMode` | `hostSide` — code is evaluated in the facade `CodeSandboxEvaluator`, failing closed with `GRAPH_CODE_SANDBOX_NOT_CONFIGURED` when absent |
| `documentValidation` | `canonical` |
| Workflows | lists/looks up through the host `workflowStore` (`GraphWorkflowService`), optionally seeded at boot |
| Pinning | native (dependency-fingerprint aware) |
| Unsupported kinds | none by construction (but Mastra-only `core.agent.*` kinds fail closed via `GraphNodeEngineRequirements`) |

It is the behavioural reference every other driver is compared to.

### 4.2 Mastra driver — `@mastra/core`-translated execution

`MastraGraphExecutionBackend` (`src/mastra/MastraGraphExecutionBackend.ts:234`).

| Property | Value |
|:--|:--|
| `local` | `false` |
| `codeMode` | `hostSide` — code surfaces still evaluate in the facade sandbox, not inside Mastra |
| Node ownership | registers every Mastra-owned kind from `MASTRA_NODE_MANIFESTS_BY_KIND`; the facade merges these into the catalogue for this backend |
| Unsupported kinds | `MASTRA_UNSUPPORTED_NODE_KINDS = ["core.flow.break"]` (`src/mastra/MastraEngineNeutralStepHandlers.ts:66`) — a Mastra `foreach` cannot be interrupted from its body |
| Engine-neutral kinds | every built-in kind except `MASTRA_ENGINE_NEUTRAL_EXCLUDED_KINDS` (loops, human approval, break) runs through `createMastraEngineNeutralStepHandlers`, invoking the class's own `execute()` with the same request resolution as the local engine — there is no second implementation |
| Flow/loop kinds | the compiler translates `if`/`switch` into native branch constructs, `foreach`/`while`/`until` into native loop constructs, and parallel layers into `workflow.parallel(...)` groups with port-identity fan-in |
| Resume | native Mastra suspend/resume exposed through the optional `resume?()` extension; untrusted payloads validated by `MastraResumeGuard` |
| Management | `MastraWorkflowManager` supports create/update/delete/serialize against the real runtime; `addDynamicWorkflow` persistence is **NOT-SUPPORTED** (canonical translation emits host code steps) |
| Storage | layered persistence: workflows via the as-graph adapter; replays versioned-with-restore on fs; cache ledger on ram; pins on the host value adapter (`MastraPersistence`) |
| Observability | Langfuse is the default always-present exporter; a dedicated OUR-node exporter isolates decaf node signals from engine internals (`MastraObservability`) |
| Pinning | **NOT-SUPPORTED** natively — wrapper-managed value adapter only |

The full capability table is `MASTRA_FEATURE_CAPABILITIES` (`src/mastra/MastraCapabilities.ts`), exported so hosts and the editor can surface honest limitations rather than probing. Key verdicts: declarative document, node executor by kind, graphical conditions, code-mode conditions (host-side), while/until, foreach, parallel, parameters/state bindings, runs/snapshots/observables, engine observability, layered persistence, human approval, agent LLM node, embeddings, vector stores, memory storage, processors, guardrails, HITL, schedule trigger, RAG chains, metrics — **SUPPORTED**; edge state events, suspend/resume, channels, MCP, voice, dynamic topology, ai step surfaces — **EXTENSION-POINT**; pinning, workflow persist, dynamic topology — **NOT-SUPPORTED**; error boundary — **PARTIAL**.

**Mastra abstractions wrapped today** (see `05-mastra-wrappers.md` for the mapping): Agent, SubAgent, Tool/ToolSelector, Hook/ToolDeny/Delegation, Skill/SkillSelector, Sandbox, Scorer/ScorerSelector, Memory/MemorySelector, Embedding, VectorStore, Retriever, Chunking, Rerank, QA/Basic/Summarization chains, StructuredOutputParser, InformationExtractor, LangChain code, Input/Output processors, Guardrail, HITL, MCP trigger, Slack/Discord/Telegram/Teams triggers and responses, Voice, schedule trigger, storage wiring, observability, metrics/eval models.

### 4.3 Dagster driver — a read-only deployment counterpart, not a node driver

`DagsterGraphExecutionBackend` (`src/dagster/DagsterGraphExecutionBackend.ts:364`).

This is the most important correction to the task's framing: **Dagster is not a node execution driver**. There is no Dagster node family and the wrapper never authors a Dagster workflow, op, or Python source.

| Property | Value |
|:--|:--|
| `local` | `false` |
| `codeMode` | `unsupported` (fails closed) |
| `documentValidation` | `deployment` — the backend re-reads and binds the authoritative deployment artifact; catalogue kind resolution does not apply |
| Listing / inspection | supported over a wired `DagsterClient` (`listJobs`/`getJob`) |
| Execute existing workflow | supported **only** behind `executionEnabled: true`; launches a run of an already-deployed job bound by workflow id; fails closed with `GRAPH_DAGSTER_EXECUTION_NOT_ENABLED` |
| Replay existing run | supported behind the same gate; cross-job run ids rejected |
| Authoring (nodes, if/switch, foreach, loops, suspend/resume, HITL, code mode, schedules, sensors, custom kinds) | **not_supported** |

So the "dagster counterpart" is a **read/observe/replay adapter over deployed Dagster jobs**, deliberately narrower than the local and Mastra graph engines. It demonstrates that the engine's `GraphExecutionBackend` seam is general enough to surface a foreign orchestrator honestly, but it does not make as-graph a Dagster authoring engine.

## 5. Engine-owned services and collaborators

| Area | Modules |
|:--|:--|
| Catalogue & registration | `engine/catalog/GraphNodeCatalogue`, `GraphNodeManifestResolver`, `GraphNodeMethodRegistry`, `GraphBuiltInRegistrations` |
| Executor registry | `engine/registry/GraphNodeExecutorRegistry`, `GraphNodeExecutorResolver` |
| Planning | `engine/planning/GraphExecutionPlanner`, `GraphTopology`, `GraphDependencyTopology`, plan node/edge/layer |
| Validation | `engine/validation/*` (nine stages, port-schema resolver, connection policy, credentials, limits) |
| Value/data store | `engine/store/GraphValueModel`, `GraphValueRepository`, `GraphCachedValue`, `GraphDataTableModel/Repository` |
| Binary store | `engine/binary/GraphBinaryStore`, `BlobGraphBinaryStore`, `GraphBinaryAccess`, environment factory |
| Credentials | `engine/credentials/GraphNodeCredentials` + `GraphNodeCredentialResolver` (host supplies integration services) |
| Auth | `engine/auth/GraphAuth`, `GraphAuthValidator`, `GraphNamespace` |
| Pinning | `engine/pinning/GraphPinningService`, policy, dependency resolver, metadata |
| Runs | `engine/runs/GraphRunService`, `GraphRunExecutor`, `GraphRunDataStore`, queues (`TaskEngine`, `BullMq`), buses (`RedisGraphRunBus`), event publisher, quotas, fingerprint, converters |
| Events | `engine/events/GraphExecutionEventEmitter`, `Factory`, `Observer` |
| Snapshots | `engine/snapshots/GraphExecutionSnapshotMapper` |
| Telemetry | `engine/telemetry/GraphTelemetry` |
| Services / host services | `engine/services/GraphWorkflowService`, `GraphNodeModelService`, `GraphRunModelService`, `GraphEnvironment` |
| NestJS serving | `src/nest/graph/**` — run, workflow, catalogue, engine, health controllers; host; capability service; bootstrap |

### 5.1 HTTP surface (NestJS)

| Method / path | Purpose |
|:--|:--|
| `POST /graph/runs` | create a run (`202` + `eventsUrl`/`resultUrl`) |
| `GET /graph/workflows/:workflowId/runs` | list runs for a workflow |
| `GET /graph/runs/:runId` | run status/result |
| `GET /graph/runs/:runId/events` (`@Sse`) | replay + live event stream |
| `GET /graph/runs/:runId/binary/:binaryId` | stream a run binary |
| `DELETE /graph/runs/:runId` | cancel a run |
| `PUT /graph/workflows/:workflowId` | persist a canonical document |
| `GET /graph/workflows` / `GET /graph/workflows/:workflowId` | list / read |
| `POST /graph/workflows/validate` | run the nine-stage gate without executing |
| `GET /graph/node-types` / `:kind` / `:kind/icon` | palette catalogue |
| `POST /graph/node-types/:kind/resolve` / `.../methods/:method` | resolve a kind / invoke a manifest method |
| `GET /graph/engines` / `:engineId` / `:engineId/workflows[/:id]` | engine capability manifest and per-engine catalogue |
| `GET /graph/health/live` / `health/ready` / `metrics` | liveness/readiness/metrics |

### 5.2 Services that live in `integrations` (per the task's "reusable services in the integration module" rule)

Integration-backed node families never embed provider SDK logic. They boot a reusable `@decaf-ts/integrations` service with explicit config and resolve credentials through the engine credential service — the node is a thin canonical adapter. Evidence: `src/node/comms/*/node.ts` imports `@decaf-ts/integrations/comms/*`; IO nodes import `@decaf-ts/integrations/io/*`; storage nodes import `@decaf-ts/integrations/blob/*` or `@decaf-ts/integrations/redis`; devops nodes import `@decaf-ts/integrations/devops/*` or `/sftp`. This is exactly the architectural intent (handbook `07-integrations.md`).

## 6. Comparison: local vs Mastra vs Dagster

| Dimension | Local | Mastra | Dagster |
|:--|:--|:--|:--|
| Model | in-process interpreter | compiled to `@mastra/core` workflows | deployed-job adapter |
| Node catalogue | 89 engine-neutral kinds | 89 neutral (minus `break`) + 39 agent kinds | deployed jobs only |
| Authoring | yes | yes (translated) | no |
| Code-mode | host-side sandbox | host-side sandbox | unsupported |
| Pinning | native | wrapper value adapter only | n/a |
| Suspend/resume | via snapshots | native Mastra | n/a |
| Human approval | node | native Mastra construct | not supported |
| Loops | interpreter loops | native Mastra loop constructs | not supported |
| Observability | engine events/telemetry | Langfuse + OUR-node exporter | Dagster UI/GraphQL |
| Storage | Decaf adapter | layered (adapter/fs/ram) | Dagster instance |
| Parity risk focus | reference | node coverage, RAG/agent gaps, channels | intentionally narrow |

## 7. Configuration and environment

- `GraphExecutionEngineConfig` (`GraphExecutionEngine.ts:170`): registry, catalogue, validator, limits, credential authorizer, auth, planner, backend, workflow store, seeds, value adapter, event emitter, default options, code sandbox, binary store, `onEngineCreated`, node credential services.
- Backend selection: `GraphExecutionBackendRegistry.current` or explicit `backend`; `start:backend:{local,mastra,dagster}` scripts select via `GRAPH_BACKEND_ENGINE`.
- Key env read by the engine/host (per handbook §3.9): `GRAPH_BACKEND_URL` (for-angular client, default `http://localhost:3000`), `GRAPH_BACKEND_PORT`/argv (server, default `3000`, binds `127.0.0.1` only), `GRAPH_HISTORY_LIMIT`, `GRAPH_AUTOSAVE_DEBOUNCE_MS`. HTTP node hard limits come from `engine/constants.ts`.

## 8. Observed evidence vs inference

- **Observed:** engine lifecycle, nine stages, planner, backend contract, local semantics, Mastra capability table and unsupported kind, Dagster read-only gate, HTTP routes, service modules — all read directly from source paths cited above.
- **Observed (runtime):** 128 manifests dumped from the built library (`appendix-node-catalogue.md`); 105 unit assertions across manifest compilation, Mastra node registry, planner, topology, condition evaluator, value store and Mastra compiler passed in this audit (see `README.md` evidence map). Seven suites that transitively import `@decaf-ts/integrations` could not start because Jest hits an ESM-only `https-proxy-agent` under the concurrent workspace's `integrations/node_modules` — an environment/toolchain issue, not a graph behaviour failure.
- **Inference:** "Mastra rivals n8n" is analysed by node/functionality coverage in `03-n8n-parity.md`, not by benchmark; no performance claims are made.
- **Recommendation:** see `06-findings.md`.

## 9. Amendment: driver guarantees (2026-12-05)

The user’s amendment tightens the driver contract beyond the state described above. These are the target guarantees; the implementation design, tests and acceptance criteria are in `08-architecture-amendments.md`.

1. **Mastra step guarantee.** Every node must execute under a Mastra `createStep` (at least one), including `core.loop.foreach/while/until` and `core.flow.break`. The current loop translation uses native `.foreach()`/`.dowhile()`/`.dountil()` sub-workflows and `core.flow.break` is unsupported; both are gaps to close (`08` §3). This is required for Mastra observability, not just parity.
2. **Pinning parity.** Pinning is a decaf layer on top of Mastra and must behave like n8n: pin/unpin, dependency pin set, reuse pinned outputs, invalidate on fingerprint/input change, survive restart through the `pins` adapter, and show the pinned state in the editor. The current capability says `NOT-SUPPORTED`; that must change to `SUPPORTED` (`08` §4).
3. **Typed errors.** Every thrown graph failure must be a concrete Decaf error class with the existing `GRAPH_*` code, mapped to the semantic base (`ValidationError`, `NotFoundError`, `ConflictError`, `AuthorizationError`, `ForbiddenError`, `UnsupportedError`, `ConnectionError`, `SerializationError`, `InternalError`) so HTTP status is meaningful (`08` §2).
4. **Credentials/crypto.** `GraphNodeCredential` extends the generic integrations credential service; user/runtime credentials use the best `@decaf-ts/crypto` option with per-credential random salt + server-provided DB pepper; infrastructure credentials use a hot-swappable secret service (default FS, AWS planned) (`08` §6).
5. **Pub/sub.** The durable run queue stays BullMQ (already the performance default); the run bus must use the most performant integration transport, selected by benchmark, not the most decaf-native option (`08` §5).
6. **Full Mastra API.** New wrappers live in `as-graph/mastra` and cover the full original Mastra API with decaf security layers; the declarative path is mandatory where expressible (`05` §5).

The original evidence table in §8 is retained; the amendment’s new runs are recorded in `08` §8.3 and `README.md` §4. In particular, the 7 previously blocked unit suites now pass (6 suites / 162 tests) with the transform fix, so the earlier “7 blocked” caveat is a toolchain issue with a known fix, not an engine limitation.
