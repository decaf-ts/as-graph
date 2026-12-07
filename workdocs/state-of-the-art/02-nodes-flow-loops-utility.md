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

