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
