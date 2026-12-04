<img src="assets/icon.svg" width="64" height="64" alt="">

# Petro Space Program — Tech Tree & Engineering Log

An offline desktop skill tree for amateur rocketry and aerospace engineering. You unlock technologies
as you master them (for example **L1 Rocketry → L2 Rocketry** and **L2 Rocketry + Interstages → Two-Stage Rocketry**)
and keep a dated engineering log on each one. You don't need to install anything, build anything or be online.

## Install & launch (Windows)

1. Put the folder wherever you want it to live.
2. **Create shortcuts (optional):** right-click `tools\install-shortcuts.ps1` and choose **Run with PowerShell**, or run
   `powershell -ExecutionPolicy Bypass -File tools\install-shortcuts.ps1`. This adds a *Petro Space Program* shortcut
   to your Desktop and Start Menu. Run the script again if you move the folder.
3. **Launch:** use the shortcut, or double-click `Launch Petro Space Program.cmd`. The app opens in its own window
   (Edge or Chrome app mode, 1440×900) with a dedicated browser profile in `%LOCALAPPDATA%\PetroSpaceProgram`.
   The launcher looks for Edge or Chrome in Program Files, Program Files (x86) and your user AppData. If it finds
   neither, it opens the app in your default browser. To pick a browser yourself, set `PSP_BROWSER=C:\path\to\browser.exe`.

**Portable copy:** `dist/PetroSpaceProgram.html` is the whole app in one file. You can copy it anywhere and open it in any modern browser.

## Your data

- **Autosave:** every change is saved right away in the app's browser profile, so it comes back on the next launch.
  **Undo/Redo** keeps the last 100 steps.
- **Save to a file:** use **⋯ → Save as…** (Ctrl+S) to link the tree to a `*.psp.json` file on disk. With **Autosave** on,
  every change is then written to that file, and the link is remembered after a relaunch. The first save after a
  relaunch may ask you to allow access again. **Open file…** (Ctrl+O) loads a tree from a file.
- **Backups:** the app keeps up to 10 rolling snapshots automatically: at most one every 10 minutes, plus one before
  every import or reset. Restore one from **⋯ → Restore backup…**. **Export**/**Import** (JSON) are for moving the
  tree between machines or browsers.
- **Photo attachments:** you can attach images to log entries. They're downscaled to at most 1600 px and stored in the
  profile's IndexedDB, not in the JSON. Click a thumbnail to open it full size.
  Keep your images with the same browser profile, or export the portfolio, which embeds thumbnails.
- **Portfolio:** **⋯ → Export portfolio** writes a self-contained, read-only HTML page that you can share.

> Your data belongs to the browser profile that created it. The launcher always uses the same profile. If you open
> `index.html` directly in a normal browser, that is a separate store. Save to a `.psp.json` file to move data between them.

## Keyboard shortcuts

| Key | Action | Key | Action |
|---|---|---|---|
| `/` | Search | `N` | New tech |
| `F` | Fit tree to view | `L` | Suggestion library |
| `T` | Log timeline | `?` | Shortcut help |
| `Ctrl+Z` | Undo | `Ctrl+Shift+Z` / `Ctrl+Y` | Redo |
| `Ctrl+S` | Save to file | `Ctrl+O` | Open file |
| `Esc` | Close panel / dialog | double-click node | Edit tech |

## Adding your own techs

- Click **＋ New Tech** (or press `N`). Give it a title, category, icon and description, then pick its prerequisites.
  The picker won't let you create a cycle.
- In a tech's panel, **Add follow-up tech** creates a new tech that requires the current one.
- **Library** lists about 50 optional advanced techs (hybrid motors, aerospike, regenerative cooling and more) that you can graft onto your tree.
- Every tech can be edited or deleted, including the built-in ones. Drag nodes to arrange them, and use **Auto-layout** to reset the positions.

## Development

Plain classic scripts on `window.PSP`, with zero dependencies, and the app has to work from `file://`. The module contract is in [`SPEC.md`](SPEC.md).

- `npm run check`: syntax-checks every JS file, checks encoding, the index.html/service-worker wiring and the seed/library
  data (unique ids, resolvable requires, no cycles), then runs the tests.
- `npm test`: store unit tests. `npm run build`: rebuilds `dist/PetroSpaceProgram.html` by inlining everything `index.html`
  references. `npm start`: serves the app at http://127.0.0.1:4173 (this enables the offline service worker).
