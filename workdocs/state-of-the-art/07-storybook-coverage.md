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
