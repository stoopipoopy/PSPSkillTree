/* Petro Space Program — portfolio: standalone, read-only HTML engineering portfolio export.
 * API (SPEC Round 2): PSP.portfolio.init(), exportHTML() -> string, download(), preview().
 * Bus: listens 'portfolio:export'. */
(function (PSP) {
  'use strict';

  var NODE_W = 232, NODE_H = 64, COL_STEP = 352, ROW_STEP = 86, SNAP_W = 204;
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
    'September', 'October', 'November', 'December'];
  var TAGLINE = 'Engineering Portfolio \u2014 Amateur Rocketry & Aerospace';
  var inited = false;
  var THUMBS = null; // {attachmentId: dataURL} while exportHTMLAsync renders

  /* ---------------- helpers ---------------- */
  function util() { return PSP.util || {}; }
  function esc(s) {
    if (util().esc) return util().esc(s);
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function today() {
    if (util().today) return util().today();
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function isoOk(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}/.test(s); }
  function fmtDate(iso) {
    if (!iso) return '';
    if (util().formatDate) return util().formatDate(iso);
    return String(iso);
  }
  function monthLabel(iso) {
    var m = /^(\d{4})-(\d{2})/.exec(iso || '');
    return m ? MONTHS[parseInt(m[2], 10) - 1] + ' ' + m[1] : 'Undated';
  }
  function categories() { return PSP.CATEGORIES || {}; }
  function catOf(n) {
    var cats = categories();
    return (n && cats[n.category]) || cats.foundations ||
      { key: 'foundations', label: 'Foundations', hex: '#94a3b8', icon: '\uD83D\uDCD0' };
  }
  function hexOf(cat) {
    var h = cat && cat.hex;
    return /^#[0-9a-f]{3,8}$/i.test(h || '') ? h : '#94a3b8';
  }
  function truncate(s, max) {
    s = String(s == null ? '' : s);
    var chars = Array.from(s);
    return chars.length > max ? chars.slice(0, max - 1).join('').replace(/\s+$/, '') + '\u2026' : s;
  }
  function safeUrl(u) {
    u = String(u == null ? '' : u).trim();
    if (!/^https?:\/\/[^\s]+$/i.test(u)) return null;
    try { var p = new URL(u); return (p.protocol === 'http:' || p.protocol === 'https:') ? p.href : null; }
    catch (e) { return null; }
  }
  function linkLabel(u) {
    try {
      var p = new URL(u);
      return truncate(p.host.replace(/^www\./, '') + (p.pathname === '/' ? '' : p.pathname), 56);
    } catch (e) { return truncate(u, 56); }
  }
  function stateOf(n, byId) {
    var store = PSP.store;
    if (store && typeof store.stateOf === 'function') {
      try { var s = store.stateOf(n.id); if (s) return s; } catch (e) { /* fall through */ }
    }
    if (n.status === 'unlocked') return 'unlocked';
    if (n.status === 'in-progress') return 'in-progress';
    var reqs = (n.requires || []).filter(function (r) { return byId[r]; });
    return reqs.every(function (r) { return byId[r].status === 'unlocked'; }) ? 'available' : 'locked';
  }
  function sortedLog(n, asc) {
    return (n.log || []).slice().sort(function (a, b) {
      var da = a.date || '', db = b.date || '';
      return asc ? (da < db ? -1 : da > db ? 1 : 0) : (da < db ? 1 : da > db ? -1 : 0);
    });
  }

  /* ---------------- data gathering ---------------- */
  function gather() {
    var store = PSP.store;
    var nodes = (store && typeof store.getAll === 'function') ? store.getAll() : [];
    var byId = Object.create(null);
    nodes.forEach(function (n) { byId[n.id] = n; });
    var st = Object.create(null);
    nodes.forEach(function (n) { st[n.id] = stateOf(n, byId); });
    var title = 'Petro Space Program';
    try { if (store && typeof store.getTitle === 'function') title = store.getTitle() || title; } catch (e) { /* default */ }
    return { nodes: nodes, byId: byId, st: st, title: title, layout: layoutFor(nodes) };
  }

  function layoutFor(nodes) {
    var g = PSP.graph;
    if (g && typeof g.computeLayout === 'function') {
      try {
        var depthFn = PSP.store && typeof PSP.store.depthOf === 'function' ? PSP.store.depthOf : undefined;
        var L = g.computeLayout(nodes, depthFn);
        if (L && L.pos) {
          return { pos: L.pos, depth: L.depth || {}, w: g.NODE_W || NODE_W, h: g.NODE_H || NODE_H };
        }
      } catch (e) { console.warn('[PSP.portfolio] graph layout failed, using fallback', e); }
    }
    return fallbackLayout(nodes);
  }

  // Simple layered layout: column = depth, rows grouped by category then title.
  function fallbackLayout(nodes) {
    var byId = Object.create(null), memo = Object.create(null), visiting = Object.create(null);
    nodes.forEach(function (n) { byId[n.id] = n; });
    function depth(id) {
      if (memo[id] != null) return memo[id];
      if (visiting[id]) return 0;
      visiting[id] = true;
      var d = 0;
      (byId[id].requires || []).forEach(function (r) { if (byId[r] && r !== id) d = Math.max(d, depth(r) + 1); });
      visiting[id] = false;
      return (memo[id] = d);
    }
    var keys = Object.keys(categories()), cols = [];
    nodes.forEach(function (n) { var d = depth(n.id); (cols[d] = cols[d] || []).push(n); });
    var pos = Object.create(null);
    cols.forEach(function (col, ci) {
      if (!col) return;
      col.sort(function (a, b) {
        return (keys.indexOf(a.category) - keys.indexOf(b.category)) ||
          String(a.title).localeCompare(String(b.title));
      });
      var half = (col.length - 1) / 2;
      col.forEach(function (n, i) {
        var p = n.pos && isFinite(+n.pos.x) && isFinite(+n.pos.y) && n.pos.x !== null && n.pos.y !== null ? n.pos : null;
        pos[n.id] = p ? { x: +p.x, y: +p.y } : { x: ci * COL_STEP, y: Math.round((i - half) * ROW_STEP) };
      });
    });
    return { pos: pos, depth: memo, w: NODE_W, h: NODE_H };
  }

  /* ---------------- SVG snapshot ---------------- */
  function treeSVG(D) {
    var L0 = D.layout, nodes = D.nodes, H = L0.h, W = SNAP_W;
    if (!nodes.length) return '<p class="empty">The tree is empty.</p>';
    // Compress horizontal spacing for the snapshot (narrower cards, tighter columns) so text stays legible.
    var SX = (SNAP_W + 60) / ((L0.w || NODE_W) + (COL_STEP - NODE_W));
    var L = { pos: Object.create(null), depth: L0.depth };
    Object.keys(L0.pos).forEach(function (id) { var p = L0.pos[id]; L.pos[id] = { x: p.x * SX, y: p.y }; });
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    nodes.forEach(function (n) {
      var p = L.pos[n.id]; if (!p) return;
      minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x + W); maxY = Math.max(maxY, p.y + H);
    });
    var pad = 48, vx = minX - pad, vy = minY - pad, vw = maxX - minX + pad * 2, vh = maxY - minY + pad * 2;
    var out = [];
    out.push('<svg class="tree" xmlns="http://www.w3.org/2000/svg" viewBox="' +
      [vx, vy, vw, vh].map(function (v) { return Math.round(v); }).join(' ') +
      '" role="img" aria-label="Technology tree snapshot">');
    out.push('<defs><filter id="glow" x="-20%" y="-40%" width="140%" height="180%">' +
      '<feGaussianBlur stdDeviation="7" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>');

    // tier guides
    var tiers = Object.create(null);
    nodes.forEach(function (n) { var p = L.pos[n.id]; if (p && L.depth[n.id] != null) tiers[L.depth[n.id]] = Math.min(tiers[L.depth[n.id]] == null ? Infinity : tiers[L.depth[n.id]], p.x); });
    Object.keys(tiers).forEach(function (t) {
      var x = tiers[t];
      out.push('<text class="tier" x="' + Math.round(x + W / 2) + '" y="' + Math.round(vy + 28) + '" text-anchor="middle">TIER ' + (parseInt(t, 10) + 1) + '</text>');
    });

    // edges: draw dim ones first, highlighted on top
    var dim = [], hi = [];
    nodes.forEach(function (n) {
      var b = L.pos[n.id]; if (!b) return;
      (n.requires || []).forEach(function (r) {
        var a = L.pos[r]; if (!a || !D.byId[r]) return;
        var x1 = a.x + W, y1 = a.y + H / 2, x2 = b.x, y2 = b.y + H / 2, dx = Math.max(40, (x2 - x1) * 0.5);
        var d = 'M' + Math.round(x1) + ' ' + Math.round(y1) + ' C' + Math.round(x1 + dx) + ' ' + Math.round(y1) + ' ' +
          Math.round(x2 - dx) + ' ' + Math.round(y2) + ' ' + Math.round(x2) + ' ' + Math.round(y2);
        var sa = D.st[r], sb = D.st[n.id];
        if (sa === 'unlocked' && sb === 'unlocked') hi.push('<path class="e e-done" d="' + d + '"/>');
        else if (sa === 'unlocked' && sb === 'in-progress') hi.push('<path class="e e-prog" d="' + d + '"/>');
        else dim.push('<path class="e" d="' + d + '"/>');
      });
    });
    out.push(dim.join(''), hi.join(''));

    nodes.forEach(function (n) {
      var p = L.pos[n.id]; if (!p) return;
      var s = D.st[n.id], cat = catOf(n), hex = hexOf(cat);
      var cls = 'n n-' + (s === 'in-progress' ? 'prog' : s);
      out.push('<g class="' + cls + '" transform="translate(' + Math.round(p.x) + ' ' + Math.round(p.y) + ')">');
      out.push('<title>' + esc(n.title) + ' \u2014 ' + esc((PSP.STATES && PSP.STATES[s] && PSP.STATES[s].label) || s) + '</title>');
      out.push('<rect class="nc" width="' + W + '" height="' + H + '" rx="10"' + (s === 'unlocked' || s === 'in-progress' ? ' filter="url(#glow)"' : '') + '/>');
      out.push('<rect class="stripe" width="6" height="' + H + '" rx="3" fill="' + hex + '"/>');
      out.push('<text class="ic" x="28" y="' + (H / 2 + 1) + '" text-anchor="middle" dominant-baseline="central">' + esc(n.icon || cat.icon || '') + '</text>');
      var hasBadge = s === 'unlocked' || s === 'in-progress';
      out.push('<text class="tt" x="50" y="' + (H / 2 - 5) + '">' + esc(truncate(n.title, hasBadge ? 15 : 17)) + '</text>');
      out.push('<text class="sub" x="50" y="' + (H / 2 + 15) + '">' + esc(truncate(cat.label, 22).toUpperCase()) + '</text>');
      if (s === 'unlocked') out.push('<circle class="badge" cx="' + (W - 16) + '" cy="16" r="7"/><path class="tick" d="M' + (W - 19.5) + ' 16 l2.5 2.5 l4.5 -5"/>');
      else if (s === 'in-progress') out.push('<circle class="badge-p" cx="' + (W - 16) + '" cy="16" r="6"/>');
      out.push('</g>');
    });
    out.push('</svg>');
    return out.join('');
  }

  /* ---------------- sections ---------------- */
  function statsBlock(D) {
    var total = D.nodes.length, un = 0, ip = 0, logs = 0, first = null, maxTier = -1;
    var touched = Object.create(null);
    D.nodes.forEach(function (n) {
      var s = D.st[n.id];
      if (s === 'unlocked') {
        un++; touched[n.category] = true;
        var t = D.layout.depth[n.id]; if (t != null && t > maxTier) maxTier = t;
        if (isoOk(n.unlockedAt) && (!first || n.unlockedAt < first)) first = n.unlockedAt;
      } else if (s === 'in-progress') ip++;
      (n.log || []).forEach(function (e) { logs++; if (isoOk(e.date) && (!first || e.date < first)) first = e.date; });
    });
    var pct = total ? Math.round((un / total) * 100) : 0;
    var proven = 0;
    if (PSP.store && typeof PSP.store.proofOf === 'function') {
      D.nodes.forEach(function (n) { if (D.st[n.id] === 'unlocked' && PSP.store.proofOf(n).complete) proven++; });
    }
    var catCount = Object.keys(categories()).length;
    var items = [
      [un, 'Technologies unlocked', 'of ' + total + ' in the tree' + (un ? ' \u00b7 ' + proven + ' proven' : '')],
      [ip, 'In progress', 'actively being developed'],
      [pct + '%', 'Tree completion', 'unlocked / total'],
      [logs, 'Log entries', 'engineering notes'],
      [Object.keys(touched).length + '/' + catCount, 'Disciplines', 'with an unlocked tech'],
      [maxTier >= 0 ? 'T' + (maxTier + 1) : '\u2014', 'Highest tier', first ? 'active since ' + fmtDate(first) : 'no activity yet']
    ];
    return '<div class="stats">' + items.map(function (it) {
      return '<div class="stat"><div class="stat-v">' + esc(it[0]) + '</div><div class="stat-l">' + esc(it[1]) +
        '</div><div class="stat-s">' + esc(it[2]) + '</div></div>';
    }).join('') + '</div>' +
      '<div class="overall"><div class="overall-bar"><span style="width:' + pct + '%"></span></div>' +
      '<div class="overall-l"><span>Overall progress</span><span>' + un + ' / ' + total + '</span></div></div>';
  }

  function categoryBlock(D) {
    var cats = categories(), keys = Object.keys(cats), agg = Object.create(null);
    D.nodes.forEach(function (n) {
      var k = cats[n.category] ? n.category : (keys[0] || 'foundations');
      var a = agg[k] || (agg[k] = { total: 0, un: 0, ip: 0 });
      a.total++;
      if (D.st[n.id] === 'unlocked') a.un++;
      else if (D.st[n.id] === 'in-progress') a.ip++;
    });
    var rows = keys.filter(function (k) { return agg[k]; }).map(function (k) {
      var c = cats[k], a = agg[k], hex = hexOf(c);
      var pu = a.total ? (a.un / a.total) * 100 : 0, pp = a.total ? (a.ip / a.total) * 100 : 0;
      return '<div class="cat" style="--c:' + hex + '">' +
        '<div class="cat-h"><span class="cat-i">' + esc(c.icon || '') + '</span><span class="cat-n">' + esc(c.label) + '</span>' +
        '<span class="cat-c">' + a.un + '<small> / ' + a.total + '</small></span></div>' +
        '<div class="bar"><span class="bar-u" style="width:' + pu.toFixed(1) + '%"></span>' +
        '<span class="bar-p" style="width:' + pp.toFixed(1) + '%"></span></div></div>';
    });
    return '<div class="cats">' + rows.join('') + '</div>';
  }

  function logHTML(e) {
    var links = (Array.isArray(e.links) ? e.links : []).map(function (u) {
      var s = safeUrl(u);
      return s ? '<a href="' + esc(s) + '" target="_blank" rel="noopener noreferrer" title="' + esc(s) + '"><span class="la" aria-hidden="true">\u2197</span><span class="lt">' + esc(linkLabel(s)) + '</span></a>'
        : (String(u || '').trim() ? '<span class="nolink">' + esc(u) + '</span>' : '');
    }).filter(Boolean);
    var shots = (Array.isArray(e.attachments) ? e.attachments : []).map(function (a) {
      var src = a && THUMBS && THUMBS[a.id];
      if (!src || !/^data:image\/[a-z0-9.+-]+;base64,[a-z0-9+\/=\s]+$/i.test(src)) return '';
      return '<figure class="shot"><img src="' + esc(src) + '" alt="' + esc(a.name || 'Attachment') + '" loading="lazy" decoding="async"></figure>';
    }).filter(Boolean);
    return '<li class="log">' +
      '<div class="log-h"><time>' + esc(isoOk(e.date) ? fmtDate(e.date) : (e.date || 'Undated')) + '</time>' +
      (e.title ? '<strong>' + esc(e.title) + '</strong>' : '') + '</div>' +
      (e.body ? '<p class="log-b">' + esc(e.body) + '</p>' : '') +
      (shots.length ? '<div class="shots">' + shots.join('') + '</div>' : '') +
      (links.length ? '<div class="links">' + links.join('') + '</div>' : '') + '</li>';
  }

  function proofHTML(n, s) {
    var S = PSP.store;
    if (!S || typeof S.proofOf !== 'function') return '';
    var pr = S.proofOf(n), crit = S.criteriaOf(n);
    var items = [
      [pr.artifact, 'Artifact attached'],
      [pr.prediction, 'Prediction vs. measured'],
      [pr.reviewed, pr.reviewer ? 'Reviewed by ' + pr.reviewer : 'Independently reviewed'],
      [!!pr.reflection.trim(), 'Reflection written']
    ];
    var head = s === 'unlocked'
      ? (pr.complete ? '<span class="pv pv-ok">\u2714 Proven</span>' : '<span class="pv">Self-reported</span>')
      : '<span class="pv">Goal</span>';
    return '<div class="proof"><div class="k">Proof \u00b7 ' + pr.done + '/' + pr.total + ' ' + head + '</div>' +
      (crit.text ? '<p class="crit"><span class="k2">' + (s === 'unlocked' ? 'Criteria' : 'To unlock') + '</span>' + esc(crit.text) + '</p>' : '') +
      '<ul class="pchk">' + items.map(function (it) {
        return '<li class="' + (it[0] ? 'ok' : 'no') + '">' + esc(it[1]) + '</li>';
      }).join('') + '</ul>' +
      (pr.reflection.trim() ? '<blockquote class="refl"><span class="k2">What I\u2019d do differently</span>' + esc(pr.reflection) + '</blockquote>' : '') +
      '</div>';
  }

  function cardHTML(n, D) {
    var s = D.st[n.id], cat = catOf(n), hex = hexOf(cat);
    var reqs = (n.requires || []).map(function (r) {
      var rn = D.byId[r]; if (!rn) return '';
      return '<span class="req req-' + (D.st[r] === 'in-progress' ? 'prog' : D.st[r]) + '">' + esc(rn.title) + '</span>';
    }).filter(Boolean);
    var log = sortedLog(n, false);
    var meta = s === 'unlocked'
      ? (isoOk(n.unlockedAt) ? 'Unlocked ' + fmtDate(n.unlockedAt) : 'Unlocked')
      : 'In progress' + (log.length && isoOk(log[log.length - 1].date) ? ' \u00b7 since ' + fmtDate(log[log.length - 1].date) : '');
    var tier = D.layout.depth[n.id];
    return '<article class="card ' + (s === 'unlocked' ? 'is-un' : 'is-prog') + '" id="tech-' + esc(n.id) + '" style="--c:' + hex + '">' +
      '<header class="card-h"><div class="card-ic">' + esc(n.icon || cat.icon || '') + '</div><div class="card-t">' +
      '<h3>' + esc(n.title) + '</h3><div class="card-m"><span class="pill">' + esc(cat.label) + '</span>' +
      (tier != null ? '<span class="tier-l">Tier ' + (tier + 1) + '</span>' : '') + '</div></div></header>' +
      '<div class="state ' + (s === 'unlocked' ? 'st-un' : 'st-prog') + '">' + esc(meta) + '</div>' +
      (n.description ? '<p class="desc">' + esc(n.description) + '</p>' : '') +
      (reqs.length ? '<div class="reqs"><span class="k">Builds on</span>' + reqs.join('') + '</div>' : '') +
      proofHTML(n, s) +
      (log.length ? '<div class="logs"><div class="k">Engineering log \u00b7 ' + log.length + (log.length === 1 ? ' entry' : ' entries') + '</div><ul>' + log.map(logHTML).join('') + '</ul></div>' : '') +
      '</article>';
  }

  function cardsBlock(list, D, emptyMsg) {
    if (!list.length) return '<p class="empty">' + esc(emptyMsg) + '</p>';
    return '<div class="cards">' + list.map(function (n) { return cardHTML(n, D); }).join('') + '</div>';
  }

  function timelineBlock(D) {
    var items = [];
    D.nodes.forEach(function (n) {
      if (D.st[n.id] === 'unlocked' && isoOk(n.unlockedAt)) items.push({ date: n.unlockedAt, kind: 1, n: n });
      (n.log || []).forEach(function (e) { items.push({ date: isoOk(e.date) ? e.date : '', kind: 0, n: n, e: e }); });
    });
    if (!items.length) return '<p class="empty">No log entries or unlocks recorded yet.</p>';
    items.sort(function (a, b) {
      if (!a.date !== !b.date) return a.date ? -1 : 1;
      return (a.date < b.date ? -1 : a.date > b.date ? 1 : 0) || (a.kind - b.kind) ||
        String(a.n.title).localeCompare(String(b.n.title));
    });
    var html = [], cur = null;
    items.forEach(function (it) {
      var m = it.date ? monthLabel(it.date) : 'Undated';
      if (m !== cur) {
        if (cur !== null) html.push('</ol></section>');
        cur = m;
        html.push('<section class="tl-m"><h3>' + esc(m) + '</h3><ol>');
      }
      var cat = catOf(it.n), hex = hexOf(cat);
      var when = it.date ? fmtDate(it.date) : 'Undated';
      if (it.kind === 1) {
        html.push('<li class="tl-i tl-un" style="--c:' + hex + '"><time>' + esc(when) + '</time><div class="tl-c">' +
          '<div class="tl-t"><span class="tl-badge">Unlocked</span>' + esc(it.n.icon || cat.icon || '') + ' <a href="#tech-' + esc(it.n.id) + '">' + esc(it.n.title) + '</a></div></div></li>');
      } else {
        var e = it.e;
        html.push('<li class="tl-i" style="--c:' + hex + '"><time>' + esc(when) + '</time><div class="tl-c">' +
          '<div class="tl-t">' + esc(e.title || 'Log entry') + '</div>' +
          '<div class="tl-n">' + esc(it.n.icon || cat.icon || '') + ' ' + esc(it.n.title) + ' \u00b7 ' + esc(cat.label) + '</div>' +
          (e.body ? '<p class="tl-b">' + esc(truncate(e.body, 420)) + '</p>' : '') + '</div></li>');
      }
    });
    html.push('</ol></section>');
    return '<div class="tl">' + html.join('') + '</div>';
  }

  /* ---------------- stylesheet ---------------- */
  var CSS = [
    ':root{--bg:#070b16;--bg2:#0c1324;--panel:#0f1830;--panel2:#16213f;--border:#24345e;--text:#e6ecff;--dim:#8a98c2;--accent:#38bdf8;--amber:#f59e0b;--ok:#22c55e;',
    '--font:"Inter",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;--mono:ui-monospace,"Cascadia Code","JetBrains Mono",Consolas,monospace}',
    '*{box-sizing:border-box}html{-webkit-text-size-adjust:100%;scroll-behavior:smooth}',
    'body{margin:0;background:var(--bg);color:var(--text);font:15px/1.6 var(--font);',
    'background-image:radial-gradient(1200px 600px at 85% -10%,rgba(56,189,248,.14),transparent 60%),radial-gradient(900px 500px at -10% 10%,rgba(167,139,250,.10),transparent 60%),radial-gradient(1px 1px at 20% 30%,rgba(255,255,255,.35),transparent),radial-gradient(1px 1px at 70% 80%,rgba(255,255,255,.25),transparent);background-attachment:fixed}',
    'a{color:var(--accent);text-decoration:none}a:hover{text-decoration:underline}',
    '.wrap{max-width:1180px;margin:0 auto;padding:0 28px}',
    '.hero{padding:72px 0 40px;border-bottom:1px solid var(--border);position:relative}',
    '.eyebrow{font:600 12px/1 var(--mono);letter-spacing:.22em;text-transform:uppercase;color:var(--accent);display:flex;align-items:center;gap:10px}',
    '.eyebrow:before{content:"";width:28px;height:2px;background:linear-gradient(90deg,var(--accent),transparent)}',
    'h1{font-size:clamp(34px,6vw,60px);line-height:1.05;margin:18px 0 12px;letter-spacing:-.025em;font-weight:800;background:linear-gradient(120deg,#fff 20%,#9fdcff 60%,#c4b5fd);-webkit-background-clip:text;background-clip:text;color:transparent}',
    '.tagline{font-size:clamp(16px,2.2vw,20px);color:var(--dim);margin:0}',
    '.gen{margin-top:22px;font:12px var(--mono);color:var(--dim);display:flex;gap:18px;flex-wrap:wrap}',
    '.gen b{color:var(--text);font-weight:600}',
    'section.sec{padding:48px 0 8px}',
    '.sec-h{display:flex;align-items:baseline;gap:14px;margin:0 0 22px}',
    '.sec-h .num{font:600 12px var(--mono);color:var(--accent);letter-spacing:.12em}',
    '.sec-h h2{margin:0;font-size:24px;letter-spacing:-.01em}',
    '.sec-h .cnt{margin-left:auto;font:12px var(--mono);color:var(--dim)}',
    '.stats{display:grid;grid-template-columns:repeat(6,1fr);gap:14px;margin-top:34px}',
    '.stat{background:linear-gradient(180deg,rgba(22,33,63,.85),rgba(15,24,48,.85));border:1px solid var(--border);border-radius:14px;padding:16px 16px 14px}',
    '.stat-v{font:700 30px/1.1 var(--font);letter-spacing:-.02em}',
    '.stat-l{font-size:13px;font-weight:600;margin-top:6px}.stat-s{font-size:12px;color:var(--dim)}',
    '.overall{margin-top:18px}.overall-bar{height:8px;border-radius:99px;background:var(--panel2);overflow:hidden}',
    '.overall-bar span{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,var(--accent),var(--ok))}',
    '.overall-l{display:flex;justify-content:space-between;font:12px var(--mono);color:var(--dim);margin-top:6px}',
    '.cats{display:grid;grid-template-columns:repeat(2,1fr);gap:12px 36px}',
    '.cat-h{display:flex;align-items:center;gap:10px;margin-bottom:7px}.cat-i{width:22px;text-align:center}',
    '.cat-n{font-weight:600;font-size:14px}.cat-c{margin-left:auto;font:600 13px var(--mono)}.cat-c small{color:var(--dim);font-weight:400}',
    '.bar{display:flex;height:8px;border-radius:99px;background:var(--panel2);overflow:hidden}',
    '.bar-u{background:var(--c);box-shadow:0 0 12px var(--c)}.bar-p{background:repeating-linear-gradient(135deg,var(--c) 0 4px,transparent 4px 8px);opacity:.55}',
    '.tree-box{background:radial-gradient(circle at 50% 0,rgba(56,189,248,.06),transparent 70%),var(--bg2);border:1px solid var(--border);border-radius:16px;padding:14px;overflow-x:auto}',
    'svg.tree{display:block;width:100%;height:auto;font-family:var(--font)}',
    '.tree .tier{font:700 19px var(--mono);letter-spacing:.2em;fill:#4a5f94}',
    '.tree .e{fill:none;stroke:#2a3a66;stroke-width:2;opacity:.6}.tree .e-done{stroke:#22c55e;stroke-width:3;opacity:.85}.tree .e-prog{stroke:#f59e0b;stroke-width:3;stroke-dasharray:8 6;opacity:.9}',
    '.tree .nc{fill:#0f1830;stroke:#24345e;stroke-width:1.5}',
    '.tree .tt{font-size:16px;font-weight:650;fill:#e6ecff}.tree .sub{font-size:11px;letter-spacing:.08em;fill:#8a98c2}.tree .ic{font-size:22px}',
    '.tree .n-locked{opacity:.22}.tree .n-available{opacity:.5}',
    '.tree .n-unlocked .nc{fill:#0f2a24;stroke:#22c55e;stroke-width:2.5}.tree .n-prog .nc{fill:#2a2110;stroke:#f59e0b;stroke-width:2.5;stroke-dasharray:10 5}',
    '.tree .badge{fill:#22c55e}.tree .tick{fill:none;stroke:#04130c;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}.tree .badge-p{fill:#f59e0b}',
    '.legend{display:flex;flex-wrap:wrap;gap:18px;margin-top:12px;font-size:12px;color:var(--dim)}',
    '.legend span{display:inline-flex;align-items:center;gap:7px}.legend i{width:14px;height:10px;border-radius:3px;border:2px solid;display:inline-block}',
    '.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(340px,1fr));gap:18px}',
    '.card{position:relative;background:linear-gradient(180deg,rgba(22,33,63,.9),rgba(15,24,48,.92));border:1px solid var(--border);border-radius:16px;padding:20px 20px 18px;overflow:hidden;break-inside:avoid}',
    '.card:before{content:"";position:absolute;inset:0 0 auto 0;height:3px;background:linear-gradient(90deg,var(--c),transparent)}',
    '.card-h{display:flex;gap:14px;align-items:flex-start}',
    '.card-ic{flex:none;width:46px;height:46px;border-radius:12px;display:grid;place-items:center;font-size:24px;background:color-mix(in srgb,var(--c) 16%,transparent);border:1px solid color-mix(in srgb,var(--c) 40%,transparent)}',
    '.card-t{flex:1;min-width:0}.card h3{margin:0;font-size:17px;line-height:1.3}',
    '.card-m{display:flex;gap:8px;align-items:center;margin-top:5px;flex-wrap:wrap}',
    '.pill{white-space:nowrap;font-size:11px;font-weight:600;padding:2px 9px;border-radius:99px;color:var(--c);background:color-mix(in srgb,var(--c) 13%,transparent);border:1px solid color-mix(in srgb,var(--c) 35%,transparent)}',
    '.tier-l{font:11px var(--mono);color:var(--dim)}',
    '.state{display:inline-flex;align-items:center;gap:7px;margin-top:14px;font:600 11.5px var(--mono);padding:4px 10px;border-radius:8px;white-space:nowrap}.state:before{content:"";width:7px;height:7px;border-radius:50%;background:currentColor;box-shadow:0 0 8px currentColor}',
    '.st-un{color:#86efac;background:rgba(34,197,94,.12);border:1px solid rgba(34,197,94,.35)}.st-prog{color:#fcd34d;background:rgba(245,158,11,.12);border:1px solid rgba(245,158,11,.35)}',
    '.desc{margin:14px 0 0;color:#c9d3f2;font-size:14px}',
    '.k{font:600 10.5px var(--mono);letter-spacing:.14em;text-transform:uppercase;color:var(--dim)}',
    '.reqs{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:14px}.reqs .k{margin-right:4px}',
    '.req{font-size:12px;padding:2px 8px;border-radius:6px;background:var(--panel2);border:1px solid var(--border);color:var(--dim)}',
    '.req-unlocked{color:#bbf7d0;border-color:rgba(34,197,94,.35)}.req-prog{color:#fde68a;border-color:rgba(245,158,11,.35)}',
    '.logs{margin-top:16px;padding-top:14px;border-top:1px dashed var(--border)}',
    '.proof{margin-top:14px;padding:12px 14px;border-radius:10px;background:var(--panel2);border:1px solid var(--border)}',
    '.pv{margin-left:6px;padding:1px 8px;border-radius:999px;border:1px solid var(--border);color:var(--dim);letter-spacing:.06em}',
    '.pv-ok{color:#86efac;border-color:rgba(34,197,94,.45);background:rgba(34,197,94,.1)}',
    '.k2{display:block;font:600 10px var(--mono);letter-spacing:.12em;text-transform:uppercase;color:var(--dim);margin-bottom:2px}',
    '.crit{margin:10px 0 0;font-size:13px;color:#c9d3f2}',
    '.pchk{list-style:none;margin:10px 0 0;padding:0;display:flex;flex-wrap:wrap;gap:6px}',
    '.pchk li{font-size:12px;padding:2px 8px;border-radius:6px;border:1px solid var(--border);color:var(--dim)}',
    '.pchk li.ok{color:#bbf7d0;border-color:rgba(34,197,94,.35)}.pchk li.ok:before{content:"\\2714  "}.pchk li.no:before{content:"\\25CB  "}',
    '.refl{margin:10px 0 0;padding:0 0 0 12px;border-left:2px solid color-mix(in srgb,var(--c) 55%,transparent);font-size:13px;color:#c9d3f2;white-space:pre-wrap;overflow-wrap:anywhere}',
    '.logs ul{list-style:none;margin:10px 0 0;padding:0;display:grid;grid-template-columns:minmax(0,1fr);gap:12px}',
    '.log{min-width:0;padding-left:14px;border-left:2px solid color-mix(in srgb,var(--c) 55%,transparent)}',
    '.log-h{display:flex;gap:10px;align-items:baseline;flex-wrap:wrap}.log-h time{font:12px var(--mono);color:var(--dim)}.log-h strong{font-size:14px}',
    '.log-b{margin:4px 0 0;font-size:13.5px;color:#c9d3f2;white-space:pre-wrap;overflow-wrap:anywhere}',
    '.links{display:flex;flex-wrap:wrap;gap:6px 14px;margin-top:6px;font-size:12.5px}.nolink{color:var(--dim);overflow-wrap:anywhere}',
    '.links a{display:inline-flex;gap:5px;align-items:baseline;max-width:100%;min-width:0}.links .la{flex:none}.links .lt{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}',
    '.shots{display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:8px;margin-top:10px}',
    '.shot{margin:0;aspect-ratio:4/3;border-radius:10px;overflow:hidden;border:1px solid var(--border);background:var(--bg2)}',
    '.shot img{display:block;width:100%;height:100%;object-fit:cover}',
    '.empty{color:var(--dim);font-style:italic;padding:22px;border:1px dashed var(--border);border-radius:14px;text-align:center;margin:0}',
    '.tl-m h3{font:600 13px var(--mono);letter-spacing:.14em;text-transform:uppercase;color:var(--accent);margin:26px 0 12px}',
    '.tl-m:first-child h3{margin-top:0}',
    '.tl{position:relative;max-width:900px;padding-left:28px}.tl:before{content:"";position:absolute;left:5px;top:8px;bottom:8px;width:2px;background:linear-gradient(var(--accent),var(--border) 30%,var(--border) 80%,transparent)}',
    '.tl ol{list-style:none;margin:0;padding:0}',
    '.tl-i{position:relative;display:grid;grid-template-columns:120px minmax(0,1fr);gap:16px;padding:8px 0 12px;break-inside:avoid}',
    '.tl-i:before{content:"";position:absolute;left:-28px;top:13px;width:12px;height:12px;border-radius:50%;background:var(--bg);border:2px solid var(--c)}',
    '.tl-un:before{background:var(--c);box-shadow:0 0 10px var(--c)}',
    '.tl-i time{font:12px var(--mono);color:var(--dim);padding-top:3px}',
    '.tl-t{font-weight:600}.tl-t a{color:var(--text)}.tl-n{font-size:12.5px;color:var(--dim)}',
    '.tl-i:not(.tl-un) .tl-c{background:linear-gradient(180deg,rgba(22,33,63,.7),rgba(15,24,48,.7));border:1px solid var(--border);border-left:3px solid var(--c);border-radius:12px;padding:10px 16px 12px}',
    '.tl-un .tl-c{padding:2px 0}',
    '.toc{display:flex;flex-wrap:wrap;gap:8px;margin-top:26px}',
    '.toc a{display:inline-flex;align-items:center;gap:8px;padding:6px 12px;border:1px solid var(--border);border-radius:99px;background:rgba(15,24,48,.6);color:var(--text);font-size:13px;font-weight:500;transition:border-color .15s,background .15s}',
    '.toc a:hover{text-decoration:none;border-color:var(--accent);background:rgba(56,189,248,.08)}.toc span{font:600 11px var(--mono);color:var(--accent)}',
    'section.sec{scroll-margin-top:12px}',
    '.tl-b{margin:4px 0 0;font-size:13.5px;color:#c9d3f2;white-space:pre-wrap;overflow-wrap:anywhere}',
    '.tl-badge{font:700 10px var(--mono);letter-spacing:.12em;text-transform:uppercase;color:#04130c;background:var(--ok);padding:2px 7px;border-radius:5px;margin-right:9px;vertical-align:2px}',
    'footer{margin-top:64px;padding:26px 0 40px;border-top:1px solid var(--border);color:var(--dim);font-size:12.5px;display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap}',
    '@media (max-width:980px){.stats{grid-template-columns:repeat(3,1fr)}svg.tree{min-width:860px}}',
    '@media (max-width:720px){.wrap{padding:0 18px}.hero{padding:48px 0 30px}.stats{grid-template-columns:repeat(2,1fr)}.stat{padding:14px}.stat-v{font-size:26px}.cats{grid-template-columns:1fr}.cards{grid-template-columns:minmax(0,1fr)}.card{padding:18px 16px 16px}.tl{padding-left:24px}.tl-i{grid-template-columns:minmax(0,1fr);gap:4px}.tl-i:before{left:-24px}.card-h{flex-wrap:wrap}.sec-h{flex-wrap:wrap;gap:6px 12px}.sec-h h2{font-size:21px}.toc a{font-size:12px;padding:5px 10px}.tree-box{padding:8px}}',
    '@media print{@page{margin:14mm}html,body{background:#fff!important;color:#111}body{font-size:11pt;background-image:none}',
    '*{-webkit-print-color-adjust:exact;print-color-adjust:exact}.toc{display:none}',
    'h1{color:#0b1530;background:none;-webkit-text-fill-color:#0b1530}.tagline,.gen,.stat-s,.k,.tier-l,.log-h time,.tl-i time,.tl-n,footer,.overall-l{color:#555}.gen b{color:#111}',
    '.hero{padding:0 0 20px}.wrap{max-width:none;padding:0}section.sec{padding:24px 0 0}.stats{grid-template-columns:repeat(6,1fr);gap:8px}',
    '.stat,.card{background:#fff;border-color:#d4d9e6;box-shadow:none}.desc,.log-b,.tl-b{color:#222}.req{background:#f3f5fa;border-color:#d4d9e6;color:#333}',
    '.bar,.overall-bar{background:#e6e9f2}.bar-u{box-shadow:none}.tree-box{background:#0c1324;overflow:visible;break-inside:avoid}svg.tree{min-width:0}',
    '.cards{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.tl:before{background:#d4d9e6}.tl-i:before{background:#fff}.tl-un:before{box-shadow:none;background:var(--c)}.tl-t a,.sec-h h2{color:#111}a{color:#0369a1}',
    '.st-un{color:#15803d}.st-prog{color:#b45309}.req-unlocked{color:#15803d}.req-prog{color:#b45309}.sec-h{break-after:avoid}',
    '.tl-i:not(.tl-un) .tl-c{background:#fff;border-top-color:#d4d9e6;border-right-color:#d4d9e6;border-bottom-color:#d4d9e6}.shot{border-color:#d4d9e6}.pill{color:#1e293b}.eyebrow,.sec-h .num,.tl-m h3{color:#0369a1}.cards,.tl-m{break-inside:auto}}'
  ].join('\n');

  /* ---------------- public ---------------- */
  function exportHTML() {
    var D = gather();
    var dateIso = today();
    var unlocked = D.nodes.filter(function (n) { return D.st[n.id] === 'unlocked'; }).sort(function (a, b) {
      var da = a.unlockedAt || '', db = b.unlockedAt || '';
      return (da < db ? 1 : da > db ? -1 : 0) || String(a.title).localeCompare(String(b.title));
    });
    var inprog = D.nodes.filter(function (n) { return D.st[n.id] === 'in-progress'; }).sort(function (a, b) {
      return String(a.title).localeCompare(String(b.title));
    });
    var totalLogs = D.nodes.reduce(function (s, n) { return s + ((n.log && n.log.length) || 0); }, 0);

    var SECTIONS = [['disciplines', 'Disciplines'], ['tree', 'Tech tree'], ['unlocked', 'Unlocked'], ['in-progress', 'In progress'], ['timeline', 'Timeline']];
    function sec(num, title, count, body) {
      var id = SECTIONS[parseInt(num, 10) - 1][0];
      return '<section class="sec" id="' + id + '"><div class="wrap"><div class="sec-h"><span class="num">' + num + '</span><h2>' + esc(title) + '</h2>' +
        (count != null ? '<span class="cnt">' + esc(count) + '</span>' : '') + '</div>' + body + '</div></section>';
    }
    var nav = '<nav class="toc" aria-label="Sections">' + SECTIONS.map(function (s, i) {
      return '<a href="#' + s[0] + '"><span>0' + (i + 1) + '</span>' + esc(s[1]) + '</a>';
    }).join('') + '</nav>';

    var legend = '<div class="legend">' +
      '<span><i style="border-color:#22c55e;background:#0f2a24"></i>Unlocked</span>' +
      '<span><i style="border-color:#f59e0b;border-style:dashed;background:#2a2110"></i>In progress</span>' +
      '<span><i style="border-color:#24345e;background:#0f1830;opacity:.6"></i>Available</span>' +
      '<span><i style="border-color:#24345e;background:#0f1830;opacity:.25"></i>Locked</span></div>';

    return '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n' +
      '<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
      '<meta name="generator" content="Petro Space Program">\n' +
      '<meta name="color-scheme" content="dark light">\n' +
      '<title>' + esc(D.title) + ' \u2014 Engineering Portfolio</title>\n' +
      '<meta name="description" content="' + esc(D.title + ' \u2014 ' + TAGLINE) + '">\n' +
      '<style>\n' + CSS + '\n</style>\n</head>\n<body>\n' +
      '<header class="hero"><div class="wrap">' +
      '<div class="eyebrow">Tech tree \u00b7 Engineering log</div>' +
      '<h1>' + esc(D.title) + '</h1>' +
      '<p class="tagline">' + esc(TAGLINE) + '</p>' +
      '<div class="gen"><span>Generated <b>' + esc(fmtDate(dateIso)) + '</b></span><span><b>' + D.nodes.length + '</b> technologies tracked</span><span><b>' + totalLogs + '</b> log entries</span></div>' + nav +
      statsBlock(D) + '</div></header>\n' +
      '<main>\n' +
      sec('01', 'Discipline progress', null, categoryBlock(D)) +
      sec('02', 'Technology tree', null, '<div class="tree-box">' + treeSVG(D) + '</div>' + legend) +
      sec('03', 'Unlocked technologies', unlocked.length + ' unlocked', cardsBlock(unlocked, D, 'No technologies unlocked yet \u2014 the journey starts here.')) +
      sec('04', 'In progress', inprog.length + ' active', cardsBlock(inprog, D, 'Nothing in progress right now.')) +
      sec('05', 'Timeline', null, timelineBlock(D)) +
      '\n</main>\n<footer class="wrap"><span>' + esc(D.title) + ' \u00b7 ' + esc(TAGLINE) + '</span>' +
      '<span>Generated ' + esc(fmtDate(dateIso)) + ' with Petro Space Program</span></footer>\n</body>\n</html>\n';
  }

  function filename() { return 'petro-space-program-portfolio-' + today() + '.html'; }

  /** Promise<string>: exportHTML() with attachment thumbnails embedded as data URLs. */
  function exportHTMLAsync() {
    var A = PSP.attachments;
    if (!A || typeof A.getDataURL !== 'function') return Promise.resolve(exportHTML());
    var ids = [];
    var nodes = (PSP.store && typeof PSP.store.getAll === 'function') ? PSP.store.getAll() : [];
    nodes.forEach(function (n) {
      if (n.status !== 'unlocked' && n.status !== 'in-progress') return;
      (n.log || []).forEach(function (e) {
        (e.attachments || []).forEach(function (a) { if (a && a.id && ids.indexOf(a.id) < 0) ids.push(a.id); });
      });
    });
    var map = {};
    return Promise.all(ids.map(function (id) {
      return Promise.resolve().then(function () { return A.getDataURL(id, true); })
        .then(function (u) { if (typeof u === 'string') map[id] = u; }, function () { /* skip missing */ });
    })).then(function () {
      THUMBS = map;
      try { return exportHTML(); } finally { THUMBS = null; }
    });
  }

  function download() {
    if (PSP.attachments) return exportHTMLAsync().then(function (html) { return saveHTML(html); });
    return saveHTML(exportHTML());
  }

  function saveHTML(html) {
    var name = filename(), mime = 'text/html;charset=utf-8';
    if (PSP.app && typeof PSP.app.download === 'function') {
      PSP.app.download(name, html, mime);
    } else {
      var url = URL.createObjectURL(new Blob([html], { type: mime }));
      var a = document.createElement('a');
      a.href = url; a.download = name; a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { a.remove(); URL.revokeObjectURL(url); }, 1500);
    }
    return name;
  }

  /** Opens the portfolio in a new window/tab (extra, optional). */
  function preview() {
    var url = URL.createObjectURL(new Blob([exportHTML()], { type: 'text/html;charset=utf-8' }));
    var w = window.open(url, '_blank');
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
    return !!w;
  }

  function init() {
    if (inited || !PSP.bus) return;
    inited = true;
    PSP.bus.on('portfolio:export', function () {
      function fail(err) {
        console.error('[PSP.portfolio] export failed:', err);
        if (util().toast) util().toast('Portfolio export failed: ' + (err && err.message || err), 'error');
      }
      try {
        Promise.resolve(download()).then(function (name) {
          if (util().toast) util().toast('Portfolio exported \u2014 ' + name, 'success');
        }, fail);
      } catch (err) { fail(err); }
    });
  }

  PSP.portfolio = { init: init, exportHTML: exportHTML, exportHTMLAsync: exportHTMLAsync, download: download, preview: preview, filename: filename };
})(window.PSP);
