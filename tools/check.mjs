#!/usr/bin/env node
/**
 * Petro Space Program — project health check (zero dependencies).
 *
 *   npm run check        (or: node tools/check.mjs)
 *
 * 1. Syntax:    `node --check` on every .js / .mjs / .cjs file (except node_modules, dist, .git).
 * 2. Encoding:  source files must be UTF-8 without a BOM; warns about double-encoded "mojibake".
 * 3. Wiring:    every file index.html references exists, and sw.js's APP_SHELL lists all of them.
 * 4. Data:      data/seed.js + data/library.js — valid unique ids, known categories, resolvable
 *               requires (seed → seed only; library → seed or library), no self-requires, no cycles.
 * 5. Tests:     runs every tests/*.test.js.
 *
 * Exits with code 1 if anything fails.
 */
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { dirname, resolve, join, relative, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import vm from 'node:vm';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist']);
const rel = (abs) => relative(ROOT, abs).split('\\').join('/');

let errors = 0;
let warnings = 0;
const err = (msg) => { errors++; console.log(`  ✖ ${msg}`); };
const warn = (msg) => { warnings++; console.log(`  ! ${msg}`); };
const section = (title) => console.log(`\n▸ ${title}`);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const abs = join(dir, name);
    const st = statSync(abs);
    if (st.isDirectory()) { if (!SKIP_DIRS.has(name)) walk(abs, out); }
    else out.push(abs);
  }
  return out;
}
const files = walk(ROOT);

/* ------------------------------------------------------------------ 1. syntax */
section('Syntax (node --check)');
{
  const scripts = files.filter((f) => /\.(?:m?js|cjs)$/i.test(f));
  let ok = 0;
  for (const f of scripts) {
    const r = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' });
    if (r.status === 0) ok++;
    else err(`${rel(f)}\n${(r.stderr || r.stdout || '').trim().split('\n').map((l) => '      ' + l).join('\n')}`);
  }
  console.log(`  ${ok}/${scripts.length} files OK`);
}

/* ------------------------------------------------------------------ 2. encoding */
section('Encoding (UTF-8, no BOM)');
{
  const TEXT = new Set(['.js', '.mjs', '.cjs', '.css', '.html', '.json', '.webmanifest', '.md', '.svg']);
  const MOJIBAKE = /\u00e2\u20ac|\u00c2[\u00a0-\u00bf]|\u00c3[\u0080-\u00bf]|\u00f0\u0178/;
  let n = 0;
  for (const f of files) {
    if (!TEXT.has(extname(f).toLowerCase())) continue;
    n++;
    const buf = readFileSync(f);
    if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) err(`${rel(f)} starts with a UTF-8 BOM; save it as UTF-8 without BOM.`);
    const text = buf.toString('utf8');
    if (text.includes('\uFFFD')) err(`${rel(f)} is not valid UTF-8 (contains U+FFFD replacement characters).`);
    const m = MOJIBAKE.exec(text);
    if (m) warn(`${rel(f)}:${text.slice(0, m.index).split('\n').length} looks double-encoded ("${m[0]}").`);
  }
  console.log(`  ${n} text files scanned`);
}

