[![Banner](./workdocs/assets/decaf-logo.svg)](https://decaf-ts.github.io/as-graph/)
## Decaf-ts graph

Workflow document model, node catalogue and reference execution engine for Decaf graph workflows


![Licence](https://img.shields.io/github/license/decaf-ts/as-graph.svg?style=plastic)
![GitHub language count](https://img.shields.io/github/languages/count/decaf-ts/as-graph?style=plastic)
![GitHub top language](https://img.shields.io/github/languages/top/decaf-ts/as-graph?style=plastic)

[![Build & Test](https://github.com/decaf-ts/as-graph/actions/workflows/jest-coverage.yaml/badge.svg?event=pull_request)](https://github.com/decaf-ts/as-graph/actions/workflows/jest-coverage.yaml)
[![CodeQL](https://github.com/decaf-ts/as-graph/actions/workflows/codeql-analysis.yml/badge.svg)](https://github.com/decaf-ts/as-graph/actions/workflows/codeql-analysis.yml)[![Snyk Analysis](https://github.com/decaf-ts/as-graph/actions/workflows/snyk-analysis.yaml/badge.svg)](https://github.com/decaf-ts/as-graph/actions/workflows/snyk-analysis.yaml)
[![Release](https://github.com/decaf-ts/as-graph/actions/workflows/release-on-merge-pr.yml/badge.svg?event=pull_request)](https://github.com/decaf-ts/as-graph/actions/workflows/release-on-merge-pr.yml)

![Open Issues](https://img.shields.io/github/issues/decaf-ts/as-graph.svg)
![Closed Issues](https://img.shields.io/github/issues-closed/decaf-ts/as-graph.svg)
![Pull Requests](https://img.shields.io/github/issues-pr-closed/decaf-ts/as-graph.svg)
![Maintained](https://img.shields.io/badge/Maintained%3F-yes-green.svg)

![Forks](https://img.shields.io/github/forks/decaf-ts/as-graph.svg)
![Stars](https://img.shields.io/github/stars/decaf-ts/as-graph.svg)
![Watchers](https://img.shields.io/github/watchers/decaf-ts/as-graph.svg)

![Node Version](https://img.shields.io/badge/dynamic/json.svg?url=https%3A%2F%2Fraw.githubusercontent.com%2Fdecaf-ts%2Fas-graph%2Fmaster%2Fpackage.json&label=Node&query=$.engines.node&colorB=blue)
![NPM Version](https://img.shields.io/badge/dynamic/json.svg?url=https%3A%2F%2Fraw.githubusercontent.com%2Fdecaf-ts%2Fas-graph%2Fmaster%2Fpackage.json&label=NPM&query=$.engines.npm&colorB=purple)

Documentation [here](https://decaf-ts.github.io/as-graph/), Test results [here](https://decaf-ts.github.io/as-graph/workdocs/reports/html/test-report.html) and Coverage [here](https://decaf-ts.github.io/as-graph/workdocs/reports/coverage/lcov-report/index.html)



### Description

`@decaf-ts/as-graph` is the graph module for Decaf: a framework-neutral **workflow document
model**, a trusted **node catalogue**, and a reference **execution engine** that runs canonical
workflow documents.

It exists so that graph authoring (the editor/UI) and graph execution (the backend) share one
authoritative contract instead of two drifting copies. The same manifest a UI renders in a node palette
is the manifest the backend validator resolves against, and the same workflow document a UI saves is the
document the backend executes.

The module is split into multiple public entry points:

| Entry point | Contents | Audience |
| --- | --- | --- |
| `@decaf-ts/as-graph` | Engine, planning, validation, auth, loops, pinning, run lifecycle, value store, and the engine-neutral built-in node classes (Mastra-dependent node classes ship only from `@decaf-ts/as-graph/mastra/nodes`) | Backend / Node.js |
| `@decaf-ts/as-graph/shared` | Decorated-node/workflow metadata contracts, the canonical workflow document and its (de)serialization, manifest catalogue types, frontend-safe execution-state contracts | UI + backend |
| `@decaf-ts/as-graph/nest` | NestJS controllers, services, models and dynamic module hosting the engine over HTTP/SSE | NestJS backend |
| `@decaf-ts/as-graph/ram` | Adapter-backed persistence: the run/run-event/value model classes (`GraphRunModel`, `GraphRunEventModel`, `GraphValueModel`), their `@repository()` classes, and the `RamGraphRunStore` / `RamGraphRunEventStore` stores | Backend / Node.js |
| `@decaf-ts/as-graph/workflows` | Engine-neutral demo workflow fixture registry (`basicWorkflowFixtures`) plus the shared fixture types/builders — demo/test content, not part of the engine contract | Demo / test |
| `@decaf-ts/as-graph/workflows/mastra` | Mastra capability fixture registry (`mastraWorkflowFixtures`), composite workflows, deterministic host fakes, and the `MASTRA_FEATURE_CAPABILITIES` coverage matrix | Demo / test |

#### The shared-vs-engine boundary rule

**NOTHING backend-specific may live in `shared`.** The `shared` entry point must stay importable
from a browser bundle, so it contains only code the UI must also know about: metadata contracts,
the document model, manifests, schemas, constants, and frontend-safe execution-state projections. It
must never import — directly or transitively — the execution engine, the planner, the run lifecycle, the
value store, Node built-ins, or NestJS. The standard export (`.`) builds on `shared` and adds the
backend-only machinery.

The boundary is enforced by construction:

- `src/shared/**` imports only from `src/shared/**` (plus the Decaf UI/decoration packages), never
  from `src/engine/**`, `src/node/**`, `src/nest/**`, `src/ram/**`, or `src/log/**`.
- `src/index.ts` re-exports `./engine` and `./node`; the engine imports `shared`, never the reverse.
  The dedicated `./ram` export is backend-only and is imported by the `nest` wiring, never by `shared`.

#### Folder structure

```text
src/
├── shared/     # UI-known contracts; import from "@decaf-ts/as-graph/shared"
│   ├── graph/
│   │   ├── document/     # canonical workflow document, builder, reader, (de)serializer
│   │   ├── catalog/      # node manifests, schemas, parameter/port declarations
│   │   ├── decorators.ts # @node, @graph, @port, @input, @output, @connection, @pinnable
│   │   ├── auth.ts       # namespace/role auth requirements carried on nodes and workflows
│   │   ├── constants.ts  # GraphKeys, statuses, visual states, event types
│   │   ├── reader.ts     # metadata readers (ports, nodes, workflows)
│   │   └── snapshot.ts   # frontend-safe execution snapshots
│   └── ui/               # shared UI metadata keys consumed by @decaf-ts/ui-decorators/graph
├── node/       # engine-neutral built-in @node classes, one folder per node: node/<category>/<sub>/<node>/node.ts
│               # (triggers, flow, data, io, storage, devops, comms, utility, boundary)
├── engine/     # execution engine (planning, validation, auth, credentials, loops, pinning, runs, store, catalog)
├── nest/       # NestJS HTTP/SSE wiring for the engine
├── ram/        # adapter-backed run/run-event persistence (RamGraphRunStore, RamGraphRunEventStore)
├── mastra/     # Mastra execution backend; mastra/nodes/ owns the Mastra-dependent node classes and registry
├── typeorm/    # durable Postgres adapter factory for the as-graph decaf tables
├── dagster/    # Dagster execution backend (host-injected DagsterClient port)
├── workflows/  # demo workflow registries: basic/ (engine-neutral fixtures, /workflows export)
│               # and mastra/ (Mastra capability fixtures + coverage matrix, /workflows/mastra export)
├── assets/     # locale JSON for @uielement strings (i18n/en.json, shipped via package files)
└── log/        # run-log channel
```

The graph **workflow document** is the single executable artifact. Decorated workflow classes are
compiled into a canonical `GraphWorkflowDocument` (`GraphDecoratedWorkflowCompiler` /
`GraphWorkflowDocumentBuilder`) before execution; the engine never executes a raw decorated definition.

#### Execution and persistence semantics

The document topology **is** the concurrency model: multiple `data` connections out of one output port
fan out and execute concurrently, and multiple connections into one input port fan in and are joined
before the target node runs. There is no dedicated `parallel` node kind (`core.data.merge` is a data-transform node, not an
execution branch merge). Node classes
carry their behaviour on the **instance** `execute` method (parameters are hydrated onto the instance
before it runs), and each kind is described by a `GraphNodeManifest` compiled from `@node`/`@input`/
`@output` metadata.

Before any node executes, `GraphAuthValidator` authorizes the authenticated principal against the
workflow's declared auth requirements and every plan node's required namespaces, and fails closed when
a declared requirement is not granted (see [NestJS](#nestjs) for how the principal reaches the engine).

Run lifecycle records, run event envelopes and cached/pinned values are persisted through
adapter-backed `@repository()` stores from the `@decaf-ts/as-graph/ram` export; the engine itself keeps
only per-execution runtime values in-process. The `InMemoryGraphRunStore`/`InMemoryGraphRunEventStore`
classes exported from the main entry point are in-process test doubles, not production persistence.

#### Architecture

The canonical document model and the engine execution flow are maintained as PlantUML sources under
`workdocs/uml/`; `npm run uml` renders them to PNGs in `workdocs/resources/` (generated images are
not committed):

- [Workflow document model (PlantUML)](./workdocs/uml/diagram.puml)
- [Engine execution flow (PlantUML)](./workdocs/uml/engine-execution.puml)


### How to Use

- [Initial Setup](./workdocs/tutorials/For%20Developers.md#_initial-setup_)
- [Installation](./workdocs/tutorials/For%20Developers.md#installation)
- [Scripts](./workdocs/tutorials/For%20Developers.md#scripts)
- [Linting](./workdocs/tutorials/For%20Developers.md#testing)
- [CI/CD](./workdocs/tutorials/For%20Developers.md#continuous-integrationdeployment)
- [Publishing](./workdocs/tutorials/For%20Developers.md#publishing)
- [Structure](./workdocs/tutorials/For%20Developers.md#repository-structure)
- [IDE Integrations](./workdocs/tutorials/For%20Developers.md#ide-integrations)
  - [VSCode(ium)](./workdocs/tutorials/For%20Developers.md#visual-studio-code-vscode)
  - [WebStorm](./workdocs/tutorials/For%20Developers.md#webstorm)
- [Considerations](./workdocs/tutorials/For%20Developers.md#considerations)
- [FAQ and known issues](#faq-and-known-issues)

#### Installation

```bash
npm install @decaf-ts/as-graph
```

#### Entry points

| Import | Contains |
| --- | --- |
| `@decaf-ts/as-graph` | Backend engine: `GraphExecutionEngine`, planning, validation, auth, loops, pinning, run lifecycle, value store, the built-in node classes, and the node-kind persistence service (`GraphNodeModelService`) |
| `@decaf-ts/as-graph/shared` | UI-known contracts: `@node`/`@graph`/`@port` decorators, the `@driver`/`@config`/`@observability` execution-selection decorators and contracts, the canonical `GraphWorkflowDocument` and its builder/reader/serializer, manifest catalogue types, the persistable `GraphNodeModel` catalogue row with its manifest converters, constants, and frontend-safe execution-state projections |
| `@decaf-ts/as-graph/nest` | NestJS HTTP/SSE wiring: catalogue, workflow persistence and run-lifecycle controllers |
| `@decaf-ts/as-graph/ram` | Adapter-backed persistence: `GraphRunModel`/`GraphRunEventModel`/`GraphValueModel` and their `@repository()` classes, the `GraphNodeRepository` node-kind rows, the `RamGraphRunStore`/`RamGraphRunEventStore` stores, and the `createRamGraphAdapter` helper |
| `@decaf-ts/as-graph/typeorm` | Durable production persistence: `createTypeormGraphAdapter({ dataSource })` — a `@decaf-ts/for-typeorm` Postgres adapter factory for the five as-graph decaf tables plus the mastra-layer decaf models (flavoured for the durable lane, `jsonb`-pinned structured columns, `synchronize: false`, bootstrap-owned DDL). See [Durable Postgres lane](#durable-postgres-lane-decaf-tsas-graphtypeorm) |
| `@decaf-ts/as-graph/mastra` | Mastra execution backend: `MastraGraphExecutionBackend`, the workflow compiler, condition/event bridges, schema converter, resume guard, and the Mastra capability table — plus the backend contract: `MastraModelSchemaConverter` (`mastraSchemaFromModel`/`mastraModelFromSchema`, the single decaf↔mastra schema conversion path over `@decaf-ts/as-zod`), `MastraStructuredOutput` (the JSON-safe structured-output definition/resolution contract), and `MastraEnvironment` (the `MASTRA__*` engine environment with the credential fail-closed gate). Runs canonical documents on a host-injected `@mastra/core` runtime (peer dependency `^1.77.0`; the capability manifest separately pins `MASTRA_PINNED_VERSION = "1.74.0"` as the reviewed engine contract), executing the RAG/sandbox kinds for real through `MastraRagStepHandlers` (fail-closed `GRAPH_MASTRA_RAG_UNAVAILABLE`/`GRAPH_MASTRA_EMBEDDING_UNAVAILABLE`/`GRAPH_MASTRA_SANDBOX_UNAVAILABLE`) and serving MCP deliveries behind the run-scoped C6 `MastraMcpDeliveryGuard` |
| `@decaf-ts/as-graph/mastra/nodes` | Mastra-only node-kind registry (SAA-1141): the authoritative list of `core.agent[.*]` kinds, each paired with its declaration class and the step-handler factory that owns it. `createMastraNodeStepHandlers` composes the backend's registered handler set from the host extension points; `auditMastraNodeCoverage` / `assertMastraNodeCoverage` prove zero missing implementations |
| `@decaf-ts/as-graph/dagster` | Dagster execution backend: `DagsterGraphExecutionBackend`, the workflow translator, event bridge, result mapper, capability table (`DAGSTER_CAPABILITY_TABLE`), and Dagster identifier/condition-grammar helpers. Driven through a host-injected `DagsterClient` port against the pinned engine contract (`1.13.25`; Dagster is Python-side, there is no JavaScript runtime dependency) |
| `@decaf-ts/as-graph/workflows` | Engine-neutral demo workflow fixtures (SAA-1549): the shared fixture types/builders plus the `basic/` registry (`basicWorkflowFixtures`) — demo/test content, not part of the engine contract. The local engine seeds only this registry |
| `@decaf-ts/as-graph/workflows/mastra` | Mastra capability fixtures (SAA-1549): one focused workflow per Mastra node kind, composite workflows, the deterministic host fakes, and the `MASTRA_FEATURE_CAPABILITIES` coverage matrix (`mastraWorkflowFixtures`). The mastra engine seeds only this registry; importing or booting the basic set never loads a Mastra node implementation |

The `exports` map in `package.json` is:

```jsonc
{
  "exports": {
    ".": {
      "import": { "types": "./lib/types/index.d.mts", "default": "./lib/esm/index.js" },
      "require": { "types": "./lib/types/index.d.cts", "default": "./lib/cjs/index.cjs" },
      "default": "./lib/esm/index.js"
    },
    "./workflows": {
      "import": { "types": "./lib/types/workflows/index.d.mts", "default": "./lib/esm/workflows/index.js" },
      "require": { "types": "./lib/types/workflows/index.d.cts", "default": "./lib/cjs/workflows/index.cjs" },
      "default": "./lib/esm/workflows/index.js"
    },
    "./workflows/mastra": {
      "import": { "types": "./lib/types/workflows/mastra/index.d.mts", "default": "./lib/esm/workflows/mastra/index.js" },
      "require": { "types": "./lib/types/workflows/mastra/index.d.cts", "default": "./lib/cjs/workflows/mastra/index.cjs" },
      "default": "./lib/esm/workflows/mastra/index.js"
    },
    "./shared": {
      "import": { "types": "./lib/types/shared/index.d.mts", "default": "./lib/esm/shared/index.js" },
      "require": { "types": "./lib/types/shared/index.d.cts", "default": "./lib/cjs/shared/index.cjs" },
      "default": "./lib/esm/shared/index.js"
    },
    "./nest": {
      "import": { "types": "./lib/types/nest/index.d.mts", "default": "./lib/esm/nest/index.js" },
      "require": { "types": "./lib/types/nest/index.d.cts", "default": "./lib/cjs/nest/index.cjs" },
      "default": "./lib/esm/nest/index.js"
    },
    "./ram": {
      "import": { "types": "./lib/types/ram/index.d.mts", "default": "./lib/esm/ram/index.js" },
      "require": { "types": "./lib/types/ram/index.d.cts", "default": "./lib/cjs/ram/index.cjs" },
      "default": "./lib/esm/ram/index.js"
    },
    "./typeorm": {
      "import": { "types": "./lib/types/typeorm/index.d.mts", "default": "./lib/esm/typeorm/index.js" },
      "require": { "types": "./lib/types/typeorm/index.d.cts", "default": "./lib/cjs/typeorm/index.cjs" },
      "default": "./lib/esm/typeorm/index.js"
    },
    "./mastra": {
      "import": { "types": "./lib/types/mastra/index.d.mts", "default": "./lib/esm/mastra/index.js" },
      "require": { "types": "./lib/types/mastra/index.d.cts", "default": "./lib/cjs/mastra/index.cjs" },
      "default": "./lib/esm/mastra/index.js"
    },
    "./mastra/nodes": {
      "import": { "types": "./lib/types/mastra/nodes/index.d.mts", "default": "./lib/esm/mastra/nodes/index.js" },
      "require": { "types": "./lib/types/mastra/nodes/index.d.cts", "default": "./lib/cjs/mastra/nodes/index.cjs" },
      "default": "./lib/esm/mastra/nodes/index.js"
    },
    "./dagster": {
      "import": { "types": "./lib/types/dagster/index.d.mts", "default": "./lib/esm/dagster/index.js" },
      "require": { "types": "./lib/types/dagster/index.d.cts", "default": "./lib/cjs/dagster/index.cjs" },
      "default": "./lib/esm/dagster/index.js"
    }
  }
}
```

#### Import-time registration and `sideEffects`

Importing `@decaf-ts/as-graph` performs its eager registration automatically; there is no separate setup step and no install/uninstall facade:

- the package root imports `log/LogParameters`, registering the DECAF-48 run log attributes (`nodeId`, `workflowId`, `runId`, `user`) as `LogParameterDescriptor` entries in the shared logger registry (idempotent across re-imports and hot reloads);
- `shared/graph` loads `category-styles`, which registers the built-in category styles at module load and imports `overrides/overrides`; that module attaches `RenderingEngine.prototype.renderAsNode` and `Metadata.nodes` / `Metadata.workflows`;
- `mastra/MastraPersistence` runs `repairCoreFsCurrentFlavourSideEffect()` at import to recover the core `fs` current flavour when no adapter is registered.

`package.json#sideEffects` lists the twelve executing ESM/CJS entries — root `index`, `log/LogParameters`, `shared/graph/category-styles`, `shared/graph/overrides/index`, `shared/graph/overrides/overrides`, and `mastra/MastraPersistence` — so bundlers such as esbuild retain them while unused exports still tree-shake. `@decaf-ts/as-graph` does not call `Metadata.registerLibrary`, so importing it adds no library version entry.

#### Shared vs. engine boundary

Import UI-known code from `@decaf-ts/as-graph/shared` and backend code from
`@decaf-ts/as-graph`. **Nothing backend-specific may live in `shared`**: the shared entry point is
imported by browser bundles, so it must stay free of the engine, planner, run lifecycle, value store,
Node built-ins, and NestJS. See [Description](#description) for the full rule.

#### Defining a node

A node kind is a `@node`-decorated class extending `GraphNode<INPUT, OUTPUT>`. Decorated properties
declare its ports, and the **instance** `execute` method carries its behaviour. Configuration
properties are `@input`-decorated model properties rendered through for-angular webcomponents —
`@uielement("ngx-decaf-crud-field", …)` for plain fields — whose `label`/`placeholder` are locale keys
resolved from the locale assets (see [Built-in node kinds](#built-in-node-kinds)). Output ports are
data, not configuration, so they carry only `@output`:

```typescript
import { model, required } from "@decaf-ts/decorator-validation";
import { uielement } from "@decaf-ts/ui-decorators";
import { node, input, output } from "@decaf-ts/as-graph/shared";
import { GraphNode } from "@decaf-ts/as-graph";
import type {
  GraphExecutionValues,
  GraphNodeExecutionRequest,
} from "@decaf-ts/as-graph";

interface DoubleNodeInput {
  value: unknown;
}

interface DoubleNodeOutput {
  out: unknown;
}

@node("example.double", {
  kind: "example.double",
  category: "Utility",
  labels: ["example", "math"],
})
@model()
export class DoubleNode extends GraphNode<DoubleNodeInput, DoubleNodeOutput> {
  override execute(
    request: GraphNodeExecutionRequest<DoubleNodeInput>
  ): GraphExecutionValues {
    return { out: Number(request.inputs["value"]) * 2 };
  }

  @required()
  @uielement("ngx-decaf-crud-field", { label: "example.double.value.label" })
  @input({ handle: "value" })
  value!: unknown;

  @required()
  @output({ handle: "out" })
  out!: unknown;
}
```

The class is both the published manifest source and the executable behaviour: the catalogue compiles
the `@node`/`@input`/`@output` metadata into a `GraphNodeManifest` with `graphNodeManifest` and pairs
it with the class's `execute` through a `GraphNodeRegistration`. The executor instantiates the class
and invokes the instance `execute` (the built-in registrations hydrate the executing node's
`parameters` onto the instance first, so `execute` can read its own configuration as `this.*`):

```typescript
import {
  GraphNodeCatalogue,
  defineGraphNode,
  graphNodeConfig,
  registerBuiltInGraphNodes,
} from "@decaf-ts/as-graph";
import { graphNodeManifest } from "@decaf-ts/as-graph/shared";
import type { Constructor } from "@decaf-ts/decoration";
import { DoubleNode } from "./double-node";

const catalogue = new GraphNodeCatalogue();
registerBuiltInGraphNodes(catalogue); // the built-in node kinds
catalogue.register(
  defineGraphNode({
    // GraphNode subclasses inherit a protected constructor; the manifest
    // compiler only reads decorator metadata, so widen the class type here.
    manifest: graphNodeManifest(DoubleNode as unknown as Constructor, {
      name: "Double",
    }),
    executor: {
      execute: (request, context) =>
        DoubleNode.instantiate(graphNodeConfig(context.node)).execute(
          request,
          context
        ),
    },
  })
);
```

#### Built-in node kinds

The built-in kinds are declared one folder per node under
`node/<category>/<sub>/<node>/node.ts` and are registered from their `@node` metadata:

| Group | Kinds |
| --- | --- |
| Triggers | `core.trigger.manual`, `core.trigger.webhook`, `core.trigger.schedule`, `core.trigger.event`, `core.trigger.form`, `core.trigger.chat`, `core.trigger.executeWorkflow`, `core.trigger.error`, `core.trigger.workflow`, `core.trigger.rabbitmq`, `core.trigger.redis`, `core.trigger.sse`, `core.trigger.postgres`, `core.trigger.imap`, `core.trigger.rss`, `core.trigger.ical`, `core.trigger.file` |
| Flow | `core.flow.if`, `core.flow.switch`, `core.flow.delay`, `core.flow.errorBoundary`, `core.flow.humanApproval`, `core.flow.log`, `core.flow.break`, `core.flow.stopAndError`, `core.flow.executeSubWorkflow` |
| Data | `core.data.set`, `core.data.merge`, `core.data.filter`, `core.data.splitOut`, `core.data.dateTime`, `core.data.dataTable`, `core.data.limit`, `core.data.sort`, `core.data.renameKeys`, `core.data.aggregate`, `core.data.itemLists`, `core.data.compareDatasets`, `core.data.summarize`, `core.data.removeDuplicates` |
| IO | `core.io.httpRequest`, `core.io.respondToWebhook`, `core.io.extractFromFile`, `core.io.readPDF`, `core.io.readWriteFile`, `core.io.googleSheets`, `core.io.airtable`, `core.io.spreadsheetFile`, `core.io.graphql`, `core.io.convertToFile`, `core.io.html`, `core.io.htmlExtract`, `core.io.markdown`, `core.io.xml`, `core.io.readBinaryFile`, `core.io.readBinaryFiles`, `core.io.writeBinaryFile`, `core.io.microsoftExcel`, `core.io.confluence`, `core.io.jira`, `core.io.googleDocs`, `core.io.microsoftSharePoint`, `core.io.googleCalendar`, `core.io.compression` |
| Storage | `core.storage.postgres`, `core.storage.mySql`, `core.storage.microsoftSql`, `core.storage.redis`, `core.storage.rabbitmq`, `core.storage.s3`, `core.storage.awsS3`, `core.storage.googleCloudStorage`, `core.storage.azureStorage` |
| DevOps | `core.devops.crypto`, `core.devops.jwt`, `core.devops.executeCommand`, `core.devops.ftp`, `core.devops.github`, `core.devops.gitlab`, `core.devops.totp`, `core.devops.ssh`, `core.devops.git` |
| Comms | `core.comms.slack`, `core.comms.telegram`, `core.comms.teams`, `core.comms.gmail`, `core.comms.emailSend`, `core.comms.discord`, `core.comms.whatsApp`, `core.comms.microsoftOutlook` |
| Utility | `core.utility.code`, `core.utility.map`, `core.utility.log`, `core.utility.debug` |
| Loops | `core.loop.foreach`, `core.loop.while`, `core.loop.until`, `core.loop.batches` |
| Agent | `core.agent` (the agent node) and its `core.agent.*` family kinds: `core.agent.tool|toolSelector` (tools), `core.agent.hook|toolDeny|delegationHook` (hooks), `core.agent.skill|skillSelector` (skills), `core.agent.sandbox` (sandbox), `core.agent.workspace` (workspace), `core.agent.knowledge` (knowledge bases), `core.agent.a2a` (agent-to-agent), `core.agent.scorer|scorerSelector` (scorers), `core.agent.memory|memorySelector` (memory), `core.agent.embedding|vectorStore|retriever|rerank|chunking` (RAG), `core.agent.chain.basic|qa|summarization` (RAG chains), `core.agent.inputProcessor|outputProcessor|guardrail|structuredOutputParser|informationExtractor|langchainCode` (processors), `core.agent.hitl` (human-in-the-loop), `core.agent.voice` (voice), `core.agent.trigger.mcp|slack|discord|telegram|teams` (triggers), `core.agent.response.slack|discord|telegram|teams` (channel responses). Every `core.agent[.*]` kind requires the mastra engine — the general (local) engine fails closed with `GRAPH_LOCAL_UNSUPPORTED_NODE_KIND`. The mastra-dependent `core.io.browser` node (browser automation) also requires the mastra engine |
| Boundary | `graph-input-value-node` (`GraphNode<void, …>` — reusable value node whose single `value` output may feed multiple targets), `graph-output-value-node` (`GraphNode<…, void>` — terminal sink whose `value` input receives the workflow result; it has **no output port** — the engine captures workflow outputs from the `$workflow` boundary edges into it) |

Storage, DevOps, Comms, and credential-bearing IO kinds resolve their credentials at execution time through the engine's ctx-bound
`GraphNodeCredentialResolver` (`GraphExecutionEngine.nodeCredentials`), backed by the `@decaf-ts/integrations` credential and
secret services. A node's `credentialRef` parameter holds a `{ credentialId, credentialType }` reference; the resolver loads the
credential record, validates its type, enabled state and expiry, then retrieves the secret by `secretName` through the model-backed
or filesystem-backed secret service. The retrieve call forwards the credential's tenant scope (`tenantId`, or the related
`tenant.id`) so tenant-scoped secrets resolve in the right namespace, and a credential's `allowedNodeKinds` allow-list is
enforced against the executing node kind. Provider selection prefers a host-supplied secret-service registry, falls back to
`model`/`filesystem`, and uses the configured `defaultProvider` when the record names none. Graph credentials are created through
`GraphNodeCredentialService` (`usage: "user" | "infra"` selects Model/Filesystem by default, with per-type `providerOverrides`),
and hosts wire the resolver by passing `GraphNodeCredentialServices` as the engine's `nodeCredentials`. A missing/unconfigured
resolver fails closed with `GRAPH_CREDENTIAL_SERVICE_UNAVAILABLE` and an unsupported provider with
`GRAPH_CREDENTIAL_PROVIDER_UNSUPPORTED`; secrets are never stored in workflow documents. The
PostgreSQL, MySQL, and Microsoft SQL kinds require the matching TypeORM driver (`pg`, `mysql2`, `mssql`); like `amqplib`, `eventsource`, `pdf-parse`, `isolated-vm` and the cloud blob SDKs, these are declared as `devDependencies` for this repo's tests, not `dependencies`/`optionalDependencies`, so a consuming host must install the driver packages it uses. The Comms, DevOps, and IO kinds delegate to the service classes in `@decaf-ts/integrations` where applicable (`comms/{slack,telegram,teams,gmail,email,discord,whatsapp,outlook}`, `devops/{github,gitlab}`, `core.devops.ftp` via `@decaf-ts/integrations/sftp`, `io/{google-sheets,airtable,graphql,confluence,jira,google-docs,microsoft-excel,microsoft-sharepoint}`, and `core.io.googleCalendar` via `@decaf-ts/integrations/calendar/google-calendar`); the Stage 5 stream triggers connect directly through their thin client libraries — `core.trigger.rabbitmq`/`core.storage.rabbitmq` over `amqplib`, `core.trigger.redis` over the `@decaf-ts/integrations/redis` adapter (same connection handling as `core.storage.redis`), `core.trigger.sse` over the `eventsource` client, and `core.trigger.postgres` over `pg` with the same TLS policy as `core.storage.postgres`. `core.devops.crypto` and `core.devops.jwt` use `@decaf-ts/crypto`, `core.devops.executeCommand` runs a local `child_process`, and `core.io.spreadsheetFile` is local parsing/writing with no network service.

There is no structural `parallel` node kind: the graph itself parallelizes on multiple connections
to an output port (native fan-out) and syncs on multiple connections into an input port (native
fan-in). `core.data.merge` is a data-transform node for joining value arrays, not an execution
branch merge. Data nodes use array-in/array-out values (no n8n item model); `core.data.dataTable`
persists cross-run rows through the engine's data-table repository, and
`core.io.respondToWebhook` correlates responses by `runId`. Notable per-node properties:

- `core.utility.code` — `timeoutMs` (node property forwarded to the code sandbox evaluator) and the
  `code` editor field (`@uielement("code-editor", …)`).
- `core.flow.executeSubWorkflow` — `workflowId` or an inline `workflow` document; child runs inherit
  `parentRunId` and return the child `result`, `outputs`, and `childRunId`.
- `core.io.readPDF` — requires the `pdf-parse` dependency; returns extracted text plus per-page text.
- `core.data.dataTable` — operations `insert|upsert|get|list|delete|clear` over a named table.
- `core.trigger.schedule` — `cron`, mapped to the for-angular Cron input
  (`@uielement("app-cron-selector-field", …)`), with timezone support.
- `core.trigger.form` / `core.trigger.webhook` — `schema`, a `ModelBuilder`-produced model rendered
  with the for-angular model-builder webcomponent (`@uielement("ngx-decaf-model-builder", …)`); the
  resulting `payload` output is a plain data port.
- `core.agent` — the mastra agent node. Every mastra agent option is a first-class CRUD field
  (`name`, `description`, `instructions`, `skillsFormat`, `maxRetries`, `structuredOutput`, and the
  advanced `agentOptions` passthrough), the `prompt` input accepts placeholder expressions like
  `{{ $input.brief }}`, and the LLM is carried as **config** via the `modelAdapter` parameter
  (`provider`, `modelId`, optional `credentialRef` credential reference — resolved by document
  validation stage 8 — plus optional `modelSettings`); there is no model-provider node kind, and the
  bottom `model`/`workspace` connections stay for explicit wiring only. Its structural dependencies
  are dedicated connection zones — `memory` bottom-left, `scorers` top-right, `embedding`
  bottom-right, `hooks`/`sandbox` top-middle, `tools`/`skill` bottom-middle, and the processor
  zones `inputProcessors`/`outputProcessors` — each accepting only
  the matching family node's connection (same-category rule).
- Stream triggers (`core.trigger.rabbitmq`, `core.trigger.redis`, `core.trigger.sse`,
  `core.trigger.postgres`) — wait for exactly one event inside the executor: the run
  service starts the run, the trigger subscribes (queue consume, pub/sub channel
  patterns, SSE endpoint, Postgres `LISTEN`), and the run continues on the first
  event. The wait honours `timeoutMs` (default 30 s) and the run's abort signal
  (`GRAPH_TRIGGER_ABORTED`), the subscription is always cleaned up, and one
  message per run is consumed and acknowledged immediately.
- `core.storage.rabbitmq` — the producer pairing node for `core.trigger.rabbitmq`:
  publishes a message to a queue or a topic exchange (exchange type defaults to
  `topic`) over `amqplib`; a message published to the same queue/exchange fires
  the trigger. `core.storage.redis` with `operation: "publish"` is the producer
  side of `core.trigger.redis` (same channel prefix scoping).
- `core.trigger.error` — payloadless entrypoint of an error workflow; normalizes
  the failure payload delivered through the run/event boundary into the
  `execution`/`workflow`/`error` blocks. `core.trigger.workflow` — starts a run
  on the workflow's own `activate`/`update` lifecycle events; a delivered event
  outside the configured list fails closed.
- `core.io.readBinaryFile` / `core.io.readBinaryFiles` (glob) / `core.io.writeBinaryFile` —
  binary payloads (`base64` data + mime type, `utf8`/`base64`/`auto` decoding)
  confined to the same `GRAPH_FILE_IO_BASE` root as `core.io.readWriteFile`
  (traversal and forbidden-directory escapes fail closed with
  `GRAPH_FILE_PATH_FORBIDDEN`).

`@uielement` labels and placeholders are locale keys, not hardcoded strings: the strings live in
`assets/i18n/en.json`, shipped in the published package.

#### Building a workflow document

Workflow documents are canonical `GraphWorkflowDocument`s built with the fluent
`GraphWorkflowDocumentBuilder`. A document declares its boundary ports, its node instances and the
`data` edges that route values between them:

```typescript
import { GraphWorkflowDocumentBuilder } from "@decaf-ts/as-graph/shared";

const document = new GraphWorkflowDocumentBuilder("double", "Double")
  .addInput({ id: "x", label: "x" })
  .addOutput({ id: "result", label: "Result" })
  .addNode({ id: "doubler", kind: "example.double", parameters: {} })
  .addEdge({
    id: "e1",
    type: "data",
    source: { scope: "workflow", port: "x" },
    target: { scope: "node", nodeId: "doubler", port: "value" },
  })
  .addEdge({
    id: "e2",
    type: "data",
    source: { scope: "node", nodeId: "doubler", port: "out" },
    target: { scope: "workflow", port: "result" },
  })
  .build();
```

`build()` validates the document (unique ids, valid endpoints, JSON-safe values) and freezes a
defensive copy. Decorated workflow classes can be compiled into the same shape with
`GraphDecoratedWorkflowCompiler`. Use `graphWorkflowDocumentSerializer` /
`graphWorkflowDocumentDeserializer` for save/load round-trips.

#### Executing a workflow document

`GraphExecutionEngine` is a Decaf `ClientBasedService`: construct it with no arguments and pass its
`GraphExecutionEngineConfig` to `await engine.boot(config)`. `execute(document, inputs)` validates the
document through the nine-stage gate, authorizes the principal against the workflow's and every node's
declared namespaces/roles (fail closed on ungranted requirements), resolves it against the trusted
catalogue, plans it into topological layers, and executes them. It returns a `GraphExecutionResult`
with per-node results and the workflow outputs:

```typescript
import {
  GraphExecutionEngine,
  GraphNodeExecutorRegistry,
  GraphNodeCatalogue,
  registerBuiltInGraphNodes,
} from "@decaf-ts/as-graph";
import { createRamGraphAdapter } from "@decaf-ts/as-graph/ram";

const catalogue = new GraphNodeCatalogue();
registerBuiltInGraphNodes(catalogue);
// register custom kinds on `catalogue` (see "Defining a node")

const registry = new GraphNodeExecutorRegistry(catalogue);
const adapter = await createRamGraphAdapter(); // or your production adapter
const engine = new GraphExecutionEngine();
await engine.boot({ registry, valueAdapter: adapter });

const result = await engine.execute(document, { x: 21 });

console.log(result.status);         // "succeeded"
console.log(result.outputs.result); // 42
console.log(result.nodeResults["doubler"].outputs); // { out: 42 }
```

The engine emits structured events (workflow/node/edge lifecycle, visual state changes and the run-log
channel) through Decaf's Observable pipeline. Register an observer with `engine.observe({ refresh })`.
Pinnable nodes are cached and replayed with `engine.pinNode(...)` / `engine.unpinNode(...)`.

#### Execution backends

`GraphExecutionEngine` delegates actual execution to a pluggable
`GraphExecutionBackend` — the engine's analogue of Decaf's persistence `Adapter`
seam. The facade always owns validation, catalogue resolution, authorization,
planning, event sequencing, and observer dispatch; a backend only runs the
resolved plan and/or canonical document and reports every transition through the
facade-owned event sink. It can never bypass the pre-execution gate.

The default backend is a fresh `LocalGraphExecutionBackend` (flavour `local`, the
built-in reference interpreter) per engine: it executes in-process, runs code-mode
surfaces host-side through the configured `codeSandboxEvaluator`, and backs the
engine-agnostic workflow listing/lookup with the `workflowStore` port from the
engine config. Remote/translated backends are supplied through
`GraphExecutionEngineConfig.backend` (initialize the backend with its own host
config first — see below).

Registration and lookup mirror Decaf's persistence-adapter registry through the
static `GraphExecutionBackendRegistry`: `register(flavour, backend)` (the built-in
backends self-register under their flavour on construction), `get(flavour?)`,
`getOrFail(flavour)`, `setCurrent(flavour)` / `current` / `currentFlavour`,
`list()`, and `clear()` (test isolation). The current flavour is never changed
implicitly — hosts opt into a non-default backend explicitly, so concurrently
booted engines never share per-run state.

A backend declares its contract to the facade:

| Declaration | Meaning |
| --- | --- |
| `local` | Whether the backend executes in-process. |
| `codeMode` | `"hostSide"` (code-mode surfaces run through the facade-owned sandbox evaluator) or `"unsupported"`. The facade fails closed with `GRAPH_CODE_MODE_UNSUPPORTED_BACKEND` before delegating a code-mode workflow to any backend that is not local and not `"hostSide"`. |
| `capabilities` | Optional `GraphBackendCapabilities` (`codeMode` plus `workflows: { list, get }`). When omitted, the facade derives them from the declared `codeMode` and the presence of the optional `listWorkflows`/`getWorkflow` methods (`resolveGraphBackendCapabilities`), so an unsupported operation is reported as `not_supported` instead of silently returning an empty result. |
| optional methods | `listWorkflows` / `getWorkflow` (workflow catalogue seam), `seedWorkflows` (workflow seeding seam), `cancel`, `resume`, `release`, `dispose`. |

Engine-level reads of the active backend: `engine.backend`,
`engine.backendCapabilities`, `engine.listWorkflows()` (active backend),
and the flavour-scoped `engine.listEngineWorkflows(flavour)` /
`engine.getEngineWorkflow(flavour, workflowId)` counterparts, which fail closed
with `GRAPH_EXECUTION_BACKEND_NOT_REGISTERED` (unknown flavour) or
`GRAPH_BACKEND_WORKFLOWS_NOT_SUPPORTED` (no listing/lookup support).

##### Per-workflow execution driver selection (`@driver` / `@config` / `@observability`)

A workflow class can select its execution driver, native profile, and feature toggles at authoring
time. Selection is **per workflow, resolved once at run admission**, never per node or mid-run.
`@driver`, `@config`, and `@observability` are workflow-class decorators from
`@decaf-ts/as-graph/shared`, applied alongside `@graph`:

```typescript
import { Model, model } from "@decaf-ts/decorator-validation";
import type { Constructor } from "@decaf-ts/decoration";
import {
  config,
  graph,
  graphDecoratedWorkflowCompiler,
} from "@decaf-ts/as-graph/shared";

@graph("nightly-etl")
@config({
  driver: (ctx) => (ctx.env["GRAPH_SHADOW"] === "1" ? "mastra" : "local"),
  profile: "native-throughput",
  fallback: "strict",
  observability: "sampled",
  observabilitySampleRate: 0.25,
  concurrency: 2,
  native: {
    events: { mode: "terminal", edgeEvents: false },
    telemetry: { spans: false, metrics: false },
  },
})
@model()
export class NightlyEtlWorkflow extends Model {}

// `@model()` classes have a protected constructor; the compiler reads only
// decorator metadata, so widen the class type here.
const document = graphDecoratedWorkflowCompiler(
  NightlyEtlWorkflow as unknown as Constructor
);
// document.settings.execution holds a JSON-safe {$resolver} reference + literal snapshot
```

`@driver(x)` is exactly `@config({ driver: x })` and `@observability(x)` is exactly
`@config({ observability: x })`; for example:

```typescript
@graph("weekly-report")
@driver("mastra")
@observability("full")
@model()
export class WeeklyReportWorkflow extends Model {}
```

All three merge into one execution record under `GraphKeys.EXECUTION` (never node display
metadata) in any order relative to `@graph`. Every `@config` field accepts a literal or a resolver
function `(context) => value | null | undefined | Promise<...>` evaluated once at admission. The
resolver context carries `workflowId`, the canonical `document`, optional `runId`/`tenant`/
`environment`, the deployment default, and a read-only `env`. Resolvers are trusted host code,
pure and side-effect free, bounded by a timeout of ~100 ms (`executionResolverTimeoutMs` on
`GraphExecutionEngineConfig`, default `100`). A resolver value of `undefined`/`null` falls through
to the next precedence level.

**Serialization.** Literal values are folded into `document.settings.execution`. A resolver-bearing
config is registered in the process-local `GraphExecutionResolverRegistry` under the stable
`<workflowTag>:execution` reference, **bound to the compiled document's workflow identity**; the
document stores only `{ "$resolver": "<ref>" }` plus a JSON-safe literal snapshot when one can be
derived. No function or code string ever enters the canonical document. At admission the reference
must identify a config registered in the current process and owned by the admitting document's
workflow identity: a malformed, cross-workflow, or unregistered reference fails closed with
`GRAPH_DRIVER_INVALID_SELECTOR` and is **never** silently downgraded to the persisted literal
snapshot. The snapshot is consulted only when the registered resolver returns `undefined`/`null`
(and then falls through to the deployment default). Legitimate decorator-compiled workflows
register their owning identity automatically. Workflow identity is self-asserted from the persisted
document (`document.id`/`name`) and the registry owner binding is persisted-document data;
out-of-band identity trust is the host's responsibility, and the blast radius is bounded because
resolver output is still validated selectors and authorization validates the document's own
namespaces/nodes.

**Precedence** (highest first): per-run operator override (`engine.execute(document, inputs, { driver })`
/ `GraphExecutionOptions.driver`) → decorator resolver or literal → persisted literal snapshot →
deployment default (`GRAPH_BACKEND_ENGINE`, default `local`). The run records `requestedEngineId`,
`effectiveEngineId`, `source`, `profile`, `fallbackUsed`, and any resolved selectors in
`result.metadata.execution`. A workflow that declares a selection or receives an override emits
one `DRIVER_SELECTED` admission event, plus `DRIVER_FALLBACK_USED` / `CONFIG_IGNORED` as applicable;
a workflow that opts into nothing keeps the deployment default and emits none.

**Selector validation.** Every selector is validated before use and fails closed with
`GRAPH_DRIVER_INVALID_SELECTOR` on a malformed literal or resolver-produced value: `driver` is a
non-empty string (or `auto`), `profile` is `native-balanced | native-throughput`, `observability`
is `off | sampled | full`, `observabilitySampleRate` is a finite number in `[0, 1]`, `concurrency`
is a finite number in `[1, GRAPH_MAX_NODE_CONCURRENCY]`, `replay`/`cacheLedger`/`pinning` are
booleans, and `native` is a plain object whose known sections are plain objects. `fallback` is
resolved through the fail-closed selection path and must be exactly `strict` or `default`; a
throwing `fallback` resolver fails `GRAPH_DRIVER_RESOLVER_FAILED` (it cannot downgrade the
policy), and a malformed literal `fallback` fails `GRAPH_DRIVER_INVALID_SELECTOR` under both
policies. Unsupported native C0/C1/C3 toggles keep failing
`GRAPH_DRIVER_FEATURE_UNSUPPORTED`. Concurrency validation splits by source and never clamps:
top-level `concurrency` accepts only a finite number in `[1, GRAPH_MAX_NODE_CONCURRENCY]`, so a
non-number, non-finite, zero, negative, fractional-below-1 (e.g. `0.5`), or above-cap value fails
`GRAPH_DRIVER_INVALID_SELECTOR`; `native.scheduler.concurrency` rejects a non-number, zero,
negative, or non-finite value with `GRAPH_DRIVER_FEATURE_UNSUPPORTED`, rejects a finite value above
`GRAPH_MAX_NODE_CONCURRENCY` (`64`) with `GRAPH_DRIVER_INVALID_SELECTOR`, and allows fractional
values in `(0, 1)` to pass resolver admission and fail closed later in the engine/backend.

**Applied per-workflow selectors.** `observability`, `observabilitySampleRate`, `replay`,
`cacheLedger`, and the top-level `pinning` selector are resolved, validated, serialized, recorded
on the run's execution selection/metadata, and **applied by the selected backend**.
`observabilitySampleRate` must be a finite number in `[0, 1]`; any other value fails admission with
`GRAPH_DRIVER_INVALID_SELECTOR`. The per-run observability decision is deterministic from the run
id via `graphObservabilityEnabled`: `off` disables, `full` enables, and `sampled` hashes the run id
against `sampleRate` (omitted defaults to `1`; `<= 0` never samples, `>= 1` always samples). With
no selector declared, today's full/enabled behaviour is preserved. Sampling is a deterministic
all-or-nothing run-level decision (no partial trace sampling) and applies where the backend
supports observability:

- Native/local: the decision gates per-node telemetry spans and duration metrics, combined with
  the existing `native.telemetry` toggles. Those toggles are independent: `telemetry.spans: false`
  disables only the `graph.node` span, `telemetry.metrics: false` disables only the
  `graph_node_duration_seconds` metric, and `observability: "off"` disables both. Top-level
  `pinning: false` suppresses pin reads and
  automatic pin writes. Pinning precedence is fail-closed: any explicit disabled source — caller
  `GraphExecutionOptions.pinning: false`, engine `defaultOptions.pinning: false`, or a document /
  environment `settings.execution` selector — resolves effective `pinning: false`; a document
  `settings.execution.pinning: true` can never re-enable pinning disabled by the operator or
  engine defaults. Native pin toggles merge fail-safe as well: caller/`defaultOptions`
  `nativeFeatures` are merged with the resolved workflow selection instead of being discarded when
  `settings.execution` exists, disabled toggles (`reads: false`, `fingerprints: false`,
  `writes: "off"`) from either source win, and an inherited parent execution preserves disabled
  caller native toggles. Admission fails closed with `GRAPH_DRIVER_FEATURE_UNSUPPORTED` and
  `unsupported: ["pinning"]` when the document declares pinnable nodes (`@pinnable` enabled),
  recursively checking loop bodies, errorBoundary `try`/`catch`/`finally` documents, and inline
  `core.flow.executeSubWorkflow` child documents (`documentHasPinnableNodes`). After planning,
  before any parent or child node executes, a recursive fail-closed guard walks the resolved plan
  tree even when the parent has no pin toggle disabled — top-level nodes, nested loop bodies,
  errorBoundary `try`/`catch`/`finally` documents, and inline or `workflowId`-referenced
  `core.flow.executeSubWorkflow` child documents (resolved through `engine.getWorkflow`), reading
  inline `workflow`/`workflowId` through `graphNodeConfig` (metadata → parameters → state
  precedence, matching node hydration). For each sub-workflow child it resolves the child
  document's own `settings.execution` selection (`resolveGraphExecution`), unions the child's
  disabled pin toggles with the inherited constraints, and validates and plans each nested
  document, descending recursively into its own loop, errorBoundary, and sub-workflow
  descendants; it rejects when any node is pinnable via document `@pinnable` or manifest-declared
  `pinnable` metadata (`GraphPinningPolicy.canPin`), including when the rejection comes from the
  child's own disabled pin selector. Otherwise it resolves. Default/`true` preserves existing
  behaviour. `native.pinning` (`DCFG-8/9/10`) remains separate and applies the same admission +
  recursive post-plan fail-closed checks. An `errorBoundary` treats
  `GRAPH_DRIVER_FEATURE_UNSUPPORTED` as non-catchable: the error is rethrown unchanged and the
  `catch` and `finally` bodies are skipped, so an error boundary cannot mask a fail-closed pinning
  guard.
- Mastra: the per-run observability decision is passed through Mastra's `RequestContext`; a config
  selector routes disabled/false runs to a `sampling: never` disabled observability instance and
  enabled/full/selected-sampled runs to the default instance. `replay: false` skips Mastra
  replay-snapshot recording; `cacheLedger: false` skips cache-ledger record/invalidate;
  `pinning: false` skips the run pin context (no pin reads or writes). Undefined/`true` preserves
  existing recording/pinning behaviour.

Resolved selectors are recorded in `result.metadata.execution` alongside requested/effective
engine ids, source, profile, and `fallbackUsed`. Effective `pinning` is fail-closed across
sources: any explicit disabled source — caller `GraphExecutionOptions.pinning: false`, engine
`defaultOptions.pinning: false`, or the document/environment selector — resolves `pinning: false`;
a document `settings.execution.pinning: true` can never re-enable pinning disabled by the
operator/defaults, and a parent's `pinning: false` is still forced onto sub-workflow children.
Nested loop bodies and errorBoundary
`try`/`catch`/`finally` bodies inherit the parent execution selection and effective options —
including caller-supplied `observability`, `replay`, `cacheLedger`, and `pinning: false` — plus the
parent's auth. Sub-workflow children remain their own runs and resolve their own driver selection,
their own disabled pin selector is prevalidated in the parent's pre-execution plan-tree guard, and
they inherit the parent run's effective pinning safety constraints — top-level `pinning: false` and
disabled native pin toggles (`reads: false`, `fingerprints: false`, `writes: "off"`) — after
admission through `inheritParentPinningGuard`/`applyParentPinningConstraints`; the resulting
effective selectors are recorded in each child's `result.metadata.execution`. The execution record
is also rejected recursively with `GRAPH_DRIVER_INVALID_SELECTOR` if it contains unsafe prototype
keys (`__proto__`, `constructor`, `prototype`) before admission resolution.

**Preparation cache and stage-8 credentials.** The engine caches a document object's validation
result and plan by object identity, guarded by a content fingerprint and catalogue revision, and
disables that cache whenever the effective validator is context-dependent. `GraphWorkflowDocumentValidator`
exposes an explicit `contextDependent`/`cacheable` signal, set whenever a `credentialAuthorizer` is
configured — including one wired into a prebuilt `config.documentValidator` with no top-level
`config.credentialAuthorizer`. An unknown or non-boolean `cacheable` signal also fails closed
(cache disabled), so a custom or duck-typed `config.documentValidator` without an explicit
`cacheable === true` never skips stage-8 credential re-checks on cache hits. A cached preparation
therefore never bypasses stage-8 credential
authorization: re-executing the same document object re-runs authorization and a revoked or
mutated credential fails closed on the second run.

**Native profiles.** The driver id stays `local`; `native` is its execution profile.
`native-balanced` (default) preserves the existing local behaviour. `native-throughput` is the
lean profile: `events.mode: "terminal"`, edge events off, `NODE_OUTPUT` payloads reduced to
metadata, `events.retainInResult: "terminal"`, telemetry spans/metrics off, per-node run logger
off, and error-payload stacks omitted.

**The `native` toggle surface (DCFG-1…20).** Override the profile with a partial `native` bag; it
is deep-merged over the profile preset, and the defaults preserve today's behaviour:

- `events` (`DCFG-1…5`): `mode` (`full` | `coalesced` | `terminal`), `coalesceWindowMs`
  (**reserved/no-op, accepted-risk**: `DCFG-2` is validated as a finite non-negative number but is
  not applied to event buffering; `coalesced` mode currently flushes at the layer boundary
  regardless of this value), `edgeEvents`, `outputPayloads`
  (`full` | `capped` | `metadata`; any non-`full` value replaces `NODE_OUTPUT.outputs` with
  `outputsOmitted`/`outputKeys`), and `retainInResult` (`full` | `terminal` | `none`).
  `coalesced` drops intermediate `RUNNING`/`BLOCKED` node-state updates while keeping final
  states; `terminal` keeps terminal lifecycle events and node failures. These change
  emitted/retained events only, never node results or workflow outputs.
- `telemetry` (`DCFG-6/7`): per-node spans and metrics are gated independently —
  `spans: false` disables only the `graph.node` span and `metrics: false` disables only the
  `graph_node_duration_seconds` metric; both multiply with the run-level observability decision
  (`observability: "off"` disables both).
- `pinning` (`DCFG-8/9/10`): pin reads, dependency fingerprints, and pin writes (`auto` | `off`;
  `auto` honours a node's `automatic` pin strategy). `fingerprints: false` skips recursive
  dependency fingerprinting on pin reads; `writes: "off"` suppresses automatic pin writes. Disabled
  toggles fail closed `GRAPH_DRIVER_FEATURE_UNSUPPORTED` when the document declares a pinnable node
  or, recursively after planning before any parent or child node executes, when any node in the
  resolved plan tree is pinnable — including nested loop bodies, errorBoundary
  `try`/`catch`/`finally` documents, and inline or `workflowId`-referenced
  `core.flow.executeSubWorkflow` child documents (resolved through `engine.getWorkflow`) — via
  document `@pinnable` or manifest-declared `pinnable` metadata (`GraphPinningPolicy.canPin`),
  naming the unsupported toggle(s). The guard runs even when the parent has no pin toggle disabled:
  it resolves each sub-workflow child's own execution selection and unions the child's disabled
  toggles with inherited constraints, and reads inline `workflow`/`workflowId` through
  `graphNodeConfig` (metadata → parameters → state precedence).
- `scheduler` (`DCFG-11/12`): `kind: "layered"` (eager scheduling is not implemented and fails
  closed) and `concurrency`, the in-flight node ceiling. Effective run concurrency resolves as
  explicit caller option → engine `defaultOptions.concurrency` → inherited parent/loop selection →
  `@config.concurrency` → `native.scheduler.concurrency` → default `4`. Top-level `concurrency`
  accepts only a finite number in `[1, GRAPH_MAX_NODE_CONCURRENCY]` (non-number, non-finite, zero,
  negative, fractional below `1`, or above-cap fails `GRAPH_DRIVER_INVALID_SELECTOR`);
  `native.scheduler.concurrency` rejects non-number, zero, negative, or non-finite values with
  `GRAPH_DRIVER_FEATURE_UNSUPPORTED`, finite values above `GRAPH_MAX_NODE_CONCURRENCY` (`64`) with
  `GRAPH_DRIVER_INVALID_SELECTOR`, and lets fractional values in `(0, 1)` pass resolver admission
  to fail closed later in the engine/backend. Values are never clamped, and the local scheduler
  enforces the same fail-closed cap.
- `checkpoint` (`DCFG-13`): `mode: "none"` only; mid-run checkpointing fails closed.
- `logging.runLogger` (`DCFG-15`, `false` returns a shared non-forwarding logger),
  `plan.cache` (`DCFG-16`, default `true`: keeps the per-plan data-edge and manifest port-id
  caches and shared stateless pinning collaborators; `false` rebuilds them per use with identical
  node results), and `errorPayload.stack` (`DCFG-17`, omitted when `false`).
- `values` (`DCFG-14`), `abort` (`DCFG-18`), `auth` (`DCFG-19`), and `budget` (`DCFG-20`) are
  correctness-mandatory (`C0`): a document that tries to disable them fails closed with
  `GRAPH_DRIVER_FEATURE_UNSUPPORTED`. Unknown top-level `native` keys are ignored with one
  `CONFIG_IGNORED` event each.

**Admission and fail-closed routing.** A host makes additional drivers routable alongside its
default backend through `GraphExecutionEngineConfig.drivers` / `defaultEngineId` /
`knownDriverIds`, `GraphExecutionModuleOptions.drivers`, or
`GraphBackendHostOptions.additionalEngines`. Only the engine's default backend (under the
explicit `defaultEngineId` or its inferred flavour) and host-enabled `config.drivers` are
routable: globally registering a backend in `GraphExecutionBackendRegistry` does not make it
routable by an engine that did not enable it. A document selecting a globally registered but
host-disabled backend fails closed (`GRAPH_DRIVER_UNKNOWN` or `GRAPH_DRIVER_UNAVAILABLE`) with
zero executions. The engine capability catalogue still enumerates the registered backends
independently. At admission the resolved driver routes to its explicitly routable backend.
The **node-dialect gate** admits a `local`/`native` run only for
engine-agnostic nodes: a Mastra-only kind (for example `core.agent.*` or `core.io.browser`) forces
Mastra and fails closed on any other driver (`GRAPH_LOCAL_UNSUPPORTED_NODE_KIND` on local,
`GRAPH_DRIVER_INELIGIBLE` otherwise). A node kind the selected backend declares unsupported fails
`GRAPH_DRIVER_FEATURE_UNSUPPORTED`. There is no silent downgrade: an unknown id fails
`GRAPH_DRIVER_UNKNOWN`, a known but unregistered id fails `GRAPH_DRIVER_UNAVAILABLE`, a non-string
or empty selector fails `GRAPH_DRIVER_INVALID_SELECTOR`, and a thrown or timed-out resolver fails
`GRAPH_DRIVER_RESOLVER_FAILED`. Only an explicitly configured `fallback: "default"` may admit on
the deployment default, at admission only, recording both requested and effective ids. A
sub-workflow child (`core.flow.executeSubWorkflow`) is a separate run and resolves its own driver,
and its own disabled pin selector is prevalidated by the parent's pre-execution plan-tree guard;
it inherits the parent run's effective pinning safety constraints (`pinning: false` and disabled
native pin toggles) after admission via `inheritParentPinningGuard`. A loop body or errorBoundary
`try`/`catch`/`finally` body, which is not a run, inherits the parent run's execution selection,
effective resolved selectors (including caller-supplied `pinning: false`), and auth; an
`errorBoundary` treats `GRAPH_DRIVER_FEATURE_UNSUPPORTED` as non-catchable (rethrows unchanged,
skips `catch` and `finally`).

**Run engine identity and cross-driver resume.** Every run persists its admitted
`effectiveEngineId` on `GraphRun`/`GraphRunModel` and in the serving projection; the durable
`graph_run` table adds the `effectiveEngineId` column (including an idempotent
`ALTER TABLE ... ADD COLUMN IF NOT EXISTS` for existing schemas). It is persisted at admission via
`onExecutionAdmitted`; when admission facts were unavailable, the executor falls back to
`result.metadata.execution.effectiveEngineId` before finalizing. `GraphRunService.resumeRun`
resolves the resuming backend's driver id and compares it with the run's recorded
`effectiveEngineId`: the same driver proceeds; a different driver fails closed with
`GRAPH_DRIVER_RESUME_MISMATCH` (`ConflictError`, HTTP 409) before any backend `resume` call. A
missing recorded id — including legacy rows predating the column — fails closed with the same code
unless a legacy completed row's `result.metadata.execution.effectiveEngineId` can be recovered by
conversion. A backend without `resume` still fails `GRAPH_RESUME_UNSUPPORTED_BACKEND` first.
Existing rows without `effectiveEngineId` are safe to read (the converter falls back to legacy
result metadata when present); suspended legacy rows without a recoverable engine id fail closed on
resume. The column is additive. `GRAPH_DRIVER_RESUME_MISMATCH` is now emitted, not reserved.

##### Workflow seeding

Every backend exposes an optional `seedWorkflows(documents)` seam so a host can
register canonical `GraphWorkflowDocument`s into the driver's own persistence at
boot — each driver seeds into its own storage and serves the seeded entries
through its normal `listWorkflows`/`getWorkflow` path:

- `local` persists each document through the wired `workflowStore` write path
  (`saveDocument`), so seeding honours the same boundary validation and
  ownership rules as any other write, and fails closed with
  `GRAPH_BACKEND_SEED_NOT_SUPPORTED` when no writable store is configured.
- `mastra` registers the documents in its compiled-workflow cache, so seeded
  entries are served exactly like a workflow recorded by `execute`; seeded
  entries are owner-less and therefore visible to every caller.
- `dagster` adds the documents to its read-only catalogue map alongside the
  deployment's jobs — a host boot action, never an authoring surface: authoring
  capabilities stay `not_supported`.

The engine facade wires it at boot: passing
`seedWorkflows: GraphWorkflowDocument[]` in the `GraphExecutionEngineConfig`
(or `GraphExecutionModuleOptions.seedWorkflows` for the NestJS module) makes the
engine call the active backend's `seedWorkflows` during `boot()`, failing closed
with `GRAPH_BACKEND_SEED_NOT_SUPPORTED` when the backend does not implement it.

##### Mastra backend (`@decaf-ts/as-graph/mastra`)

`MastraGraphExecutionBackend` translates the canonical document into a Mastra
workflow, runs it on the injected `@mastra/core` runtime (peer dependency
`^1.77.0`; the capability manifest pins `MASTRA_PINNED_VERSION = "1.74.0"` as
the reviewed engine contract),
bridges Mastra's `fullStream` onto the facade event sink, and enforces the
schema-safe resume guard on every resume payload. The returned
`GraphExecutionResult.status` is derived from the run's outcome, never
assumed from the bare fact that the run resolved: the event bridge records the
final `workflow-finish` status (`failed`/`tripwire` → `failed`,
`canceled`/`cancelled` → `cancelled`, `success`/`succeeded` → `succeeded`,
`suspended`/`paused` → `suspended`), with the run result's/stream's raw status
as fallback when the stream was not observed — so a failed or guardrail-tripped
run reports `failed`, a cancelled run reports `cancelled`, and a suspended
HITL run reports the non-terminal `suspended` instead of a false `succeeded`
(a suspended finish is a pause awaiting external input: no terminal workflow
event is emitted and the run record stays `running`, so a later resume
continues the same run). It reports
`codeMode:
"unsupported"` (code-mode surfaces currently fail closed) and surfaces
`workflowList`/`workflowLookup` over its compiled-workflow cache. Its full
per-feature capability table (`MASTRA_FEATURE_CAPABILITIES`) declares, per
feature, `SUPPORTED` / `NOT_SUPPORTED` / `EXTENSION_POINT` / `PARTIAL` — e.g.
`whileUntil`, `foreach`, `humanApproval`, and `durableExecution` are supported;
`parallel` and `dynamicTopology` are not translated; `suspendResume` is an
extension point through the optional backend `resume?()`.

```typescript
import { MastraGraphExecutionBackend } from "@decaf-ts/as-graph/mastra";

const backend = new MastraGraphExecutionBackend(); // self-registers under the "mastra" flavour
await backend.initialize({
  mastra,                 // the host's @mastra/core runtime instance
  agents,                 // optional agent map for `core.agent` nodes, keyed by `<provider>/<modelId>`, model id, or node id
  createAgent,            // optional factory building an agent from a node's model-adapter config (fallback after `agents`)
  agentRuntime,           // optional pre-built agent runtime (takes precedence over both)
  memories, createMemory, // optional memory wiring for `core.agent.memory` nodes
  stepHandlers,           // optional MastraNodeStepHandler[] for custom node kinds
  resolveProcessorModel,  // optional model resolver for input/output processors and guardrails
  resolveStructuredOutputModel, // optional model resolver for structured-output parsing
  createMcpServer,        // optional MCP server factory — receives `(descriptor, guard)` where `guard` is the run-scoped C6 delivery guard; omitting the factory makes `core.agent.trigger.mcp` fail closed (`GRAPH_MASTRA_MCP_UNAVAILABLE`)
  resolveChannelAdapter, sendChannelResponse, // optional channel wiring — omitting them makes `core.agent.trigger.*`/`response.*` fail closed (`GRAPH_MASTRA_CHANNEL_UNAVAILABLE`)
  resolveVoice,           // optional voice wiring — omitting it makes `core.agent.voice` fail closed (`GRAPH_MASTRA_VOICE_UNAVAILABLE`)
  embedText, generateText, runSandboxedCode, // optional RAG/sandbox host ports — see "Real RAG & sandbox execution (SAA-747 Stage 2)" below
  embedding,              // optional backend-wide embedding config used when a RAG document carries none
  vectorStoreBindings, vectorStoreDrivers, resolveVectorStore, // optional mastra-native vector-store wiring for the RAG steps (Stage 4 provider matrix)
  memoryStorageBindings, memoryVectorStore, memoryEmbedder, // optional memory-matrix wiring — see "Stage 4 mastra breadth" below
  persistence,            // optional per-layer persistence surface (replays/cache/pins), overriding the `MASTRA__PERSISTENCE__*` env defaults
  storage,                // optional Mastra storage for the runtime — applied and verified back; see storage wiring below
  suspendStateReader,     // optional, for suspend/resume runs
  maxResumeBytes,         // optional resume payload byte cap
  terminalTimeoutMs,      // optional run-level terminal timeout
});
// pass `backend` via GraphExecutionEngineConfig.backend
```

**Explicit storage wiring (SAA-926 §6.2).** The optional `storage` config
member is applied to the wired `@mastra/core` runtime through its
`setStorage` surface and then verified back through `getStorage()`:
the wiring fails closed with `GRAPH_MASTRA_STORAGE_UNWIRED` when the runtime
is not a Mastra instance or exposes no `setStorage` surface (a silently
ignored declared storage would fall back to in-memory persistence), and with
`GRAPH_MASTRA_STORAGE_DOMAIN_INMEMORY` when the resolved workflows domain is
absent or silently in-memory — a composite storage that misses the workflows
domain loses suspend/resume snapshots on restart. The only accepted path to
an in-memory workflows domain is the host explicitly declaring an
`InMemoryStore`. `backend.storageStatus` exposes the resolved outcome
(`{ wired, explicitInMemory, domains: { workflows: "durable" | "in-memory" |
"absent" } }`; `undefined` when no storage config was declared): production
hosts must configure Mastra storage explicitly and durably, i.e.
`storageStatus.domains.workflows === "durable"`.

**Resume run recovery (SAA-926 §6.3).** `@mastra/core` 1.77.0 exposes no
public `getRun` on the `Mastra` class, so resume on a plain runtime used to
fail closed. The backend's run loading now falls back to
`recoverMastraRunHandle` — mastra's own restart-recovery pattern: resolve the
persisted run record from the configured storage's workflows domain
(`getWorkflowRunById`) to learn the workflow name, then rebind the run id
onto the live workflow via `createRun({ runId })`. Hosts can wrap their own
`getRun` with `createMastraGetRunWrapper(runtime)`, which delegates to a
runtime-provided `getRun` when present and otherwise recovers the handle the
same way.

`core.agent` executes as a real mastra agent step (no degraded echo): the backend builds the agent
step handler from an explicit `agentRuntime`, or from `createAgent`/`agents` (consulted in that
order), invokes the resolved agent with the node's `prompt` input, and projects the result onto the
node's `response`/`actions` outputs. When none of the three is configured the step fails closed with
`GRAPH_MASTRA_AGENT_UNAVAILABLE` instead of returning a fabricated result; the `core.agent.*` family
kinds resolve their configuration into resource descriptors through the default handler set,
overridden for the RAG and sandbox kinds by the real execution handlers below. Every mastra-only
step handler is composed through the `@decaf-ts/as-graph/mastra/nodes` registry
(`createMastraNodeStepHandlers`), which filters the host options to the mastra-only kinds and
proves zero missing implementations with `auditMastraNodeCoverage` / `assertMastraNodeCoverage`. The
general (local) engine never runs the mastra AI family: any `core.agent[.*]` node reaching it fails
closed with `GRAPH_LOCAL_UNSUPPORTED_NODE_KIND`.

The flavour constant is `MASTRA_BACKEND_FLAVOUR` (`"mastra"`); unsupported node
kinds and unsafe/invalid resume payloads fail loudly with
`GRAPH_MASTRA_UNSUPPORTED_KIND` / `GRAPH_MASTRA_RESUME_*` errors.

**Single schema conversion path (as-zod).** Every decaf↔mastra schema
conversion goes through `@decaf-ts/as-zod` — `mastraSchemaFromModel` converts
a decaf Model constructor into the mastra Zod object schema, and
`mastraModelFromSchema` converts back. There is no second metadata walker;
both directions fail closed with `GRAPH_MASTRA_MODEL_SCHEMA_UNAVAILABLE` when
the conversion cannot produce a usable schema instead of handing the engine a
degraded schema (only a Zod object schema with a non-empty declared shape can
drive structured output).

**Structured output.** A graph document authors structured output as a plain,
JSON-safe definition on a node's `structuredOutput` parameter: a decaf model
**name** resolved through the host-supplied model registry
(`MastraDecafModelResolver` — the host owns the model catalogue; the backend
never invents one), or a host-carried, already-converted Zod schema (takes
precedence), plus optional `instructions`, `jsonPromptInjection`, and
`providerOptions` forwarded to mastra verbatim.
`mastraStructuredOutputOf` resolves it into mastra's `structuredOutput`
generate option; an unresolvable definition fails closed with
`GRAPH_MASTRA_STRUCTURED_OUTPUT_UNRESOLVED` rather than silently degrading to
unstructured output, and an absent definition leaves the agent unstructured
(mastra's default). The definition never carries a secret and never carries
raw JSON Schema — mastra consumes Zod. The model-builder UI (SAA-836 U1)
consumes this same contract.

```typescript
import {
  mastraSchemaFromModel,
  mastraStructuredOutputOf,
} from "@decaf-ts/as-graph/mastra";

const zodSchema = mastraSchemaFromModel(MyDecafModel); // via @decaf-ts/as-zod
const structuredOutput = mastraStructuredOutputOf(node, (name) => models[name]);
// → { schema, instructions?, jsonPromptInjection?, providerOptions? } | undefined
```

**Real RAG & sandbox execution (SAA-747 Stage 2).** The RAG/sandbox data-flow
family is no longer config-only in the mastra engine:
`createMastraRagStepHandlers` registers real steps **after** the host default
set for `core.agent.embedding`, `core.agent.vectorStore`,
`core.agent.retriever`, `core.agent.chain.basic|qa|summarization`,
`core.agent.structuredOutputParser`, `core.agent.informationExtractor`,
`core.agent.sandbox`, and `core.agent.langchainCode`
(`MASTRA_RAG_EXECUTION_KINDS` / `MASTRA_SANDBOX_EXECUTION_KINDS`). Insert
steps embed the input documents — the node's embedding config, falling back
to the backend-wide `embedding` config when the document carries none, run
through the host `embedText` port or mastra's `ModelRouterEmbeddingModel` by
default — create the index, and upsert into the mastra-native `MastraVector`
resolved through `MastraVectorStore` (a shared store cache, so the retriever
reads the same in-memory instance the insert wrote); retriever steps embed the
query and read the store wired on the `store` data edge, with a `queryVector`
bypass; chain/extractor steps generate through the host `generateText` port or
a mastra `Agent` built from the node's `modelAdapter` config and emit
`text`/`sourceDocuments`/`data`; the parser parses JSON on the real `text`
input. Vector-store wiring is mastra-native: `vectorStoreBindings` (the nine
mastra-native providers), custom `vectorStoreDrivers` (`age`, `graph`), and an
optional `resolveVectorStore` override — see the
[Stage 4 mastra breadth](#stage-4-mastra-breadth-saa-749-vector-store-matrix-memory-matrix-processor-variants)
section for the full provider/credential matrix and the RAG walkthrough. Every step selects real execution only
when the document wires the work the kind needs (documents, query, model
config, or code); otherwise it emits the same JSON-safe descriptor fallback
(R9) the default set emits, so a config-only node never makes a model or
database call by accident. Missing embedding config, an invalid vector batch,
or a failed generation fails closed with
`GRAPH_MASTRA_EMBEDDING_UNAVAILABLE` / `GRAPH_MASTRA_RAG_UNAVAILABLE` — no
vector, answer, or extraction is ever fabricated. The `core.agent.sandbox`
node stays config-only when no host `runSandboxedCode` runner is wired, while
`core.agent.langchainCode` carrying code without a runner fails closed with
`GRAPH_MASTRA_SANDBOX_UNAVAILABLE` — never executing code outside a sandbox —
and both reuse `GRAPH_CODE_SANDBOX_TIMEOUT` (exported as
`GRAPH_MASTRA_SANDBOX_TIMEOUT`) when the runner exceeds the ceiling-clamped
`timeoutMs`.

```typescript
import { createMastraRagStepHandlers } from "@decaf-ts/as-graph/mastra";

// The backend registers these handlers automatically; hosts pass the backend
// config members above to override the mastra-native defaults
// (ModelRouterEmbeddingModel embeddings / Agent.generate text).
const ragHandlers = createMastraRagStepHandlers({
  vectorStoreBindings: myVectorStoreBindings, // all nine mastra-native providers (Stage 4)
  embedText: async ({ values, config }) => myEmbedder(values, config),
  generateText: async ({ prompt, instructions }) => ({
    text: await myLlm(prompt, instructions),
  }),
  runSandboxedCode: async ({ code, timeoutMs }) =>
    mySandbox.run(code, timeoutMs),
});
```

##### Stage 4 mastra breadth (SAA-749): vector-store matrix, memory matrix, processor variants

Stage 4 completes the mastra AI breadth behind the same patterns as the
earlier stages: every provider is selected by node **config**, every backend
package stays host-bound (as-graph never imports an optional backend package),
every missing binding/driver/model fails closed instead of fabricating a
resource, and only JSON-safe, secret-free descriptors (R9) are ever persisted.

###### Vector-store matrix (`core.agent.vectorStore`)

The vector-store node's `vectorStore` parameter carries a
`MastraVectorStoreConfig`; `resolveMastraVectorStore` turns it into a live
mastra `MastraVector` at execution time. Providers, in palette order:

| Provider | Backing | Host wiring |
| --- | --- | --- |
| `memory` | built-in `InMemoryVectorStore` (dependency-free, offline-capable) | none |
| `pgvector`, `redis`, `upstash`, `qdrant`, `pinecone`, `supabase`, `mongodb`, `libsql`, `chroma` | mastra-native `MastraVector` constructors (e.g. `@mastra/pg`'s `PGVector`, `@mastra/libsql`'s `LibSQLVector`) | `vectorStoreBindings`, keyed by provider |
| `age`, `graph` | custom `MastraVector` stores (`DriverBackedVectorStore`) over a host `MastraVectorDriver` | `vectorStoreDrivers`, keyed by provider |

Config members:

| Member | Meaning |
| --- | --- |
| `provider` | One of the twelve providers above; anything else fails with `GRAPH_MASTRA_VECTOR_PROVIDER_UNKNOWN`. |
| `id` | Optional store id; defaults to `indexName`, then `provider`. |
| `indexName` / `dimension` / `metric` | The index to create; `metric` is `cosine` (default), `euclidean`, or `dotproduct`. |
| `embedding` | The embedding adapter carried **in config** (R1): `provider`, `modelId`, optional `credentialRef`, `dimension`, `batchSize`. There is no embedding-provider node kind. |
| `connection` | Provider connection options. **Never carries credential material** — plaintext credential members (e.g. `password`, `connectionString`) are refused outright — never stripped — with `GRAPH_MASTRA_PLAIN_CREDENTIAL_REFUSED`. |
| `credentialKey` | The `connection` member the resolved credential populates; defaults to the provider's native option name (table below). Only used with `credentialRef`. |
| `credentialRef` | `{ credentialId, credentialType }` naming the environment variable (a `MASTRA_*` name is required) in the git-ignored `.env.secret` that carries the credential. Required for `pgvector` (PostgreSQL authenticates every connection); optional elsewhere — a passwordless local `redis` stays usable. |

Default credential-injection members (the `credentialKey` when unset):

| Provider | Default `credentialKey` |
| --- | --- |
| `pgvector`, `redis`, `mongodb` | `password` |
| `upstash` | `token` |
| `qdrant`, `pinecone`, `chroma` | `apiKey` |
| `supabase` | `serviceRoleKey` |
| `libsql` | `authToken` |

Fail-closed behaviour (C6): an unbound mastra-native provider fails with
`GRAPH_MASTRA_VECTOR_UNAVAILABLE` (the message names the exact binding to
supply, e.g. `@mastra/qdrant QdrantVector`), an unknown provider with
`GRAPH_MASTRA_VECTOR_PROVIDER_UNKNOWN`, and an absent or unresolvable
credential with `GRAPH_MASTRA_CREDENTIALS_UNAVAILABLE`. A resolved store emits
the JSON-safe descriptor `{ type: "mastra.vectorStore", provider, id, … }`
(R9) — the live `MastraVector` is never persisted, only the descriptor is.

###### The AGE custom driver (`MastraAgeVectorDriver`)

Apache AGE has no stock mastra binding, so the `age` provider resolves through
a host driver. `createMastraAgeVectorDriver({ client, graphName?, tablePrefix? })`
is the reference driver exported from `@decaf-ts/as-graph/mastra`:

- `client` is a `MastraVectorSqlClient` (`query(sql, params)`) — the host owns
  the Postgres connection (typically `pg`'s `Pool`/`Client`) and its
  credentials; as-graph never imports a Postgres client package.
- On first use the driver idempotently verifies the `age` extension, creates
  the graph (`ag_catalog.create_graph`, default `as_graph_age_vectors`) when
  absent, and creates the `<prefix>_indexes`/`<prefix>_vectors` tables inside
  the graph schema; a missing extension or a failed setup fails closed with
  `GRAPH_MASTRA_VECTOR_UNAVAILABLE` — never a silent fallback to another
  backend.
- Vectors are stored as `double precision[]` and metadata as `jsonb`; the
  cosine/euclidean/dotproduct scores are computed in-process, so the driver
  works on any AGE-enabled PostgreSQL without the `pgvector` extension. Every
  value is bound as a query parameter, and `graphName`/`tablePrefix` must be
  plain SQL identifiers.
- The `graph` provider is the same custom-store pattern with a host-injected
  driver: implement `MastraVectorDriver` over your own store and pass it as
  `vectorStoreDrivers.graph`.

###### Memory matrix (`core.agent.memory`)

The memory node resolves a `MastraMemoryConfig` into mastra's own `Memory`
(`@mastra/memory`) over a config-selected storage backend:

| Provider | Backing | Host wiring |
| --- | --- | --- |
| `memory` | mastra's `InMemoryStore` baseline | none |
| `libsql`, `pg` | mastra-native `LibSQLStore` / `PostgresStore` | none (statically imported peer packages) |
| `mongodb`, `upstash`, `cloud`, `d1`, `dynamodb`, `convex`, `astra`, `redis` | mastra-native storage stores (`MongoStore`, `UpstashStore`, …) | `memoryStorageBindings`, keyed by provider |

Config members: `id`, `threadId`, `resourceId`, `lastMessages`,
`semanticRecall`, `workingMemoryTemplate` (enables mastra working memory with
that template), `generateTitle`, and the advanced `memoryOptions` passthrough
(named fields override the same key), plus the same credential gate as vector
stores (`connection` never carries plaintext credentials; `credentialRef`
names a `MASTRA_*` environment variable; `credentialKey` overrides the
injection member). Provider-specific requirements, both fail-closed with
`GRAPH_MASTRA_MEMORY_UNAVAILABLE`: `pg` needs a complete non-secret host
config (`host`, `port`, `database`, `user`) **plus** its `credentialRef` (a
`connectionString` is not an accepted alternative), and `libsql` needs a
`connection.url` (e.g. `file:./agent-memory.db`). An unknown provider fails
with `GRAPH_MASTRA_MEMORY_PROVIDER_UNKNOWN`.

**Semantic-recall host seam.** A `semanticRecall` memory needs a live mastra
vector store, which the host supplies through the backend config's
`memoryVectorStore` (and `memoryEmbedder` when the store does not generate
embeddings itself — mastra's `isSelfEmbedding`). A semantic-recall memory
without the vector seam fails closed with
`GRAPH_MASTRA_MEMORY_VECTOR_REQUIRED`; a non-self-embedding store without an
embedder fails with `GRAPH_MASTRA_MEMORY_EMBEDDER_REQUIRED`. Memory nodes wire
to agents through the agent node's `memory` zone; the invocation binds to the
first wired config's `threadId` (fail-closed when no wired memory declares a
thread). Memory nodes may also carry `memoryId`, which maps onto the config
`id` so descriptors and host memory maps resolve by the configured id.

###### Processor / guardrail variants

Processor and guardrail nodes wire onto the agent node's
`inputProcessors`/`outputProcessors` zones and resolve to real
`@mastra/core/processors` instances; guardrails compose with the
output-processor pipeline, and resolution follows document edge order, so the
pipeline order is deterministic:

| Zone | `processorType` / `guardrailType` values |
| --- | --- |
| Input | `unicodeNormalizer`, `languageDetector`*, `piiDetector`*, `promptInjectionDetector`*, `systemPromptScrubber`*, `tokenCostControl`, `modelSelection` |
| Output | `tokenLimiter`, `toolCallFilter`, `regexFilter`, `responseCache`, `batchParts`, `providerHistoryCompat`, `cyberRefusalHandler`, `prefillErrorHandler`, `streamErrorRetry`, `unsupportedFileHandler` |
| Guardrail | `moderation`*, `piiDetector`*, `promptInjectionDetector`*, `regexFilter` |

\* Model-carrying variants take their classifier as `modelAdapter` config
(R1): the host `resolveProcessorModel` hook resolves it to a live model,
otherwise the composed `<provider>/<modelId>` id is used; without either, the
node fails closed with `GRAPH_MASTRA_PROCESSOR_UNAVAILABLE`.

JSON-config-only constraints (the node vocabulary carries no live objects):

- `tokenCostControl` requires a positive numeric `options.maxCost`.
- `modelSelection` requires at least two `choices`, each with non-empty
  `criteria` and a valid `modelAdapter`; its classifier **decision model**
  must come from the host `resolveProcessorModel` hook (mastra validates the
  classifier structurally — a language-model id cannot serve as one),
  otherwise the node fails closed with `GRAPH_MASTRA_PROCESSOR_UNAVAILABLE`.
- `regexFilter` rule `pattern`s may be given as strings (documents are JSON)
  and are compiled into `RegExp`s with the optional rule `flags`; a pattern
  that is neither a `RegExp` nor a compiling string fails closed.
- `providerHistoryCompat` refuses `additionalRules` and all options
  (compatibility rules contain functions/regexes that are not
  JSON-serializable; the built-in mastra rules stay active);
  `cyberRefusalHandler`, `prefillErrorHandler`, and `unsupportedFileHandler`
  take no options at all; `streamErrorRetry` refuses `matchers` (predicates
  are not JSON-serializable — only its numeric/boolean retry knobs are
  supported).

###### Node descriptors and capability rows

- `core.agent.vectorStore` gains the `embedding` (object) and `credentialKey`
  (text) CRUD fields alongside its existing provider/index fields.
- `core.agent.memory` gains the `credentialKey` field, its `provider` select
  lists the full storage matrix, and an unknown provider now fails closed
  with `GRAPH_MASTRA_MEMORY_PROVIDER_UNKNOWN` instead of silently defaulting
  to `memory`.
- The Mastra capability table (`MASTRA_FEATURE_CAPABILITIES`) gained the
  `memoryStorage` and `processorVariants` rows (both `SUPPORTED`), and the
  `vectorStores` row now names all twelve providers.

###### Walkthrough: a RAG graph against PGVector / Redis / AGE / Graph via config

The acceptance criterion is "a RAG graph runs against PGVector, Redis, AGE and
Graph stores via config-selected bindings". Everything below is config — the
same document shape works for every provider; only the store wiring changes.

1. **Stand up the backend fixture** (the live-test Docker precedent):

```bash
# PGVector (pgvector extension image; publishes :5432 on the Docker host)
docker run -d --name asgraph-pgvector -p 55441:5432 \
  -e POSTGRES_PASSWORD=postgres pgvector/pgvector:pg17
# Apache AGE (AGE extension image; publishes :5432 on the Docker host)
docker run -d --name asgraph-age -p 55442:5432 \
  -e POSTGRES_PASSWORD=postgres apache/age:release_PG17_1.7.0
# From a containerized host the endpoints are the Docker bridge gateway
# (172.17.0.1); from a normal host they are 127.0.0.1.
```

2. **Reference credentials by name**, never in the document — put the value
   in the git-ignored `.env.secret`:

```bash
MASTRA_PGVECTOR_PASSWORD=postgres   # or your own MASTRA_* variable name
```

3. **Author the vector-store config** on a `core.agent.vectorStore` node
   (the same config the retriever/chain steps consume through the store's
   `resource` port):

```jsonc
{
  "provider": "pgvector",
  "indexName": "docs",
  "dimension": 1536,
  "metric": "cosine",
  "embedding": { "provider": "openai", "modelId": "text-embedding-3-small" },
  "connection": { "host": "172.17.0.1", "port": 55441, "database": "test", "user": "postgres", "schemaName": "public" },
  "credentialRef": { "credentialId": "MASTRA_PGVECTOR_PASSWORD", "credentialType": "password" }
}
```

   Switching to `redis`, `age`, or `graph` changes `provider` and
   `connection` only; `age` needs no `pgvector` extension — only the AGE
   extension and its graph (see the driver section above).

4. **Wire the host bindings** once at backend initialization:

```typescript
import { PgVector } from "@mastra/pg"; // the host installs backend packages
import { createMastraAgeVectorDriver } from "@decaf-ts/as-graph/mastra";

await backend.initialize({
  // …mastra runtime, agents, RAG ports (see "Real RAG & sandbox execution")…
  vectorStoreBindings: {
    pgvector: PgVector,
    // redis/upstash/qdrant/pinecone/supabase/mongodb/libsql/chroma likewise
  },
  vectorStoreDrivers: {
    age: createMastraAgeVectorDriver({ client: myPgPool }),
    graph: myGraphVectorDriver,
  },
  // memory matrix: non-built-in storage + the semantic-recall seam
  memoryStorageBindings: { mongodb: MongoStore /* … */ },
  memoryVectorStore: myMastraVector, // required by semanticRecall memories
  memoryEmbedder: myEmbeddingModel,  // when the vector store doesn't embed itself
});
```

5. **Run the live driver tests** (the suites skip honestly when the
   endpoints are unset):

```bash
GRAPH_IT_PGVECTOR_HOST=172.17.0.1 GRAPH_IT_AGE_HOST=172.17.0.1 \
  npm run test:integration:mastra
```

The resolution flow these steps exercise:

```mermaid
sequenceDiagram
  autonumber
  participant Doc as Graph document
  participant Res as resolveMastraVectorStore
  participant Bind as Host bindings
  participant Store as Live MastraVector

  activate Doc
  Doc->>Res: vectorStore config (provider, embedding, credentialRef)
  activate Res
  Res->>Bind: binding/driver lookup
  activate Bind
  Bind-->>Res: constructor | driver | undefined
  deactivate Bind
  alt binding or driver missing
    Res-->>Doc: fail-closed GraphExecutionError
  else resolved
    Res->>Store: construct (connection, resolved credential)
    activate Store
    Store-->>Res: live store
    deactivate Store
    Res-->>Doc: store + secret-free descriptor (R9)
  end
  deactivate Res
  deactivate Doc
```

##### Mastra compatibility surface (SAA-836)

Beyond the backend itself, the `@decaf-ts/as-graph/mastra` entrypoint exports
the full compatibility surface built across the SAA-836 slices:

- **Authoring builders** — `MastraAgentBuilder` (fluent facade over
  `GraphWorkflowDocumentBuilder` producing valid `core.agent` documents, wiring
  the agent zones: `tools`, `memory`, `skill`, `scorers`, `hooks`, `sandbox`,
  `embedding`, `inputProcessors`, `outputProcessors`) and `MastraToolBuilder`
  (the same contract for `core.agent.tool` documents), plus
  `MastraToolConfig`/`MastraToolDecorator` for tool authoring.
- **Memory and vector layers** — `MastraMemory` (mastra memory wiring over
  `@mastra/memory`, including the `memorySelector` decision sub-flow; the
  Stage 4 storage matrix resolves every mastra-native backend, with the host
  `memoryVectorStore`/`memoryEmbedder` seam for semantic recall) and
  `MastraVectorStore` (the Stage 4 twelve-provider matrix: the built-in
  `InMemoryVectorStore` baseline, host-bound mastra-native constructors, and
  `DriverBackedVectorStore`/`MastraAgeVectorDriver` for the custom
  `age`/`graph` stores — see the
  [Stage 4 mastra breadth](#stage-4-mastra-breadth-saa-749-vector-store-matrix-memory-matrix-processor-variants)
  section). Backend configs never carry
  credential values (SAA-911 F4, gate C): plaintext credential members in a
  config's `connection` options are refused outright — never stripped — with
  `GRAPH_MASTRA_PLAIN_CREDENTIAL_REFUSED`, and `pg`/`pgvector` (and a
  credentialed `redis`) resolve their password only through a `credentialRef`
  whose `credentialId` names the `.env.secret` variable carrying it (see the
  Mastra engine environment section below); the value is resolved from the
  host environment only at backend-construction time.
- **Real RAG/sandbox execution (SAA-747 Stage 2)** — `MastraRagStepHandlers`
  (`createMastraRagStepHandlers`, the `MASTRA_RAG_EXECUTION_KINDS` /
  `MASTRA_SANDBOX_EXECUTION_KINDS` kind tables, the host
  `MastraRagEmbedder`/`MastraRagTextGenerator`/`MastraSandboxRunner` ports,
  and `mastraEmbeddingConfigOf`) — see "Real RAG & sandbox execution
  (SAA-747 Stage 2)" above for the execution contract and the fail-closed
  `GRAPH_MASTRA_RAG_UNAVAILABLE` / `GRAPH_MASTRA_EMBEDDING_UNAVAILABLE` /
  `GRAPH_MASTRA_SANDBOX_UNAVAILABLE` / `GRAPH_CODE_SANDBOX_TIMEOUT` codes.
- **Processors** — `MastraAgentProcessors` (input/output processor and
  guardrail wiring, with the host-supplied `resolveProcessorModel` model hook;
  the Stage 4 variant vocabularies add `tokenCostControl`/`modelSelection` on
  input and the JSON-config-safe output variants — see the
  [Stage 4 mastra breadth](#stage-4-mastra-breadth-saa-749-vector-store-matrix-memory-matrix-processor-variants)
  section for the per-variant constraints).
- **Human-in-the-loop and voice** — `MastraHitlStepHandler` (the
  `core.agent.hitl` suspend/resume handler) and `MastraVoiceStepHandler`
  (`core.agent.voice`, failing closed with `GRAPH_MASTRA_VOICE_UNAVAILABLE`
  when no voice wiring is supplied).
- **Triggers and channel responses** — `MastraMcpTrigger` (MCP server trigger,
  fail-closed `GRAPH_MASTRA_MCP_UNAVAILABLE`, with the run-scoped
  `MastraMcpDeliveryGuard` (C6, SAA-747 Stage 2) handed to
  `createMcpServer(descriptor, guard)`: timing-safe token or HMAC-SHA256
  delivery auth (`MastraMcpAuthMode`, read by `mastraMcpAuthConfigOf` from the
  node's `authMode`/`authCredentialRef` fields — the credential reference
  names a `MASTRA_*` environment variable and never carries the secret; when
  the node names no credential the run generates a scoped secret the host
  publishes to its clients), a concurrent pending-delivery cap (`pendingCap`,
  default 256) with age pruning (`pendingTimeoutMs`, default 60000) — excess
  refusals fail closed with `GRAPH_MASTRA_MCP_UNAVAILABLE` — and an exposed
  run-scoped server id that is never the document-carried `serverId`),
  `MastraScheduleTrigger`,
  `MastraChannelTrigger`/`MastraChannelResponse` (Slack/Discord/Telegram/Teams,
  fail-closed `GRAPH_MASTRA_CHANNEL_UNAVAILABLE` without channel wiring). A
  channel response delivers to the node's **configured** conversation
  binding; a wired `threadId` may never override it — a mismatch fails
  closed with `GRAPH_MASTRA_CHANNEL_THREAD_MISMATCH` (SAA-911 F5).
- **Run metrics (S2)** — the read-only metrics layer:
  `MastraMetricsModels` (run/score/trace rows), `MastraMetricsAdapter`
  (read-only adapter over the mastra storage), `MastraMetricsStatement` +
  paginator, `MastraMetricsGateway` (owner-scoped serving), and
  `MastraRunMetricsEndpoint` (the editor-endpoint delegation behind
  `GET /graph/workflows/:workflowId/runs`).
- **Eval models (O1)** — `MastraEvalModels` (read-only experiments/results
  models for eval pipelines).
- **Observability and persistence** — `MastraObservability` (langfuse exporter
  wiring; enabled by default and fail-closed without credentials) and
  `MastraPersistence` (per-layer replay/cache/pin repositories with the
  `MASTRA__PERSISTENCE__*` adapter routing). Replay snapshots are **versioned
  and restorable** (row id `${runId}::v${version}`), backing mastra's own
  time-travel replay; a recording failure never fails a run, while restoring
  a missing snapshot fails closed. Workflows persist through the as-graph
  adapter only, versioned with restore.
- **Nest wiring** — `MastraGraphExecutionModule` (the mastra `forRoot` module
  variant of `GraphExecutionModule`).

The agent-family node kinds themselves (memory, RAG, processors, HITL, voice,
triggers, channel responses) are Mastra-dependent: they are declared and
implemented under `src/mastra/nodes/**`, registered from their `@node`
metadata, and exposed only through the `@decaf-ts/as-graph/mastra/nodes`
registry (SAA-1547 node ownership) — see the Agent row of the built-in
node-kind table above.

##### Mastra engine environment (`.env` / `.env.secret`)

The mastra engine reads its configuration from the accumulated
`@decaf-ts/logging` environment (`MastraEnvironment`), overridable through
`MASTRA__*` keys:

| Key | Default | Purpose |
|:----|:--------|:--------|
| `MASTRA__ENGINE__ENABLED` | `true` | Enables the mastra engine lane; `false` makes `MastraGraphExecutionBackend.initialize()` fail closed with `GRAPH_MASTRA_ENGINE_DISABLED`. |
| `MASTRA__ENGINE__TERMINAL_TIMEOUT_MS` | `300000` | Default run-level terminal timeout for mastra runs (used when the backend config sets no positive `terminalTimeoutMs`). |
| `MASTRA__PROVIDER__ENDPOINT` | `""` | Reserved provider config (declared in `MastraEnvironment`; not yet consumed — agents take their model from the node's `modelAdapter` parameter). |
| `MASTRA__PROVIDER__MODEL` | `""` | Reserved provider config (declared in `MastraEnvironment`; not yet consumed — agents take their model from the node's `modelAdapter` parameter). |
| `MASTRA__CREDENTIALS__API_KEY_ENV` | `MASTRA_PROVIDER_API_KEY` | The **name** of the environment variable that carries the provider credential. |
| `MASTRA__OBSERVABILITY__ENABLED` | `true` | Enables the langfuse observability lane; it **fails closed** when enabled and the langfuse credentials are missing, so a mastra boot without `.env.secret` langfuse keys requires `false`. |
| `MASTRA__OBSERVABILITY__SERVICE_NAME` | `as-graph-mastra` | Service name attached to observability exports. |
| `MASTRA__OBSERVABILITY__ENVIRONMENT` | `""` | Environment label attached to observability exports. |
| `MASTRA__OBSERVABILITY__LANGFUSE__ENDPOINT` | `https://cloud.langfuse.com` | Langfuse web/API base URL traces are exported to. |
| `MASTRA__OBSERVABILITY__LANGFUSE__PUBLIC_KEY_ENV` / `MASTRA__OBSERVABILITY__LANGFUSE__SECRET_KEY_ENV` | `LANGFUSE_PUBLIC_KEY` / `LANGFUSE_SECRET_KEY` | The **names** of the environment variables carrying the langfuse keys (values live in `.env.secret` and are read only at exporter construction). |
| `MASTRA__PERSISTENCE__REPLAYS__ADAPTER` | `fs` | Storage adapter for the replay-snapshot layer (`ram` \| `fs` \| `host`). |
| `MASTRA__PERSISTENCE__CACHE__ADAPTER` | `ram` | Storage adapter for the compiled-workflow cache layer. |
| `MASTRA__PERSISTENCE__PINS__ADAPTER` | `fs` | Storage adapter for the pinned-values layer. |
| `MASTRA__PERSISTENCE__FS_ROOT` | `var/as-graph-mastra` | Base directory for the filesystem adapter's persisted data (a per-adapter-alias sub-directory is created automatically). |

Host-operator workflow (gate C):

- **Non-secret config goes in `.env`** — the engine flags and observability /
  persistence routing. (The `MASTRA__PROVIDER__ENDPOINT` / `MASTRA__PROVIDER__MODEL`
  keys are declared but reserved — agents take their model from the node's
  `modelAdapter` parameter.) `.env` is git-ignored and must never be committed.
- **The credential value goes in `.env.secret`** — copy the tracked
  `.env.secret.template` (placeholders only) to `.env.secret`, fill in
  `MASTRA_PROVIDER_API_KEY` (or point `MASTRA__CREDENTIALS__API_KEY_ENV` at
  another variable name), and never commit it; `.env.secret` is git-ignored.
- **Backend connection credentials are name-referenced too (SAA-911 F4,
  gate C)** — a `pg` memory provider, a `pgvector` vector store, or a
  credentialed `redis` vector store declares a `credentialRef` whose
  `credentialId` NAMES the environment variable carrying the password
  (placeholders `MASTRA_PG_PASSWORD` / `MASTRA_PGVECTOR_PASSWORD` /
  `MASTRA_REDIS_PASSWORD` in `.env.secret.template`); the value is resolved
  from the host environment only at backend-construction time. Plaintext
  credential members in a config's `connection` options (e.g. `password`,
  `connectionString`) are refused outright — never stripped — with
  `GRAPH_MASTRA_PLAIN_CREDENTIAL_REFUSED`. The `pg` memory provider requires
  a complete non-secret host config (`host`, `port`, `database`, `user`)
  plus its `credentialRef` — a `connectionString` is no longer an accepted
  alternative.
- **Secrets are referenced by name only.** The graph layer reads the
  credential by environment-variable name and asserts only its presence —
  `assertMastraProviderCredentials()` throws
  `GRAPH_MASTRA_CREDENTIALS_UNAVAILABLE` when the referenced variable is
  unset or empty (no unauthenticated model traffic is ever attempted), and
  `hasMastraProviderCredentials()` reports availability without throwing. A
  secret value is never read into, held by, or persisted in the graph layer.

```typescript
import {
  assertMastraProviderCredentials,
  MastraEnvironment,
} from "@decaf-ts/as-graph/mastra";

MastraEnvironment.mastra.engine.enabled;    // MASTRA__ENGINE__ENABLED
MastraEnvironment.mastra.provider.endpoint; // MASTRA__PROVIDER__ENDPOINT
assertMastraProviderCredentials(); // fails closed without a resolvable credential
```

##### Dagster backend (`@decaf-ts/as-graph/dagster`)

`DagsterGraphExecutionBackend` translates the canonical document into Dagster
job/schedule/sensor artifacts and dispatches execution through a host-injected
`DagsterClient` port — Dagster is a Python orchestration engine with no official
JavaScript runtime, so the client (and any op body for custom node kinds) is
always host-supplied. The pin recorded in the package is `1.13.25`
(`DAGSTER_PINNED_VERSION`, sourced from PyPI), which the generated artifacts
target. The backend reports `codeMode: "unsupported"` (code-mode workflows are
rejected before translation with `GRAPH_DAGSTER_CODE_MODE_UNSUPPORTED`), and
workflow listing/lookup is supported exactly when the wired client port exposes
`listJobs`/`getJob` (`dagsterBackendCapabilities(client)`).

The exported `DAGSTER_CAPABILITY_TABLE` declares, per feature, whether Dagster
supports it natively, not at all, or only through an extension point: sequential
nodes, `if`/`switch` routing, `foreach` (DynamicOut fan-out), schedule triggers,
and webhook/event/form/chat triggers (sensors) are supported; `while`/`until`
loops, suspend/resume, human approval, and code-mode surfaces are declared
`not_supported` so translation fails loudly rather than silently dropping them;
manual triggers and agent/custom node kinds are extension points
(`DagsterOpResolver` supplies the fixed op body; unmapped kinds fail loudly).

```typescript
import { DagsterGraphExecutionBackend } from "@decaf-ts/as-graph/dagster";

const backend = new DagsterGraphExecutionBackend(); // self-registers under the "dagster" flavour
await backend.initialize({
  client,      // host-injected DagsterClient port (required)
  opResolver,  // optional DagsterOpResolver for non-built-in kinds
  tags,        // optional default run tags
});
// pass `backend` via GraphExecutionEngineConfig.backend
```

#### Persistence (`@decaf-ts/as-graph/ram`)

Run lifecycle and cached/pinned-value persistence always flows through Decaf repositories over a
**provided** adapter — the stores never create one implicitly. The `./ram` export contains:

| Export | Role |
| --- | --- |
| `GraphRunModel` / `GraphRunRepository` | Run lifecycle records (durable run history), persisted as `graph_run` rows |
| `GraphRunEventModel` / `GraphRunEventRepository` | Run event envelopes (SSE replay/audit), persisted as `graph_run_event` rows; live subscribers stay in-process |
| `GraphValueModel` / `GraphValueRepository` | Cached/pinned graph values (must survive restarts for pinning), persisted as `graph_value` rows; per-execution runtime values are not persisted |
| `GraphNodeRepository` | Node-kind catalogue rows (one row per registered kind, persisted as `graph_node`); the `GraphNodeModel` row class lives in `./shared` so backend stores and UI listing/forms share it |
| `RamGraphRunStore` / `RamGraphRunEventStore` | Adapter-backed `GraphRunStore`/`GraphRunEventStore` implementations; construct with an initialized adapter |
| `createRamGraphAdapter(alias?)` | Creates and initializes a `RamAdapter` (tests); production passes a durable adapter — see [Durable Postgres lane](#durable-postgres-lane-decaf-tsas-graphtypeorm) |
| `createGraphValueRepository(adapter)` | Factory for a fresh `GraphValueRepository` instance over the provided adapter |

Cached/pinned values read back as `GraphCachedValue` expose `createdAt`, `updatedAt`, and
`expiresAt` as true ISO-8601 strings: `GraphValueRepository` round-trips the persisted `Date`
before calling `toISOString()` so Decaf's date-model locale format never leaks into cached-value
timestamps.

```typescript
import { RamGraphRunStore, createRamGraphAdapter } from "@decaf-ts/as-graph/ram";

const adapter = await createRamGraphAdapter();
const runStore = new RamGraphRunStore(adapter);
```

The `InMemoryGraphRunStore`/`InMemoryGraphRunEventStore` classes exported from the main entry point
are in-process test doubles for the SSE/concurrency test suites; they are not exported from `./ram`
and must not be used as production persistence. In a NestJS host,
`GraphExecutionModule.forRoot({ valueAdapter, runAdapter })` wires these adapter-backed stores
automatically (see [NestJS](#nestjs)).

#### Durable Postgres lane (`@decaf-ts/as-graph/typeorm`)

The stores never create an adapter implicitly: development boots persist through the built-in
`RamAdapter` (`./ram`), while production hosts must supply a durable adapter for the five as-graph
decaf tables (`graph_workflow`, `graph_run`, `graph_run_event`, `graph_node`, `graph_value`) plus the
mastra-layer decaf models. The `./typeorm` export is the durable production path (SAA-926 §6.4):
`createTypeormGraphAdapter({ dataSource })` builds and initializes a `@decaf-ts/for-typeorm` Postgres
adapter and registers it as the current decaf adapter, so the engine's repositories resolve the
flavoured entities.

The factory enforces the production contract on the host config (fail-closed):

- `type: "postgres"` only — the durable as-graph production path is Postgres.
- `synchronize: false` only — the `asgraph` schema is owned by the stack's bootstrap migrations
  (executed by the `db-migrate` one-shot service as the `mastra_migrator` role); the least-privilege
  `mastra_app` runtime role must never mutate it, and the factory force-sets the flag regardless.
- Credentials are resolved by the host from its environment or Docker secrets — never hard-coded.
- The as-graph decaf models are flavoured for TypeORM explicitly, their model modules are imported
  lazily (importing `./typeorm` never flips a development RAM boot sharing the process), structured
  Object/Array decaf columns are pinned to `jsonb` so the runtime shape matches the bootstrap DDL 1:1,
  and the model class is canonicalized before TypeORM entity resolution.

```typescript
import { createTypeormGraphAdapter } from "@decaf-ts/as-graph/typeorm";

const adapter = await createTypeormGraphAdapter({
  dataSource: {
    type: "postgres",
    host: "db.internal",
    port: 5432,
    username: "mastra_app",
    password: /* resolved by the host from its environment or Docker secrets */,
    database: "mastra",
    schema: "asgraph",
    synchronize: false,
  },
});
```

The standalone host selects this lane with `GRAPH_DB_DRIVER=postgres` — the connection is resolved
from the environment/Docker secrets (`GRAPH_DB_URL`, or `GRAPH_DB_HOST`/`GRAPH_DB_PORT`/
`GRAPH_DB_USER`/`GRAPH_DB_DATABASE` plus `GRAPH_DB_PASSWORD_FILE`; see the standalone-host
environment table under [Running each backend + UI combination](#running-each-backend--ui-combination)).

#### Consuming `shared` from a UI

A UI bundle imports only from `@decaf-ts/as-graph/shared` and stays engine-free:

```typescript
import {
  GraphWorkflowDocumentBuilder,
  graphWorkflowDocumentDeserializer,
  graphNodeManifest,
  graphVisualStyleOf,
  graphCategoryStyleOf,
} from "@decaf-ts/as-graph/shared";
import type { Constructor } from "@decaf-ts/decoration";
import { DoubleNode } from "./double-node";

// Render a palette from the same manifests the backend executes.
const manifest = graphNodeManifest(DoubleNode as unknown as Constructor, {
  name: "Double",
});

// Build or load the canonical document the backend will run.
const document = graphWorkflowDocumentDeserializer(savedJson);

// Resolve run feedback from engine events without importing the engine.
const style = graphVisualStyleOf(event.payload.state);
```

`shared/ui` exports only the shared UI metadata keys (`UIKeys`) that the graph reader inspects on
`@uielement`/`@uiprop` decoration; the framework-neutral view-model projections (`GraphNodeView`,
`GraphWorkflowView`) were retired and the canonical execution-state mapper lives in
`@decaf-ts/ui-decorators/graph`.

#### NestJS

`GraphExecutionModule.forRoot(options)` wires the engine into a NestJS app: the node catalogue API
(`GET /graph/node-types`, `GET /graph/node-types/:kind`, `GET /graph/node-types/:kind/icon`,
`POST /graph/node-types/:kind/resolve`, `POST /graph/node-types/:kind/methods/:method`), canonical
workflow persistence (`PUT|GET /graph/workflows/:workflowId`, `GET /graph/workflows` ownership-filtered
summaries, `POST /graph/workflows/validate`), the asynchronous run lifecycle (`POST /graph/runs` → `202`,
`GET /graph/workflows/:workflowId/runs` per-workflow run listing — with optional
`page`/`perPage` query params (`400` on non-integer or `< 1` values), and,
when the active backend is mastra and the workflow is mastra-owned, serving the
owner-scoped agent run-metrics page envelope `{ data, current, total, count }`
through the metrics gateway instead of local run rows,
`GET /graph/runs/:runId`, `GET /graph/runs/:runId/binary/:binaryId`,
`GET /graph/runs/:runId/events` SSE,
`DELETE /graph/runs/:runId` (cancel; `?purge=true` deletes a finished run), single-node
`POST /graph/test-steps`, n8n-style
`POST|DELETE /graph/runs/:runId/nodes/:nodeId/pin`), and the read-only engine capability API (`GET /graph/engines`,
`GET /graph/engines/:engineId`, `GET /graph/engines/:engineId/workflows`,
`GET /graph/engines/:engineId/workflows/:workflowId`).
The engine provider is a Decaf `ClientBasedService`: the module constructs `new GraphExecutionEngine()`
and initializes it with `await engine.boot(config)`.

The module also mirrors the populated node catalogue into repository-backed rows at boot: a
`GraphNodeModelService` provider upserts every registered node-kind manifest as a `GraphNodeModel`
row (`syncFromCatalogue`), so node kinds are exposed through repository/adapter CRUD and listing
(`GraphNodeRepository`) for whichever engine the host booted — mirroring the
`GraphWorkflowService`/`GraphRunModelService` persistence pattern.

The engine capability API serves a statically-derived, boot-time capability manifest
(`GraphEngineCapabilityService`): it is built once from the backends registered in the
`GraphExecutionBackendRegistry`, only allowlisted flavours (`local`, `mastra`, `dagster`) are advertised,
and no remote engine is ever probed. Capability advertisement is independent from run-admission
routing: an engine only routes its default backend plus host-enabled `drivers`. Every `detail` is a static, reviewed literal — no secrets and no
dynamic engine output. The manifest shape:

```typescript
{
  engines: [
    {
      engineId: "local",          // backend flavour (allowlisted id)
      displayName: "Local (built-in)",
      local: true,
      pinnedEngineVersion: "built-in", // "1.13.25" for dagster, MASTRA_PINNED_VERSION ("1.74.0") for mastra — the peer dependency contract is @mastra/core ^1.77.0
      capabilities: [
        { feature: "codeMode", verdict: "SUPPORTED", detail?: "…" },
        { feature: "workflowList", verdict: "NOT_SUPPORTED" },
        // …
      ],
    },
    // …
  ],
  defaultEngineId: "local",
}
```

The three-value verdict vocabulary (`SUPPORTED` / `NOT_SUPPORTED` / `EXTENSION_POINT`) is normalized
from the wrapper capability tables, so a partially-supported feature is never advertised as a usable
toggle. The workflow listing/lookup routes resolve through the engine-agnostic facade
(`listEngineWorkflows` / `getEngineWorkflow`) and answer `404` for an unknown engine id and `501` when
the selected engine declares no listing/lookup support. Engines are selected by allowlisted id only and
routes never reflect arbitrary query input; authentication defaults to `"required"` (a request without
an authenticated owner user is rejected with `401`) and can be relaxed to `"optional"` per host.

`GraphExecutionModuleOptions`:

| Option | Meaning |
| --- | --- |
| `initAdapter` / `adapterUser` | Secure-default adapter bootstrap: only `initAdapter: true` installs a standalone `RamAdapter`; otherwise the host must have configured a Decaf adapter via `DecafModule.forRoot(...)`, and construction fails closed with a `GraphStoreError` when none is current |
| `valueAdapter` | Adapter backing cached/pinned value persistence; falls back to the globally configured adapter (`Adapter.current`) |
| `runAdapter` | Adapter backing run and run-event persistence; falls back to `valueAdapter`, then to `Adapter.current`. Runs and run events always persist through the adapter-backed `@repository()` stores (`RamGraphRunStore` / `RamGraphRunEventStore`) — never a process-local map |
| `backend` / `backendFactory` | The active `GraphExecutionBackend` (must already be registered under its flavour) or an async factory that constructs and registers it at boot (used when host wiring is async, e.g. the Mastra runtime); `backend` wins when both are set |
| `drivers` / `defaultEngineId` / `knownDriverIds` | Host-enabled additional `GraphExecutionBackend`s made routable at admission for per-workflow driver selection (SAA-4579), the deployment default driver id, and driver ids recognised even when unregistered; when `drivers` is omitted only `backend` is routable. Global `GraphExecutionBackendRegistry` entries are not implicitly routable. |
| `seedWorkflows` | Canonical workflow documents seeded into the active backend at boot through the backend's `seedWorkflows` seam (see [Workflow seeding](#workflow-seeding)) |
| `credentialAuthorizer` | Stage-8 credential existence/authorization hook wired into the engine's document validator; without it, credential checks are shape/type-only. Any configured authorizer (including one supplied via a prebuilt `documentValidator`) marks the validator context-dependent and disables the engine's per-document preparation cache. |
| `nodeCredentials` | Ctx-bound credential/secret services (`GraphNodeCredentialServices`) used by credential-bearing nodes; omitted means credential-requiring nodes fail closed |
| `binaryStore` | Where workflow binaries are stored: a `GraphBinaryStore` (e.g. `BlobGraphBinaryStore`), `false` for inline binaries, or unset for the engine's in-process store |
| `authHandler` | `AuthHandler` class installed via `DecafAuthModule.forRoot` (the for-nest pattern; typical values: `KeycloakAuthHandler` / `KeycloakNamespaceAuthHandler` from `@decaf-ts/integrations/nest`). It primes every request context with the authenticated `user` / `roles` / `namespaces` / `organization`, which `GraphAuthValidator` authorizes each workflow and node against |
| `auth` | Engine auth enforcement: `"auto"` (default) enables authorization exactly when `authHandler` is a Keycloak handler, `"enabled"` always enforces, `"disabled"` never enforces |
| `authMatch` | Namespace comparison policy forwarded to the engine (`inherit` default / `exact`) |
| `authGlobal` | When `true` (default when `authHandler` is set), the auth interceptor is registered globally; `false` installs the handler without a global interceptor (routes opt in with `@Auth()`) |
| `authLogAccess` | When `true` (and `authHandler` is set), the handler emits OCSF-style access logs |
| `catalogue` / `workflows` / `runs` | Per-API authentication enforcement plus backend-enforced rate limits (`resolve`/`methods`) and document/run resource limits |
| `engines` | Options for the engine capability HTTP API: `auth` (`"required"` default / `"optional"`), `defaultEngineId` (the advertised default; ignored when it is not a registered, allowlisted engine id — the current backend flavour is used instead), and `rateLimit` (`windowMs`/`maxRequests`, default 120 requests per 60-second window on the `engines` throttler bucket) |

Without an `authHandler`, no auth middleware or interceptor is installed and graph auth requirements
fail closed. The engine's `GraphAuthValidator` runs before any node executes: it validates the
workflow-level auth requirements and every plan node's required namespaces against the principal and
throws `ForbiddenError` on the first ungranted requirement.

```typescript
import { GraphExecutionModule } from "@decaf-ts/as-graph/nest";
import { KeycloakAuthHandler } from "@decaf-ts/integrations/nest";

@Module({
  imports: [
    GraphExecutionModule.forRoot({
      // host-configured adapter via DecafModule.forRoot(...), or initAdapter: true
      // for the standalone RamAdapter
      authHandler: KeycloakAuthHandler,
      authGlobal: true,
      authLogAccess: true,
    }),
  ],
})
export class AppModule {}
```

##### Graph serving authentication (`@Public()` and the enforcement chain)

All four graph serving controllers — `GraphRunController`, `GraphWorkflowController`,
`GraphNodeCatalogueController`, and `GraphEngineController` — carry `@Public()` from
`@decaf-ts/for-nest`, opting their routes out of the global `AuthInterceptor` that
`DecafAuthModule.forRoot` installs when `authGlobal` is `true`. Without the marker, that
interceptor's `authHandler.authorize(...)` gate ran before the controllers' own
route-level policy could apply, and its `AuthorizationError` — a decaf error, not a Nest
`HttpException` — surfaced the intended `401` as a generic `500`.

`@Public()` is not an anonymous-access grant. The authoritative enforcement chain is:

1. **Context priming** — the for-nest `AuthMiddleware` still runs and calls
   `authHandler.prime(...)`, putting the authenticated `user`, `roles`, `namespaces`,
   and `organization` on the `DecafRequestContext`.
2. **Surface policy** — each controller's `requireAuthenticatedContext()` enforces the
   per-API `auth` option: the `"required"` default rejects a request with no request
   context or no resolved owner user with `401`; `"optional"` admits anonymous callers
   for standalone runs.
3. **Engine authorization** — `GraphAuthValidator` authorizes the workflow-level
   requirements and every plan node's required namespaces/roles against the primed
   principal and fails closed with `ForbiddenError` before any node executes.
4. **Ownership checks** — service-level rules (never a controller option) gate the
   data: the `allowAnonymousAccess` tolerance widens *read* visibility of owner-less
   resources only, payload projection (`inputs`/`result`/`error` on run rows) is served
   on owner equality, and writes (workflow overwrites, run cancellation) require strict
   owner equality.

#### Running each backend + UI combination

The standalone host (`bin.as-graph-server`, `lib/cjs/nest/graph/main.cjs`) boots exactly one engine
variant, selected by `GRAPH_BACKEND_ENGINE`, and serves the C20 capability manifest
(`GET /graph/engines`) plus the per-engine workflow catalogue
(`GET /graph/engines/{engineId}/workflows`). The for-angular graph page talks to it over
`http://localhost:3000` (`GRAPH_BACKEND_URL`) and needs no code change when the variant changes — it
lists whatever the backend advertises and gates its actions on the served capabilities.

**Build first.** The scripts run the compiled entrypoint, so `npm run build` (or `build:prod`) must
have produced `lib/cjs/nest/graph/main.cjs`.

| Combination | Boot the backend | Run the UI | Backend port | Extra prerequisites |
| --- | --- | --- | --- | --- |
| standard (local engine) | `npm run start:backend` / `start:backend:local` | `npm run start` (for-angular, `:8110`) | `3000` | none — built-in reference interpreter |
| mastra | `npm run start:backend:mastra` | `npm run start` (for-angular, `:8110`) | `3000` | `@mastra/core` peer installed (`^1.77.0`) |
| dagster | `npm run start:backend:dagster` | `npm run start` (for-angular, `:8110`) | `3000` | a Dagster gateway + `DAGSTER_GRAPHQL_URL` (see below) |

From `for-angular`, `npm run start:dev` (local), `start:dev:mastra`, and `start:dev:dagster` boot
the backend and the UI together with `concurrently`.

| Variable | Default | Meaning |
| --- | --- | --- |
| `GRAPH_BACKEND_ENGINE` | `local` | Deployment default execution driver: `local` \| `mastra` \| `dagster`. A workflow's `@driver`/`@config` selection can override it per run (see [Per-workflow execution driver selection](#per-workflow-execution-driver-selection-driver--config--observability)); an unknown value fails closed with `GRAPH_BACKEND_ENGINE_UNKNOWN` |
| `GRAPH_BACKEND_PORT` | `3000` | Backend HTTP port (the standalone binary also accepts the port as its first argument) |
| `DAGSTER_GRAPHQL_URL` | unset | Read-only Dagster client target. Without it the dagster backend still boots and serves the manifest, but the catalogue reports `NOT_SUPPORTED` (`501`) |
| `DAGSTER_EXECUTION_ENABLED` | `false` | Opt-in gate for launching/replaying existing Dagster runs |
| `GRAPH_DB_DRIVER` | unset | `postgres` boots the durable TypeORM/Postgres adapter (SAA-926 §6.4); anything else keeps the development `RamAdapter` posture |
| `GRAPH_DB_URL` | unset | Full Postgres DSN for the durable lane — an alternative to the parts below plus the password file |
| `GRAPH_DB_HOST` / `GRAPH_DB_PORT` / `GRAPH_DB_USER` / `GRAPH_DB_DATABASE` | — / `5432` | Durable-lane connection parts used when `GRAPH_DB_URL` is unset; an incomplete set fails closed at boot |
| `GRAPH_DB_PASSWORD_FILE` | `/run/secrets/postgres_app_password` | Docker secret file carrying the `mastra_app` runtime password (the value is never logged) |
| `GRAPH_DB_SCHEMA` | `asgraph` | Postgres schema owning the as-graph decaf tables |
| `GRAPH_BACKEND_URL` | `http://localhost:3000` | for-angular injection token for the backend base URL (a provider override, not an env var) |

The host binds to `127.0.0.1` and only admits `http://localhost`/`http://127.0.0.1` CORS origins
(development posture, SAA-595 F5).

##### Demo workflow seeding

Each boot variant seeds only its own demo registry (SAA-1549 demo ownership).
`loadGraphDemoWorkflows(variant)` (exported from
`@decaf-ts/as-graph/nest`) resolves the variant's fixture registry — the
local engine imports `basicWorkflowFixtures` from
`@decaf-ts/as-graph/workflows` (`src/workflows/basic/`), the mastra engine
imports `mastraWorkflowFixtures` from `@decaf-ts/as-graph/workflows/mastra`
(`src/workflows/mastra/`), and Dagster receives no synthetic seed at all: its
catalogue always lists the deployed Dagster workflows/jobs. The loader is
best-effort — when the registry module is unavailable it returns an empty
seed set and never fails the boot. Operators can
suppress boot-time seeding with `GRAPH_SEED_DEMO=off` (also
`false`/`0`/`no`/`disabled`) — any other value (or an unset variable) keeps the
default on. The fixture registries are demo/test content shipped through the
`workflows` subpath exports — not part of the engine contract.

##### Standard (local engine)

No backing service. Build the backend, boot it, and run the UI in a second terminal:

```bash
# as-graph
npm run build && npm run start:backend        # http://127.0.0.1:3000 (engine: local)
# for-angular
npm run start                                 # http://localhost:8110
```

Verify the backend advertises the local engine:

```bash
curl -s http://127.0.0.1:3000/graph/engines   # .defaultEngineId == "local"
```

Open the workflow catalog (`http://localhost:8110/workflows`); the workflow table lists the
workflows persisted in the backend's local engine store, including the seeded demo fixture set.

##### Mastra

In-process; the prerequisites are the `@mastra/core` peer dependency (`^1.77.0`,
resolved by `npm install` in `as-graph`, alongside the optional `@mastra/memory`,
`@mastra/libsql`, and `@mastra/pg` peers consumed by the memory/vector-store
layers) and the langfuse credentials (`LANGFUSE_PUBLIC_KEY` /
`LANGFUSE_SECRET_KEY` in `.env.secret`) — the observability lane is on by
default and fails closed without them; disable it with
`MASTRA__OBSERVABILITY__ENABLED=false`. The host lazily builds a real
`@mastra/core` runtime. The standalone host's mastra wiring declares an
explicit `InMemoryStore` (development posture); a production host must
configure Mastra storage explicitly and durably through
`MastraBackendConfig.storage` and verify
`backend.storageStatus.domains.workflows === "durable"` (see the
[Mastra backend](#mastra-backend-decaf-tsas-graphmastra) section).

```bash
npm run start:backend:mastra                  # engine: mastra, still on :3000
```

The Mastra catalogue lists the workflows registered in the process: the seeded demo fixture set
(see [Demo workflow seeding](#demo-workflow-seeding)) plus every workflow already compiled/executed
in the process (its `workflowList`/`workflowLookup` capability). The manifest advertises the mastra
engine and its per-feature verdicts.

##### Dagster

Dagster is Python-side and has no JavaScript runtime, so the backend lists/executes through a
host-injected `DagsterClient` built from `DAGSTER_GRAPHQL_URL`. Provision the pinned gateway fixture
(Docker; Dagster `1.13.25`) with the integration harness:

```bash
# as-graph: boot the integration service matrix + the pinned gateway (its GraphQL URL is persisted to the it-env file)
npm run prepare-it-tests                      # publishes the gateway at http://127.0.0.1:3300/graphql
DAGSTER_GRAPHQL_URL=http://127.0.0.1:3300/graphql npm run start:backend:dagster
npm run teardown-it-tests                     # when done
```

Without `DAGSTER_GRAPHQL_URL` the dagster host still boots and serves the manifest; with the
seeded fixture set its catalogue lists those fixtures read-only, while a release-packaged host
with an empty seed set answers `501` (`NOT_SUPPORTED`). To run against an already-running Dagster, set
`DAGSTER_GRAPHQL_URL` yourself and skip `prepare-it-tests`.

> **Environment note (CI sandbox):** inside a container (`/.dockerenv`), the fixture joins the
> runner's network namespace and binds `127.0.0.1:3000`, which collides with the graph backend's
> default port. On a normal host the fixture is published at `127.0.0.1:3300`, so there is no
> collision. Because the for-angular UI is wired to `http://localhost:3000`, run the Dagster gateway
> on a host (or another namespace) and keep the graph backend on `3000` when exercising the UI +
> dagster combination.

##### Verifying the UI lists a backend's scenarios

1. `GET /graph/engines` returns the manifest with `defaultEngineId` equal to the booted variant.
2. `GET /graph/engines/{engineId}/workflows` returns that engine's catalogue (`200`), or `501` when
   the engine declares no listing support (dagster without a client and without seeded fixtures).
3. In the UI the workflow table shows the catalogue rows and gates create/run/save per the manifest
   verdicts; switching variants requires no UI code change.

##### Running each variant's test suite

| Variant | Command |
| --- | --- |
| standard (local) | `npm run test:integration:standard` |
| mastra | `npm run test:integration:mastra` |
| dagster | `npm run prepare-it-tests` then `npm run test:integration:dagster` (or `npm run teardown-it-tests` after) |
| backend host boot (all variants + standalone binary) | `npm run test:integration:backend` |

The dagster suite needs the gateway fixture (`prepare-it-tests`) and Docker; it skips honestly when
no gateway is prepared. The standalone-binary boot test needs the `lib/cjs` build and skips when it
is absent. All integration suites resolve their live endpoints from the service matrix booted by
`npm run prepare-it-tests` (see [Integration service matrix](#integration-service-matrix)); absent
infra is skipped honestly rather than faked.

#### Scripts

| Script | Purpose |
| --- | --- |
| `npm run build` / `build:prod` | Compile ESM + CJS + types; `postbuild`/`postbuild:prod` run the `check:emitted-specifiers` guard, which fails the build when any relative module specifier in the emitted `lib/cjs`/`lib/esm` output does not resolve |
| `npm run start:backend` / `start:backend:local` | Boot the standalone host with the built-in local engine (`:3000`) |
| `npm run start:backend:mastra` | Boot the standalone host with the Mastra engine (`GRAPH_BACKEND_ENGINE=mastra`) |
| `npm run start:backend:dagster` | Boot the standalone host with the Dagster engine (`GRAPH_BACKEND_ENGINE=dagster`) |
| `npm run test:integration:standard` / `:mastra` / `:dagster` | Run one engine variant's integration suite |
| `npm run test:integration:backend` | Run the host-boot integration suite (all variants + standalone binary) |
| `npm run prepare-it-tests` / `teardown-it-tests` | Boot / stop the integration service matrix (`docker/tests-compose.yml`, 12 services), the pinned Dagster gateway fixture, and — when the sibling `integrations` checkout is present — its Postgres harness on `:55435`; it reinstalls (`npm install --include=dev`) when `node_modules` no longer matches the lockfile — see [Integration service matrix](#integration-service-matrix) |
| `npm run test:unit` / `test:integration` / `test:e2e` | Run the Jest unit / integration / e2e suites |
| `npm run test:unit:pdf` | Run the `ReadPDFNode` unit suite through `jest.pdf.config.cjs`; `pdf-parse`'s `pdfjs-dist` fake worker needs the Node `--experimental-vm-modules` runtime, so the file stays excluded from the default Jest config and runs first in `test:all` (and therefore in `test`, `test:dist`, `coverage`, `prepare-pr`, and `prepare-release`) |
| `npm run test:evals` | Run the standalone eval suite (`jest -c jest.eval.config.cjs` over `tests/evals/*.eval.ts`; never picked up by the main Jest config) |
| `npm run test:performance` | Run the local-driver performance suite (`jest.performance.config.cjs`, `tests/performance/drivers.performance.test.ts`), reporting p50/p95/p99, runs/s, events/s and peak RSS to `var/benchmarks/`; excluded from `test:all` |
| `npm run test:all` | Run the entire Jest suite (unit, integration, e2e) plus the `test:unit:pdf` lane; the in-band run of ~290 suites exceeds Node's default ~4 GB heap, so it sets `--max-old-space-size=8192` (inherited by `coverage`, `test:dist`, `prepare-pr`, and `prepare-release`) |
| `npm run test:dist` | Re-run the full suite against the compiled artifacts: a `TEST_TARGET=lib` pass retargets every source-relative import to `lib/cjs` through `scripts/jest-target-resolver.cjs` (run `npm run build` first — a missing emitted file fails loudly), then a `TEST_TARGET=dist` pass exercises the rolled-up `dist/as-graph.cjs` bundle through `tests/unit/ts-workspace.test.ts` (the bundle exposes only the package barrel, so the deep-import suites stay on the lib pass). See [Test target selection](#test-target-selection) |
| `npm run prepare-pr` / `prepare-release` | Lint-fix, production build, coverage, and the docs build; `prepare-release` additionally runs both `test:dist` target passes so the release is certified against `lib` and `dist`, not just the sources |
| `npm run test:circular` | Check the source for circular dependencies |
| `npm run coverage` | Test run with coverage into `workdocs/reports/coverage` |
| `npm run lint` / `lint-fix` | ESLint |
| `npm run docs` | Regenerate `README.md` from `workdocs/Readme.md` (via `markdown-include`) and build the generated JSDoc site into `docs/` |
| `npm run uml` / `drawings` | Render `workdocs/uml/*.puml` and `workdocs/drawings/*.drawio` into `workdocs/resources` |
| `repo:readme` | Regenerate `README.md` from `workdocs/Readme.md` |

##### Test target selection

`TEST_TARGET` selects which build of the package a Jest run loads — the Decaf
workspace convention `src | lib | dist`, resolved by
`tests/workspace-target.ts`:

- `src` (the default, and any unset value) resolves the TypeScript sources —
  the historical source-mode resolution, unchanged.
- `lib` retargets every source-relative import landing under `src/` to the
  matching emitted file under `lib/cjs` through
  `scripts/jest-target-resolver.cjs`, wired as the Jest `resolver` in
  `jest.config.cjs` (with `cjs` added to `moduleFileExtensions`). Run
  `npm run build` first: the resolver fails loudly instead of silently mixing
  sources into the lib pass.
- `dist` loads the rolled-up `dist/as-graph.cjs` / `dist/as-graph.js` bundle
  through `tests/unit/ts-workspace.test.ts`. The bundle intentionally exposes
  only the package barrel, so the deep-import suites cannot run against it —
  the dist pass pins the public surface (exports, built-in kinds, engine
  wiring) while the lib pass exercises the emitted modules.

`npm run test:dist` runs the entire suite once per target (lib, then dist), and
`npm run prepare-release` runs coverage plus both target passes before the docs
build.

#### Integration service matrix

The integration suites and `npm run coverage` run against the
production-grade service matrix booted by `npm run prepare-it-tests`
(SAA-1142):

- **Compose file:** `docker/tests-compose.yml` (compose project
  `as-graph-it`), 12 services — Postgres 16, PGVector (pg 17), Apache AGE
  (pg 17), MySQL 8, SQL Server 2022, Redis, RabbitMQ 3.13 (AMQP on `55672`,
  `asgraph`/`asgraph`, management plugin), MinIO (S3), fake-gcs-server
  (GCS), Azurite (Azure Blob), SFTP (atmoz/sftp), and Mailpit (SMTP sink) —
  plus the pinned Dagster gateway fixture built by `tests/integration/dagster`
  and, when the sibling `integrations` checkout is present, its Postgres
  harness (`decaf-postgres-integration`, published on `:55435`; required by
  the RLS credential suites, skipped gracefully when the checkout is absent).
- **Contract:** every endpoint is probed before the script succeeds, and the
  resolved endpoints are written to the git-ignored
  `var/as-graph-it/.it-env.json`, which `tests/integration/it-env.setup.cjs`
  loads for every Jest run (without overriding a value the caller already
  exported). The Dagster gateway is published at
  `http://127.0.0.1:3300/graphql` on a plain host
  (`http://127.0.0.1:3000/graphql` inside a containerized runner).
- **Knobs:** `AS_GRAPH_IT_HOST` overrides the service host (a containerized
  runner defaults to the Docker bridge gateway `172.17.0.1`, a plain host to
  `127.0.0.1`), `AS_GRAPH_IT_SKIP_BUILD=1` reuses an existing `lib` build
  for a fast infra-only re-prepare, and `INTEGRATIONS_DIR` overrides the
  location of the sibling `integrations` checkout whose Postgres harness
  `prepare-it-tests` boots (default: `../integrations`).
- **Teardown:** `npm run teardown-it-tests` stops the gateway, the service
  matrix, and the sibling integrations Postgres harness (when its checkout is
  present), keeping the named volumes so the next prepare is fast; pass
  `--volumes` for a full reset of service state.
- **Honest skips:** without the booted matrix the live suites skip honestly.
  Suites needing a real external SaaS credential (GitHub, GitLab, Airtable,
  Gmail, Slack, Teams, Telegram, Google Sheets, and the Stage 5c vendor live
  cases — Discord, WhatsApp, Outlook, Confluence, Jira, Google Docs, Google
  Calendar, Microsoft Excel, Microsoft SharePoint) stay skipped until that
  credential is configured — the harness never fabricates one and never
  starts a vendor stub in place of live infrastructure, and each skip title
  names the exact missing env var. The Stage 5c vendor suites' behavioural
  cases always run against process-local loopback HTTP stubs (no provider is
  ever contacted), so only their read-only live cases depend on a credential.

Docker (with a reachable daemon) and devDependencies are the only
prerequisites.

#### Test environment prerequisites

The test and documentation lanes need the declared `devDependencies` present in `node_modules`. An
install made under `NODE_ENV=production` (where npm defaults to `--omit=dev`) leaves them out and
produces module-resolution failures that are install gaps, not product regressions:

- `@nestjs/testing` missing — `tests/unit/graph/mastra/MastraCatalogueOwnership.test.ts` and
  `tests/unit/graph/GraphPortManifestElement.test.ts` cannot load.
- `eslint` missing — `tests/unit/graph/boundary-wall.test.ts` cannot spawn
  `node_modules/.bin/eslint`.
- `@decaf-ts/utils` missing — `npm run docs` fails with `build-scripts: not found` (and the
  JSDoc/README toolchain cannot run).

Run the install with devDependencies enabled (`NODE_ENV=development npm install`) before treating
those failures as defects.

#### FAQ and known issues

**Why does `engine.boot({ registry })` throw `GRAPH_VALUE_ADAPTER_MISSING`?**
The engine needs a Decaf adapter for cached/pinned values. Pass `valueAdapter` (for example
`await createRamGraphAdapter()` in tests or a durable adapter in production) or configure a current
adapter with `Adapter.setCurrent(...)` / `DecafModule.forRoot(...)` before booting.

**Why does a code node or expression fail with `GRAPH_CODE_SANDBOX_NOT_CONFIGURED`?**
No `codeSandboxEvaluator` is configured. Provide one on `GraphExecutionEngineConfig`
(the built-in `IsolatedVmCodeSandboxEvaluator` requires the `isolated-vm` devDependency/host
dependency to be installed).

**Why does a Mastra host fail to boot with `GRAPH_MASTRA_CREDENTIALS_UNAVAILABLE` or observability errors?**
The Mastra observability lane is enabled by default and fails closed when the langfuse credential
environment variables are missing. For local development set `MASTRA__OBSERVABILITY__ENABLED=false`;
for real runs put the credential values in the git-ignored `.env.secret` and keep only their
variable names in configuration. A `pg`/`pgvector`/credentialed `redis` connection must use a
`credentialRef`; plaintext credential fields in `connection` are rejected with
`GRAPH_MASTRA_PLAIN_CREDENTIAL_REFUSED`.

**Why does a workflow with `core.agent.*` or `core.io.browser` fail with `GRAPH_LOCAL_UNSUPPORTED_NODE_KIND`?**
Those kinds are Mastra-only. Boot `MastraGraphExecutionBackend` (or select the mastra driver), and
import the node registry from `@decaf-ts/as-graph/mastra/nodes`. The local engine intentionally
loads zero `@mastra` modules.

**Why is my credential check skipped on a repeated run, or why did caching stop?**
The engine caches validation/planning by document object identity unless the effective validator is
context-dependent. Configuring a `credentialAuthorizer` (top-level or inside a prebuilt
`documentValidator`) disables that cache so stage-8 credential checks re-run on every execution.

**Why do the `pg`/`mysql2`/`mssql`/`amqplib`/`pdf-parse` nodes fail to import?**
These optional client packages are `devDependencies` here and are not installed automatically for a
consumer. Install the package used by the node kinds your workflow executes.

**Why does `npm run start:backend` fail after editing source?**
The `start:backend*` scripts run the compiled `lib/cjs/nest/graph/main.cjs`. Run `npm run build`
first.

**Why does the Dagster host answer `501` for workflow listing?**
Dagster is read-only and lists deployed jobs only; without a `DagsterClient` constructed from
`DAGSTER_GRAPHQL_URL` (or with no seeded jobs) the catalogue reports `NOT_SUPPORTED` (`501`).

**Why do integration tests skip instead of failing?**
Most live suites need the Docker service matrix (`npm run prepare-it-tests`) or external SaaS
credentials. Without them the suites skip honestly and name the missing environment variable; the
behavioural vendor suites still run against loopback stubs.

**Why does `NODE_ENV=production npm install` break tests/docs?**
npm omits `devDependencies` under `NODE_ENV=production`, removing packages such as `@nestjs/testing`,
`eslint` and `@decaf-ts/utils` that the test/doc lanes need. Reinstall with development dependencies
enabled.

**Known issues**
- Generated images under `workdocs/uml/` are git-ignored; contribute or review the `.puml` sources.
- `@decaf-ts/as-graph`'s optional driver packages are not declared as optional peers (only the
  `@mastra/*` packages are); consumers must install the drivers for the node families they use.
- The root-level `workdocs/reports/` and coverage HTML are generated artifacts, not source.


### Related

[![Readme Card](https://github-readme-stats.vercel.app/api/pin/?username=decaf-ts&repo=as-graph)](https://github.com/decaf-ts/as-graph)

- [`@decaf-ts/as-zod`](https://github.com/decaf-ts/as-zod) — Model ↔ Zod conversion, used to derive port schemas.
- [`@decaf-ts/ui-decorators`](https://github.com/decaf-ts/ui-decorators) — rendering decorators consumed by node display manifests.
- [`@decaf-ts/integrations`](https://github.com/decaf-ts/integrations) — the graph integration this package supersedes; see its migration notes.


### Social

[![LinkedIn](https://img.shields.io/badge/LinkedIn-0077B5?style=for-the-badge&logo=linkedin&logoColor=white)](https://www.linkedin.com/in/TiagoVenceslau/)




#### Languages

![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?style=for-the-badge&logo=typescript&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
![NodeJS](https://img.shields.io/badge/Node.js-43853D?style=for-the-badge&logo=node.js&logoColor=white)
![ShellScript](https://img.shields.io/badge/Shell_Script-121011?style=for-the-badge&logo=gnu-bash&logoColor=white)

## Getting help

If you have bug reports, questions or suggestions, please [create a new issue](https://github.com/decaf-ts/as-graph/issues/new/choose).

## Contributing

I am grateful for any contributions made to this project. Please read [this](./workdocs/tutorials/Contributing.md) to get started.

## Supporting

The first and easiest way you can support it is by [Contributing](./workdocs/tutorials/Contributing.md). Even just finding a typo in the documentation is important.

Financial support is always welcome and helps keep both me and the project alive and healthy.

So if you can, if this project in any way. either by learning something or simply by helping you save precious time, please consider donating.

## License

This project is licensed under the [Mozilla Public License 2.0 (MPL-2.0)](./LICENSE.md).

By developers, for developers...