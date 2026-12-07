# GraphEngine State-of-the-Art — combined report (SAA-2539)

> Combined Markdown build of the modular report in this directory. The modular files are authoritative; this file is generated for single-file reading. Amendment applied 2026-12-05.


<!-- ===== README.md ===== -->

# as-graph GraphEngine — State-of-the-Art Report (SAA-2539)

Report-only audit of the Decaf as-graph GraphEngine, every node, n8n parity, the fo-angular workflow UI, and the Mastra abstractions that still need decaf wrappers.

- **Task:** [SAA-2539](/SAA/issues/SAA-2539) (parent [SAA-2537](/SAA/issues/SAA-2537)), delegated by the CEO.
- **Work mode:** `standard` / **report-only**. No product code was changed. Writes are limited to this directory and the issue's `context-manifest` document.
- **Original audit completed:** 2026-12-05.
- **Authoritative amendment applied:** 2026-12-05 (per-node Storybook stories, typed GraphError classes, Mastra step observability, pinning parity, approved n8n port list, UI must-implement list, full Mastra API wrapping in `as-graph/mastra`, credentials/crypto, Redis/BullMQ bus, integration tests, and a booted n8n 2.48.0 UI/UX review). The amendment is folded into this document set, not appended as a revision.

## 1. Deliverable index

| File | Contents |
|:--|:--|
| [`01-engine.md`](01-engine.md) | How the engine works: canonical document, lifecycle, nine-stage validation, planning, value resolution, events/runs/pinning/snapshots; the local, Mastra and Dagster drivers; engine services and the HTTP surface; driver comparison; amendment driver guarantees. |
| [`02-nodes-boundary-data-io.md`](02-nodes-boundary-data-io.md) | Every Boundary / Data / IO node: availability, services, ports by type, config options, test coverage, UI recipe, **per-node Storybook story**. |
| [`02-nodes-flow-loops-utility.md`](02-nodes-flow-loops-utility.md) | Every Flow Control / Loop / Utility node, with the same per-node Storybook field. |
| [`02-nodes-storage-triggers-comms-devops.md`](02-nodes-storage-triggers-comms-devops.md) | Every Storage / Trigger / Comms / DevOps node, with the same per-node Storybook field. |
| [`02-nodes-mastra-agent.md`](02-nodes-mastra-agent.md) | Every Mastra-owned `core.agent.*` node, with the same per-node Storybook field. |
| [`03-n8n-parity.md`](03-n8n-parity.md) | Core-node parity matrix, category parity, functionality gaps, **authoritative approved port list** against local n8n `2.48.0-405`, and the explicit versioning/publish-draft backlog. |
| [`04-ui-analysis.md`](04-ui-analysis.md) | n8n editor vs decaf for-angular UI, button/panel-by-panel, screenshot evidence map, plus the booted-n8n validation summary. |
| [`05-mastra-wrappers.md`](05-mastra-wrappers.md) | Mastra abstractions mapped to decaf wrappers; what still needs a wrapper, the **new-wrappers-live-in-`as-graph/mastra`** rule, full-API coverage target, declarative-first plan. |
| [`06-findings.md`](06-findings.md) | Per-node gaps, unused/odd ports, architecture inconsistencies, prioritised recommendations, and the amendment decisions/evidence. |
| [`07-storybook-coverage.md`](07-storybook-coverage.md) | **New amendment deliverable:** full per-node Storybook matrix (which story shows the node individually / which working workflow it opens), root cause of the 106-kind gap, and the recipe to add the missing stories. |
| [`08-architecture-amendments.md`](08-architecture-amendments.md) | **New amendment deliverable (authoritative design):** typed GraphError hierarchy mapped to Decaf errors; Mastra step-per-node; pinning on Mastra; Redis/BullMQ bus; `GraphNodeCredential` + salt/pepper + hot-swappable infra secrets; full Mastra API wrapping; Jest/integration test plan; open implementation backlog. |
| [`09-ui-expert-review.md`](09-ui-expert-review.md) | **New amendment deliverable:** booted n8n 2.48.0 evidence, expert UI/UX opinion, minimalism/usability directions, designer proposal, must-implement list, and the **editor option ⇒ declarative counterpart** gate. |
| [`appendix-node-catalogue.md`](appendix-node-catalogue.md) | Generated full manifest table for all 128 kinds (runtime dump, not hand-written). |
| `assets/` | 12 decaf for-angular screenshots and 13 booted-n8n screenshots (`assets/n8n/`). |

## 2. Method

1. **Runtime catalogue, not hand-read classes.** Dumped `GRAPH_BUILT_IN_NODE_MANIFESTS` and `MASTRA_NODE_MANIFESTS_BY_KIND` from the built library (`lib/esm`) into JSON, then generated the appendix and the four `02-nodes-*.md` files from that dump. This guarantees the port/parameter tables match what the editor actually receives.
2. **Service mapping.** Scanned every `@node` class for `@decaf-ts/integrations/*` imports and service class usage, and annotated engine-owned collaborators per kind (value store, binary store, code sandbox, data-table repository, credential resolver, nested execution).
3. **Test mapping.** Scanned all 287 test files for quoted kind references to produce per-kind test and fixture coverage (with a curated correction for the generic `value`/`result` boundary kinds, whose literal appears as a port name everywhere).
4. **Engine + drivers read from source.** `GraphExecutionEngine`, `GraphExecutionBackend`, `LocalGraphExecutionBackend`, `MastraGraphExecutionBackend`/`MastraCapabilities`/`MastraEngineNeutralStepHandlers`, `DagsterGraphExecutionBackend`/`dagster/capabilities`, validation/planning/runs/events/pinning modules, Nest controllers.
5. **n8n inventory.** Read-only scan of `as-graph/n8n/packages/nodes-base/nodes/**/*.node.ts` and `.node.json` categories; n8n UI inventory from `packages/frontend/editor-ui/src`; **booted n8n 2.48.0 from Docker** for the amendment UI review.
6. **UI inventory.** Read the fo-angular graph component templates (`graph-toolbar`, `graph-headerbar`, `graph-renderer`, `graph-node-edit-modal`, `graph-node-inspection`, `graph-logs-widget`, `graph-engine-workflow-picker`, `sidebar-menu`, `home`) and the Storybook stories under `for-angular/src/stories/graph-*.stories.ts`.
7. **Evidence runs.** Read-only Jest runs on a bounded set of unit/integration suites; results below. The amendment validated a scratch Jest transform that unblocks the previously ESM-blocked suites.
8. **Error/credential/pinning/pubsub source review.** Read `src/engine/errors/**`, `src/engine/validation/**`, `src/engine/credentials/**`, `src/engine/pinning/**`, `src/engine/runs/{queue,bus}/**`, `MastraWorkflowCompiler`, `MastraPersistence`, `MastraCapabilities`, and the `@decaf-ts/integrations` secret/crypto services.

## 3. Revision pins

| Tree | HEAD |
|:--|:--|
| umbrella `/workspaces/decaf-ts` | `cb2b3b897920e1afdb7bc4d0d0c3be19dec230a1` |
| `as-graph` | `d7769998264e3c2285c995cc737ff95a28a72a0d` |
| `as-graph/n8n` (upstream, **read-only**) | `5a1e51eacc43b6369be0ff65680f62042316f9a7` (`n8n@2.48.0-405`); booted Docker image `n8nio/n8n:2.48.0` |
| `for-angular` | `30a6187af65273ca9128ab1e16a5d06b3fd31031` |
| `harness` | `51a6db77f297764ab83e769092c1ce9b1faa7192` |
| `integrations` | `3d5fe2b16c7cf795468ce343fda4e69fa5b4ef5a` |

The `as-graph` working tree carries only this report directory (`workdocs/state-of-the-art/`). The umbrella carries foreign staged/unstaged changes owned by concurrent lanes; nothing here was staged or committed.

## 4. Evidence map

### 4.1 Runtime manifest dump
- 89 engine-neutral built-ins + 39 Mastra-owned = **128 kinds**; 7 built-in families + Mastra Agent family.
- The dump drives `appendix-node-catalogue.md` and the `02-nodes-*.md` files.

### 4.2 Test runs executed (read-only, no product code changed)

| Suite(s) | Result |
|:--|:--|
| `tests/unit/graph/nodes/DataNodeKinds.test.ts` | **PASS** (30 tests) |
| `tests/unit/graph/manifest.test.ts` | **PASS** (15 tests) |
| `tests/unit/graph/mastra/MastraNodeRegistry.test.ts` | **PASS** (8 tests) |
| `tests/unit/graph/ConditionEvaluator.test.ts` | **PASS** |
| `tests/unit/graph/GraphExecutionPlanner.test.ts` | **PASS** |
| `tests/unit/graph/GraphTopology.test.ts` | **PASS** |
| `tests/unit/graph/GraphValueStore.test.ts` | **PASS** |
| `tests/unit/graph/mastra/MastraWorkflowCompiler.test.ts` | **PASS** |
| **Original total** | **7 suites, 105 assertions passed** |
| **Amendment: previously blocked 7 paths** (`GeneralEngineNodeManifests`, `IoNodeKinds`, `GraphExecutionEngine`, `GraphBuiltInRegistrations`, `SwitchFlowNode`, `GraphValidationContracts`, `GraphBuiltInPortSchemas`) | **6 suites / 162 tests passed** with the scratch transform fix in `08` §8.2 |
| **Amendment: integration** (`engineContracts`, `engine-workflows`, `MastraEngineNeutralParity`, `MastraParallelTopology`, `validate-run-parity`) | **5 suites / 40 tests passed** |
| **Amendment: pinning/credentials/Mastra fixtures/flow** (`GraphPinning`, `GraphNodeCredentials`, `MastraFixtureExecution`, `MastraFixtureTerminalRuns`, `GeneralEngineFlowLive`) | **5 suites / 111 tests passed** |
| **Amendment: data/IO** (`DataTransformLive`, `ioNodes`) | **PASS** |
| **Amendment: live-service negatives** (`commsNodes`, `credentialFailClosed`) | **2 suites failed on connection refusal** (`ECONNREFUSED 127.0.0.1:59000`; SMTP/IMAP/S3), not node logic; 29 passed, 3 failed, 6 skipped |

**Resolved toolchain issue:** the original 7 suites failed on an ESM-only `https-proxy-agent` under the concurrent workspace's `integrations/node_modules`. The amendment found and validated the transform set (`proxy|agent|negotiate`, `@typespec`, `@azure`, `@google-cloud`) in a scratch config; merge it into `as-graph/jest.config.cjs` as an implementation task (`08` §8.2). No product config was changed in this report.

Command pattern used:
```
npx jest --runInBand --testPathPatterns <suite paths>
npx jest --config /tmp/jest.saa2539.cjs --runInBand --testPathPatterns <suite paths>
```

### 4.3 UI screenshots
- **decaf for-angular:** 12 actual captures from the running graph screen in `assets/` (canvas, palette, palette search, node edit modal, workflow run, run log, workflow list, executions list, node inspection after run, dark theme).
- **n8n 2.48.0:** 13 actual captures from the booted Docker instance in `assets/n8n/` (home, workflow list, empty editor, trigger picker, action picker, HTTP search, HTTP config, two-node canvas, workflow actions menu, execution result, global executions, templates, command palette).
- **Storybook:** source-derived inventory in `07-storybook-coverage.md`; the stories are real (they mount `GraphPage` against the backend), but the report did not boot Storybook. Run `cd for-angular && npm run storybook` and start the as-graph backend to reproduce.
- **Caveat:** the agent producing this report cannot inspect image pixels; UI claims are grounded in the captured DOM text/component templates and the screenshots are provided for reviewer verification.

## 5. Executive summary

- **Engine:** a canonical-document engine with a nine-stage validation gate, topological planning, a pluggable `GraphExecutionBackend` seam, sequenced events/SSE runs, pinning, snapshots, auth and binary streaming. The **local** backend is the reference interpreter.
- **Drivers:** **Mastra** compiles the same canonical document into native `@mastra/core` workflows, runs all engine-neutral kinds through the same node classes, and adds a 39-kind agent family. **Dagster** is a **read-only/replay deployment counterpart**, not a node driver — it authors nothing.
- **Nodes:** 128 kinds catalogued with availability, services, ports-by-type, config options, tests, UI recipe and **individual Storybook story** (or the explicit reason none exists yet). Coverage is strong for core workflow mechanics; the weak spots are fixture-less leaves (52), low-direct-test vendor/agent leaves (50), and a handful of catalogue inconsistencies (duplicate log node, dynamic switch outputs, lowercase `value` labels).
- **n8n:** decaf's core-node vocabulary is close; the dominant gap is the long-tail SaaS connector breadth. The **approved** core ports are SplitInBatches, Wait modes, Merge modes, Stop/Error, Compression, TOTP, generic SSH, IMAP, RSS/iCalendar/local-file triggers, local Git, a debug helper and demand-driven connectors (`03` §9). n8n-style node versioning and publish/draft are **backlog**.
- **UI:** decaf is document-native and manifest-driven with strong run inspection and driver capability surfacing; n8n remains richer in daily-driver affordances. The booted n8n review produced a concrete minimalism/usability plan (`09`); **all non-backlog UI gaps must be implemented**, and every new control must pass the editor-option⇒declarative gate.
- **Mastra wrappers:** most abstractions are already wrapped. The clear remaining "not fully decaf" gap is **Workspace** (`workspace!: unknown`, host-callback only), followed by first-class memory semantics, knowledge bases, A2A and browser. The amendment requires **all new wrappers to live in `as-graph/mastra`**, cover the full original Mastra API, and be declarative where expressible (`05` §5).
- **Amendment decisions:** typed GraphError classes mapped to Decaf errors (codes unchanged); **all nodes under a Mastra step** for observability; **pinning supported on Mastra** as a decaf layer; `GraphNodeCredential` on a generic integrations credential service with per-credential salt + DB pepper and hot-swappable infra secrets; BullMQ queue + benchmark-selected integration bus; integration tests for everything; per-node Storybook stories for every kind (`08`).

## 6. Reproduce the catalogue dump

Scratch scripts used (kept in the run scratch dir, not in the repo) did the equivalent of:

```js
const base = '/workspaces/decaf-ts/as-graph/lib/esm';
const { GRAPH_BUILT_IN_NODE_MANIFESTS } = await import(base + '/node/manifests.js');
const { MASTRA_NODE_MANIFESTS } = await import(base + '/mastra/nodes/manifests.js');
console.log(JSON.stringify({ builtin: GRAPH_BUILT_IN_NODE_MANIFESTS, mastra: MASTRA_NODE_MANIFESTS }, null, 1));
```

then resolved display names/field labels against `assets/i18n/en.json` and scanned `tests/**` / `src/workflows/**` for coverage. Rebuild the library (`npm run build`) before re-dumping if `src/**` has changed.

## 7. Reproduce the n8n UI evidence

```bash
docker run -d --name n8n-saa2539 --user root -p 127.0.0.1:5680:5678 \
  -e N8N_DIAGNOSTICS_ENABLED=false -e N8N_PERSONALIZATION_ENABLED=false \
  -e N8N_SECURE_COOKIE=false -e N8N_ENFORCE_SETTINGS_FILE_PERMISSIONS=false \
  -v /tmp/n8n-saa2539:/home/node/.n8n n8nio/n8n:2.48.0
# open http://127.0.0.1:5680, create the owner, then use the editor
```

The screenshots in `assets/n8n/` were captured with Playwright at 1440×900 after completing the real setup screen.

## 8. Reproduce the Storybook evidence

```bash
cd for-angular
npm run storybook                 # http://localhost:6006
# in another shell:
cd ../as-graph
npm run start:backend:local       # http://localhost:3000
# open a story with ?graphBackend=http://localhost:3000&engine=local
```

See `07-storybook-coverage.md` for the per-node story/export/fixture matrix and the gap recipe.


<!-- ===== 01-engine.md ===== -->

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


<!-- ===== 02-nodes-boundary-data-io.md ===== -->

# 02 — Nodes: Boundary, Data, IO

Generated from the runtime manifests (`GRAPH_BUILT_IN_NODE_MANIFESTS` + `MASTRA_NODE_MANIFESTS`). Boundary, data-transform and IO nodes. These are engine-neutral built-ins: the same `@node` class is executed by the local interpreter and by the Mastra backend through the engine-neutral step adapter.

**Nodes in this file: 39.**

Legend: `*` after a port id = required. "Port-replaceable config" lists the node properties the engine can substitute with an incoming port value at run time (manifest `input` ports with `configurable: true`). Parameters are the editor/config form fields and are persisted as node parameters/state.

**Storybook coverage in this file:** 2 of 39 kinds have a dedicated Storybook entry (0 `Graph/Node Workflows` + 2 boundary rendering); the rest have no frontend-manifest story yet. Full matrix and recipe: `07-storybook-coverage.md`.


---
### Workflow input value — `value`

- **Category / family:** Boundary · labels: workflow, input, value
- **Description:** Reusable canvas value node representing a workflow input.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** pure computation (no external service)
- **Data input ports:** none
- **Port-replaceable config (configurable input ports):** none
- **Output ports:** `value` (object)
- **Test coverage:** 4 test file(s) reference this kind; `tests/unit/graph/nodes/GraphInputValueNode.test.ts`, `tests/unit/graph/nodes/GeneralEngineNodeManifests.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/boundary-wall.test.ts`.
- **Fixture workflow(s):** `src/workflows/basic/boundary-value.workflow.ts`.
- **UI validation recipe:** open reference workflow **fixture-boundary-value** in the for-angular graph editor, find this node on the canvas/an open run, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** `Graph/Nodes/Boundary Nodes → inputAndOutput` (`for-angular/src/stories/graph-boundary-nodes.stories.ts`; story id `graph-nodes-boundary-nodes--input-and-output`). This renders the boundary input/output node face in isolation. For an executed boundary workflow use `fixture-boundary-value` in the editor; no `Graph/Node Workflows` story is defined for boundary kinds.

---

### Workflow output value — `result`

- **Category / family:** Boundary · labels: workflow, output, value
- **Description:** Terminal canvas node that receives the workflow output.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** pure computation (no external service)
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** none
- **Output ports:** none
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | yes | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/unit/graph/nodes/GraphOutputValueNode.test.ts`, `tests/unit/graph/nodes/GeneralEngineNodeManifests.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/boundary-wall.test.ts`.
- **Fixture workflow(s):** `src/workflows/basic/boundary-value.workflow.ts`.
- **UI validation recipe:** open reference workflow **fixture-boundary-value** in the for-angular graph editor, find this node on the canvas/an open run, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** `Graph/Nodes/Boundary Nodes → inputAndOutput` (`for-angular/src/stories/graph-boundary-nodes.stories.ts`; story id `graph-nodes-boundary-nodes--input-and-output`). This renders the boundary input/output node face in isolation. For an executed boundary workflow use `fixture-boundary-value` in the editor; no `Graph/Node Workflows` story is defined for boundary kinds.

---

### Date & Time — `core.data.dateTime`

- **Category / family:** Data · labels: data, date, time
- **Description:** Create, parse, format, add to, or subtract from a date.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** pure computation (no external service)
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(current|parse|format|add|subtract): `operation`
  - string: `format`
  - number: `amount`
  - enum(seconds|minutes|hours|days|weeks|months|years): `unit`
- **Output ports:** `result` (object), `iso` (string), `timestamp` (number)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `operation` (Operation) | options | no | "current" | drives the corresponding port/behaviour |
  | `format` (Format) | string | no | — | iso or a token pattern such as yyyy-MM-dd HH:mm:ss |
  | `amount` (Amount) | number | no | 0 | drives the corresponding port/behaviour |
  | `unit` (Unit) | options | no | "days" | drives the corresponding port/behaviour |

- **Test coverage:** 5 test file(s) reference this kind; `tests/integration/graph/nodes/data/DataTransformLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/DataNodeKinds.test.ts`, `tests/unit/graph/nodes/GeneralEngineNodeManifests.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Data Table — `core.data.dataTable`

- **Category / family:** Data · labels: data, table, persistence
- **Description:** Persist and query rows in a named cross-run data table.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** GraphDataTableRepository (engine value/data-table store)
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(list|get|insert|upsert|delete|clear): `operation`*
  - string: `tableName`*, `rowId`, `rowIdField`
  - object: `row`
  - number: `limit`
- **Output ports:** `result` (object), `count` (number)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `operation` (Operation) | options | yes | "insert" | drives the corresponding port/behaviour |
  | `tableName` (Table name) | string | yes | "default" | default |
  | `rowId` (Row ID) | string | no | — | Fixed row identifier (optional) |
  | `rowIdField` (Row ID field) | string | no | — | id |
  | `row` (Row) | object | no | — | drives the corresponding port/behaviour |
  | `limit` (Limit) | number | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/generalEngineDataNodes.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/GeneralEngineNodeManifests.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Filter — `core.data.filter`

- **Category / family:** Data · labels: data, filter, condition
- **Description:** Keep or remove items that match the configured condition.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** pure computation (no external service)
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - object: `condition`
  - boolean: `negate`
- **Output ports:** `result` (array)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | yes | — | drives the corresponding port/behaviour |
  | `condition` (Condition) | object | no | — | Condition expression to evaluate per item |
  | `negate` (Negate condition) | boolean | no | false | drives the corresponding port/behaviour |

- **Test coverage:** 6 test file(s) reference this kind; `tests/integration/graph/nodes/data/DataTransformLive.test.ts`, `tests/integration/mastra/MastraEngineNeutralParity.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/DataNodeKinds.test.ts`, `tests/unit/graph/nodes/GeneralEngineNodeManifests.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/basic/order-analytics.workflow.ts`.
- **UI validation recipe:** open reference workflow **fixture-order-analytics-segment-body** in the for-angular graph editor, find this node on the canvas/an open run, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Limit — `core.data.limit`

- **Category / family:** Data · labels: data, limit, slice
- **Description:** Restrict the number of items passed downstream.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** pure computation (no external service)
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - number: `maxItems`
  - enum(firstItems|lastItems): `keep`
- **Output ports:** `result` (array)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | yes | — | drives the corresponding port/behaviour |
  | `maxItems` (Max items) | number | no | 1 | drives the corresponding port/behaviour |
  | `keep` (Keep) | options | no | "firstItems" | drives the corresponding port/behaviour |

- **Test coverage:** 7 test file(s) reference this kind; `tests/integration/graph/engineContracts.test.ts`, `tests/integration/graph/generalEngineIoNodes.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/GraphValidationContracts.test.ts`, `tests/unit/graph/nodes/DataNodeKinds.test.ts`, `tests/unit/graph/nodes/GeneralEngineNodeManifests.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/basic/order-analytics.workflow.ts`.
- **UI validation recipe:** open reference workflow **fixture-order-analytics-segment-body** in the for-angular graph editor, find this node on the canvas/an open run, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Merge — `core.data.merge`

- **Category / family:** Data · labels: data, merge, join
- **Description:** Append or combine the values arriving on two inputs.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** pure computation (no external service)
- **Data input ports:** `input` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(append|combine): `mode`
  - enum(position|fields): `combineBy`
  - enum(inner|left|right|outer): `joinMode`
  - string: `joinField`
  - enum(keepFirst|keepLast): `clashHandling`
- **Output ports:** `result` (array)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `input` (input) | object | yes | — | drives the corresponding port/behaviour |
  | `input2` (input2) | object | no | — | drives the corresponding port/behaviour |
  | `mode` (Mode) | options | no | "append" | drives the corresponding port/behaviour |
  | `combineBy` (Combine by) | options | no | "position" | drives the corresponding port/behaviour |
  | `joinMode` (Join mode) | options | no | "inner" | drives the corresponding port/behaviour |
  | `joinField` (Join field) | string | no | — | Field used to match rows |
  | `clashHandling` (Field clash handling) | options | no | "keepFirst" | drives the corresponding port/behaviour |

- **Test coverage:** 7 test file(s) reference this kind; `tests/integration/graph/engineContracts.test.ts`, `tests/integration/graph/generalEngineDataNodes.test.ts`, `tests/integration/mastra/MastraEngineNeutralParity.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/DataNodeKinds.test.ts`, `tests/unit/graph/nodes/GeneralEngineNodeManifests.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/basic/order-analytics.workflow.ts`.
- **UI validation recipe:** open reference workflow **fixture-order-analytics-segment-body** in the for-angular graph editor, find this node on the canvas/an open run, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Rename Keys — `core.data.renameKeys`

- **Category / family:** Data · labels: data, rename, keys
- **Description:** Rename fields on each object using ordered rename rules.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** pure computation (no external service)
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - array: `renames`
  - boolean: `dotNotation`
- **Output ports:** `result` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | yes | — | drives the corresponding port/behaviour |
  | `renames` (Rename rules) | collection | no | [] | Add from/to pairs |
  | `dotNotation` (Use dot notation) | boolean | no | true | drives the corresponding port/behaviour |

- **Test coverage:** 6 test file(s) reference this kind; `tests/integration/graph/nodes/data/DataTransformLive.test.ts`, `tests/integration/mastra/MastraEngineNeutralParity.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/DataNodeKinds.test.ts`, `tests/unit/graph/nodes/GeneralEngineNodeManifests.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/basic/order-analytics.workflow.ts`.
- **UI validation recipe:** open reference workflow **fixture-order-analytics-segment-body** in the for-angular graph editor, find this node on the canvas/an open run, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Set — `core.data.set`

- **Category / family:** Data · labels: data, set, assign
- **Description:** Assign fields on the current value, keeping or dropping the other fields.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** pure computation (no external service)
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - array: `assignments`
  - boolean: `includeOtherFields`, `dotNotation`
- **Output ports:** `result` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | yes | — | drives the corresponding port/behaviour |
  | `assignments` (Assignments) | collection | no | [] | Add name/value pairs |
  | `includeOtherFields` (Include other fields) | boolean | no | true | drives the corresponding port/behaviour |
  | `dotNotation` (Use dot notation) | boolean | no | true | drives the corresponding port/behaviour |

- **Test coverage:** 13 test file(s) reference this kind; `tests/integration/graph/TypeormGraphAdapterPostgres.test.ts`, `tests/integration/graph/engineContracts.test.ts`, `tests/integration/graph/loopBodyLayout.test.ts`, `tests/integration/graph/nodes/data/DataTransformLive.test.ts`, `tests/integration/mastra/MastraAgentZones.test.ts`, `tests/integration/mastra/MastraEngineNeutralParity.test.ts`, `tests/integration/nest/GraphOperationsHttp.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts` … (+5 more).
- **Fixture workflow(s):** `src/workflows/basic/order-analytics.workflow.ts`.
- **UI validation recipe:** open reference workflow **fixture-order-analytics-segment-body** in the for-angular graph editor, find this node on the canvas/an open run, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Sort — `core.data.sort`

- **Category / family:** Data · labels: data, sort, order
- **Description:** Sort items by one or more fields.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** pure computation (no external service)
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - array: `sortFields`
  - enum(string|number|auto|date): `valueType`
  - boolean: `dotNotation`
- **Output ports:** `result` (array)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | yes | — | drives the corresponding port/behaviour |
  | `sortFields` (Sort fields) | collection | no | [] | Add field/direction pairs |
  | `valueType` (Value type) | options | no | "auto" | drives the corresponding port/behaviour |
  | `dotNotation` (Use dot notation) | boolean | no | true | drives the corresponding port/behaviour |

- **Test coverage:** 7 test file(s) reference this kind; `tests/integration/graph/nodes/data/DataTransformLive.test.ts`, `tests/integration/mastra/MastraEngineNeutralParity.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/GraphValidationContracts.test.ts`, `tests/unit/graph/nodes/DataNodeKinds.test.ts`, `tests/unit/graph/nodes/GeneralEngineNodeManifests.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/basic/order-analytics.workflow.ts`.
- **UI validation recipe:** open reference workflow **fixture-order-analytics-segment-body** in the for-angular graph editor, find this node on the canvas/an open run, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Split Out — `core.data.splitOut`

- **Category / family:** Data · labels: data, split, array
- **Description:** Turn a list inside the input into separate output items.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** pure computation (no external service)
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - string: `field`*, `destinationField`
  - enum(noOtherFields|allOtherFields): `include`
- **Output ports:** `result` (array)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | yes | — | drives the corresponding port/behaviour |
  | `field` (Field to split out) | string | yes | "" | Field name or dotted path |
  | `include` (Include) | options | no | "noOtherFields" | drives the corresponding port/behaviour |
  | `destinationField` (Destination field) | string | no | — | Defaults to the field name |

- **Test coverage:** 5 test file(s) reference this kind; `tests/integration/graph/nodes/data/DataTransformLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/DataNodeKinds.test.ts`, `tests/unit/graph/nodes/GeneralEngineNodeManifests.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/basic/order-analytics.workflow.ts`.
- **UI validation recipe:** open reference workflow **fixture-order-analytics-segment-body** in the for-angular graph editor, find this node on the canvas/an open run, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Aggregate — `core.data.aggregate`

- **Category / family:** Data · labels: data, aggregate, group
- **Description:** Combine a field from many items into a list in a single item.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** pure computation (no external service)
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(aggregateIndividualFields|aggregateAllItemData): `aggregate`
  - array: `fieldsToAggregate`
  - string: `destinationFieldName`, `fieldsToInclude`, `fieldsToExclude`
  - enum(allFields|specifiedFields|allFieldsExcept): `include`
  - boolean: `mergeLists`, `keepMissing`, `disableDotNotation`
- **Output ports:** `result` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | yes | — | drives the corresponding port/behaviour |
  | `aggregate` (Aggregate) | options | no | "aggregateIndividualFields" | drives the corresponding port/behaviour |
  | `fieldsToAggregate` (Fields to aggregate) | collection | no | [] | Add field specifications |
  | `destinationFieldName` (Put output in field) | string | no | "data" | drives the corresponding port/behaviour |
  | `include` (Include) | options | no | "allFields" | drives the corresponding port/behaviour |
  | `fieldsToInclude` (Fields to include) | string | no | — | e.g. email, name |
  | `fieldsToExclude` (Fields to exclude) | string | no | — | e.g. created_at |
  | `mergeLists` (Merge lists) | boolean | no | false | drives the corresponding port/behaviour |
  | `keepMissing` (Keep missing and null values) | boolean | no | false | drives the corresponding port/behaviour |
  | `disableDotNotation` (Disable dot notation) | boolean | no | false | drives the corresponding port/behaviour |

- **Test coverage:** 5 test file(s) reference this kind; `tests/integration/graph/nodes/data/Stage5aDataLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/Stage5SecurityDataPathExploit.test.ts`, `tests/unit/graph/nodes/Stage5aDataTransforms.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Item Lists — `core.data.itemLists`

- **Category / family:** Data · labels: data, list, items, transform
- **Description:** Concatenate, limit, dedupe, sort, split out, or summarize a list of items.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** pure computation (no external service)
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(concatenateItems|limit|removeDuplicates|sort|splitOutItems|summarize): `operation`
  - enum(aggregateIndividualFields|aggregateAllItemData): `aggregate`
  - array: `fieldsToAggregate`, `sortFields`, `fieldsToSummarize`
  - string: `destinationFieldName`, `fieldsToInclude`, `fieldsToExclude`, `fieldsToCompare`, `field`, `destinationField`, `fieldsToSplitBy`
  - enum(allFields|specifiedFields|allFieldsExcept): `include`
  - boolean: `mergeLists`, `keepMissing`, `removeOtherFields`, `skipEmptySplitFields`, `continueIfFieldNotFound`, `disableDotNotation`
  - number: `maxItems`
  - enum(firstItems|lastItems): `keep`
  - enum(allFields|allFieldsExcept|selectedFields): `compareMode`
  - enum(string|number|auto|date): `sortValueType`
  - enum(noOtherFields|allOtherFields): `splitOutInclude`
  - enum(separateItems|singleItem): `outputFormat`
- **Output ports:** `result` (object), `discarded` (array)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | yes | — | drives the corresponding port/behaviour |
  | `operation` (Operation) | options | no | "concatenateItems" | drives the corresponding port/behaviour |
  | `aggregate` (Aggregate) | options | no | "aggregateIndividualFields" | drives the corresponding port/behaviour |
  | `fieldsToAggregate` (Fields to aggregate) | collection | no | [] | Add field specifications |
  | `destinationFieldName` (Put output in field) | string | no | "data" | drives the corresponding port/behaviour |
  | `include` (Include) | options | no | "allFields" | drives the corresponding port/behaviour |
  | `fieldsToInclude` (Fields to include) | string | no | — | e.g. email, name |
  | `fieldsToExclude` (Fields to exclude) | string | no | — | e.g. created_at |
  | `mergeLists` (Merge lists) | boolean | no | false | drives the corresponding port/behaviour |
  | `keepMissing` (Keep missing and null values) | boolean | no | false | drives the corresponding port/behaviour |
  | `maxItems` (Max items) | number | no | 1 | drives the corresponding port/behaviour |
  | `keep` (Keep) | options | no | "firstItems" | drives the corresponding port/behaviour |
  | `compareMode` (Compare) | options | no | "allFields" | drives the corresponding port/behaviour |
  | `fieldsToCompare` (Fields to compare) | string | no | — | e.g. id, email |
  | `removeOtherFields` (Remove other fields) | boolean | no | false | drives the corresponding port/behaviour |
  | `sortFields` (Sort fields) | collection | no | [] | Add field/direction pairs |
  | `sortValueType` (Sort value type) | options | no | "auto" | drives the corresponding port/behaviour |
  | `field` (Field to split out) | string | no | "" | Field name or dotted path |
  | `splitOutInclude` (Include other fields) | options | no | "noOtherFields" | drives the corresponding port/behaviour |
  | `destinationField` (Destination field) | string | no | — | Defaults to the field name |
  | `fieldsToSummarize` (Fields to summarize) | collection | no | [] | Add aggregation specifications |
  | `fieldsToSplitBy` (Fields to split by) | string | no | — | e.g. country, city |
  | `outputFormat` (Output format) | options | no | "separateItems" | drives the corresponding port/behaviour |
  | `skipEmptySplitFields` (Skip empty split fields) | boolean | no | false | drives the corresponding port/behaviour |
  | `continueIfFieldNotFound` (Continue if field not found) | boolean | no | false | drives the corresponding port/behaviour |
  | `disableDotNotation` (Disable dot notation) | boolean | no | false | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/data/Stage5aDataLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/Stage5aDataTransforms.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Compare Datasets — `core.data.compareDatasets`

- **Category / family:** Data · labels: data, compare, diff, datasets
- **Description:** Compare two inputs for changes.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** pure computation (no external service)
- **Data input ports:** `input` (object)
- **Port-replaceable config (configurable input ports):** 
  - array: `fieldsToMatch`
  - enum(preferInput1|preferInput2|mix|includeBoth): `resolve`
  - enum(first|all): `multipleMatches`
  - boolean: `fuzzyCompare`, `disableDotNotation`
  - enum(input1|input2): `preferWhenMix`
  - string: `exceptWhenMix`, `skipFields`
- **Output ports:** `onlyInA` (array), `same` (array), `different` (array), `onlyInB` (array)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `input` (input) | object | yes | — | drives the corresponding port/behaviour |
  | `input2` (input2) | object | yes | — | drives the corresponding port/behaviour |
  | `fieldsToMatch` (Fields to match) | collection | no | [] | Add field pairs |
  | `resolve` (When there are differences) | options | no | "includeBoth" | drives the corresponding port/behaviour |
  | `multipleMatches` (Multiple matches) | options | no | "first" | drives the corresponding port/behaviour |
  | `fuzzyCompare` (Fuzzy compare) | boolean | no | false | drives the corresponding port/behaviour |
  | `preferWhenMix` (Prefer) | options | no | "input1" | drives the corresponding port/behaviour |
  | `exceptWhenMix` (For everything except) | string | no | — | e.g. id, country |
  | `skipFields` (Fields to skip comparing) | string | no | — | e.g. updated_at |
  | `disableDotNotation` (Disable dot notation) | boolean | no | false | drives the corresponding port/behaviour |

- **Test coverage:** 5 test file(s) reference this kind; `tests/integration/graph/nodes/data/Stage5aDataLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/Stage5SecurityDataPathExploit.test.ts`, `tests/unit/graph/nodes/Stage5aDataTransforms.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/basic/order-analytics.workflow.ts`.
- **UI validation recipe:** open reference workflow **fixture-order-analytics-segment-body** in the for-angular graph editor, find this node on the canvas/an open run, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Summarize — `core.data.summarize`

- **Category / family:** Data · labels: data, summarize, pivot, aggregate
- **Description:** Sum, count, average, min, max and more across items.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** pure computation (no external service)
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - array: `fieldsToSummarize`
  - string: `fieldsToSplitBy`
  - enum(separateItems|singleItem): `outputFormat`
  - boolean: `skipEmptySplitFields`, `disableDotNotation`, `continueIfFieldNotFound`
- **Output ports:** `result` (array)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | yes | — | drives the corresponding port/behaviour |
  | `fieldsToSummarize` (Fields to summarize) | collection | no | [] | Add aggregation specifications |
  | `fieldsToSplitBy` (Fields to split by) | string | no | — | e.g. country, city |
  | `outputFormat` (Output format) | options | no | "separateItems" | drives the corresponding port/behaviour |
  | `skipEmptySplitFields` (Skip empty split fields) | boolean | no | false | drives the corresponding port/behaviour |
  | `disableDotNotation` (Disable dot notation) | boolean | no | false | drives the corresponding port/behaviour |
  | `continueIfFieldNotFound` (Continue if field not found) | boolean | no | false | drives the corresponding port/behaviour |

- **Test coverage:** 6 test file(s) reference this kind; `tests/integration/graph/nodes/data/Stage5aDataLive.test.ts`, `tests/integration/mastra/MastraEngineNeutralParity.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/Stage5SecurityDataPathExploit.test.ts`, `tests/unit/graph/nodes/Stage5aDataTransforms.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/basic/order-analytics.workflow.ts`.
- **UI validation recipe:** open reference workflow **fixture-order-analytics-segment-body** in the for-angular graph editor, find this node on the canvas/an open run, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Remove Duplicates — `core.data.removeDuplicates`

- **Category / family:** Data · labels: data, dedupe, duplicates, unique
- **Description:** Delete items with matching field values.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** pure computation (no external service)
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(allFields|allFieldsExcept|selectedFields): `compareMode`
  - string: `fieldsToCompare`, `fieldsToExclude`
  - boolean: `removeOtherFields`, `disableDotNotation`
- **Output ports:** `result` (array), `discarded` (array)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | yes | — | drives the corresponding port/behaviour |
  | `compareMode` (Compare) | options | no | "allFields" | drives the corresponding port/behaviour |
  | `fieldsToCompare` (Fields to compare) | string | no | — | e.g. id, email |
  | `fieldsToExclude` (Fields to exclude) | string | no | — | e.g. updated_at |
  | `removeOtherFields` (Remove other fields) | boolean | no | false | drives the corresponding port/behaviour |
  | `disableDotNotation` (Disable dot notation) | boolean | no | false | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/data/Stage5aDataLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/Stage5aDataTransforms.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Extract from File — `core.io.extractFromFile`

- **Category / family:** IO · labels: io, file, extract
- **Description:** Extract structured data from a file payload.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/io/spreadsheet`; WorkbookService (@decaf-ts/integrations/io/spreadsheet)
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(text|csv|json|xlsx|ods): `format`
  - enum(base64|utf8): `encoding`
  - string: `delimiter`
  - boolean: `headerRow`
- **Output ports:** `result` (object), `rows` (number)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | yes | — | drives the corresponding port/behaviour |
  | `format` (Format) | options | no | "json" | drives the corresponding port/behaviour |
  | `encoding` (Encoding) | options | no | "utf8" | drives the corresponding port/behaviour |
  | `delimiter` (Delimiter) | string | no | "," | drives the corresponding port/behaviour |
  | `headerRow` (First row is a header) | boolean | no | true | drives the corresponding port/behaviour |

- **Test coverage:** 8 test file(s) reference this kind; `tests/integration/graph/binaryStreaming.test.ts`, `tests/integration/graph/engineContracts.test.ts`, `tests/integration/graph/nodes/io/IoNodesLive.test.ts`, `tests/integration/mastra/MastraEngineNeutralParity.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/GeneralEngineNodeManifests.test.ts`, `tests/unit/graph/nodes/IoNodeKinds.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/basic/order-analytics.workflow.ts`, `src/workflows/basic/spreadsheet-files.workflow.ts`.
- **UI validation recipe:** open reference workflow **fixture-order-analytics-segment-body, fixture-spreadsheet-files** in the for-angular graph editor, find this node on the canvas/an open run, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### HTTP Request — `core.io.httpRequest`

- **Category / family:** IO · labels: io, http, request
- **Description:** Perform a synchronous HTTP request and return the response.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** fetch (host), GraphBinaryAccess (file responses), abort signal
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - string: `url`*, `fileName`
  - enum(GET|POST|PUT|PATCH|DELETE|HEAD): `method`
  - object: `headers`, `query`, `body`
  - enum(text|json|file): `responseFormat`
  - number: `timeoutMs`
  - boolean: `failOnError`
- **Output ports:** `result` (object), `status` (number), `headers` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `url` (URL) | string | yes | "" | https://example.com/api |
  | `method` (Method) | options | no | "GET" | drives the corresponding port/behaviour |
  | `headers` (Headers) | object | no | — | drives the corresponding port/behaviour |
  | `query` (Query parameters) | object | no | — | drives the corresponding port/behaviour |
  | `body` (Body) | object | no | — | drives the corresponding port/behaviour |
  | `responseFormat` (Response format) | options | no | "json" | drives the corresponding port/behaviour |
  | `fileName` (File name) | string | no | — | Used when the response names no file |
  | `timeoutMs` (Timeout (ms)) | number | no | — | drives the corresponding port/behaviour |
  | `failOnError` (Fail on non-2xx status) | boolean | no | false | drives the corresponding port/behaviour |

- **Test coverage:** 10 test file(s) reference this kind; `tests/integration/graph/binaryStreaming.test.ts`, `tests/integration/graph/nodes/io/IoNodesLive.test.ts`, `tests/integration/graph/nodes/triggers/Stage5bEventingTriggersLive.test.ts`, `tests/integration/mastra/MastraEngineNeutralParity.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/GraphPlainSecretScan.test.ts`, `tests/unit/graph/nodes/GeneralEngineNodeManifests.test.ts`, `tests/unit/graph/nodes/IoNodeKinds.test.ts` … (+2 more).
- **Fixture workflow(s):** `src/workflows/basic/http-file-download.workflow.ts`.
- **UI validation recipe:** open reference workflow **fixture-http-file-download** in the for-angular graph editor, find this node on the canvas/an open run, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Read PDF — `core.io.readPDF`

- **Category / family:** IO · labels: io, pdf, extract
- **Description:** Extract text from a PDF file using a maintained PDF parser.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** pdf-parse (worker) + GraphBinaryAccess
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(base64|utf8): `encoding`
  - string: `password`
- **Output ports:** `result` (string), `pages` (array)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | yes | — | drives the corresponding port/behaviour |
  | `encoding` (Encoding) | options | no | "utf8" | drives the corresponding port/behaviour |
  | `password` (Password) | string | no | — | PDF password when required |

- **Test coverage:** 6 test file(s) reference this kind; `tests/integration/graph/nodes/io/ReadPDFLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/GeneralEngineNodeManifests.test.ts`, `tests/unit/graph/nodes/IoNodeKinds.test.ts`, `tests/unit/graph/nodes/ReadPDFNode.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Read/Write Files from Disk — `core.io.readWriteFile`

- **Category / family:** IO · labels: io, file, disk
- **Description:** Read a file from disk as a binary file, or write content or a file to disk.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** GraphBinaryAccess / filesystem
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(read|write): `operation`
  - string: `path`*, `content`
  - enum(base64|utf8): `encoding`
  - boolean: `append`, `createDirectories`
- **Output ports:** `result` (object), `bytes` (number)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `operation` (Operation) | options | no | "read" | drives the corresponding port/behaviour |
  | `path` (Path) | string | yes | "" | /path/to/file |
  | `encoding` (Encoding) | options | no | "utf8" | drives the corresponding port/behaviour |
  | `content` (Content) | string | no | — | drives the corresponding port/behaviour |
  | `append` (Append) | boolean | no | false | drives the corresponding port/behaviour |
  | `createDirectories` (Create directories) | boolean | no | false | drives the corresponding port/behaviour |

- **Test coverage:** 5 test file(s) reference this kind; `tests/integration/graph/nodes/io/IoNodesLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/GeneralEngineNodeManifests.test.ts`, `tests/unit/graph/nodes/IoNodeKinds.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/basic/spreadsheet-files.workflow.ts`.
- **UI validation recipe:** open reference workflow **fixture-spreadsheet-files** in the for-angular graph editor, find this node on the canvas/an open run, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Google Sheets — `core.io.googleSheets`

- **Category / family:** IO · labels: io, google, sheets, spreadsheet
- **Description:** Read and write Google Sheets values.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/io/google-sheets`; `@decaf-ts/integrations/shared/http`; GoogleSheetsService
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(get|clear|append|create|update): `operation`
  - string: `spreadsheetId`, `range`, `title`, `baseUrl`
  - array: `values`
  - enum(RAW|USER_ENTERED): `valueInputOption`
- **Output ports:** `result` (object), `values` (array), `spreadsheetId` (string), `range` (string)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `operation` (Operation) | options | no | "get" | drives the corresponding port/behaviour |
  | `spreadsheetId` (Spreadsheet ID) | string | no | — | drives the corresponding port/behaviour |
  | `range` (Range) | string | no | — | drives the corresponding port/behaviour |
  | `values` (Values) | collection | no | — | drives the corresponding port/behaviour |
  | `valueInputOption` (Value input option) | options | no | — | drives the corresponding port/behaviour |
  | `title` (Title) | string | no | — | drives the corresponding port/behaviour |
  | `baseUrl` (Base URL) | string | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/credentialsStage3b.test.ts`, `tests/integration/graph/nodes/io/ioNodes.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Airtable — `core.io.airtable`

- **Category / family:** IO · labels: io, airtable, database, records
- **Description:** List, read, and write Airtable records.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/io/airtable`; `@decaf-ts/integrations/shared/http`; AirtableService
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(list|get|delete|create|update): `operation`
  - string: `baseId`, `table`, `recordId`, `view`, `filterByFormula`, `sortField`, `offset`, `baseUrl`
  - any: `recordFields`
  - boolean: `typecast`
  - array: `fields`
  - enum(asc|desc): `sortDirection`
  - number: `maxRecords`, `pageSize`
- **Output ports:** `result` (object), `records` (array), `offset` (string)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `operation` (Operation) | options | no | "list" | drives the corresponding port/behaviour |
  | `baseId` (Base ID) | string | no | — | drives the corresponding port/behaviour |
  | `table` (Table) | string | no | — | drives the corresponding port/behaviour |
  | `recordId` (Record ID) | string | no | — | drives the corresponding port/behaviour |
  | `recordFields` (Record fields) | string | no | — | drives the corresponding port/behaviour |
  | `typecast` (Typecast) | boolean | no | — | drives the corresponding port/behaviour |
  | `view` (View) | string | no | — | drives the corresponding port/behaviour |
  | `filterByFormula` (Filter by formula) | string | no | — | drives the corresponding port/behaviour |
  | `fields` (Fields) | collection | no | — | drives the corresponding port/behaviour |
  | `sortField` (Sort field) | string | no | — | drives the corresponding port/behaviour |
  | `sortDirection` (Sort direction) | options | no | — | drives the corresponding port/behaviour |
  | `maxRecords` (Max records) | number | no | — | drives the corresponding port/behaviour |
  | `pageSize` (Page size) | number | no | — | drives the corresponding port/behaviour |
  | `offset` (Offset) | string | no | — | drives the corresponding port/behaviour |
  | `baseUrl` (Base URL) | string | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/credentialsStage3b.test.ts`, `tests/integration/graph/nodes/io/ioNodes.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### GraphQL — `core.io.graphql`

- **Category / family:** IO · labels: io, graphql, api, query
- **Description:** Run GraphQL queries and mutations against an endpoint.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/io/graphql`; `@decaf-ts/integrations/shared/http`
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(query|mutation): `operation`
  - string: `endpoint`, `query`, `operationName`
  - any: `variables`
- **Output ports:** `result` (object), `errors` (array)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `operation` (Operation) | options | no | "query" | drives the corresponding port/behaviour |
  | `endpoint` (Endpoint) | string | no | — | drives the corresponding port/behaviour |
  | `query` (Query) | string | no | — | drives the corresponding port/behaviour |
  | `variables` (Variables) | string | no | — | drives the corresponding port/behaviour |
  | `operationName` (Operation name) | string | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/credentialsStage3b.test.ts`, `tests/integration/graph/nodes/io/ioNodes.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Microsoft Excel — `core.io.microsoftExcel`

- **Category / family:** IO · labels: io, microsoft, excel, spreadsheet, onedrive
- **Description:** Read and write Excel workbook ranges and table rows in OneDrive or SharePoint.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/io/microsoft-excel`; `@decaf-ts/integrations/shared/http`; MicrosoftExcelService
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(listWorksheets|getRange|updateRange|listTables|addTableRow): `operation`
  - string: `itemId`, `driveId`, `worksheet`, `range`, `values`, `tableId`, `baseUrl`
- **Output ports:** `result` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `operation` (Operation) | options | no | "getRange" | drives the corresponding port/behaviour |
  | `itemId` (Workbook item ID) | string | no | — | drives the corresponding port/behaviour |
  | `driveId` (Drive ID) | string | no | — | drives the corresponding port/behaviour |
  | `worksheet` (Worksheet) | string | no | — | drives the corresponding port/behaviour |
  | `range` (Range) | string | no | — | drives the corresponding port/behaviour |
  | `values` (Values (JSON)) | string | no | — | drives the corresponding port/behaviour |
  | `tableId` (Table ID) | string | no | — | drives the corresponding port/behaviour |
  | `baseUrl` (Base URL) | string | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/vendors/Stage5cVendorNodesLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/Stage5cVendorNodes.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Confluence — `core.io.confluence`

- **Category / family:** IO · labels: io, confluence, wiki, atlassian, documentation
- **Description:** Read, create, update, and search Confluence pages and spaces.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/io/confluence`; `@decaf-ts/integrations/shared/http`; ConfluenceService
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(getPage|listSpaces|createPage|updatePage|deletePage|search): `operation`
  - string: `pageId`, `spaceKey`, `title`, `body`, `parentId`, `cql`, `baseUrl`
  - number: `version`, `limit`
- **Output ports:** `result` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `operation` (Operation) | options | no | "getPage" | drives the corresponding port/behaviour |
  | `pageId` (Page ID) | string | no | — | drives the corresponding port/behaviour |
  | `spaceKey` (Space key) | string | no | — | drives the corresponding port/behaviour |
  | `title` (Title) | string | no | — | drives the corresponding port/behaviour |
  | `body` (Body) | string | no | — | drives the corresponding port/behaviour |
  | `parentId` (Parent page ID) | string | no | — | drives the corresponding port/behaviour |
  | `version` (Version) | number | no | — | drives the corresponding port/behaviour |
  | `cql` (CQL query) | string | no | — | drives the corresponding port/behaviour |
  | `limit` (Limit) | number | no | — | drives the corresponding port/behaviour |
  | `baseUrl` (Base URL) | string | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/vendors/Stage5cVendorNodesLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/Stage5cVendorNodes.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Jira — `core.io.jira`

- **Category / family:** IO · labels: io, jira, issues, atlassian, project
- **Description:** Create, read, update, transition, and search Jira issues.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/io/jira`; `@decaf-ts/integrations/shared/http`; JiraService
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(createIssue|search|getIssue|updateIssue|deleteIssue|addComment|getTransitions|transitionIssue): `operation`
  - string: `projectKey`, `issueType`, `summary`, `description`, `issueKey`, `fields`, `comment`, `transitionId`, `jql`, `baseUrl`
  - number: `maxResults`
- **Output ports:** `result` (object), `issueKey` (string)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `operation` (Operation) | options | no | "createIssue" | drives the corresponding port/behaviour |
  | `projectKey` (Project key) | string | no | — | drives the corresponding port/behaviour |
  | `issueType` (Issue type) | string | no | — | drives the corresponding port/behaviour |
  | `summary` (Summary) | string | no | — | drives the corresponding port/behaviour |
  | `description` (Description) | string | no | — | drives the corresponding port/behaviour |
  | `issueKey` (Issue key) | string | no | — | drives the corresponding port/behaviour |
  | `fields` (Fields (JSON)) | string | no | — | drives the corresponding port/behaviour |
  | `comment` (Comment) | string | no | — | drives the corresponding port/behaviour |
  | `transitionId` (Transition ID) | string | no | — | drives the corresponding port/behaviour |
  | `jql` (JQL query) | string | no | — | drives the corresponding port/behaviour |
  | `maxResults` (Max results) | number | no | — | drives the corresponding port/behaviour |
  | `baseUrl` (Base URL) | string | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/vendors/Stage5cVendorNodesLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/Stage5cVendorNodes.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Google Docs — `core.io.googleDocs`

- **Category / family:** IO · labels: io, google, docs, document
- **Description:** Create and edit Google Docs documents, including batch updates.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/io/google-docs`; `@decaf-ts/integrations/shared/http`; GoogleDocsService
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(createDocument|getDocument|appendText|replaceAllText|batchUpdate): `operation`
  - string: `documentId`, `title`, `text`, `findText`, `replaceText`, `requests`, `baseUrl`
  - boolean: `matchCase`
- **Output ports:** `result` (object), `documentId` (string)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `operation` (Operation) | options | no | "getDocument" | drives the corresponding port/behaviour |
  | `documentId` (Document ID) | string | no | — | drives the corresponding port/behaviour |
  | `title` (Title) | string | no | — | drives the corresponding port/behaviour |
  | `text` (Text) | string | no | — | drives the corresponding port/behaviour |
  | `findText` (Find text) | string | no | — | drives the corresponding port/behaviour |
  | `replaceText` (Replace with) | string | no | — | drives the corresponding port/behaviour |
  | `matchCase` (Match case) | boolean | no | — | drives the corresponding port/behaviour |
  | `requests` (Requests (JSON)) | string | no | — | drives the corresponding port/behaviour |
  | `baseUrl` (Base URL) | string | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/vendors/Stage5cVendorNodesLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/Stage5cVendorNodes.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Microsoft SharePoint — `core.io.microsoftSharePoint`

- **Category / family:** IO · labels: io, microsoft, sharepoint, files, lists
- **Description:** Browse SharePoint sites, lists, list items, and drive items through Microsoft Graph.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/io/microsoft-sharepoint`; `@decaf-ts/integrations/shared/http`; MicrosoftSharePointService
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(listSites|getSite|listLists|listItems|createListItem|listDriveItems): `operation`
  - string: `siteId`, `listId`, `itemId`, `search`, `filter`, `fields`, `baseUrl`
  - number: `top`
- **Output ports:** `result` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `operation` (Operation) | options | no | "listSites" | drives the corresponding port/behaviour |
  | `siteId` (Site ID) | string | no | — | drives the corresponding port/behaviour |
  | `listId` (List ID) | string | no | — | drives the corresponding port/behaviour |
  | `itemId` (Drive item ID) | string | no | — | drives the corresponding port/behaviour |
  | `search` (Search) | string | no | — | drives the corresponding port/behaviour |
  | `top` (Limit) | number | no | — | drives the corresponding port/behaviour |
  | `filter` (Filter) | string | no | — | drives the corresponding port/behaviour |
  | `fields` (Fields (JSON)) | string | no | — | drives the corresponding port/behaviour |
  | `baseUrl` (Base URL) | string | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/vendors/Stage5cVendorNodesLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/Stage5cVendorNodes.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Google Calendar — `core.io.googleCalendar`

- **Category / family:** IO · labels: io, google, calendar, events, scheduling
- **Description:** List calendars and create, read, update, or delete Google Calendar events.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/calendar/google-calendar`; `@decaf-ts/integrations/shared/http`; GoogleCalendarService
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(listEvents|createEvent|deleteEvent|listCalendars|getEvent|updateEvent): `operation`
  - string: `calendarId`, `eventId`, `summary`, `description`, `location`, `start`, `end`, `timeZone`, `attendees`, `timeMin`, `timeMax`, `q`, `baseUrl`
  - number: `maxResults`
  - boolean: `singleEvents`
- **Output ports:** `result` (object), `eventId` (string)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `operation` (Operation) | options | no | "listEvents" | drives the corresponding port/behaviour |
  | `calendarId` (Calendar ID) | string | no | — | drives the corresponding port/behaviour |
  | `eventId` (Event ID) | string | no | — | drives the corresponding port/behaviour |
  | `summary` (Summary) | string | no | — | drives the corresponding port/behaviour |
  | `description` (Description) | string | no | — | drives the corresponding port/behaviour |
  | `location` (Location) | string | no | — | drives the corresponding port/behaviour |
  | `start` (Start) | string | no | — | drives the corresponding port/behaviour |
  | `end` (End) | string | no | — | drives the corresponding port/behaviour |
  | `timeZone` (Time zone) | string | no | — | drives the corresponding port/behaviour |
  | `attendees` (Attendees) | string | no | — | drives the corresponding port/behaviour |
  | `timeMin` (Earliest time) | string | no | — | drives the corresponding port/behaviour |
  | `timeMax` (Latest time) | string | no | — | drives the corresponding port/behaviour |
  | `maxResults` (Max results) | number | no | — | drives the corresponding port/behaviour |
  | `q` (Search text) | string | no | — | drives the corresponding port/behaviour |
  | `singleEvents` (Expand recurring events) | boolean | no | — | drives the corresponding port/behaviour |
  | `baseUrl` (Base URL) | string | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/vendors/Stage5cVendorNodesLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/Stage5cVendorNodes.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Spreadsheet File — `core.io.spreadsheetFile`

- **Category / family:** IO · labels: io, spreadsheet, csv, tsv, json, xlsx, ods, xls
- **Description:** Read a spreadsheet file (CSV, TSV, JSON, XLSX, ODS) into rows, or write rows into a spreadsheet file (CSV, TSV, JSON, XLSX, ODS, XLS).
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/io/spreadsheet`; SpreadsheetService/WorkbookService (@decaf-ts/integrations/io/spreadsheet)
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(parse|write): `operation`
  - enum(csv|json|tsv|xlsx|ods|xls): `format`
  - string: `delimiter`, `content`, `sheetName`, `fileName`
  - array: `rows`, `header`
  - boolean: `hasHeader`
- **Output ports:** `result` (object), `rows` (array), `header` (array), `bytes` (number)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `operation` (Operation) | options | no | "parse" | drives the corresponding port/behaviour |
  | `format` (Format) | options | no | — | drives the corresponding port/behaviour |
  | `delimiter` (Delimiter) | string | no | — | drives the corresponding port/behaviour |
  | `content` (Content) | string | no | — | drives the corresponding port/behaviour |
  | `rows` (Rows) | collection | no | — | drives the corresponding port/behaviour |
  | `header` (Header) | collection | no | — | drives the corresponding port/behaviour |
  | `sheetName` (Sheet name) | string | no | — | drives the corresponding port/behaviour |
  | `fileName` (File name) | string | no | — | e.g. report.xlsx |
  | `hasHeader` (Has header) | boolean | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 3 test file(s) reference this kind; `tests/integration/graph/nodes/io/ioNodes.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/basic/http-file-download.workflow.ts`, `src/workflows/basic/spreadsheet-files.workflow.ts`.
- **UI validation recipe:** open reference workflow **fixture-http-file-download, fixture-spreadsheet-files** in the for-angular graph editor, find this node on the canvas/an open run, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Convert to File — `core.io.convertToFile`

- **Category / family:** IO · labels: io, file, convert, binary, csv, json
- **Description:** Convert JSON data to a file (CSV, HTML, iCal, RTF, XLSX, XLS, ODS, JSON, text, or binary).
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/io/spreadsheet`; WorkbookService (@decaf-ts/integrations/io/spreadsheet)
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(csv|html|iCal|ods|rtf|xls|xlsx|toJson|toText|toBinary): `operation`
  - string: `sourceProperty`, `sheetName`, `fileName`, `mimeType`, `delimiter`, `caption`
  - enum(once|each): `mode`
  - boolean: `headerRow`, `addBOM`, `format`, `dataIsBase64`, `customStyling`, `capitalize`
- **Output ports:** `result` (object), `bytes` (number)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | yes | — | drives the corresponding port/behaviour |
  | `operation` (Operation) | options | no | "csv" | drives the corresponding port/behaviour |
  | `sourceProperty` (Source property) | string | no | — | Field name or dotted path |
  | `mode` (Mode) | options | no | "once" | drives the corresponding port/behaviour |
  | `sheetName` (Sheet name) | string | no | — | drives the corresponding port/behaviour |
  | `fileName` (File name) | string | no | — | e.g. report.csv |
  | `mimeType` (MIME type) | string | no | — | drives the corresponding port/behaviour |
  | `delimiter` (Delimiter) | string | no | "," | drives the corresponding port/behaviour |
  | `headerRow` (Header row) | boolean | no | true | drives the corresponding port/behaviour |
  | `addBOM` (Add byte order mark (BOM)) | boolean | no | false | drives the corresponding port/behaviour |
  | `format` (Format JSON) | boolean | no | false | drives the corresponding port/behaviour |
  | `dataIsBase64` (Data is base64) | boolean | no | true | drives the corresponding port/behaviour |
  | `caption` (Caption) | string | no | — | drives the corresponding port/behaviour |
  | `customStyling` (Custom styling) | boolean | no | false | drives the corresponding port/behaviour |
  | `capitalize` (Capitalize headers) | boolean | no | false | drives the corresponding port/behaviour |

- **Test coverage:** 7 test file(s) reference this kind; `tests/integration/graph/engineContracts.test.ts`, `tests/integration/graph/nodes/io/Stage5aIoLive.test.ts`, `tests/integration/mastra/MastraEngineNeutralParity.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/binary/GraphBinaryRetention.test.ts`, `tests/unit/graph/nodes/Stage5aIoTransforms.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/basic/order-analytics.workflow.ts`, `src/workflows/basic/spreadsheet-files.workflow.ts`.
- **UI validation recipe:** open reference workflow **fixture-order-analytics-segment-body, fixture-spreadsheet-files** in the for-angular graph editor, find this node on the canvas/an open run, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### HTML — `core.io.html`

- **Category / family:** IO · labels: io, html, template, table
- **Description:** Generate HTML templates, extract HTML content, or convert data to an HTML table.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** pure computation (no external service)
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(generateHtmlTemplate|extractHtmlContent|convertToHtmlTable): `operation`
  - string: `html`, `dataPropertyName`, `caption`, `tableAttributes`, `headerAttributes`, `rowAttributes`, `cellAttributes`
  - enum(json|binary): `sourceData`
  - array: `extractionValues`
  - boolean: `trimValues`, `cleanUpText`, `customStyling`, `capitalize`
- **Output ports:** `result` (object), `table` (string)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `operation` (Operation) | options | no | "generateHtmlTemplate" | drives the corresponding port/behaviour |
  | `html` (HTML template) | string | no | — | drives the corresponding port/behaviour |
  | `sourceData` (Source data) | options | no | "json" | drives the corresponding port/behaviour |
  | `dataPropertyName` (Data property) | string | no | "data" | data |
  | `extractionValues` (Extraction values) | collection | no | [] | Add extraction value |
  | `trimValues` (Trim values) | boolean | no | true | drives the corresponding port/behaviour |
  | `cleanUpText` (Clean up text) | boolean | no | false | drives the corresponding port/behaviour |
  | `caption` (Caption) | string | no | — | drives the corresponding port/behaviour |
  | `tableAttributes` (Table attributes) | string | no | — | drives the corresponding port/behaviour |
  | `headerAttributes` (Header attributes) | string | no | — | drives the corresponding port/behaviour |
  | `rowAttributes` (Row attributes) | string | no | — | drives the corresponding port/behaviour |
  | `cellAttributes` (Cell attributes) | string | no | — | drives the corresponding port/behaviour |
  | `customStyling` (Custom styling) | boolean | no | false | drives the corresponding port/behaviour |
  | `capitalize` (Capitalize headers) | boolean | no | false | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/io/Stage5aIoLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/Stage5aIoTransforms.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### HTML Extract — `core.io.htmlExtract`

- **Category / family:** IO · labels: io, html, extract, css
- **Description:** Extract data from HTML using CSS selectors.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** pure computation (no external service)
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(json|binary): `sourceData`
  - string: `dataPropertyName`
  - array: `extractionValues`
  - boolean: `trimValues`, `cleanUpText`
- **Output ports:** `result` (array)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | yes | — | drives the corresponding port/behaviour |
  | `sourceData` (Source data) | options | no | "json" | drives the corresponding port/behaviour |
  | `dataPropertyName` (Data property) | string | no | "data" | data |
  | `extractionValues` (Extraction values) | collection | no | [] | Add extraction value |
  | `trimValues` (Trim values) | boolean | no | true | drives the corresponding port/behaviour |
  | `cleanUpText` (Clean up text) | boolean | no | false | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/io/Stage5aIoLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/Stage5aIoTransforms.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Markdown — `core.io.markdown`

- **Category / family:** IO · labels: io, markdown, html, convert
- **Description:** Convert data between Markdown and HTML.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** TurndownService
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(markdownToHtml|htmlToMarkdown): `mode`
  - string: `markdown`, `html`, `destinationKey`, `hr`, `bulletMarker`, `codeBlockFence`, `emDelimiter`, `strongDelimiter`, `ignore`
  - enum(setext|atx): `headingStyle`
  - enum(inlined|referenced): `linkStyle`
- **Output ports:** `result` (object), `content` (string)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `mode` (Mode) | options | no | "htmlToMarkdown" | drives the corresponding port/behaviour |
  | `markdown` (Markdown) | string | no | — | drives the corresponding port/behaviour |
  | `html` (HTML) | string | no | — | drives the corresponding port/behaviour |
  | `destinationKey` (Destination key) | string | no | — | Leave blank for a plain result |
  | `headingStyle` (Heading style) | options | no | — | drives the corresponding port/behaviour |
  | `hr` (Horizontal rule) | string | no | — | drives the corresponding port/behaviour |
  | `bulletMarker` (Bullet marker) | string | no | — | drives the corresponding port/behaviour |
  | `codeBlockFence` (Code block fence) | string | no | — | drives the corresponding port/behaviour |
  | `emDelimiter` (Emphasis delimiter) | string | no | — | drives the corresponding port/behaviour |
  | `strongDelimiter` (Strong delimiter) | string | no | — | drives the corresponding port/behaviour |
  | `linkStyle` (Link style) | options | no | — | drives the corresponding port/behaviour |
  | `ignore` (Ignored elements) | string | no | — | e.g. h1, p |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/io/Stage5aIoLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/Stage5aIoTransforms.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### XML — `core.io.xml`

- **Category / family:** IO · labels: io, xml, json, convert
- **Description:** Convert data from and to XML.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** pure computation (no external service)
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(jsonToXml|xmlToJson): `mode`
  - string: `dataPropertyName`, `destinationField`, `attrkey`, `charkey`, `rootName`
  - boolean: `explicitArray`, `explicitRoot`, `ignoreAttrs`, `mergeAttrs`, `normalize`, `normalizeTags`, `trim`, `cdata`, `headless`, `allowSurrogateChars`
- **Output ports:** `result` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | yes | — | drives the corresponding port/behaviour |
  | `mode` (Mode) | options | no | "xmlToJson" | drives the corresponding port/behaviour |
  | `dataPropertyName` (Property name) | string | no | "data" | data |
  | `destinationField` (Destination field) | string | no | — | Dotted path wrapping the result; empty returns it unwrapped |
  | `attrkey` (Attribute key) | string | no | "$" | drives the corresponding port/behaviour |
  | `charkey` (Character key) | string | no | "_" | drives the corresponding port/behaviour |
  | `explicitArray` (Explicit array) | boolean | no | false | drives the corresponding port/behaviour |
  | `explicitRoot` (Explicit root) | boolean | no | true | drives the corresponding port/behaviour |
  | `ignoreAttrs` (Ignore attributes) | boolean | no | false | drives the corresponding port/behaviour |
  | `mergeAttrs` (Merge attributes) | boolean | no | true | drives the corresponding port/behaviour |
  | `normalize` (Normalize) | boolean | no | false | drives the corresponding port/behaviour |
  | `normalizeTags` (Normalize tags) | boolean | no | false | drives the corresponding port/behaviour |
  | `trim` (Trim) | boolean | no | false | drives the corresponding port/behaviour |
  | `cdata` (CDATA) | boolean | no | false | drives the corresponding port/behaviour |
  | `headless` (Headless) | boolean | no | false | drives the corresponding port/behaviour |
  | `rootName` (Root name) | string | no | "root" | drives the corresponding port/behaviour |
  | `allowSurrogateChars` (Allow surrogate chars) | boolean | no | false | drives the corresponding port/behaviour |

- **Test coverage:** 5 test file(s) reference this kind; `tests/integration/graph/nodes/io/Stage5aIoLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/Stage5SecurityXmlEntityExpansion.test.ts`, `tests/unit/graph/nodes/Stage5aIoTransforms.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Read Binary File — `core.io.readBinaryFile`

- **Category / family:** IO · labels: io, file, binary, read
- **Description:** Read a binary file from disk as a base64 file payload.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** GraphBinaryAccess
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - string: `filePath`, `path`
- **Output ports:** `result` (object), `fileName` (string), `mimeType` (string), `bytes` (number)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `filePath` (File path) | string | no | — | /data/example.jpg |
  | `path` (File path) | string | no | — | /data/example.jpg |

- **Test coverage:** 7 test file(s) reference this kind; `tests/integration/graph/binaryStreaming.test.ts`, `tests/integration/graph/engineContracts.test.ts`, `tests/integration/graph/nodes/io/Stage5aIoLive.test.ts`, `tests/integration/mastra/MastraEngineNeutralParity.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/Stage5aIoTransforms.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/basic/order-analytics.workflow.ts`.
- **UI validation recipe:** open reference workflow **fixture-order-analytics-segment-body** in the for-angular graph editor, find this node on the canvas/an open run, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Read Binary Files — `core.io.readBinaryFiles`

- **Category / family:** IO · labels: io, file, binary, glob
- **Description:** Read binary files matching a glob pattern from disk.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** GraphBinaryAccess
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - string: `fileSelector`, `pattern`
- **Output ports:** `result` (array), `files` (number), `bytes` (number)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `fileSelector` (File selector) | string | no | — | *.jpg |
  | `pattern` (File selector) | string | no | — | *.jpg |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/io/Stage5aIoLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/Stage5aIoTransforms.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Write Binary File — `core.io.writeBinaryFile`

- **Category / family:** IO · labels: io, file, binary, write
- **Description:** Write a binary file payload to disk.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** GraphBinaryAccess
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - string: `fileName`, `path`, `dataPropertyName`
  - enum(auto|base64|utf8): `encoding`
  - boolean: `append`, `createDirectories`
- **Output ports:** `result` (object), `bytes` (number)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | yes | — | drives the corresponding port/behaviour |
  | `fileName` (File name) | string | no | — | /data/example.jpg |
  | `path` (File name) | string | no | — | /data/example.jpg |
  | `dataPropertyName` (Data property) | string | no | "data" | drives the corresponding port/behaviour |
  | `encoding` (Encoding) | options | no | "auto" | drives the corresponding port/behaviour |
  | `append` (Append) | boolean | no | false | drives the corresponding port/behaviour |
  | `createDirectories` (Create directories) | boolean | no | true | drives the corresponding port/behaviour |

- **Test coverage:** 7 test file(s) reference this kind; `tests/integration/graph/binaryStreaming.test.ts`, `tests/integration/graph/engineContracts.test.ts`, `tests/integration/graph/nodes/io/Stage5aIoLive.test.ts`, `tests/integration/mastra/MastraEngineNeutralParity.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/Stage5aIoTransforms.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/basic/order-analytics.workflow.ts`.
- **UI validation recipe:** open reference workflow **fixture-order-analytics-segment-body** in the for-angular graph editor, find this node on the canvas/an open run, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Respond to Webhook — `core.io.respondToWebhook`

- **Category / family:** IO · labels: io, webhook, response
- **Description:** Produce the HTTP response correlated with the current run.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** GraphWebhookResponseRegistry (engine)
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(text|json|firstIncomingItem|allIncomingItems|noData): `respondWith`
  - number: `responseCode`
  - object: `responseHeaders`, `responseBody`
- **Output ports:** `response` (object), `delivered` (boolean)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `respondWith` (Respond with) | options | no | "firstIncomingItem" | drives the corresponding port/behaviour |
  | `responseCode` (Response code) | number | no | 200 | drives the corresponding port/behaviour |
  | `responseHeaders` (Response headers) | object | no | — | drives the corresponding port/behaviour |
  | `responseBody` (Response body) | object | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 5 test file(s) reference this kind; `tests/integration/graph/generalEngineIoNodes.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/GeneralEngineNodeManifests.test.ts`, `tests/unit/graph/nodes/IoNodeKinds.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.



<!-- ===== 02-nodes-flow-loops-utility.md ===== -->

# 02 — Nodes: Flow Control, Loops, Utility

Generated from the runtime manifests (`GRAPH_BUILT_IN_NODE_MANIFESTS` + `MASTRA_NODE_MANIFESTS`). Structural nodes. Flow/loop nodes are compiled specially by the Mastra backend (native branch/parallel/foreach/loop constructs) rather than adapted as a step; `core.flow.break` is the only unsupported Mastra kind.

**Nodes in this file: 14.**

Legend: `*` after a port id = required. "Port-replaceable config" lists the node properties the engine can substitute with an incoming port value at run time (manifest `input` ports with `configurable: true`). Parameters are the editor/config form fields and are persisted as node parameters/state.

**Storybook coverage in this file:** 13 of 14 kinds have a dedicated Storybook entry (13 `Graph/Node Workflows` + 0 boundary rendering); the rest have no frontend-manifest story yet. Full matrix and recipe: `07-storybook-coverage.md`.


---
### Execute Sub-workflow — `core.flow.executeSubWorkflow`

- **Category / family:** Flow Control · labels: flow, workflow, subworkflow
- **Description:** Run a child workflow and await its result boundary.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** GraphExecutionEngine (nested workflow execution) + workflow store
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - string: `workflowId`, `inputPort`
  - object: `workflow`
  - enum(once|perItem): `mode`
- **Output ports:** `result` (object), `outputs` (object), `childRunId` (string)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `workflowId` (Workflow ID) | string | no | — | Saved workflow identifier |
  | `workflow` (Inline workflow) | object | no | — | drives the corresponding port/behaviour |
  | `mode` (Mode) | options | no | "once" | drives the corresponding port/behaviour |
  | `inputPort` (Input port) | string | no | "value" | value |

- **Test coverage:** 7 test file(s) reference this kind; `tests/integration/graph/generalEngineIoNodes.test.ts`, `tests/integration/graph/graphSubWorkflowBudgets.test.ts`, `tests/integration/graph/nodes/triggers/ExecuteWorkflowLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/GeneralEngineNodeManifests.test.ts`, `tests/unit/graph/nodes/SubWorkflowNodes.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### If — `core.flow.if`

- **Category / family:** Flow Control · labels: flow, conditional, branch
- **Description:** Conditional branch. Evaluates the configured condition and routes the input to the matching output.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** GraphConditionEvaluator / CodeSandboxEvaluator
- **Data input ports:** `value` (string)
- **Port-replaceable config (configurable input ports):** 
  - object: `condition`
  - boolean: `else`
- **Output ports:** `then` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (Input value) | string | yes | — | Value to evaluate |
  | `condition` (Condition) | object | no | — | Condition expression to evaluate |
  | `else` (Else) | boolean | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 17 test file(s) reference this kind; `tests/integration/graph/engineContracts.test.ts`, `tests/integration/graph/nodes/GeneralEngineFlowLive.test.ts`, `tests/integration/mastra/MastraEngineNeutralParity.test.ts`, `tests/integration/mastra/MastraParallelTopology.test.ts`, `tests/unit/graph/ConditionEvaluator.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/GraphNodeCatalogue.test.ts`, `tests/unit/graph/GraphValidationContracts.test.ts` … (+9 more).
- **Fixture workflow(s):** `src/workflows/basic/if-switch.workflow.ts`, `src/workflows/basic/index.ts`, `src/workflows/basic/order-analytics.workflow.ts`, `src/workflows/mastra/composites.ts`.
- **UI validation recipe:** open reference workflow **fixture-if-switch, fixture-order-analytics-segment-body** in the for-angular graph editor, find this node on the canvas/an open run, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** `Graph/Node Workflows → flowIf` (`for-angular/src/stories/graph-node-workflows.stories.ts`; story id `graph-node-workflows--flow-if`). Opens fixture `fixture-if-switch` on the real graph page and shows the node's run inputs/outputs when Play is enabled. Runnable today on the named engine (subject to the as-graph backend being started; see the module header for `?graphBackend=`). Config-only view: `Graph/Node Configurations → flowIf` (`for-angular/src/stories/graph-node-configs.stories.ts`; story id `graph-node-configurations--flow-if`).

---

### Switch — `core.flow.switch`

- **Category / family:** Flow Control · labels: flow, switch, multi-branch
- **Description:** Multi-branch switch. Routes the input to the first matching case output, or the default output.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** GraphConditionEvaluator
- **Data input ports:** `value` (string)
- **Port-replaceable config (configurable input ports):** none
- **Output ports:** none
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (Input value) | string | yes | — | Value to switch on |
  | `defaultPort` (Default port) | string | no | — | drives the corresponding port/behaviour |
  | `cases` (Cases) | collection | yes | — | drives the corresponding port/behaviour |
  | `hasDefault` (Has default) | boolean | no | false | drives the corresponding port/behaviour |
  | `switch` (Switch) | object | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 11 test file(s) reference this kind; `tests/integration/graph/engine-workflows.test.ts`, `tests/unit/graph/ForeachLoopNode.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/GraphExecutionEngine.test.ts`, `tests/unit/graph/GraphNodeManifestResolver.test.ts`, `tests/unit/graph/SwitchFlowNode.test.ts`, `tests/unit/graph/decorated-compilation.test.ts`, `tests/unit/graph/mastra/MastraNodeRegistry.test.ts` … (+3 more).
- **Fixture workflow(s):** `src/workflows/basic/if-switch.workflow.ts`, `src/workflows/basic/index.ts`.
- **UI validation recipe:** open reference workflow **fixture-if-switch** in the for-angular graph editor, find this node on the canvas/an open run, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** `Graph/Node Workflows → flowSwitch` (`for-angular/src/stories/graph-node-workflows.stories.ts`; story id `graph-node-workflows--flow-switch`). Opens fixture `fixture-if-switch` on the real graph page and shows the node's run inputs/outputs when Play is enabled. Runnable today on the named engine (subject to the as-graph backend being started; see the module header for `?graphBackend=`). Config-only view: `Graph/Node Configurations → flowSwitch` (`for-angular/src/stories/graph-node-configs.stories.ts`; story id `graph-node-configurations--flow-switch`).

---

### Map — `core.utility.map`

- **Category / family:** Utility · labels: utility, map, transform
- **Description:** Evaluates an expression once per input item and emits the mapped items.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** CodeSandboxEvaluator (engine code sandbox)
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - string: `expression`*
- **Output ports:** `result` (object), `count` (number)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | yes | — | drives the corresponding port/behaviour |
  | `expression` (Expression) | code | yes | — | $item.price * $item.qty |

- **Test coverage:** 7 test file(s) reference this kind; `tests/integration/graph/nodes/GeneralEngineFlowLive.test.ts`, `tests/integration/mastra/MastraEngineNeutralParity.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/GraphExecutionEngine.test.ts`, `tests/unit/graph/dagster/DagsterGraphExecutionBackend.test.ts`, `tests/unit/graph/nodes/MapNode.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/basic/event-map.workflow.ts`, `src/workflows/basic/index.ts`, `src/workflows/mastra/composites.ts`.
- **UI validation recipe:** open reference workflow **fixture-event-map** in the for-angular graph editor, find this node on the canvas/an open run, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** `Graph/Node Workflows → utilityMap` (`for-angular/src/stories/graph-node-workflows.stories.ts`; story id `graph-node-workflows--utility-map`). Opens fixture `fixture-event-map` on the real graph page and shows the node's run inputs/outputs when Play is enabled. Runnable today on the named engine (subject to the as-graph backend being started; see the module header for `?graphBackend=`). Config-only view: `Graph/Node Configurations → utilityMap` (`for-angular/src/stories/graph-node-configs.stories.ts`; story id `graph-node-configurations--utility-map`).

---

### Delay — `core.flow.delay`

- **Category / family:** Utility · labels: flow, delay, wait
- **Description:** Pauses execution for the configured duration (in milliseconds), then forwards the input unchanged.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** abort signal / timers
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - number: `timeoutMs`
- **Output ports:** `value` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | yes | — | drives the corresponding port/behaviour |
  | `timeoutMs` (Timeout (ms)) | number | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 11 test file(s) reference this kind; `tests/integration/graph/engineContracts.test.ts`, `tests/integration/graph/graphSubWorkflowBudgets.test.ts`, `tests/integration/graph/loopBodyLayout.test.ts`, `tests/integration/nest/GraphOperationsHttp.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/GraphExecutionEngine.test.ts`, `tests/unit/graph/mastra/MastraDefaultStepHandlers.test.ts`, `tests/unit/graph/mastra/MastraOnlyKindLocalFailClosed.test.ts` … (+3 more).
- **Fixture workflow(s):** `src/workflows/basic/index.ts`, `src/workflows/basic/webhook-form.workflow.ts`.
- **UI validation recipe:** open reference workflow **fixture-webhook-form** in the for-angular graph editor, find this node on the canvas/an open run, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** `Graph/Node Workflows → flowDelay` (`for-angular/src/stories/graph-node-workflows.stories.ts`; story id `graph-node-workflows--flow-delay`). Opens fixture `fixture-webhook-form` on the real graph page and shows the node's run inputs/outputs when Play is enabled. Runnable today on the named engine (subject to the as-graph backend being started; see the module header for `?graphBackend=`). Config-only view: `Graph/Node Configurations → flowDelay` (`for-angular/src/stories/graph-node-configs.stories.ts`; story id `graph-node-configurations--flow-delay`).

---

### Error boundary — `core.flow.errorBoundary`

- **Category / family:** Flow Control · labels: flow, error, try-catch
- **Description:** Wraps the input in a try/catch/finally. Emits the result on success, or the error on failure.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** GraphConditionEvaluator
- **Data input ports:** `value` (string)
- **Port-replaceable config (configurable input ports):** none
- **Output ports:** `result` (object), `error` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (Input value) | string | yes | — | Value to guard |

- **Test coverage:** 5 test file(s) reference this kind; `tests/integration/graph/nodes/GeneralEngineFlowLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/flow-builder.test.ts`, `tests/unit/graph/nodes/ErrorBoundaryFlowNode.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/basic/error-boundary.workflow.ts`, `src/workflows/basic/index.ts`.
- **UI validation recipe:** open reference workflow **fixture-error-boundary-try** in the for-angular graph editor, find this node on the canvas/an open run, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** `Graph/Node Workflows → flowErrorBoundary` (`for-angular/src/stories/graph-node-workflows.stories.ts`; story id `graph-node-workflows--flow-error-boundary`). Opens fixture `fixture-error-boundary` on the real graph page and shows the node's run inputs/outputs when Play is enabled. Runnable today on the named engine (subject to the as-graph backend being started; see the module header for `?graphBackend=`). Config-only view: `Graph/Node Configurations → flowErrorBoundary` (`for-angular/src/stories/graph-node-configs.stories.ts`; story id `graph-node-configurations--flow-error-boundary`).

---

### Human approval — `core.flow.humanApproval`

- **Category / family:** Flow Control · labels: flow, approval, suspend
- **Description:** Suspends execution until a human approves or rejects. Emits the approved value or a rejection.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** suspend/resume step semantics of the backend
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - string: `message`
  - boolean: `approved`
- **Output ports:** `approved` (object), `rejected` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | yes | — | drives the corresponding port/behaviour |
  | `message` (Message) | string | no | — | Message shown to the approver |
  | `approved` (Approved) | boolean | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 10 test file(s) reference this kind; `tests/integration/mastra/MastraResumeSuspend.test.ts`, `tests/integration/mastra/MastraRunRecoveryResume.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/mastra/MastraCatalogueOwnership.test.ts`, `tests/unit/graph/mastra/MastraHumanApprovalInline.test.ts`, `tests/unit/graph/mastra/MastraNodeRegistry.test.ts`, `tests/unit/graph/mastra/MastraObservability.test.ts`, `tests/unit/graph/mastra/MastraWorkflowCompiler.test.ts` … (+2 more).
- **Fixture workflow(s):** `src/workflows/basic/human-approval.workflow.ts`, `src/workflows/basic/index.ts`.
- **UI validation recipe:** open reference workflow **fixture-human-approval** in the for-angular graph editor, find this node on the canvas/an open run, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** `Graph/Node Workflows → flowHumanApproval` (`for-angular/src/stories/graph-node-workflows.stories.ts`; story id `graph-node-workflows--flow-human-approval`). Opens fixture `fixture-human-approval` on the real graph page and shows the node's run inputs/outputs when Play is enabled. Runnable today on the named engine (subject to the as-graph backend being started; see the module header for `?graphBackend=`). Config-only view: `Graph/Node Configurations → flowHumanApproval` (`for-angular/src/stories/graph-node-configs.stories.ts`; story id `graph-node-configurations--flow-human-approval`).

---

### Code — `core.utility.code`

- **Category / family:** Utility · labels: utility, code, sandbox, transform
- **Description:** Runs user-authored JS/TS in a restricted VM sandbox. Supports placeholder syntax for workflow data references.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** CodeSandboxEvaluator (engine code sandbox)
- **Data input ports:** `code` (string)
- **Port-replaceable config (configurable input ports):** 
  - string: `defaultCode`
- **Output ports:** `result` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `code` (Code) | code | yes | — | // User-authored JS code |
  | `data` (data) | hidden | no | — | drives the corresponding port/behaviour |
  | `timeoutMs` (Timeout (ms)) | number | no | — | drives the corresponding port/behaviour |
  | `defaultCode` (Default code) | code | no | — | Code run when no code input is connected |
  | `language` (Language) | options | yes | "javascript" | drives the corresponding port/behaviour |

- **Test coverage:** 23 test file(s) reference this kind; `tests/integration/graph/codeNodeAsyncHang.test.ts`, `tests/integration/graph/engine-workflows.test.ts`, `tests/integration/graph/loopBodyLayout.test.ts`, `tests/integration/graph/workflow-upgrade.test.ts`, `tests/integration/mastra/MastraDefaultStepHandlersHost.test.ts`, `tests/integration/mastra/MastraEngineNeutralParity.test.ts`, `tests/integration/mastra/MastraExecuteTerminalStatus.test.ts`, `tests/unit/graph/CodeNode.test.ts` … (+15 more).
- **Fixture workflow(s):** `src/workflows/basic/error-boundary.workflow.ts`, `src/workflows/basic/foreach-break.workflow.ts`, `src/workflows/basic/if-switch.workflow.ts`, `src/workflows/basic/index.ts`, `src/workflows/basic/loops-while-until.workflow.ts`, `src/workflows/basic/order-analytics.workflow.ts`, `src/workflows/basic/schedule-code.workflow.ts`.
- **UI validation recipe:** open reference workflow **fixture-error-boundary-try, fixture-foreach-break-body, fixture-if-switch, fixture-loops-while-body, fixture-order-analytics-segment-body, fixture-schedule-code** in the for-angular graph editor, find this node on the canvas/an open run, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** `Graph/Node Workflows → utilityCode` (`for-angular/src/stories/graph-node-workflows.stories.ts`; story id `graph-node-workflows--utility-code`). Opens fixture `fixture-schedule-code` on the real graph page and shows the node's run inputs/outputs when Play is enabled. Runnable today on the named engine (subject to the as-graph backend being started; see the module header for `?graphBackend=`). Config-only view: `Graph/Node Configurations → utilityCode` (`for-angular/src/stories/graph-node-configs.stories.ts`; story id `graph-node-configurations--utility-code`).

---

### Log — `core.flow.log`

- **Category / family:** Utility · labels: flow, log, debug, utility
- **Description:** Logs the input value to the execution logger and forwards it unchanged.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** GraphExecutionContext.logger / run log event stream
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - string: `level`
- **Output ports:** `value` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | yes | — | drives the corresponding port/behaviour |
  | `message` (Message) | string | no | — | Message to log |
  | `level` (Log level) | string | no | — | info, warn, error, ... |

- **Test coverage:** 16 test file(s) reference this kind; `tests/integration/graph/loopBodyLayout.test.ts`, `tests/integration/graph/nodes/GeneralEngineFlowLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/GraphRunLogger.test.ts`, `tests/unit/graph/dagster/DagsterExecuteReplayExploit.test.ts`, `tests/unit/graph/dagster/DagsterGraphExecutionBackend.test.ts`, `tests/unit/graph/dagster/DagsterIdShadowing.test.ts`, `tests/unit/graph/dagster/DagsterWorkflowRunnable.test.ts` … (+8 more).
- **Fixture workflow(s):** `src/workflows/basic/human-approval.workflow.ts`, `src/workflows/basic/index.ts`, `src/workflows/basic/manual-log.workflow.ts`, `src/workflows/basic/webhook-form.workflow.ts`, `src/workflows/mastra/chat-agent.workflow.ts`.
- **UI validation recipe:** open reference workflow **fixture-human-approval, fixture-manual-log, fixture-webhook-form, fixture-chat-agent** in the for-angular graph editor, find this node on the canvas/an open run, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** `Graph/Node Workflows → flowLog` (`for-angular/src/stories/graph-node-workflows.stories.ts`; story id `graph-node-workflows--flow-log`). Opens fixture `fixture-manual-log` on the real graph page and shows the node's run inputs/outputs when Play is enabled. Runnable today on the named engine (subject to the as-graph backend being started; see the module header for `?graphBackend=`). Config-only view: `Graph/Node Configurations → flowLog` (`for-angular/src/stories/graph-node-configs.stories.ts`; story id `graph-node-configurations--flow-log`).

---

### Utility Log — `core.utility.log`

- **Category / family:** Utility · labels: utility, log, debug, observability
- **Description:** Logs the input value to the run's ctx.logger at a configurable level and forwards it unchanged.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** GraphExecutionContext.logger / run log event stream
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - string: `level`
- **Output ports:** `value` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | yes | — | drives the corresponding port/behaviour |
  | `message` (Message) | string | no | — | Message to log |
  | `level` (Log level) | string | no | — | info, warn, error, ... |

- **Test coverage:** 8 test file(s) reference this kind; `tests/integration/graph/nodes/GeneralEngineFlowLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/GraphRunLogger.test.ts`, `tests/unit/graph/mastra/MastraDefaultStepHandlers.test.ts`, `tests/unit/graph/mastra/MastraNodeRegistry.test.ts`, `tests/unit/graph/mastra/MastraOnlyKindLocalFailClosed.test.ts`, `tests/unit/graph/nodes/UtilityLogNode.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/basic/index.ts`, `src/workflows/basic/manual-log.workflow.ts`, `src/workflows/basic/value-templates.workflow.ts`.
- **UI validation recipe:** open reference workflow **fixture-manual-log, fixture-value-templates** in the for-angular graph editor, find this node on the canvas/an open run, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** `Graph/Node Workflows → utilityLog` (`for-angular/src/stories/graph-node-workflows.stories.ts`; story id `graph-node-workflows--utility-log`). Opens fixture `fixture-manual-log` on the real graph page and shows the node's run inputs/outputs when Play is enabled. Runnable today on the named engine (subject to the as-graph backend being started; see the module header for `?graphBackend=`). Config-only view: `Graph/Node Configurations → utilityLog` (`for-angular/src/stories/graph-node-configs.stories.ts`; story id `graph-node-configurations--utility-log`).

---

### Break — `core.flow.break`

- **Category / family:** Flow Control · labels: flow, break, loop, control
- **Description:** Breaks out of the enclosing loop. The loop terminates early and returns the results collected so far.
- **Engine availability:** local: **yes** · Mastra: **no** · Dagster: **no (read-only deployment catalog)**. Mastra foreach cannot be interrupted, so this kind is blacklisted on the Mastra backend.
- **Services / collaborators:** pure computation (no external service)
- **Data input ports:** `value` (string)
- **Port-replaceable config (configurable input ports):** none
- **Output ports:** none
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (Value) | string | yes | — | Value to forward (collected as the last partial result) |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/GeneralEngineFlowLive.test.ts`, `tests/integration/mastra/MastraEngineNeutralParity.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/basic/foreach-break.workflow.ts`, `src/workflows/basic/index.ts`.
- **UI validation recipe:** open reference workflow **fixture-foreach-break-body** in the for-angular graph editor, find this node on the canvas/an open run, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** `Graph/Node Workflows → flowBreak` (`for-angular/src/stories/graph-node-workflows.stories.ts`; story id `graph-node-workflows--flow-break`). Opens fixture `fixture-foreach-break` on the real graph page and shows the node's run inputs/outputs when Play is enabled. Runnable today on the named engine (subject to the as-graph backend being started; see the module header for `?graphBackend=`). Config-only view: `Graph/Node Configurations → flowBreak` (`for-angular/src/stories/graph-node-configs.stories.ts`; story id `graph-node-configurations--flow-break`).

---

### Foreach loop — `core.loop.foreach`

- **Category / family:** Loop · labels: loop, iteration, foreach
- **Description:** Iterates over an array input and executes the body once per item (or per slice of items).
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** GraphExecutionEngine (nested body execution) + GraphLoopExecutionContext
- **Data input ports:** none
- **Port-replaceable config (configurable input ports):** none
- **Output ports:** `results` (array), `completed` (array), `iterations` (number), `broken` (boolean), `state` (any), `item` (any)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `maxIterations` (Max iterations) | number | no | — | drives the corresponding port/behaviour |
  | `condition` (Condition) | object | no | — | drives the corresponding port/behaviour |
  | `itemPort` (Item port) | string | no | — | drives the corresponding port/behaviour |
  | `resultPort` (Result port) | string | no | — | drives the corresponding port/behaviour |
  | `statePort` (State port) | string | no | — | drives the corresponding port/behaviour |
  | `slice` (Slice size) | number | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 16 test file(s) reference this kind; `tests/integration/graph/engine-workflows.test.ts`, `tests/integration/graph/engineContracts.test.ts`, `tests/integration/graph/graphSubWorkflowBudgets.test.ts`, `tests/integration/graph/loopBodyLayout.test.ts`, `tests/integration/mastra/MastraEngineNeutralParity.test.ts`, `tests/integration/mastra/MastraParallelTopology.test.ts`, `tests/unit/graph/ForeachLoopNode.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts` … (+8 more).
- **Fixture workflow(s):** `src/workflows/basic/foreach-break.workflow.ts`, `src/workflows/basic/index.ts`, `src/workflows/basic/order-analytics.workflow.ts`, `src/workflows/mastra/composites.ts`.
- **UI validation recipe:** open reference workflow **fixture-foreach-break-body, fixture-order-analytics-segment-body** in the for-angular graph editor, find this node on the canvas/an open run, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** `Graph/Node Workflows → loopForeach` (`for-angular/src/stories/graph-node-workflows.stories.ts`; story id `graph-node-workflows--loop-foreach`). Opens fixture `fixture-foreach-break` on the real graph page and shows the node's run inputs/outputs when Play is enabled. Runnable today on the named engine (subject to the as-graph backend being started; see the module header for `?graphBackend=`). Config-only view: `Graph/Node Configurations → loopForeach` (`for-angular/src/stories/graph-node-configs.stories.ts`; story id `graph-node-configurations--loop-foreach`).

---

### While loop — `core.loop.while`

- **Category / family:** Loop · labels: loop, conditional, while
- **Description:** Repeats the body while the condition is true (pre-condition).
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** GraphExecutionEngine (nested body execution) + GraphConditionEvaluator
- **Data input ports:** none
- **Port-replaceable config (configurable input ports):** none
- **Output ports:** `state` (any), `iterations` (number), `body` (any)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `maxIterations` (Max iterations) | number | no | — | drives the corresponding port/behaviour |
  | `condition` (Condition) | object | yes | — | drives the corresponding port/behaviour |
  | `statePort` (State port) | string | no | — | drives the corresponding port/behaviour |
  | `inputPort` (Input port) | string | no | — | drives the corresponding port/behaviour |
  | `outputPort` (Output port) | string | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 14 test file(s) reference this kind; `tests/integration/graph/loopBodyLayout.test.ts`, `tests/integration/graph/nodes/GeneralEngineFlowLive.test.ts`, `tests/integration/mastra/MastraEngineNeutralParity.test.ts`, `tests/unit/graph/ConditionEvaluator.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/GraphExecutionEngine.test.ts`, `tests/unit/graph/LoopMaxIterationsClamp.test.ts`, `tests/unit/graph/NestedLoopAuthPropagation.test.ts` … (+6 more).
- **Fixture workflow(s):** `src/workflows/basic/index.ts`, `src/workflows/basic/loops-while-until.workflow.ts`.
- **UI validation recipe:** open reference workflow **fixture-loops-while-body** in the for-angular graph editor, find this node on the canvas/an open run, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** `Graph/Node Workflows → loopWhile` (`for-angular/src/stories/graph-node-workflows.stories.ts`; story id `graph-node-workflows--loop-while`). Opens fixture `fixture-loops-while-until` on the real graph page and shows the node's run inputs/outputs when Play is enabled. Runnable today on the named engine (subject to the as-graph backend being started; see the module header for `?graphBackend=`). Config-only view: `Graph/Node Configurations → loopWhile` (`for-angular/src/stories/graph-node-configs.stories.ts`; story id `graph-node-configurations--loop-while`).

---

### Until loop — `core.loop.until`

- **Category / family:** Loop · labels: loop, conditional, until
- **Description:** Repeats the body until the condition is true (post-condition, runs at least once).
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** GraphExecutionEngine (nested body execution) + GraphConditionEvaluator
- **Data input ports:** none
- **Port-replaceable config (configurable input ports):** none
- **Output ports:** `state` (any), `iterations` (number), `body` (any)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `maxIterations` (Max iterations) | number | no | — | drives the corresponding port/behaviour |
  | `condition` (Condition) | object | yes | — | drives the corresponding port/behaviour |
  | `statePort` (State port) | string | no | — | drives the corresponding port/behaviour |
  | `inputPort` (Input port) | string | no | — | drives the corresponding port/behaviour |
  | `outputPort` (Output port) | string | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 10 test file(s) reference this kind; `tests/integration/graph/loopBodyLayout.test.ts`, `tests/integration/graph/nodes/GeneralEngineFlowLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/GraphExecutionEngine.test.ts`, `tests/unit/graph/flow-builder-code-condition.test.ts`, `tests/unit/graph/flow-builder.test.ts`, `tests/unit/graph/layout/GraphWorkflowLayout.test.ts`, `tests/unit/graph/mastra/MastraDefaultStepHandlers.test.ts` … (+2 more).
- **Fixture workflow(s):** `src/workflows/basic/index.ts`, `src/workflows/basic/loops-while-until.workflow.ts`.
- **UI validation recipe:** open reference workflow **fixture-loops-while-body** in the for-angular graph editor, find this node on the canvas/an open run, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** `Graph/Node Workflows → loopUntil` (`for-angular/src/stories/graph-node-workflows.stories.ts`; story id `graph-node-workflows--loop-until`). Opens fixture `fixture-loops-while-until` on the real graph page and shows the node's run inputs/outputs when Play is enabled. Runnable today on the named engine (subject to the as-graph backend being started; see the module header for `?graphBackend=`). Config-only view: `Graph/Node Configurations → loopUntil` (`for-angular/src/stories/graph-node-configs.stories.ts`; story id `graph-node-configurations--loop-until`).



<!-- ===== 02-nodes-storage-triggers-comms-devops.md ===== -->

# 02 — Nodes: Storage, Triggers, Comms, DevOps

Generated from the runtime manifests (`GRAPH_BUILT_IN_NODE_MANIFESTS` + `MASTRA_NODE_MANIFESTS`). Integration-backed nodes. Each wraps a reusable `@decaf-ts/integrations` service booted with explicit config (never reads secrets from Environment); credentials resolve through the engine credential service.

**Nodes in this file: 36.**

Legend: `*` after a port id = required. "Port-replaceable config" lists the node properties the engine can substitute with an incoming port value at run time (manifest `input` ports with `configurable: true`). Parameters are the editor/config form fields and are persisted as node parameters/state.

**Storybook coverage in this file:** 6 of 36 kinds have a dedicated Storybook entry (6 `Graph/Node Workflows` + 0 boundary rendering); the rest have no frontend-manifest story yet. Full matrix and recipe: `07-storybook-coverage.md`.


---
### PostgreSQL — `core.storage.postgres`

- **Category / family:** Storage · labels: storage, database, postgres, sql
- **Description:** Run SQL against a PostgreSQL database and return the result rows.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** TypeORMAdapter (`@decaf-ts/for-typeorm`) + `pg` driver
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - string: `host`*, `database`*, `username`*, `sql`*
  - number: `port`
  - boolean: `ssl`, `acceptSelfSigned`
  - array: `parameters`
- **Output ports:** `result` (array), `rows` (array), `rowCount` (number)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `host` (Host) | string | yes | — | drives the corresponding port/behaviour |
  | `port` (Port) | number | no | — | drives the corresponding port/behaviour |
  | `database` (Database) | string | yes | — | drives the corresponding port/behaviour |
  | `username` (Username) | string | yes | — | drives the corresponding port/behaviour |
  | `ssl` (SSL) | boolean | no | false | drives the corresponding port/behaviour |
  | `acceptSelfSigned` (Accept self-signed certificate) | boolean | no | false | drives the corresponding port/behaviour |
  | `sql` (SQL statement) | string | yes | — | drives the corresponding port/behaviour |
  | `parameters` (Query parameters) | collection | no | — | drives the corresponding port/behaviour |
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 5 test file(s) reference this kind; `tests/integration/graph/nodes/storage/credentialFailClosed.test.ts`, `tests/integration/graph/nodes/storage/databaseNodes.test.ts`, `tests/integration/graph/nodes/triggers/Stage5bEventingTriggersLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### MySQL — `core.storage.mySql`

- **Category / family:** Storage · labels: storage, database, mysql, sql
- **Description:** Run SQL against a MySQL database and return the result rows.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** TypeORMAdapter (`@decaf-ts/for-typeorm`) + `mysql2` driver
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - string: `host`*, `database`*, `username`*, `sql`*
  - number: `port`
  - boolean: `ssl`, `acceptSelfSigned`
  - array: `parameters`
- **Output ports:** `result` (array), `rows` (array), `rowCount` (number)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `host` (Host) | string | yes | — | drives the corresponding port/behaviour |
  | `port` (Port) | number | no | — | drives the corresponding port/behaviour |
  | `database` (Database) | string | yes | — | drives the corresponding port/behaviour |
  | `username` (Username) | string | yes | — | drives the corresponding port/behaviour |
  | `ssl` (SSL) | boolean | no | false | drives the corresponding port/behaviour |
  | `acceptSelfSigned` (Accept self-signed certificate) | boolean | no | false | drives the corresponding port/behaviour |
  | `sql` (SQL statement) | string | yes | — | drives the corresponding port/behaviour |
  | `parameters` (Query parameters) | collection | no | — | drives the corresponding port/behaviour |
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 3 test file(s) reference this kind; `tests/integration/graph/nodes/storage/databaseNodes.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Microsoft SQL Server — `core.storage.microsoftSql`

- **Category / family:** Storage · labels: storage, database, mssql, sqlserver, sql
- **Description:** Run SQL against a Microsoft SQL Server database and return the result rows.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** TypeORMAdapter (`@decaf-ts/for-typeorm`) + `mssql` driver
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - string: `host`*, `database`*, `username`*, `sql`*
  - number: `port`
  - boolean: `ssl`, `acceptSelfSigned`
  - array: `parameters`
- **Output ports:** `result` (array), `rows` (array), `rowCount` (number)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `host` (Host) | string | yes | — | drives the corresponding port/behaviour |
  | `port` (Port) | number | no | — | drives the corresponding port/behaviour |
  | `database` (Database) | string | yes | — | drives the corresponding port/behaviour |
  | `username` (Username) | string | yes | — | drives the corresponding port/behaviour |
  | `ssl` (SSL) | boolean | no | false | drives the corresponding port/behaviour |
  | `acceptSelfSigned` (Accept self-signed certificate) | boolean | no | false | drives the corresponding port/behaviour |
  | `sql` (SQL statement) | string | yes | — | drives the corresponding port/behaviour |
  | `parameters` (Query parameters) | collection | no | — | drives the corresponding port/behaviour |
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 3 test file(s) reference this kind; `tests/integration/graph/nodes/storage/databaseNodes.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Redis — `core.storage.redis`

- **Category / family:** Storage · labels: storage, redis, cache, keyvalue
- **Description:** Run key/value, list, publish, or info commands against Redis.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/redis`
- **Data input ports:** none
- **Port-replaceable config (configurable input ports):** 
  - enum(get|delete|set|incr|keys|llen|lpop|rpop|lpush|rpush|publish|info): `operation`
  - string: `host`, `username`, `prefix`, `key`, `value`, `pattern`, `channel`, `section`
  - number: `port`, `database`, `ttlSeconds`
  - boolean: `tls`
- **Output ports:** `result` (object), `value` (object), `count` (number)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `operation` (Operation) | options | no | "get" | drives the corresponding port/behaviour |
  | `host` (Host) | string | no | — | drives the corresponding port/behaviour |
  | `port` (Port) | number | no | — | drives the corresponding port/behaviour |
  | `username` (Username) | string | no | — | drives the corresponding port/behaviour |
  | `database` (Database index) | number | no | — | drives the corresponding port/behaviour |
  | `tls` (TLS) | boolean | no | false | drives the corresponding port/behaviour |
  | `prefix` (Key prefix) | string | no | — | drives the corresponding port/behaviour |
  | `key` (Key) | string | no | — | drives the corresponding port/behaviour |
  | `value` (Value) | string | no | — | drives the corresponding port/behaviour |
  | `ttlSeconds` (TTL (seconds)) | number | no | — | drives the corresponding port/behaviour |
  | `pattern` (Pattern) | string | no | — | drives the corresponding port/behaviour |
  | `channel` (Channel) | string | no | — | drives the corresponding port/behaviour |
  | `section` (Info section) | string | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/storage/redisNode.test.ts`, `tests/integration/graph/nodes/triggers/Stage5bEventingTriggersLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### RabbitMQ — `core.storage.rabbitmq`

- **Category / family:** Storage · labels: storage, rabbitmq, amqp, queue, publish
- **Description:** Publish a message to a RabbitMQ queue or topic exchange.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `amqplib` connection/channel
- **Data input ports:** none
- **Port-replaceable config (configurable input ports):** 
  - enum(queue|exchange): `mode`
  - string: `queue`, `exchange`, `exchangeType`, `routingKey`, `host`, `username`, `vhost`, `value`
  - number: `port`
  - boolean: `ssl`
- **Output ports:** `result` (boolean), `target` (string)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `mode` (Mode) | options | no | "queue" | drives the corresponding port/behaviour |
  | `queue` (Queue) | string | no | — | drives the corresponding port/behaviour |
  | `exchange` (Exchange) | string | no | — | drives the corresponding port/behaviour |
  | `exchangeType` (Exchange type) | string | no | — | drives the corresponding port/behaviour |
  | `routingKey` (Routing key) | string | no | — | drives the corresponding port/behaviour |
  | `host` (Host) | string | no | — | drives the corresponding port/behaviour |
  | `port` (Port) | number | no | — | drives the corresponding port/behaviour |
  | `username` (Username) | string | no | — | drives the corresponding port/behaviour |
  | `vhost` (Virtual host) | string | no | — | drives the corresponding port/behaviour |
  | `ssl` (TLS) | boolean | no | false | drives the corresponding port/behaviour |
  | `value` (Message) | string | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/triggers/Stage5bEventingTriggersLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/Stage5bEventingTriggers.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### S3 — `core.storage.s3`

- **Category / family:** Storage · labels: storage, s3, blob, aws
- **Description:** Read, write, list, copy, or delete objects in an S3-compatible bucket.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/blob/s3`; `@decaf-ts/integrations/shared/http`; `@decaf-ts/integrations/blob`; S3BlobStoreService
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(list|get|delete|put|stat|has|url|copy): `operation`
  - string: `key`, `targetKey`, `content`, `contentType`, `prefix`, `cursor`, `bucket`*, `sourceId`, `region`, `endpoint`
  - enum(base64|utf8): `encoding`
  - object: `metadataValues`
  - number: `limit`, `expiresInSeconds`
  - enum(get|put): `urlOperation`
  - boolean: `forcePathStyle`
- **Output ports:** `result` (object), `value` (string), `contentLength` (number), `contentType` (string)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `operation` (Operation) | options | no | "get" | drives the corresponding port/behaviour |
  | `key` (Key) | string | no | — | drives the corresponding port/behaviour |
  | `targetKey` (Target key) | string | no | — | drives the corresponding port/behaviour |
  | `content` (Content) | string | no | — | drives the corresponding port/behaviour |
  | `contentType` (Content type) | string | no | — | drives the corresponding port/behaviour |
  | `encoding` (Encoding) | options | no | "utf8" | drives the corresponding port/behaviour |
  | `metadataValues` (Metadata) | object | no | — | drives the corresponding port/behaviour |
  | `prefix` (Prefix) | string | no | — | drives the corresponding port/behaviour |
  | `cursor` (Cursor) | string | no | — | drives the corresponding port/behaviour |
  | `limit` (Limit) | number | no | — | drives the corresponding port/behaviour |
  | `urlOperation` (URL operation) | options | no | "get" | drives the corresponding port/behaviour |
  | `expiresInSeconds` (Expires in (seconds)) | number | no | — | drives the corresponding port/behaviour |
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `bucket` (Bucket) | string | yes | — | drives the corresponding port/behaviour |
  | `sourceId` (Source ID) | string | no | — | drives the corresponding port/behaviour |
  | `region` (Region) | string | no | — | drives the corresponding port/behaviour |
  | `endpoint` (Endpoint) | string | no | — | drives the corresponding port/behaviour |
  | `forcePathStyle` (Force path-style URLs) | boolean | no | false | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 5 test file(s) reference this kind; `tests/integration/graph/nodes/storage/blobNodes.test.ts`, `tests/integration/graph/nodes/storage/credentialFailClosed.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/GraphInheritedPorts.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### AWS S3 — `core.storage.awsS3`

- **Category / family:** Storage · labels: storage, s3, blob, aws
- **Description:** Read, write, list, copy, or delete objects in an Amazon S3 bucket.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/blob/s3` + `@decaf-ts/integrations/blob`
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(list|get|delete|put|stat|has|url|copy): `operation`
  - string: `key`, `targetKey`, `content`, `contentType`, `prefix`, `cursor`, `bucket`*, `sourceId`, `region`, `endpoint`
  - enum(base64|utf8): `encoding`
  - object: `metadataValues`
  - number: `limit`, `expiresInSeconds`
  - enum(get|put): `urlOperation`
  - boolean: `forcePathStyle`
- **Output ports:** `result` (object), `value` (string), `contentLength` (number), `contentType` (string)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `operation` (Operation) | options | no | "get" | drives the corresponding port/behaviour |
  | `key` (Key) | string | no | — | drives the corresponding port/behaviour |
  | `targetKey` (Target key) | string | no | — | drives the corresponding port/behaviour |
  | `content` (Content) | string | no | — | drives the corresponding port/behaviour |
  | `contentType` (Content type) | string | no | — | drives the corresponding port/behaviour |
  | `encoding` (Encoding) | options | no | "utf8" | drives the corresponding port/behaviour |
  | `metadataValues` (Metadata) | object | no | — | drives the corresponding port/behaviour |
  | `prefix` (Prefix) | string | no | — | drives the corresponding port/behaviour |
  | `cursor` (Cursor) | string | no | — | drives the corresponding port/behaviour |
  | `limit` (Limit) | number | no | — | drives the corresponding port/behaviour |
  | `urlOperation` (URL operation) | options | no | "get" | drives the corresponding port/behaviour |
  | `expiresInSeconds` (Expires in (seconds)) | number | no | — | drives the corresponding port/behaviour |
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `bucket` (Bucket) | string | yes | — | drives the corresponding port/behaviour |
  | `sourceId` (Source ID) | string | no | — | drives the corresponding port/behaviour |
  | `region` (Region) | string | no | — | drives the corresponding port/behaviour |
  | `endpoint` (Endpoint) | string | no | — | drives the corresponding port/behaviour |
  | `forcePathStyle` (Force path-style URLs) | boolean | no | false | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/storage/blobNodes.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/GraphInheritedPorts.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Google Cloud Storage — `core.storage.googleCloudStorage`

- **Category / family:** Storage · labels: storage, gcs, blob, google
- **Description:** Read, write, list, copy, or delete objects in a Google Cloud Storage bucket.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/blob/gcp`; `@decaf-ts/integrations/shared/http`; `@decaf-ts/integrations/blob`; GcsBlobStoreService
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(list|get|delete|put|stat|has|url|copy): `operation`
  - string: `key`, `targetKey`, `content`, `contentType`, `prefix`, `cursor`, `bucket`*, `sourceId`, `projectId`, `apiEndpoint`
  - enum(base64|utf8): `encoding`
  - object: `metadataValues`
  - number: `limit`, `expiresInSeconds`
  - enum(get|put): `urlOperation`
- **Output ports:** `result` (object), `value` (string), `contentLength` (number), `contentType` (string)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `operation` (Operation) | options | no | "get" | drives the corresponding port/behaviour |
  | `key` (Key) | string | no | — | drives the corresponding port/behaviour |
  | `targetKey` (Target key) | string | no | — | drives the corresponding port/behaviour |
  | `content` (Content) | string | no | — | drives the corresponding port/behaviour |
  | `contentType` (Content type) | string | no | — | drives the corresponding port/behaviour |
  | `encoding` (Encoding) | options | no | "utf8" | drives the corresponding port/behaviour |
  | `metadataValues` (Metadata) | object | no | — | drives the corresponding port/behaviour |
  | `prefix` (Prefix) | string | no | — | drives the corresponding port/behaviour |
  | `cursor` (Cursor) | string | no | — | drives the corresponding port/behaviour |
  | `limit` (Limit) | number | no | — | drives the corresponding port/behaviour |
  | `urlOperation` (URL operation) | options | no | "get" | drives the corresponding port/behaviour |
  | `expiresInSeconds` (Expires in (seconds)) | number | no | — | drives the corresponding port/behaviour |
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `bucket` (Bucket) | string | yes | — | drives the corresponding port/behaviour |
  | `sourceId` (Source ID) | string | no | — | drives the corresponding port/behaviour |
  | `projectId` (Project ID) | string | no | — | drives the corresponding port/behaviour |
  | `apiEndpoint` (API endpoint) | string | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 5 test file(s) reference this kind; `tests/integration/graph/nodes/storage/blobNodes.test.ts`, `tests/integration/graph/nodes/storage/credentialFailClosed.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/GraphInheritedPorts.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Azure Storage — `core.storage.azureStorage`

- **Category / family:** Storage · labels: storage, azure, blob
- **Description:** Read, write, list, copy, or delete blobs in an Azure Storage container.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/blob/azure`; `@decaf-ts/integrations/shared/http`; `@decaf-ts/integrations/blob`; AzureBlobStoreService
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(list|get|delete|put|stat|has|url|copy): `operation`
  - string: `key`, `targetKey`, `content`, `contentType`, `prefix`, `cursor`, `container`*, `sourceId`, `accountName`, `endpoint`
  - enum(base64|utf8): `encoding`
  - object: `metadataValues`
  - number: `limit`, `expiresInSeconds`
  - enum(get|put): `urlOperation`
- **Output ports:** `result` (object), `value` (string), `contentLength` (number), `contentType` (string)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `operation` (Operation) | options | no | "get" | drives the corresponding port/behaviour |
  | `key` (Key) | string | no | — | drives the corresponding port/behaviour |
  | `targetKey` (Target key) | string | no | — | drives the corresponding port/behaviour |
  | `content` (Content) | string | no | — | drives the corresponding port/behaviour |
  | `contentType` (Content type) | string | no | — | drives the corresponding port/behaviour |
  | `encoding` (Encoding) | options | no | "utf8" | drives the corresponding port/behaviour |
  | `metadataValues` (Metadata) | object | no | — | drives the corresponding port/behaviour |
  | `prefix` (Prefix) | string | no | — | drives the corresponding port/behaviour |
  | `cursor` (Cursor) | string | no | — | drives the corresponding port/behaviour |
  | `limit` (Limit) | number | no | — | drives the corresponding port/behaviour |
  | `urlOperation` (URL operation) | options | no | "get" | drives the corresponding port/behaviour |
  | `expiresInSeconds` (Expires in (seconds)) | number | no | — | drives the corresponding port/behaviour |
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `container` (Container) | string | yes | — | drives the corresponding port/behaviour |
  | `sourceId` (Source ID) | string | no | — | drives the corresponding port/behaviour |
  | `accountName` (Account name) | string | no | — | drives the corresponding port/behaviour |
  | `endpoint` (Endpoint) | string | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/storage/blobNodes.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/GraphInheritedPorts.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Crypto — `core.devops.crypto`

- **Category / family:** DevOps · labels: devops, crypto, hash, encrypt, sign
- **Description:** Hash, sign, encrypt, decrypt, or generate cryptographic material.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** CryptoService; `@decaf-ts/crypto` primitives
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(hash|hmac|encrypt|decrypt|sign|verify|generate): `operation`
  - enum(MD5|SHA1|SHA256|SHA384|SHA512|SHA3-256|SHA3-384|SHA3-512): `algorithm`
  - enum(hex|base64): `encoding`
  - string: `payload`, `encryptedData`, `salt`, `publicKey`, `signature`, `namedCurve`
  - enum(rsa|ec|ed25519): `keyType`
  - number: `modulusLength`
- **Output ports:** `result` (object), `encodings` (array)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `operation` (Operation) | options | no | "hash" | drives the corresponding port/behaviour |
  | `algorithm` (Algorithm) | options | no | "SHA256" | drives the corresponding port/behaviour |
  | `encoding` (Output encoding) | options | no | "hex" | drives the corresponding port/behaviour |
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `payload` (Payload) | string | no | — | drives the corresponding port/behaviour |
  | `encryptedData` (Encrypted data) | string | no | — | drives the corresponding port/behaviour |
  | `salt` (Salt) | string | no | — | drives the corresponding port/behaviour |
  | `publicKey` (Public key) | string | no | — | drives the corresponding port/behaviour |
  | `signature` (Signature) | string | no | — | drives the corresponding port/behaviour |
  | `keyType` (Key type) | options | no | "rsa" | drives the corresponding port/behaviour |
  | `modulusLength` (RSA modulus length) | number | no | — | drives the corresponding port/behaviour |
  | `namedCurve` (Named curve) | string | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 3 test file(s) reference this kind; `tests/integration/graph/nodes/devops/cryptoNode.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### JWT — `core.devops.jwt`

- **Category / family:** DevOps · labels: devops, jwt, token, auth
- **Description:** Sign, verify, or decode JSON Web Tokens.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/crypto/jwt`
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(sign|verify|decode): `operation`
  - string: `token`, `expiry`, `verifyUrl`
  - object: `claims`
  - number: `clockToleranceSeconds`
- **Output ports:** `result` (object), `token` (string), `payload` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `operation` (Operation) | options | no | "decode" | drives the corresponding port/behaviour |
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `token` (Token) | string | no | — | drives the corresponding port/behaviour |
  | `claims` (Claims) | object | no | — | drives the corresponding port/behaviour |
  | `expiry` (Expiry) | string | no | — | drives the corresponding port/behaviour |
  | `verifyUrl` (JWKS URL) | string | no | — | drives the corresponding port/behaviour |
  | `clockToleranceSeconds` (Clock tolerance (seconds)) | number | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/devops/jwtNode.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/credentials/GraphNodeCredentials.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Execute Command — `core.devops.executeCommand`

- **Category / family:** DevOps · labels: devops, shell, command, process
- **Description:** Run a shell command on the host and capture its output.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `node:child_process`
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - string: `command`*, `cwd`, `shell`
  - number: `timeoutMs`
  - boolean: `failOnError`
- **Output ports:** `result` (object), `stdout` (string), `stderr` (string), `exitCode` (number)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `command` (Command) | string | yes | — | drives the corresponding port/behaviour |
  | `cwd` (Working directory) | string | no | — | drives the corresponding port/behaviour |
  | `shell` (Shell) | string | no | — | drives the corresponding port/behaviour |
  | `timeoutMs` (Timeout (ms)) | number | no | — | drives the corresponding port/behaviour |
  | `failOnError` (Fail on error) | boolean | no | false | drives the corresponding port/behaviour |

- **Test coverage:** 3 test file(s) reference this kind; `tests/integration/graph/nodes/devops/executeCommandNode.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### FTP — `core.devops.ftp`

- **Category / family:** DevOps · labels: devops, ftp, sftp, files
- **Description:** List, download, or delete files over SFTP.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/sftp`; Ssh2SftpService
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(list|delete|download): `operation`
  - string: `host`*, `username`*, `sourceId`, `remotePath`, `path`
  - number: `port`
  - enum(base64|utf8): `encoding`
- **Output ports:** `result` (object), `content` (string), `size` (number)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `operation` (Operation) | options | no | "list" | drives the corresponding port/behaviour |
  | `host` (Host) | string | yes | — | drives the corresponding port/behaviour |
  | `port` (Port) | number | no | — | drives the corresponding port/behaviour |
  | `username` (Username) | string | yes | — | drives the corresponding port/behaviour |
  | `sourceId` (Source ID) | string | no | — | drives the corresponding port/behaviour |
  | `remotePath` (Remote directory) | string | no | — | drives the corresponding port/behaviour |
  | `path` (Remote path) | string | no | — | drives the corresponding port/behaviour |
  | `encoding` (Encoding) | options | no | "utf8" | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/devops/ftpNode.test.ts`, `tests/integration/graph/nodes/storage/credentialFailClosed.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### GitHub — `core.devops.github`

- **Category / family:** DevOps · labels: devops, github, git, issues
- **Description:** Read repositories, manage issues, and list pull requests.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/devops/github`; `@decaf-ts/integrations/shared/http`; GithubService
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(getRepo|listIssues|createIssue|commentIssue|listPullRequests): `operation`
  - string: `owner`, `repo`, `title`, `body`, `baseUrl`
  - number: `number`, `limit`, `page`
  - array: `labels`, `assignees`
  - enum(all|open|closed): `state`
- **Output ports:** `result` (object), `number` (number), `url` (string)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `operation` (Operation) | options | no | "getRepo" | drives the corresponding port/behaviour |
  | `owner` (Owner) | string | no | — | drives the corresponding port/behaviour |
  | `repo` (Repository) | string | no | — | drives the corresponding port/behaviour |
  | `number` (Issue number) | number | no | — | drives the corresponding port/behaviour |
  | `title` (Title) | string | no | — | drives the corresponding port/behaviour |
  | `body` (Body) | string | no | — | drives the corresponding port/behaviour |
  | `labels` (Labels) | collection | no | — | drives the corresponding port/behaviour |
  | `assignees` (Assignees) | collection | no | — | drives the corresponding port/behaviour |
  | `state` (State) | options | no | — | drives the corresponding port/behaviour |
  | `limit` (Limit) | number | no | — | drives the corresponding port/behaviour |
  | `page` (Page) | number | no | — | drives the corresponding port/behaviour |
  | `baseUrl` (Base URL) | string | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/credentialsStage3b.test.ts`, `tests/integration/graph/nodes/devops/githubGitlabNodes.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### GitLab — `core.devops.gitlab`

- **Category / family:** DevOps · labels: devops, gitlab, git, issues
- **Description:** Read projects, manage issues, and list merge requests.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/devops/gitlab`; `@decaf-ts/integrations/shared/http`; GitlabService
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(listIssues|createIssue|commentIssue|getProject|listMergeRequests): `operation`
  - string: `projectId`, `title`, `body`, `search`, `baseUrl`
  - number: `iid`, `limit`, `page`
  - array: `labels`, `assigneeIds`
  - enum(all|closed|opened): `state`
- **Output ports:** `result` (object), `iid` (number), `url` (string)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `operation` (Operation) | options | no | "getProject" | drives the corresponding port/behaviour |
  | `projectId` (Project ID) | string | no | — | drives the corresponding port/behaviour |
  | `iid` (Issue IID) | number | no | — | drives the corresponding port/behaviour |
  | `title` (Title) | string | no | — | drives the corresponding port/behaviour |
  | `body` (Body) | string | no | — | drives the corresponding port/behaviour |
  | `labels` (Labels) | collection | no | — | drives the corresponding port/behaviour |
  | `assigneeIds` (Assignee IDs) | collection | no | — | drives the corresponding port/behaviour |
  | `state` (State) | options | no | — | drives the corresponding port/behaviour |
  | `search` (Search) | string | no | — | drives the corresponding port/behaviour |
  | `limit` (Limit) | number | no | — | drives the corresponding port/behaviour |
  | `page` (Page) | number | no | — | drives the corresponding port/behaviour |
  | `baseUrl` (Base URL) | string | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/credentialsStage3b.test.ts`, `tests/integration/graph/nodes/devops/githubGitlabNodes.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Slack — `core.comms.slack`

- **Category / family:** Comms · labels: comms, slack, messaging, chat
- **Description:** Post messages to Slack or read channels and users.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/comms/slack`; `@decaf-ts/integrations/shared/http`; SlackService
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(postMessage|listConversations|getConversation|getUser): `operation`
  - string: `channel`, `text`, `threadTs`, `cursor`, `types`, `userId`, `baseUrl`
  - array: `blocks`
  - number: `limit`
  - boolean: `excludeArchived`, `replyBroadcast`, `unfurlLinks`, `unfurlMedia`
- **Output ports:** `result` (object), `channel` (string), `ts` (string)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `operation` (Operation) | options | no | "postMessage" | drives the corresponding port/behaviour |
  | `channel` (Channel) | string | no | — | drives the corresponding port/behaviour |
  | `text` (Text) | string | no | — | drives the corresponding port/behaviour |
  | `blocks` (Blocks) | collection | no | — | drives the corresponding port/behaviour |
  | `threadTs` (Thread timestamp) | string | no | — | drives the corresponding port/behaviour |
  | `limit` (Limit) | number | no | — | drives the corresponding port/behaviour |
  | `cursor` (Cursor) | string | no | — | drives the corresponding port/behaviour |
  | `types` (Conversation types) | string | no | — | drives the corresponding port/behaviour |
  | `userId` (User ID) | string | no | — | drives the corresponding port/behaviour |
  | `baseUrl` (Base URL) | string | no | — | drives the corresponding port/behaviour |
  | `excludeArchived` (Exclude archived) | boolean | no | — | drives the corresponding port/behaviour |
  | `replyBroadcast` (Reply broadcast) | boolean | no | — | drives the corresponding port/behaviour |
  | `unfurlLinks` (Unfurl links) | boolean | no | — | drives the corresponding port/behaviour |
  | `unfurlMedia` (Unfurl media) | boolean | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/comms/commsNodes.test.ts`, `tests/integration/graph/nodes/credentialsStage3b.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Telegram — `core.comms.telegram`

- **Category / family:** Comms · labels: comms, telegram, messaging, bot
- **Description:** Send Telegram bot messages and read updates.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/comms/telegram`; `@decaf-ts/integrations/shared/http`; TelegramService
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(sendMessage|getMe|getUpdates|sendChatAction): `operation`
  - string: `chatId`, `text`, `action`, `baseUrl`
  - enum(HTML|Markdown|MarkdownV2): `parseMode`
  - boolean: `disableNotification`, `disablePreview`
  - number: `replyToMessageId`, `messageThreadId`, `offset`, `limit`, `timeoutSeconds`
- **Output ports:** `result` (object), `messageId` (number)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `operation` (Operation) | options | no | "sendMessage" | drives the corresponding port/behaviour |
  | `chatId` (Chat ID) | string | no | — | drives the corresponding port/behaviour |
  | `text` (Text) | string | no | — | drives the corresponding port/behaviour |
  | `parseMode` (Parse mode) | options | no | — | drives the corresponding port/behaviour |
  | `disableNotification` (Disable notification) | boolean | no | — | drives the corresponding port/behaviour |
  | `disablePreview` (Disable link preview) | boolean | no | — | drives the corresponding port/behaviour |
  | `replyToMessageId` (Reply-to message ID) | number | no | — | drives the corresponding port/behaviour |
  | `messageThreadId` (Message thread ID) | number | no | — | drives the corresponding port/behaviour |
  | `offset` (Update offset) | number | no | — | drives the corresponding port/behaviour |
  | `limit` (Limit) | number | no | — | drives the corresponding port/behaviour |
  | `timeoutSeconds` (Long-poll timeout (seconds)) | number | no | — | drives the corresponding port/behaviour |
  | `action` (Chat action) | string | no | — | drives the corresponding port/behaviour |
  | `baseUrl` (Base URL) | string | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/comms/commsNodes.test.ts`, `tests/integration/graph/nodes/credentialsStage3b.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Microsoft Teams — `core.comms.teams`

- **Category / family:** Comms · labels: comms, teams, microsoft, messaging
- **Description:** Post to Teams webhooks or channels and list teams and channels.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/comms/teams`; `@decaf-ts/integrations/shared/http`; TeamsService
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(listChannels|sendWebhook|sendChannelMessage|listTeams): `operation`
  - string: `text`, `title`, `teamId`, `channelId`, `content`, `baseUrl`
  - boolean: `markdown`
  - enum(text|html): `contentType`
  - number: `limit`
- **Output ports:** `result` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `operation` (Operation) | options | no | "sendWebhook" | drives the corresponding port/behaviour |
  | `text` (Text) | string | no | — | drives the corresponding port/behaviour |
  | `title` (Title) | string | no | — | drives the corresponding port/behaviour |
  | `markdown` (Markdown) | boolean | no | — | drives the corresponding port/behaviour |
  | `teamId` (Team ID) | string | no | — | drives the corresponding port/behaviour |
  | `channelId` (Channel ID) | string | no | — | drives the corresponding port/behaviour |
  | `content` (Content) | string | no | — | drives the corresponding port/behaviour |
  | `contentType` (Content type) | options | no | — | drives the corresponding port/behaviour |
  | `limit` (Limit) | number | no | — | drives the corresponding port/behaviour |
  | `baseUrl` (Base URL) | string | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/comms/commsNodes.test.ts`, `tests/integration/graph/nodes/credentialsStage3b.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Gmail — `core.comms.gmail`

- **Category / family:** Comms · labels: comms, gmail, email, google
- **Description:** Send Gmail messages and read mailbox messages and labels.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/comms/gmail`; `@decaf-ts/integrations/shared/http`; GmailService
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(send|list|get|labels): `operation`
  - string: `userId`, `from`, `to`, `cc`, `bcc`, `subject`, `text`, `html`, `replyTo`, `query`, `pageToken`, `messageId`, `baseUrl`
  - number: `maxResults`
  - array: `labelIds`
  - enum(full|metadata|minimal|raw): `format`
- **Output ports:** `result` (object), `id` (string)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `operation` (Operation) | options | no | "send" | drives the corresponding port/behaviour |
  | `userId` (User ID) | string | no | — | drives the corresponding port/behaviour |
  | `from` (From) | string | no | — | drives the corresponding port/behaviour |
  | `to` (To) | string | no | — | drives the corresponding port/behaviour |
  | `cc` (CC) | string | no | — | drives the corresponding port/behaviour |
  | `bcc` (BCC) | string | no | — | drives the corresponding port/behaviour |
  | `subject` (Subject) | string | no | — | drives the corresponding port/behaviour |
  | `text` (Text) | string | no | — | drives the corresponding port/behaviour |
  | `html` (HTML) | string | no | — | drives the corresponding port/behaviour |
  | `replyTo` (Reply-to) | string | no | — | drives the corresponding port/behaviour |
  | `query` (Search query) | string | no | — | drives the corresponding port/behaviour |
  | `maxResults` (Max results) | number | no | — | drives the corresponding port/behaviour |
  | `pageToken` (Page token) | string | no | — | drives the corresponding port/behaviour |
  | `labelIds` (Label IDs) | collection | no | — | drives the corresponding port/behaviour |
  | `messageId` (Message ID) | string | no | — | drives the corresponding port/behaviour |
  | `format` (Message format) | options | no | — | drives the corresponding port/behaviour |
  | `baseUrl` (Base URL) | string | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/comms/commsNodes.test.ts`, `tests/integration/graph/nodes/credentialsStage3b.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Email Send — `core.comms.emailSend`

- **Category / family:** Comms · labels: comms, email, smtp, imap
- **Description:** Send email over SMTP or Microsoft Graph and read the inbox.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/comms/email`; `@decaf-ts/integrations/shared/http`; EmailService
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(send|listInbox|listImap): `operation`*
  - enum(smtp|graph): `provider`
  - string: `host`, `username`, `from`, `to`, `cc`, `bcc`, `subject`, `text`, `html`, `replyTo`, `mailbox`, `since`, `subjectFilter`, `graphBaseUrl`, `baseUrl`
  - number: `port`, `limit`
  - boolean: `secure`
- **Output ports:** `result` (object), `messageId` (string)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `operation` (Operation) | options | yes | "send" | drives the corresponding port/behaviour |
  | `provider` (Provider) | options | no | — | drives the corresponding port/behaviour |
  | `host` (SMTP host) | string | no | — | drives the corresponding port/behaviour |
  | `port` (SMTP port) | number | no | — | drives the corresponding port/behaviour |
  | `secure` (Use TLS) | boolean | no | — | drives the corresponding port/behaviour |
  | `username` (Username) | string | no | — | drives the corresponding port/behaviour |
  | `from` (From) | string | no | — | drives the corresponding port/behaviour |
  | `to` (To) | string | no | — | drives the corresponding port/behaviour |
  | `cc` (CC) | string | no | — | drives the corresponding port/behaviour |
  | `bcc` (BCC) | string | no | — | drives the corresponding port/behaviour |
  | `subject` (Subject) | string | no | — | drives the corresponding port/behaviour |
  | `text` (Text) | string | no | — | drives the corresponding port/behaviour |
  | `html` (HTML) | string | no | — | drives the corresponding port/behaviour |
  | `replyTo` (Reply-to) | string | no | — | drives the corresponding port/behaviour |
  | `mailbox` (Mailbox) | string | no | — | drives the corresponding port/behaviour |
  | `limit` (Limit) | number | no | — | drives the corresponding port/behaviour |
  | `since` (Received since) | string | no | — | drives the corresponding port/behaviour |
  | `subjectFilter` (Subject filter) | string | no | — | drives the corresponding port/behaviour |
  | `graphBaseUrl` (Graph base URL) | string | no | — | drives the corresponding port/behaviour |
  | `baseUrl` (Base URL) | string | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/comms/commsNodes.test.ts`, `tests/integration/graph/nodes/credentialsStage3b.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Discord — `core.comms.discord`

- **Category / family:** Comms · labels: comms, discord, messaging, chat
- **Description:** Send and read Discord messages, channels, and reactions as a bot.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/comms/discord`; `@decaf-ts/integrations/shared/http`; DiscordService
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(sendMessage|getMessage|listMessages|getChannel|listChannels|createChannel|deleteChannel|addReaction): `operation`
  - string: `channelId`, `guildId`, `messageId`, `content`, `embeds`, `name`, `topic`, `parentId`, `emoji`, `before`, `baseUrl`
  - boolean: `tts`
  - number: `channelType`, `limit`
- **Output ports:** `result` (object), `channelId` (string), `messageId` (string)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `operation` (Operation) | options | no | "sendMessage" | drives the corresponding port/behaviour |
  | `channelId` (Channel ID) | string | no | — | drives the corresponding port/behaviour |
  | `guildId` (Server ID) | string | no | — | drives the corresponding port/behaviour |
  | `messageId` (Message ID) | string | no | — | drives the corresponding port/behaviour |
  | `content` (Content) | string | no | — | drives the corresponding port/behaviour |
  | `embeds` (Embeds (JSON)) | string | no | — | drives the corresponding port/behaviour |
  | `tts` (Text to speech) | boolean | no | — | drives the corresponding port/behaviour |
  | `name` (Channel name) | string | no | — | drives the corresponding port/behaviour |
  | `channelType` (Channel type) | number | no | — | drives the corresponding port/behaviour |
  | `topic` (Channel topic) | string | no | — | drives the corresponding port/behaviour |
  | `parentId` (Parent category ID) | string | no | — | drives the corresponding port/behaviour |
  | `emoji` (Emoji) | string | no | — | drives the corresponding port/behaviour |
  | `limit` (Limit) | number | no | — | drives the corresponding port/behaviour |
  | `before` (Before message ID) | string | no | — | drives the corresponding port/behaviour |
  | `baseUrl` (Base URL) | string | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/vendors/Stage5cVendorNodesLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/Stage5cVendorNodes.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### WhatsApp — `core.comms.whatsApp`

- **Category / family:** Comms · labels: comms, whatsapp, messaging, meta
- **Description:** Send WhatsApp Business Cloud messages and read media metadata.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/comms/whatsapp`; `@decaf-ts/integrations/shared/http`; WhatsAppService
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(sendText|sendTemplate|sendMedia|markAsRead|getMedia): `operation`
  - string: `phoneNumberId`, `to`, `text`, `templateName`, `languageCode`, `components`, `mediaId`, `mediaUrl`, `caption`, `filename`, `messageId`, `baseUrl`
  - boolean: `previewUrl`
  - enum(image|audio|video|document): `mediaType`
- **Output ports:** `result` (object), `messageId` (string)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `operation` (Operation) | options | no | "sendText" | drives the corresponding port/behaviour |
  | `phoneNumberId` (Phone number ID) | string | no | — | drives the corresponding port/behaviour |
  | `to` (Recipient) | string | no | — | drives the corresponding port/behaviour |
  | `text` (Text) | string | no | — | drives the corresponding port/behaviour |
  | `previewUrl` (Preview links) | boolean | no | — | drives the corresponding port/behaviour |
  | `templateName` (Template name) | string | no | — | drives the corresponding port/behaviour |
  | `languageCode` (Language code) | string | no | — | drives the corresponding port/behaviour |
  | `components` (Template components (JSON)) | string | no | — | drives the corresponding port/behaviour |
  | `mediaType` (Media type) | options | no | — | drives the corresponding port/behaviour |
  | `mediaId` (Media ID) | string | no | — | drives the corresponding port/behaviour |
  | `mediaUrl` (Media URL) | string | no | — | drives the corresponding port/behaviour |
  | `caption` (Caption) | string | no | — | drives the corresponding port/behaviour |
  | `filename` (File name) | string | no | — | drives the corresponding port/behaviour |
  | `messageId` (Message ID) | string | no | — | drives the corresponding port/behaviour |
  | `baseUrl` (Base URL) | string | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/vendors/Stage5cVendorNodesLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/Stage5cVendorNodes.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Microsoft Outlook — `core.comms.microsoftOutlook`

- **Category / family:** Comms · labels: comms, outlook, microsoft, email, calendar
- **Description:** Send and read Outlook mail and calendar events through Microsoft Graph.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/comms/outlook`; `@decaf-ts/integrations/shared/http`; MicrosoftOutlookService
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(getMessage|listMessages|sendMail|listEvents|createEvent|deleteEvent): `operation`
  - string: `to`, `cc`, `bcc`, `subject`, `body`, `folderId`, `messageId`, `eventId`, `start`, `end`, `timeZone`, `location`, `attendees`, `filter`, `search`, `baseUrl`
  - enum(Text|HTML): `contentType`
  - boolean: `saveToSentItems`
  - number: `top`
- **Output ports:** `result` (object), `messageId` (string), `eventId` (string)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `operation` (Operation) | options | no | "sendMail" | drives the corresponding port/behaviour |
  | `to` (To) | string | no | — | drives the corresponding port/behaviour |
  | `cc` (CC) | string | no | — | drives the corresponding port/behaviour |
  | `bcc` (BCC) | string | no | — | drives the corresponding port/behaviour |
  | `subject` (Subject) | string | no | — | drives the corresponding port/behaviour |
  | `body` (Body) | string | no | — | drives the corresponding port/behaviour |
  | `contentType` (Content type) | options | no | — | drives the corresponding port/behaviour |
  | `saveToSentItems` (Save to sent items) | boolean | no | — | drives the corresponding port/behaviour |
  | `folderId` (Folder ID) | string | no | — | drives the corresponding port/behaviour |
  | `messageId` (Message ID) | string | no | — | drives the corresponding port/behaviour |
  | `eventId` (Event ID) | string | no | — | drives the corresponding port/behaviour |
  | `start` (Start) | string | no | — | drives the corresponding port/behaviour |
  | `end` (End) | string | no | — | drives the corresponding port/behaviour |
  | `timeZone` (Time zone) | string | no | — | drives the corresponding port/behaviour |
  | `location` (Location) | string | no | — | drives the corresponding port/behaviour |
  | `attendees` (Attendees) | string | no | — | drives the corresponding port/behaviour |
  | `top` (Limit) | number | no | — | drives the corresponding port/behaviour |
  | `filter` (Filter) | string | no | — | drives the corresponding port/behaviour |
  | `search` (Search) | string | no | — | drives the corresponding port/behaviour |
  | `baseUrl` (Base URL) | string | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/vendors/Stage5cVendorNodesLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/Stage5cVendorNodes.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Execute Workflow Trigger — `core.trigger.executeWorkflow`

- **Category / family:** Trigger · labels: trigger, workflow, subworkflow
- **Description:** Entry point for a workflow invoked as a sub-workflow.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** GraphExecutionEngine (sub-workflow invocation entry)
- **Data input ports:** `payload` (object)
- **Port-replaceable config (configurable input ports):** 
  - object: `schema`
- **Output ports:** `result` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `payload` (payload) | object | no | — | drives the corresponding port/behaviour |
  | `schema` (Payload schema) | object | no | — | Declared payload shape |

- **Test coverage:** 5 test file(s) reference this kind; `tests/integration/graph/nodes/triggers/ExecuteWorkflowLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/GeneralEngineNodeManifests.test.ts`, `tests/unit/graph/nodes/SubWorkflowNodes.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Error trigger — `core.trigger.error`

- **Category / family:** Trigger · labels: trigger, error, failure, workflow
- **Description:** Starts an error workflow when another workflow fails, carrying the failing execution, workflow, and error context.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** GraphRunService (error handler entry)
- **Data input ports:** `payload` (object)
- **Port-replaceable config (configurable input ports):** none
- **Output ports:** `payload` (object), `execution` (object), `workflow` (object), `error` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `payload` (payload) | object | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/triggers/Stage5bEventingTriggersLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/Stage5bEventingTriggers.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Workflow trigger — `core.trigger.workflow`

- **Category / family:** Trigger · labels: trigger, workflow, lifecycle, activate, update
- **Description:** Starts the workflow when this workflow is activated or updated.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** GraphRunService (workflow lifecycle events)
- **Data input ports:** `event` (object)
- **Port-replaceable config (configurable input ports):** 
  - array: `events`*
- **Output ports:** `payload` (object), `event` (string), `timestamp` (string), `workflowId` (string)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `events` (Events) | collection | yes | ["activate"] | drives the corresponding port/behaviour |
  | `event` (event) | object | no | — | drives the corresponding port/behaviour |
  | `payload` (payload) | object | no | — | drives the corresponding port/behaviour |
  | `timestamp` (timestamp) | object | no | — | drives the corresponding port/behaviour |
  | `workflowId` (workflowId) | object | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/triggers/Stage5bEventingTriggersLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/Stage5bEventingTriggers.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### RabbitMQ trigger — `core.trigger.rabbitmq`

- **Category / family:** Trigger · labels: trigger, rabbitmq, amqp, queue
- **Description:** Starts the workflow when a message is received on the configured RabbitMQ queue.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `amqplib` consumer + GraphRunService
- **Data input ports:** `queue` (string)
- **Port-replaceable config (configurable input ports):** 
  - string: `exchange`, `exchangeType`, `routingKey`, `host`, `username`, `vhost`
  - number: `port`, `timeoutMs`
  - boolean: `ssl`, `jsonParseBody`
- **Output ports:** `payload` (object), `message` (string), `queue` (string), `properties` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `queue` (Queue) | string | yes | — | queue-name |
  | `exchange` (Exchange) | string | no | — | drives the corresponding port/behaviour |
  | `exchangeType` (Exchange type) | string | no | — | drives the corresponding port/behaviour |
  | `routingKey` (Routing key) | string | no | — | drives the corresponding port/behaviour |
  | `host` (Host) | string | no | — | drives the corresponding port/behaviour |
  | `port` (Port) | number | no | — | drives the corresponding port/behaviour |
  | `username` (Username) | string | no | — | drives the corresponding port/behaviour |
  | `vhost` (Virtual host) | string | no | — | drives the corresponding port/behaviour |
  | `ssl` (TLS) | boolean | no | false | drives the corresponding port/behaviour |
  | `jsonParseBody` (JSON parse body) | boolean | no | false | drives the corresponding port/behaviour |
  | `timeoutMs` (Timeout (ms)) | number | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/triggers/Stage5bEventingTriggersLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/Stage5bEventingTriggers.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Redis trigger — `core.trigger.redis`

- **Category / family:** Trigger · labels: trigger, redis, pubsub, channel
- **Description:** Starts the workflow when a message is published on the configured Redis channel.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/redis`
- **Data input ports:** `channels` (string)
- **Port-replaceable config (configurable input ports):** 
  - string: `host`, `username`, `prefix`
  - number: `port`, `database`, `timeoutMs`
  - boolean: `tls`, `jsonParseBody`
- **Output ports:** `payload` (object), `message` (string), `channel` (string)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `channels` (Channels) | string | yes | — | channel-name, other-* |
  | `host` (Host) | string | no | — | drives the corresponding port/behaviour |
  | `port` (Port) | number | no | — | drives the corresponding port/behaviour |
  | `username` (Username) | string | no | — | drives the corresponding port/behaviour |
  | `database` (Database index) | number | no | — | drives the corresponding port/behaviour |
  | `tls` (TLS) | boolean | no | false | drives the corresponding port/behaviour |
  | `prefix` (Channel prefix) | string | no | — | drives the corresponding port/behaviour |
  | `jsonParseBody` (JSON parse body) | boolean | no | false | drives the corresponding port/behaviour |
  | `timeoutMs` (Timeout (ms)) | number | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/triggers/Stage5bEventingTriggersLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/Stage5bEventingTriggers.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### SSE trigger — `core.trigger.sse`

- **Category / family:** Trigger · labels: trigger, sse, events, stream
- **Description:** Starts the workflow when a Server-Sent Events stream emits its first event.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `eventsource` client + GraphRunService
- **Data input ports:** `url` (string)
- **Port-replaceable config (configurable input ports):** 
  - boolean: `jsonParseBody`
  - number: `timeoutMs`
- **Output ports:** `payload` (object), `message` (string), `event` (string), `id` (string)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `url` (URL) | string | yes | — | http://example.com/events |
  | `jsonParseBody` (JSON parse body) | boolean | no | true | drives the corresponding port/behaviour |
  | `timeoutMs` (Timeout (ms)) | number | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/triggers/Stage5bEventingTriggersLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/Stage5bEventingTriggers.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Postgres trigger — `core.trigger.postgres`

- **Category / family:** Trigger · labels: trigger, postgres, sql, listen, notify
- **Description:** Starts the workflow when a Postgres LISTEN/NOTIFY channel receives its first notification.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `pg` LISTEN/NOTIFY + GraphRunService
- **Data input ports:** `channel` (string)
- **Port-replaceable config (configurable input ports):** 
  - string: `host`, `database`*, `username`*
  - number: `port`, `timeoutMs`
  - boolean: `ssl`, `acceptSelfSigned`, `jsonParseBody`
- **Output ports:** `payload` (object), `message` (string), `channel` (string)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `host` (Host) | string | no | — | drives the corresponding port/behaviour |
  | `port` (Port) | number | no | — | drives the corresponding port/behaviour |
  | `database` (Database) | string | yes | — | drives the corresponding port/behaviour |
  | `username` (Username) | string | yes | — | drives the corresponding port/behaviour |
  | `channel` (Channel) | string | yes | — | n8n_channel |
  | `ssl` (TLS) | boolean | no | false | drives the corresponding port/behaviour |
  | `acceptSelfSigned` (Accept self-signed certificate) | boolean | no | false | drives the corresponding port/behaviour |
  | `jsonParseBody` (JSON parse body) | boolean | no | false | drives the corresponding port/behaviour |
  | `timeoutMs` (Timeout (ms)) | number | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/triggers/Stage5bEventingTriggersLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/Stage5bEventingTriggers.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Manual trigger — `core.trigger.manual`

- **Category / family:** Trigger · labels: trigger, manual, entrypoint
- **Description:** Starts the workflow when the user clicks Run. The input form is generated from the trigger's input schema.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** GraphRunService (manual run entry)
- **Data input ports:** none
- **Port-replaceable config (configurable input ports):** none
- **Output ports:** `payload` (object)
- **Test coverage:** 8 test file(s) reference this kind; `tests/integration/graph/engineContracts.test.ts`, `tests/integration/graph/nodes/GeneralEngineFlowLive.test.ts`, `tests/integration/mastra/MastraAgentZones.test.ts`, `tests/integration/mastra/MastraSubAgents.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/ManualTriggerNode.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`, `tests/unit/ts-workspace.test.ts`.
- **Fixture workflow(s):** `src/workflows/basic/index.ts`, `src/workflows/basic/manual-log.workflow.ts`, `src/workflows/coverage.ts`, `src/workflows/mastra/composites.ts`.
- **UI validation recipe:** open reference workflow **fixture-manual-log** in the for-angular graph editor, find this node on the canvas/an open run, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** `Graph/Node Workflows → triggerManual` (`for-angular/src/stories/graph-node-workflows.stories.ts`; story id `graph-node-workflows--trigger-manual`). Opens fixture `fixture-manual-log` on the real graph page and shows the node's run inputs/outputs when Play is enabled. Runnable today on the named engine (subject to the as-graph backend being started; see the module header for `?graphBackend=`). Config-only view: `Graph/Node Configurations → triggerManual` (`for-angular/src/stories/graph-node-configs.stories.ts`; story id `graph-node-configurations--trigger-manual`).

---

### Webhook trigger — `core.trigger.webhook`

- **Category / family:** Trigger · labels: trigger, webhook, http
- **Description:** Starts the workflow when an HTTP request is received on the configured path and method.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** GraphRunService + GraphWebhookResponseRegistry
- **Data input ports:** `schema` (object)
- **Port-replaceable config (configurable input ports):** none
- **Output ports:** `payload` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `schema` (Request schema) | object | yes | — | Define the expected request body |

- **Test coverage:** 5 test file(s) reference this kind; `tests/integration/graph/nodes/GeneralEngineFlowLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/dagster/DagsterGraphExecutionBackend.test.ts`, `tests/unit/graph/nodes/WebhookTriggerNode.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/basic/index.ts`, `src/workflows/basic/webhook-form.workflow.ts`.
- **UI validation recipe:** open reference workflow **fixture-webhook-form** in the for-angular graph editor, find this node on the canvas/an open run, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** `Graph/Node Workflows → triggerWebhook` (`for-angular/src/stories/graph-node-workflows.stories.ts`; story id `graph-node-workflows--trigger-webhook`). Opens fixture `fixture-webhook-form` on the real graph page and shows the node's run inputs/outputs when Play is enabled. Runnable today on the named engine (subject to the as-graph backend being started; see the module header for `?graphBackend=`). Config-only view: `Graph/Node Configurations → triggerWebhook` (`for-angular/src/stories/graph-node-configs.stories.ts`; story id `graph-node-configurations--trigger-webhook`).

---

### Schedule trigger — `core.trigger.schedule`

- **Category / family:** Trigger · labels: trigger, schedule, cron
- **Description:** Starts the workflow on a cron-like schedule with timezone support.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** schedule/cron evaluator + GraphRunService
- **Data input ports:** `cron` (string)
- **Port-replaceable config (configurable input ports):** none
- **Output ports:** `payload` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `cron` (Schedule) | string | yes | — | 0 * * * * |

- **Test coverage:** 6 test file(s) reference this kind; `tests/integration/graph/nodes/GeneralEngineFlowLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/mastra/MastraDefaultStepHandlers.test.ts`, `tests/unit/graph/mastra/MastraScheduleTrigger.test.ts`, `tests/unit/graph/nodes/ScheduleTriggerNode.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/basic/index.ts`, `src/workflows/basic/schedule-code.workflow.ts`.
- **UI validation recipe:** open reference workflow **fixture-schedule-code** in the for-angular graph editor, find this node on the canvas/an open run, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** `Graph/Node Workflows → triggerSchedule` (`for-angular/src/stories/graph-node-workflows.stories.ts`; story id `graph-node-workflows--trigger-schedule`). Opens fixture `fixture-schedule-code` on the real graph page and shows the node's run inputs/outputs when Play is enabled. Runnable today on the named engine (subject to the as-graph backend being started; see the module header for `?graphBackend=`). Config-only view: `Graph/Node Configurations → triggerSchedule` (`for-angular/src/stories/graph-node-configs.stories.ts`; story id `graph-node-configurations--trigger-schedule`).

---

### Event trigger — `core.trigger.event`

- **Category / family:** Trigger · labels: trigger, event, bus
- **Description:** Starts the workflow when an event is published on the configured internal event bus topic.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** GraphRunService (event dispatch entry)
- **Data input ports:** none
- **Port-replaceable config (configurable input ports):** none
- **Output ports:** `payload` (object)
- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/GeneralEngineFlowLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/EventTriggerNode.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/basic/event-map.workflow.ts`, `src/workflows/basic/index.ts`.
- **UI validation recipe:** open reference workflow **fixture-event-map** in the for-angular graph editor, find this node on the canvas/an open run, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** `Graph/Node Workflows → triggerEvent` (`for-angular/src/stories/graph-node-workflows.stories.ts`; story id `graph-node-workflows--trigger-event`). Opens fixture `fixture-event-map` on the real graph page and shows the node's run inputs/outputs when Play is enabled. Runnable today on the named engine (subject to the as-graph backend being started; see the module header for `?graphBackend=`). Config-only view: `Graph/Node Configurations → triggerEvent` (`for-angular/src/stories/graph-node-configs.stories.ts`; story id `graph-node-configurations--trigger-event`).

---

### Form trigger — `core.trigger.form`

- **Category / family:** Trigger · labels: trigger, form, public
- **Description:** Starts the workflow when a generated form is submitted. Field definitions drive the form schema.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** GraphRunService (form submission entry)
- **Data input ports:** `schema` (object)
- **Port-replaceable config (configurable input ports):** none
- **Output ports:** `payload` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `schema` (Form schema) | object | yes | — | Define the form fields |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/GeneralEngineFlowLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/FormTriggerNode.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/basic/index.ts`, `src/workflows/basic/webhook-form.workflow.ts`.
- **UI validation recipe:** open reference workflow **fixture-webhook-form** in the for-angular graph editor, find this node on the canvas/an open run, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** `Graph/Node Workflows → triggerForm` (`for-angular/src/stories/graph-node-workflows.stories.ts`; story id `graph-node-workflows--trigger-form`). Opens fixture `fixture-webhook-form` on the real graph page and shows the node's run inputs/outputs when Play is enabled. Runnable today on the named engine (subject to the as-graph backend being started; see the module header for `?graphBackend=`). Config-only view: `Graph/Node Configurations → triggerForm` (`for-angular/src/stories/graph-node-configs.stories.ts`; story id `graph-node-configurations--trigger-form`).

---

### Chat trigger — `core.trigger.chat`

- **Category / family:** Trigger · labels: trigger, chat, entrypoint
- **Description:** Starts the workflow when a chat message is received. Emits message, sessionId, and userId.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** GraphRunService (chat entry)
- **Data input ports:** none
- **Port-replaceable config (configurable input ports):** none
- **Output ports:** `message` (string), `sessionId` (string), `userId` (string)
- **Test coverage:** 9 test file(s) reference this kind; `tests/evals/core-agent.eval.ts`, `tests/integration/graph/engineContracts.test.ts`, `tests/integration/mastra/MastraAgentDriverRun.test.ts`, `tests/integration/mastra/MastraMemoryDriverRun.test.ts`, `tests/integration/mastra/MastraProcessorGuardrailRun.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/mastra/MastraOnlyKindLocalFailClosed.test.ts`, `tests/unit/graph/nodes/ChatTriggerNode.test.ts` … (+1 more).
- **Fixture workflow(s):** `src/workflows/basic/index.ts`, `src/workflows/basic/webhook-form.workflow.ts`, `src/workflows/mastra/chat-agent.workflow.ts`.
- **UI validation recipe:** open reference workflow **fixture-webhook-form, fixture-chat-agent** in the for-angular graph editor, find this node on the canvas/an open run, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** `Graph/Node Workflows → triggerChat` (`for-angular/src/stories/graph-node-workflows.stories.ts`; story id `graph-node-workflows--trigger-chat`). Opens fixture `fixture-chat-agent` on the real graph page with `?engine=mastra` and shows the node's run inputs/outputs when Play is enabled. **Not playable yet:** Mastra chat/model connection must be mocked or configured before it can play. Config-only view: `Graph/Node Configurations → triggerChat` (`for-angular/src/stories/graph-node-configs.stories.ts`; story id `graph-node-configurations--trigger-chat`).



<!-- ===== 02-nodes-mastra-agent.md ===== -->

# 02 — Nodes: Mastra / Agent family

Generated from the runtime manifests (`GRAPH_BUILT_IN_NODE_MANIFESTS` + `MASTRA_NODE_MANIFESTS`). Mastra-owned nodes. These are declared in `src/mastra/nodes` and are only available when the Mastra backend is active; the local engine fails closed on them. They expose Mastra abstractions (agents, tools, memory, RAG, processors, channels, voice) through decaf manifests.

**Nodes in this file: 39.**

Legend: `*` after a port id = required. "Port-replaceable config" lists the node properties the engine can substitute with an incoming port value at run time (manifest `input` ports with `configurable: true`). Parameters are the editor/config form fields and are persisted as node parameters/state.

**Storybook coverage in this file:** 1 of 39 kinds have a dedicated Storybook entry (1 `Graph/Node Workflows` + 0 boundary rendering); the rest have no frontend-manifest story yet. Full matrix and recipe: `07-storybook-coverage.md`.


---
### Agent — `core.agent`

- **Category / family:** Agent · labels: agent, ai, orchestrator
- **Description:** AI agent that orchestrates a model, memory, and workspace to complete a task.
- **Engine availability:** local: **no** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Mastra-owned kind (needs a Mastra runtime); local engine fails closed.
- **Services / collaborators:** Mastra runtime (`@mastra/core`) via `MastraGraphExecutionBackend`; MastraAgentStepHandler + MastraAgentZones + model adapter; GraphNodeCredentials resolver (engine credential service when credentials are configured)
- **Data input ports:** `prompt` (string)
- **Port-replaceable config (configurable input ports):** 
  - string: `name`, `description`, `instructions`
  - enum(markdown|xml): `skillsFormat`
  - number: `maxRetries`
  - object: `modelAdapter`, `structuredOutput`, `agentOptions`
- **Output ports:** `response` (string), `actions` (array), `object` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `prompt` (Prompt) | string | yes | — | Prompt for the agent |
  | `name` (Name) | string | no | — | The agent's display name |
  | `description` (Description) | string | no | — | drives the corresponding port/behaviour |
  | `instructions` (Instructions) | string | no | — | System instructions guiding the agent |
  | `skillsFormat` (Skills format) | options | no | — | drives the corresponding port/behaviour |
  | `maxRetries` (Max retries) | number | no | — | drives the corresponding port/behaviour |
  | `modelAdapter` (Model adapter) | object | no | — | drives the corresponding port/behaviour |
  | `structuredOutput` (Structured output) | object | no | — | drives the corresponding port/behaviour |
  | `agentOptions` (Advanced options) | object | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 22 test file(s) reference this kind; `tests/evals/core-agent.eval.ts`, `tests/integration/mastra/MastraAgentDriverRun.test.ts`, `tests/integration/mastra/MastraAgentZones.test.ts`, `tests/integration/mastra/MastraChannelDriverRun.test.ts`, `tests/integration/mastra/MastraDefaultStepHandlersHost.test.ts`, `tests/integration/mastra/MastraEngineNeutralParity.test.ts`, `tests/integration/mastra/MastraExecuteTerminalStatus.test.ts`, `tests/integration/mastra/MastraMemoryDriverRun.test.ts` … (+14 more).
- **Fixture workflow(s):** `src/workflows/mastra/chat-agent.workflow.ts`, `src/workflows/mastra/composites.ts`, `src/workflows/mastra/kind-fixtures.ts`.
- **UI validation recipe:** open reference workflow **fixture-chat-agent** in the for-angular graph editor, find this node on the canvas/an open run, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** `Graph/Node Workflows → agent` (`for-angular/src/stories/graph-node-workflows.stories.ts`; story id `graph-node-workflows--agent`). Opens fixture `fixture-chat-agent` on the real graph page with `?engine=mastra` and shows the node's run inputs/outputs when Play is enabled. **Not playable yet:** Mastra model provider must be mocked or configured; the story opens the fixture but the Play control is disabled until a model is available. Config-only view: `Graph/Node Configurations → agent` (`for-angular/src/stories/graph-node-configs.stories.ts`; story id `graph-node-configurations--agent`).

---

### Sub-agent — `core.agent.subAgent`

- **Category / family:** Agent · labels: agent, ai, sub-agent, delegation
- **Description:** An agent a supervisor agent delegates to. Connect it to an agent's Sub-agents zone; the supervisor's model calls it as a tool.
- **Engine availability:** local: **no** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Mastra-owned kind (needs a Mastra runtime); local engine fails closed.
- **Services / collaborators:** Mastra runtime (`@mastra/core`) via `MastraGraphExecutionBackend`; MastraAgentStepHandler + MastraAgentZones; GraphNodeCredentials resolver (engine credential service when credentials are configured)
- **Data input ports:** none
- **Port-replaceable config (configurable input ports):** 
  - string: `name`, `description`, `instructions`
  - enum(markdown|xml): `skillsFormat`
  - number: `maxRetries`
  - object: `modelAdapter`, `structuredOutput`, `agentOptions`
- **Output ports:** `resource` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `name` (Name) | string | no | — | The agent's display name |
  | `description` (Description) | string | no | — | drives the corresponding port/behaviour |
  | `instructions` (Instructions) | string | no | — | System instructions guiding the agent |
  | `skillsFormat` (Skills format) | options | no | — | drives the corresponding port/behaviour |
  | `maxRetries` (Max retries) | number | no | — | drives the corresponding port/behaviour |
  | `modelAdapter` (Model adapter) | object | no | — | drives the corresponding port/behaviour |
  | `structuredOutput` (Structured output) | object | no | — | drives the corresponding port/behaviour |
  | `agentOptions` (Advanced options) | object | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 3 test file(s) reference this kind; `tests/integration/mastra/MastraSubAgents.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/mastra/composites.ts`, `src/workflows/mastra/kind-fixtures.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Tool — `core.agent.tool`

- **Category / family:** Agent · labels: agent, ai, tool
- **Description:** Supplies one configured mastra tool to the agent's tools zone.
- **Engine availability:** local: **no** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Mastra-owned kind (needs a Mastra runtime); local engine fails closed.
- **Services / collaborators:** Mastra runtime (`@mastra/core`) via `MastraGraphExecutionBackend`; MastraAgentZones (tool/skill/hook wiring); GraphNodeCredentials resolver (engine credential service when credentials are configured)
- **Data input ports:** none
- **Port-replaceable config (configurable input ports):** 
  - string: `toolId`, `description`
- **Output ports:** `resource` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `toolId` (Tool id) | string | no | — | The mastra tool id |
  | `description` (Description) | string | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 12 test file(s) reference this kind; `tests/evals/core-agent-tool.eval.ts`, `tests/integration/mastra/MastraAgentFamilyRun.test.ts`, `tests/integration/mastra/MastraAgentZones.test.ts`, `tests/integration/mastra/MastraSubAgents.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/mastra/MastraAgentFamilyNodes.test.ts`, `tests/unit/graph/mastra/MastraAgentFamilyStepHandlers.test.ts`, `tests/unit/graph/mastra/MastraAgentProcessors.test.ts` … (+4 more).
- **Fixture workflow(s):** `src/workflows/mastra/composites.ts`, `src/workflows/mastra/kind-fixtures.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Tool selector — `core.agent.toolSelector`

- **Category / family:** Agent · labels: agent, ai, tool, selector
- **Description:** Selects one connected tool from a decision input.
- **Engine availability:** local: **no** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Mastra-owned kind (needs a Mastra runtime); local engine fails closed.
- **Services / collaborators:** Mastra runtime (`@mastra/core`) via `MastraGraphExecutionBackend`; MastraAgentZones (tool/skill/hook wiring); GraphNodeCredentials resolver (engine credential service when credentials are configured)
- **Data input ports:** `decision` (object)
- **Port-replaceable config (configurable input ports):** 
  - string: `tools`
- **Output ports:** `selected` (object), `resource` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `decision` (decision) | object | no | — | drives the corresponding port/behaviour |
  | `tools` (Tool ids) | string | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 8 test file(s) reference this kind; `tests/evals/core-agent-tool-selector.eval.ts`, `tests/integration/mastra/MastraAgentFamilyLeavesLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/mastra/MastraAgentFamilyNodes.test.ts`, `tests/unit/graph/mastra/MastraAgentFamilyStepHandlers.test.ts`, `tests/unit/graph/mastra/MastraConnectionCategoryRule.test.ts`, `tests/unit/graph/mastra/MastraOnlyKindLocalFailClosed.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/mastra/composites.ts`, `src/workflows/mastra/kind-fixtures.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Tool hook — `core.agent.hook`

- **Category / family:** Agent · labels: agent, ai, hook
- **Description:** Represents a before/after tool call hook and routes its context into a sub-flow.
- **Engine availability:** local: **no** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Mastra-owned kind (needs a Mastra runtime); local engine fails closed.
- **Services / collaborators:** Mastra runtime (`@mastra/core`) via `MastraGraphExecutionBackend`; MastraAgentZones (tool/skill/hook wiring); GraphNodeCredentials resolver (engine credential service when credentials are configured)
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(before|after): `phase`
  - string: `toolName`
- **Output ports:** `toolName` (object), `input` (object), `output` (object), `error` (object), `value` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `phase` (Hook phase) | options | no | — | drives the corresponding port/behaviour |
  | `toolName` (Tool name) | string | no | — | drives the corresponding port/behaviour |
  | `value` (value) | object | yes | — | drives the corresponding port/behaviour |

- **Test coverage:** 10 test file(s) reference this kind; `tests/evals/core-agent-hook.eval.ts`, `tests/integration/mastra/MastraAgentFamilyRun.test.ts`, `tests/integration/mastra/MastraAgentZones.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/mastra/MastraAgentFamilyNodes.test.ts`, `tests/unit/graph/mastra/MastraAgentFamilyStepHandlers.test.ts`, `tests/unit/graph/mastra/MastraBuilders.test.ts`, `tests/unit/graph/mastra/MastraConnectionCategoryRule.test.ts` … (+2 more).
- **Fixture workflow(s):** `src/workflows/mastra/composites.ts`, `src/workflows/mastra/kind-fixtures.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Tool deny — `core.agent.toolDeny`

- **Category / family:** Agent · labels: agent, ai, hook, deny
- **Description:** Denies a tool call from inside a hook before-sub-flow.
- **Engine availability:** local: **no** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Mastra-owned kind (needs a Mastra runtime); local engine fails closed.
- **Services / collaborators:** Mastra runtime (`@mastra/core`) via `MastraGraphExecutionBackend`; MastraAgentZones (tool/skill/hook wiring); GraphNodeCredentials resolver (engine credential service when credentials are configured)
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - string: `replacement`, `reason`
- **Output ports:** `proceed` (boolean), `value` (object), `denied` (boolean), `reason` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `replacement` (Replacement output) | string | no | — | drives the corresponding port/behaviour |
  | `reason` (Reason) | string | no | — | drives the corresponding port/behaviour |
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 10 test file(s) reference this kind; `tests/evals/core-agent-tool-deny.eval.ts`, `tests/integration/mastra/MastraAgentFamilyLeavesLive.test.ts`, `tests/integration/mastra/MastraAgentZones.test.ts`, `tests/integration/mastra/MastraSubAgents.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/mastra/MastraAgentFamilyNodes.test.ts`, `tests/unit/graph/mastra/MastraAgentFamilyStepHandlers.test.ts`, `tests/unit/graph/mastra/MastraConnectionCategoryRule.test.ts` … (+2 more).
- **Fixture workflow(s):** `src/workflows/mastra/kind-fixtures.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Delegation hook — `core.agent.delegationHook`

- **Category / family:** Agent · labels: agent, ai, hook, delegation
- **Description:** Runs when a supervisor delegates to the sub-agent it is attached to (onDelegationStart / onDelegationComplete): rewrite or reject the delegation, or replace its result.
- **Engine availability:** local: **no** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Mastra-owned kind (needs a Mastra runtime); local engine fails closed.
- **Services / collaborators:** Mastra runtime (`@mastra/core`) via `MastraGraphExecutionBackend`; MastraAgentZones (tool/skill/hook wiring); GraphNodeCredentials resolver (engine credential service when credentials are configured)
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(start|complete): `phase`
  - string: `prompt`, `instructions`, `feedback`
  - number: `maxSteps`
- **Output ports:** `fromAgentId` (object), `toAgentId` (object), `input` (object), `output` (object), `error` (object), `value` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `phase` (Delegation phase) | options | no | — | drives the corresponding port/behaviour |
  | `prompt` (Prompt (use {{prompt}} for the original)) | string | no | — | drives the corresponding port/behaviour |
  | `instructions` (Sub-agent instructions) | string | no | — | drives the corresponding port/behaviour |
  | `maxSteps` (Max steps) | number | no | — | drives the corresponding port/behaviour |
  | `feedback` (Feedback to the supervisor) | string | no | — | drives the corresponding port/behaviour |
  | `value` (value) | object | yes | — | drives the corresponding port/behaviour |

- **Test coverage:** 8 test file(s) reference this kind; `tests/evals/core-agent-delegation-hook.eval.ts`, `tests/integration/mastra/MastraAgentFamilyLeavesLive.test.ts`, `tests/integration/mastra/MastraSubAgents.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/mastra/MastraAgentFamilyNodes.test.ts`, `tests/unit/graph/mastra/MastraAgentFamilyStepHandlers.test.ts`, `tests/unit/graph/mastra/MastraOnlyKindLocalFailClosed.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/mastra/composites.ts`, `src/workflows/mastra/kind-fixtures.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Skill — `core.agent.skill`

- **Category / family:** Agent · labels: agent, ai, skill
- **Description:** Supplies one configured skill to the agent's skill zone.
- **Engine availability:** local: **no** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Mastra-owned kind (needs a Mastra runtime); local engine fails closed.
- **Services / collaborators:** Mastra runtime (`@mastra/core`) via `MastraGraphExecutionBackend`; MastraAgentZones (tool/skill/hook wiring); GraphNodeCredentials resolver (engine credential service when credentials are configured)
- **Data input ports:** none
- **Port-replaceable config (configurable input ports):** 
  - string: `name`*, `description`, `instructions`
- **Output ports:** `resource` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `name` (Skill name) | string | yes | — | drives the corresponding port/behaviour |
  | `description` (Description) | string | no | — | drives the corresponding port/behaviour |
  | `instructions` (Instructions) | string | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 9 test file(s) reference this kind; `tests/evals/core-agent-skill.eval.ts`, `tests/integration/mastra/MastraAgentFamilyLeavesLive.test.ts`, `tests/integration/mastra/MastraAgentZones.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/mastra/MastraAgentFamilyNodes.test.ts`, `tests/unit/graph/mastra/MastraAgentFamilyStepHandlers.test.ts`, `tests/unit/graph/mastra/MastraConnectionCategoryRule.test.ts`, `tests/unit/graph/mastra/MastraOnlyKindLocalFailClosed.test.ts` … (+1 more).
- **Fixture workflow(s):** `src/workflows/mastra/composites.ts`, `src/workflows/mastra/kind-fixtures.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Skill selector — `core.agent.skillSelector`

- **Category / family:** Agent · labels: agent, ai, skill, selector
- **Description:** Selects one connected skill from a decision input.
- **Engine availability:** local: **no** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Mastra-owned kind (needs a Mastra runtime); local engine fails closed.
- **Services / collaborators:** Mastra runtime (`@mastra/core`) via `MastraGraphExecutionBackend`; MastraAgentZones (tool/skill/hook wiring); GraphNodeCredentials resolver (engine credential service when credentials are configured)
- **Data input ports:** `decision` (object)
- **Port-replaceable config (configurable input ports):** 
  - string: `skills`
- **Output ports:** `selected` (object), `resource` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `decision` (decision) | object | no | — | drives the corresponding port/behaviour |
  | `skills` (Skill names) | string | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 7 test file(s) reference this kind; `tests/evals/core-agent-skill-selector.eval.ts`, `tests/integration/mastra/MastraAgentFamilyLeavesLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/mastra/MastraAgentFamilyNodes.test.ts`, `tests/unit/graph/mastra/MastraAgentFamilyStepHandlers.test.ts`, `tests/unit/graph/mastra/MastraOnlyKindLocalFailClosed.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/mastra/composites.ts`, `src/workflows/mastra/kind-fixtures.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Sandbox — `core.agent.sandbox`

- **Category / family:** Agent · labels: agent, ai, sandbox, filesystem
- **Description:** Supplies a configured sandbox/filesystem resource to the agent's sandbox zone.
- **Engine availability:** local: **no** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Mastra-owned kind (needs a Mastra runtime); local engine fails closed.
- **Services / collaborators:** Mastra runtime (`@mastra/core`) via `MastraGraphExecutionBackend`; MastraAgentZones workspace resolution + mastra Workspace/LocalSandbox; GraphNodeCredentials resolver (engine credential service when credentials are configured)
- **Data input ports:** none
- **Port-replaceable config (configurable input ports):** 
  - string: `workingDirectory`
  - enum(none|seatbelt|bwrap): `isolation`
  - number: `timeoutMs`
- **Output ports:** `resource` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `workingDirectory` (Working directory) | string | no | — | drives the corresponding port/behaviour |
  | `isolation` (Isolation) | options | no | — | drives the corresponding port/behaviour |
  | `timeoutMs` (Timeout (ms)) | number | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 9 test file(s) reference this kind; `tests/evals/core-agent-sandbox.eval.ts`, `tests/integration/mastra/MastraAgentFamilyLeavesLive.test.ts`, `tests/integration/mastra/MastraAgentZones.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/mastra/MastraAgentFamilyNodes.test.ts`, `tests/unit/graph/mastra/MastraAgentFamilyStepHandlers.test.ts`, `tests/unit/graph/mastra/MastraOnlyKindLocalFailClosed.test.ts`, `tests/unit/graph/mastra/MastraRagExecutionStepHandlers.test.ts` … (+1 more).
- **Fixture workflow(s):** `src/workflows/mastra/composites.ts`, `src/workflows/mastra/kind-fixtures.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Scorer — `core.agent.scorer`

- **Category / family:** Agent · labels: agent, ai, scorer, eval
- **Description:** Supplies one configured scorer to the agent's scorers zone.
- **Engine availability:** local: **no** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Mastra-owned kind (needs a Mastra runtime); local engine fails closed.
- **Services / collaborators:** Mastra runtime (`@mastra/core`) via `MastraGraphExecutionBackend`; MastraEvalModels / mastra scorers; GraphNodeCredentials resolver (engine credential service when credentials are configured)
- **Data input ports:** none
- **Port-replaceable config (configurable input ports):** 
  - string: `scorerId`*, `description`, `scorerType`
- **Output ports:** `resource` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `scorerId` (Scorer id) | string | yes | — | drives the corresponding port/behaviour |
  | `description` (Description) | string | no | — | drives the corresponding port/behaviour |
  | `scorerType` (Scorer type) | string | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 9 test file(s) reference this kind; `tests/evals/core-agent-scorer.eval.ts`, `tests/integration/mastra/MastraAgentFamilyLeavesLive.test.ts`, `tests/integration/mastra/MastraAgentZones.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/mastra/MastraAgentFamilyNodes.test.ts`, `tests/unit/graph/mastra/MastraAgentFamilyStepHandlers.test.ts`, `tests/unit/graph/mastra/MastraBuilders.test.ts`, `tests/unit/graph/mastra/MastraOnlyKindLocalFailClosed.test.ts` … (+1 more).
- **Fixture workflow(s):** `src/workflows/mastra/composites.ts`, `src/workflows/mastra/kind-fixtures.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Scorer selector — `core.agent.scorerSelector`

- **Category / family:** Agent · labels: agent, ai, scorer, selector
- **Description:** Selects one connected scorer from a decision input.
- **Engine availability:** local: **no** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Mastra-owned kind (needs a Mastra runtime); local engine fails closed.
- **Services / collaborators:** Mastra runtime (`@mastra/core`) via `MastraGraphExecutionBackend`; MastraEvalModels / mastra scorers; GraphNodeCredentials resolver (engine credential service when credentials are configured)
- **Data input ports:** `decision` (object)
- **Port-replaceable config (configurable input ports):** 
  - string: `scorers`
- **Output ports:** `selected` (object), `resource` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `decision` (decision) | object | no | — | drives the corresponding port/behaviour |
  | `scorers` (Scorer ids) | string | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 7 test file(s) reference this kind; `tests/evals/core-agent-scorer-selector.eval.ts`, `tests/integration/mastra/MastraAgentFamilyLeavesLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/mastra/MastraAgentFamilyNodes.test.ts`, `tests/unit/graph/mastra/MastraAgentFamilyStepHandlers.test.ts`, `tests/unit/graph/mastra/MastraOnlyKindLocalFailClosed.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/mastra/composites.ts`, `src/workflows/mastra/kind-fixtures.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Memory — `core.agent.memory`

- **Category / family:** Agent · labels: agent, ai, memory
- **Description:** Supplies a configured mastra memory (conversation history, semantic recall, working memory) to the agent's memory zone.
- **Engine availability:** local: **no** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Mastra-owned kind (needs a Mastra runtime); local engine fails closed.
- **Services / collaborators:** Mastra runtime (`@mastra/core`) via `MastraGraphExecutionBackend`; MastraMemory (mastra `Memory` + storage providers); GraphNodeCredentials resolver (engine credential service when credentials are configured)
- **Data input ports:** none
- **Port-replaceable config (configurable input ports):** 
  - enum(memory|libsql|pg|mongodb|upstash|cloud|d1|dynamodb|convex|astra|redis): `provider`*
  - string: `memoryId`, `threadId`, `resourceId`, `workingMemoryTemplate`, `credentialKey`
  - number: `lastMessages`
  - boolean: `semanticRecall`, `generateTitle`
  - object: `memoryOptions`, `connection`, `credentialRef`
- **Output ports:** `resource` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `provider` (Provider) | options | yes | — | drives the corresponding port/behaviour |
  | `memoryId` (Memory id) | string | no | — | drives the corresponding port/behaviour |
  | `threadId` (Thread id) | string | no | — | The conversation thread id |
  | `resourceId` (Resource id) | string | no | — | drives the corresponding port/behaviour |
  | `lastMessages` (Last messages) | number | no | — | drives the corresponding port/behaviour |
  | `semanticRecall` (Semantic recall) | boolean | no | — | drives the corresponding port/behaviour |
  | `workingMemoryTemplate` (Working memory template) | string | no | — | Working memory template, e.g. User name: {{name}} |
  | `generateTitle` (Generate titles) | boolean | no | — | drives the corresponding port/behaviour |
  | `memoryOptions` (Memory options) | object | no | — | drives the corresponding port/behaviour |
  | `connection` (Connection) | object | no | — | drives the corresponding port/behaviour |
  | `credentialKey` (Credential reference) | string | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | object | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 8 test file(s) reference this kind; `tests/evals/core-agent-memory.eval.ts`, `tests/integration/mastra/MastraChannelDriverRun.test.ts`, `tests/integration/mastra/MastraMemoryDriverRun.test.ts`, `tests/integration/mastra/MastraSubAgents.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/mastra/MastraBuilders.test.ts`, `tests/unit/graph/mastra/MastraMemoryMatrix.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/mastra/composites.ts`, `src/workflows/mastra/kind-fixtures.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Memory selector — `core.agent.memorySelector`

- **Category / family:** Agent · labels: agent, ai, memory, selector
- **Description:** Selects one connected memory from a decision input.
- **Engine availability:** local: **no** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Mastra-owned kind (needs a Mastra runtime); local engine fails closed.
- **Services / collaborators:** Mastra runtime (`@mastra/core`) via `MastraGraphExecutionBackend`; MastraMemory (mastra `Memory` + storage providers); GraphNodeCredentials resolver (engine credential service when credentials are configured)
- **Data input ports:** `decision` (object)
- **Port-replaceable config (configurable input ports):** 
  - string: `memories`
- **Output ports:** `selected` (object), `resource` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `decision` (decision) | object | no | — | drives the corresponding port/behaviour |
  | `memories` (Memory ids) | string | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/evals/core-agent-memory-selector.eval.ts`, `tests/integration/mastra/MastraMemoryDriverRun.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/mastra/kind-fixtures.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Embedding — `core.agent.embedding`

- **Category / family:** Agent · labels: agent, ai, embedding, vector
- **Description:** Supplies a configured embedding model to the agent's embedding zone.
- **Engine availability:** local: **no** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Mastra-owned kind (needs a Mastra runtime); local engine fails closed.
- **Services / collaborators:** Mastra runtime (`@mastra/core`) via `MastraGraphExecutionBackend`; mastra model/vector services; GraphNodeCredentials resolver (engine credential service when credentials are configured)
- **Data input ports:** `text` (object)
- **Port-replaceable config (configurable input ports):** 
  - object: `modelAdapter`*
  - number: `dimension`, `batchSize`
- **Output ports:** `resource` (object), `vectors` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `modelAdapter` (Embedding model) | object | yes | — | drives the corresponding port/behaviour |
  | `dimension` (Dimension) | number | no | — | drives the corresponding port/behaviour |
  | `batchSize` (Batch size) | number | no | — | drives the corresponding port/behaviour |
  | `text` (text) | object | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 8 test file(s) reference this kind; `tests/evals/core-agent-embedding.eval.ts`, `tests/integration/mastra/MastraRagLive.test.ts`, `tests/integration/mastra/MastraSubAgents.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/mastra/MastraRagExecutionStepHandlers.test.ts`, `tests/unit/graph/mastra/MastraRagFamilyNodes.test.ts`, `tests/unit/graph/mastra/MastraRagFamilyStepHandlers.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/mastra/kind-fixtures.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Vector store — `core.agent.vectorStore`

- **Category / family:** Agent · labels: agent, ai, vector-store, rag
- **Description:** Supplies a configured RAG vector store to a retriever.
- **Engine availability:** local: **no** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Mastra-owned kind (needs a Mastra runtime); local engine fails closed.
- **Services / collaborators:** Mastra runtime (`@mastra/core`) via `MastraGraphExecutionBackend`; MastraVectorStore / MastraAgeVectorDriver; GraphNodeCredentials resolver (engine credential service when credentials are configured)
- **Data input ports:** `documents` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(graph|memory|libsql|mongodb|upstash|redis|pgvector|age|qdrant|pinecone|supabase|chroma): `provider`*
  - string: `storeId`, `indexName`, `credentialKey`
  - number: `dimension`, `topK`
  - enum(cosine|euclidean|dotproduct): `metric`
  - object: `embedding`, `connection`, `credentialRef`
- **Output ports:** `resource` (object), `inserted` (object), `documents` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `provider` (Provider) | options | yes | — | drives the corresponding port/behaviour |
  | `storeId` (Store id) | string | no | — | drives the corresponding port/behaviour |
  | `indexName` (Index name) | string | no | — | drives the corresponding port/behaviour |
  | `dimension` (Dimension) | number | no | — | drives the corresponding port/behaviour |
  | `metric` (Metric) | options | no | — | drives the corresponding port/behaviour |
  | `embedding` (Embedding model) | object | no | — | drives the corresponding port/behaviour |
  | `connection` (Connection) | object | no | — | drives the corresponding port/behaviour |
  | `credentialKey` (Credential reference) | string | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | object | no | — | drives the corresponding port/behaviour |
  | `documents` (documents) | object | no | — | drives the corresponding port/behaviour |
  | `ids` (ids) | object | no | — | drives the corresponding port/behaviour |
  | `query` (query) | object | no | — | drives the corresponding port/behaviour |
  | `queryVector` (queryVector) | object | no | — | drives the corresponding port/behaviour |
  | `filter` (filter) | object | no | — | drives the corresponding port/behaviour |
  | `topK` (Top K) | number | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 10 test file(s) reference this kind; `tests/evals/core-agent-vector-store.eval.ts`, `tests/integration/mastra/MastraRagLive.test.ts`, `tests/integration/mastra/MastraRagWorkflow.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/mastra/MastraPlainCredentialGate.test.ts`, `tests/unit/graph/mastra/MastraRagExecutionStepHandlers.test.ts`, `tests/unit/graph/mastra/MastraRagFamilyNodes.test.ts`, `tests/unit/graph/mastra/MastraRagFamilyStepHandlers.test.ts` … (+2 more).
- **Fixture workflow(s):** `src/workflows/mastra/kind-fixtures.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Retriever — `core.agent.retriever`

- **Category / family:** Agent · labels: agent, ai, retriever, rag
- **Description:** Retrieves documents from a configured vector store.
- **Engine availability:** local: **no** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Mastra-owned kind (needs a Mastra runtime); local engine fails closed.
- **Services / collaborators:** Mastra runtime (`@mastra/core`) via `MastraGraphExecutionBackend`; mastra model/vector services; GraphNodeCredentials resolver (engine credential service when credentials are configured)
- **Data input ports:** `store` (object)
- **Port-replaceable config (configurable input ports):** 
  - number: `topK`
  - string: `indexName`
- **Output ports:** `documents` (object), `resource` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `store` (store) | object | yes | — | drives the corresponding port/behaviour |
  | `query` (query) | object | yes | — | drives the corresponding port/behaviour |
  | `queryVector` (queryVector) | object | no | — | drives the corresponding port/behaviour |
  | `filter` (filter) | object | no | — | drives the corresponding port/behaviour |
  | `topK` (Top K) | number | no | — | drives the corresponding port/behaviour |
  | `indexName` (Index name) | string | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 8 test file(s) reference this kind; `tests/evals/core-agent-retriever.eval.ts`, `tests/integration/mastra/MastraRagLive.test.ts`, `tests/integration/mastra/MastraRagWorkflow.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/mastra/MastraRagExecutionStepHandlers.test.ts`, `tests/unit/graph/mastra/MastraRagFamilyNodes.test.ts`, `tests/unit/graph/mastra/MastraRagFamilyStepHandlers.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/mastra/kind-fixtures.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Chunking — `core.agent.chunking`

- **Category / family:** Agent · labels: agent, ai, chunking, rag
- **Description:** Splits documents/text into overlapping chunks for RAG.
- **Engine availability:** local: **no** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Mastra-owned kind (needs a Mastra runtime); local engine fails closed.
- **Services / collaborators:** Mastra runtime (`@mastra/core`) via `MastraGraphExecutionBackend`; mastra model/vector services; GraphNodeCredentials resolver (engine credential service when credentials are configured)
- **Data input ports:** `text` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(markdown|recursive|character|token): `strategy`
  - number: `chunkSize`, `chunkOverlap`
  - string: `separator`
- **Output ports:** `chunks` (object), `count` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `text` (text) | object | no | — | drives the corresponding port/behaviour |
  | `documents` (documents) | object | no | — | drives the corresponding port/behaviour |
  | `strategy` (Strategy) | options | no | — | drives the corresponding port/behaviour |
  | `chunkSize` (Chunk size) | number | no | — | drives the corresponding port/behaviour |
  | `chunkOverlap` (Chunk overlap) | number | no | — | drives the corresponding port/behaviour |
  | `separator` (Separator) | string | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 8 test file(s) reference this kind; `tests/evals/core-agent-chunking.eval.ts`, `tests/integration/mastra/MastraRagLive.test.ts`, `tests/integration/mastra/MastraRagWorkflow.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/mastra/MastraDefaultStepHandlers.test.ts`, `tests/unit/graph/mastra/MastraRagFamilyNodes.test.ts`, `tests/unit/graph/mastra/MastraRagFamilyStepHandlers.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/mastra/composites.ts`, `src/workflows/mastra/kind-fixtures.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Rerank — `core.agent.rerank`

- **Category / family:** Agent · labels: agent, ai, rerank, rag
- **Description:** Reorders candidate documents by relevance to a query.
- **Engine availability:** local: **no** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Mastra-owned kind (needs a Mastra runtime); local engine fails closed.
- **Services / collaborators:** Mastra runtime (`@mastra/core`) via `MastraGraphExecutionBackend`; mastra model/vector services; GraphNodeCredentials resolver (engine credential service when credentials are configured)
- **Data input ports:** `documents` (object)
- **Port-replaceable config (configurable input ports):** 
  - object: `modelAdapter`
  - number: `topN`
- **Output ports:** `documents` (object), `resource` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `documents` (documents) | object | yes | — | drives the corresponding port/behaviour |
  | `query` (query) | object | no | — | drives the corresponding port/behaviour |
  | `modelAdapter` (Reranker model) | object | no | — | drives the corresponding port/behaviour |
  | `topN` (Top N) | number | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 8 test file(s) reference this kind; `tests/evals/core-agent-rerank.eval.ts`, `tests/integration/mastra/MastraRagLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/mastra/MastraDefaultStepHandlers.test.ts`, `tests/unit/graph/mastra/MastraRagExecutionStepHandlers.test.ts`, `tests/unit/graph/mastra/MastraRagFamilyNodes.test.ts`, `tests/unit/graph/mastra/MastraRagFamilyStepHandlers.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/mastra/composites.ts`, `src/workflows/mastra/kind-fixtures.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Q&A chain — `core.agent.chain.qa`

- **Category / family:** Agent · labels: agent, ai, chain, qa
- **Description:** Answers a query from retrieved context.
- **Engine availability:** local: **no** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Mastra-owned kind (needs a Mastra runtime); local engine fails closed.
- **Services / collaborators:** Mastra runtime (`@mastra/core`) via `MastraGraphExecutionBackend`; MastraRagStepHandlers (RAG chain step handlers); GraphNodeCredentials resolver (engine credential service when credentials are configured)
- **Data input ports:** `query` (object)
- **Port-replaceable config (configurable input ports):** 
  - object: `modelAdapter`
  - string: `promptTemplate`
  - boolean: `returnSourceDocuments`
- **Output ports:** `text` (object), `sourceDocuments` (object), `resource` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `query` (query) | object | yes | — | drives the corresponding port/behaviour |
  | `context` (context) | object | no | — | drives the corresponding port/behaviour |
  | `modelAdapter` (Model) | object | no | — | drives the corresponding port/behaviour |
  | `promptTemplate` (Prompt template) | string | no | — | drives the corresponding port/behaviour |
  | `returnSourceDocuments` (Return source documents) | boolean | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 7 test file(s) reference this kind; `tests/evals/core-agent-chain-qa.eval.ts`, `tests/integration/mastra/MastraRagLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/mastra/MastraRagExecutionStepHandlers.test.ts`, `tests/unit/graph/mastra/MastraRagFamilyNodes.test.ts`, `tests/unit/graph/mastra/MastraRagFamilyStepHandlers.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/mastra/composites.ts`, `src/workflows/mastra/kind-fixtures.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Basic LLM chain — `core.agent.chain.basic`

- **Category / family:** Agent · labels: agent, ai, chain, llm
- **Description:** Runs a single prompt against a configured model.
- **Engine availability:** local: **no** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Mastra-owned kind (needs a Mastra runtime); local engine fails closed.
- **Services / collaborators:** Mastra runtime (`@mastra/core`) via `MastraGraphExecutionBackend`; MastraRagStepHandlers (RAG chain step handlers); GraphNodeCredentials resolver (engine credential service when credentials are configured)
- **Data input ports:** `input` (object)
- **Port-replaceable config (configurable input ports):** 
  - object: `modelAdapter`
  - string: `promptTemplate`
- **Output ports:** `text` (object), `resource` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `input` (input) | object | yes | — | drives the corresponding port/behaviour |
  | `modelAdapter` (Model) | object | no | — | drives the corresponding port/behaviour |
  | `promptTemplate` (Prompt template) | string | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 7 test file(s) reference this kind; `tests/evals/core-agent-chain-basic.eval.ts`, `tests/integration/mastra/MastraRagLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/mastra/MastraRagExecutionStepHandlers.test.ts`, `tests/unit/graph/mastra/MastraRagFamilyNodes.test.ts`, `tests/unit/graph/mastra/MastraRagFamilyStepHandlers.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/mastra/kind-fixtures.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Summarization chain — `core.agent.chain.summarization`

- **Category / family:** Agent · labels: agent, ai, chain, summarization
- **Description:** Summarizes documents/text with a configured model.
- **Engine availability:** local: **no** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Mastra-owned kind (needs a Mastra runtime); local engine fails closed.
- **Services / collaborators:** Mastra runtime (`@mastra/core`) via `MastraGraphExecutionBackend`; MastraRagStepHandlers (RAG chain step handlers); GraphNodeCredentials resolver (engine credential service when credentials are configured)
- **Data input ports:** `documents` (object)
- **Port-replaceable config (configurable input ports):** 
  - object: `modelAdapter`
  - enum(stuff|map_reduce|refine): `strategy`
  - string: `instructions`
- **Output ports:** `text` (object), `resource` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `documents` (documents) | object | yes | — | drives the corresponding port/behaviour |
  | `modelAdapter` (Model) | object | no | — | drives the corresponding port/behaviour |
  | `strategy` (Strategy) | options | no | — | drives the corresponding port/behaviour |
  | `instructions` (Instructions) | string | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 7 test file(s) reference this kind; `tests/evals/core-agent-chain-summarization.eval.ts`, `tests/integration/mastra/MastraRagLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/mastra/MastraRagExecutionStepHandlers.test.ts`, `tests/unit/graph/mastra/MastraRagFamilyNodes.test.ts`, `tests/unit/graph/mastra/MastraRagFamilyStepHandlers.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/mastra/kind-fixtures.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Structured output parser — `core.agent.structuredOutputParser`

- **Category / family:** Agent · labels: agent, ai, parser, structured-output
- **Description:** Parses model text into the declared structured shape.
- **Engine availability:** local: **no** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Mastra-owned kind (needs a Mastra runtime); local engine fails closed.
- **Services / collaborators:** Mastra runtime (`@mastra/core`) via `MastraGraphExecutionBackend`; GraphNodeCredentials resolver (engine credential service when credentials are configured)
- **Data input ports:** `text` (object)
- **Port-replaceable config (configurable input ports):** 
  - object: `structuredOutput`
  - boolean: `strict`
- **Output ports:** `object` (object), `resource` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `text` (text) | object | yes | — | drives the corresponding port/behaviour |
  | `structuredOutput` (Structured output) | object | no | — | drives the corresponding port/behaviour |
  | `strict` (Strict) | boolean | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 7 test file(s) reference this kind; `tests/evals/core-agent-structured-output-parser.eval.ts`, `tests/integration/mastra/MastraRagLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/mastra/MastraRagExecutionStepHandlers.test.ts`, `tests/unit/graph/mastra/MastraRagFamilyNodes.test.ts`, `tests/unit/graph/mastra/MastraRagFamilyStepHandlers.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/mastra/composites.ts`, `src/workflows/mastra/kind-fixtures.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Information extractor — `core.agent.informationExtractor`

- **Category / family:** Agent · labels: agent, ai, extractor, structured-output
- **Description:** Extracts declared structured fields out of text.
- **Engine availability:** local: **no** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Mastra-owned kind (needs a Mastra runtime); local engine fails closed.
- **Services / collaborators:** Mastra runtime (`@mastra/core`) via `MastraGraphExecutionBackend`; GraphNodeCredentials resolver (engine credential service when credentials are configured)
- **Data input ports:** `text` (object)
- **Port-replaceable config (configurable input ports):** 
  - object: `modelAdapter`, `structuredOutput`
  - string: `instructions`
- **Output ports:** `data` (object), `resource` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `text` (text) | object | yes | — | drives the corresponding port/behaviour |
  | `modelAdapter` (Model) | object | no | — | drives the corresponding port/behaviour |
  | `structuredOutput` (Structured output) | object | no | — | drives the corresponding port/behaviour |
  | `instructions` (Instructions) | string | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 7 test file(s) reference this kind; `tests/evals/core-agent-information-extractor.eval.ts`, `tests/integration/mastra/MastraRagLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/mastra/MastraRagExecutionStepHandlers.test.ts`, `tests/unit/graph/mastra/MastraRagFamilyNodes.test.ts`, `tests/unit/graph/mastra/MastraRagFamilyStepHandlers.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/mastra/composites.ts`, `src/workflows/mastra/kind-fixtures.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### LangChain code — `core.agent.langchainCode`

- **Category / family:** Agent · labels: agent, ai, code, glue
- **Description:** User-authored AI glue compiled into a mastra step.
- **Engine availability:** local: **no** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Mastra-owned kind (needs a Mastra runtime); local engine fails closed.
- **Services / collaborators:** Mastra runtime (`@mastra/core`) via `MastraGraphExecutionBackend`; host code sandbox (@mastra/langchain code surface); GraphNodeCredentials resolver (engine credential service when credentials are configured)
- **Data input ports:** `input` (object)
- **Port-replaceable config (configurable input ports):** 
  - string: `code`*
  - enum(javascript|typescript): `language`
  - enum(runOnce|runAll): `mode`
- **Output ports:** `output` (object), `resource` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `input` (input) | object | yes | — | drives the corresponding port/behaviour |
  | `code` (Code) | string | yes | — | drives the corresponding port/behaviour |
  | `language` (Language) | options | no | — | drives the corresponding port/behaviour |
  | `mode` (Mode) | options | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 7 test file(s) reference this kind; `tests/evals/core-agent-langchain-code.eval.ts`, `tests/integration/mastra/MastraRagLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/mastra/MastraRagExecutionStepHandlers.test.ts`, `tests/unit/graph/mastra/MastraRagFamilyNodes.test.ts`, `tests/unit/graph/mastra/MastraRagFamilyStepHandlers.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/mastra/kind-fixtures.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Input processor — `core.agent.inputProcessor`

- **Category / family:** Agent · labels: agent, ai, processor, input
- **Description:** Supplies one configured mastra input processor (preprocessor) to the agent's input-processors zone.
- **Engine availability:** local: **no** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Mastra-owned kind (needs a Mastra runtime); local engine fails closed.
- **Services / collaborators:** Mastra runtime (`@mastra/core`) via `MastraGraphExecutionBackend`; MastraAgentProcessors / mastra processor pipeline; GraphNodeCredentials resolver (engine credential service when credentials are configured)
- **Data input ports:** none
- **Port-replaceable config (configurable input ports):** 
  - enum(piiDetector|promptInjectionDetector|unicodeNormalizer|languageDetector|systemPromptScrubber|tokenCostControl|modelSelection): `processorType`*
  - object: `options`, `modelAdapter`
- **Output ports:** `resource` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `processorType` (Processor type) | options | yes | — | drives the corresponding port/behaviour |
  | `options` (Processor options) | object | no | — | drives the corresponding port/behaviour |
  | `modelAdapter` (Model adapter) | object | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 9 test file(s) reference this kind; `tests/evals/core-agent-input-processor.eval.ts`, `tests/integration/mastra/MastraProcessorGuardrailRun.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/mastra/MastraAgentProcessors.test.ts`, `tests/unit/graph/mastra/MastraDefaultStepHandlers.test.ts`, `tests/unit/graph/mastra/MastraNodeOwnership.test.ts`, `tests/unit/graph/mastra/MastraOnlyKindLocalFailClosed.test.ts`, `tests/unit/graph/mastra/MastraProcessorVariants.test.ts` … (+1 more).
- **Fixture workflow(s):** `src/workflows/mastra/composites.ts`, `src/workflows/mastra/kind-fixtures.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Output processor — `core.agent.outputProcessor`

- **Category / family:** Agent · labels: agent, ai, processor, output
- **Description:** Supplies one configured mastra output processor (post-processor) to the agent's output-processors zone.
- **Engine availability:** local: **no** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Mastra-owned kind (needs a Mastra runtime); local engine fails closed.
- **Services / collaborators:** Mastra runtime (`@mastra/core`) via `MastraGraphExecutionBackend`; MastraAgentProcessors / mastra processor pipeline; GraphNodeCredentials resolver (engine credential service when credentials are configured)
- **Data input ports:** none
- **Port-replaceable config (configurable input ports):** 
  - enum(regexFilter|tokenLimiter|toolCallFilter|responseCache|batchParts|providerHistoryCompat|cyberRefusalHandler|prefillErrorHandler|streamErrorRetry|unsupportedFileHandler): `processorType`*
  - object: `options`
- **Output ports:** `resource` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `processorType` (Processor type) | options | yes | — | drives the corresponding port/behaviour |
  | `options` (Processor options) | object | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 9 test file(s) reference this kind; `tests/evals/core-agent-output-processor.eval.ts`, `tests/integration/mastra/MastraProcessorGuardrailRun.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/mastra/MastraAgentProcessors.test.ts`, `tests/unit/graph/mastra/MastraDefaultStepHandlers.test.ts`, `tests/unit/graph/mastra/MastraNodeOwnership.test.ts`, `tests/unit/graph/mastra/MastraOnlyKindLocalFailClosed.test.ts`, `tests/unit/graph/mastra/MastraProcessorVariants.test.ts` … (+1 more).
- **Fixture workflow(s):** `src/workflows/mastra/composites.ts`, `src/workflows/mastra/kind-fixtures.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Guardrail — `core.agent.guardrail`

- **Category / family:** Agent · labels: agent, ai, guardrail, safety
- **Description:** Intercepts invalid model output on the agent's output-processors zone; block strategy aborts via mastra's tripwire.
- **Engine availability:** local: **no** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Mastra-owned kind (needs a Mastra runtime); local engine fails closed.
- **Services / collaborators:** Mastra runtime (`@mastra/core`) via `MastraGraphExecutionBackend`; MastraAgentProcessors / mastra processor pipeline; GraphNodeCredentials resolver (engine credential service when credentials are configured)
- **Data input ports:** none
- **Port-replaceable config (configurable input ports):** 
  - enum(moderation|piiDetector|promptInjectionDetector|regexFilter): `guardrailType`*
  - enum(block|warn|filter|redact|rewrite): `strategy`
  - object: `options`, `modelAdapter`
- **Output ports:** `resource` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `guardrailType` (Guardrail type) | options | yes | — | drives the corresponding port/behaviour |
  | `strategy` (Strategy) | options | no | — | drives the corresponding port/behaviour |
  | `options` (Guardrail options) | object | no | — | drives the corresponding port/behaviour |
  | `modelAdapter` (Model adapter) | object | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 8 test file(s) reference this kind; `tests/evals/core-agent-guardrail.eval.ts`, `tests/integration/mastra/MastraProcessorGuardrailRun.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/mastra/MastraAgentProcessors.test.ts`, `tests/unit/graph/mastra/MastraDefaultStepHandlers.test.ts`, `tests/unit/graph/mastra/MastraNodeOwnership.test.ts`, `tests/unit/graph/mastra/MastraOnlyKindLocalFailClosed.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/mastra/composites.ts`, `src/workflows/mastra/kind-fixtures.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Human in the loop — `core.agent.hitl`

- **Category / family:** Agent · labels: agent, ai, hitl, suspend
- **Description:** Suspends the workflow until a user supplies the requested input, then resumes through the mastra resume path.
- **Engine availability:** local: **no** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Mastra-owned kind (needs a Mastra runtime); local engine fails closed.
- **Services / collaborators:** Mastra runtime (`@mastra/core`) via `MastraGraphExecutionBackend`; MastraHitlStepHandler (native suspend/resume); GraphNodeCredentials resolver (engine credential service when credentials are configured)
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - string: `message`, `prompt`
- **Output ports:** `approved` (object), `rejected` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | yes | — | drives the corresponding port/behaviour |
  | `message` (Message) | string | no | — | Human-facing message shown while suspended |
  | `prompt` (Prompt) | string | no | — | drives the corresponding port/behaviour |
  | `resumeSchema` (Resume schema) | object | yes | — | Shape of the user input, declared via the model builder |

- **Test coverage:** 6 test file(s) reference this kind; `tests/evals/core-agent-hitl.eval.ts`, `tests/integration/mastra/MastraHitlRun.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/mastra/MastraNodeOwnership.test.ts`, `tests/unit/graph/mastra/MastraOnlyKindLocalFailClosed.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/mastra/composites.ts`, `src/workflows/mastra/kind-fixtures.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### MCP Server Trigger — `core.agent.trigger.mcp`

- **Category / family:** Agent · labels: agent, ai, trigger, mcp, server
- **Description:** Exposes the enclosing workflow as an MCP server through the host-supplied mastra MCP server surface.
- **Engine availability:** local: **no** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Mastra-owned kind (needs a Mastra runtime); local engine fails closed.
- **Services / collaborators:** Mastra runtime (`@mastra/core`) via `MastraGraphExecutionBackend`; MastraChannelTrigger / MastraMcpTrigger (host channel/MCP surface); GraphNodeCredentials resolver (engine credential service when credentials are configured)
- **Data input ports:** none
- **Port-replaceable config (configurable input ports):** 
  - string: `serverId`*, `title`, `instructions`
  - enum(http|stdio): `transport`
  - enum(hmac|token): `authMode`
  - object: `authCredentialRef`
  - number: `pendingCap`, `pendingTimeoutMs`
- **Output ports:** `resource` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `serverId` (Server id) | string | yes | — | Unique MCP server id exposed to clients |
  | `title` (Title) | string | no | — | drives the corresponding port/behaviour |
  | `instructions` (Instructions) | string | no | — | drives the corresponding port/behaviour |
  | `transport` (Transport) | options | no | — | drives the corresponding port/behaviour |
  | `authMode` (Delivery auth mode) | options | no | — | drives the corresponding port/behaviour |
  | `authCredentialRef` (Delivery credential reference) | object | no | — | drives the corresponding port/behaviour |
  | `pendingCap` (Pending delivery cap) | number | no | — | drives the corresponding port/behaviour |
  | `pendingTimeoutMs` (Pending delivery timeout (ms)) | number | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 6 test file(s) reference this kind; `tests/evals/core-agent-trigger-mcp.eval.ts`, `tests/integration/mastra/MastraMcpTriggerRun.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/mastra/MastraMcpDeliveryGuard.test.ts`, `tests/unit/graph/mastra/MastraOnlyKindLocalFailClosed.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/mastra/kind-fixtures.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Slack trigger — `core.agent.trigger.slack`

- **Category / family:** Agent · labels: agent, ai, trigger, channel, slack
- **Description:** Receives an inbound Slack conversation message and carries the thread binding so the reply lands in the same conversation.
- **Engine availability:** local: **no** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Mastra-owned kind (needs a Mastra runtime); local engine fails closed.
- **Services / collaborators:** Mastra runtime (`@mastra/core`) via `MastraGraphExecutionBackend`; MastraChannelTrigger / MastraMcpTrigger (host channel/MCP surface); GraphNodeCredentials resolver (engine credential service when credentials are configured)
- **Data input ports:** none
- **Port-replaceable config (configurable input ports):** none
- **Output ports:** `message` (object), `sessionId` (object), `userId` (object), `threadId` (object), `resource` (object)
- **Test coverage:** 7 test file(s) reference this kind; `tests/integration/mastra/MastraChannelDriverRun.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/mastra/MastraChannelStepHandlers.test.ts`, `tests/unit/graph/mastra/MastraNodeOwnership.test.ts`, `tests/unit/graph/mastra/MastraOnlyKindLocalFailClosed.test.ts`, `tests/unit/graph/nodes/ChannelTriggerNodes.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/mastra/composites.ts`, `src/workflows/mastra/kind-fixtures.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Discord trigger — `core.agent.trigger.discord`

- **Category / family:** Agent · labels: agent, ai, trigger, channel, discord
- **Description:** Receives an inbound Discord conversation message and carries the thread binding so the reply lands in the same conversation.
- **Engine availability:** local: **no** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Mastra-owned kind (needs a Mastra runtime); local engine fails closed.
- **Services / collaborators:** Mastra runtime (`@mastra/core`) via `MastraGraphExecutionBackend`; MastraChannelTrigger / MastraMcpTrigger (host channel/MCP surface); GraphNodeCredentials resolver (engine credential service when credentials are configured)
- **Data input ports:** none
- **Port-replaceable config (configurable input ports):** none
- **Output ports:** `message` (object), `sessionId` (object), `userId` (object), `threadId` (object), `resource` (object)
- **Test coverage:** 6 test file(s) reference this kind; `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/mastra/MastraChannelStepHandlers.test.ts`, `tests/unit/graph/mastra/MastraNodeOwnership.test.ts`, `tests/unit/graph/mastra/MastraOnlyKindLocalFailClosed.test.ts`, `tests/unit/graph/nodes/ChannelTriggerNodes.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/mastra/kind-fixtures.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Telegram trigger — `core.agent.trigger.telegram`

- **Category / family:** Agent · labels: agent, ai, trigger, channel, telegram
- **Description:** Receives an inbound Telegram conversation message and carries the thread binding so the reply lands in the same conversation.
- **Engine availability:** local: **no** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Mastra-owned kind (needs a Mastra runtime); local engine fails closed.
- **Services / collaborators:** Mastra runtime (`@mastra/core`) via `MastraGraphExecutionBackend`; MastraChannelTrigger / MastraMcpTrigger (host channel/MCP surface); GraphNodeCredentials resolver (engine credential service when credentials are configured)
- **Data input ports:** none
- **Port-replaceable config (configurable input ports):** none
- **Output ports:** `message` (object), `sessionId` (object), `userId` (object), `threadId` (object), `resource` (object)
- **Test coverage:** 6 test file(s) reference this kind; `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/mastra/MastraChannelStepHandlers.test.ts`, `tests/unit/graph/mastra/MastraNodeOwnership.test.ts`, `tests/unit/graph/mastra/MastraOnlyKindLocalFailClosed.test.ts`, `tests/unit/graph/nodes/ChannelTriggerNodes.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/mastra/kind-fixtures.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Teams trigger — `core.agent.trigger.teams`

- **Category / family:** Agent · labels: agent, ai, trigger, channel, teams
- **Description:** Receives an inbound Teams conversation message and carries the thread binding so the reply lands in the same conversation.
- **Engine availability:** local: **no** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Mastra-owned kind (needs a Mastra runtime); local engine fails closed.
- **Services / collaborators:** Mastra runtime (`@mastra/core`) via `MastraGraphExecutionBackend`; MastraChannelTrigger / MastraMcpTrigger (host channel/MCP surface); GraphNodeCredentials resolver (engine credential service when credentials are configured)
- **Data input ports:** none
- **Port-replaceable config (configurable input ports):** none
- **Output ports:** `message` (object), `sessionId` (object), `userId` (object), `threadId` (object), `resource` (object)
- **Test coverage:** 6 test file(s) reference this kind; `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/mastra/MastraChannelStepHandlers.test.ts`, `tests/unit/graph/mastra/MastraNodeOwnership.test.ts`, `tests/unit/graph/mastra/MastraOnlyKindLocalFailClosed.test.ts`, `tests/unit/graph/nodes/ChannelTriggerNodes.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/mastra/kind-fixtures.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Slack response — `core.agent.response.slack`

- **Category / family:** Agent · labels: agent, ai, response, channel, slack
- **Description:** Posts the agent's reply back to the Slack conversation the trigger received it from.
- **Engine availability:** local: **no** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Mastra-owned kind (needs a Mastra runtime); local engine fails closed.
- **Services / collaborators:** Mastra runtime (`@mastra/core`) via `MastraGraphExecutionBackend`; MastraChannelResponse (host channel delivery surface); GraphNodeCredentials resolver (engine credential service when credentials are configured)
- **Data input ports:** `response` (string)
- **Port-replaceable config (configurable input ports):** 
  - string: `threadId`
- **Output ports:** `resource` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `response` (Reply) | string | yes | — | drives the corresponding port/behaviour |
  | `threadId` (Thread) | string | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 6 test file(s) reference this kind; `tests/integration/mastra/MastraChannelDriverRun.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/mastra/MastraChannelStepHandlers.test.ts`, `tests/unit/graph/mastra/MastraOnlyKindLocalFailClosed.test.ts`, `tests/unit/graph/nodes/ChannelResponseNodes.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/mastra/composites.ts`, `src/workflows/mastra/kind-fixtures.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Discord response — `core.agent.response.discord`

- **Category / family:** Agent · labels: agent, ai, response, channel, discord
- **Description:** Posts the agent's reply back to the Discord conversation the trigger received it from.
- **Engine availability:** local: **no** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Mastra-owned kind (needs a Mastra runtime); local engine fails closed.
- **Services / collaborators:** Mastra runtime (`@mastra/core`) via `MastraGraphExecutionBackend`; MastraChannelResponse (host channel delivery surface); GraphNodeCredentials resolver (engine credential service when credentials are configured)
- **Data input ports:** `response` (string)
- **Port-replaceable config (configurable input ports):** 
  - string: `threadId`
- **Output ports:** `resource` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `response` (Reply) | string | yes | — | drives the corresponding port/behaviour |
  | `threadId` (Thread) | string | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 5 test file(s) reference this kind; `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/mastra/MastraChannelStepHandlers.test.ts`, `tests/unit/graph/mastra/MastraOnlyKindLocalFailClosed.test.ts`, `tests/unit/graph/nodes/ChannelResponseNodes.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/mastra/kind-fixtures.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Telegram response — `core.agent.response.telegram`

- **Category / family:** Agent · labels: agent, ai, response, channel, telegram
- **Description:** Posts the agent's reply back to the Telegram conversation the trigger received it from.
- **Engine availability:** local: **no** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Mastra-owned kind (needs a Mastra runtime); local engine fails closed.
- **Services / collaborators:** Mastra runtime (`@mastra/core`) via `MastraGraphExecutionBackend`; MastraChannelResponse (host channel delivery surface); GraphNodeCredentials resolver (engine credential service when credentials are configured)
- **Data input ports:** `response` (string)
- **Port-replaceable config (configurable input ports):** 
  - string: `threadId`
- **Output ports:** `resource` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `response` (Reply) | string | yes | — | drives the corresponding port/behaviour |
  | `threadId` (Thread) | string | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 5 test file(s) reference this kind; `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/mastra/MastraChannelStepHandlers.test.ts`, `tests/unit/graph/mastra/MastraOnlyKindLocalFailClosed.test.ts`, `tests/unit/graph/nodes/ChannelResponseNodes.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/mastra/kind-fixtures.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Teams response — `core.agent.response.teams`

- **Category / family:** Agent · labels: agent, ai, response, channel, teams
- **Description:** Posts the agent's reply back to the Teams conversation the trigger received it from.
- **Engine availability:** local: **no** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Mastra-owned kind (needs a Mastra runtime); local engine fails closed.
- **Services / collaborators:** Mastra runtime (`@mastra/core`) via `MastraGraphExecutionBackend`; MastraChannelResponse (host channel delivery surface); GraphNodeCredentials resolver (engine credential service when credentials are configured)
- **Data input ports:** `response` (string)
- **Port-replaceable config (configurable input ports):** 
  - string: `threadId`
- **Output ports:** `resource` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `response` (Reply) | string | yes | — | drives the corresponding port/behaviour |
  | `threadId` (Thread) | string | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 5 test file(s) reference this kind; `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/mastra/MastraChannelStepHandlers.test.ts`, `tests/unit/graph/mastra/MastraOnlyKindLocalFailClosed.test.ts`, `tests/unit/graph/nodes/ChannelResponseNodes.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/mastra/kind-fixtures.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Voice — `core.agent.voice`

- **Category / family:** Agent · labels: agent, ai, voice, speech
- **Description:** Resolves the mastra voice surface for the configured voice through the host-supplied voice factory.
- **Engine availability:** local: **no** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Mastra-owned kind (needs a Mastra runtime); local engine fails closed.
- **Services / collaborators:** Mastra runtime (`@mastra/core`) via `MastraGraphExecutionBackend`; MastraVoiceStepHandler (host voice factory); GraphNodeCredentials resolver (engine credential service when credentials are configured)
- **Data input ports:** `text` (object)
- **Port-replaceable config (configurable input ports):** 
  - string: `speaker`
  - object: `speechModel`, `listeningModel`
- **Output ports:** `resource` (object), `audio` (object), `transcript` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `speaker` (Speaker) | string | no | — | drives the corresponding port/behaviour |
  | `speechModel` (Speech model) | object | no | — | drives the corresponding port/behaviour |
  | `listeningModel` (Listening model) | object | no | — | drives the corresponding port/behaviour |
  | `text` (text) | object | no | — | drives the corresponding port/behaviour |
  | `audio` (audio) | object | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 6 test file(s) reference this kind; `tests/integration/mastra/MastraVoiceDriverRun.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/mastra/MastraOnlyKindLocalFailClosed.test.ts`, `tests/unit/graph/mastra/MastraVoiceStepHandler.test.ts`, `tests/unit/graph/nodes/AgentVoiceNode.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/mastra/composites.ts`, `src/workflows/mastra/kind-fixtures.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.



<!-- ===== 03-n8n-parity.md ===== -->

# 03 — n8n Parity Analysis (as-graph vs local upstream)

> Upstream audited read-only at `as-graph/n8n` HEAD `5a1e51eac` (`n8n@2.48.0-405-g5a1e51eac`). Decaf side pinned at `as-graph` `d776999`. No n8n file was modified.

## 1. Method

- **n8n inventory:** scanned `packages/nodes-base/nodes/**/*.node.ts` (564 node files across 308 integration folders) and paired each with its `.node.json` category metadata. The separate `@n8n/n8n-nodes-langchain` AI package is **not present in this local checkout**, so n8n's LangChain/AI-agent nodes are not counted here; this understates n8n's AI surface and must be kept in mind when reading the AI row.
- **Decaf inventory:** runtime manifest dump of `GRAPH_BUILT_IN_NODE_MANIFESTS` (89) + `MASTRA_NODE_MANIFESTS` (39) = 128 kinds (`appendix-node-catalogue.md`).
- **Comparison unit:** node *family/functionality*, not one-to-one names. A decaf node may deliver several n8n nodes (e.g. `core.data.set` covers n8n Set and much of Edit Fields), and several n8n nodes have no decaf equivalent.

## 2. Scale

| Metric | n8n (local upstream) | as-graph |
|:--|--:|--:|
| Integration folders / node families | 308 | 128 kinds |
| Node files (incl. versions) | 564 | 128 kinds |
| Categories / families | 16 | 7 built-in families + Mastra Agent family |
| Credential types | 416 | via `@decaf-ts/integrations` credential services |
| Native AI agent family | separate package (absent locally) | 39 Mastra-owned kinds |
| Drivers | 1 (in-process node execution) | 3 seams: local interpreter, Mastra, Dagster (read/replay) |

The numeric gap is dominated by **long-tail SaaS integrations**, not by core workflow mechanics: decaf has roughly the same core-node vocabulary as n8n, plus a structured Mastra agent family, but a fraction of n8n's 200+ SaaS connectors.

## 3. Core-node parity matrix

"Covered" means a decaf kind delivers the same capability (possibly under another name); "Partial" means the core behaviour exists but a notable mode/option is missing; "Gap" means no decaf kind.

| n8n core capability | Decaf equivalent | Status | Notes |
|:--|:--|:--|:--|
| Manual Trigger | `core.trigger.manual` | Covered | |
| Schedule Trigger / Cron / Interval | `core.trigger.schedule` | Covered | Cron validated with Mastra's own `validateCron` on the Mastra driver |
| Webhook | `core.trigger.webhook` | Covered | |
| Form Trigger | `core.trigger.form` | Covered | |
| Chat Trigger | `core.trigger.chat` | Covered | |
| Execute Workflow Trigger / Workflow Trigger | `core.trigger.workflow`, `core.trigger.executeWorkflow` | Covered | |
| Error Trigger | `core.trigger.error` | Covered | |
| SSE Trigger | `core.trigger.sse` | Covered | |
| Postgres / Redis / RabbitMQ Trigger | `core.trigger.{postgres,redis,rabbitmq}` | Covered | |
| Local File Trigger | — | **Gap** | No filesystem-watch trigger |
| RSS Feed Trigger | — | **Gap** | |
| Execute Workflow | `core.flow.executeSubWorkflow` | Covered | Nested execution through the same engine with budgets |
| If | `core.flow.if` | Covered | Graphical **and** code conditions (host sandbox) |
| Switch | `core.flow.switch` | Covered | Dynamic case output ports |
| Merge | `core.data.merge` | Covered | Mode coverage differs from n8n's merge modes (see §5) |
| Split In Batches | — | **Gap** | Decaf has `core.loop.foreach` + `core.data.limit`, but no batch loop with a `done` branch |
| Wait / Timeout | `core.flow.delay` | Partial | Delay exists; n8n's Wait can also resume on webhook/date |
| No Operation / Sticky Note | — | **Gap (UI-only/nice-to-have)** | Boundary `value`/`result` and disabled nodes cover most flow needs; Sticky Note is an editor annotation |
| Stop and Error | — | **Gap** | `core.flow.errorBoundary` catches errors but there is no explicit "throw a workflow error" node |
| Code / Function / Function Item | `core.utility.code`, `core.utility.map` | Covered | Code is sandbox-evaluated host-side |
| Set / Edit Fields | `core.data.set` | Covered | |
| Item Lists | `core.data.itemLists` | Covered | |
| Split Out | `core.data.splitOut` | Covered | |
| Aggregate | `core.data.aggregate` | Covered | |
| Filter | `core.data.filter` | Covered | |
| Sort | `core.data.sort` | Covered | |
| Limit | `core.data.limit` | Covered | |
| Remove Duplicates | `core.data.removeDuplicates` | Covered | |
| Summarize | `core.data.summarize` | Covered | |
| Compare Datasets | `core.data.compareDatasets` | Covered | |
| Rename Keys | `core.data.renameKeys` | Covered | |
| Date & Time | `core.data.dateTime` | Covered | |
| Data table | `core.data.dataTable` | Covered | Decaf backs it with `GraphDataTableRepository` (cross-run store) |
| HTTP Request | `core.io.httpRequest` | Covered | SSRF-hardened (`http:`/`https:` only), redirect/size/time bounds, binary file response |
| Respond to Webhook | `core.io.respondToWebhook` | Covered | `GraphWebhookResponseRegistry` |
| Read/Write Files from Disk | `core.io.readWriteFile` | Covered | |
| Read Binary File(s) / Write Binary File | `core.io.{readBinaryFile,readBinaryFiles,writeBinaryFile}` | Covered | |
| Convert to File | `core.io.convertToFile` | Covered | |
| Extract from File | `core.io.extractFromFile` | Covered | |
| Read PDF | `core.io.readPDF` | Covered | Separate Jest VM-modules config |
| Spreadsheet File | `core.io.spreadsheetFile` | Covered | |
| HTML | `core.io.html` | Covered | |
| HTML Extract | `core.io.htmlExtract` | Covered | |
| Markdown | `core.io.markdown` | Covered | |
| XML | `core.io.xml` | Covered | Entity-expansion hardened |
| Compression (zip/gzip) | — | **Gap** | |
| Crypto | `core.devops.crypto` | Covered | |
| JWT | `core.devops.jwt` | Covered | |
| TOTP | — | **Gap** | |
| Execute Command | `core.devops.executeCommand` | Covered | |
| SSH / FTP | `core.devops.ftp` (SFTP over ssh2) | Partial | Generic SSH command not exposed as its own node |
| Git (local) | — | **Gap** | GitHub/GitLab API nodes exist; no local-repo Git node |
| GitHub / GitLab | `core.devops.github`, `core.devops.gitlab` | Covered | |
| GraphQL | `core.io.graphql` | Covered | |
| RSS Read | — | **Gap** | |
| iCalendar | — | **Gap** | |
| Debug Helper | `core.utility.log`, `core.flow.log` | Partial | Log nodes exist; no dedicated debug-output helper |
| Evaluation / Execution Data / n8n / n8n Trigger / Simulate / Track Time Saved / Background Color | — | **Gap / platform-specific** | Most are n8n-platform affordances or editor cosmetics |
| Send Email | `core.comms.emailSend` | Covered | |
| Email Trigger (IMAP) | — | **Gap** | No IMAP trigger |
| Slack / Discord / Telegram / Teams / Gmail / Outlook / WhatsApp | `core.comms.*` | Covered | Plus Mastra channel trigger/response nodes for the Mastra driver |

## 4. Category parity

| n8n category | n8n node files | Decaf coverage |
|:--|--:|:--|
| Development | 119 | Strong core (HTTP, Code, GraphQL, GitHub/GitLab, Jira, Execute Command) but a fraction of vendor-specific dev tools |
| Communication | 109 | Selected major channels + email; missing the long SaaS tail (Mailchimp, Twilio, SendGrid, Matrix, MQTT, Kafka, …) |
| Data & Storage | 62 | Postgres/MySQL/MSSQL/Redis/RabbitMQ/S3/AWS S3/GCS/Azure + Google Sheets/Excel/confluence; missing MongoDB, Elasticsearch, Snowflake, BigQuery, DynamoDB, Supabase, Airtable is covered, many others |
| Core Nodes | 74 | Near-complete; gaps listed in §3 (SplitInBatches, Compression, StopAndError, RSS, TOTP, SSH command, local Git, IMAP trigger) |
| Productivity | 51 | Largely missing (Notion, Monday, ClickUp, Trello, Asana, …) |
| Marketing | 54 | Largely missing (Mailchimp, ActiveCampaign, HubSpot, …) |
| Sales | 46 | Largely missing (Salesforce, Pipedrive, …) |
| Finance & Accounting | 16 | Largely missing (Stripe, QuickBooks, Xero, …) |
| Analytics | 13 | Missing (PostHog, Segment, Metabase, …) |
| Utility / Misc | 24 / 15 | Core utility covered by data/utility families |
| AI | 2 (+ absent LangChain package) | Decaf's 39-node Mastra agent family is **broader** than the local n8n inventory |
| HITL | 9 | Human approval node + Mastra HITL node; channel response nodes available |

## 5. Functionality-level gaps (where the Mastra driver sits behind n8n)

Ordered by workflow impact, not by raw node count.

1. **Long-tail integrations (dominant gap).** n8n ships hundreds of credentialed SaaS connectors; decaf ships a focused numeric set. This is a breadth problem, not an engine problem — each missing connector is an `@decaf-ts/integrations` service plus a thin node class.
2. **Batching loop (`Split In Batches`).** n8n's batch loop has `loop`/`done` outputs and is a workhorse for rate-limited APIs. Decaf's `foreach` iterates a list but does not expose a batched "process N then continue" branch. **Port plan:** add `core.loop.batches` (or a `batchSize`/`done` mode on `foreach`) translated natively on Mastra as a chunked loop with a terminal branch.
3. **Wait modes.** n8n Wait can pause until a time/date, a duration, or a webhook resume. Decaf `delay` covers duration; add `resumeOn: webhook|date` with the existing suspend/resume seam (Mastra exposes `resume?()`, local has snapshots).
4. **Merge modes.** Verify decaf's merge covers n8n's append/merge-by-key/merge-by-index/choose-branch/multiplex/combine modes; any missing mode is a data-family gap, not an engine gap.
5. **Explicit Stop/Error node.** Add `core.flow.stopAndError` that throws a typed `GraphExecutionError` (and maps to a FAILED terminal state on Mastra).
6. **Compression / archive IO.** Add `core.io.compression` over a small reusable integrations service (zip/tar/gzip) and stream it through the binary store.
7. **IMAP/email trigger.** Add `core.trigger.imap` once an integrations IMAP service exists; n8n's email automation depends on it.
8. **RSS/iCalendar/local-file triggers.** Small, self-contained integrations additions.
9. **TOTP, generic SSH, local Git.** Each is a thin devops node over an existing or small service.
10. **Node versioning / migration.** n8n versioned nodes carry per-version descriptions and migration paths. Decaf nodes are single-version; document upgrade happens at the document/model level (`decorated-workflow-upgrade`), not per node kind. This is a deliberate difference to validate, not necessarily to copy.

## 6. Where decaf leads n8n

- **Multi-driver seam with honest capabilities.** Local, Mastra and Dagster backends share one validation/planning/event envelope; the capability tables (`MASTRA_FEATURE_CAPABILITIES`, `DAGSTER_CAPABILITY_TABLE`) are exported and surfaced to the editor. n8n has one execution model.
- **Declarative/builder parity is normative.** Every editor option must be settable via `GraphWorkflowDocumentBuilder`/`GraphFlowBuilder` or the decoration API (handbook §3.8). n8n's node descriptions are not a first-class declarative authoring API in the same sense.
- **Structured agent family.** Agent, sub-agent, tool/selector, hook/tool-deny/delegation, skill/selector, sandbox, scorer/selector, memory/selector, embedding, vector store, retriever, chunking, rerank, RAG chains, structured output, information extractor, LangChain code, processors, guardrail, HITL, MCP and channel triggers/responses, voice — all expressed as decaf manifests over Mastra.
- **Canonical document + nine-stage gate.** Foreign-orchestrator correctness is provable before execution; the Dagster read-only adapter is a concrete demonstration.
- **Decaf-ts reuse.** Persistence, validation, model services, observability, blob/secrets and integrations are reused rather than reimplemented.

## 7. Port plan into the decaf rich ecosystem

For each missing family, the decaf path is the same three-layer recipe, reusing existing mechanisms before adding anything:

1. **Service layer (reusable):** add the provider client under `@decaf-ts/integrations/<family>/<provider>`, booted with explicit config, credentials resolved through the engine credential service. No provider SDK inside the node.
2. **Node layer (thin):** declare an `@node` class with `@input`/`@output` ports and a `@required`/`@option` config surface; implement `execute()` as request → service call → typed output. It automatically runs on the local and Mastra drivers through `MastraEngineNeutralStepHandlers`.
3. **Catalogue/fixture/test layer:** the runtime manifest updates automatically; add a fixture workflow, a unit node test, and a live integration test under `tests/integration/graph/nodes/<family>`. Wire the UI recipe in the graph editor.

Prioritised port list (impact × effort):

| Priority | Work | Layer |
|:--|:--|:--|
| P0 | `core.loop.batches` (SplitInBatches) with `done` branch | flow/loop + Mastra loop translation |
| P0 | Wait modes (`webhook`/`date`) using suspend/resume | flow utility |
| P0 | Verify/complete Merge modes | data |
| P1 | Stop/Error node | flow |
| P1 | Compression IO + IMAP trigger | integrations + io/trigger |
| P1 | TOTP, generic SSH, local Git | devops |
| P1 | Long-tail connectors, driven by customer demand (start with productivity: Notion, ClickUp, Trello; sales: Salesforce, HubSpot) | integrations + io |
| P2 | RSS, iCalendar, local-file triggers | integrations + trigger |
| P2 | n8n-style node versioning strategy (or an explicit decision to skip) | document/model upgrade |

## 8. Intentional skips (recommended to record as out-of-scope)

- n8n platform affordances with no cross-engine meaning: `n8n`, `n8n Trigger`, `Execution Data`, `Evaluation`, `Track Time Saved`, `Background Color`, `Sticky Note` (unless the editor wants an annotation node), `Simulate`/`Simulate Trigger`.
- n8n's per-node version migration machinery, if decaf keeps document-level upgrade as the migration story.
- Exhaustive SaaS breadth: treat connectors as demand-driven, not as a parity checkbox.

## 9. Approved port list (authoritative, 2026-12-05 amendment)

The user approved the port list below. “Approved” means **implement it** after the graph engine/node architecture is stable; it is not a report-only suggestion. n8n-style **node versioning** is explicitly **excluded for now** and tracked as backlog. The list is split into the core ports that close workflow-mechanics gaps and the connector breadth that is demand-driven.

### 9.1 Approved core/workflow ports

| # | Port | Decaf target | Why approved | Layer |
|:--|:--|:--|:--|:--|
| 1 | **Split In Batches** | `core.loop.batches` (or a `batchSize` + `done` mode on `core.loop.foreach`) with a terminal `done` branch | Workhorse for rate-limited APIs; the only structural core-loop gap. | flow/loop + Mastra loop translation |
| 2 | **Wait modes** | Extend `core.flow.delay` with `resumeOn: duration|date|webhook` using the existing suspend/resume seam (Mastra `resume?()`; local snapshots) | n8n Wait is a core workflow primitive; duration-only is a partial parity. | flow utility + engine resume |
| 3 | **Merge modes** | Verify/complete `core.data.merge` for append / merge-by-key / merge-by-index / choose-branch / multiplex / combine | Merge is core; mode coverage differs from n8n. | data |
| 4 | **Stop and Error** | `core.flow.stopAndError` that throws a typed GraphError and maps to a FAILED terminal state on every driver | Explicit failure is core; `errorBoundary` only catches. | flow + error model |
| 5 | **Compression (zip/gzip/tar)** | `core.io.compression` over a reusable `integrations/compression` service; stream through the binary store | Common file-IO primitive; no decaf equivalent. | integrations + io |
| 6 | **TOTP** | `core.devops.totp` over `@decaf-ts/crypto` (or a small integrations TOTP service) | Common auth automation; thin node. | devops + integrations |
| 7 | **Generic SSH** | `core.devops.ssh` command node over the existing `ssh2` dependency used by SFTP | SFTP exists; generic SSH command is missing. | devops |
| 8 | **IMAP email trigger** | `core.trigger.imap` over an integrations IMAP service | Email automation depends on it; n8n core trigger. | integrations + trigger |
| 9 | **RSS / iCalendar / local-file triggers** | `core.trigger.rss`, `core.trigger.ical`, `core.trigger.file` | Small, self-contained integration additions; completes trigger parity. | integrations + trigger |
| 10 | **Local Git** | `core.devops.git` over a local-repo service (clone/commit/push/pull) | GitHub/GitLab API nodes exist; a local Git node is missing. | integrations + devops |
| 11 | **Debug helper** | `core.utility.debug` (structured debug output, opt-in) or consolidate with the log nodes | Log nodes exist; a dedicated debug output is a small parity win. | utility |
| 12 | **Connector breadth (demand-driven)** | One `@decaf-ts/integrations/<family>/<provider>` service + thin node per provider; start with Notion, ClickUp, Trello (productivity) and Salesforce, HubSpot (sales) | The dominant gap is the long-tail SaaS catalogue; do not port everything blindly. | integrations + io |

### 9.2 Explicit backlog / excluded (not approved for this cycle)

| Item | Decision | Reason |
|:--|:--|:--|
| n8n-style node versioning (`typeVersion` per node, version descriptions, migration functions) | **Backlog.** Excluded for now. | Decaf migrates at the document/model level (`decorated-workflow-upgrade`); copying per-node versioning now would add surface without a consumer. Revisit with a concrete migration need. |
| Publish/draft lifecycle | **Backlog** (UI, same family as versioning). | The user explicitly asked to ignore it for now; the disabled control should be hidden until implemented. |
| n8n platform affordances with no cross-engine meaning (`n8n`, `n8n Trigger`, `Execution Data`, `Evaluation`, `Track Time Saved`, `Background Color`, `Simulate`) | **Out of scope.** | They are n8n-platform-specific; document the decision. |
| Sticky Note | **Optional / design-spec dependent.** | Editor annotation; not a workflow node. Only add if the design spec allows it. |
| Exhaustive SaaS breadth | **Demand-driven, not a parity checkbox.** | Treat connectors as customer-driven; keep the three-layer recipe. |

### 9.3 Port recipe (unchanged)

Every approved port uses the same three-layer recipe, reusing existing mechanisms before adding anything:

1. **Service layer (reusable):** add the provider client under `@decaf-ts/integrations/<family>/<provider>`, booted with explicit config, credentials resolved through the engine credential service. No provider SDK inside the node.
2. **Node layer (thin):** declare an `@node` class with `@input`/`@output` ports and a `@required`/`@option` config surface; implement `execute()` as request → service call → typed output. It automatically runs on the local and Mastra drivers through `MastraEngineNeutralStepHandlers` **once the step guarantee in `08-architecture-amendments.md` §3 is in place**.
3. **Catalogue/fixture/test layer:** the runtime manifest updates automatically; add a fixture workflow, a unit node test, a live integration test under `tests/integration/graph/nodes/<family>`, a Storybook story (see `07-storybook-coverage.md`), and the UI recipe.


<!-- ===== 04-ui-analysis.md ===== -->

# 04 — UI Analysis: n8n editor vs decaf for-angular workflow UI

> n8n UI audited from `as-graph/n8n/packages/frontend/editor-ui/src` (read-only). Decaf UI audited from `for-angular` HEAD `30a6187` (`src/diagrams/components/graph/**`). Screenshots in `assets/` are actual captures from the running fo-angular graph screen taken during this audit (see `README.md` evidence map). The agent rendering this report cannot re-inspect image pixels; UI claims below are grounded in the component templates/logic cited, and the screenshots are provided as the reviewer's visual evidence.

The decaf editor is **document-native**: the canonical `GraphWorkflowDocument` is the state, the canvas is a projection, and every gesture becomes a document command (handbook `08-frontend-engines.md` §3.8). This is the single biggest architectural difference from n8n, whose editor state is a Pinia `workflow` store plus a Vue Flow canvas.

## 1. Surface-by-surface comparison

### 1.1 Top bar / header

| Capability | n8n | decaf for-angular | Assessment |
|:--|:--|:--|:--|
| Workflow identity / breadcrumb | Project + workflow name, editable | `graph-headerbar` project chip + editable workflow name (`startEditingName`/`saveWorkflowName`) | Parity |
| Tabs | Editor / Executions / Evaluations (and more in newer n8n) | `Editor` / `Executions` / `Evaluations` tabs (`graph-headerbar.component.html:101-125`) | Parity |
| Save | `workflow-save-button`, Save/Saved, dirty state | `graph-toolbar` Save + autosave toggle, spinner on save | Parity |
| Publish / draft | Draft/Publish actions with publish modal, change detection, restricted-space messaging (`WorkflowHeaderDraftPublishActions.vue`) | Publish button present but **disabled**; `Publish options` disabled | **Backlog** — user decision: ignore publish/draft for now; hide the dead control until implemented |
| Version history | Version history action | Version-history icon button (`aria-label="Version history"`) | Present; depth limited by `GRAPH_HISTORY_LIMIT` |
| Share / duplicate / settings | Actions dropdown (`ActionsDropdownMenu.vue`) | Workflow actions menu (`aria-label="Workflow actions"`) with actions list | Partial; verify action set |
| Tags | Tag pills, add/remove | Tag pills with add/remove (`graph-headerbar`) | Parity |
| Execute | Primary Run/Execute button driven by trigger (`CanvasRunWorkflowButton.vue`) | `Start` button in toolbar, gated on validity + runnable (`graph-toolbar`) | Parity; decaf adds an explicit `Invalid (n)` badge |
| Stop | Stop button while running | `Cancel` button while running | Parity |
| Import / export | Import from file/URL, export/download | Not observed in graph editor templates | **Gap** |

### 1.2 Canvas controls

| Control | n8n | decaf |
|:--|:--|:--|
| Zoom in / out | `CanvasControlButtons.vue` zoom-in/out | Fit to canvas in toolbar (no explicit +/- buttons observed) |
| Zoom to fit | `zoom-to-fit` (shortcut `1`) | Canvas-level fit |
| Zoom mode (experimental NDV) | `toggle-zoom-mode` | Node inspection split view instead |
| Tidy up | `tidy-up` (broom icon) | `Arrange` (auto-arrange graph) |
| Expand/collapse all nodes | `expandAllNodes` / `collapseAllNodes` | Not observed |
| Undo / redo | Keyboard + history store | Undo/Redo buttons in toolbar (`Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z`) |
| Add node | Floating `+` / node creator panel | `graph-renderer__palette-btn` opens palette popup with search |
| Autosave | Header save state | Explicit Auto-Save toggle + Save |

### 1.3 Node creation palette

| Aspect | n8n | decaf |
|:--|:--|:--|
| Trigger | `+` button, tab / keyboard, node creator panel | Palette button in `graph-renderer` |
| Search | Full-text, categorized, keyboard navigation | `Search nodes` input with clear button, empty/loading/degraded/failed states, retry button |
| Catalog source | n8n node types API | Backend `GraphNodeManifest[]` (runtime manifests) + offline fixtures |
| Categorization | Trigger / Actions / AI / etc. | Manifest `display.category` (Boundary, Data, IO, Flow Control, Loop, Storage, Trigger, Comms, DevOps, Utility, Agent) |
| Drag-to-add | Yes | Palette item adds via `node.add` command |
| Failure handling | Toast | Explicit status states: loading, degraded, failed + retry, empty, search-empty |

Decaf's palette is more defensive (explicit degraded/failed states, retry) and manifest-driven; n8n's is richer in discovery affordances (recommended nodes, categories, AI suggestions).

### 1.4 Node detail / editing

| Aspect | n8n (NDV) | decaf |
|:--|:--|:--|
| Detail surface | Full-screen NDV with Parameters / Settings / Docs / Output tabs, input/output panes | `graph-node-edit-modal` (ion-modal) with sections for condition, input ports, parameters; separate `graph-node-inspection` split view for run inputs/outputs |
| Parameters | Rich typed inputs, expressions (`fx`), credential pickers, resource locators | `graph-port-field` + `fieldConfigs()` typed renderers, code editor for code nodes, `ion-input`/`ion-textarea`/`ion-checkbox` |
| Port-vs-value editing | NDV fields with expression toggle | Explicit delegate-to-port model: `inputPorts()` vs `parameterFields()` |
| Conditional editors | If/Switch condition UI | `graph-condition-editor` + `graph-switch-edit-modal` |
| Code editing | CodeMirror/floating code editor, expression preview | `graph-code-editor-host` (feature host), code validation warnings/errors shown inline |
| Run data | Input/Output panes with JSON/table/schema modes, pin, search, pagination, AI view | `graph-node-inspection` split panes with run inputs/outputs, nested body expansion, validation issues; `graph-io-viewer` |
| Node docs | Contextual docs link | Not observed |
| Execute single node | `execute-node-button` on node toolbar | Run is workflow-level; per-node execution not observed |
| Disable node | `disable-node-button` | Disabled-node semantics exist in engine; editor toggle not observed in templates |
| Delete / focus / add-to-AI / add-to-chat | Node toolbar overflow menu | Context actions not observed at parity |

**Assessment:** decaf models configuration more explicitly (data input ports vs configurable ports vs parameters) and exposes run inspection well, but n8n's NDV is materially richer in daily-use affordances: per-node execution, disable toggle, expression/`fx` UX, AI/chat handoff, docs integration, and multi-mode run data viewers.

### 1.5 Execution / runs / logs

| Capability | n8n | decaf |
|:--|:--|:--|
| Run trigger | Execute Workflow (trigger-aware), test workflow, execute step | `Start` (workflow-level) |
| Live execution view | Canvas node/edge state animation, per-node run data | Canvas node/edge state via `GraphRunStateStore`; `graph-node-inspection` run panes |
| Logs | Execution logs panel (`features/execution/logs`) with filters, node scoping | `graph-logs-widget` dock: level filter, clear, dismiss, open run log, lifecycle + entries with node id |
| Executions list | Executions view with status, time, retry, delete, filters | `Executions` tab (`home` tabs); screenshot `11-decaf-workflow-list.png` / `12-decaf-executions.png` |
| Run detail | Execution detail with per-node data, retry from failed node | `graph-run-log` + inspection; retry-from-node not observed |
| Cancel | Stop button | `Cancel` |
| Error surfacing | Node error states, error workflow | `runFailed()` banner, node/edge failed states, validation issues panel |
| Streaming | Push connection (WebSocket) | SSE replay-from-sequence + polling fallback (`GraphRunEventClient`) |

### 1.6 Other panels

| Panel | n8n | decaf |
|:--|:--|:--|
| Workflow inputs | Input panel / trigger panel | Collapsible workflow-inputs panel (`inputsPanelCollapsed`) with per-field errors and "Place on canvas" |
| Workflow outputs | Output panel | Collapsible outputs panel with file view/download links |
| Info / metadata | Workflow settings modal | Not observed; graph meta shown in inspection |
| Engine picker | n/a (single engine) | `graph-engine-workflow-picker`: engine selector when >1 engine, per-engine workflow list, capability failures |
| Chat/assistant | AI assistant, chat hub, agent builder | `graph/chat` component (present); depth to verify |
| Sidebar | Main sidebar, projects, templates, credentials | `sidebar-menu` with add/command palette/toggle + primary/secondary items |
| Templates | Templates library | Not observed |

## 2. Detailed walkthrough of the decaf UI (as implemented)

1. **Open a workflow** → `graph-engine-workflow-picker` lists workflows per engine (`GET /graph/engines/:engineId/workflows`); select loads the canonical document.
2. **Canvas** → `graph-renderer` projects the document; palette + `graphFloatingControls` (toolbar) are projected.
3. **Add a node** → palette popup (`Search nodes`) filtered by manifest name/labels; click adds a node instance via a document command.
4. **Edit a node** → open `graph-node-edit-modal`; condition nodes get `graph-condition-editor`; switch nodes get `graph-switch-edit-modal`; code nodes get the code editor host. Each field is a `graph-port-field` bound to a port or parameter.
5. **Configure workflow inputs** → inputs panel; literal values and "Place on canvas" value nodes.
6. **Validate** → engine validity projection drives the `Invalid (n)` badge and disables `Start`; issues list is rendered with paths.
7. **Run** → `Start` opens a run (`POST /graph/runs`), subscribes to SSE (`/graph/runs/:id/events`), folds events into node/edge state.
8. **Inspect** → click a node → `graph-node-inspection` split view shows run inputs/outputs and nested loop-body nodes; `graph-logs-widget` shows the run log dock.
9. **Back to edit** → `Edit` button when a run exists and none is running.
10. **Save/autosave** → Save + Auto-Save toggle in the toolbar; invalid graphs are not autosaved (per handbook rule).

## 3. Screenshot evidence map

| File | Surface captured |
|:--|:--|
| `assets/01-decaf-graph-canvas.png` | Graph canvas with nodes/edges |
| `assets/02-decaf-node-palette.png` | Node palette popup |
| `assets/03-decaf-node-palette-search-http.png` | Palette search filtered to HTTP |
| `assets/04-decaf-node-edit-modal.png` | Node edit modal (ports/parameters) |
| `assets/05-decaf-workflow-run.png` | Workflow run state on canvas |
| `assets/06-decaf-run-log.png` | Run log dock |
| `assets/07-decaf-workflow-list.png` | Workflow list |
| `assets/08-decaf-executions-list.png` | Executions list |
| `assets/09-decaf-node-inspection-after-run.png` | Node inspection split view with run data |
| `assets/10-decaf-graph-dark.png` | Dark-theme canvas |
| `assets/11-decaf-workflow-list.png` | Workflow list (repeat capture) |
| `assets/12-decaf-executions.png` | Executions view |

n8n screenshots **were captured in the amendment** by booting Docker `n8nio/n8n:2.48.0`; see `09-ui-expert-review.md` §1 and `assets/n8n/`. The original source-derived claims above remain valid, and the booted UI confirmed the header, trigger/action picker, node search, node config, workflow menu, executions, templates and command palette. One correction: **Publish was present but disabled on an unsaved workflow**, so publish/draft is evidenced by source + the header control, not by a completed publish.

## 4. Gap summary and recommendations

**High-impact UI gaps (recommended):**
1. **Publish/draft lifecycle** — decaf's Publish is disabled; either implement (versioned publish + active toggle) or remove the affordance to avoid a dead control.
2. **Per-node execution ("Test step")** — n8n's most-used debugging affordance; requires a run API that can execute a single node/subgraph with upstream data.
3. **Node disable toggle** — the engine already supports disabled-node semantics; surface it in the editor.
4. **Expression/`fx` UX** — decaf supports expression bindings in the document, but the editor's field UX should expose the graphical|code toggle consistently (handbook §3.8 flags this as a known gap for if/loop editors).
5. **Run-data viewer modes** — JSON/table/schema, search, pin, pagination parity for the inspection pane.
6. **Import/export and templates** — needed for migration from n8n and for onboarding.
7. **Expand/collapse all nodes, explicit zoom +/-** — small canvas parity items.

**Decaf strengths to preserve:**
- Manifest-driven palette with honest degraded/failed/empty states and retry.
- Engine picker with capability failures surfaced (multi-driver honesty n8n cannot express).
- Explicit data-port vs configurable-port vs parameter editing model.
- SSE replay-from-sequence with polling fallback.
- Validity-gated Start with structured issue badges and paths.

**Process recommendation:** adopt an "editor option ⇒ declarative counterpart" checklist (already normative in handbook §3.8) as the gate for every new UI control, so the decaf lead in declarative authoring is not eroded by UI-only features.


## 5. Booted n8n validation (2026-12-05 amendment)

The original analysis was source-derived because n8n was not booted. For the amendment, n8n `2.48.0` was booted from the official Docker image, an owner was created through the real setup flow, and the editor was exercised. The full evidence map, screenshots, expert opinion, minimalism directions and the designer proposal are in **`09-ui-expert-review.md`**.

What the booted UI confirmed:

- **Trigger-first creation** is the dominant UX pattern: “What triggers this workflow?” followed by “What happens next?” groups (AI / app / data transformation / flow / core / human review) and “Add another trigger”.
- **Search is first-class**: a `Search nodes...` field with full-text matching and keyboard navigation.
- **The node config is a full-height NDV** (Parameters/Settings/Docs/Output), not a small modal; the expression toggle and per-node actions are in the node surface.
- **The workflow menu** contains Rename, description/tags, Favorite, Duplicate, **Export JSON**, **Import**, Push to git, **Version history**, Settings, Archive. This is the concrete parity target for decaf’s workflow actions menu.
- **Templates, command palette and global executions** are top-level surfaces.
- **Publish was present but disabled** on an unsaved workflow; the publish/draft lifecycle remains a backlog item per the user’s decision.

## 6. UI decision (authoritative)

- **Publish/draft = backlog** (same family as n8n-style versioning). Hide the disabled control until it is implemented.
- **All other UI gaps = must-implement**: per-node Test, Disable, expression/`fx`, run-data modes, import/export, templates, expand/collapse, zoom, full-height inspector, command palette, run-from-node/retry, pin/unpin, sticky note (if the design spec allows).
- Every new control must pass the **editor option ⇒ declarative counterpart** gate in handbook §3.8; the checklist is in `09-ui-expert-review.md` §5 and must be copied into the skills/technical docs.


<!-- ===== 05-mastra-wrappers.md ===== -->

# 05 — Mastra Abstractions: decaf Wrappers and Equivalents

> Goal stated by the task: "fully decaf, but also wrap ALL Mastra functionality in decaf APIs and use it to recreate n8n." This section inventories the Mastra abstractions in `@mastra/core@1.83.0` (plus peer packages `@mastra/memory`, `@mastra/langfuse`, `@mastra/libsql`, `@mastra/pg`, `@mastra/observability`), maps each to the decaf surface that already exists, and flags what still needs a wrapper.

Status legend: **Wrapped** = a decaf module exposes the abstraction through decaf APIs today; **Partial** = wrapped for a subset or only via a host callback/extension point; **Missing** = no decaf wrapper yet.

## 1. Wrapper inventory (existing)

| Mastra abstraction | decaf wrapper / surface | Status | Notes |
|:--|:--|:--|:--|
| `Agent` | `MastraAgentStepHandler`, `core.agent` (`AgentNode`), `MastraAgentBuilder`, `MastraAgentZones` | Wrapped | Model, tools, hooks, skills, memory, processors, scorers, sub-agents, workspace zones |
| `Agent` sub-agents | `core.agent.subAgent` (`SubAgentNode`), `MastraAgentZones` | Wrapped | Leaf agents wired under a parent |
| `Tool` | `core.agent.tool` (`AgentToolNode`), `MastraToolBuilder`, `@tool` decorator (`MastraToolDecorator`) | Wrapped | Service methods become Mastra tools |
| Tool selector | `core.agent.toolSelector` | Wrapped | |
| Hooks | `core.agent.hook`, `core.agent.toolDeny`, `core.agent.delegationHook` | Wrapped | Before/after tool hooks; deny short-circuits |
| `Skill` / skill selector | `core.agent.skill`, `core.agent.skillSelector` | Wrapped | |
| `Sandbox` / `Workspace` | `core.agent.sandbox` (`AgentSandboxNode`); workspace zone resolved by host `resolveWorkspace` | **Partial** | See §2 — no first-class decaf Workspace model/service |
| `Scorer` / selector | `core.agent.scorer`, `core.agent.scorerSelector`, `MastraEvalModels` | Wrapped | |
| `Memory` | `core.agent.memory`, `core.agent.memorySelector`, `MastraMemory` | Wrapped | Storage matrix: in-memory/libsql/pg native; others host-bound |
| `Embedding` | `core.agent.embedding` | Wrapped | Model carried as agent config |
| `VectorStore` | `core.agent.vectorStore`, `MastraVectorStore`, `MastraAgeVectorDriver` | Wrapped | In-memory + pgvector/redis/upstash/qdrant/pinecone/supabase/mongodb/libsql/chroma + AGE |
| `Retriever` | `core.agent.retriever` | Wrapped | |
| Chunking | `core.agent.chunking` | Wrapped | |
| Rerank | `core.agent.rerank` | Wrapped | |
| RAG chains | `core.agent.chain.{qa,basic,summarization}`, `MastraRagStepHandlers` | Wrapped | Compile to Mastra workflow steps |
| Structured output parser | `core.agent.structuredOutputParser`, `MastraStructuredOutput` | Wrapped | |
| Information extractor | `core.agent.informationExtractor` | Wrapped | |
| LangChain code | `core.agent.langchainCode` | Wrapped | |
| Input processors | `core.agent.inputProcessor`, `MastraAgentProcessors` | Wrapped | Token cost / model selection variants |
| Output processors | `core.agent.outputProcessor`, `MastraAgentProcessors` | Wrapped | Batch parts, history compat, refusal/prefill/stream/file handlers |
| Guardrail | `core.agent.guardrail` | Wrapped | Tripwire → FAILED |
| HITL | `core.agent.hitl`, `MastraHitlStepHandler` | Wrapped | Native suspend/resume |
| `MCP server` | `core.agent.trigger.mcp`, `MastraMcpTrigger` | Wrapped (extension point) | Host-supplied MCP server surface |
| `Channels` | `core.agent.trigger.{slack,discord,telegram,teams}`, `core.agent.response.*`, `MastraChannelTrigger`, `MastraChannelResponse` | Wrapped (extension point) | Host-supplied channel adapters |
| `Voice` / TTS | `core.agent.voice`, `MastraVoiceStepHandler` | Wrapped (extension point) | Host-supplied voice factory |
| `Workflow` | `MastraWorkflowCompiler`, `MastraGraphExecutionBackend`, `MastraWorkflowManager` | Wrapped | Compile, execute, manage; `serializedStepGraph` |
| `Storage` | `MastraStorageWiring`, `MastraPersistence`, `MastraMetricsAdapter` | Wrapped | Layered routing with fail-closed durability |
| `Observability` | `MastraObservability`, `MastraMetricsGateway`, `MastraEventBridge` | Wrapped | Langfuse default + OUR-node exporter |
| `Memory` storage providers | `MastraMemory` provider matrix | Wrapped/Partial | Unbound providers fail closed |
| `Scorers`/evals | `MastraEvalModels`, scorer nodes | Wrapped | Read-only models |
| Schedules | `MastraScheduleTrigger` | Wrapped | Cron validated by Mastra |
| Predicates | `MastraConditionBridge`, condition evaluator | Partial | Graph conditions bridged; not a general predicate DSL |
| `LLM` / model router | `MastraAgentModelAdapter` | Wrapped | |
| `Stream` | `MastraEventBridge` | Wrapped | Mastra `fullStream` → facade events |
| Processor provider / tool provider | `MastraToolConfig`, `MastraAgentProcessors` | Partial | JSON-safe variants only |
| `Auth` | engine auth + `@decaf-ts/integrations/nest` Keycloak | Partial | Not Mastra auth |

## 2. The call-out abstractions that still need decaf wrappers

### 2.1 Workspace (explicitly named in the task) — needs a first-class wrapper
Today the agent exposes a `workspace` `@connection` port (`src/mastra/nodes/agent/node.ts:318`) typed `unknown`, and `MastraAgentZones` builds it only through a host callback `resolveWorkspace(wiring)` (`src/mastra/MastraAgentZones.ts:458`). The `core.agent.sandbox` node supplies sandbox config, but there is **no decaf `Workspace` model, service, or node** and no decaf API contract for what a workspace is.

**Recommendation:** add `@decaf-ts/as-graph`'s `GraphWorkspace` contract + a `MastraWorkspaceService` that wraps Mastra's `Workspace`/`LocalSandbox` with:
- a decaf model (`GraphWorkspaceModel`) persisted through the existing adapter/repository pattern;
- a `workspace` node kind (`core.agent.workspace`) so a workspace is authored on the canvas like any other node, rather than host-wired;
- zone resolution `resolveWorkspace` defaulting to this service;
- typed connection metadata replacing `workspace!: unknown`.

This makes "workspace" fully decaf and removes the last `unknown` zone on the agent node.

### 2.2 A2A (agent-to-agent protocol)
`@mastra/core/a2a` is not wrapped. If decaf agents should interoperate with external A2A agents, add `core.agent.a2a` + a reusable integrations A2A client. **Missing.**

### 2.3 Knowledge bases
`@mastra/core/knowledge` is not wrapped. RAG nodes cover vector retrieval, but a "knowledge base" (documents + chunking + embedding + store lifecycle) is a higher-level abstraction. Add a `GraphKnowledgeBase` model/service in integrations and a `core.agent.knowledge` node. **Missing.**

### 2.4 Datasets / evals datasets
`@mastra/core/datasets` and eval datasets are not wrapped; only read-only eval models exist (`MastraEvalModels`). If decaf wants first-class evaluation runs, add dataset models + a run service. **Partial/Missing.**

### 2.5 Background tasks, notifications, signals, classifier, relevance, browser, deployer, harness, loop, editor
These `@mastra/core` subpaths have no decaf wrapper:
- `background-tasks` — long-running task orchestration; **Missing** (decaf has its own `core/tasks` engine — prefer reusing it and exposing a Mastra adapter).
- `notifications` — **Missing**.
- `signals` — **Missing**.
- `classifier` / `relevance` — **Missing** (could be nodes over a model).
- `browser` — **Missing** (candidate for a reusable integrations browser service + `core.io.browser` node).
- `deployer` — **Missing**; decaf deployment is out of the engine's scope.
- `harness`, `loop`, `editor`, `agent-builder/ee` — **Missing/Partial** (`MastraAgentBuilder`/`MastraToolBuilder` cover the builder part).
- `cache` — only the persistence cache ledger exists (`MastraPersistence`); no general decaf cache abstraction over Mastra cache.

### 2.6 Memory semantics beyond provider selection
`MastraMemory` wraps provider selection well, but decaf has no first-class **thread / working-memory / semantic-recall** document model. A reviewer cannot author "this agent remembers thread X with working memory Y" as a decaf document; it is config passed through. **Recommendation:** expose a `GraphMemoryConfig` model and a `core.agent.memoryThread` (or memory selector) surface so memory semantics are first-class and persisted with the workflow.

## 3. Wrapping rules (to stay "fully decaf")

1. **Prefer existing decaf mechanisms.** Every wrapper should reuse `Model`, `Repository`, `ModelService`, `Adapter`, `Context`, `Service`, and `@decaf-ts/integrations` rather than inventing a parallel stack.
2. **Reusable services live in integrations.** Provider-specific logic (vector stores, memory storage, channels, voice, browser, A2A, knowledge) belongs in `@decaf-ts/integrations`, booted with explicit config; the node is a thin canonical adapter.
3. **Never leak Mastra instances into the document.** Manifests/node config carry JSON-safe config; live Mastra objects are built at execution time by the wrapper (the processors layer already enforces this — `src/mastra/nodes/processors/types.ts:20`).
4. **Fail closed on unbound extension points.** Channels, MCP, voice, memory/vector providers already fail closed rather than fabricate. Keep this for every new wrapper.
5. **Expose capabilities honestly.** Every new abstraction should add a row to `MASTRA_FEATURE_CAPABILITIES` so the editor/host can surface `SUPPORTED` / `PARTIAL` / `EXTENSION-POINT` / `NOT-SUPPORTED`.
6. **Test with the same driver suite.** A wrapper is not done until it has a unit test, a driver-run integration test, and (where it has an editor surface) a UI recipe.

## 4. Recommended wrapper backlog (ordered)

| Priority | Abstraction | Deliverable |
|:--|:--|:--|
| P0 | Workspace | `GraphWorkspaceModel` + `MastraWorkspaceService` + `core.agent.workspace` node; replace `workspace!: unknown` |
| P0 | Memory semantics | `GraphMemoryConfig` model + first-class thread/working-memory config |
| P1 | Knowledge bases | integrations knowledge service + `core.agent.knowledge` node |
| P1 | A2A | integrations A2A client + `core.agent.a2a` node |
| P1 | Browser | integrations browser service + `core.io.browser` node |
| P2 | Datasets / eval runs | dataset models + eval-run service |
| P2 | Cache | general decaf cache service over Mastra cache |
| P2 | Background tasks | adapter between decaf `core/tasks` and Mastra background tasks |
| P3 | Notifications / signals / classifier / relevance | nodes/services only if a concrete workflow needs them |

## 5. Amendment decisions (2026-12-05, authoritative)

The user approved the proposals above and added binding constraints. They are recorded here as decisions.

### 5.1 New wrappers MUST live in `as-graph/mastra`

- Every new wrapper, service, node adapter and capability row belongs under **`as-graph/src/mastra/**`** (the `as-graph/mastra` subpath). Do not add a wrapper to `for-angular`, a new package, or the integrations package unless it is a reusable provider service (see §5.2).
- The existing `MastraWorkflowCompiler`, `MastraGraphExecutionBackend`, `MastraNodeStepAdapter`, `MastraMemory`, `MastraPersistence`, `MastraCapabilities` and the `core.agent.*` family remain the home; new abstraction wrappers extend that module.
- A wrapper is a **decaf facade over the original Mastra API**, not a re-implementation. It exposes Mastra’s behaviour through decaf models/services/context/repositories/validation/errors and adds decaf security layers (credential resolution, tenancy/RLS, fail-closed capability checks, JSON-safe document boundary, observability).

### 5.2 Declarative-first

- **What can be declarative is declarative.** Every wrapper option must be expressible through `GraphWorkflowDocumentBuilder`/`GraphFlowBuilder` and the node decoration API; a UI-only option is not allowed (handbook §3.8 and `09-ui-expert-review.md` §5).
- Reusable provider logic lives in `@decaf-ts/integrations`; the Mastra wrapper is the thin adapter. Live Mastra objects are built at execution time and never leak into the document.

### 5.3 Full original Mastra API coverage

The target is to wrap the **full `@mastra/core` public surface** (plus peer packages), not only the current node family. The coverage table must have one row per abstraction and one of `WRAPPED` / `PARTIAL` / `EXTENSION-POINT` / `NOT-SUPPORTED` with a reason. The missing rows to add (from §2.2–§2.6) are:

- Workspace/sandbox (P0), memory semantics (P0), knowledge (P1), A2A (P1), browser (P1), datasets/eval runs (P2), cache (P2), background tasks (P2), signals/notifications/classifier/relevance (P3), deployer/harness/editor/agent-builder (P3).
- Add a `MastraApiSurface` coverage test that enumerates the public exports of the pinned `@mastra/core` version and fails when an export has neither a wrapper nor an explicit `NOT-SUPPORTED` decision.

### 5.4 Implementation order (approved)

1. Workspace model/service/node; remove `workspace!: unknown`.
2. Memory semantics (`GraphMemoryConfig` + first-class thread/working-memory config).
3. Knowledge, A2A, browser.
4. Datasets/eval runs, cache, background tasks.
5. Signals/notifications/classifier/relevance, deployer/harness/editor.
6. `MastraApiSurface` coverage test + capability table refresh.

Each step requires: unit test, driver integration test, declarative builder path, and (if it has an editor surface) a Storybook/UI story. A wrapper is not “done” until all five exist.


<!-- ===== 06-findings.md ===== -->

# 06 — Findings: per-node gaps, unused/odd ports, architecture inconsistencies, recommendations

> Findings distinguish **Observed** (read from source/runtime manifests or executed), **Inference** (reasoned from source), and **Recommendation**. Node counts come from the generated catalogue in `appendix-node-catalogue.md`; node/test/fixture mappings were generated by scanning the runtime manifests against `tests/**` and `src/workflows/**`.

## 1. Portfolio-level observations

| # | Observation | Evidence | Kind |
|:--|:--|:--|:--|
| F1 | 128 kinds total: 89 engine-neutral built-ins + 39 Mastra-owned agent kinds. | runtime manifest dump | Observed |
| F2 | 39 kinds (the `core.agent.*` family) fail closed on the local engine and run only on Mastra. | `graphNodeRequiresMastraEngine` (`src/engine/execution/GraphNodeEngineRequirements.ts`) | Observed |
| F3 | Exactly one built-in kind (`core.flow.break`) is unsupported on Mastra because a Mastra `foreach` cannot be interrupted from its body. | `MASTRA_UNSUPPORTED_NODE_KINDS` (`src/mastra/MastraEngineNeutralStepHandlers.ts:66`) | Observed |
| F4 | Dagster is a read-only/replay deployment adapter, not a node driver; it authors nothing. | `DagsterGraphExecutionBackend` (`documentValidation: "deployment"`, authoring rows `not_supported`) | Observed |
| F5 | 52 of 128 kinds have no fixture workflow under `src/workflows/**`; 76 do. | test/fixture scan | Observed |
| F6 | 50 kinds are referenced by ≤4 test files; integration-backed nodes are the lowest (3–4 refs). Many of those are loopback stubs plus credential-gated live tests that **skip** without operator credentials. | `tests/integration/graph/nodes/**`, `credential-gated.ts` | Observed |
| F7 | 67 kinds publish a data input port literally labelled `value` (not a locale key), so the editor shows lowercase `value` instead of a human label. | generated node sections | Observed |
| F8 | 8 kinds expose configuration only as parameters (no port-replaceable option): `core.trigger.{error,webhook,schedule,form}`, `core.flow.switch`, `core.loop.{foreach,while,until}`. | manifest analysis | Observed |
| F9 | 37 kinds expose a `credentialRef` parameter that is **not** an input port, so credentials cannot be wired from upstream. | manifest analysis | Observed (intentional, see F12) |

## 2. Port and node-shape findings

### 2.1 Dynamic switch outputs are invisible to the static catalogue
`core.flow.switch` publishes **zero static outputs**; its case ports exist only as a `cases` collection parameter (`itemIdPath: "outputPort"`). A reviewer cannot see the switch's branches in the palette/appendix until cases are configured, and edge validation works only against the *effective* (expanded) ports.

- **Observed:** `outputs: []` in the runtime manifest; `switch` parameters `cases`/`hasDefault`/`defaultPort`.
- **Inference:** this is a deliberate dynamic-port design (stage 4 validates effective ports), not a bug.
- **Recommendation:** keep the design but surface it in the editor and catalogue: show `default` plus configured cases as read-only ghost ports, and document the dynamic-port contract in the node's UI. Consider a catalogue hint (`dynamicPorts: true`) so remote consumers do not assume "no outputs = terminal".

### 2.2 `credentialRef` is parameter-only (by design, but undocumented in the port model)
All 37 integration-backed kinds declare `credentialRef` as a parameter and never as an input port. This is the correct security posture — a secret reference should not be wireable from arbitrary upstream data — but it means the task's "which properties can be replaced by a port" answer is "everything **except** credentials" for those nodes. This should be stated explicitly in the node docs/UI so users do not expect a credential port.

### 2.3 Duplicate and near-duplicate kinds
| Pair | Finding | Recommendation |
|:--|:--|:--|
| `core.storage.s3` / `core.storage.awsS3` | Same `S3Node` implementation; differ only in palette presentation (documented in source). | Keep, but document as aliases; ensure capability/manifest tests do not assume uniqueness. |
| `core.flow.log` / `core.utility.log` | Identical effective surface: params `value`, `message`, `level`; output `value`. | Consolidate to one kind (deprecate the other) or intentionally differentiate (e.g. one plain forward, one structured logger). Current duplication is confusing in the palette. |
| `core.trigger.workflow` / `core.trigger.executeWorkflow` | Distinct semantics (lifecycle trigger vs callable sub-workflow entry); documented in source. | Keep; improve descriptions so users do not confuse them. |
| `core.flow.executeSubWorkflow` | Action node, not a trigger; correctly separate. | Keep. |

### 2.4 Structural nodes with configuration-only surfaces
The 8 config-only nodes are structural (switch/loops) or trigger entry points; their options (cases, maxIterations, condition, schedule, etc.) are not data-flow values. This is acceptable, but:
- **Recommendation:** document "structural config is parameter-only" in the node template so the missing ports are not read as an omission.

### 2.5 Lowercase `value` port labels
67 kinds label their default data port `value` without a locale key. This is cosmetic but makes the generated catalogue look inconsistent versus well-labelled nodes (HTTP Request, etc.).
- **Recommendation:** add `fields.value.label` entries to `assets/i18n/en.json` (and other locales) per family, or a shared default ("Input") for the default data port.

## 3. Test-coverage findings

### 3.1 Coverage shape
- **Unit:** node-kind suites exist for most families (`tests/unit/graph/nodes/*`), plus manifest/port-schema/derivation suites. All 128 kinds are mentioned by at least one test.
- **Integration:** `tests/integration/graph/nodes/**` covers data/io/storage/comms/devops/triggers with loopback stubs and live gates; `tests/integration/mastra/**` covers the agent family; `tests/integration/dagster/**` covers the read/replay surface. There are 287 test files total.
- **E2E/evals:** `tests/e2e/graph/*` and `tests/evals/core-agent-*.eval.ts` exist for the run lifecycle and agent nodes.
- **Observed execution in this audit:** 87 unit assertions passed across manifest compilation, Mastra node registry, planner, topology, condition evaluator, value store and Mastra compiler. Three suites importing `@decaf-ts/integrations` could not start because Jest hit an ESM-only `https-proxy-agent` in the concurrent workspace's `integrations/node_modules`; this is an environment/toolchain failure, not a node-behaviour failure.

### 3.2 Weak spots
- **No fixture workflow (52 kinds):** a reviewer cannot "see that node in the UI" without building a workflow. The integration-backed and Mastra leaf kinds are the main set.
- **Low direct test references (50 kinds):** mostly vendor/agent leaves. Several are credential-gated and skip in CI without secrets; loopback contract tests are not live-matrix proof (explicitly documented in `commsNodes.test.ts:8`).
- **No test evidence for some config combos:** `ALL_CONFIG_COMBOS`/`uncoveredBasicKinds()` exist (`src/workflows/coverage.ts`, `basic/index.ts`) — use them to close per-kind config coverage instead of only per-kind existence.
- **Recommendation:** add one executable fixture per integration family (with loopback stubs) and assert each node's manifest port/parameter shape in a generated contract test so the catalogue cannot drift silently.

## 4. Architecture-consistency findings

### 4.1 Mastra `workspace` is an `unknown` zone
Observed: `AgentNode.workspace!: unknown` (`src/mastra/nodes/agent/node.ts:318`) resolved only by a host `resolveWorkspace` callback. There is no decaf Workspace model/service/node. **This is the clearest "not fully decaf" spot** and is expanded in `05-mastra-wrappers.md` §2.1.

### 4.2 Capability honesty is strong, but pinning and persistence differ by driver
- Local: native pinning and persistence.
- Mastra: pinning `NOT-SUPPORTED` (wrapper value adapter only); `workflowPersist` `NOT-SUPPORTED`; dynamic topology `NOT-SUPPORTED`; error boundary `PARTIAL`.
- **Recommendation:** the editor must consult the active backend's capability manifest before offering pinning/persistence affordances; verify the UI does not expose local-only controls on Mastra.

### 4.3 Code-mode is host-side on both local and Mastra
Both drivers evaluate code in the facade `CodeSandboxEvaluator`; without it, code surfaces fail closed with `GRAPH_CODE_SANDBOX_NOT_CONFIGURED`. Dagster rejects code mode outright.
- **Inference:** this is a sound security boundary and a strong consistency win across drivers. **Recommendation:** keep it and document it as the code-execution contract.

### 4.4 Dagster naming
The task framing ("dagster counterpart") can mislead: Dagster is a **deployment target adapter**, not a second node engine. Any parity/roadmap discussion should say "Dagster read/replay" rather than "Dagster driver node coverage".

### 4.5 Log-node duplication and switch dynamic ports
See §2.1 and §2.3 — both are small but user-visible catalogue inconsistencies.

### 4.6 Test-environment fragility (not product)
The ESM `https-proxy-agent` failure under `integrations/node_modules` blocks otherwise-valid suites. This is a dependency/Node-Jest interop issue in the concurrent umbrella workspace.
- **Recommendation:** add `https-proxy-agent` (and the transitive ESM packages it pulls) to Jest `transformIgnorePatterns`, or pin the integrations dependency tree; then re-run the node suites for full evidence.

## 5. Prioritised recommendations

| Priority | Recommendation | Why |
|:--|:--|:--|
| P0 | Add a first-class decaf `Workspace` model/service/node and remove `workspace!: unknown` | Completes "fully decaf + wrap all Mastra" for the abstraction the task names explicitly |
| P0 | Ensure the editor gates pinning/persistence controls by active driver capability | Prevents exposing local-only features on Mastra where pinning is NOT-SUPPORTED |
| P0 | Add executable fixtures (or config-combo coverage) for the 52 fixture-less kinds | "Show the workflow running in the UI" is otherwise impossible for those nodes |
| P1 | Consolidate `core.flow.log` / `core.utility.log` or differentiate them | Removes a confusing duplicate in the palette |
| P1 | Fix 67 lowercase `value` port labels via i18n | Catalogue/UI consistency |
| P1 | Port the high-impact missing n8n core nodes: `SplitInBatches`, Wait modes, Stop/Error, Compression, TOTP, generic SSH | See `03-n8n-parity.md` §7 |
| P1 | Make `core.flow.switch` dynamic-port shape discoverable to reviewers (`dynamicPorts` hint + ghost ports) | Correctness of edge validation and UI comprehension |
| P2 | Clarify `credentialRef` is intentionally not a port in node docs/UI | Avoids a recurring "unused port" confusion |
| P2 | Strengthen live-test evidence: run credential-gated suites in a prepared environment and record results | Distinguishes contract stubs from real-vendor proof |
| P2 | Add Mastra wrappers for workspace/memory-semantics (P0 in `05`), then knowledge/A2A/browser | Closes the "not fully decaf" gaps |
| P3 | Decide and record-node versioning strategy vs n8n | Avoids accidental scope creep |
| P3 | Fix Jest ESM transform config for integrations | Restores full-suite evidence in this workspace |

## 6. Amendment update (2026-12-05) — decisions and new evidence

This section supersedes the stale parts of §3.1/§4.6 and records the user’s authoritative decisions from the amendment comment. The detailed design is in `08-architecture-amendments.md`.

### 6.1 New evidence (read-only, no product code changed)

| Run | Result |
|:--|:--|
| Previously blocked unit suites (7 paths) | **6 suites / 162 tests passed** with a scratch Jest transform that adds `proxy|agent|negotiate`, `@typespec`, `@azure`, `@google-cloud` to the transform and `transformIgnorePatterns` |
| Integration `engineContracts`, `engine-workflows`, `MastraEngineNeutralParity`, `MastraParallelTopology`, `validate-run-parity` | **5 suites / 40 tests passed** |
| Integration `GraphPinning` (unit), `GraphNodeCredentials` (unit), `MastraFixtureExecution`, `MastraFixtureTerminalRuns`, `GeneralEngineFlowLive` | **5 suites / 111 tests passed** |
| Integration `DataTransformLive`, `ioNodes` | **PASS** |
| Integration `commsNodes`, `credentialFailClosed` | **Failed on live-service connection refusal** (`ECONNREFUSED 127.0.0.1:59000`; SMTP/IMAP), not node logic. 29 passed, 3 failed, 6 skipped. |
| n8n UI | **Booted Docker `n8nio/n8n:2.48.0`**; 13 screenshots added under `assets/n8n/`; no n8n source changed. |

The earlier “3 suites” wording in §3.1 is superseded by the 7-path run above; the transform fix in `08` §8.2 is the reproducible resolution.

### 6.2 Decisions that change findings

| Finding | Amendment decision |
|:--|:--|
| F3 `core.flow.break` unsupported on Mastra | **Must become supported**; all nodes must run under a Mastra step, including loop/break (`08` §3). |
| §4.2 Mastra pinning `NOT-SUPPORTED` | **Must become supported** as a decaf layer over Mastra with n8n semantics (`08` §4). The `pins` adapter already exists but is not wired. |
| §4.1 Workspace `unknown` | Still a P0 wrapper, now with the additional binding rule that new wrappers live in `as-graph/mastra` and cover the full Mastra API (`05` §5). |
| Graph errors are a generic code-carrying base | **Typed class-per-code with Decaf semantic bases**, codes unchanged (`08` §2). The classes exist; the gap is semantic mapping + coverage of 410 codes. |
| Jest ESM block | **Resolved in a scratch config**; merge into `as-graph/jest.config.cjs` as an implementation task (`08` §8.2). |
| n8n port plan is a recommendation | **Approved port list** with n8n-style versioning and publish/draft excluded as backlog (`03` §9). |
| UI gaps are recommendations | **All non-backlog UI gaps must be implemented**; publish/draft and versioning are backlog (`09` §6). |
| Storybook coverage was not assessed | **106 of 128 kinds have no dedicated Storybook story** because the frontend snapshot is partial; per-node matrix and recipe in `07`. |

### 6.3 Revised prioritised recommendation list

| Priority | Recommendation | Why |
|:--|:--|:--|
| P0 | Typed GraphError hierarchy + registry | Correct HTTP semantics and client behaviour (`08` §2). |
| P0 | Mastra step-per-node (loops + break) | Observability requirement; removes the last non-step node family (`08` §3). |
| P0 | Pinning on Mastra | User decision; n8n parity; the persistence layer is already there (`08` §4). |
| P0 | `GraphNodeCredential` + per-credential salt + DB pepper + hot-swappable infra secrets | User decision; security (`08` §6). |
| P0 | Merge the validated Jest transform fix | Restores the full integration evidence (`08` §8.2). |
| P1 | Bus benchmark + integration transport (queue stays BullMQ) | Performance decision (`08` §5). |
| P1 | Full Mastra API wrapper coverage table + missing wrappers | “Fully decaf + wrap all Mastra” (`05` §5). |
| P1 | Approved n8n core ports (SplitInBatches, Wait, Merge, Stop/Error, Compression, TOTP, SSH, IMAP, RSS/iCal/file, local Git) | `03` §9. |
| P1 | Per-node Storybook story for every kind (fixtures + snapshot sync) | `07`. |
| P1 | All non-backlog UI gaps (per-node test, disable, expression, run-data modes, import/export, templates, expand/collapse, zoom) | `09` §6. |
| P2 | Long-tail connectors, demand-driven | `03` §9.3. |
| Backlog | n8n-style node versioning; publish/draft | Explicitly excluded for now. |

### 6.4 Additional catalogue/Storybook drift

- `graph-node-workflows.stories.ts` declares `core.flow.merge`, `core.flow.parallel` and `core.flow.return`. None is a published runtime kind (`core.data.merge` is the published merge; parallel/return are structural/compiler concepts). These are **stale story specs** and must be fixed with the snapshot sync in `07` §5.
- The per-node Storybook fields in `02-nodes-*.md` are generated from the actual story mapping, so the 20 published kinds with a workflow story are accurate; the three stale entries are not counted.


<!-- ===== 07-storybook-coverage.md ===== -->

# 07 — Storybook Coverage: per-node individual behaviour
> Amendment to SAA-2539 requested by the user: for **each node**, besides the live-workflow test and the for-angular UI recipe, state where to see the node behaviour individually in a Storybook story showing a working workflow.
## 1. How to run the evidence
```bash
cd for-angular
npm run storybook            # Storybook on http://localhost:6006
# in another shell, start the as-graph backend the stories call:
cd ../as-graph
npm run start:backend:local  # http://localhost:3000 (or start:backend:mastra)
```
Open a story with the backend and engine selected in the URL, e.g. `?graphBackend=http://localhost:3000&engine=local`. The module header of `for-angular/src/stories/graph-node-workflows.stories.ts` documents this contract. Storybook is part of `for-angular`, not `as-graph`; it mounts the canonical `GraphPage` and calls the real backend, so it remains inside the frontend bundle wall (it imports only `@decaf-ts/as-graph/shared`).
## 2. Story inventory
| Story title | Source | What it proves |
|:--|:--|:--|
| `Graph/Node Workflows` | `for-angular/src/stories/graph-node-workflows.stories.ts` | One story per functional built-in kind; opens the referenced fixture on the real page and runs it (Play) against the selected engine. This is the **working-workflow** evidence. |
| `Graph/Node Configurations` | `for-angular/src/stories/graph-node-configs.stories.ts` | One story per functional built-in kind; renders `GraphNodeEditModalComponent` with the manifest snapshot so the node's declared fields and port defaults are reviewable in isolation. |
| `Graph/Nodes/Boundary Nodes` | `for-angular/src/stories/graph-boundary-nodes.stories.ts` | Boundary input/output node faces, badges and ports. Rendering only. |
| `Graph/Nodes/Node Catalog` | `for-angular/src/stories/graph-nodes.stories.ts` | Renders node faces for the categories present in `GraphNodeManifestSnapshot` (Agent, Flow Control, Loop, Trigger, Utility). |
| `Graph/Canvas/Renderer` | `for-angular/src/stories/graph-renderer.stories.ts` | Canvas, run-form ports, snapshot restore. |
## 3. Coverage summary
- **128 node kinds** are catalogued in this report.
- **20** have a `Graph/Node Workflows` story (the working-workflow evidence). Of these, **18** are runnable against the named engine today; the rest have a story entry but a missing fixture or a model dependency.
- **2** boundary kinds have the boundary rendering story.
- **106** kinds have **no dedicated Storybook story yet** because the frontend `GraphNodeManifestSnapshot` is a partial snapshot (23 functional built-ins + boundary/agent specials), while the backend catalogue publishes 128 kinds. The live-workflow/UI evidence for those kinds is still in `02-nodes-*.md` (test references + fixture recipe), but the individual Storybook story is the gap this amendment makes explicit.
**Root cause of the gap:** `for-angular/src/diagrams/components/graph/catalog/GraphNodeManifestSnapshot.ts` is a checked-in fallback covering only the core palette used by the offline demo. `Graph/Node Workflows` and `Graph/Node Configurations` iterate explicit `NODE_WORKFLOWS`/`manifestOf(...)` entries, not the live backend catalogue. Data/IO/storage/comms/devops and the 38 non-root `core.agent.*` kinds are therefore invisible to Storybook even though they are executable.

**Stale story entries found during the amendment:** `graph-node-workflows.stories.ts` also declares `flowMerge` (`core.flow.merge`), `flowParallel` (`core.flow.parallel`) and `flowReturn` (`core.flow.return`). None of those three is a published runtime kind: the published merge is `core.data.merge`, and parallel/return are structural/compiler concepts rather than catalogue nodes. They are therefore counted as **stale story specs**, not coverage, and must be fixed or removed when the snapshot is regenerated. This is a second, smaller form of the same drift.

## 4. Per-node matrix
Legend: **W** = `Graph/Node Workflows` (working workflow), **C** = `Graph/Node Configurations` (config only), **B** = boundary rendering, **—** = no dedicated story. All W/C stories are in the same 23-kind set because both files use the same frontend snapshot.
| Kind | Category | Story / fixture | Status |
|:--|:--|:--|:--|
| `core.agent` | Agent | `Graph/Node Workflows → agent`; fixture `fixture-chat-agent`; engine `mastra` | Story exists, fixture not playable yet |
| `core.agent.subAgent` | Agent | none | No story — kind absent from frontend snapshot |
| `core.agent.tool` | Agent | none | No story — kind absent from frontend snapshot |
| `core.agent.toolSelector` | Agent | none | No story — kind absent from frontend snapshot |
| `core.agent.hook` | Agent | none | No story — kind absent from frontend snapshot |
| `core.agent.toolDeny` | Agent | none | No story — kind absent from frontend snapshot |
| `core.agent.delegationHook` | Agent | none | No story — kind absent from frontend snapshot |
| `core.agent.skill` | Agent | none | No story — kind absent from frontend snapshot |
| `core.agent.skillSelector` | Agent | none | No story — kind absent from frontend snapshot |
| `core.agent.sandbox` | Agent | none | No story — kind absent from frontend snapshot |
| `core.agent.scorer` | Agent | none | No story — kind absent from frontend snapshot |
| `core.agent.scorerSelector` | Agent | none | No story — kind absent from frontend snapshot |
| `core.agent.memory` | Agent | none | No story — kind absent from frontend snapshot |
| `core.agent.memorySelector` | Agent | none | No story — kind absent from frontend snapshot |
| `core.agent.embedding` | Agent | none | No story — kind absent from frontend snapshot |
| `core.agent.vectorStore` | Agent | none | No story — kind absent from frontend snapshot |
| `core.agent.retriever` | Agent | none | No story — kind absent from frontend snapshot |
| `core.agent.chunking` | Agent | none | No story — kind absent from frontend snapshot |
| `core.agent.rerank` | Agent | none | No story — kind absent from frontend snapshot |
| `core.agent.chain.qa` | Agent | none | No story — kind absent from frontend snapshot |
| `core.agent.chain.basic` | Agent | none | No story — kind absent from frontend snapshot |
| `core.agent.chain.summarization` | Agent | none | No story — kind absent from frontend snapshot |
| `core.agent.structuredOutputParser` | Agent | none | No story — kind absent from frontend snapshot |
| `core.agent.informationExtractor` | Agent | none | No story — kind absent from frontend snapshot |
| `core.agent.langchainCode` | Agent | none | No story — kind absent from frontend snapshot |
| `core.agent.inputProcessor` | Agent | none | No story — kind absent from frontend snapshot |
| `core.agent.outputProcessor` | Agent | none | No story — kind absent from frontend snapshot |
| `core.agent.guardrail` | Agent | none | No story — kind absent from frontend snapshot |
| `core.agent.hitl` | Agent | none | No story — kind absent from frontend snapshot |
| `core.agent.trigger.mcp` | Agent | none | No story — kind absent from frontend snapshot |
| `core.agent.trigger.slack` | Agent | none | No story — kind absent from frontend snapshot |
| `core.agent.trigger.discord` | Agent | none | No story — kind absent from frontend snapshot |
| `core.agent.trigger.telegram` | Agent | none | No story — kind absent from frontend snapshot |
| `core.agent.trigger.teams` | Agent | none | No story — kind absent from frontend snapshot |
| `core.agent.response.slack` | Agent | none | No story — kind absent from frontend snapshot |
| `core.agent.response.discord` | Agent | none | No story — kind absent from frontend snapshot |
| `core.agent.response.telegram` | Agent | none | No story — kind absent from frontend snapshot |
| `core.agent.response.teams` | Agent | none | No story — kind absent from frontend snapshot |
| `core.agent.voice` | Agent | none | No story — kind absent from frontend snapshot |
| `value` | Boundary | `Graph/Nodes/Boundary Nodes → inputAndOutput` (render-only) | Partially covered — rendering, not a runnable workflow story |
| `result` | Boundary | `Graph/Nodes/Boundary Nodes → inputAndOutput` (render-only) | Partially covered — rendering, not a runnable workflow story |
| `core.comms.slack` | Comms | none | No story — kind absent from frontend snapshot |
| `core.comms.telegram` | Comms | none | No story — kind absent from frontend snapshot |
| `core.comms.teams` | Comms | none | No story — kind absent from frontend snapshot |
| `core.comms.gmail` | Comms | none | No story — kind absent from frontend snapshot |
| `core.comms.emailSend` | Comms | none | No story — kind absent from frontend snapshot |
| `core.comms.discord` | Comms | none | No story — kind absent from frontend snapshot |
| `core.comms.whatsApp` | Comms | none | No story — kind absent from frontend snapshot |
| `core.comms.microsoftOutlook` | Comms | none | No story — kind absent from frontend snapshot |
| `core.data.dateTime` | Data | none | No story — kind absent from frontend snapshot |
| `core.data.dataTable` | Data | none | No story — kind absent from frontend snapshot |
| `core.data.filter` | Data | none | No story — kind absent from frontend snapshot |
| `core.data.limit` | Data | none | No story — kind absent from frontend snapshot |
| `core.data.merge` | Data | none | No story — kind absent from frontend snapshot |
| `core.data.renameKeys` | Data | none | No story — kind absent from frontend snapshot |
| `core.data.set` | Data | none | No story — kind absent from frontend snapshot |
| `core.data.sort` | Data | none | No story — kind absent from frontend snapshot |
| `core.data.splitOut` | Data | none | No story — kind absent from frontend snapshot |
| `core.data.aggregate` | Data | none | No story — kind absent from frontend snapshot |
| `core.data.itemLists` | Data | none | No story — kind absent from frontend snapshot |
| `core.data.compareDatasets` | Data | none | No story — kind absent from frontend snapshot |
| `core.data.summarize` | Data | none | No story — kind absent from frontend snapshot |
| `core.data.removeDuplicates` | Data | none | No story — kind absent from frontend snapshot |
| `core.devops.crypto` | DevOps | none | No story — kind absent from frontend snapshot |
| `core.devops.jwt` | DevOps | none | No story — kind absent from frontend snapshot |
| `core.devops.executeCommand` | DevOps | none | No story — kind absent from frontend snapshot |
| `core.devops.ftp` | DevOps | none | No story — kind absent from frontend snapshot |
| `core.devops.github` | DevOps | none | No story — kind absent from frontend snapshot |
| `core.devops.gitlab` | DevOps | none | No story — kind absent from frontend snapshot |
| `core.flow.executeSubWorkflow` | Flow Control | none | No story — kind absent from frontend snapshot |
| `core.flow.if` | Flow Control | `Graph/Node Workflows → flowIf`; fixture `fixture-if-switch`; engine `local` | Runnable story |
| `core.flow.switch` | Flow Control | `Graph/Node Workflows → flowSwitch`; fixture `fixture-if-switch`; engine `local` | Runnable story |
| `core.flow.errorBoundary` | Flow Control | `Graph/Node Workflows → flowErrorBoundary`; fixture `fixture-error-boundary`; engine `local` | Runnable story |
| `core.flow.humanApproval` | Flow Control | `Graph/Node Workflows → flowHumanApproval`; fixture `fixture-human-approval`; engine `local` | Runnable story |
| `core.flow.break` | Flow Control | `Graph/Node Workflows → flowBreak`; fixture `fixture-foreach-break`; engine `local` | Runnable story |
| `core.io.extractFromFile` | IO | none | No story — kind absent from frontend snapshot |
| `core.io.httpRequest` | IO | none | No story — kind absent from frontend snapshot |
| `core.io.readPDF` | IO | none | No story — kind absent from frontend snapshot |
| `core.io.readWriteFile` | IO | none | No story — kind absent from frontend snapshot |
| `core.io.googleSheets` | IO | none | No story — kind absent from frontend snapshot |
| `core.io.airtable` | IO | none | No story — kind absent from frontend snapshot |
| `core.io.graphql` | IO | none | No story — kind absent from frontend snapshot |
| `core.io.microsoftExcel` | IO | none | No story — kind absent from frontend snapshot |
| `core.io.confluence` | IO | none | No story — kind absent from frontend snapshot |
| `core.io.jira` | IO | none | No story — kind absent from frontend snapshot |
| `core.io.googleDocs` | IO | none | No story — kind absent from frontend snapshot |
| `core.io.microsoftSharePoint` | IO | none | No story — kind absent from frontend snapshot |
| `core.io.googleCalendar` | IO | none | No story — kind absent from frontend snapshot |
| `core.io.spreadsheetFile` | IO | none | No story — kind absent from frontend snapshot |
| `core.io.convertToFile` | IO | none | No story — kind absent from frontend snapshot |
| `core.io.html` | IO | none | No story — kind absent from frontend snapshot |
| `core.io.htmlExtract` | IO | none | No story — kind absent from frontend snapshot |
| `core.io.markdown` | IO | none | No story — kind absent from frontend snapshot |
| `core.io.xml` | IO | none | No story — kind absent from frontend snapshot |
| `core.io.readBinaryFile` | IO | none | No story — kind absent from frontend snapshot |
| `core.io.readBinaryFiles` | IO | none | No story — kind absent from frontend snapshot |
| `core.io.writeBinaryFile` | IO | none | No story — kind absent from frontend snapshot |
| `core.io.respondToWebhook` | IO | none | No story — kind absent from frontend snapshot |
| `core.loop.foreach` | Loop | `Graph/Node Workflows → loopForeach`; fixture `fixture-foreach-break`; engine `local` | Runnable story |
| `core.loop.while` | Loop | `Graph/Node Workflows → loopWhile`; fixture `fixture-loops-while-until`; engine `local` | Runnable story |
| `core.loop.until` | Loop | `Graph/Node Workflows → loopUntil`; fixture `fixture-loops-while-until`; engine `local` | Runnable story |
| `core.storage.postgres` | Storage | none | No story — kind absent from frontend snapshot |
| `core.storage.mySql` | Storage | none | No story — kind absent from frontend snapshot |
| `core.storage.microsoftSql` | Storage | none | No story — kind absent from frontend snapshot |
| `core.storage.redis` | Storage | none | No story — kind absent from frontend snapshot |
| `core.storage.rabbitmq` | Storage | none | No story — kind absent from frontend snapshot |
| `core.storage.s3` | Storage | none | No story — kind absent from frontend snapshot |
| `core.storage.awsS3` | Storage | none | No story — kind absent from frontend snapshot |
| `core.storage.googleCloudStorage` | Storage | none | No story — kind absent from frontend snapshot |
| `core.storage.azureStorage` | Storage | none | No story — kind absent from frontend snapshot |
| `core.trigger.executeWorkflow` | Trigger | none | No story — kind absent from frontend snapshot |
| `core.trigger.error` | Trigger | none | No story — kind absent from frontend snapshot |
| `core.trigger.workflow` | Trigger | none | No story — kind absent from frontend snapshot |
| `core.trigger.rabbitmq` | Trigger | none | No story — kind absent from frontend snapshot |
| `core.trigger.redis` | Trigger | none | No story — kind absent from frontend snapshot |
| `core.trigger.sse` | Trigger | none | No story — kind absent from frontend snapshot |
| `core.trigger.postgres` | Trigger | none | No story — kind absent from frontend snapshot |
| `core.trigger.manual` | Trigger | `Graph/Node Workflows → triggerManual`; fixture `fixture-manual-log`; engine `local` | Runnable story |
| `core.trigger.webhook` | Trigger | `Graph/Node Workflows → triggerWebhook`; fixture `fixture-webhook-form`; engine `local` | Runnable story |
| `core.trigger.schedule` | Trigger | `Graph/Node Workflows → triggerSchedule`; fixture `fixture-schedule-code`; engine `local` | Runnable story |
| `core.trigger.event` | Trigger | `Graph/Node Workflows → triggerEvent`; fixture `fixture-event-map`; engine `local` | Runnable story |
| `core.trigger.form` | Trigger | `Graph/Node Workflows → triggerForm`; fixture `fixture-webhook-form`; engine `local` | Runnable story |
| `core.trigger.chat` | Trigger | `Graph/Node Workflows → triggerChat`; fixture `fixture-chat-agent`; engine `mastra` | Story exists, fixture not playable yet |
| `core.utility.map` | Utility | `Graph/Node Workflows → utilityMap`; fixture `fixture-event-map`; engine `local` | Runnable story |
| `core.flow.delay` | Utility | `Graph/Node Workflows → flowDelay`; fixture `fixture-webhook-form`; engine `local` | Runnable story |
| `core.utility.code` | Utility | `Graph/Node Workflows → utilityCode`; fixture `fixture-schedule-code`; engine `local` | Runnable story |
| `core.flow.log` | Utility | `Graph/Node Workflows → flowLog`; fixture `fixture-manual-log`; engine `local` | Runnable story |
| `core.utility.log` | Utility | `Graph/Node Workflows → utilityLog`; fixture `fixture-manual-log`; engine `local` | Runnable story |

## 5. What it takes to give every node an individual working-workflow story
1. **Sync the manifest snapshot (or load live).** Regenerate `GraphNodeManifestSnapshot.ts` from the backend `GET /graph/node-types` dump, or make the Storybook stories consume the live catalogue with an offline fallback. The snapshot must keep only JSON-safe `GraphNodeManifest` values.
2. **One fixture per kind or family.** Add the fixture under `as-graph/src/workflows/**` and register it in the published fixture registry; the story needs a real, runnable document to call. The 52 fixture-less kinds in `06-findings.md` are the first batch.
3. **Add a `NodeWorkflowSpec`.** Extend `for-angular/src/stories/graph-node-workflows.stories.ts` with `{kind, category, fixture, sampleInputs, runnable, engine?, limitation?}`. For nodes that need external services, use the loopback stub already used by `tests/integration/graph/nodes/**` and state the limitation in the story docs (do not fake live credentials).
4. **Add a config story.** The entry in `graph-node-configs.stories.ts` proves the manifest fields/ports; it is not a substitute for the workflow story.
5. **Keep the driver honest.** Mark Mastra-only stories with `engine: "mastra"`; mark kinds that the Mastra backend cannot run (e.g. `core.flow.break`) with the limitation. Add a Storybook play assertion for runnable local stories so the story fails if the fixture stops running.
6. **Document the run contract.** Every story must state `?graphBackend=` and `?engine=` and whether Play is enabled; the review can then reproduce the evidence without reading code.
7. **Automate coverage.** Add a test that compares the backend catalogue kinds against `NODE_WORKFLOWS` and fails on a missing or stale entry. This prevents the snapshot from silently drifting again.
## 6. Evidence boundary
- This amendment is **report-only**. No Storybook or product code was changed.
- The story inventory and fixture mapping are read from the current `for-angular` sources. The full per-node test references remain in the four `02-nodes-*.md` files; the per-node `Storybook story` bullet there is generated from the same mapping.
- If a reviewer runs Storybook without the as-graph backend, runnable stories will open but Play will not execute; that is expected and is stated in the story docs.


<!-- ===== 08-architecture-amendments.md ===== -->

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


<!-- ===== 09-ui-expert-review.md ===== -->

# 09 — UI/UX Expert Review: booted n8n 2.48.0 vs decaf for-angular

> Amendment to SAA-2539 requested by the user: **boot an n8n instance (source or Docker) and validate the UI/UX against the decaf for-angular version**, then give an expert opinion and clear directions to improve usability, experience and minimalism. A designer may propose any change. This review is report-only; no UI code was changed.

## 1. What was booted / captured

| Item | Evidence |
|:--|:--|
| n8n version | Docker image `n8nio/n8n:2.48.0` (the local upstream is `n8n@2.48.0-405`; same minor line). |
| Boot | `docker run` on a private bridge, owner account created through the real setup screen, assistant skipped (“Set up later in Settings”), then the editor exercised. |
| n8n screenshots (13) | `assets/n8n/` — home, workflow list, empty editor, trigger picker, action picker, HTTP search, HTTP node config, two-node canvas, workflow actions menu, execution result, global executions, templates, command palette. |
| decaf screenshots (12) | `assets/01-decaf-*.png` … `assets/12-decaf-executions.png` (captured from the running for-angular graph screen in the original audit). |
| n8n source | `as-graph/n8n/**` read-only; **no n8n file was modified**. |
| Caveat | The agent cannot read image pixels; claims are grounded in the captured screens/DOM text plus the component templates, and the screenshots are provided for human visual verification. |

### 1.1 Captured n8n evidence map

| File | Surface | What it proves |
|:--|:--|:--|
| `assets/n8n/01-n8n-home.png` | Home / assistant landing | Onboarding and assistant entry point. |
| `assets/n8n/02-n8n-workflow-list.png` | Empty workflow list | “Build your first automation” empty state with Build an agent / Build a workflow. |
| `assets/n8n/03-n8n-editor-empty.png` | New editor | Header tabs (Editor/Executions/Evaluations), Publish, canvas, “Add first step…”, Logs. |
| `assets/n8n/04-n8n-node-picker-triggers.png` | Trigger chooser | Trigger-first creation: “What triggers this workflow?” with manual/app/schedule/webhook/form/sub-workflow/chat/other. |
| `assets/n8n/05-n8n-node-picker-actions.png` | Action chooser | Grouped “What happens next?” AI / app action / data transformation / flow / core / human review, plus “Add another trigger”. |
| `assets/n8n/06-n8n-node-picker-search-http.png` | Node search | Full-text search (`Search nodes...`) over the node catalogue. |
| `assets/n8n/07-n8n-node-config-http.png` | HTTP Request NDV | Full-height node detail view with Parameters/Settings/Docs/Output and expression affordances. |
| `assets/n8n/08-n8n-editor-two-nodes.png` | Canvas with trigger + HTTP | Connected nodes, add-node control, canvas toolbar. |
| `assets/n8n/10-n8n-workflow-menu.png` | Workflow actions menu | Rename, description/tags, favorite, duplicate, **Export JSON**, **Import**, Push to git, **Version history**, Settings, Archive. |
| `assets/n8n/11-n8n-execution-result.png` | Execution result | Run result on the canvas with per-node status/data. |
| `assets/n8n/12-n8n-global-executions.png` | Global executions | Execution list with status/time. |
| `assets/n8n/14-n8n-templates.png` | Templates | Template gallery entry. |
| `assets/n8n/15-n8n-command-palette.png` | Command palette | Keyboard-first command surface. |

Note: the **Publish** button was present but disabled on the unsaved sample workflow; n8n’s publish/draft lifecycle is therefore evidenced by the source and the header control, not by a completed publish. This matches the backlog decision below.

## 2. Executive expert opinion

**n8n wins the first 60 seconds; decaf wins the architecture.** n8n’s editor is a mature daily-driver: trigger-first creation, full-text node discovery, a full-height NDV, per-node test, disable, expression toggle, import/export, templates, version history and a command palette are all one click or one keystroke away. decaf is document-native and manifest-driven, with stronger correctness (validation before run, driver capability honesty, SSE replay, explicit port-vs-parameter editing), but it currently reads like an **engineering console** rather than a **workflow tool**. The gap is not capability depth; it is **affordance density and visual minimalism**.

The most important correction is to stop treating every panel as equally important. n8n’s canvas is the hero; panels are contextual. decaf currently exposes many surfaces at once (toolbar, header, sidebars, logs dock, inspector, inputs/outputs), which increases perceived complexity. A designer should be allowed to remove, collapse and re-order surfaces without losing the document-native model.

## 3. Surface-by-surface review (against the booted UI)

### 3.1 Header and primary action

- **n8n:** project breadcrumb + editable name; Editor/Executions/Evaluations segmented tabs; a single primary **Publish** (or Execute) action; a secondary overflow (`…`) for rename/duplicate/export/import/version/settings.
- **decaf:** headerbar with project chip, editable name, tabs, Save + Auto-Save, Publish (disabled), Version history; toolbar with Start/Cancel/Arrange/Undo/Redo.
- **Verdict:** decaf has more controls with less hierarchy. **Direction:** one primary action per state (Run while editing, Cancel while running, Publish only when enabled), move Save/Auto-Save into a single “Saved” status with a menu, and put Arrange/Undo/Redo in a compact canvas control cluster.

### 3.2 Node creation

- **n8n:** creation is **trigger-first**: “What triggers this workflow?” then “What happens next?” grouped by AI / app / data / flow / core / human review; full-text search; recommended next nodes; “Add another trigger”.
- **decaf:** palette popup with `Search nodes`, manifest categories, loading/degraded/failed/empty states and retry; no trigger-first step, no grouped “what happens next” hierarchy.
- **Verdict:** decaf’s defensive states are excellent; the **information architecture** is weaker. **Direction:** adopt the two-step trigger→action flow, add recents/favorites and grouped categories, and keep the degraded/failed/retry states. Search should be the default focus and support keyboard navigation.

### 3.3 Node editing

- **n8n:** full-height NDV with Parameters / Settings / Docs / Output; typed fields; expression (`fx`) toggle; credential pickers; per-node Execute; disable; node toolbar (delete/focus/AI/chat); resizable data panes.
- **decaf:** modal (`graph-node-edit-modal`) with condition/switch modals, explicit input ports vs configurable ports vs parameters, typed renderers, code editor host, separate inspection split view.
- **Verdict:** decaf’s **model** is better (the document knows what is a port, what is config, what is a parameter), but the **editor** is less ergonomic. **Direction:** replace the modal with a docked, resizable inspector; add Parameters/Settings/Docs/Output tabs; add per-node Test and Disable; expose the expression/graphical toggle consistently; add a “pin” action in the same inspector (after §4 pinning lands).

### 3.4 Run and inspection

- **n8n:** Execute workflow, per-node test, live node/edge status, run data panes (JSON/table/schema, search, pin, pagination), execution list with retry/delete/filter, logs panel.
- **decaf:** Start/Cancel, SSE replay + polling fallback, node/edge run state, inspection split view with nested loop bodies, validation issues, logs dock (level filter/clear/dismiss).
- **Verdict:** decaf’s run transport is stronger and more honest; n8n’s **run-data viewer** and **per-node test** are better. **Direction:** add per-node test (execute a node/subgraph with upstream data), run-from-node, retry-from-failed-node, and the JSON/table/schema/search/pin viewer modes. Keep SSE replay as the transport.

### 3.5 Workflow management

- **n8n:** import/export, duplicate, templates, version history, tags, archive, settings, push to git.
- **decaf:** workflow list, executions, save/autosave, version-history button, tags; import/export/templates not observed.
- **Verdict:** **Direction:** implement import/export and templates (must-implement); keep version history; publish/draft and n8n-style node versioning are backlog.

### 3.6 Canvas controls

- **n8n:** zoom in/out, zoom-to-fit, tidy up, expand/collapse all, add sticky note, undo/redo, command palette.
- **decaf:** Start/Cancel, Arrange, Undo/Redo, palette, logs; explicit zoom +/- and expand/collapse not observed.
- **Direction:** add a compact zoom cluster (+/−/fit), expand/collapse all, and a sticky-note/annotation affordance if the design spec allows it. Keep the command palette (n8n has one) as a first-class surface.

## 4. Minimalism and usability directions (design proposal)

These are the changes a designer can make without weakening the document-native model. They are ordered by impact.

### 4.1 Reduce chrome: “one primary, one panel, one canvas”

- **One primary action:** Run/Cancel is the only filled button; Publish is filled only when there is a publishable change; Save is a status (“Saved / Saving…”) with a menu. Move Arrange/Undo/Redo/zoom into a floating canvas control cluster.
- **One contextual panel:** Inspector, logs, inputs/outputs and run data share one right-hand dock with tabs, instead of separate overlays. On small screens it becomes a bottom sheet.
- **One canvas:** remove persistent secondary panels; open them on selection or from the command palette. The canvas should occupy ≥70% of the viewport at 1440×900.

### 4.2 Make creation trigger-first and keyboard-first

- Two-step picker: “What triggers this workflow?” → “What happens next?” with groups (AI, app, data, flow, core, human review), recents/favorites, and search focused by default.
- `N` adds a node, `/` focuses search, `Cmd/Ctrl+K` opens the command palette, `1` zoom-to-fit, `Space` pans. Show shortcuts in the palette and a `?` cheat sheet.
- Allow drag-to-canvas and click-to-add; show a ghost node and a “recommended next” row.

### 4.3 Make the node inspector the workbench

- Full-height, resizable right dock; tabs **Parameters / Settings / Docs / Output**; the node face stays visible on the canvas.
- Sticky footer with **Test step**, **Disable**, **Pin** (post-pinning), **Delete**; a status pill (idle/running/success/error/skipped/pinned).
- Expression affordance: a consistent `fx` toggle on every field that supports expressions, with a preview and a “convert to port” action. This directly closes the handbook §3.8 known gap (graphical|code condition editor and expression bindings).
- Run data: JSON / table / schema modes, search, pin, pagination; keep the split input/output view.

### 4.4 Visual language: fewer boxes, more hierarchy

- **Spacing:** 8-point scale; 24px section rhythm; 12px control padding.
- **Type:** two sizes for body (13/15) and one for labels (11, uppercase only where needed); stop bolding every field label.
- **Color:** neutral canvas + one accent for primary/selection + semantic success/warn/error; remove per-category rainbow unless it encodes meaning; use a subtle category dot/icon instead.
- **Borders:** one border per surface, not nested cards; use background contrast and spacing instead of outlines.
- **Density:** compact mode by default on desktop; comfortable on mobile; avoid two toolbars doing the same job.
- **Motion:** 120–160ms ease for panel/selection; no animation on every event; respect `prefers-reduced-motion`.

### 4.5 Onboarding and recovery

- Empty state with three paths: start blank, start from template, import JSON. Show a 3-step “trigger → action → run” hint.
- Inline validation issues with a “fix” link that focuses the offending field; a single error summary at the top of the inspector.
- “What changed?” on run: highlight pinned/skipped/failed nodes and the first failing node.
- Import/export in the workflow menu; templates gallery in the sidebar.

### 4.6 Accessibility and responsiveness (non-negotiable)

- Keyboard reachability for every control; visible focus rings; `aria-label` on icon-only buttons (n8n’s `aria-label` discipline is a good model).
- Contrast ≥4.5:1 for text; do not rely on color alone for status (icon + label).
- 44×44px touch targets on mobile; long-press equivalents for drag/context menu.
- Responsive: canvas + bottom-sheet inspector on narrow screens; no horizontal scroll for the header.

## 5. Editor option ⇒ declarative counterpart (normative gate)

The handbook (`08-frontend-engines.md` §3.8) already makes this normative:

> Every workflow/node option the editor exposes MUST also be settable through the as-graph declarative/builder APIs: the workflow/document tier (`GraphWorkflowDocumentBuilder`, `GraphFlowBuilder`, and the serialized JSON document — all three converge on the same validated document) and the node-authoring tier (the decoration API that produces the manifest the editor renders). Angular must not expose an editor option that has no declarative/builder counterpart.

**This report adopts it as the gate for every new UI control.** The checklist must be copied into the skills/technical docs (the user asked for it there) and enforced in review.

### 5.1 Checklist (copy into the technical docs)

For each new editor control, fill every row; a missing row blocks the control:

| # | Check | Evidence required |
|:--|:--|:--|
| 1 | **Document field** — the control writes a field on `GraphWorkflowDocument` (or a node/edge/loop/body field) through a command. | `GraphDocumentCommands` path + a document fixture showing the field. |
| 2 | **Builder path** — the same field is settable via `GraphWorkflowDocumentBuilder` (workflow tier) or `GraphFlowBuilder` (flow tier). | A builder test that produces the same document as the UI command. |
| 3 | **Decoration/manifest path** — if the control is a node option, it is declared by the node class decorator (`@option`/`@input`/`@port`/`@parameter`) and appears in the runtime manifest. | Manifest snapshot diff + `GRAPH_BUILT_IN_NODE_MANIFESTS` entry. |
| 4 | **Serialized JSON** — a hand-written/serialized document with the option validates through the nine-stage gate. | Validation test with the JSON document. |
| 5 | **Runtime semantics** — the engine (local and Mastra) reads the field and the behaviour is observable. | Unit + integration test per driver (or an explicit `NOT-SUPPORTED` capability with a UI gate). |
| 6 | **Validation** — the field has type/enum/required validation and a structured issue code. | Manifest schema + invalid-value test with the exact issue code/path. |
| 7 | **UI test** — a Storybook/Playwright test exercises the control and asserts the resulting document. | Story/play or e2e test; screenshot where visual. |
| 8 | **Docs** — the control is documented in the design spec/handbook and the node/user docs. | Doc link + section updated in the same change. |
| 9 | **Capability gate** — if a driver cannot honour the option, the UI hides/disables it using the capability table. | Capability row + UI test for the disabled state. |
| 10 | **No UI-only option** — there is no editor-only toggle that cannot be expressed declaratively; if it is purely presentational (e.g. panel width), it lives in the document `ui` block and is explicitly marked presentation-only. | Code review + document `ui` schema test. |

### 5.2 Current known gaps to close under this gate

- The editor does not yet wire the **graphical|code condition editor** into the if/loop node editors (handbook §3.8).
- The editor does not yet write **`expression` bindings / `GraphValueTemplate` parameters** consistently.
- Publish/draft is a dead/disabled control until the backlog item lands; either implement or hide it (decision: **hide until backlog**, per the user’s UI direction).

## 6. Must-implement UI list (publish/draft excluded)

Per the user: “ignore publish/draft for now — backlog. all others must be implemented.” The following are therefore **must-implement**, not optional:

| # | Control / behaviour | Why | Priority |
|:--|:--|:--|:--|
| UI1 | Per-node **Test step** (execute a node/subgraph with upstream data) | n8n’s most-used debugging affordance; decaf currently runs workflow-level only. | P0 |
| UI2 | Node **Disable** toggle | Engine already supports disabled-node semantics; surface it. | P0 |
| UI3 | **Expression / `fx`** toggle with preview and “convert to port” | Closes the documented graphical|code gap; parity with n8n. | P0 |
| UI4 | Run-data viewer modes: JSON / table / schema, search, pin, pagination | Makes inspection usable beyond small payloads. | P0 |
| UI5 | **Import / Export** (file/JSON) | Migration and backup; n8n menu parity. | P1 |
| UI6 | **Templates** gallery / start-from-template | Onboarding; n8n parity. | P1 |
| UI7 | **Expand/collapse all** nodes; explicit zoom +/−/fit | Canvas parity and large-graph usability. | P1 |
| UI8 | Full-height **inspector** with Parameters/Settings/Docs/Output tabs | Replaces the modal; improves ergonomics. | P1 |
| UI9 | **Command palette** wired to all actions | Keyboard-first parity. | P1 |
| UI10 | **Run-from-node / retry-from-failed-node** | Debugging parity; depends on UI1. | P2 |
| UI11 | **Pin/unpin** control (after §4 pinning) | n8n parity; decaf layer over Mastra. | P2 |
| UI12 | **Sticky note / annotation** (if the design spec allows) | Canvas organization; n8n parity. | P3 |

**Backlog (explicitly excluded now):**
- Publish/draft lifecycle (n8n-style versioning family).
- n8n-style per-node versioning/migration.

## 7. Phased design plan

| Phase | Deliverable | Exit criteria |
|:--|:--|:--|
| 1 | Chrome reduction + inspector dock + one primary action | Canvas ≥70% at 1440×900; no duplicate toolbars; inspector tabs exist; keyboard focus order passes. |
| 2 | Trigger-first creation + command palette + node recents/favorites | `N`/`/`/`Cmd+K` work; two-step picker; search-first; no regression in degraded/failed states. |
| 3 | Per-node Test + Disable + Expression + run-data modes | UI1–UI4 pass Storybook/Playwright; document writes the same fields as the builders. |
| 4 | Import/Export + templates + expand/collapse/zoom + run-from-node | UI5–UI10 pass; migration from an n8n JSON is documented. |
| 5 | Pin/unpin + sticky notes + polish | UI11–UI12; visual regression + a11y 95–100%. |
| Backlog | Publish/draft + node versioning | Explicit decision/implementation later. |

## 8. Scorecard (expert)

| Dimension | n8n | decaf for-angular | Direction |
|:--|:--:|:--:|:--|
| First-run clarity | 9 | 6 | Trigger-first picker, empty-state paths, templates. |
| Node discovery | 9 | 6 | Grouped search, recents/favorites, keyboard. |
| Node editing ergonomics | 9 | 6 | Full-height inspector, tabs, per-node test, `fx`. |
| Run/debug | 8 | 7 | Add per-node test, retry-from-node, run-data modes; keep SSE. |
| Visual minimalism | 7 | 5 | Fewer borders/cards, one accent, 8pt spacing, one primary. |
| Document correctness | 6 | 9 | Keep; this is the differentiator. |
| Multi-driver honesty | 1 | 9 | Keep; surface capabilities in the UI. |
| Accessibility | 7 | 7 | Icon labels/focus/contrast; target 95–100%. |
| Overall daily usability | 8.2 | 6.4 | Close the affordance gap without losing the document model. |

## 9. Evidence boundary and next action

- This is a **report-only** review. The n8n instance was booted and screenshotted; decaf screenshots are from the running for-angular graph screen; no product or n8n code was changed.
- The design proposal is intentionally **designer-actionable**: a designer may choose the exact spacing/type/color values, but the hierarchy decisions (one primary, one dock, trigger-first, full-height inspector, declarative gate) should be treated as requirements.
- Next action: implement the must-implement UI list under the gate in §5, starting with UI1–UI4; publish/draft and n8n-style versioning remain backlog.


<!-- ===== appendix-node-catalogue.md ===== -->

# Appendix — Generated Node Catalogue

Every row below is generated from the runtime manifest dump taken from the built library (`GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND`, `MASTRA_NODE_MANIFESTS_BY_KIND`), not hand-written. Counts: **89** engine-neutral built-in kinds + **39** Mastra-owned kinds = **128** total.

| # | Kind | Display name | Category | Engine availability (local/Mastra/Dagster) | Data in | Configurable ports | Outputs | Parameters |
|:--|:--|:--|:--|:--|:--|:--|:--|:--|
| 1 | `core.agent` | Agent | Agent | - / M / - | prompt | name, description, instructions, skillsFormat, maxRetries, modelAdapter, structuredOutput, agentOptions | response, actions, object | prompt, name, description, instructions, skillsFormat, maxRetries, modelAdapter, structuredOutput, agentOptions |
| 2 | `core.agent.chain.basic` | Basic LLM chain | Agent | - / M / - | input | modelAdapter, promptTemplate | text, resource | input, modelAdapter, promptTemplate |
| 3 | `core.agent.chain.qa` | Q&A chain | Agent | - / M / - | query | modelAdapter, promptTemplate, returnSourceDocuments | text, sourceDocuments, resource | query, context, modelAdapter, promptTemplate, returnSourceDocuments |
| 4 | `core.agent.chain.summarization` | Summarization chain | Agent | - / M / - | documents | modelAdapter, strategy, instructions | text, resource | documents, modelAdapter, strategy, instructions |
| 5 | `core.agent.chunking` | Chunking | Agent | - / M / - | text | strategy, chunkSize, chunkOverlap, separator | chunks, count | text, documents, strategy, chunkSize, chunkOverlap, separator |
| 6 | `core.agent.delegationHook` | Delegation hook | Agent | - / M / - | value | phase, prompt, instructions, maxSteps, feedback | fromAgentId, toAgentId, input, output, error, value | phase, prompt, instructions, maxSteps, feedback, value |
| 7 | `core.agent.embedding` | Embedding | Agent | - / M / - | text | modelAdapter, dimension, batchSize | resource, vectors | modelAdapter, dimension, batchSize, text |
| 8 | `core.agent.guardrail` | Guardrail | Agent | - / M / - | — | guardrailType, strategy, options, modelAdapter | resource | guardrailType, strategy, options, modelAdapter |
| 9 | `core.agent.hitl` | Human in the loop | Agent | - / M / - | value | message, prompt | approved, rejected | value, message, prompt, resumeSchema |
| 10 | `core.agent.hook` | Tool hook | Agent | - / M / - | value | phase, toolName | toolName, input, output, error, value | phase, toolName, value |
| 11 | `core.agent.informationExtractor` | Information extractor | Agent | - / M / - | text | modelAdapter, structuredOutput, instructions | data, resource | text, modelAdapter, structuredOutput, instructions |
| 12 | `core.agent.inputProcessor` | Input processor | Agent | - / M / - | — | processorType, options, modelAdapter | resource | processorType, options, modelAdapter |
| 13 | `core.agent.langchainCode` | LangChain code | Agent | - / M / - | input | code, language, mode | output, resource | input, code, language, mode |
| 14 | `core.agent.memory` | Memory | Agent | - / M / - | — | provider, memoryId, threadId, resourceId, lastMessages, semanticRecall, workingMemoryTemplate, generateTitle, memoryOptions, connection, credentialKey, credentialRef | resource | provider, memoryId, threadId, resourceId, lastMessages, semanticRecall, workingMemoryTemplate, generateTitle, memoryOptions, connection, credentialKey, credentialRef |
| 15 | `core.agent.memorySelector` | Memory selector | Agent | - / M / - | decision | memories | selected, resource | decision, memories |
| 16 | `core.agent.outputProcessor` | Output processor | Agent | - / M / - | — | processorType, options | resource | processorType, options |
| 17 | `core.agent.rerank` | Rerank | Agent | - / M / - | documents | modelAdapter, topN | documents, resource | documents, query, modelAdapter, topN |
| 18 | `core.agent.response.discord` | Discord response | Agent | - / M / - | response | threadId | resource | response, threadId |
| 19 | `core.agent.response.slack` | Slack response | Agent | - / M / - | response | threadId | resource | response, threadId |
| 20 | `core.agent.response.teams` | Teams response | Agent | - / M / - | response | threadId | resource | response, threadId |
| 21 | `core.agent.response.telegram` | Telegram response | Agent | - / M / - | response | threadId | resource | response, threadId |
| 22 | `core.agent.retriever` | Retriever | Agent | - / M / - | store | topK, indexName | documents, resource | store, query, queryVector, filter, topK, indexName |
| 23 | `core.agent.sandbox` | Sandbox | Agent | - / M / - | — | workingDirectory, isolation, timeoutMs | resource | workingDirectory, isolation, timeoutMs |
| 24 | `core.agent.scorer` | Scorer | Agent | - / M / - | — | scorerId, description, scorerType | resource | scorerId, description, scorerType |
| 25 | `core.agent.scorerSelector` | Scorer selector | Agent | - / M / - | decision | scorers | selected, resource | decision, scorers |
| 26 | `core.agent.skill` | Skill | Agent | - / M / - | — | name, description, instructions | resource | name, description, instructions |
| 27 | `core.agent.skillSelector` | Skill selector | Agent | - / M / - | decision | skills | selected, resource | decision, skills |
| 28 | `core.agent.structuredOutputParser` | Structured output parser | Agent | - / M / - | text | structuredOutput, strict | object, resource | text, structuredOutput, strict |
| 29 | `core.agent.subAgent` | Sub-agent | Agent | - / M / - | — | name, description, instructions, skillsFormat, maxRetries, modelAdapter, structuredOutput, agentOptions | resource | name, description, instructions, skillsFormat, maxRetries, modelAdapter, structuredOutput, agentOptions |
| 30 | `core.agent.tool` | Tool | Agent | - / M / - | — | toolId, description | resource | toolId, description |
| 31 | `core.agent.toolDeny` | Tool deny | Agent | - / M / - | value | replacement, reason | proceed, value, denied, reason | replacement, reason, value |
| 32 | `core.agent.toolSelector` | Tool selector | Agent | - / M / - | decision | tools | selected, resource | decision, tools |
| 33 | `core.agent.trigger.discord` | Discord trigger | Agent | - / M / - | — | — | message, sessionId, userId, threadId, resource | — |
| 34 | `core.agent.trigger.mcp` | MCP Server Trigger | Agent | - / M / - | — | serverId, title, instructions, transport, authMode, authCredentialRef, pendingCap, pendingTimeoutMs | resource | serverId, title, instructions, transport, authMode, authCredentialRef, pendingCap, pendingTimeoutMs |
| 35 | `core.agent.trigger.slack` | Slack trigger | Agent | - / M / - | — | — | message, sessionId, userId, threadId, resource | — |
| 36 | `core.agent.trigger.teams` | Teams trigger | Agent | - / M / - | — | — | message, sessionId, userId, threadId, resource | — |
| 37 | `core.agent.trigger.telegram` | Telegram trigger | Agent | - / M / - | — | — | message, sessionId, userId, threadId, resource | — |
| 38 | `core.agent.vectorStore` | Vector store | Agent | - / M / - | documents | provider, storeId, indexName, dimension, metric, embedding, connection, credentialKey, credentialRef, topK | resource, inserted, documents | provider, storeId, indexName, dimension, metric, embedding, connection, credentialKey, credentialRef, documents, ids, query, queryVector, filter, topK |
| 39 | `core.agent.voice` | Voice | Agent | - / M / - | text | speaker, speechModel, listeningModel | resource, audio, transcript | speaker, speechModel, listeningModel, text, audio |
| 40 | `result` | Workflow output value | Boundary | L / M / - | value | — | — | value |
| 41 | `value` | Workflow input value | Boundary | L / M / - | — | — | value | — |
| 42 | `core.comms.discord` | Discord | Comms | L / M / - | value | operation, channelId, guildId, messageId, content, embeds, tts, name, channelType, topic, parentId, emoji, limit, before, baseUrl | result, channelId, messageId | value, operation, channelId, guildId, messageId, content, embeds, tts, name, channelType, topic, parentId, emoji, limit, before, baseUrl, credentialRef |
| 43 | `core.comms.emailSend` | Email Send | Comms | L / M / - | value | operation, provider, host, port, secure, username, from, to, cc, bcc, subject, text, html, replyTo, mailbox, limit, since, subjectFilter, graphBaseUrl, baseUrl | result, messageId | value, operation, provider, host, port, secure, username, from, to, cc, bcc, subject, text, html, replyTo, mailbox, limit, since, subjectFilter, graphBaseUrl, baseUrl, credentialRef |
| 44 | `core.comms.gmail` | Gmail | Comms | L / M / - | value | operation, userId, from, to, cc, bcc, subject, text, html, replyTo, query, maxResults, pageToken, labelIds, messageId, format, baseUrl | result, id | value, operation, userId, from, to, cc, bcc, subject, text, html, replyTo, query, maxResults, pageToken, labelIds, messageId, format, baseUrl, credentialRef |
| 45 | `core.comms.microsoftOutlook` | Microsoft Outlook | Comms | L / M / - | value | operation, to, cc, bcc, subject, body, contentType, saveToSentItems, folderId, messageId, eventId, start, end, timeZone, location, attendees, top, filter, search, baseUrl | result, messageId, eventId | value, operation, to, cc, bcc, subject, body, contentType, saveToSentItems, folderId, messageId, eventId, start, end, timeZone, location, attendees, top, filter, search, baseUrl, credentialRef |
| 46 | `core.comms.slack` | Slack | Comms | L / M / - | value | operation, channel, text, blocks, threadTs, limit, cursor, types, userId, baseUrl, excludeArchived, replyBroadcast, unfurlLinks, unfurlMedia | result, channel, ts | value, operation, channel, text, blocks, threadTs, limit, cursor, types, userId, baseUrl, excludeArchived, replyBroadcast, unfurlLinks, unfurlMedia, credentialRef |
| 47 | `core.comms.teams` | Microsoft Teams | Comms | L / M / - | value | operation, text, title, markdown, teamId, channelId, content, contentType, limit, baseUrl | result | value, operation, text, title, markdown, teamId, channelId, content, contentType, limit, baseUrl, credentialRef |
| 48 | `core.comms.telegram` | Telegram | Comms | L / M / - | value | operation, chatId, text, parseMode, disableNotification, disablePreview, replyToMessageId, messageThreadId, offset, limit, timeoutSeconds, action, baseUrl | result, messageId | value, operation, chatId, text, parseMode, disableNotification, disablePreview, replyToMessageId, messageThreadId, offset, limit, timeoutSeconds, action, baseUrl, credentialRef |
| 49 | `core.comms.whatsApp` | WhatsApp | Comms | L / M / - | value | operation, phoneNumberId, to, text, previewUrl, templateName, languageCode, components, mediaType, mediaId, mediaUrl, caption, filename, messageId, baseUrl | result, messageId | value, operation, phoneNumberId, to, text, previewUrl, templateName, languageCode, components, mediaType, mediaId, mediaUrl, caption, filename, messageId, baseUrl, credentialRef |
| 50 | `core.data.aggregate` | Aggregate | Data | L / M / - | value | aggregate, fieldsToAggregate, destinationFieldName, include, fieldsToInclude, fieldsToExclude, mergeLists, keepMissing, disableDotNotation | result | value, aggregate, fieldsToAggregate, destinationFieldName, include, fieldsToInclude, fieldsToExclude, mergeLists, keepMissing, disableDotNotation |
| 51 | `core.data.compareDatasets` | Compare Datasets | Data | L / M / - | input | fieldsToMatch, resolve, multipleMatches, fuzzyCompare, preferWhenMix, exceptWhenMix, skipFields, disableDotNotation | onlyInA, same, different, onlyInB | input, input2, fieldsToMatch, resolve, multipleMatches, fuzzyCompare, preferWhenMix, exceptWhenMix, skipFields, disableDotNotation |
| 52 | `core.data.dataTable` | Data Table | Data | L / M / - | value | operation, tableName, rowId, rowIdField, row, limit | result, count | value, operation, tableName, rowId, rowIdField, row, limit |
| 53 | `core.data.dateTime` | Date & Time | Data | L / M / - | value | operation, format, amount, unit | result, iso, timestamp | value, operation, format, amount, unit |
| 54 | `core.data.filter` | Filter | Data | L / M / - | value | condition, negate | result | value, condition, negate |
| 55 | `core.data.itemLists` | Item Lists | Data | L / M / - | value | operation, aggregate, fieldsToAggregate, destinationFieldName, include, fieldsToInclude, fieldsToExclude, mergeLists, keepMissing, maxItems, keep, compareMode, fieldsToCompare, removeOtherFields, sortFields, sortValueType, field, splitOutInclude, destinationField, fieldsToSummarize, fieldsToSplitBy, outputFormat, skipEmptySplitFields, continueIfFieldNotFound, disableDotNotation | result, discarded | value, operation, aggregate, fieldsToAggregate, destinationFieldName, include, fieldsToInclude, fieldsToExclude, mergeLists, keepMissing, maxItems, keep, compareMode, fieldsToCompare, removeOtherFields, sortFields, sortValueType, field, splitOutInclude, destinationField, fieldsToSummarize, fieldsToSplitBy, outputFormat, skipEmptySplitFields, continueIfFieldNotFound, disableDotNotation |
| 56 | `core.data.limit` | Limit | Data | L / M / - | value | maxItems, keep | result | value, maxItems, keep |
| 57 | `core.data.merge` | Merge | Data | L / M / - | input | mode, combineBy, joinMode, joinField, clashHandling | result | input, input2, mode, combineBy, joinMode, joinField, clashHandling |
| 58 | `core.data.removeDuplicates` | Remove Duplicates | Data | L / M / - | value | compareMode, fieldsToCompare, fieldsToExclude, removeOtherFields, disableDotNotation | result, discarded | value, compareMode, fieldsToCompare, fieldsToExclude, removeOtherFields, disableDotNotation |
| 59 | `core.data.renameKeys` | Rename Keys | Data | L / M / - | value | renames, dotNotation | result | value, renames, dotNotation |
| 60 | `core.data.set` | Set | Data | L / M / - | value | assignments, includeOtherFields, dotNotation | result | value, assignments, includeOtherFields, dotNotation |
| 61 | `core.data.sort` | Sort | Data | L / M / - | value | sortFields, valueType, dotNotation | result | value, sortFields, valueType, dotNotation |
| 62 | `core.data.splitOut` | Split Out | Data | L / M / - | value | field, include, destinationField | result | value, field, include, destinationField |
| 63 | `core.data.summarize` | Summarize | Data | L / M / - | value | fieldsToSummarize, fieldsToSplitBy, outputFormat, skipEmptySplitFields, disableDotNotation, continueIfFieldNotFound | result | value, fieldsToSummarize, fieldsToSplitBy, outputFormat, skipEmptySplitFields, disableDotNotation, continueIfFieldNotFound |
| 64 | `core.devops.crypto` | Crypto | DevOps | L / M / - | value | operation, algorithm, encoding, payload, encryptedData, salt, publicKey, signature, keyType, modulusLength, namedCurve | result, encodings | operation, algorithm, encoding, value, payload, encryptedData, salt, publicKey, signature, keyType, modulusLength, namedCurve, credentialRef |
| 65 | `core.devops.executeCommand` | Execute Command | DevOps | L / M / - | value | command, cwd, shell, timeoutMs, failOnError | result, stdout, stderr, exitCode | value, command, cwd, shell, timeoutMs, failOnError |
| 66 | `core.devops.ftp` | FTP | DevOps | L / M / - | value | operation, host, port, username, sourceId, remotePath, path, encoding | result, content, size | value, operation, host, port, username, sourceId, remotePath, path, encoding, credentialRef |
| 67 | `core.devops.github` | GitHub | DevOps | L / M / - | value | operation, owner, repo, number, title, body, labels, assignees, state, limit, page, baseUrl | result, number, url | value, operation, owner, repo, number, title, body, labels, assignees, state, limit, page, baseUrl, credentialRef |
| 68 | `core.devops.gitlab` | GitLab | DevOps | L / M / - | value | operation, projectId, iid, title, body, labels, assigneeIds, state, search, limit, page, baseUrl | result, iid, url | value, operation, projectId, iid, title, body, labels, assigneeIds, state, search, limit, page, baseUrl, credentialRef |
| 69 | `core.devops.jwt` | JWT | DevOps | L / M / - | value | operation, token, claims, expiry, verifyUrl, clockToleranceSeconds | result, token, payload | operation, value, token, claims, expiry, verifyUrl, clockToleranceSeconds, credentialRef |
| 70 | `core.flow.break` | Break | Flow Control | L / - / - | value | — | — | value |
| 71 | `core.flow.errorBoundary` | Error boundary | Flow Control | L / M / - | value | — | result, error | value |
| 72 | `core.flow.executeSubWorkflow` | Execute Sub-workflow | Flow Control | L / M / - | value | workflowId, workflow, mode, inputPort | result, outputs, childRunId | value, workflowId, workflow, mode, inputPort |
| 73 | `core.flow.humanApproval` | Human approval | Flow Control | L / M / - | value | message, approved | approved, rejected | value, message, approved |
| 74 | `core.flow.if` | If | Flow Control | L / M / - | value | condition, else | then | value, condition, else |
| 75 | `core.flow.switch` | Switch | Flow Control | L / M / - | value | — | — | value, defaultPort, cases, hasDefault, switch |
| 76 | `core.io.airtable` | Airtable | IO | L / M / - | value | operation, baseId, table, recordId, recordFields, typecast, view, filterByFormula, fields, sortField, sortDirection, maxRecords, pageSize, offset, baseUrl | result, records, offset | value, operation, baseId, table, recordId, recordFields, typecast, view, filterByFormula, fields, sortField, sortDirection, maxRecords, pageSize, offset, baseUrl, credentialRef |
| 77 | `core.io.confluence` | Confluence | IO | L / M / - | value | operation, pageId, spaceKey, title, body, parentId, version, cql, limit, baseUrl | result | value, operation, pageId, spaceKey, title, body, parentId, version, cql, limit, baseUrl, credentialRef |
| 78 | `core.io.convertToFile` | Convert to File | IO | L / M / - | value | operation, sourceProperty, mode, sheetName, fileName, mimeType, delimiter, headerRow, addBOM, format, dataIsBase64, caption, customStyling, capitalize | result, bytes | value, operation, sourceProperty, mode, sheetName, fileName, mimeType, delimiter, headerRow, addBOM, format, dataIsBase64, caption, customStyling, capitalize |
| 79 | `core.io.extractFromFile` | Extract from File | IO | L / M / - | value | format, encoding, delimiter, headerRow | result, rows | value, format, encoding, delimiter, headerRow |
| 80 | `core.io.googleCalendar` | Google Calendar | IO | L / M / - | value | operation, calendarId, eventId, summary, description, location, start, end, timeZone, attendees, timeMin, timeMax, maxResults, q, singleEvents, baseUrl | result, eventId | value, operation, calendarId, eventId, summary, description, location, start, end, timeZone, attendees, timeMin, timeMax, maxResults, q, singleEvents, baseUrl, credentialRef |
| 81 | `core.io.googleDocs` | Google Docs | IO | L / M / - | value | operation, documentId, title, text, findText, replaceText, matchCase, requests, baseUrl | result, documentId | value, operation, documentId, title, text, findText, replaceText, matchCase, requests, baseUrl, credentialRef |
| 82 | `core.io.googleSheets` | Google Sheets | IO | L / M / - | value | operation, spreadsheetId, range, values, valueInputOption, title, baseUrl | result, values, spreadsheetId, range | value, operation, spreadsheetId, range, values, valueInputOption, title, baseUrl, credentialRef |
| 83 | `core.io.graphql` | GraphQL | IO | L / M / - | value | operation, endpoint, query, variables, operationName | result, errors | value, operation, endpoint, query, variables, operationName, credentialRef |
| 84 | `core.io.html` | HTML | IO | L / M / - | value | operation, html, sourceData, dataPropertyName, extractionValues, trimValues, cleanUpText, caption, tableAttributes, headerAttributes, rowAttributes, cellAttributes, customStyling, capitalize | result, table | value, operation, html, sourceData, dataPropertyName, extractionValues, trimValues, cleanUpText, caption, tableAttributes, headerAttributes, rowAttributes, cellAttributes, customStyling, capitalize |
| 85 | `core.io.htmlExtract` | HTML Extract | IO | L / M / - | value | sourceData, dataPropertyName, extractionValues, trimValues, cleanUpText | result | value, sourceData, dataPropertyName, extractionValues, trimValues, cleanUpText |
| 86 | `core.io.httpRequest` | HTTP Request | IO | L / M / - | value | url, method, headers, query, body, responseFormat, fileName, timeoutMs, failOnError | result, status, headers | value, url, method, headers, query, body, responseFormat, fileName, timeoutMs, failOnError |
| 87 | `core.io.jira` | Jira | IO | L / M / - | value | operation, projectKey, issueType, summary, description, issueKey, fields, comment, transitionId, jql, maxResults, baseUrl | result, issueKey | value, operation, projectKey, issueType, summary, description, issueKey, fields, comment, transitionId, jql, maxResults, baseUrl, credentialRef |
| 88 | `core.io.markdown` | Markdown | IO | L / M / - | value | mode, markdown, html, destinationKey, headingStyle, hr, bulletMarker, codeBlockFence, emDelimiter, strongDelimiter, linkStyle, ignore | result, content | value, mode, markdown, html, destinationKey, headingStyle, hr, bulletMarker, codeBlockFence, emDelimiter, strongDelimiter, linkStyle, ignore |
| 89 | `core.io.microsoftExcel` | Microsoft Excel | IO | L / M / - | value | operation, itemId, driveId, worksheet, range, values, tableId, baseUrl | result | value, operation, itemId, driveId, worksheet, range, values, tableId, baseUrl, credentialRef |
| 90 | `core.io.microsoftSharePoint` | Microsoft SharePoint | IO | L / M / - | value | operation, siteId, listId, itemId, search, top, filter, fields, baseUrl | result | value, operation, siteId, listId, itemId, search, top, filter, fields, baseUrl, credentialRef |
| 91 | `core.io.readBinaryFile` | Read Binary File | IO | L / M / - | value | filePath, path | result, fileName, mimeType, bytes | value, filePath, path |
| 92 | `core.io.readBinaryFiles` | Read Binary Files | IO | L / M / - | value | fileSelector, pattern | result, files, bytes | value, fileSelector, pattern |
| 93 | `core.io.readPDF` | Read PDF | IO | L / M / - | value | encoding, password | result, pages | value, encoding, password |
| 94 | `core.io.readWriteFile` | Read/Write Files from Disk | IO | L / M / - | value | operation, path, encoding, content, append, createDirectories | result, bytes | value, operation, path, encoding, content, append, createDirectories |
| 95 | `core.io.respondToWebhook` | Respond to Webhook | IO | L / M / - | value | respondWith, responseCode, responseHeaders, responseBody | response, delivered | value, respondWith, responseCode, responseHeaders, responseBody |
| 96 | `core.io.spreadsheetFile` | Spreadsheet File | IO | L / M / - | value | operation, format, delimiter, content, rows, header, sheetName, fileName, hasHeader | result, rows, header, bytes | value, operation, format, delimiter, content, rows, header, sheetName, fileName, hasHeader |
| 97 | `core.io.writeBinaryFile` | Write Binary File | IO | L / M / - | value | fileName, path, dataPropertyName, encoding, append, createDirectories | result, bytes | value, fileName, path, dataPropertyName, encoding, append, createDirectories |
| 98 | `core.io.xml` | XML | IO | L / M / - | value | mode, dataPropertyName, destinationField, attrkey, charkey, explicitArray, explicitRoot, ignoreAttrs, mergeAttrs, normalize, normalizeTags, trim, cdata, headless, rootName, allowSurrogateChars | result | value, mode, dataPropertyName, destinationField, attrkey, charkey, explicitArray, explicitRoot, ignoreAttrs, mergeAttrs, normalize, normalizeTags, trim, cdata, headless, rootName, allowSurrogateChars |
| 99 | `core.loop.foreach` | Foreach loop | Loop | L / M / - | — | — | results, completed, iterations, broken, state, item | maxIterations, condition, itemPort, resultPort, statePort, slice |
| 100 | `core.loop.until` | Until loop | Loop | L / M / - | — | — | state, iterations, body | maxIterations, condition, statePort, inputPort, outputPort |
| 101 | `core.loop.while` | While loop | Loop | L / M / - | — | — | state, iterations, body | maxIterations, condition, statePort, inputPort, outputPort |
| 102 | `core.storage.awsS3` | AWS S3 | Storage | L / M / - | value | operation, key, targetKey, content, contentType, encoding, metadataValues, prefix, cursor, limit, urlOperation, expiresInSeconds, bucket, sourceId, region, endpoint, forcePathStyle | result, value, contentLength, contentType | operation, key, targetKey, content, contentType, encoding, metadataValues, prefix, cursor, limit, urlOperation, expiresInSeconds, value, bucket, sourceId, region, endpoint, forcePathStyle, credentialRef |
| 103 | `core.storage.azureStorage` | Azure Storage | Storage | L / M / - | value | operation, key, targetKey, content, contentType, encoding, metadataValues, prefix, cursor, limit, urlOperation, expiresInSeconds, container, sourceId, accountName, endpoint | result, value, contentLength, contentType | operation, key, targetKey, content, contentType, encoding, metadataValues, prefix, cursor, limit, urlOperation, expiresInSeconds, value, container, sourceId, accountName, endpoint, credentialRef |
| 104 | `core.storage.googleCloudStorage` | Google Cloud Storage | Storage | L / M / - | value | operation, key, targetKey, content, contentType, encoding, metadataValues, prefix, cursor, limit, urlOperation, expiresInSeconds, bucket, sourceId, projectId, apiEndpoint | result, value, contentLength, contentType | operation, key, targetKey, content, contentType, encoding, metadataValues, prefix, cursor, limit, urlOperation, expiresInSeconds, value, bucket, sourceId, projectId, apiEndpoint, credentialRef |
| 105 | `core.storage.microsoftSql` | Microsoft SQL Server | Storage | L / M / - | value | host, port, database, username, ssl, acceptSelfSigned, sql, parameters | result, rows, rowCount | host, port, database, username, ssl, acceptSelfSigned, sql, parameters, value, credentialRef |
| 106 | `core.storage.mySql` | MySQL | Storage | L / M / - | value | host, port, database, username, ssl, acceptSelfSigned, sql, parameters | result, rows, rowCount | host, port, database, username, ssl, acceptSelfSigned, sql, parameters, value, credentialRef |
| 107 | `core.storage.postgres` | PostgreSQL | Storage | L / M / - | value | host, port, database, username, ssl, acceptSelfSigned, sql, parameters | result, rows, rowCount | host, port, database, username, ssl, acceptSelfSigned, sql, parameters, value, credentialRef |
| 108 | `core.storage.rabbitmq` | RabbitMQ | Storage | L / M / - | — | mode, queue, exchange, exchangeType, routingKey, host, port, username, vhost, ssl, value | result, target | mode, queue, exchange, exchangeType, routingKey, host, port, username, vhost, ssl, value, credentialRef |
| 109 | `core.storage.redis` | Redis | Storage | L / M / - | — | operation, host, port, username, database, tls, prefix, key, value, ttlSeconds, pattern, channel, section | result, value, count | operation, host, port, username, database, tls, prefix, key, value, ttlSeconds, pattern, channel, section, credentialRef |
| 110 | `core.storage.s3` | S3 | Storage | L / M / - | value | operation, key, targetKey, content, contentType, encoding, metadataValues, prefix, cursor, limit, urlOperation, expiresInSeconds, bucket, sourceId, region, endpoint, forcePathStyle | result, value, contentLength, contentType | operation, key, targetKey, content, contentType, encoding, metadataValues, prefix, cursor, limit, urlOperation, expiresInSeconds, value, bucket, sourceId, region, endpoint, forcePathStyle, credentialRef |
| 111 | `core.trigger.chat` | Chat trigger | Trigger | L / M / - | — | — | message, sessionId, userId | — |
| 112 | `core.trigger.error` | Error trigger | Trigger | L / M / - | payload | — | payload, execution, workflow, error | payload |
| 113 | `core.trigger.event` | Event trigger | Trigger | L / M / - | — | — | payload | — |
| 114 | `core.trigger.executeWorkflow` | Execute Workflow Trigger | Trigger | L / M / - | payload | schema | result | payload, schema |
| 115 | `core.trigger.form` | Form trigger | Trigger | L / M / - | schema | — | payload | schema |
| 116 | `core.trigger.manual` | Manual trigger | Trigger | L / M / - | — | — | payload | — |
| 117 | `core.trigger.postgres` | Postgres trigger | Trigger | L / M / - | channel | host, port, database, username, ssl, acceptSelfSigned, jsonParseBody, timeoutMs | payload, message, channel | host, port, database, username, channel, ssl, acceptSelfSigned, jsonParseBody, timeoutMs, credentialRef |
| 118 | `core.trigger.rabbitmq` | RabbitMQ trigger | Trigger | L / M / - | queue | exchange, exchangeType, routingKey, host, port, username, vhost, ssl, jsonParseBody, timeoutMs | payload, message, queue, properties | queue, exchange, exchangeType, routingKey, host, port, username, vhost, ssl, jsonParseBody, timeoutMs, credentialRef |
| 119 | `core.trigger.redis` | Redis trigger | Trigger | L / M / - | channels | host, port, username, database, tls, prefix, jsonParseBody, timeoutMs | payload, message, channel | channels, host, port, username, database, tls, prefix, jsonParseBody, timeoutMs, credentialRef |
| 120 | `core.trigger.schedule` | Schedule trigger | Trigger | L / M / - | cron | — | payload | cron |
| 121 | `core.trigger.sse` | SSE trigger | Trigger | L / M / - | url | jsonParseBody, timeoutMs | payload, message, event, id | url, jsonParseBody, timeoutMs, credentialRef |
| 122 | `core.trigger.webhook` | Webhook trigger | Trigger | L / M / - | schema | — | payload | schema |
| 123 | `core.trigger.workflow` | Workflow trigger | Trigger | L / M / - | event | events | payload, event, timestamp, workflowId | events, event, payload, timestamp, workflowId |
| 124 | `core.flow.delay` | Delay | Utility | L / M / - | value | timeoutMs | value | value, timeoutMs |
| 125 | `core.flow.log` | Log | Utility | L / M / - | value | level | value | value, message, level |
| 126 | `core.utility.code` | Code | Utility | L / M / - | code | defaultCode | result | code, data, timeoutMs, defaultCode, language |
| 127 | `core.utility.log` | Utility Log | Utility | L / M / - | value | level | value | value, message, level |
| 128 | `core.utility.map` | Map | Utility | L / M / - | value | expression | result, count | value, expression |

## Summary by category

| Category | Count | Kinds |
|:--|--:|:--|
| Agent | 39 | `core.agent`, `core.agent.chain.basic`, `core.agent.chain.qa`, `core.agent.chain.summarization`, `core.agent.chunking`, `core.agent.delegationHook`, `core.agent.embedding`, `core.agent.guardrail`, `core.agent.hitl`, `core.agent.hook`, `core.agent.informationExtractor`, `core.agent.inputProcessor`, `core.agent.langchainCode`, `core.agent.memory`, `core.agent.memorySelector`, `core.agent.outputProcessor`, `core.agent.rerank`, `core.agent.response.discord`, `core.agent.response.slack`, `core.agent.response.teams`, `core.agent.response.telegram`, `core.agent.retriever`, `core.agent.sandbox`, `core.agent.scorer`, `core.agent.scorerSelector`, `core.agent.skill`, `core.agent.skillSelector`, `core.agent.structuredOutputParser`, `core.agent.subAgent`, `core.agent.tool`, `core.agent.toolDeny`, `core.agent.toolSelector`, `core.agent.trigger.discord`, `core.agent.trigger.mcp`, `core.agent.trigger.slack`, `core.agent.trigger.teams`, `core.agent.trigger.telegram`, `core.agent.vectorStore`, `core.agent.voice` |
| Boundary | 2 | `result`, `value` |
| Comms | 8 | `core.comms.discord`, `core.comms.emailSend`, `core.comms.gmail`, `core.comms.microsoftOutlook`, `core.comms.slack`, `core.comms.teams`, `core.comms.telegram`, `core.comms.whatsApp` |
| Data | 14 | `core.data.aggregate`, `core.data.compareDatasets`, `core.data.dataTable`, `core.data.dateTime`, `core.data.filter`, `core.data.itemLists`, `core.data.limit`, `core.data.merge`, `core.data.removeDuplicates`, `core.data.renameKeys`, `core.data.set`, `core.data.sort`, `core.data.splitOut`, `core.data.summarize` |
| DevOps | 6 | `core.devops.crypto`, `core.devops.executeCommand`, `core.devops.ftp`, `core.devops.github`, `core.devops.gitlab`, `core.devops.jwt` |
| Flow Control | 6 | `core.flow.break`, `core.flow.errorBoundary`, `core.flow.executeSubWorkflow`, `core.flow.humanApproval`, `core.flow.if`, `core.flow.switch` |
| IO | 23 | `core.io.airtable`, `core.io.confluence`, `core.io.convertToFile`, `core.io.extractFromFile`, `core.io.googleCalendar`, `core.io.googleDocs`, `core.io.googleSheets`, `core.io.graphql`, `core.io.html`, `core.io.htmlExtract`, `core.io.httpRequest`, `core.io.jira`, `core.io.markdown`, `core.io.microsoftExcel`, `core.io.microsoftSharePoint`, `core.io.readBinaryFile`, `core.io.readBinaryFiles`, `core.io.readPDF`, `core.io.readWriteFile`, `core.io.respondToWebhook`, `core.io.spreadsheetFile`, `core.io.writeBinaryFile`, `core.io.xml` |
| Loop | 3 | `core.loop.foreach`, `core.loop.until`, `core.loop.while` |
| Storage | 9 | `core.storage.awsS3`, `core.storage.azureStorage`, `core.storage.googleCloudStorage`, `core.storage.microsoftSql`, `core.storage.mySql`, `core.storage.postgres`, `core.storage.rabbitmq`, `core.storage.redis`, `core.storage.s3` |
| Trigger | 13 | `core.trigger.chat`, `core.trigger.error`, `core.trigger.event`, `core.trigger.executeWorkflow`, `core.trigger.form`, `core.trigger.manual`, `core.trigger.postgres`, `core.trigger.rabbitmq`, `core.trigger.redis`, `core.trigger.schedule`, `core.trigger.sse`, `core.trigger.webhook`, `core.trigger.workflow` |
| Utility | 5 | `core.flow.delay`, `core.flow.log`, `core.utility.code`, `core.utility.log`, `core.utility.map` |
