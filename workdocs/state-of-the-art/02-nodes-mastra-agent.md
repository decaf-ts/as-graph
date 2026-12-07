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

