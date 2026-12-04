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
  var MAX_TITLE = 120;
  var MAX_DESC = 5000;
  var MAX_TAG = 40;
  var MAX_LOG_TITLE = 200;
  var MAX_LOG_BODY = 50000;

  var util = PSP.util;

  /* ---------------- internal state ---------------- */
  var state = null;          // { version, title, nodes: Node[], updatedAt, removedSeedIds: string[] }
  var index = new Map();     // id -> Node (internal objects)
  var depthCache = new Map();
  var saveWarned = false;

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

  function seedIdSet() {
    var s = new Set();
    seedList().forEach(function (n) {
      if (isPlainObject(n)) { var id = sanitizeId(n.id) || util.slugify(str(n.title)); if (id) s.add(id); }
    });
    return s;
  }

  function sanitizeId(v) {
    var s = str(v).trim();
    if (!s) return '';
    if (ID_RE.test(s)) return s.slice(0, 80);
    var slug = util.slugify(s);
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
      if (t && !seen.has(k)) { seen.add(k); out.push(t); }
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
      s = s.slice(0, 2000);
      if (out.indexOf(s) < 0) out.push(s);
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

  function normalizeLogEntry(raw, fallbackId) {
    raw = isPlainObject(raw) ? raw : {};
    var id = oneLine(raw.id, 80);
    return {
      id: id || fallbackId || util.uid('log'),
      date: validDate(raw.date) || util.today(),
      title: oneLine(raw.title, MAX_LOG_TITLE),
      body: str(raw.body).replace(/\r\n?/g, '\n').slice(0, MAX_LOG_BODY),
      links: normalizeLinks(raw.links)
    };
  }

  function normalizeLog(v) {
    var out = [], ids = new Set();
    (Array.isArray(v) ? v : []).forEach(function (raw) {
      if (!isPlainObject(raw)) return;
      var e = normalizeLogEntry(raw);
      if (!e.title && !e.body.trim() && !e.links.length) return;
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
      log: normalizeLog(raw.log)
    };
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
      log: n.log.map(cloneLog)
    };
  }

  function cloneLog(e) {
    return { id: e.id, date: e.date, title: e.title, body: e.body, links: e.links.slice() };
  }

  function uniqueId(base, taken) {
    base = sanitizeId(base) || 'tech';
    if (!taken(base)) return base;
    var i = 2;
    while (taken(base + '-' + i)) i++;
    return base + '-' + i;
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
      if (pos.has(n.id)) out[pos.get(n.id)] = n;
      else { pos.set(n.id, out.length); out.push(n); }
    });
    return { nodes: out, skipped: skipped };
  }

  function seedNodes() {
    return sanitizeNodeList(seedList(), { custom: false }).nodes;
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
      removedSeedIds: normalizeIdList(removed)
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

  function save() {
    var ls = storage();
    if (!ls) return false;
    try {
      ls.setItem(KEY, JSON.stringify(state));
      saveWarned = false;
      return true;
    } catch (e) {
      console.warn('[PSP.store] Could not save to localStorage:', e);
      if (!saveWarned && typeof document !== 'undefined' && util.toast) {
        saveWarned = true;
        try { util.toast('Could not save your tech tree (browser storage is full or disabled). Export a backup!', 'error'); }
        catch (err) { /* ignore */ }
      }
      return false;
    }
  }

  function commit(reason, extra) {
    rebuildIndex();
    state.updatedAt = new Date().toISOString();
    save();
    var payload = { reason: reason };
    if (extra) Object.keys(extra).forEach(function (k) { payload[k] = extra[k]; });
    if (PSP.bus) PSP.bus.emit('state:changed', payload);
  }

  function ensure() { if (!state) init(); }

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
  function init() {
    var data = readStored();
    var nodes, title, removed;
    if (data) {
      nodes = sanitizeNodeList(data.nodes).nodes;
      title = data.title;
      removed = normalizeIdList(data.removedSeedIds);
    } else {
      nodes = [];
      title = DEFAULT_TITLE;
      removed = [];
    }
    appendMissingSeeds(nodes, removed);
    finalizeGraph(nodes);
    state = freshState(nodes, title, removed);
    if (data && data.updatedAt && typeof data.updatedAt === 'string') state.updatedAt = data.updatedAt;
    rebuildIndex();
    save();
    return api;
  }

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
    var n = normalizeNode(merged, { custom: hasOwn(patch, 'custom') ? patch.custom === true : cur.custom });
    n.id = newId;
    if (!n.title) throw new Error('Title is required.');
    validateRequires(id, n.requires, n.title, newId);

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

  function addLog(id, entry) {
    var n = mustGet(id);
    var e = normalizeLogEntry(isPlainObject(entry) ? Object.assign({}, entry, { id: null }) : {});
    if (!e.title && !e.body.trim()) throw new Error('A log entry needs a title or some text.');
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
    if (!e.title && !e.body.trim()) throw new Error('A log entry needs a title or some text.');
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
      nodes: state.nodes.map(cloneNode)
    };
  }

  function exportJSON() {
    return JSON.stringify(exportData(), null, 2);
  }

  function importData(input, mode) {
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
    var presentIds = new Set(nodes.map(function (n) { return n.id; }));
    removed = removed.filter(function (id) { return !presentIds.has(id); });
    state = freshState(nodes, title, removed);
    commit('import', { mode: mode });
    return { added: added, updated: updated, droppedEdges: droppedEdges, skipped: res.skipped };
  }

  function resetToSeed() {
    var nodes = seedNodes();
    finalizeGraph(nodes);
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
    getRemovedSeedIds: getRemovedSeedIds
  };
  Object.defineProperty(api, 'title', {
    enumerable: true,
    get: getTitle,
    set: setTitle
  });

  PSP.store = api;
})(window.PSP);
