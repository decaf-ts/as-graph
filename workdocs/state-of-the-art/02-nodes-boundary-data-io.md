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

