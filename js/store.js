/* Petro Space Program — store: data model, validation, persistence. See SPEC.md (store.js — PSP.store). */
(function (PSP) {
  'use strict';

  var KEY = 'psp.techtree.v1';
  var CORRUPT_KEY = 'psp.techtree.v1.corrupt';
  var VERSION = 1;
  var FORMAT = 'psp-techtree';
  var DEFAULT_TITLE = 'Petro Space Program';
  var NOT_A_FILE = 'Not a Petro Space Program tech-tree file';
  var STATUSES = ['none', 'in-progress', 'unlocked'];
  var ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
  var DATE_RE = /^(\d{4})-(\d{2})-(\d{2})/;
  /** Single source of truth for field limits (other modules read PSP.store.LIMITS). */
  var LIMITS = Object.freeze({
    title: 120,          // node title (chars)
    description: 5000,   // node description (chars)
    logTitle: 200,       // log entry title (chars)
    logBody: 50000,      // log entry body (chars)
    links: 50,           // links per log entry
    tags: 30,            // tags per node
    attachments: 12,     // image attachments per log entry
    tagLength: 40,       // chars per tag
    linkLength: 2000,    // chars per link
    id: 80,              // max id length accepted
    slug: 48,            // max length of ids generated from titles
    criteria: 1000,      // custom unlock criteria (chars)
    reviewer: 120,       // proof reviewer name (chars)
    reflection: 2000     // proof reflection: "what I'd do differently" (chars)
  });
  var MAX_TITLE = LIMITS.title;
  var MAX_DESC = LIMITS.description;
  var MAX_TAG = LIMITS.tagLength;
  var MAX_LOG_TITLE = LIMITS.logTitle;
  var MAX_LOG_BODY = LIMITS.logBody;
  var BACKUP_KEY = 'psp.techtree.backups';
  var MAX_BACKUPS = 10;
  var BACKUP_INTERVAL = 10 * 60 * 1000;
  var MAX_HISTORY = 100;
  var COALESCE_MS = 1500;
  var MAX_ATTACH = LIMITS.attachments;
  var EDIT_FIELDS = ['title', 'description', 'icon', 'category', 'requires', 'tags'];
  var ORIGINS = ['seed', 'library', 'custom'];
  var seedCache = null;      // { ref, len, libRef, nodes, map, ids, libIds, hash }
  var lastRefresh = null;

  var util = PSP.util;

  /* ---------------- internal state ---------------- */
  var state = null;          // { version, title, nodes: Node[], updatedAt, removedSeedIds: string[] }
  var index = new Map();     // id -> Node (internal objects)
  var depthCache = new Map();
  var saveWarned = false;
  var lastSaveError = null;
  var hist = { undo: [], redo: [], current: null, lastLayout: null };
  var batchDepth = 0, batchDirty = 0, batchReasons = [];

  /* ---------------- small helpers ---------------- */
  function str(v) {
    if (v == null) return '';
    if (typeof v === 'string') return v;
    if (typeof v === 'number' || typeof v === 'boolean') return String(v);
    return '';
  }

  function oneLine(v, max) {
    return str(v).replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, max);
  }

  function hasOwn(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }

  function isPlainObject(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }

  function categories() { return PSP.CATEGORIES || { foundations: { key: 'foundations' } }; }

  function seedList() { return Array.isArray(PSP.SEED) ? PSP.SEED : []; }

  function libraryList() { return Array.isArray(PSP.LIBRARY) ? PSP.LIBRARY : []; }


  function sanitizeId(v) {
    var s = str(v).trim();
    if (!s) return '';
    if (ID_RE.test(s)) return s.slice(0, LIMITS.id).replace(/-+$/, '');
    var slug = util.slugify(s, LIMITS.id);
    return ID_RE.test(slug) ? slug : '';
  }

  function validDate(v) {
    var m = DATE_RE.exec(str(v).trim());
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3];
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    var dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    return m[1] + '-' + m[2] + '-' + m[3];
  }

  function toList(v) {
    if (Array.isArray(v)) return v;
    if (typeof v === 'string') return v.split(/[,\n]/);
    return [];
  }

  function normalizeIdList(v) {
    var out = [];
    toList(v).forEach(function (x) {
      var id = sanitizeId(x);
      if (id && out.indexOf(id) < 0) out.push(id);
    });
    return out;
  }

  function normalizeTags(v) {
    var out = [], seen = new Set();
    toList(v).forEach(function (x) {
      var t = oneLine(x, MAX_TAG);
      var k = t.toLowerCase();
      if (t && !seen.has(k) && out.length < LIMITS.tags) { seen.add(k); out.push(t); }
    });
    return out;
  }

  /** Keep only safe link schemes; bare hosts get https:// prepended. */
  function normalizeLinks(v) {
    var list = Array.isArray(v) ? v : (typeof v === 'string' ? v.split(/\s+/) : []);
    var out = [];
    list.forEach(function (x) {
      var s = str(x).trim();
      if (!s || /\s/.test(s)) return;
      var scheme = /^([a-z][a-z0-9+.-]*):/i.exec(s);
      if (scheme) {
        var sc = scheme[1].toLowerCase();
        if (sc !== 'http' && sc !== 'https' && sc !== 'mailto') return;
      } else {
        s = 'https://' + s.replace(/^\/+/, '');
      }
      s = s.slice(0, LIMITS.linkLength);
      if (out.indexOf(s) < 0 && out.length < LIMITS.links) out.push(s);
    });
    return out;
  }

  function normalizePos(v) {
    if (!isPlainObject(v)) return null;
    var x = Number(v.x), y = Number(v.y);
    if (!isFinite(x) || !isFinite(y)) return null;
    return { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 };
  }

  function normalizeIcon(v) {
    return Array.from(oneLine(v, 64)).slice(0, 8).join('');
  }

  function nonNegInt(v) { var x = Math.round(Number(v)); return isFinite(x) && x > 0 ? x : 0; }

  /** Attachment metadata only (blobs live in PSP.attachments): max 12, image/* types, unique ids. */
  function normalizeAttachments(v) {
    var out = [], ids = new Set();
    (Array.isArray(v) ? v : []).forEach(function (a) {
      if (!isPlainObject(a) || out.length >= MAX_ATTACH) return;
      var id = oneLine(a.id, 80);
      var type = oneLine(a.type, 100).toLowerCase();
      if (!id || ids.has(id) || type.indexOf('image/') !== 0) return;
      ids.add(id);
      out.push({ id: id, name: oneLine(a.name, 200), type: type, size: nonNegInt(a.size), w: nonNegInt(a.w), h: nonNegInt(a.h) });
    });
    return out;
  }

  function normalizeLogEntry(raw, fallbackId) {
    raw = isPlainObject(raw) ? raw : {};
    var id = oneLine(raw.id, 80);
    return {
      id: id || fallbackId || util.uid('log'),
      date: validDate(raw.date) || util.today(),
      title: oneLine(raw.title, MAX_LOG_TITLE),
      body: str(raw.body).replace(/\r\n?/g, '\n').slice(0, MAX_LOG_BODY),
      links: normalizeLinks(raw.links),
      attachments: normalizeAttachments(raw.attachments)
    };
  }

  function logHasContent(e) { return !!(e.title || e.body.trim() || e.attachments.length); }

  function multiLine(v, max) { return str(v).replace(/\r\n?/g, '\n').trim().slice(0, max); }

  /** Proof checklist: {artifact, prediction, reviewed, reviewer, reflection}. Missing/invalid -> empty. */
  function normalizeProof(v) {
    v = isPlainObject(v) ? v : {};
    return {
      artifact: v.artifact === true,
      prediction: v.prediction === true,
      reviewed: v.reviewed === true,
      reviewer: oneLine(v.reviewer, LIMITS.reviewer),
      reflection: multiLine(v.reflection, LIMITS.reflection)
    };
  }

  function cloneProof(p) {
    p = p || normalizeProof(null);
    return { artifact: p.artifact, prediction: p.prediction, reviewed: p.reviewed, reviewer: p.reviewer, reflection: p.reflection };
  }

  function normalizeLog(v) {
    var out = [], ids = new Set();
    (Array.isArray(v) ? v : []).forEach(function (raw) {
      if (!isPlainObject(raw)) return;
      var e = normalizeLogEntry(raw);
      if (!logHasContent(e) && !e.links.length) return;
      if (ids.has(e.id)) e.id = util.uid('log');
      ids.add(e.id);
      out.push(e);
    });
    return out;
  }

  /** Builds a clean Node from arbitrary input. id may be '' (caller assigns). */
  function normalizeNode(raw, opts) {
    raw = isPlainObject(raw) ? raw : {};
    opts = opts || {};
    var cats = categories();
    var cat = str(raw.category).trim().toLowerCase();
    var status = STATUSES.indexOf(raw.status) >= 0 ? raw.status : 'none';
    var title = oneLine(raw.title, MAX_TITLE);
    var custom = opts.custom != null ? !!opts.custom : raw.custom === true;
    return {
      id: sanitizeId(raw.id),
      title: title,
      category: hasOwn(cats, cat) ? cat : 'foundations',
      icon: normalizeIcon(raw.icon),
      description: str(raw.description).replace(/\r\n?/g, '\n').trim().slice(0, MAX_DESC),
      requires: normalizeIdList(raw.requires),
      tags: normalizeTags(raw.tags),
      status: status,
      unlockedAt: status === 'unlocked' ? (validDate(raw.unlockedAt) || util.today()) : null,
      pos: normalizePos(raw.pos),
      custom: custom,
      log: normalizeLog(raw.log),
      criteria: multiLine(raw.criteria, LIMITS.criteria),
      proof: normalizeProof(raw.proof),
      origin: ORIGINS.indexOf(raw.origin) >= 0 ? raw.origin : null,
      edited: Array.isArray(raw.edited) ? EDIT_FIELDS.filter(function (f) { return raw.edited.indexOf(f) >= 0; }) : null
    };
  }

  function sameSet(a, b) {
    if (a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) if (b.indexOf(a[i]) < 0) return false;
    return true;
  }

  function fieldDiffers(f, a, b) {
    if (f === 'requires' || f === 'tags') return !sameSet(a[f] || [], b[f] || []);
    return a[f] !== b[f];
  }

  /**
   * True if node n's `f` text (title/description) equals an OLDER seed version of that node, per
   * PSP.SEED_HISTORY = {id: {t:[hash…], d:[hash…]}} (data/seed-history.js; optional). Such text was never edited.
   */
  var HISTORY_KEYS = { title: 't', description: 'd' };
  function matchesOldSeed(n, f) {
    var hist = PSP.SEED_HISTORY;
    var key = HISTORY_KEYS[f];
    if (!key || !isPlainObject(hist) || !hasOwn(hist, n.id)) return false;
    var e = hist[n.id];
    var list = isPlainObject(e) && Array.isArray(e[key]) ? e[key] : null;
    return !!(list && list.length && list.indexOf(hashStr(str(n[f]))) >= 0);
  }

  /** Fills origin / edited. Missing `edited` on a seed node (round 1/2 data) = every field that differs from the seed. */
  function deriveMeta(n) {
    var info = getSeedInfo();
    if (n.custom) n.origin = 'custom';
    else if (!n.origin || n.origin === 'custom') n.origin = info.ids.has(n.id) ? 'seed' : (info.libIds.has(n.id) ? 'library' : 'seed');
    if (n.origin !== 'seed') { n.edited = []; return n; }
    if (!n.edited) {
      var s = info.map.get(n.id);
      n.edited = s ? EDIT_FIELDS.filter(function (f) { return fieldDiffers(f, n, s) && !matchesOldSeed(n, f); }) : [];
    }
    return n;
  }

  function cloneNode(n) {
    if (!n) return undefined;
    return {
      id: n.id,
      title: n.title,
      category: n.category,
      icon: n.icon,
      description: n.description,
      requires: n.requires.slice(),
      tags: n.tags.slice(),
      status: n.status,
      unlockedAt: n.unlockedAt,
      pos: n.pos ? { x: n.pos.x, y: n.pos.y } : null,
      custom: n.custom,
      log: n.log.map(cloneLog),
      criteria: n.criteria || '',
      proof: cloneProof(n.proof),
      origin: n.origin,
      edited: (n.edited || []).slice()
    };
  }

  function cloneLog(e) {
    return {
      id: e.id, date: e.date, title: e.title, body: e.body, links: e.links.slice(),
      attachments: (e.attachments || []).map(function (a) { return { id: a.id, name: a.name, type: a.type, size: a.size, w: a.w, h: a.h }; })
    };
  }

  /** Generated ids: slug of the title, capped at LIMITS.slug chars even with the -2, -3… uniqueness suffix. */
  function uniqueId(base, taken) {
    base = sanitizeId(util.slugify(base, LIMITS.slug)) || 'tech';
    if (!taken(base)) return base;
    var i = 2, id;
    do {
      var suffix = '-' + i++;
      id = base.slice(0, Math.max(1, LIMITS.slug - suffix.length)).replace(/-+$/, '') + suffix;
    } while (taken(id));
    return id;
  }

  /** Drops self/dangling requires and breaks cycles (dropping back edges). Mutates nodes. Returns dropped edge count. */
  function finalizeGraph(nodes) {
    var map = new Map();
    nodes.forEach(function (n) { map.set(n.id, n); });
    var dropped = 0;
    nodes.forEach(function (n) {
      var before = n.requires.length;
      n.requires = n.requires.filter(function (r) { return r !== n.id && map.has(r); });
      dropped += before - n.requires.length;
    });
    // Iterative DFS cycle breaking: 0 = white, 1 = gray (on stack), 2 = black.
    var color = new Map();
    nodes.forEach(function (root) {
      if (color.get(root.id)) return;
      var stack = [{ node: root, i: 0 }];
      color.set(root.id, 1);
      while (stack.length) {
        var top = stack[stack.length - 1];
        var n = top.node;
        if (top.i >= n.requires.length) { color.set(n.id, 2); stack.pop(); continue; }
        var r = n.requires[top.i];
        var c = color.get(r) || 0;
        if (c === 1) { n.requires.splice(top.i, 1); dropped++; continue; }
        top.i++;
        if (c === 0) { color.set(r, 1); stack.push({ node: map.get(r), i: 0 }); }
      }
    });
    return dropped;
  }

  /** Normalizes a raw list into unique-id nodes (last duplicate wins, keeping first position). */
  function sanitizeNodeList(rawNodes, opts) {
    opts = opts || {};
    var out = [], pos = new Map(), skipped = 0;
    (Array.isArray(rawNodes) ? rawNodes : []).forEach(function (raw) {
      if (!isPlainObject(raw)) { skipped++; return; }
      var n = normalizeNode(raw, opts.custom != null ? { custom: opts.custom } : null);
      if (!n.title && n.id) n.title = oneLine(raw.id, MAX_TITLE);
      if (!n.title) { skipped++; return; }
      if (!n.id) n.id = uniqueId(util.slugify(n.title), function (id) { return pos.has(id); });
      if (!opts.raw) deriveMeta(n);
      if (pos.has(n.id)) out[pos.get(n.id)] = n;
      else { pos.set(n.id, out.length); out.push(n); }
    });
    return { nodes: out, skipped: skipped };
  }

  function hashStr(s) {
    var h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return (h >>> 0).toString(36);
  }

  /** Normalized seed (cached per PSP.SEED / PSP.LIBRARY reference; force=true recomputes). */
  function getSeedInfo(force) {
    var ref = seedList(), lib = libraryList();
    if (!force && seedCache && seedCache.ref === ref && seedCache.len === ref.length && seedCache.libRef === lib) return seedCache;
    var nodes = sanitizeNodeList(ref, { custom: false, raw: true }).nodes;
    finalizeGraph(nodes);
    var map = new Map(), libIds = new Set();
    nodes.forEach(function (n) { n.origin = 'seed'; n.edited = []; map.set(n.id, n); });
    lib.forEach(function (e) { if (isPlainObject(e)) { var id = sanitizeId(e.id) || util.slugify(str(e.title)); if (id) libIds.add(id); } });
    var sig = JSON.stringify(nodes.map(function (n) {
      return [n.id, n.title, n.category, n.icon, n.description, n.requires, n.tags];
    }));
    seedCache = { ref: ref, len: ref.length, libRef: lib, nodes: nodes, map: map, ids: new Set(map.keys()), libIds: libIds, hash: hashStr(sig) };
    return seedCache;
  }

  function seedIdSet() { return getSeedInfo().ids; }

  function seedNodes() {
    return getSeedInfo().nodes.map(cloneNode);
  }

  function reaches(map, from, target) {
    var seen = new Set(), stack = [from];
    while (stack.length) {
      var cur = stack.pop();
      if (cur === target) return true;
      if (seen.has(cur)) continue;
      seen.add(cur);
      var n = map.get(cur);
      if (n) for (var i = 0; i < n.requires.length; i++) stack.push(n.requires[i]);
    }
    return false;
  }

  /** Copies current seed values into unedited fields of seed-origin nodes (mutates). Returns updated node count. */
  function refreshFields(nodes) {
    var info = getSeedInfo();
    finalizeGraph(nodes);
    var map = new Map();
    nodes.forEach(function (n) { map.set(n.id, n); });
    var changed = new Set();
    nodes.forEach(function (n) {
      if (n.origin !== 'seed') return;
      var s = info.map.get(n.id);
      if (!s) return;
      var ed = n.edited || [];
      // Text still identical to an older seed version was never really edited (e.g. round 2 data that the
      // round 3 migration marked as edited because it differed from the then-current seed): un-mark it.
      ['title', 'description'].forEach(function (f) {
        var k = ed.indexOf(f);
        if (k >= 0 && matchesOldSeed(n, f)) ed.splice(k, 1);
      });
      n.edited = ed;
      ['title', 'description', 'icon', 'category', 'tags'].forEach(function (f) {
        if (ed.indexOf(f) >= 0 || !fieldDiffers(f, n, s)) return;
        n[f] = f === 'tags' ? s.tags.slice() : s[f];
        changed.add(n.id);
      });
      if (ed.indexOf('requires') < 0) {
        var target = s.requires.filter(function (r) { return r !== n.id && map.has(r); });
        if (!sameSet(target, n.requires)) {
          var before = n.requires;
          n.requires = [];
          target.forEach(function (r) { if (!reaches(map, r, n.id)) n.requires.push(r); });
          if (!sameSet(before, n.requires)) changed.add(n.id);
        }
      }
    });
    finalizeGraph(nodes);
    return changed.size;
  }

  /** Some seed node is marked edited but still holds outdated seed text (title/description) -> refresh needed. */
  function hasStaleSeedText(nodes) {
    var info = getSeedInfo();
    return nodes.some(function (n) {
      if (n.origin !== 'seed' || !n.edited) return false;
      var s = info.map.get(n.id);
      return !!s && ['title', 'description'].some(function (f) {
        return n.edited.indexOf(f) >= 0 && n[f] !== s[f] && matchesOldSeed(n, f);
      });
    });
  }

  function appendMissingSeeds(nodes, removed) {
    var present = new Set(nodes.map(function (n) { return n.id; }));
    var removedSet = new Set(removed);
    seedNodes().forEach(function (s) {
      if (!present.has(s.id) && !removedSet.has(s.id)) { nodes.push(s); present.add(s.id); }
    });
    return nodes;
  }

  function freshState(nodes, title, removed) {
    return {
      version: VERSION,
      title: oneLine(title, 80) || DEFAULT_TITLE,
      nodes: nodes,
      updatedAt: new Date().toISOString(),
      removedSeedIds: normalizeIdList(removed),
      seedVersion: getSeedInfo().hash
    };
  }

  function rebuildIndex() {
    index = new Map();
    state.nodes.forEach(function (n) { index.set(n.id, n); });
    depthCache = new Map();
  }

  /* ---------------- persistence ---------------- */
  function storage() {
    try {
      var ls = (typeof window !== 'undefined' && window.localStorage) || null;
      return ls && typeof ls.getItem === 'function' ? ls : null;
    } catch (e) { return null; }
  }

  function readStored() {
    var ls = storage();
    if (!ls) return null;
    var raw;
    try { raw = ls.getItem(KEY); } catch (e) { return null; }
    if (!raw) return null;
    var data = null;
    try { data = JSON.parse(raw); } catch (e) { data = null; }
    if (!isPlainObject(data) || !Array.isArray(data.nodes)) {
      try { ls.setItem(CORRUPT_KEY, raw); } catch (e) { /* ignore */ }
      console.warn('[PSP.store] Saved tech tree was unreadable; a backup was kept under "' + CORRUPT_KEY + '". Starting from the seed tree.');
      return null;
    }
    return data;
  }

  function isQuotaError(e) {
    if (!e) return false;
    return e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
      e.code === 22 || e.code === 1014 || /quota/i.test(String(e.message || ''));
  }

  /** Saving failed: data stays in memory. Emits store:save-error every time, toasts once per failure streak. */
  function reportSaveError(e) {
    var quota = isQuotaError(e);
    lastSaveError = { error: e, quota: quota, at: new Date().toISOString() };
    console.warn('[PSP.store] Could not save to localStorage:', e);
    if (PSP.bus) PSP.bus.emit('store:save-error', { error: e, quota: quota });
    if (!saveWarned && util && typeof util.toast === 'function') {
      saveWarned = true;
      try {
        util.toast(quota
          ? 'Browser storage is full, so your latest changes are only kept in memory. Use \u201cSave to a file\u201d (Ctrl+S) to keep them safe.'
          : 'Could not save your tech tree to browser storage. Use \u201cSave to a file\u201d (Ctrl+S) to keep your changes.', 'error');
      } catch (err) { /* ignore */ }
    }
  }

  function saveOk() {
    saveWarned = false;
    lastSaveError = null;
    return true;
  }

  function save() {
    var ls = storage();
    if (!ls) return false;
    var json = JSON.stringify(state);
    try {
      ls.setItem(KEY, json);
      return saveOk();
    } catch (e) {
      // Storage full? The rolling backups are expendable: drop them (oldest first) to make room for the real data.
      if (isQuotaError(e)) {
        var list = readBackups();
        while (list.length) {
          list.shift();
          try {
            if (list.length) ls.setItem(BACKUP_KEY, JSON.stringify(list)); else ls.removeItem(BACKUP_KEY);
          } catch (err) { continue; }
          try { ls.setItem(KEY, json); return saveOk(); } catch (err) { /* keep trimming */ }
        }
      }
      reportSaveError(e);
      return false;
    }
  }

  /** {ok:true} or {ok:false, quota, at, message} for the most recent localStorage save. */
  function saveStatus() {
    if (!lastSaveError) return { ok: true };
    var e = lastSaveError.error;
    return { ok: false, quota: lastSaveError.quota, at: lastSaveError.at, message: String((e && (e.message || e.name)) || e) };
  }

  /* ---------------- history (undo / redo) ---------------- */
  // Snapshots are JSON strings of the undo-relevant state (title, nodes, removedSeedIds) — removedSeedIds
  // travel with the nodes, so undo/redo can never leave them inconsistent.
  function snapshot() {
    return JSON.stringify({ title: state.title, nodes: state.nodes, removedSeedIds: state.removedSeedIds });
  }

  /** Replaces state with a snapshot (string or parsed object), re-sanitizing defensively. */
  function applySnapshot(snap, keepUpdatedAt) {
    var d = typeof snap === 'string' ? JSON.parse(snap) : snap;
    var nodes = sanitizeNodeList(d.nodes).nodes;
    finalizeGraph(nodes);
    var present = new Set(nodes.map(function (n) { return n.id; }));
    var removed = normalizeIdList(d.removedSeedIds).filter(function (id) { return !present.has(id); });
    var prevUpdated = state ? state.updatedAt : null;
    state = freshState(nodes, d.title, removed);
    if (keepUpdatedAt && prevUpdated) state.updatedAt = prevUpdated;
    rebuildIndex();
  }

  function emitHistory() {
    if (PSP.bus) PSP.bus.emit('history:changed', { canUndo: hist.undo.length > 0, canRedo: hist.redo.length > 0 });
  }

  function resetHistory() {
    hist.undo = [];
    hist.redo = [];
    hist.lastLayout = null;
    hist.current = state ? snapshot() : null;
  }

  /** Records the transition hist.current -> state. Returns the previous snapshot if a real change happened. */
  function recordHistory(reason, extra) {
    var snap = snapshot();
    var prev = hist.current;
    hist.current = snap;
    if (prev == null || snap === prev) return null;   // no-op mutation: no empty undo steps
    var t = Date.now();
    var id = extra && extra.id;
    var coalesce = reason === 'layout' && !!id && !!hist.lastLayout && hist.lastLayout.id === id &&
      t - hist.lastLayout.time >= 0 && t - hist.lastLayout.time <= COALESCE_MS && hist.undo.length > 0;
    if (!coalesce) {
      hist.undo.push(prev);
      if (hist.undo.length > MAX_HISTORY) hist.undo.splice(0, hist.undo.length - MAX_HISTORY);
    }
    hist.redo = [];
    hist.lastLayout = reason === 'layout' && id ? { id: id, time: t } : null;
    return prev;
  }

  function emitChange(reason, extra) {
    var payload = { reason: reason };
    if (extra) Object.keys(extra).forEach(function (k) { payload[k] = extra[k]; });
    if (PSP.bus) PSP.bus.emit('state:changed', payload);
    emitHistory();
  }

  function finishCommit(reason, extra) {
    state.updatedAt = new Date().toISOString();
    var prev = recordHistory(reason, extra);
    save();
    if (prev) takeBackup(prev, false);   // periodic rolling backup of the pre-change state (throttled)
    emitChange(reason, extra);
  }

  function commit(reason, extra) {
    rebuildIndex();
    if (batchDepth > 0) {           // deferred: batch() saves / records / emits once at the end
      batchDirty++;
      if (batchReasons.indexOf(reason) < 0) batchReasons.push(reason);
      return;
    }
    finishCommit(reason, extra);
  }

  function undo() {
    ensure();
    if (batchDepth > 0 || !hist.undo.length) return false;
    hist.redo.push(hist.current);
    hist.current = hist.undo.pop();
    return finishRestore('undo');
  }

  function redo() {
    ensure();
    if (batchDepth > 0 || !hist.redo.length) return false;
    hist.undo.push(hist.current);
    if (hist.undo.length > MAX_HISTORY) hist.undo.splice(0, hist.undo.length - MAX_HISTORY);
    hist.current = hist.redo.pop();
    return finishRestore('redo');
  }

  function finishRestore(reason) {
    applySnapshot(hist.current);
    hist.current = snapshot();
    hist.lastLayout = null;
    save();
    emitChange(reason, {});
    return true;
  }

  function canUndo() { return hist.undo.length > 0; }
  function canRedo() { return hist.redo.length > 0; }

  function clearHistory() {
    ensure();
    resetHistory();
    emitHistory();
  }

  /**
   * Runs fn(store) with deferred commits: ONE save, ONE history step, ONE state:changed {reason:'batch', reasons}.
   * Nested batches merge into the outermost. If fn throws, state rolls back to this batch's start and the error is rethrown.
   * fn must be synchronous. Returns fn's return value.
   */
  function batch(fn) {
    ensure();
    if (typeof fn !== 'function') throw new TypeError('store.batch(fn) needs a function');
    var outer = batchDepth === 0;
    if (outer) { batchDirty = 0; batchReasons = []; }
    var pre = snapshot();
    var dirtyBefore = batchDirty;
    var reasonsBefore = batchReasons.slice();
    var result;
    batchDepth++;
    try {
      result = fn(api);
    } catch (e) {
      batchDepth--;
      applySnapshot(pre, true);
      batchDirty = outer ? 0 : dirtyBefore;
      batchReasons = outer ? [] : reasonsBefore;
      throw e;
    }
    batchDepth--;
    if (outer && batchDirty > 0) {
      var reasons = batchReasons.slice();
      batchDirty = 0;
      batchReasons = [];
      finishCommit('batch', { reasons: reasons });
    }
    return result;
  }

  /* ---------------- rolling backups ---------------- */
  function readBackups() {
    var ls = storage();
    if (!ls) return [];
    var list = null;
    try { list = JSON.parse(ls.getItem(BACKUP_KEY) || '[]'); } catch (e) { list = null; }
    if (!Array.isArray(list)) return [];
    return list.filter(function (b) {
      return isPlainObject(b) && typeof b.id === 'string' && typeof b.at === 'string' &&
        isPlainObject(b.data) && Array.isArray(b.data.nodes);
    });
  }

  /** Writes the list (oldest first), dropping the oldest entries until it fits. */
  function writeBackups(list) {
    var ls = storage();
    if (!ls) return false;
    while (list.length) {
      try { ls.setItem(BACKUP_KEY, JSON.stringify(list)); return true; }
      catch (e) { list.shift(); }
    }
    try { ls.removeItem(BACKUP_KEY); } catch (e) { /* ignore */ }
    return false;
  }

  /** Stores snap (snapshot string) as a backup. Unforced backups are throttled to one per BACKUP_INTERVAL. */
  function takeBackup(snap, force) {
    if (!storage() || !snap) return null;
    try {
      var list = readBackups();
      var last = list[list.length - 1];
      var t = Date.now();
      if (last) {
        var age = t - Date.parse(last.at);
        if (!force && age >= 0 && age < BACKUP_INTERVAL) return null;
        if (JSON.stringify(last.data) === snap) return null;   // identical to newest backup
      }
      var data = JSON.parse(snap);
      var rec = { id: util.uid('bk'), at: new Date(t).toISOString(), count: data.nodes.length, data: data };
      list.push(rec);
      if (list.length > MAX_BACKUPS) list.splice(0, list.length - MAX_BACKUPS);
      return writeBackups(list) && list.indexOf(rec) >= 0 ? rec.id : null;
    } catch (e) {
      console.warn('[PSP.store] Backup failed:', e);
      return null;
    }
  }

  /** Newest first. */
  function listBackups() {
    return readBackups().map(function (b) {
      return { id: b.id, at: b.at, count: typeof b.count === 'number' ? b.count : b.data.nodes.length };
    }).reverse();
  }

  function restoreBackup(id) {
    ensure();
    var rec = readBackups().filter(function (b) { return b.id === id; })[0];
    if (!rec) throw new Error('Backup not found.');
    takeBackup(snapshot(), true);
    var d = rec.data;
    var nodes = sanitizeNodeList(d.nodes).nodes;
    var removed = normalizeIdList(d.removedSeedIds);
    appendMissingSeeds(nodes, removed);       // seed techs added by app updates since the backup
    finalizeGraph(nodes);
    var present = new Set(nodes.map(function (n) { return n.id; }));
    removed = removed.filter(function (x) { return !present.has(x); });
    refreshFields(nodes);                     // unedited seed text follows the current seed
    state = freshState(nodes, d.title, removed);
    commit('import', { source: 'backup', backupId: id });
    return true;
  }

  function ensure() { if (!state) load(); }

  function mustGet(id) {
    ensure();
    var n = index.get(id);
    if (!n) throw new Error('Unknown tech: "' + str(id) + '"');
    return n;
  }

  function label(id) {
    var n = index.get(id);
    return n ? n.title : id;
  }

  /* ---------------- public API ---------------- */
  /**
   * First call loads from localStorage (or the seed) and emits state:changed {reason:'init'}.
   * Later calls are a documented no-op on data (in-memory state + undo history are kept, since memory is
   * authoritative) that still re-emits state:changed {reason:'init', reinit:true}. init({reload:true}) forces a reload.
   */
  function init(opts) {
    if (state && !(opts && opts.reload)) {
      emitChange('init', { reinit: true });
      return api;
    }
    load();
    emitChange('init', {});
    return api;
  }

  function load() {
    var data = readStored();
    var info = getSeedInfo(true);
    var nodes, title, removed, refresh = null, preSnap = null;
    if (data) {
      nodes = sanitizeNodeList(data.nodes).nodes;
      title = data.title;
      removed = normalizeIdList(data.removedSeedIds);
    } else {
      nodes = [];
      title = DEFAULT_TITLE;
      removed = [];
    }
    if (data && (data.seedVersion !== info.hash || hasStaleSeedText(nodes))) {
      preSnap = JSON.stringify({ title: title, nodes: nodes, removedSeedIds: removed });
      var before = nodes.length;
      appendMissingSeeds(nodes, removed);
      var added = nodes.length - before;
      refresh = { updated: refreshFields(nodes), added: added };
    } else {
      appendMissingSeeds(nodes, removed);
    }
    finalizeGraph(nodes);
    state = freshState(nodes, title, removed);
    if (data && data.updatedAt && typeof data.updatedAt === 'string') state.updatedAt = data.updatedAt;
    rebuildIndex();
    save();
    batchDepth = 0; batchDirty = 0; batchReasons = [];
    resetHistory();
    if (refresh && (refresh.updated || refresh.added)) takeBackup(preSnap, true);   // restore point before auto-refresh
    else if (data) takeBackup(hist.current, false);   // startup restore point (throttled)
    lastRefresh = refresh;
    if (refresh && PSP.bus) {
      // Deferred so modules initialised after the store (app shell) can still hear it; also see lastSeedRefresh().
      var fire = function () { PSP.bus.emit('seed:refreshed', { updated: refresh.updated, added: refresh.added }); };
      if (typeof setTimeout === 'function') setTimeout(fire, 0); else fire();
    }
    emitHistory();
  }

  /** Copies PSP.SEED values into unedited fields of seed nodes and adds new (non-removed) seed nodes. One history step. */
  function refreshSeedText() {
    ensure();
    getSeedInfo(true);
    var res = { updated: 0, added: 0 };
    batch(function () {
      var before = state.nodes.length;
      appendMissingSeeds(state.nodes, state.removedSeedIds);
      res.added = state.nodes.length - before;
      res.updated = refreshFields(state.nodes);
      state.seedVersion = getSeedInfo().hash;
      if (res.added || res.updated) commit('seed', { updated: res.updated, added: res.added });
    });
    return res;
  }

  function lastSeedRefresh() { return lastRefresh ? { updated: lastRefresh.updated, added: lastRefresh.added } : null; }
  function getSeedVersion() { return getSeedInfo().hash; }

  function getAll() {
    ensure();
    return state.nodes.map(cloneNode);
  }

  function get(id) {
    ensure();
    return cloneNode(index.get(id));
  }

  function has(id) {
    ensure();
    return index.has(id);
  }

  function stateOf(id) {
    ensure();
    var n = index.get(id);
    if (!n) return 'locked';
    if (n.status === 'unlocked') return 'unlocked';
    if (n.status === 'in-progress') return 'in-progress';
    for (var i = 0; i < n.requires.length; i++) {
      var r = index.get(n.requires[i]);
      if (r && r.status !== 'unlocked') return 'locked';
    }
    return 'available';
  }

  function depthOf(id) {
    ensure();
    if (depthCache.has(id)) return depthCache.get(id);
    var visiting = new Set();
    function calc(nid) {
      if (depthCache.has(nid)) return depthCache.get(nid);
      var n = index.get(nid);
      if (!n || visiting.has(nid)) return 0;
      visiting.add(nid);
      var d = 0;
      for (var i = 0; i < n.requires.length; i++) {
        if (index.has(n.requires[i])) d = Math.max(d, 1 + calc(n.requires[i]));
      }
      visiting.delete(nid);
      depthCache.set(nid, d);
      return d;
    }
    return calc(id);
  }

  function children(id) {
    ensure();
    return state.nodes.filter(function (n) { return n.requires.indexOf(id) >= 0; }).map(cloneNode);
  }

  function wouldCycle(id, requires) {
    ensure();
    var reqs = normalizeIdList(requires);
    if (reqs.indexOf(id) >= 0) return true;
    var seen = new Set();
    var stack = reqs.slice();
    while (stack.length) {
      var cur = stack.pop();
      if (cur === id) return true;
      if (seen.has(cur)) continue;
      seen.add(cur);
      var n = index.get(cur);
      if (n) for (var i = 0; i < n.requires.length; i++) stack.push(n.requires[i]);
    }
    return false;
  }

  /** Throws a human-readable Error if requires are invalid for node `id` (which may be new). */
  function validateRequires(id, requires, title, altId) {
    for (var i = 0; i < requires.length; i++) {
      var r = requires[i];
      if (r === id || (altId && r === altId)) throw new Error('"' + (title || id) + '" cannot require itself.');
      if (!index.has(r)) throw new Error('Unknown prerequisite: "' + r + '".');
    }
    if (index.has(id)) {
      for (var j = 0; j < requires.length; j++) {
        if (wouldCycle(id, [requires[j]])) {
          throw new Error('Making "' + label(requires[j]) + '" a prerequisite of "' + (title || label(id)) +
            '" would create a loop ("' + label(requires[j]) + '" already depends on it).');
        }
      }
    }
  }

  function prepareNew(partial) {
    partial = isPlainObject(partial) ? partial : {};
    var n = normalizeNode(partial, { custom: partial.custom !== false });
    if (!n.title) throw new Error('Title is required.');
    if (hasOwn(partial, 'id') && str(partial.id).trim()) {
      if (!n.id) throw new Error('Invalid id: use lowercase letters, numbers and dashes.');
      if (index.has(n.id)) throw new Error('A tech with the id "' + n.id + '" already exists ("' + label(n.id) + '").');
    } else {
      n.id = uniqueId(util.slugify(n.title), function (x) { return index.has(x); });
    }
    validateRequires(n.id, n.requires, n.title);
    if (n.status === 'unlocked' && !n.unlockedAt) n.unlockedAt = util.today();
    deriveMeta(n);
    return n;
  }

  function canAdd(partial) {
    ensure();
    try { prepareNew(partial); return { ok: true }; }
    catch (e) { return { ok: false, error: e.message }; }
  }

  function add(partial) {
    ensure();
    var n = prepareNew(partial);
    state.nodes.push(n);
    commit('add', { id: n.id });
    return cloneNode(n);
  }

  function update(id, patch) {
    var cur = mustGet(id);
    patch = isPlainObject(patch) ? patch : {};
    var merged = cloneNode(cur);
    Object.keys(patch).forEach(function (k) { merged[k] = patch[k]; });

    var newId = id;
    if (hasOwn(patch, 'id') && str(patch.id).trim() && str(patch.id).trim() !== id) {
      newId = sanitizeId(patch.id);
      if (!newId) throw new Error('Invalid id: use lowercase letters, numbers and dashes.');
      if (newId !== id && index.has(newId)) {
        throw new Error('Another tech already uses the id "' + newId + '" ("' + label(newId) + '").');
      }
    }
    merged.id = newId;
    merged.origin = cur.origin;                  // origin / edited are store-managed, never taken from the patch
    merged.edited = (cur.edited || []).slice();
    var n = normalizeNode(merged, { custom: hasOwn(patch, 'custom') ? patch.custom === true : cur.custom });
    n.id = newId;
    if (!n.title) throw new Error('Title is required.');
    validateRequires(id, n.requires, n.title, newId);
    deriveMeta(n);
    if (n.origin === 'seed') {
      EDIT_FIELDS.forEach(function (f) {
        if (n.edited.indexOf(f) < 0 && fieldDiffers(f, cur, n)) n.edited.push(f);
      });
    }

    if (n.status === 'unlocked') {
      if (!n.unlockedAt) n.unlockedAt = (cur.status === 'unlocked' && cur.unlockedAt) || util.today();
    } else {
      n.unlockedAt = null;
    }

    var i = state.nodes.indexOf(cur);
    state.nodes[i] = n;
    var extra = { id: newId };
    if (newId !== id) {
      extra.oldId = id;
      state.nodes.forEach(function (o) {
        var k = o.requires.indexOf(id);
        if (k >= 0) {
          o.requires[k] = newId;
          o.requires = normalizeIdList(o.requires);
          // The rewritten edge must survive seed refreshes (the seed still points at the old id).
          if (o.origin === 'seed' && o.edited.indexOf('requires') < 0) o.edited.push('requires');
        }
      });
      if (seedIdSet().has(id) && state.removedSeedIds.indexOf(id) < 0) state.removedSeedIds.push(id);
    }
    commit('update', extra);
    return cloneNode(n);
  }

  function remove(id) {
    ensure();
    var n = index.get(id);
    if (!n) return false;
    state.nodes.splice(state.nodes.indexOf(n), 1);
    state.nodes.forEach(function (o) {
      var k = o.requires.indexOf(id);
      if (k >= 0) o.requires.splice(k, 1);
    });
    if (seedIdSet().has(id) && state.removedSeedIds.indexOf(id) < 0) state.removedSeedIds.push(id);
    commit('remove', { id: id });
    return true;
  }

  function setStatus(id, status) {
    var n = mustGet(id);
    if (STATUSES.indexOf(status) < 0) throw new Error('Invalid status "' + str(status) + '" (use none, in-progress or unlocked).');
    if (n.status === status) return cloneNode(n);
    n.status = status;
    n.unlockedAt = status === 'unlocked' ? util.today() : null;
    commit('status', { id: id });
    return cloneNode(n);
  }

  /* ---------------- unlock criteria & proof ---------------- */
  var GENERIC_CRITERIA = 'Attach one artifact that someone else could check (a calc sheet, script, plot, test video or part), ' +
    'compare a prediction with a measurement or reference, and write what you would do differently.';

  /** {text, source: 'custom'|'default'|'generic'}. Custom text wins; else data/criteria.js; else a category or generic default. */
  function criteriaOf(idOrNode) {
    var n = typeof idOrNode === 'string' ? index.get(idOrNode) : idOrNode;
    if (!n) return { text: '', source: 'generic' };
    if (n.criteria) return { text: n.criteria, source: 'custom' };
    var map = isPlainObject(PSP.CRITERIA) ? PSP.CRITERIA : {};
    if (typeof map[n.id] === 'string' && map[n.id]) return { text: map[n.id], source: 'default' };
    var cat = isPlainObject(PSP.CRITERIA_BY_CATEGORY) ? PSP.CRITERIA_BY_CATEGORY[n.category] : null;
    return { text: typeof cat === 'string' && cat ? cat : GENERIC_CRITERIA, source: 'generic' };
  }

  /**
   * Proof status of a node. The "artifact" check passes automatically when any log entry has a photo or a link.
   * complete = the minimum bar for an honest unlock: an artifact AND a reflection.
   */
  function proofOf(idOrNode) {
    var n = typeof idOrNode === 'string' ? index.get(idOrNode) : idOrNode;
    var p = cloneProof(n && n.proof);
    var auto = !!(n && (n.log || []).some(function (e) {
      return (e.attachments && e.attachments.length) || (e.links && e.links.length);
    }));
    var checks = {
      artifact: p.artifact || auto,
      prediction: p.prediction,
      reviewed: p.reviewed || !!p.reviewer,
      reflection: !!p.reflection.trim()
    };
    var done = Object.keys(checks).filter(function (k) { return checks[k]; }).length;
    return {
      artifact: checks.artifact, artifactAuto: auto, prediction: checks.prediction, reviewed: checks.reviewed,
      reviewer: p.reviewer, reflection: p.reflection, raw: p,
      done: done, total: 4, complete: checks.artifact && checks.reflection
    };
  }

  /** Merge a partial proof patch ({artifact, prediction, reviewed, reviewer, reflection}). One history step. */
  function setProof(id, patch) {
    var n = mustGet(id);
    var next = normalizeProof(Object.assign(cloneProof(n.proof), isPlainObject(patch) ? patch : {}));
    var cur = cloneProof(n.proof);
    if (JSON.stringify(next) === JSON.stringify(cur)) return cloneNode(n);
    n.proof = next;
    commit('proof', { id: id });
    return cloneNode(n);
  }

  /** Custom unlock criteria; '' (or the default text itself) resets to the default. One history step. */
  function setCriteria(id, text) {
    var n = mustGet(id);
    var t = multiLine(text, LIMITS.criteria);
    var def = criteriaOf(Object.assign({}, n, { criteria: '' })).text;
    if (t === def) t = '';
    if (t === (n.criteria || '')) return cloneNode(n);
    n.criteria = t;
    commit('criteria', { id: id });
    return cloneNode(n);
  }

  function addLog(id, entry) {
    var n = mustGet(id);
    var e = normalizeLogEntry(isPlainObject(entry) ? Object.assign({}, entry, { id: null }) : {});
    if (!logHasContent(e)) throw new Error('A log entry needs a title or some text.');
    n.log.push(e);
    commit('log', { id: id, logId: e.id });
    return cloneLog(e);
  }

  function updateLog(id, logId, patch) {
    var n = mustGet(id);
    var i = n.log.findIndex(function (e) { return e.id === logId; });
    if (i < 0) throw new Error('Log entry not found.');
    var merged = cloneLog(n.log[i]);
    if (isPlainObject(patch)) Object.keys(patch).forEach(function (k) { if (k !== 'id') merged[k] = patch[k]; });
    var e = normalizeLogEntry(merged, logId);
    e.id = logId;
    if (!logHasContent(e)) throw new Error('A log entry needs a title or some text.');
    n.log[i] = e;
    commit('log', { id: id, logId: logId });
    return cloneLog(e);
  }

  function removeLog(id, logId) {
    var n = mustGet(id);
    var i = n.log.findIndex(function (e) { return e.id === logId; });
    if (i < 0) return false;
    n.log.splice(i, 1);
    commit('log', { id: id, logId: logId });
    return true;
  }

  function setPos(id, pos) {
    var n = mustGet(id);
    n.pos = pos == null ? null : normalizePos(pos);
    commit('layout', { id: id });
    return cloneNode(n);
  }

  function clearAllPos() {
    ensure();
    state.nodes.forEach(function (n) { n.pos = null; });
    commit('layout', {});
  }

  function stats() {
    ensure();
    var s = { total: 0, unlocked: 0, inProgress: 0, available: 0, locked: 0, byCategory: {} };
    Object.keys(categories()).forEach(function (k) { s.byCategory[k] = { total: 0, unlocked: 0 }; });
    state.nodes.forEach(function (n) {
      var st = stateOf(n.id);
      s.total++;
      if (st === 'unlocked') s.unlocked++;
      else if (st === 'in-progress') s.inProgress++;
      else if (st === 'available') s.available++;
      else s.locked++;
      var c = s.byCategory[n.category] || (s.byCategory[n.category] = { total: 0, unlocked: 0 });
      c.total++;
      if (st === 'unlocked') c.unlocked++;
    });
    return s;
  }

  function exportData() {
    ensure();
    return {
      format: FORMAT,
      version: VERSION,
      title: state.title,
      exportedAt: new Date().toISOString(),
      updatedAt: state.updatedAt,
      removedSeedIds: state.removedSeedIds.slice(),
      seedVersion: state.seedVersion,
      nodes: state.nodes.map(cloneNode)
    };
  }

  function exportJSON() {
    return JSON.stringify(exportData(), null, 2);
  }

  function importData(input, mode, opts) {
    ensure();
    mode = mode === 'merge' ? 'merge' : 'replace';
    var data = input;
    if (typeof data === 'string') {
      try { data = JSON.parse(data.replace(/^\uFEFF/, '')); }
      catch (e) { throw new Error(NOT_A_FILE); }
    }
    var rawNodes, fileMeta = null;
    if (Array.isArray(data)) {
      rawNodes = data;
    } else if (isPlainObject(data) && Array.isArray(data.nodes) &&
               (data.format === FORMAT || (data.format == null && (data.version === VERSION || hasOwn(data, 'removedSeedIds'))))) {
      rawNodes = data.nodes;
      fileMeta = data;
    } else {
      throw new Error(NOT_A_FILE);
    }
    if (fileMeta && typeof fileMeta.version === 'number' && fileMeta.version > VERSION) {
      throw new Error('This tech-tree file was made by a newer version of the app (format v' + fileMeta.version + ').');
    }

    var res = sanitizeNodeList(rawNodes);
    if (rawNodes.length && !res.nodes.length) throw new Error(NOT_A_FILE);
    var incoming = res.nodes;
    var added = 0, updated = 0, nodes, removed, title;

    if (mode === 'replace') {
      nodes = incoming;
      added = incoming.length;
      title = fileMeta && oneLine(fileMeta.title, 80) ? fileMeta.title : state.title;
      if (fileMeta && Array.isArray(fileMeta.removedSeedIds)) {
        removed = normalizeIdList(fileMeta.removedSeedIds);
        var before = nodes.length;
        appendMissingSeeds(nodes, removed);
        added += nodes.length - before;
      } else {
        // No record of removals: the file is the whole tree, so absent seed nodes count as removed.
        var present = new Set(nodes.map(function (n) { return n.id; }));
        removed = Array.from(seedIdSet()).filter(function (id) { return !present.has(id); });
      }
    } else {
      nodes = state.nodes.map(cloneNode);
      var pos = new Map();
      nodes.forEach(function (n, i) { pos.set(n.id, i); });
      incoming.forEach(function (n) {
        if (pos.has(n.id)) { nodes[pos.get(n.id)] = n; updated++; }
        else { pos.set(n.id, nodes.length); nodes.push(n); added++; }
      });
      title = state.title;
      removed = state.removedSeedIds.slice();
    }

    var droppedEdges = finalizeGraph(nodes);
    if (opts && opts.markEdits) markIncomingEdits(incoming);
    refreshFields(nodes);                     // unedited seed text follows the current seed
    var presentIds = new Set(nodes.map(function (n) { return n.id; }));
    removed = removed.filter(function (id) { return !presentIds.has(id); });
    takeBackup(snapshot(), true);
    state = freshState(nodes, title, removed);
    commit('import', { mode: mode });
    return { added: added, updated: updated, droppedEdges: droppedEdges, skipped: res.skipped };
  }

  /**
   * A file edited outside the app (text editor, script, assistant) changes seed text without touching
   * `edited`. Mark every field that now differs from the current seed (and isn't older seed text) as
   * edited, so refreshFields() keeps the outside edit instead of restoring the seed value.
   */
  function markIncomingEdits(list) {
    var info = getSeedInfo();
    list.forEach(function (n) {
      if (n.origin !== 'seed') return;
      var s = info.map.get(n.id);
      if (!s) return;
      n.edited = n.edited || [];
      EDIT_FIELDS.forEach(function (f) {
        if (n.edited.indexOf(f) < 0 && fieldDiffers(f, n, s) && !matchesOldSeed(n, f)) n.edited.push(f);
      });
    });
  }

  function resetToSeed() {
    ensure();
    var nodes = seedNodes();
    finalizeGraph(nodes);
    takeBackup(snapshot(), true);
    state = freshState(nodes, DEFAULT_TITLE, []);
    commit('reset', {});
  }

  function getTitle() {
    ensure();
    return state.title;
  }

  function setTitle(s) {
    ensure();
    var t = oneLine(s, 80) || DEFAULT_TITLE;
    if (t === state.title) return t;
    state.title = t;
    commit('update', { field: 'title' });
    return t;
  }

  function addFromLibrary(id) {
    ensure();
    var entry = null;
    libraryList().forEach(function (e) {
      if (!entry && isPlainObject(e) && (sanitizeId(e.id) === id || e.id === id)) entry = e;
    });
    if (!entry) throw new Error('Unknown library tech: "' + str(id) + '".');
    var n = normalizeNode(entry, { custom: false });
    n.id = sanitizeId(entry.id) || util.slugify(n.title);
    if (!n.title) throw new Error('Library entry "' + n.id + '" has no title.');
    if (index.has(n.id)) throw new Error('"' + label(n.id) + '" is already in your tree.');
    var dropped = n.requires.filter(function (r) { return !index.has(r) || r === n.id; });
    n.requires = n.requires.filter(function (r) { return index.has(r) && r !== n.id; });
    if (n.tags.map(function (t) { return t.toLowerCase(); }).indexOf('library') < 0) n.tags.push('library');
    n.status = 'none';
    n.unlockedAt = null;
    n.pos = null;
    n.log = [];
    n.origin = 'library';
    n.edited = [];
    state.nodes.push(n);
    state.removedSeedIds = state.removedSeedIds.filter(function (x) { return x !== n.id; });
    commit('add', { id: n.id, source: 'library' });
    return { node: cloneNode(n), dropped: dropped };
  }

  function getRemovedSeedIds() {
    ensure();
    return state.removedSeedIds.slice();
  }

  var api = {
    KEY: KEY,
    STATUSES: STATUSES.slice(),
    init: init,
    getAll: getAll,
    get: get,
    has: has,
    stateOf: stateOf,
    depthOf: depthOf,
    children: children,
    canAdd: canAdd,
    add: add,
    update: update,
    remove: remove,
    setStatus: setStatus,
    criteriaOf: criteriaOf,
    proofOf: proofOf,
    setProof: setProof,
    setCriteria: setCriteria,
    wouldCycle: wouldCycle,
    addLog: addLog,
    updateLog: updateLog,
    removeLog: removeLog,
    setPos: setPos,
    clearAllPos: clearAllPos,
    stats: stats,
    exportData: exportData,
    exportJSON: exportJSON,
    importData: importData,
    resetToSeed: resetToSeed,
    getTitle: getTitle,
    setTitle: setTitle,
    addFromLibrary: addFromLibrary,
    getRemovedSeedIds: getRemovedSeedIds,
    undo: undo,
    redo: redo,
    canUndo: canUndo,
    canRedo: canRedo,
    clearHistory: clearHistory,
    batch: batch,
    listBackups: listBackups,
    restoreBackup: restoreBackup,
    refreshSeedText: refreshSeedText,
    lastSeedRefresh: lastSeedRefresh,
    getSeedVersion: getSeedVersion,
    EDIT_FIELDS: EDIT_FIELDS.slice(),
    LIMITS: LIMITS,
    MAX_DESC: MAX_DESC,
    MAX_ATTACHMENTS: MAX_ATTACH,
    BACKUP_KEY: BACKUP_KEY,
    saveStatus: saveStatus,
    hashText: function (s) { return hashStr(str(s)); }
  };
  Object.defineProperty(api, 'title', {
    enumerable: true,
    get: getTitle,
    set: setTitle
  });

  PSP.store = api;
})(window.PSP);