/* ------------------------------------------------------------------ 3. wiring */
section('index.html references & service-worker shell');
const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
const isExternal = (u) => /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(u);
const norm = (u) => decodeURIComponent(u.replace(/^\.\//, '').split(/[?#]/)[0]);
const htmlRefs = [];
html.replace(/<(?:script|link|img)\b[^>]*\s(?:src|href)\s*=\s*["']?([^"'\s>]+)/gi, (_, u) => {
  if (!isExternal(u)) htmlRefs.push(norm(u));
  return _;
});
const scriptOrder = [...html.matchAll(/<script\b[^>]*\ssrc\s*=\s*["']?([^"'\s>]+)/gi)].map((m) => norm(m[1]));
{
  for (const u of htmlRefs) if (!existsSync(join(ROOT, u))) err(`index.html references missing file: ${u}`);
  if (scriptOrder[0] !== 'js/core.js') err(`js/core.js must be the first script in index.html (found ${scriptOrder[0]}).`);
  if (scriptOrder[scriptOrder.length - 1] !== 'js/app.js') err('js/app.js must be the last script in index.html.');
  const sw = existsSync(join(ROOT, 'sw.js')) ? readFileSync(join(ROOT, 'sw.js'), 'utf8') : '';
  const list = /APP_SHELL\s*=\s*\[([\s\S]*?)\]/.exec(sw);
  if (!list) err('sw.js: APP_SHELL list not found.');
  else {
    const shell = new Set([...list[1].matchAll(/['"]([^'"]+)['"]/g)].map((m) => norm(m[1])));
    for (const u of htmlRefs) if (!shell.has(u) && !/manifest/.test(u)) err(`sw.js APP_SHELL is missing ${u} (add it and bump CACHE_VERSION).`);
    for (const u of shell) if (u && !existsSync(join(ROOT, u))) err(`sw.js APP_SHELL lists missing file: ${u}`);
  }
  for (const dir of ['js', 'css']) {
    for (const f of readdirSync(join(ROOT, dir))) {
      if (/\.(?:js|css)$/.test(f) && !htmlRefs.includes(`${dir}/${f}`)) warn(`${dir}/${f} is not referenced by index.html.`);
    }
  }
  console.log(`  ${htmlRefs.length} references, ${scriptOrder.length} scripts`);
}

/* ------------------------------------------------------------------ 4. data */
section('Seed & library data');
{
  const ctx = { console };
  ctx.window = ctx;
  vm.createContext(ctx);
  let loaded = true;
  for (const f of ['js/core.js', 'data/seed.js', 'data/library.js']) {
    try { vm.runInContext(readFileSync(join(ROOT, f), 'utf8'), ctx, { filename: f }); }
    catch (e) { loaded = false; err(`${f} failed to load: ${e.message}`); }
  }
  const PSP = ctx.PSP || {};
  const SEED = Array.isArray(PSP.SEED) ? PSP.SEED : null;
  const LIB = Array.isArray(PSP.LIBRARY) ? PSP.LIBRARY : null;
  if (loaded && !SEED) err('PSP.SEED is not an array.');
  if (loaded && !LIB) err('PSP.LIBRARY is not an array.');
  if (SEED && LIB) {
    const cats = PSP.CATEGORIES || {};
    const seedIds = new Set(SEED.map((n) => n && n.id));
    const all = new Map();
    const check = (n, i, src) => {
      const where = `${src}[${i}]${n && n.id ? ` "${n.id}"` : ''}`;
      if (!n || typeof n !== 'object') return err(`${where}: not an object`);
      if (typeof n.id !== 'string' || !/^[a-z0-9-]+$/.test(n.id)) err(`${where}: id must match [a-z0-9-]+`);
      if (all.has(n.id)) err(`${where}: duplicate id (also in ${all.get(n.id).src})`);
      else all.set(n.id, { n, src });
      if (typeof n.title !== 'string' || !n.title.trim()) err(`${where}: missing title`);
      if (!Object.prototype.hasOwnProperty.call(cats, n.category)) err(`${where}: unknown category "${n.category}"`);
      if (n.description != null && String(n.description).length > 5000) err(`${where}: description longer than 5000 chars`);
      if (n.requires != null && !Array.isArray(n.requires)) err(`${where}: requires must be an array`);
      if (n.tags != null && !Array.isArray(n.tags)) err(`${where}: tags must be an array`);
      const req = Array.isArray(n.requires) ? n.requires : [];
      if (new Set(req).size !== req.length) warn(`${where}: duplicate entries in requires`);
      for (const r of req) {
        if (r === n.id) err(`${where}: requires itself`);
        else if (src === 'seed' && !seedIds.has(r)) err(`${where}: requires "${r}", which is not a seed id`);
        else if (src === 'library' && !seedIds.has(r) && !LIB.some((m) => m && m.id === r)) err(`${where}: requires unknown id "${r}"`);
      }
    };
    SEED.forEach((n, i) => check(n, i, 'seed'));
    LIB.forEach((n, i) => check(n, i, 'library'));

    // Cycle detection over seed + library (iterative-safe recursion depth is tiny here).
    const state = new Map(); // 1 = visiting, 2 = done
    const stack = [];
    const visit = (id) => {
      const s = state.get(id);
      if (s === 2) return;
      if (s === 1) { err(`requires cycle: ${stack.slice(stack.indexOf(id)).concat(id).join(' → ')}`); return; }
      state.set(id, 1); stack.push(id);
      const entry = all.get(id);
      for (const r of (entry && Array.isArray(entry.n.requires) ? entry.n.requires : [])) if (all.has(r)) visit(r);
      stack.pop(); state.set(id, 2);
    };
    for (const id of all.keys()) visit(id);
    console.log(`  ${SEED.length} seed + ${LIB.length} library techs checked`);
  }
}

/* ------------------------------------------------------------------ 5. tests */
section('Tests');
{
  const dir = join(ROOT, 'tests');
  const tests = existsSync(dir) ? readdirSync(dir).filter((f) => /\.test\.(?:m?js|cjs)$/.test(f)) : [];
  if (!tests.length) warn('no tests/*.test.js found');
  for (const t of tests) {
    const r = spawnSync(process.execPath, [join(dir, t)], { encoding: 'utf8', cwd: ROOT });
    const out = `${r.stdout || ''}${r.stderr || ''}`.trim().split(/\r?\n/);
    if (r.status === 0) console.log(`  ✔ ${t}  ${out[out.length - 1] || ''}`);
    else err(`${t} failed (exit ${r.status})\n${out.slice(-30).map((l) => '      ' + l).join('\n')}`);
  }
}

console.log(`\n${errors ? '✖' : '✔'} check ${errors ? 'failed' : 'passed'}: ${errors} error(s), ${warnings} warning(s)`);
process.exit(errors ? 1 : 0);
