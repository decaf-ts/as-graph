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
