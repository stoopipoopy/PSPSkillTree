<img src="assets/icon.svg" width="64" height="64" alt="">

# Petro Space Program — Tech Tree & Engineering Log

An offline Windows desktop app: a skill tree for amateur rocketry and aerospace engineering. You unlock technologies
as you master them (for example **L1 Rocketry → L2 Rocketry** and **L2 Rocketry + Interstages → Two-Stage Rocketry**)
and keep a dated engineering log, with photos, on each one.

## Install (Windows)

**Download or build `PetroSpaceProgram-Setup-1.0.0.exe`** and run it. It installs per-user (no admin) and adds Desktop
and Start Menu shortcuts. `PetroSpaceProgram-Portable-1.0.0.exe` is a single exe that runs without installing.

To build them yourself (needs Node.js 18+):

```powershell
npm install      # one time: fetches Electron + electron-builder (dev only)
npm run dist     # -> release\PetroSpaceProgram-Setup-1.0.0.exe and release\PetroSpaceProgram-Portable-1.0.0.exe
npm run app      # run the desktop app straight from the source folder
```

> **No-build fallbacks:** `Launch Petro Space Program.cmd` opens the source folder in an Edge/Chrome app window, and
> `dist/PetroSpaceProgram.html` is the whole app in one file. Each of these keeps its **own separate data**. Use
> **⋯ → Save as…** and then **Open file…** in the other app to move your tree.

## Your data

- **Autosave:** every change is saved immediately to `%APPDATA%\Petro Space Program` (the installed app's profile).
  **Undo/Redo** keeps the last 100 steps.
- **Save to a file:** **⋯ → Save as…** (Ctrl+S) links the tree to a `*.psp.json` file. With **Autosave** on, every
  change is written to it, and the file includes your photos. **Open file…** (Ctrl+O) loads a tree.
- **Editing the file outside the app:** the linked `*.psp.json` is plain JSON, so you (or an assistant) can edit it
  in any text editor. The app checks it every few seconds and whenever its window gets focus. If the file changed,
  the app reloads it and shows a notice; **Ctrl+Z** brings back the previous version. If you also have unsaved changes in the app, it asks
  which version to keep. Edited built-in text is kept: it is not replaced by the updated built-in descriptions.
- **Backups:** up to 10 rolling snapshots (at most one every 10 minutes, plus one before every import, reset or
  description refresh). Restore one from **⋯ → Restore backup…**.
- **Photos:** attach images to log entries with the button, by drag & drop or by pasting. They're downscaled to 1600 px.
- **Built-in descriptions** update automatically when the app is updated. Anything you've edited is never overwritten.
- **Proof:** every tech has **unlock criteria** (pre-filled; **Edit criteria** to write your own, **Reset to default**
  to go back) and a **proof checklist**: artifact attached (ticked automatically when the log has a photo, file or
  link), prediction vs. measured, reviewed by (name), and a reflection on what you'd do differently. An unlock counts
  as **✔ Proven** with an artifact and a reflection. Unlocking without them asks you to confirm first.
- **Portfolio:** **⋯ → Export portfolio page** writes a self-contained HTML page (with photo thumbnails) you can share.
  Each unlocked tech shows its criteria, checklist, reviewer, reflection and a ✔ Proven or Self-reported badge.
- **Storage full?** The app keeps working in memory and tells you. Save to a file to keep everything.

## Keyboard shortcuts

| Key | Action | Key | Action |
|---|---|---|---|
| `/` | Search | `N` | New tech |
| `F` | Fit tree to view | `L` | Suggestion library |
| `T` | Log timeline | `P` | Focus on the selected tech's path |
| Arrow keys | Move between techs | `Enter` | Open the focused tech |
| `Ctrl+Z` | Undo | `Ctrl+Shift+Z` / `Ctrl+Y` | Redo |
| `Ctrl+S` | Save to file | `Ctrl+O` | Open file |
| `Esc` | Close panel / dialog | `?` | Shortcut help |

## Adding your own techs

- Click **＋ New Tech** (or press `N`). Give it a title, category, icon and description, then pick prerequisites.
  The picker won't let you create a cycle.
- In a tech's panel, **Add follow-up tech** creates a new tech that requires the current one.
- **Library** lists ~84 optional advanced and novel techs (hybrids, aerospike, rotating detonation, CanSats …).
- Every tech can be edited or deleted, including the built-in ones. Drag nodes to arrange them; **Auto-layout** resets positions.

## Development

Plain classic scripts on `window.PSP`, zero runtime dependencies; the same code runs in the Electron shell
(`electron/main.cjs`) and from `file://`. The module contract is in [`SPEC.md`](SPEC.md).

- `npm run check`: syntax, encoding, index.html wiring and seed/library data checks, then the tests.
- `npm test`: store unit tests. `npm run build`: rebuilds `dist/PetroSpaceProgram.html`.
- `npm run app` / `npm run dist`: run / package the desktop app.
