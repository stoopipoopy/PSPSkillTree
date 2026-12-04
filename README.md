<img src="assets/icon.svg" width="64" height="64" alt="">

# PSPSkillTree

A theoretical skill tree for Petro Space Program — an interactive tech tree and engineering log
for amateur rocketry and aerospace engineering projects.

Unlock technologies as you master them (e.g. **L1 Rocketry → L2 Rocketry**, **L2 Rocketry + Interstages → Two-Stage Rocketry**,
**Two-Stage Rocketry + Flight Computers → Mature Two-Stage Rocketry**), and keep a dated log of builds, flights and tests on each one.

## Run it (desktop application)

No install, no build, no internet needed. This is a local application — it is not hosted on the web.

- **Windows:** double-click `Launch Petro Space Program.cmd`. It opens in its own app window (Edge/Chrome app mode,
  no tabs or address bar) with a dedicated profile in `%LOCALAPPDATA%\PetroSpaceProgram`.
- **Desktop / Start Menu shortcut:** `powershell -ExecutionPolicy Bypass -File tools\install-shortcuts.ps1`.
- **Portable:** `dist/PetroSpaceProgram.html` is a single self-contained file you can copy anywhere and open.

Your tree is saved in the browser's localStorage. Use **Export** / **Import** (JSON) to back it up or move it between browsers.

## Features

- ~90-tech seeded tree across 10 categories (propulsion, structures, avionics, recovery, software, testing, …) plus a
  **Library** of ~50 optional advanced techs (aerospike, COPVs, pintle injectors, rockoons, …) you can graft on.
- Add, edit, rename and delete any tech — seeded or custom — with cycle-safe prerequisite picking.
- Status per tech (not started / in progress / unlocked) with unlock dates; derived locked/available states.
- Engineering log per tech (date, title, notes, links). Export everything as a Markdown log.
- Pan/zoom/drag tree with minimap, search, category/state filters, auto-layout, keyboard shortcuts (`N`, `F`, `L`, `/`, `?`).

## Development

- `npm test` — store unit tests · `npm run build` — rebuild `dist/PetroSpaceProgram.html`
- Architecture & module contract: [`SPEC.md`](SPEC.md). Plain classic scripts on `window.PSP`, zero dependencies.
