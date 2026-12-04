#!/usr/bin/env node
/**
 * Petro Space Program — single-file build (zero dependencies).
 *
 * Reads index.html and produces dist/PetroSpaceProgram.html. Nothing is hardcoded: every file
 * is discovered from index.html's own <link>/<script>/<img> tags, in document order, so a new
 * module only needs its <script src> added to index.html. Output:
 *   - every <link rel="stylesheet" href> inlined as <style>
 *   - every <script src> inlined as <script> (with "</script" escaped)
 *   - local images/icons (favicon, brand logo, CSS url(...)) inlined as data: URIs
 *   - the web-app manifest link removed (a lone HTML file cannot be installed as a PWA)
 *   - window.PSP_BUILD = { singleFile: true, builtAt } defined before any app script
 *
 * Usage: node tools/build.mjs
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync, readdirSync } from 'node:fs';
import { dirname, resolve, relative, extname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC_HTML = join(ROOT, 'index.html');
const OUT_DIR = join(ROOT, 'dist');
const OUT_FILE = join(OUT_DIR, 'PetroSpaceProgram.html');

const MIME = {
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2'
};

class BuildError extends Error {}

function fail(msg) {
  throw new BuildError(msg);
}

function isExternal(url) {
  return /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(url);
}

/** Resolve a URL relative to a base directory and make sure it exists inside the project. */
function resolveLocal(url, baseDir, referrer) {
  const clean = decodeURIComponent(url.split(/[?#]/)[0]);
  const abs = resolve(baseDir, clean);
  if (abs !== ROOT && !abs.startsWith(ROOT + sep)) fail(`"${url}" (referenced from ${referrer}) points outside the project.`);
  if (!existsSync(abs) || !statSync(abs).isFile()) {
    fail(`Missing file: ${relative(ROOT, abs) || abs}\n  referenced from ${referrer}.\n  All app files must exist before running the build.`);
  }
  return abs;
}

const MOJIBAKE = /\u00e2\u20ac|\u00c2[\u00a0-\u00bf]|\u00c3[\u0080-\u00bf]|\u00f0\u0178/;

function readText(abs) {
  const text = readFileSync(abs, 'utf8').replace(/^\uFEFF/, '');
  const m = MOJIBAKE.exec(text);
  if (m) {
    const line = text.slice(0, m.index).split('\n').length;
    console.warn(`  ! ${relative(ROOT, abs)}:${line} looks double-encoded (mojibake "${m[0]}"); ` +
      'the file was probably re-saved with the wrong encoding. Save it as UTF-8 and rebuild.');
  }
  return text;
}

function dataUri(abs) {
  const ext = extname(abs).toLowerCase();
  const mime = MIME[ext];
  if (!mime) fail(`Don't know how to inline "${relative(ROOT, abs)}" (unsupported extension ${ext}).`);
  if (ext === '.svg') {
    // Compact, readable, URL-safe SVG data URI.
    const svg = readText(abs).replace(/\r?\n\s*/g, ' ').replace(/\s{2,}/g, ' ').trim();
    const encoded = svg
      .replace(/%/g, '%25').replace(/#/g, '%23').replace(/"/g, "'")
      .replace(/</g, '%3C').replace(/>/g, '%3E').replace(/\s/g, ' ');
    return `data:${mime};charset=utf-8,${encoded}`;
  }
  return `data:${mime};base64,${readFileSync(abs).toString('base64')}`;
}

function getAttr(tag, name) {
  const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag);
  return m ? (m[1] ?? m[2] ?? m[3]) : null;
}

function setAttr(tag, name, value) {
  const re = new RegExp(`(\\s${name}\\s*=\\s*)(?:"[^"]*"|'[^']*'|[^\\s>]+)`, 'i');
  const safe = value.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  return tag.replace(re, (_, pre) => `${pre}"${safe}"`);
}

/** Inline url(...) references inside CSS (relative to the CSS file) as data URIs. */
function inlineCssUrls(css, cssAbs) {
  const base = dirname(cssAbs);
  const ref = relative(ROOT, cssAbs);
  return css.replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/gi, (whole, _q, url) => {
    const u = url.trim();
    if (!u || isExternal(u)) return whole;
    return `url("${dataUri(resolveLocal(u, base, ref))}")`;
  });
}

/** Warn when sw.js's offline shell list drifts from what index.html actually references. */
function checkServiceWorkerShell(html) {
  const swPath = join(ROOT, 'sw.js');
  if (!existsSync(swPath)) return;
  const list = /APP_SHELL\s*=\s*\[([\s\S]*?)\]/.exec(readText(swPath));
  if (!list) return console.warn('  ! sw.js: could not find the APP_SHELL list.');
  const norm = (u) => u.replace(/^\.\//, '').split(/[?#]/)[0];
  const shell = new Set([...list[1].matchAll(/['"]([^'"]+)['"]/g)].map((m) => norm(m[1])));
  const refs = new Set();
  html.replace(/<(?:script|link|img)\b[^>]*\s(?:src|href)\s*=\s*["']?([^"'\s>]+)/gi, (_, u) => {
    if (!isExternal(u)) refs.add(norm(u));
    return _;
  });
  const missing = [...refs].filter((u) => !shell.has(u));
  const gone = [...shell].filter((u) => u && u !== '/' && !existsSync(join(ROOT, u)));
  if (missing.length) console.warn(`  ! sw.js APP_SHELL is missing files index.html references: ${missing.join(', ')}`);
  if (gone.length) console.warn(`  ! sw.js APP_SHELL lists files that don't exist: ${gone.join(', ')}`);
}

const stats = { styles: 0, scripts: 0, images: 0, dropped: 0, scriptList: [], styleList: [] };

/** Warn about js/ and css/ files that exist but index.html never loads (forgotten <script>/<link>). */
function checkUnreferenced(html) {
  const refs = new Set();
  html.replace(/\s(?:src|href)\s*=\s*["']?([^"'\s>]+)/gi, (_, u) => { refs.add(u.replace(/^\.\//, '')); return _; });
  for (const dir of ['js', 'css']) {
    const abs = join(ROOT, dir);
    if (!existsSync(abs)) continue;
    for (const f of readdirSync(abs)) {
      if (!/\.(?:js|css)$/i.test(f)) continue;
      if (!refs.has(`${dir}/${f}`)) console.warn(`  ! ${dir}/${f} exists but index.html does not reference it (not included in the build).`);
    }
  }
}

function build() {
  if (!existsSync(SRC_HTML)) fail(`index.html not found at ${SRC_HTML}`);
  let html = readText(SRC_HTML);
  checkServiceWorkerShell(html);
  checkUnreferenced(html);

  // 1) Drop the manifest link (and any service-worker-only hints).
  html = html.replace(/[ \t]*<link\b[^>]*\brel\s*=\s*["']?manifest["']?[^>]*>[ \t]*\r?\n?/gi, '');

  // 2) Inline stylesheets.
  html = html.replace(/([ \t]*)<link\b[^>]*>/gi, (tag, indent) => {
    const rel = (getAttr(tag, 'rel') || '').toLowerCase().split(/\s+/);
    const href = getAttr(tag, 'href');
    if (!href || isExternal(href)) return tag;
    if (rel.includes('stylesheet')) {
      const abs = resolveLocal(href, ROOT, 'index.html');
      const css = inlineCssUrls(readText(abs), abs).replace(/<\/style/gi, '<\\/style');
      stats.styles++;
      stats.styleList.push(href);
      const media = getAttr(tag, 'media');
      return `${indent}<style data-src="${href}"${media ? ` media="${media}"` : ''}>\n${css}\n${indent}</style>`;
    }
    if (rel.includes('apple-touch-icon') || rel.includes('apple-touch-icon-precomposed')) {
      // Home-screen icons only matter for an installed/served site; a lone local file can't be
      // pinned, so drop the link instead of bloating the output with a base64 PNG.
      stats.dropped++;
      return '';
    }
    if (rel.includes('icon') || rel.includes('mask-icon')) {
      const abs = resolveLocal(href, ROOT, 'index.html');
      stats.images++;
      if (extname(abs).toLowerCase() !== '.svg' && statSync(abs).size > 16 * 1024) {
        console.warn(`  ! Inlining large non-SVG icon ${relative(ROOT, abs)} (${statSync(abs).size} bytes)`);
      }
      return setAttr(tag, 'href', dataUri(abs));
    }
    return tag;
  });

  // 3) Inline local <img src> (brand logo etc.).
  html = html.replace(/<img\b[^>]*>/gi, (tag) => {
    const src = getAttr(tag, 'src');
    if (!src || isExternal(src)) return tag;
    stats.images++;
    return setAttr(tag, 'src', dataUri(resolveLocal(src, ROOT, 'index.html')));
  });

  // 4) Inline scripts.
  let first = true;
  html = html.replace(/([ \t]*)<script\b([^>]*)>\s*<\/script>/gi, (whole, indent, attrs) => {
    const src = getAttr(attrs, 'src');
    if (!src || isExternal(src)) return whole;
    const abs = resolveLocal(src, ROOT, 'index.html');
    // "</script" would end the inline block early; "<\/script" is equivalent inside JS strings,
    // regexes and comments. "<!--" can flip the HTML parser into the "script data escaped"
    // state, and no rewrite is safe in every JS context, so only warn about it.
    const src0 = readText(abs);
    if (src0.includes('<!--')) console.warn(`  ! ${relative(ROOT, abs)} contains "<!--"; write it as '<' + '!--' to keep the inlined build safe.`);
    const js = src0.replace(/<\/script/gi, '<\\/script');
    const rest = attrs.replace(/\s(?:src|defer|async)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/gi, '');
    stats.scripts++;
    stats.scriptList.push(src);
    let prefix = '';
    if (first) {
      first = false;
      const meta = JSON.stringify({ singleFile: true, builtAt: new Date().toISOString() });
      prefix = `${indent}<script>window.PSP_BUILD = ${meta};</script>\n`;
    }
    return `${prefix}${indent}<script data-src="${src}"${rest}>\n${js}\n${indent}</script>`;
  });

  // Sanity check: nothing local left un-inlined (only look at markup, not inlined code/CSS,
  // whose string literals may legitimately contain things like '<img src="...">').
  const leftovers = [];
  const markup = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '<script></script>')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '<style></style>');
  markup.replace(/<(?:script|link|img|source|video|audio|iframe)\b[^>]*\s(?:src|href|srcset|poster)\s*=\s*["']?([^"'\s>]+)/gi, (_, url) => {
    if (!isExternal(url)) leftovers.push(url);
    return _;
  });
  if (leftovers.length) fail(`Some local references were not inlined: ${leftovers.join(', ')}`);

  html = html.replace('<head>', `<head>\n  <!-- Petro Space Program — single-file build generated by tools/build.mjs on ${new Date().toISOString()} -->`);

  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(OUT_FILE, html, 'utf8');

  const bytes = Buffer.byteLength(html, 'utf8');
  const kb = (bytes / 1024).toFixed(1);
  console.log(`✔ Built ${relative(ROOT, OUT_FILE)}`);
  console.log(`  ${stats.styles} stylesheet(s), ${stats.scripts} script(s), ${stats.images} image(s) inlined` +
    (stats.dropped ? `; ${stats.dropped} home-screen icon link(s) dropped` : ''));
  console.log(`  CSS: ${stats.styleList.join(', ')}`);
  console.log(`  JS : ${stats.scriptList.join(', ')}`);
  console.log(`  Output size: ${kb} KB (${bytes.toLocaleString('en-US')} bytes)`);
  console.log('  This file is fully self-contained — copy it anywhere and open it in a browser.');
}

try {
  build();
} catch (err) {
  if (err instanceof BuildError) {
    console.error(`✖ Build failed: ${err.message}`);
    process.exit(1);
  }
  throw err;
}
