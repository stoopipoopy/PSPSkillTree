# Petro Space Program — Tech Tree: Build Spec (contract for all contributors)

A standalone, zero-dependency, zero-build web app: an interactive **skill/tech tree** of
amateur-rocketry & aerospace-engineering technologies that doubles as an **engineering log**.
Nodes are "unlocked" as the owner masters them; nodes have prerequisites ("requires") so
e.g. `L1 Rocketry` → `L2 Rocketry`, and `L2 Rocketry` + `Interstages` → `Two-Stage Rocketry`,
and `Two-Stage Rocketry` + `Flight Computers` → `Mature Two-Stage Rocketry`.
Users can add / edit / delete any node (seeded or custom) and keep dated log entries per node.

## Hard technical rules

- **Plain classic `<script>` tags, NO ES modules, NO imports, NO npm deps, NO CDNs, NO fonts from the web.**
  The app must work by double-clicking `index.html` (file:// protocol) fully offline.
- Everything hangs off one global namespace: `window.PSP` (created in `js/core.js`, loaded first).
  Each file is wrapped in an IIFE: `(function (PSP) { 'use strict'; ... })(window.PSP);`
- Modern browsers only (Chrome/Edge/Firefox/Safari latest). ES2020 is fine.
- Never use `innerHTML` with user-provided strings unless escaped via `PSP.util.esc()`.
- Each module owns ONLY the files assigned to it. Do not edit other files; if you need
  something from another module, rely on the API in this spec.
- Script load order (in `index.html`): `js/core.js`, `data/seed.js`, `data/library.js`,
  `js/store.js`, `js/graph.js`, `js/panel.js`, `js/editor.js`, `js/app.js`.
  Modules must not run DOM work at load time except registering; `js/app.js` calls the
  `init()` functions on `DOMContentLoaded` in this order: `store.init()`, `graph.init()`,
  `panel.init()`, `editor.init()`, then its own setup.

## File ownership

| File(s) | Owner |
|---|---|
| `index.html`, `js/core.js`, `SPEC.md` | coordinator (already written; read-only for you) |
| `data/seed.js`, `data/library.js` | content agent |
| `js/store.js`, `tests/store.test.js` | store agent |
| `js/graph.js`, `css/graph.css` | graph agent |
| `js/panel.js`, `css/panel.css` | panel agent |
| `js/editor.js`, `css/editor.css` | editor agent |
| `js/app.js`, `css/base.css` | app-shell agent |
| `manifest.webmanifest`, `sw.js`, `assets/*` (icons), `tools/build.mjs`, `dist/` | packaging agent |

## Data model

```js
// A tech node
{
  id: 'l2-rocketry',            // unique slug, [a-z0-9-]+
  title: 'L2 Rocketry',
  category: 'propulsion',       // one of PSP.CATEGORIES keys (below)
  icon: '🚀',                   // a single emoji (optional; falls back to category icon)
  description: 'Short paragraph (1–3 sentences) of what this tech is / why it matters.',
  requires: ['l1-rocketry'],    // ids of prerequisite nodes. ALL are required (AND).
  tags: ['certification','tripoli'],
  status: 'none',               // stored status: 'none' | 'in-progress' | 'unlocked'
  unlockedAt: null,             // ISO date string 'YYYY-MM-DD' when unlocked, else null
  pos: null,                    // optional manual layout override {x:number,y:number}; null = auto-layout
  custom: false,                // true if created by the user (seed/library nodes are false)
  log: [                        // engineering log entries, newest first is NOT required (sort on display)
    { id: 'log-…', date: '2026-11-02', title: 'First L1 flight', body: 'Free text, newlines allowed.',
      links: ['https://…'] }
  ]
}
```

**Derived state** (never stored) – `PSP.store.stateOf(id)`:
- `'unlocked'` if status==='unlocked'
- `'in-progress'` if status==='in-progress'
- `'available'` if every id in `requires` is unlocked (or requires is empty)
- `'locked'` otherwise.
Status changes are NOT blocked by prerequisites (the owner may have learned things out of order),
but the UI should show a soft warning when unlocking a node whose prereqs aren't all unlocked.

**Depth / tier** (derived): `depth(id) = 0` if no requires, else `1 + max(depth(req))`.
Requires graph must stay acyclic; `store` rejects edits that create cycles.

### Categories — `PSP.CATEGORIES` (defined in core.js)

| key | label | color var | icon |
|---|---|---|---|
| `foundations` | Foundations | `--cat-foundations` | 📐 |
| `propulsion` | Propulsion | `--cat-propulsion` | 🔥 |
| `structures` | Structures & Materials | `--cat-structures` | 🧱 |
| `aerodynamics` | Aerodynamics | `--cat-aerodynamics` | 🌬️ |
| `avionics` | Avionics & Electronics | `--cat-avionics` | 📟 |
| `software` | Software & Simulation | `--cat-software` | 💻 |
| `recovery` | Recovery | `--cat-recovery` | 🪂 |
| `manufacturing` | Manufacturing | `--cat-manufacturing` | 🛠️ |
| `testing` | Testing & Ground Systems | `--cat-testing` | 🧪 |
| `vehicles` | Vehicles & Milestones | `--cat-vehicles` | 🛰️ |

### Persisted state (localStorage key `psp.techtree.v1`)

```js
{ version: 1, title: 'Petro Space Program', nodes: [ ...Node ], updatedAt: ISO,
  removedSeedIds: [ ... ] }   // so deleted seed nodes don't reappear
```
Export/import file format: the same object, plus `format: 'psp-techtree'`.

## core.js (written) — `PSP.util`, `PSP.bus`, `PSP.CATEGORIES`

- `PSP.bus.on(evt, fn)` → returns unsubscribe fn; `PSP.bus.off(evt, fn)`; `PSP.bus.emit(evt, payload)`.
- `PSP.util.esc(str)` HTML-escape. `PSP.util.slugify(str)`. `PSP.util.uid(prefix)`.
  `PSP.util.today()` → 'YYYY-MM-DD'. `PSP.util.el(tag, attrs, ...children)` tiny DOM builder
  (attrs: `class`, `text`, `html`(trusted only), `on:click`, `dataset`, any other attr).
  `PSP.util.debounce(fn, ms)`. `PSP.util.formatDate('YYYY-MM-DD')` → 'Nov 2, 2026'.
  `PSP.util.toast(message, kind='info'|'success'|'warn'|'error')` shows a toast in `#toasts`.
  `PSP.util.confirm(message, {okText, danger}) → Promise<boolean>` (simple modal using `#confirm-dialog`).
  `PSP.util.catOf(node)` → category object (falls back to foundations).

## Event bus contract (`PSP.bus`)

| event | payload | emitted by | meaning |
|---|---|---|---|
| `state:changed` | `{reason, id?}` | store | any data change (reason: 'add','update','remove','status','log','import','reset','layout') |
| `node:select` | `{id}` or `{id:null}` | graph, panel, app (search) | select a node (panel opens, graph highlights) |
| `node:focus` | `{id}` | panel, app | pan/zoom graph to center that node (also selects) |
| `node:edit` | `{id}` | panel, graph (dblclick) | open editor for an existing node |
| `node:new` | `{requires?: string[]}` | app toolbar, panel ("add follow-up tech") | open editor for a new node |
| `filter:changed` | `{query, categories:Set<string>|null, states:Set<string>|null}` | app | graph dims non-matching nodes |
| `library:open` | `{}` | app | editor shows the suggestion-library browser |
| `view:fit` | `{}` | app | graph fits whole tree in view |

## store.js — `PSP.store`

```
init()                       // load from localStorage or seed (PSP.SEED) ; merge new seed nodes not removed
getAll() -> Node[]           // live array copy (shallow-cloned nodes ok)
get(id) -> Node|undefined
stateOf(id) -> 'locked'|'available'|'in-progress'|'unlocked'
depthOf(id) -> number
children(id) -> Node[]       // nodes that list id in requires
canAdd(partial) -> {ok, error?}
add(partial) -> Node         // fills defaults, generates unique id from title if missing, custom:true unless partial.custom===false
update(id, patch) -> Node    // validates requires (exist, no self, no cycle) – throws Error with message on invalid
remove(id)                   // removes node, strips it from others' requires, records removedSeedIds if seed
setStatus(id, status)        // sets unlockedAt=today when -> unlocked, null otherwise
wouldCycle(id, requires) -> boolean
addLog(id, {date,title,body,links}) -> entry
updateLog(id, logId, patch); removeLog(id, logId)
setPos(id, {x,y}|null)       // reason 'layout'
clearAllPos()
stats() -> {total, unlocked, inProgress, available, locked, byCategory:{[key]:{total,unlocked}}}
exportData() -> object;  exportJSON() -> string (pretty)
importData(objOrString, mode='replace'|'merge') -> {added, updated}   // validates; throws on bad file
resetToSeed()                // wipe to PSP.SEED
title / setTitle(str)
```
Every mutation saves to localStorage and emits `state:changed`.

## Seed data — `data/seed.js`, `data/library.js`

`PSP.SEED = [ Node-like objects with id,title,category,icon,description,requires,tags ]` (≈70–90 nodes,
store fills defaults). `PSP.LIBRARY = [ same shape ]` (≈40 extra *optional* techs not in the seed — exotic
or advanced: hybrid motors, aerospike, regenerative cooling, SRAD GPS, etc.) whose `requires`
may reference seed ids. Users can add library nodes into their tree from the editor's library browser.
Seed status: everything `'none'` (the owner unlocks things themselves) — except nothing.

## DOM contract (`index.html`, already written)

```
body
  header#topbar
    .brand  (#app-title contenteditable? no: span#app-title)
    #search (input), #filter-btn, #filter-menu (popover div)
    #stats  (progress readout)
    buttons: #btn-new, #btn-library, #btn-fit, #btn-relayout, #btn-export, #btn-import (+ hidden input#import-file), #btn-menu (more: reset) #more-menu
  main#workspace
    #graph-wrap > svg#graph (graph owns everything inside) + #minimap (graph may use) + #legend (app fills)
    aside#panel (panel owns contents; add class .open to show)
  div#modal-root            (editor renders its modals inside)
  dialog#confirm-dialog     (core.js util.confirm)
  div#toasts
```

## Visual design

Dark "mission control / KSP-style tech tree" aesthetic. Deep-space navy background with a subtle
starfield/grid, glowing node cards, monospace accents. CSS custom properties are defined in
`css/base.css` `:root` and MUST be used by all component CSS:

```
--bg:#070b16; --bg-2:#0c1324; --panel:#0f1830; --panel-2:#16213f; --border:#24345e;
--text:#e6ecff; --text-dim:#8a98c2; --accent:#38bdf8; --accent-2:#f59e0b; --danger:#f43f5e; --ok:#22c55e;
--radius:12px; --shadow:0 10px 30px rgba(0,0,0,.45);
--font: 'Inter', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
--mono: ui-monospace, 'Cascadia Code', 'JetBrains Mono', Consolas, monospace;
--cat-foundations:#94a3b8; --cat-propulsion:#f97316; --cat-structures:#a78bfa; --cat-aerodynamics:#22d3ee;
--cat-avionics:#4ade80; --cat-software:#60a5fa; --cat-recovery:#f472b6; --cat-manufacturing:#facc15;
--cat-testing:#fb7185; --cat-vehicles:#38bdf8;
--state-locked:#3a4566; --state-available:#e6ecff; --state-progress:#f59e0b; --state-unlocked:#22c55e;
```
z-index scale: graph 1, legend/minimap 5, panel 20, topbar 30, menus 40, modal 50, confirm 60, toasts 70.
Panel width: 400px desktop, full width under 720px. Topbar height: 56px (`--topbar-h`).
Class-name prefixes to avoid collisions: graph `.g-…`, panel `.p-…`, editor `.e-…`, app/base `.app-…`/generic
(`.btn`, `.btn-primary`, `.btn-danger`, `.btn-ghost`, `.chip`, `.input`, `.menu`, `.toast` are generic and defined in base.css — components may use them).

---

# Round 2 additions (binding)

The app is a **local desktop application** (opened via `Launch Petro Space Program.cmd` in Edge/Chrome `--app` mode,
or the portable `dist/PetroSpaceProgram.html`). It is NOT hosted on the web. Everything must keep working on file://.

New script load order (index.html): core, seed, library, store, graph, panel, editor, **files, timeline, portfolio**, app.
New stylesheets: `css/timeline.css`, `css/portfolio.css` (portfolio.css styles only the in-app export dialog, if any).
New DOM slot: `span#file-status` inside `#topbar` (owned by files.js) just after `#stats`.

## New / extended APIs

### store.js (extended)
```
undo() -> boolean; redo() -> boolean; canUndo() -> boolean; canRedo() -> boolean
   // history of full-state snapshots, cap 100; 'layout' (setPos) changes are coalesced (one step per drag);
   // emits state:changed {reason:'undo'|'redo'}; also emits 'history:changed' {canUndo, canRedo}
batch(fn)  // run several mutations with ONE save, ONE history step and ONE state:changed {reason:'batch'}
listBackups() -> [{id, at: ISO datetime, count}]   // rolling automatic snapshots, max 10, taken at most every 10 min & before import/reset
restoreBackup(id)            // emits state:changed {reason:'import'}
getRemovedSeedIds()  (exists)
```
### files.js — `PSP.files` (NEW)
Save/open the tree to a real file on disk (`*.psp.json`) using the File System Access API
(`showSaveFilePicker`/`showOpenFilePicker`, available in Edge/Chrome app mode) with graceful fallback to
download / `<input type=file>`. Remembers the linked file handle in IndexedDB so autosave keeps writing to it
after relaunch (re-request permission on first write after relaunch via a user gesture prompt/toast button).
```
init(); open(); save(); saveAs(); isLinked() -> boolean; linkedName() -> string|null; setAutosave(bool); getAutosave()
```
Bus: listens `file:open`, `file:save`, `file:saveAs`; emits `file:status` {linked, name, dirty, autosave, lastSaved}.
Renders a compact status pill into `#file-status` (e.g. "💾 my-tree.psp.json · saved 2m ago" / "unsaved").
Watches the linked file (polls `lastModified`/size every 2.5 s and on window focus, and before every write).
If the file changed and its text isn't what we last wrote, there are two cases. Without unsaved changes, it is
re-imported with `store.importData(data, 'replace', {markEdits: true})`, which is one undoable step. Seed fields
that differ from the seed are marked edited. With unsaved changes, `util.confirm` asks which version wins. Emits `file:reloaded` {name, result}.

### timeline.js — `PSP.timeline` (NEW)
`init(); open(); close()`. Bus: `timeline:open`. A large modal (rendered in `#modal-root`, own `.t-` classes) with:
chronological feed of ALL log entries + unlock events across techs (grouped by month), search/category filter,
click an item → close + `node:focus`; a small SVG chart of cumulative unlocks over time; counts summary.

### portfolio.js — `PSP.portfolio` (NEW)
`init(); exportHTML() -> string; download()`. Bus: `portfolio:export`. Produces a polished, fully self-contained,
read-only **portfolio HTML page** (inline CSS, no JS required) for sharing as an engineering portfolio: header with
title + stats, category progress bars, a static SVG snapshot of the tree (unlocked/in-progress highlighted; can be
computed with `PSP.graph.computeLayout(nodes)`), cards for unlocked & in-progress techs with descriptions and log
entries (escaped), and a timeline. Downloads as `petro-space-program-portfolio-YYYY-MM-DD.html`.

### app.js (extended)
More-menu gains: Open file…, Save, Save as…, Autosave toggle, Undo, Redo, Log timeline, Export portfolio,
Restore backup…. Shortcuts: Ctrl/Cmd+Z undo, Ctrl/Cmd+Shift+Z & Ctrl+Y redo, Ctrl/Cmd+S save, Ctrl/Cmd+O open,
T timeline. Topbar buttons: `#btn-undo`, `#btn-redo` (icons ↶ ↷, disabled per `history:changed`).
Modules may be missing at runtime: always guard (`PSP.files && ...`).

### New bus events
| event | payload | emitted by |
|---|---|---|
| `history:changed` | `{canUndo, canRedo}` | store |
| `file:open` / `file:save` / `file:saveAs` | `{}` | app |
| `file:status` | `{linked, name, dirty, autosave, lastSaved}` | files |
| `timeline:open` | `{}` | app, panel |
| `portfolio:export` | `{}` | app |

z-index: modals 50 (timeline uses the modal layer). Class prefixes: files `.f-`, timeline `.t-`, portfolio `.pf-`.


---

# Round 3 additions (binding)

### store.js (extended)
- **Seed refresh.** Each seed-origin node tracks which user-facing fields the user has edited: `node.edited` is an array of field names out of `title`, `description`, `icon`, `category`, `requires`, `tags`. `update()` adds a field to it whenever that field changes on a node with `origin:'seed'`.
- `store.refreshSeedText()` copies the current `PSP.SEED` values into every seed node's unedited fields. It also adds seed nodes that are new and not in `removedSeedIds`. It runs inside one batch, counts as one history step, and returns `{updated, added}`.
- The store saves `seedVersion` (a short hash of `PSP.SEED`). When `init()` sees a different `seedVersion`, it runs `refreshSeedText()` automatically (with no history step) and emits `seed:refreshed {updated, added}`.
- Log entries may carry `attachments: [{id, name, type, size, w, h}]`. The store normalizes these but never stores blobs: it keeps at most 12 attachments per entry and only `type` values that start with `image/`.
- The description max length is 5000 everywhere.

### attachments.js — `PSP.attachments` (NEW; loaded after store, before panel)
- Images live in IndexedDB db `psp-attachments`, store `blobs`, keyed by attachment id. Before saving, images are downscaled to a max of 1600px on the longest edge (JPEG q0.85, or PNG when transparent). A thumbnail of 320px is kept too.
- API:
  - `add(file) → Promise<meta>`
  - `getURL(id, thumb?) → Promise<objectURL|null>`
  - `getDataURL(id, thumb?) → Promise<string|null>`
  - `remove(id)`
  - `gc() → Promise<count>`, which deletes blobs that no node log references
  - `exportAll() → Promise<{id: dataURL}>`
  - `importAll(map)`
  - `openLightbox(list, index)`
- There is no automatic garbage collection, because undo can bring references back.

### portfolio.js
- `exportHTMLAsync() → Promise<string>` embeds attachment thumbnails as data URLs. `download()` uses it when `PSP.attachments` exists.

### New bus events
- `seed:refreshed {updated, added}`
- `attachments:changed {}`


# Round 5

- The app is now desktop-application only. The service worker (`sw.js`), the web-app manifest (`manifest.webmanifest`), the apple-touch-icon link and the local dev server (`tools/serve.mjs`, `npm start`) were removed.
- `js/app.js` no longer registers a service worker. On boot it unregisters any left over from older hosted installs, ignoring errors, so they stop serving a stale cache.
- `tools/check.mjs` and `tools/build.mjs` no longer check an `APP_SHELL` list. They still verify that every file `index.html` references exists.


# Round 6: proof

- Nodes gain `criteria: ''` (custom unlock criteria; '' = use the default, max 1000 chars) and
  `proof: { artifact:bool, prediction:bool, reviewed:bool, reviewer:'' (max 120), reflection:'' (max 2000) }`.
- `data/criteria.js` (loaded after `library.js`) defines `PSP.CRITERIA[id]` (default criteria per seed/library id) and
  `PSP.CRITERIA_BY_CATEGORY[category]` (fallback).
- store.js: `criteriaOf(id) -> {text, source:'custom'|'default'|'generic'}`;
  `proofOf(id) -> {artifact, artifactAuto, prediction, reviewed, reviewer, reflection, raw, done, total:4, complete}`
  (`artifactAuto` = the log has attachments or links; `reviewed` is true if flagged or a reviewer is named;
  `complete` = artifact AND reflection); `setProof(id, patch)` (reason `'proof'`); `setCriteria(id, text)`
  (text equal to the default is stored as ''; reason `'criteria'`).
- panel.js: Proof section (criteria editor + checklist); unlocking without complete proof asks to confirm.
  portfolio.js and the Markdown export show criteria, checklist and a Proven badge.