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
