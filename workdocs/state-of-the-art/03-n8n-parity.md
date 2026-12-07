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
