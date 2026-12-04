/* Petro Space Program — graph: layered DAG layout, SVG tech-tree rendering, pan/zoom, minimap. See SPEC.md. */
(function (PSP) {
  'use strict';

  /* ======================================================================
   * Constants
   * ==================================================================== */
  var NS = 'http://www.w3.org/2000/svg';
  var NODE_W = 232, NODE_H = 64, COL_GAP = 120, ROW_GAP = 22;
  var COL_STEP = NODE_W + COL_GAP, ROW_STEP = NODE_H + ROW_GAP;
  // MIN_K = wheel/button zoom floor; fit may go lower (down to ABS_MIN_K) so the whole tree fits on phones.
  // The effective zoom floor is min(MIN_K, k-that-fits-the-whole-tree), see floorK().
  var MIN_K = 0.2, ABS_MIN_K = 0.04, MAX_K = 2.5, DRAG_PX = 4, LONG_PRESS_MS = 450;
  var SWEEPS = 8;
  // edge routing: long edges run horizontally through free "gap rows" of the columns they cross
  var LANE = 5, GAP_MIN = 12, ROUTE_PAD = 6;
  // title line 1 must clear the status badge (top-right); line 2 and the subtitle sit below it
  var TEXT_X = 48, TITLE_MAX = NODE_W - TEXT_X - 32, TITLE2_MAX = NODE_W - TEXT_X - 14, SUB_MAX = NODE_W - TEXT_X - 14;
  var STATE_HEX = { locked: '#55618c', available: '#e6ecff', 'in-progress': '#f59e0b', unlocked: '#22c55e' };
  var STATE_VARS = { locked: '--state-locked', available: '--state-available', 'in-progress': '--state-progress', unlocked: '--state-unlocked' };
  var STATE_LABEL = { locked: 'Locked', available: 'Available', 'in-progress': 'In progress', unlocked: 'Unlocked' };

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function cmp(a, b) { return a < b ? -1 : a > b ? 1 : 0; }
  function lower(v) { return String(v == null ? '' : v).toLowerCase(); }

  /* ======================================================================
   * Layout (pure, DOM-free, deterministic)
   * ==================================================================== */

  /**
   * computeLayout(nodes, depthFn?) -> {ids, byId, preds, succs, depth, cols, maxDepth, auto, pos, manual, crossings}
   * pos/auto values are the TOP-LEFT corner of a node card in world coordinates.
   */
  function computeLayout(nodes, depthFn) {
    var byId = Object.create(null), preds = Object.create(null), succs = Object.create(null);
    var ids = [];
    (nodes || []).forEach(function (n) {
      if (n && n.id != null && !byId[n.id]) { byId[n.id] = n; ids.push(n.id); }
    });
    ids.forEach(function (id) { preds[id] = []; succs[id] = []; });
    ids.forEach(function (id) {
      (byId[id].requires || []).forEach(function (r) {
        if (r !== id && byId[r] && preds[id].indexOf(r) < 0) { preds[id].push(r); succs[r].push(id); }
      });
    });

    // --- depth / columns ---
    var memo = Object.create(null), visiting = Object.create(null);
    function localDepth(id) {
      if (memo[id] != null) return memo[id];
      if (visiting[id]) return 0; // cycle guard (store forbids cycles, but stay safe)
      visiting[id] = true;
      var d = 0;
      preds[id].forEach(function (p) { d = Math.max(d, localDepth(p) + 1); });
      visiting[id] = false;
      memo[id] = d;
      return d;
    }
    var depth = Object.create(null), maxDepth = 0;
    ids.forEach(function (id) {
      var d = NaN;
      if (typeof depthFn === 'function') { try { d = depthFn(id); } catch (e) { d = NaN; } }
      if (typeof d !== 'number' || !isFinite(d) || d < 0) d = localDepth(id);
      depth[id] = Math.floor(d);
      if (depth[id] > maxDepth) maxDepth = depth[id];
    });

    var cols = [];
    for (var c = 0; c <= maxDepth; c++) cols.push([]);
    ids.forEach(function (id) { cols[depth[id]].push(id); });

    // initial order: group by category, then title, then id
    var keys = Object.keys(PSP.CATEGORIES || {});
    function catRank(id) { var i = keys.indexOf(byId[id].category); return i < 0 ? keys.length : i; }
    cols.forEach(function (col) {
      col.sort(function (a, b) {
        return catRank(a) - catRank(b) || cmp(lower(byId[a].title), lower(byId[b].title)) || cmp(a, b);
      });
    });

    var idx = Object.create(null);
    function reindex(ci) {
      var col = cols[ci], half = (col.length - 1) / 2;
      for (var i = 0; i < col.length; i++) idx[col[i]] = i - half;
    }
    for (c = 0; c <= maxDepth; c++) reindex(c);

    // --- crossing reduction (barycenter sweeps, keep best) ---
    var groups = Object.create(null);
    ids.forEach(function (id) {
      preds[id].forEach(function (p) {
        var k = depth[p] + '>' + depth[id];
        (groups[k] = groups[k] || []).push([p, id]);
      });
    });
    var groupList = Object.keys(groups).sort().map(function (k) { return groups[k]; });
    function crossings() {
      var total = 0;
      for (var g = 0; g < groupList.length; g++) {
        var es = groupList[g];
        for (var i = 0; i < es.length; i++) {
          for (var j = i + 1; j < es.length; j++) {
            if ((idx[es[i][0]] - idx[es[j][0]]) * (idx[es[i][1]] - idx[es[j][1]]) < 0) total++;
          }
        }
      }
      return total;
    }
    function sweep(ci, nb) {
      var col = cols[ci];
      if (col.length < 2) return;
      var bary = Object.create(null);
      col.forEach(function (id) {
        var list = nb[id];
        if (!list.length) { bary[id] = idx[id]; return; }
        var s = 0;
        for (var i = 0; i < list.length; i++) s += idx[list[i]];
        bary[id] = s / list.length;
      });
      col.sort(function (a, b) { return (bary[a] - bary[b]) || (idx[a] - idx[b]); });
      reindex(ci);
    }
    function snapshot() { return cols.map(function (col) { return col.slice(); }); }

    var best = crossings(), bestCols = snapshot();
    for (var it = 0; it < SWEEPS && best > 0; it++) {
      for (c = 1; c <= maxDepth; c++) sweep(c, preds);
      for (c = maxDepth - 1; c >= 0; c--) sweep(c, succs);
      var x = crossings();
      if (x < best) { best = x; bestCols = snapshot(); }
    }
    cols = bestCols;
    for (c = 0; c <= maxDepth; c++) reindex(c);

    // --- coordinate assignment: align with parents, keep order + min spacing ---
    var y = Object.create(null);
    function place(col, desired) {
      var n = col.length, A = new Array(n), B = new Array(n), i;
      if (!n) return;
      for (i = 0; i < n; i++) A[i] = i ? Math.max(desired[i], A[i - 1] + ROW_STEP) : desired[i];
      for (i = n - 1; i >= 0; i--) B[i] = i < n - 1 ? Math.min(desired[i], B[i + 1] - ROW_STEP) : desired[i];
      for (i = 0; i < n; i++) y[col[i]] = (A[i] + B[i]) / 2;
    }
    function meanY(list, fallback) {
      if (!list.length) return fallback;
      var s = 0;
      for (var i = 0; i < list.length; i++) s += y[list[i]];
      return s / list.length;
    }
    function forward() {
      for (var ci = 1; ci <= maxDepth; ci++) {
        place(cols[ci], cols[ci].map(function (id) { return meanY(preds[id], idx[id] * ROW_STEP); }));
      }
    }
    place(cols[0], cols[0].map(function (id) { return idx[id] * ROW_STEP; }));
    forward();
    if (maxDepth > 0) {
      place(cols[0], cols[0].map(function (id) { return meanY(succs[id], y[id]); }));
      forward();
    }

    var minY = Infinity, maxY = -Infinity;
    ids.forEach(function (id) { if (y[id] < minY) minY = y[id]; if (y[id] > maxY) maxY = y[id]; });
    var shift = ids.length ? (minY + maxY) / 2 : 0;

    var auto = Object.create(null), pos = Object.create(null), manual = Object.create(null);
    ids.forEach(function (id) {
      var a = { x: depth[id] * COL_STEP, y: Math.round(y[id] - shift) };
      auto[id] = a;
      var p = byId[id].pos;
      if (p && typeof p === 'object' && isFinite(+p.x) && isFinite(+p.y) && p.x !== null && p.y !== null) {
        manual[id] = true;
        pos[id] = { x: +p.x, y: +p.y };
      } else {
        pos[id] = { x: a.x, y: a.y };
      }
    });

    return {
      ids: ids, byId: byId, preds: preds, succs: succs, depth: depth, cols: cols,
      maxDepth: maxDepth, auto: auto, pos: pos, manual: manual, crossings: best
    };
  }

  /* ======================================================================
   * Module state
   * ==================================================================== */
  var S = {
    inited: false,
    svg: null, wrap: null, viewport: null, gTiers: null, gEdges: null, gNodes: null,
    gridPattern: null, starPattern: null, gridRect: null,
    t: { x: 0, y: 0, k: 1 },
    layout: null, nodeMap: Object.create(null), states: Object.create(null),
    livePos: Object.create(null),
    nodeEls: Object.create(null), edgeEls: [], edgesByNode: Object.create(null),
    selectedId: null, hoverId: null, filter: null, matches: null,
    firstRender: true, needFit: false, interacted: false,
    anim: 0, posAnim: 0, pulseTimer: 0,
    pointers: new Map(), gesture: null,
    mm: { root: null, canvas: null, ctx: null, map: null, dragging: false, raf: 0 },
    measureCtx: null, measureCache: new Map(), fontKey: '',
    reduced: false,
    fitK: MIN_K,                       // zoom that fits the whole tree in the current view (drives floorK)
    hl: null,                          // current hover highlight: {nodes:{id:cls[]}, edges:[rec]}
    focusId: null, focusSet: null, preFocusT: null, focusBtn: null, focusChip: null,
    route: null,                       // routing context (column obstacles + lane counters)
    structKey: '', layoutCache: null, cardSigs: Object.create(null),
    lodLevel: -1,                      // current LOD threshold band (classes on .g-viewport)
    rovingId: null, lastFocusId: null, // roving tabindex: the one card with tabindex=0
    perf: { fullRenders: 0, patches: 0, layoutRuns: 0, layoutHits: 0, lastPatch: null }
  };

  function floorK() { return Math.max(ABS_MIN_K, Math.min(MIN_K, S.fitK || MIN_K)); }

  /* ======================================================================
   * DOM helpers
   * ==================================================================== */
  function svgEl(tag, attrs, parent) {
    var el = document.createElementNS(NS, tag);
    if (attrs) {
      for (var k in attrs) {
        if (!Object.prototype.hasOwnProperty.call(attrs, k)) continue;
        var v = attrs[k];
        if (v == null || v === false) continue;
        if (k === 'class') el.setAttribute('class', v);
        else if (k === 'text') el.textContent = v;
        else el.setAttribute(k, String(v));
      }
    }
    if (parent) parent.appendChild(el);
    return el;
  }
  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); }
  function toggle(el, cls, on) { if (el) el.classList.toggle(cls, !!on); }
  function viewSize() {
    return { w: S.wrap ? S.wrap.clientWidth : 0, h: S.wrap ? S.wrap.clientHeight : 0 };
  }
  function cssVar(name, fallback) {
    try {
      var v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
      return v || fallback;
    } catch (e) { return fallback; }
  }
  function prefersReduced() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  /** Visible graph area, excluding an overlaying side panel (aside#panel.open, position fixed/absolute). */
  function visibleRect() {
    var sz = viewSize(), w = sz.w, h = sz.h;
    var panel = document.getElementById('panel');
    if (panel && panel.classList.contains('open')) {
      var cs = getComputedStyle(panel);
      if (cs.position === 'fixed' || cs.position === 'absolute') {
        var pw = panel.offsetWidth;
        if (pw > 0 && pw < w * 0.75) w -= pw;
      }
    }
    return { w: w, h: h, cx: w / 2, cy: h / 2 };
  }

  /* ======================================================================
   * Text measuring / truncation (canvas-based: fast, no SVG reflow)
   * ==================================================================== */
  function fontFor(cls, fallback) {
    var probe = svgEl('text', { class: cls, x: -9999, y: -9999, text: 'M' }, S.svg);
    var font = fallback;
    try {
      var cs = getComputedStyle(probe);
      if (cs.fontFamily) font = (cs.fontStyle || 'normal') + ' ' + (cs.fontWeight || '400') + ' ' + (cs.fontSize || '13px') + ' ' + cs.fontFamily;
    } catch (e) { /* keep fallback */ }
    S.svg.removeChild(probe);
    return font;
  }
  function makeTruncator() {
    if (!S.measureCtx) {
      var c = document.createElement('canvas');
      S.measureCtx = c.getContext('2d');
    }
    var fonts = {
      title: fontFor('g-title', '600 13px system-ui, sans-serif'),
      sub: fontFor('g-sub', '400 10.5px monospace')
    };
    var key = fonts.title + '|' + fonts.sub;
    if (key !== S.fontKey) { S.fontKey = key; S.measureCache.clear(); }
    var ctx = S.measureCtx;
    function width(str, kind) {
      if (ctx) { ctx.font = fonts[kind]; return ctx.measureText(str).width; }
      return str.length * (kind === 'title' ? 7.2 : 6.4);
    }
    function trunc(str, kind, maxW) {
      str = String(str == null ? '' : str);
      var ck = kind + '|' + maxW + '|' + str;
      if (S.measureCache.has(ck)) return S.measureCache.get(ck);
      var out = str;
      if (width(str, kind) > maxW) {
        var lo = 0, hi = str.length;
        while (lo < hi) {
          var mid = (lo + hi + 1) >> 1;
          if (width(str.slice(0, mid).trimEnd() + '…', kind) <= maxW) lo = mid; else hi = mid - 1;
        }
        out = str.slice(0, lo).trimEnd() + '…';
      }
      S.measureCache.set(ck, out);
      return out;
    }
    /** Word-wrap a title onto at most two lines: [line1] or [line1, line2] (line2 ellipsized). */
    function wrap(str, max1, max2) {
      str = String(str == null ? '' : str).replace(/\s+/g, ' ').trim();
      var ck = 'wrap|' + max1 + '|' + max2 + '|' + str;
      if (S.measureCache.has(ck)) return S.measureCache.get(ck);
      var out;
      if (width(str, 'title') <= max1) out = [str];
      else {
        var words = str.split(' '), line = '', i = 0;
        while (i < words.length) {
          var next = line ? line + ' ' + words[i] : words[i];
          if (width(next, 'title') > max1) break;
          line = next; i++;
        }
        if (!line) {
          // first word alone is too long: hard-break it by characters
          var w = words[0], lo = 1, hi = w.length;
          while (lo < hi) { var mid = (lo + hi + 1) >> 1; if (width(w.slice(0, mid) + '-', 'title') <= max1) lo = mid; else hi = mid - 1; }
          line = w.slice(0, lo) + '-';
          words[0] = w.slice(lo);
          i = 0;
        }
        var rest = words.slice(i).join(' ');
        out = rest ? [line, trunc(rest, 'title', max2)] : [line];
      }
      S.measureCache.set(ck, out);
      return out;
    }
    trunc.wrap = wrap;
    return trunc;
  }

  /* ======================================================================
   * SVG scaffold (defs, background, viewport)
   * ==================================================================== */
  function buildScaffold() {
    var svg = S.svg;
    clear(svg);
    svg.setAttribute('class', 'g-svg');
    svg.setAttribute('tabindex', '-1');

    var defs = svgEl('defs', null, svg);

    // starfield (parallax, unscaled) — deterministic pseudo-random stars
    var stars = svgEl('pattern', { id: 'g-stars', width: 420, height: 420, patternUnits: 'userSpaceOnUse' }, defs);
    var seed = 1337;
    function rnd() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
    for (var i = 0; i < 46; i++) {
      var r = rnd();
      svgEl('circle', {
        cx: (rnd() * 420).toFixed(1), cy: (rnd() * 420).toFixed(1),
        r: (r > 0.92 ? 1.4 : r > 0.6 ? 0.9 : 0.55).toFixed(2),
        class: 'g-star', 'fill-opacity': (0.25 + rnd() * 0.55).toFixed(2)
      }, stars);
    }
    S.starPattern = stars;

    // engineering grid (scales with zoom)
    var grid = svgEl('pattern', { id: 'g-grid', width: 200, height: 200, patternUnits: 'userSpaceOnUse' }, defs);
    var minor = '';
    for (var g = 40; g < 200; g += 40) minor += 'M' + g + ' 0V200M0 ' + g + 'H200';
    svgEl('path', { d: minor, class: 'g-grid-minor' }, grid);
    svgEl('path', { d: 'M200 0H0V200', class: 'g-grid-major' }, grid);
    S.gridPattern = grid;

    // glow filters
    function glow(id, color, std, opacity) {
      var f = svgEl('filter', { id: id, x: '-30%', y: '-60%', width: '160%', height: '220%', 'color-interpolation-filters': 'sRGB' }, defs);
      svgEl('feFlood', { 'flood-color': color, 'flood-opacity': opacity, result: 'c' }, f);
      svgEl('feComposite', { in: 'c', in2: 'SourceAlpha', operator: 'in', result: 's' }, f);
      svgEl('feGaussianBlur', { in: 's', stdDeviation: std, result: 'b' }, f);
      var m = svgEl('feMerge', null, f);
      svgEl('feMergeNode', { in: 'b' }, m);
      svgEl('feMergeNode', { in: 'SourceGraphic' }, m);
    }
    glow('g-f-unlocked', cssVar('--state-unlocked', '#22c55e'), 6, 0.55);
    glow('g-f-progress', cssVar('--state-progress', '#f59e0b'), 5, 0.4);
    glow('g-f-available', cssVar('--state-available', '#e6ecff'), 4, 0.18);
    glow('g-f-selected', cssVar('--accent', '#38bdf8'), 5, 0.75);

    // card clip (userSpaceOnUse = each node group's local coordinates)
    var clip = svgEl('clipPath', { id: 'g-card-clip' }, defs);
    svgEl('rect', { x: 0, y: 0, width: NODE_W, height: NODE_H, rx: 10, ry: 10 }, clip);

    // per-category tint gradients
    Object.keys(PSP.CATEGORIES || {}).forEach(function (key) {
      var cat = PSP.CATEGORIES[key];
      var lg = svgEl('linearGradient', { id: 'g-tint-' + key, x1: 0, y1: 0, x2: 1, y2: 0 }, defs);
      svgEl('stop', { offset: '0%', 'stop-color': cat.hex, 'stop-opacity': 0.2 }, lg);
      svgEl('stop', { offset: '55%', 'stop-color': cat.hex, 'stop-opacity': 0.03 }, lg);
      svgEl('stop', { offset: '100%', 'stop-color': cat.hex, 'stop-opacity': 0 }, lg);
    });

    svgEl('rect', { class: 'g-bg-stars', x: 0, y: 0, width: '100%', height: '100%', fill: 'url(#g-stars)' }, svg);
    S.gridRect = svgEl('rect', { class: 'g-bg-grid', x: 0, y: 0, width: '100%', height: '100%', fill: 'url(#g-grid)' }, svg);

    S.viewport = svgEl('g', { class: 'g-viewport' }, svg);
    S.lodLevel = -1;
    S.gTiers = svgEl('g', { class: 'g-tiers' }, S.viewport);
    S.gEdges = svgEl('g', { class: 'g-edges' }, S.viewport);
    S.gNodes = svgEl('g', { class: 'g-nodes' }, S.viewport);
    S.emptyMsg = svgEl('text', { class: 'g-empty', x: '50%', y: '50%', 'text-anchor': 'middle', text: 'No techs yet — add one with “＋ New Tech”.' }, svg);
    S.emptyMsg.style.display = 'none';
  }

  /* ======================================================================
   * Transform
   * ==================================================================== */
  /** rAF-throttled applyTransform for high-frequency input (wheel / pan / pinch): many events, one write per frame. */
  function scheduleTransform() {
    if (S.tRaf) return;
    S.tRaf = requestAnimationFrame(function () { S.tRaf = 0; applyTransform(); });
  }

  function applyTransform() {
    var t = S.t;
    if (S.tRaf) { cancelAnimationFrame(S.tRaf); S.tRaf = 0; }
    if (!S.viewport) return;
    S.viewport.setAttribute('transform', 'translate(' + t.x.toFixed(2) + ' ' + t.y.toFixed(2) + ') scale(' + t.k.toFixed(4) + ')');
    S.gridPattern.setAttribute('patternTransform', 'translate(' + t.x.toFixed(2) + ' ' + t.y.toFixed(2) + ') scale(' + t.k.toFixed(4) + ')');
    S.starPattern.setAttribute('patternTransform', 'translate(' + (t.x * 0.35).toFixed(2) + ' ' + (t.y * 0.35).toFixed(2) + ')');
    var gop = clamp((t.k - 0.1) / 0.6, 0.25, 1).toFixed(2);
    if (gop !== S.gridOp) { S.gridOp = gop; S.gridRect.setAttribute('opacity', gop); }
    // level of detail: full cards >= .5; simplified (big one-line short title) below; icon pills below .17.
    // LOD classes live on the root <g class="g-viewport"> and are only touched when a threshold is
    // crossed: cards are never re-rendered per zoom step (CSS shows/hides the LOD elements).
    var lvl = t.k < 0.17 ? 3 : t.k < 0.45 ? 2 : t.k < 0.5 ? 1 : 0;
    if (lvl !== S.lodLevel) {
      S.lodLevel = lvl;
      var vc = S.viewport.classList;
      vc.toggle('g-far', lvl >= 2);
      vc.toggle('g-lod', lvl === 1 || lvl === 2);
      vc.toggle('g-vfar', lvl === 3);
    }
    // while the scale is changing, drop glow filters (re-rasterising blurred cards each frame is the
    // dominant zoom cost with many nodes); restore shortly after the zoom settles.
    if (S.lastK !== t.k) {
      if (S.lastK != null) {
        if (!S.zoomingT) S.viewport.classList.add('g-zooming');
        else clearTimeout(S.zoomingT);
        S.zoomingT = setTimeout(function () { S.zoomingT = 0; if (S.viewport) S.viewport.classList.remove('g-zooming'); }, 180);
      }
      S.lastK = t.k;
    }
    scheduleMinimap();
  }

  function stopAnim() {
    if (S.anim) { cancelAnimationFrame(S.anim); S.anim = 0; }
  }

  /** Animate the view to target transform by interpolating the visible-center world point and log-zoom. */
  function animateTo(target, ms) {
    stopAnim();
    target = { x: target.x, y: target.y, k: clamp(target.k, ABS_MIN_K, MAX_K) };
    if (!ms || prefersReduced()) { S.t = target; applyTransform(); return; }
    var from = { x: S.t.x, y: S.t.y, k: S.t.k };
    var sz = viewSize(), cx = sz.w / 2, cy = sz.h / 2;
    var c0 = { x: (cx - from.x) / from.k, y: (cy - from.y) / from.k };
    var c1 = { x: (cx - target.x) / target.k, y: (cy - target.y) / target.k };
    var lk0 = Math.log(from.k), lk1 = Math.log(target.k);
    var start = performance.now();
    function frame(now) {
      var p = clamp((now - start) / ms, 0, 1);
      var e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      var k = Math.exp(lk0 + (lk1 - lk0) * e);
      var wx = c0.x + (c1.x - c0.x) * e, wy = c0.y + (c1.y - c0.y) * e;
      S.t = p >= 1 ? target : { x: cx - wx * k, y: cy - wy * k, k: k };
      applyTransform();
      S.anim = p < 1 ? requestAnimationFrame(frame) : 0;
    }
    S.anim = requestAnimationFrame(frame);
  }

  function zoomAt(px, py, k, animMs) {
    // never let a zoom *in* from below the floor snap further out, and never zoom out past the floor
    k = clamp(k, Math.min(floorK(), S.t.k), MAX_K);
    var wx = (px - S.t.x) / S.t.k, wy = (py - S.t.y) / S.t.k;
    var target = { x: px - wx * k, y: py - wy * k, k: k };
    if (animMs) animateTo(target, animMs); else { stopAnim(); S.t = target; scheduleTransform(); }
  }

  /** World-space bounds of the given node ids (default: all), including the tier header band. */
  function contentBounds(ids) {
    var all = !ids;
    ids = ids || (S.layout ? S.layout.ids : []);
    if (!ids.length) return null;
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    ids.forEach(function (id) {
      var p = S.livePos[id];
      if (!p) return;
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x + NODE_W > maxX) maxX = p.x + NODE_W;
      if (p.y + NODE_H > maxY) maxY = p.y + NODE_H;
    });
    if (!isFinite(minX)) return null;
    if (all && S.tierTop != null && S.tierTop < minY) minY = S.tierTop;
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
  }

  /** Overlays inside #graph-wrap that cover the canvas (legend when expanded, minimap), wrap-relative. */
  function overlayRects() {
    var out = [];
    if (!S.wrap) return out;
    var wr = S.wrap.getBoundingClientRect();
    function add(el) {
      if (!el || el.hidden) return;
      var r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) return;
      var cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return;
      out.push({ l: r.left - wr.left, t: r.top - wr.top, r: r.right - wr.left, b: r.bottom - wr.top });
    }
    var lg = document.getElementById('legend');
    if (lg && !lg.classList.contains('collapsed')) add(lg);
    if (S.mm.root) add(S.mm.root);
    return out;
  }

  /**
   * Best transform fitting world box b into the visible area while dodging corner overlays: each overlay
   * either trims the area horizontally (from its side) or vertically; every combination is tried and the
   * one giving the largest zoom wins. Returns {x,y,k} (k NOT clamped to the wheel floor).
   */
  function fitTransform(b, maxK) {
    var vis = visibleRect();
    var base = { l: 0, t: 0, r: vis.w, b: vis.h };
    var obs = overlayRects().filter(function (o) {
      return o.r > base.l && o.l < base.r && o.b > base.t && o.t < base.b &&
        (o.r - o.l) < vis.w * 0.6 && (o.b - o.t) < vis.h * 0.85;
    });
    var best = null, combos = 1 << obs.length;
    for (var m = 0; m < combos; m++) {
      var a = { l: base.l, t: base.t, r: base.r, b: base.b };
      for (var i = 0; i < obs.length; i++) {
        var o = obs[i];
        if (m & (1 << i)) { // trim vertically
          if ((o.t + o.b) / 2 > (base.t + base.b) / 2) a.b = Math.min(a.b, o.t); else a.t = Math.max(a.t, o.b);
        } else {            // trim horizontally
          if ((o.l + o.r) / 2 < (base.l + base.r) / 2) a.l = Math.max(a.l, o.r); else a.r = Math.min(a.r, o.l);
        }
      }
      var w = a.r - a.l, h = a.b - a.t;
      if (w < 40 || h < 40) continue;
      var pad = clamp(Math.min(w, h) * 0.06, 12, 48);
      var k = Math.min((w - pad * 2) / Math.max(b.w, 1), (h - pad * 2) / Math.max(b.h, 1));
      if (!best || k > best.k + 1e-6) best = { k: k, a: a };
    }
    if (!best) {
      var p0 = clamp(Math.min(vis.w, vis.h) * 0.06, 8, 48);
      best = { k: Math.min((vis.w - p0 * 2) / Math.max(b.w, 1), (vis.h - p0 * 2) / Math.max(b.h, 1)), a: base };
    }
    var kk = clamp(best.k, ABS_MIN_K, maxK || 1.15);
    var cx = (best.a.l + best.a.r) / 2, cy = (best.a.t + best.a.b) / 2;
    return { x: cx - (b.x + b.w / 2) * kk, y: cy - (b.y + b.h / 2) * kk, k: kk };
  }

  /** Recompute the whole-tree fit zoom (used as the dynamic zoom floor). */
  function updateFitK() {
    var vis = visibleRect();
    if (vis.w < 10 || vis.h < 10) return;
    var b = contentBounds();
    S.fitK = b ? fitTransform(b).k : MIN_K;
  }

  function fit(animate) {
    if (!S.inited) return;
    var vis = visibleRect();
    if (vis.w < 10 || vis.h < 10) { S.needFit = true; return; }
    S.needFit = false;
    updateFitK();
    var b = S.focusId && S.focusSet ? contentBounds(Object.keys(S.focusSet)) : contentBounds(), target;
    if (!b) {
      target = { x: vis.cx, y: vis.cy, k: 1 };
    } else {
      target = fitTransform(b, S.focusId ? 1 : 1.15);
    }
    animateTo(target, animate === false ? 0 : 450);
    S.interacted = false;
  }

  /* ======================================================================
   * Rendering
   * ==================================================================== */
  function edgePath(a, b, rec) {
    var x1 = a.x + NODE_W, y1 = a.y + NODE_H / 2, x2 = b.x, y2 = b.y + NODE_H / 2;
    var dx = x2 - x1;
    if (dx > COL_STEP && S.route) {
      var routed = routedPath(x1, y1, x2, y2, rec);
      if (routed) return routed;
    }
    var c = dx >= 0 ? Math.max(36, dx * 0.5) : Math.max(90, -dx * 0.5 + 60);
    return 'M' + x1.toFixed(1) + ',' + y1.toFixed(1) +
      ' C' + (x1 + c).toFixed(1) + ',' + y1.toFixed(1) +
      ' ' + (x2 - c).toFixed(1) + ',' + y2.toFixed(1) +
      ' ' + x2.toFixed(1) + ',' + y2.toFixed(1);
  }

  /* ---- edge routing: long edges thread through free gaps of the columns they cross ---- */

  /** Build per-column obstacle lists (column slot c spans x ∈ [c·COL_STEP, c·COL_STEP + NODE_W]). */
  function buildRouteCtx() {
    var L = S.layout;
    if (!L) { S.route = null; return; }
    var cols = Object.create(null);
    L.ids.forEach(function (id) {
      var p = S.livePos[id];
      if (!p) return;
      var c0 = Math.floor(p.x / COL_STEP);
      for (var c = c0; c <= c0 + 1; c++) {
        var sl = c * COL_STEP;
        if (p.x < sl + NODE_W - 1 && p.x + NODE_W > sl + 1) (cols[c] = cols[c] || []).push([p.y, p.y + NODE_H]);
      }
    });
    var gaps = Object.create(null);
    Object.keys(cols).forEach(function (c) {
      var iv = cols[c].sort(function (a, b) { return a[0] - b[0]; });
      var merged = [];
      iv.forEach(function (r) {
        var last = merged[merged.length - 1];
        if (last && r[0] <= last[1] + GAP_MIN) last[1] = Math.max(last[1], r[1]);
        else merged.push([r[0], r[1]]);
      });
      // free intervals: above the first block, between blocks, below the last block
      var g = [{ y0: -Infinity, y1: merged[0][0], kind: 'top' }];
      for (var i = 0; i < merged.length - 1; i++) g.push({ y0: merged[i][1], y1: merged[i + 1][0], kind: 'mid' });
      g.push({ y0: merged[merged.length - 1][1], y1: Infinity, kind: 'bot' });
      gaps[c] = g;
    });
    S.route = { gaps: gaps, lanes: Object.create(null) };
  }

  function laneOffset(n) { return n === 0 ? 0 : (n % 2 ? 1 : -1) * Math.ceil(n / 2); }

  /** Pick the y (with a lane offset when several edges share a gap) where an edge crosses column c. */
  function crossY(c, desired, rec) {
    var R = S.route, gaps = R.gaps[c];
    if (!gaps) return desired;
    var best = null, bestD = Infinity, gi;
    for (var i = 0; i < gaps.length; i++) {
      var g = gaps[i];
      var lo = g.y0 + ROUTE_PAD, hi = g.y1 - ROUTE_PAD;
      if (hi < lo) continue;
      if (desired >= lo && desired <= hi) return desired; // the straight course is already free
      var d = desired < lo ? lo - desired : desired - hi;
      if (d < bestD) { bestD = d; best = g; gi = i; }
    }
    if (!best) return desired;
    // lanes: reuse this edge's lane in this gap if known, else take the next free one
    var key = c + ':' + gi, lanes = rec ? (rec.lanes || (rec.lanes = Object.create(null))) : null, n;
    if (lanes && lanes[key] != null && !R.counting) n = lanes[key];
    else if (R.counting) { n = R.lanes[key] = (R.lanes[key] == null ? 0 : R.lanes[key] + 1); if (lanes) lanes[key] = n; }
    else n = 0;
    if (best.kind === 'top') return best.y1 - ROUTE_PAD - 8 - n * LANE * 1.6;
    if (best.kind === 'bot') return best.y0 + ROUTE_PAD + 8 + n * LANE * 1.6;
    var cap = Math.max(0, Math.floor((best.y1 - best.y0 - ROUTE_PAD * 2) / (2 * LANE)));
    var off = cap ? laneOffset(n % (2 * cap + 1)) * LANE : 0;
    return (best.y0 + best.y1) / 2 + off;
  }

  /** Smooth piecewise path: cubic hops between columns, straight runs through each crossed column. */
  function routedPath(x1, y1, x2, y2, rec) {
    var cFirst = Math.ceil((x1 + 20) / COL_STEP), cLast = Math.floor((x2 - 20 - NODE_W) / COL_STEP);
    if (cLast < cFirst) return null;
    var pts = [], px = x1, py = y1, any = false;
    for (var c = cFirst; c <= cLast; c++) {
      var sl = c * COL_STEP, sr = sl + NODE_W, mid = (sl + sr) / 2;
      var desired = py + (y2 - py) * ((mid - px) / Math.max(1, x2 - px));
      var y = crossY(c, desired, rec);
      if (y !== desired) any = true;
      pts.push([sl - 10, y], [sr + 10, y]);
      px = sr + 10; py = y;
    }
    if (!any) return null; // nothing in the way: keep the classic single curve
    var d = 'M' + x1.toFixed(1) + ',' + y1.toFixed(1);
    var cx = x1, cy = y1;
    function hop(nx, ny) {
      var h = Math.max(24, (nx - cx) * 0.5);
      d += ' C' + (cx + h).toFixed(1) + ',' + cy.toFixed(1) + ' ' + (nx - h).toFixed(1) + ',' + ny.toFixed(1) + ' ' + nx.toFixed(1) + ',' + ny.toFixed(1);
      cx = nx; cy = ny;
    }
    for (var i = 0; i < pts.length; i += 2) {
      hop(pts[i][0], pts[i][1]);
      d += ' L' + pts[i + 1][0].toFixed(1) + ',' + pts[i + 1][1].toFixed(1);
      cx = pts[i + 1][0]; cy = pts[i + 1][1];
    }
    hop(x2, y2);
    return d;
  }

  function stateOf(id) {
    try { return PSP.store.stateOf(id) || 'locked'; } catch (e) { return 'locked'; }
  }

  function buildBadge(state, parent) {
    var g = svgEl('g', { class: 'g-badge', transform: 'translate(' + (NODE_W - 18) + ' 18)' }, parent);
    if (state === 'locked') {
      svgEl('circle', { r: 9, class: 'g-badge-bg' }, g);
      svgEl('path', { d: 'M-3,-1.5 V-3.6 A3,3 0 0 1 3,-3.6 V-1.5', class: 'g-lock-shackle' }, g);
      svgEl('rect', { x: -4.6, y: -1.8, width: 9.2, height: 7, rx: 1.6, class: 'g-lock-body' }, g);
    } else if (state === 'unlocked') {
      svgEl('circle', { r: 9, class: 'g-badge-ok' }, g);
      svgEl('path', { d: 'M-4.2,0.2 L-1.2,3.2 L4.4,-3', class: 'g-check' }, g);
    } else if (state === 'in-progress') {
      svgEl('circle', { r: 7.5, class: 'g-ring-track' }, g);
      svgEl('circle', { r: 7.5, class: 'g-ring-arc g-spin', 'stroke-dasharray': '17 30' }, g);
      svgEl('circle', { r: 2.2, class: 'g-ring-dot' }, g);
    } else {
      svgEl('circle', { r: 7.5, class: 'g-avail-ring' }, g);
      svgEl('circle', { r: 2.8, class: 'g-avail-dot' }, g);
    }
    return g;
  }

  /** Classes on a node card that buildNode derives from data (everything else is transient UI state). */
  function isDataClass(c) { return c === 'g-node' || c === 'g-custom' || c === 'g-pinned' || c.indexOf('g-s-') === 0; }

  /**
   * Build a node card. With `g` (an existing card element) the card is rebuilt IN PLACE: the element (and so
   * keyboard focus, tabindex, transform, aria-pressed and transient classes like g-selected/g-hl/g-dim) is kept.
   */
  function buildNode(n, state, trunc, g) {
    var L = S.layout, cat = PSP.util.catOf(n);
    var predCount = L.preds[n.id].length, succCount = L.succs[n.id].length;
    var stateLabel = STATE_LABEL[state] || state;
    var cls = 'g-node g-s-' + state + (n.custom ? ' g-custom' : '') + (L.manual[n.id] ? ' g-pinned' : '');
    var label = (n.title || n.id) + ', ' + cat.label + ', ' + stateLabel;
    if (g) {
      var keep = Array.prototype.filter.call(g.classList, function (c) { return !isDataClass(c); });
      clear(g);
      g.setAttribute('class', cls + (keep.length ? ' ' + keep.join(' ') : ''));
      g.setAttribute('aria-label', label);
    } else {
      // roving tabindex: every card starts at -1; updateRoving() gives exactly one card tabindex=0
      g = svgEl('g', { class: cls, 'data-id': n.id, tabindex: -1, role: 'button', 'aria-label': label }, S.gNodes);
    }
    g.style.setProperty('--g-cat', cat.hex);

    var tip = String(n.title || n.id) + ' — ' + stateLabel + ' (' + cat.label + ')';
    if (n.description) tip += '\n' + n.description;
    if (predCount) {
      tip += '\nRequires: ' + L.preds[n.id].map(function (p) { return (L.byId[p] && L.byId[p].title) || p; }).join(' + ');
    }
    if (state === 'unlocked' && n.unlockedAt) tip += '\nUnlocked ' + PSP.util.formatDate(n.unlockedAt);
    svgEl('title', { text: tip }, g);

    svgEl('rect', { class: 'g-sel-ring', x: -5, y: -5, width: NODE_W + 10, height: NODE_H + 10, rx: 14, ry: 14, filter: 'url(#g-f-selected)' }, g);
    var cardFilter = state === 'unlocked' ? 'url(#g-f-unlocked)' : state === 'in-progress' ? 'url(#g-f-progress)' : state === 'available' ? 'url(#g-f-available)' : null;
    svgEl('rect', { class: 'g-card', x: 0, y: 0, width: NODE_W, height: NODE_H, rx: 10, ry: 10, filter: cardFilter }, g);

    var inner = svgEl('g', { class: 'g-inner' }, g);
    var clipped = svgEl('g', { 'clip-path': 'url(#g-card-clip)' }, inner);
    svgEl('rect', { class: 'g-tint', x: 0, y: 0, width: NODE_W, height: NODE_H, fill: 'url(#g-tint-' + cat.key + ')' }, clipped);
    svgEl('rect', { class: 'g-stripe', x: 0, y: 0, width: 6, height: NODE_H, fill: cat.hex }, clipped);
    if (state === 'in-progress') {
      svgEl('rect', { class: 'g-progress-bar', x: 6, y: NODE_H - 3, width: NODE_W - 6, height: 3 }, clipped);
    }

    svgEl('text', { class: 'g-icon', x: 27, y: NODE_H / 2 + 1, 'text-anchor': 'middle', 'dominant-baseline': 'central', text: n.icon || cat.icon }, inner);
    var lines = trunc.wrap(n.title || n.id, TITLE_MAX, TITLE2_MAX);
    if (lines.length === 1) {
      svgEl('text', { class: 'g-title', x: TEXT_X, y: 28, text: lines[0] }, inner);
    } else {
      var tt = svgEl('text', { class: 'g-title g-title-2', x: TEXT_X, y: 20 }, inner);
      svgEl('tspan', { x: TEXT_X, y: 20, text: lines[0] }, tt);
      svgEl('tspan', { x: TEXT_X, y: 35, text: lines[1] }, tt);
    }
    var subText = String(cat.label || '').split(' & ')[0] + ' · ' + stateLabel;
    svgEl('text', { class: 'g-sub' + (lines.length > 1 ? ' g-sub-2' : ''), x: TEXT_X, y: lines.length > 1 ? 51 : 46, text: trunc(subText, 'sub', SUB_MAX) }, inner);
    buildBadge(state, inner);

    if (succCount) svgEl('circle', { class: 'g-port g-port-out', cx: NODE_W, cy: NODE_H / 2, r: 3.5 }, g);
    if (predCount === 1) svgEl('circle', { class: 'g-port g-port-in', cx: 0, cy: NODE_H / 2, r: 3.5 }, g);
    if (predCount >= 2) {
      var combo = svgEl('g', { class: 'g-combo', transform: 'translate(0 ' + NODE_H / 2 + ')' }, g);
      svgEl('rect', { x: -15, y: -8, width: 30, height: 16, rx: 8, ry: 8 }, combo);
      svgEl('text', { x: 0, y: 0.5, 'text-anchor': 'middle', 'dominant-baseline': 'central', text: '⨯' + predCount }, combo);
    }
    // pin marker is always present; CSS shows it only on .g-pinned (toggled without re-render on drag)
    svgEl('circle', { class: 'g-pin', cx: NODE_W - 7, cy: NODE_H - 7, r: 2.2 }, g);
    // level-of-detail overlay (CSS shows it only when zoomed out): big one-line short title / big icon
    var lod = svgEl('g', { class: 'g-lod-g' }, g);
    svgEl('text', { class: 'g-lod-t', x: 16, y: NODE_H / 2 + 1, 'dominant-baseline': 'central', text: lodTitle(n.title || n.id) }, lod);
    svgEl('text', { class: 'g-lod-i', x: NODE_W / 2, y: NODE_H / 2 + 2, 'text-anchor': 'middle', 'dominant-baseline': 'central', text: n.icon || cat.icon }, lod);
    return g;
  }

  /** Short title for the zoomed-out LOD view: drop parentheticals, cut at a word boundary to fit one big line. */
  var LOD_FONT = '700 34px system-ui, -apple-system, "Segoe UI", sans-serif', LOD_MAX = NODE_W - 26;
  function lodTitle(str) {
    str = String(str).replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim() || String(str);
    var ck = 'lod|' + str;
    if (S.measureCache.has(ck)) return S.measureCache.get(ck);
    var ctx = S.measureCtx;
    function w(s) { if (ctx) { ctx.font = LOD_FONT; return ctx.measureText(s).width; } return s.length * 19; }
    var out = str;
    if (w(str) > LOD_MAX) {
      var words = str.split(' '), line = '';
      for (var i = 0; i < words.length; i++) {
        var next = line ? line + ' ' + words[i] : words[i];
        if (w(next + '…') > LOD_MAX) break;
        line = next;
      }
      if (!line || w(line) < LOD_MAX * 0.45) {
        var lo = 0, hi = str.length;
        while (lo < hi) { var mid = (lo + hi + 1) >> 1; if (w(str.slice(0, mid).trimEnd() + '…') <= LOD_MAX) lo = mid; else hi = mid - 1; }
        line = str.slice(0, lo).trimEnd();
      }
      out = line + '…';
    }
    S.measureCache.set(ck, out);
    return out;
  }

  var EDGE_DATA_CLS = { 'g-edge': 1, 'g-e-src-on': 1, 'g-e-done': 1, 'g-e-glow': 1, 'g-e-flow': 1 };

  function edgeSig(from, to) {
    var sFrom = S.states[from], sTo = S.states[to];
    var srcOn = sFrom === 'unlocked';
    var cls = 'g-edge';
    if (srcOn) cls += ' g-e-src-on';
    if (srcOn && sTo === 'unlocked') cls += ' g-e-done';
    if (sTo === 'available' || sTo === 'unlocked') cls += ' g-e-glow';
    if (sTo === 'in-progress') cls += ' g-e-flow';
    return { cls: cls, color: PSP.util.catOf(S.nodeMap[from]).hex, glow: cls.indexOf('g-e-glow') >= 0, flow: sTo === 'in-progress' };
  }

  function fillEdge(rec, sig) {
    var g = rec.g;
    clear(g);
    var paths = [];
    if (sig.glow) paths.push(svgEl('path', { class: 'g-edge-halo' }, g));
    paths.push(svgEl('path', { class: 'g-edge-line' }, g));
    if (sig.flow) paths.push(svgEl('path', { class: 'g-edge-flow' }, g));
    rec.paths = paths;
    rec.glow = sig.glow;
    rec.flow = sig.flow;
    rec.sig = sig.cls;
    rec.color = sig.color;
    g.style.setProperty('--g-edge-c', sig.color);
  }

  function buildEdge(from, to) {
    var sig = edgeSig(from, to);
    var g = svgEl('g', { class: sig.cls, 'data-from': from, 'data-to': to }, S.gEdges);
    var rec = { from: from, to: to, g: g, paths: null };
    fillEdge(rec, sig);
    S.edgeEls.push(rec);
    (S.edgesByNode[from] = S.edgesByNode[from] || []).push(rec);
    (S.edgesByNode[to] = S.edgesByNode[to] || []).push(rec);
    return rec;
  }

  /** Patch one edge after a state/category change: classes (keeping transient ones) and, if needed, its paths. */
  function patchEdge(rec) {
    var sig = edgeSig(rec.from, rec.to);
    if (sig.cls === rec.sig && sig.color === rec.color) return false;
    var keep = Array.prototype.filter.call(rec.g.classList, function (c) { return !EDGE_DATA_CLS[c]; });
    rec.g.setAttribute('class', sig.cls + (keep.length ? ' ' + keep.join(' ') : ''));
    var needPaths = sig.glow !== rec.glow || sig.flow !== rec.flow;
    if (needPaths) {
      fillEdge(rec, sig);
      if (rec.d) for (var i = 0; i < rec.paths.length; i++) rec.paths[i].setAttribute('d', rec.d);
    } else {
      rec.sig = sig.cls;
      if (sig.color !== rec.color) { rec.color = sig.color; rec.g.style.setProperty('--g-edge-c', sig.color); }
    }
    return true;
  }

  function updateEdge(rec) {
    var a = S.livePos[rec.from], b = S.livePos[rec.to];
    if (!a || !b) return;
    var d = edgePath(a, b, rec);
    if (d === rec.d) return;
    rec.d = d;
    for (var i = 0; i < rec.paths.length; i++) rec.paths[i].setAttribute('d', d);
  }

  function positionNode(id) {
    var el = S.nodeEls[id], p = S.livePos[id];
    if (el && p) el.setAttribute('transform', 'translate(' + p.x.toFixed(1) + ' ' + p.y.toFixed(1) + ')');
  }

  function positionAll() {
    Object.keys(S.nodeEls).forEach(positionNode);
    buildRouteCtx();
    if (!S.route) { S.edgeEls.forEach(updateEdge); return; }
    // assign lanes deterministically: edges ordered by source y then target y
    S.route.counting = true;
    S.edgeEls.slice().sort(function (r1, r2) {
      var a1 = S.livePos[r1.from], a2 = S.livePos[r2.from], b1 = S.livePos[r1.to], b2 = S.livePos[r2.to];
      return ((a1 ? a1.y : 0) - (a2 ? a2.y : 0)) || ((b1 ? b1.y : 0) - (b2 ? b2.y : 0));
    }).forEach(function (rec) { rec.lanes = null; updateEdge(rec); });
    S.route.counting = false;
  }

  function buildTiers() {
    clear(S.gTiers);
    S.tierTop = null;
    var L = S.layout;
    if (!L || !L.ids.length) return;
    var minY = Infinity, maxY = -Infinity;
    L.ids.forEach(function (id) {
      if (L.manual[id]) return;
      var a = L.auto[id];
      if (a.y < minY) minY = a.y;
      if (a.y + NODE_H > maxY) maxY = a.y + NODE_H;
    });
    if (!isFinite(minY)) return;
    var top = minY - 58, bottom = maxY + 26;
    S.tierTop = top;
    L.cols.forEach(function (col, c) {
      var autoCount = col.filter(function (id) { return !L.manual[id]; }).length;
      if (!autoCount) return;
      var unlocked = col.filter(function (id) { return S.states[id] === 'unlocked'; }).length;
      var x = c * COL_STEP;
      var g = svgEl('g', { class: 'g-tier' + (unlocked === col.length ? ' g-tier-done' : '') }, S.gTiers);
      svgEl('rect', { class: 'g-tier-band', x: x - 16, y: top, width: NODE_W + 32, height: bottom - top, rx: 16, ry: 16 }, g);
      var label = svgEl('text', { class: 'g-tier-label', x: x + NODE_W / 2, y: top + 24, 'text-anchor': 'middle' }, g);
      svgEl('tspan', { class: 'g-tier-name', text: 'TIER ' + (c + 1) }, label); // 1-based, matches panel
      svgEl('tspan', { class: 'g-tier-count', dx: 8, text: unlocked + '/' + col.length }, label);
    });
  }

  /* ---- structure keys + layout cache ---- */

  /** DOM structure: which cards and edges exist (ids + requires). A change needs a full rebuild. */
  function structKey(nodes) {
    var parts = new Array(nodes.length);
    for (var i = 0; i < nodes.length; i++) parts[i] = nodes[i].id + '<' + (nodes[i].requires || []).join(',');
    return parts.join('|');
  }

  /** Auto-layout inputs (structure + the fields the column ordering sorts by). Manual pos is overlaid after. */
  function layoutKey(nodes) {
    var parts = new Array(nodes.length);
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      parts[i] = n.id + '\u0001' + (n.requires || []).join(',') + '\u0001' + (n.category || '') + '\u0001' + (n.title || '');
    }
    return parts.join('\u0002');
  }

  function validPos(p) {
    return !!(p && typeof p === 'object' && p.x !== null && p.y !== null && isFinite(+p.x) && isFinite(+p.y));
  }

  /**
   * computeLayout() with a cache keyed by structure: the expensive crossing-reduction/placement only runs
   * when ids/requires/category/title change; manual positions (drag) are overlaid on the cached auto layout.
   */
  function cachedLayout(nodes) {
    var key = layoutKey(nodes), base;
    if (S.layoutCache && S.layoutCache.key === key) { base = S.layoutCache.base; S.perf.layoutHits++; }
    else { base = computeLayout(nodes, depthFn); S.layoutCache = { key: key, base: base }; S.perf.layoutRuns++; }
    var byId = Object.create(null), pos = Object.create(null), manual = Object.create(null);
    nodes.forEach(function (n) { if (n && n.id != null && !byId[n.id]) byId[n.id] = n; });
    base.ids.forEach(function (id) {
      var p = byId[id] && byId[id].pos;
      if (validPos(p)) { manual[id] = true; pos[id] = { x: +p.x, y: +p.y }; }
      else pos[id] = { x: base.auto[id].x, y: base.auto[id].y };
    });
    return {
      ids: base.ids, byId: byId, preds: base.preds, succs: base.succs, depth: base.depth, cols: base.cols,
      maxDepth: base.maxDepth, auto: base.auto, pos: pos, manual: manual, crossings: base.crossings
    };
  }

  /** Everything a card's DOM depends on besides structure (compared field-by-field, no big strings). */
  function cardSig(n, state, L) {
    var preds = L.preds[n.id] || [], pt = '';
    for (var i = 0; i < preds.length; i++) pt += (L.byId[preds[i]] && L.byId[preds[i]].title || preds[i]) + '\u0001';
    return [state, n.title, n.icon, n.category, !!n.custom, n.description, n.unlockedAt, pt];
  }
  function sameSig(a, b) {
    if (!a || !b || a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }

  function render() {
    if (!S.inited) return;
    S.perf.fullRenders++;
    stopPosAnim();
    var nodes = [];
    try { nodes = PSP.store.getAll() || []; } catch (e) { console.error('[PSP.graph] store.getAll failed', e); }

    S.nodeMap = Object.create(null);
    S.states = Object.create(null);
    nodes.forEach(function (n) { S.nodeMap[n.id] = n; S.states[n.id] = stateOf(n.id); });
    S.structKey = structKey(nodes);
    S.layout = cachedLayout(nodes);
    S.cardSigs = Object.create(null);
    S.layout.ids.forEach(function (id) { S.cardSigs[id] = cardSig(S.nodeMap[id], S.states[id], S.layout); });
    S.livePos = Object.create(null);
    S.layout.ids.forEach(function (id) { var p = S.layout.pos[id]; S.livePos[id] = { x: p.x, y: p.y }; });
    if (S.selectedId && !S.nodeMap[S.selectedId]) S.selectedId = null;
    if (S.hoverId && !S.nodeMap[S.hoverId]) S.hoverId = null;

    // rebuild DOM (remember keyboard focus so a re-render doesn't drop it)
    var ae = document.activeElement;
    var focusId = ae && ae.closest && S.gNodes.contains(ae) && ae.closest('.g-node') ? ae.closest('.g-node').getAttribute('data-id') : null;
    clear(S.gEdges);
    clear(S.gNodes);
    S.nodeEls = Object.create(null);
    S.rovingId = null;
    S.edgeEls = [];
    S.edgesByNode = Object.create(null);

    var trunc = makeTruncator();
    S.layout.ids.forEach(function (id) {
      S.layout.preds[id].forEach(function (p) { buildEdge(p, id); });
    });
    S.layout.ids.forEach(function (id) {
      S.nodeEls[id] = buildNode(S.nodeMap[id], S.states[id], trunc);
    });
    buildTiers();
    positionAll();
    S.emptyMsg.style.display = S.layout.ids.length ? 'none' : '';
    if (S.mm.root) S.mm.root.classList.toggle('g-mm-empty', !S.layout.ids.length);

    computeMatches();
    applyFilterClasses();
    applySelection();
    S.hl = null;
    applyHover();
    applyFocusMode(true);
    if (focusId && S.nodeEls[focusId]) { S.restoringFocus = true; try { S.nodeEls[focusId].focus({ preventScroll: true }); } catch (e) { /* ignore */ } S.restoringFocus = false; }

    if (S.firstRender || S.needFit) {
      var first = S.firstRender;
      S.firstRender = false;
      fit(false);
      // overlays (legend, panel) are filled in after graph.init(): refit once they exist
      if (first) requestAnimationFrame(function () { if (!S.interacted) fit(false); });
    } else {
      updateFitK();
      applyTransform();
    }
    scheduleMinimap();
  }

  function depthFn(id) {
    return PSP.store && typeof PSP.store.depthOf === 'function' ? PSP.store.depthOf(id) : NaN;
  }

  /* ---- reposition only (reason 'layout'): tween nodes to new positions ---- */
  function stopPosAnim() {
    if (S.posAnim) { cancelAnimationFrame(S.posAnim); S.posAnim = 0; }
  }

  function reposition() { update({ reason: 'layout' }); }

  /**
   * Incremental update for every non-structural change (status, log, text edits, layout, undo/redo of those):
   * only cards whose own data/derived state changed are rebuilt in place, only edges touching them are patched,
   * and positions are tweened when the (cached) layout moved. Structural changes fall back to render().
   */
  function update(payload) {
    if (!S.inited) return;
    var reason = payload && payload.reason;
    if (!S.layout || reason === 'import' || reason === 'reset' || reason === 'init') { render(); return; }
    var nodes;
    try { nodes = PSP.store.getAll() || []; } catch (e) { return; }
    if (structKey(nodes) !== S.structKey) { render(); return; }
    var t0 = performance.now();
    S.perf.patches++;

    var map = Object.create(null), states = Object.create(null);
    nodes.forEach(function (n) { map[n.id] = n; states[n.id] = stateOf(n.id); });
    var oldStates = S.states;
    S.nodeMap = map;
    S.states = states;
    var L = cachedLayout(nodes);
    S.layout = L;

    // cards: rebuild in place only when something they display changed
    var trunc = null, touched = Object.create(null), nCards = 0;
    L.ids.forEach(function (id) {
      var el = S.nodeEls[id];
      if (!el) return;
      toggle(el, 'g-pinned', !!L.manual[id]);
      var sig = cardSig(map[id], states[id], L);
      if (sameSig(sig, S.cardSigs[id])) return;
      var prev = S.cardSigs[id];
      S.cardSigs[id] = sig;
      trunc = trunc || makeTruncator();
      buildNode(map[id], states[id], trunc, el);
      nCards++;
      // edges depend on endpoint states and the source category
      if (!prev || prev[0] !== sig[0] || prev[3] !== sig[3] || oldStates[id] !== states[id]) touched[id] = true;
    });
    // edges touching changed nodes
    var nEdges = 0, seen = new Set();
    Object.keys(touched).forEach(function (id) {
      (S.edgesByNode[id] || []).forEach(function (rec) {
        if (seen.has(rec)) return;
        seen.add(rec);
        if (patchEdge(rec)) nEdges++;
      });
    });
    S.perf.lastPatch = { cards: nCards, edges: nEdges };
    if (nCards) {
      buildTiers(); // tier unlocked counts (≤ one group per column: cheap)
      computeMatches();
      applyFilterClasses();
      if (S.focusId) renderFocusChip();
    }
    repositionTo(L, reason === 'layout');
    S.perf.lastPatch.ms = +(performance.now() - t0).toFixed(2);
    scheduleMinimap();
  }

  /**
   * Tween cards from their live positions to layout L's positions. No-op when nothing moved, unless `force`
   * (a 'layout' change: pins changed, so tier bands + edge lanes are refreshed even without movement).
   */
  function repositionTo(L, force) {
    var old = S.livePos;
    var target = L.pos;
    var moved = L.ids.some(function (id) {
      var o = old[id], t = target[id];
      return !o || Math.abs(o.x - t.x) > 1 || Math.abs(o.y - t.y) > 1;
    });
    if (!moved && !force && !S.posAnim) return;
    stopPosAnim();
    buildTiers();
    var dragId = S.gesture && S.gesture.type === 'node' && S.gesture.moved ? S.gesture.id : null;
    function finish() {
      S.livePos = Object.create(null);
      S.layout.ids.forEach(function (id) {
        S.livePos[id] = dragId === id && old[id] ? old[id] : { x: target[id].x, y: target[id].y };
      });
      positionAll();
      updateFitK();
      scheduleMinimap();
    }
    if (!moved || prefersReduced()) { finish(); return; }

    var from = Object.create(null);
    S.layout.ids.forEach(function (id) { from[id] = old[id] || target[id]; });
    var start = performance.now(), ms = 380;
    function frame(now) {
      var p = clamp((now - start) / ms, 0, 1);
      var e = 1 - Math.pow(1 - p, 3);
      S.layout.ids.forEach(function (id) {
        if (id === dragId) return;
        var a = from[id], b = target[id];
        S.livePos[id] = { x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e };
      });
      positionAll();
      scheduleMinimap();
      if (p < 1) S.posAnim = requestAnimationFrame(frame);
      else { S.posAnim = 0; finish(); }
    }
    S.posAnim = requestAnimationFrame(frame);
  }

  /* ======================================================================
   * Selection / hover / filter
   * ==================================================================== */
  function applySelection() {
    var sel = S.selectedId;
    Object.keys(S.nodeEls).forEach(function (id) {
      var on = id === sel;
      var el = S.nodeEls[id];
      toggle(el, 'g-selected', on);
      el.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    S.edgeEls.forEach(function (rec) { toggle(rec.g, 'g-e-sel', !!sel && (rec.from === sel || rec.to === sel)); });
    if (sel && S.nodeEls[sel] && S.nodeEls[sel] !== S.gNodes.lastChild) {
      // raise to top; re-appending blurs a focused element, so restore keyboard focus
      var selEl = S.nodeEls[sel], hadFocus = document.activeElement === selEl;
      S.gNodes.appendChild(selEl);
      if (hadFocus) { try { selEl.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    }
    toggle(S.svg, 'g-has-sel', !!sel && !!S.nodeEls[sel]);
    scheduleMinimap();
  }

  function select(id) {
    S.selectedId = id && S.nodeMap[id] ? id : null;
    if (S.selectedId) S.lastFocusId = S.selectedId;
    applySelection();
    updateRoving();
    clearTimeout(S.ensureTimer);
    if (S.selectedId) {
      // after the side panel has slid in, nudge the view if the node ended up hidden behind it
      var sid = S.selectedId;
      S.ensureTimer = setTimeout(function () { ensureVisible(sid); }, 320);
    }
  }

  /** Minimal pan so node `id` is fully inside the visible (non-panel) area. Skips while animating/interacting. */
  function ensureVisible(id) {
    if (S.anim || S.gesture || S.pointers.size || id !== S.selectedId) return;
    var p = S.livePos[id];
    if (!p) return;
    var vis = visibleRect(), t = S.t, m = 28;
    if (vis.w < NODE_W * t.k + m * 2) return;
    var sx = p.x * t.k + t.x, sy = p.y * t.k + t.y, sw = NODE_W * t.k, sh = NODE_H * t.k;
    var nx = t.x, ny = t.y;
    if (sx < m) nx += m - sx; else if (sx + sw > vis.w - m) nx -= sx + sw - (vis.w - m);
    if (sy < m) ny += m - sy; else if (sy + sh > vis.h - m) ny -= sy + sh - (vis.h - m);
    if (Math.abs(nx - t.x) > 1 || Math.abs(ny - t.y) > 1) animateTo({ x: nx, y: ny, k: t.k }, 320);
  }

  function ancestorsOf(id) {
    var out = Object.create(null), stack = [id], L = S.layout;
    while (stack.length) {
      var cur = stack.pop();
      var ps = L.preds[cur] || [];
      for (var i = 0; i < ps.length; i++) {
        if (!out[ps[i]]) { out[ps[i]] = true; stack.push(ps[i]); }
      }
    }
    return out;
  }

  function descendantsOf(id) {
    var out = Object.create(null), stack = [id], L = S.layout;
    while (stack.length) {
      var cur = stack.pop();
      var cs = L.succs[cur] || [];
      for (var i = 0; i < cs.length; i++) {
        if (!out[cs[i]]) { out[cs[i]] = true; stack.push(cs[i]); }
      }
    }
    return out;
  }

  var HL_CLASSES = ['g-hl', 'g-hl-anc', 'g-hl-child', 'g-hl-self'];

  /** Hover chain highlight. Only touches the elements whose classes actually change (cheap with 200+ nodes). */
  function applyHover() {
    var h = S.hoverId && S.nodeEls[S.hoverId] ? S.hoverId : null;
    var prev = S.hl;
    var next = { nodes: Object.create(null), edges: [] };
    if (h) {
      var anc = ancestorsOf(h), kids = Object.create(null);
      (S.layout.succs[h] || []).forEach(function (c) { kids[c] = true; });
      next.nodes[h] = 'g-hl g-hl-self';
      Object.keys(anc).forEach(function (id) { next.nodes[id] = 'g-hl g-hl-anc'; });
      Object.keys(kids).forEach(function (id) { if (!anc[id]) next.nodes[id] = 'g-hl g-hl-child'; });
      (S.edgesByNode[h] || []).forEach(function (rec) { if (rec.to === h || rec.from === h) next.edges.push(rec); });
      Object.keys(anc).forEach(function (id) {
        (S.edgesByNode[id] || []).forEach(function (rec) {
          if (rec.from === id && (rec.to === h || anc[rec.to])) next.edges.push(rec);
        });
      });
    }
    if (prev) {
      Object.keys(prev.nodes).forEach(function (id) {
        if (next.nodes[id] === prev.nodes[id]) return;
        var el = S.nodeEls[id];
        if (el) el.classList.remove.apply(el.classList, HL_CLASSES);
      });
      prev.edges.forEach(function (rec) { if (next.edges.indexOf(rec) < 0) rec.g.classList.remove('g-hl'); });
    }
    Object.keys(next.nodes).forEach(function (id) {
      if (prev && prev.nodes[id] === next.nodes[id]) return;
      var el = S.nodeEls[id];
      if (el) el.classList.add.apply(el.classList, next.nodes[id].split(' '));
    });
    next.edges.forEach(function (rec) { rec.g.classList.add('g-hl'); });
    S.hl = next;
    toggle(S.svg, 'g-hovering', !!h);
  }

  /* ---- focus mode: show only a node's full ancestor + descendant chain ---- */
  function applyFocusMode(fromRender) {
    var id = S.focusId;
    if (id && !S.nodeEls[id]) { id = S.focusId = null; S.preFocusT = null; }
    var set = null;
    if (id) {
      set = Object.create(null);
      set[id] = true;
      var anc = ancestorsOf(id), desc = descendantsOf(id), k;
      for (k in anc) set[k] = true;
      for (k in desc) set[k] = true;
    }
    S.focusSet = set;
    Object.keys(S.nodeEls).forEach(function (nid) {
      var out = !!set && !set[nid], el = S.nodeEls[nid];
      if (el.classList.contains('g-fo-out') !== out) {
        el.classList.toggle('g-fo-out', out);
        if (out) el.setAttribute('aria-hidden', 'true'); else el.removeAttribute('aria-hidden');
      }
      toggle(el, 'g-fo-root', nid === id);
    });
    updateRoving();
    S.edgeEls.forEach(function (rec) { toggle(rec.g, 'g-fo-out', !!set && !(set[rec.from] && set[rec.to])); });
    toggle(S.svg, 'g-focusmode', !!set);
    if (S.focusBtn) {
      S.focusBtn.setAttribute('aria-pressed', set ? 'true' : 'false');
      S.focusBtn.classList.toggle('g-mm-on', !!set);
    }
    renderFocusChip();
    if (!fromRender) scheduleMinimap();
  }

  function renderFocusChip() {
    if (!S.wrap) return;
    var chip = S.focusChip;
    if (!S.focusId) { if (chip) chip.hidden = true; return; }
    if (!chip) {
      chip = S.focusChip = document.createElement('div');
      chip.className = 'g-focus-chip';
      chip.setAttribute('role', 'status');
      var label = document.createElement('span');
      label.className = 'g-focus-label';
      var x = document.createElement('button');
      x.type = 'button';
      x.className = 'g-focus-exit';
      x.textContent = 'Exit focus · Esc';
      x.addEventListener('click', function () { setFocusMode(null); });
      chip.appendChild(label);
      chip.appendChild(x);
      S.wrap.appendChild(chip);
    }
    var n = S.nodeMap[S.focusId], count = S.focusSet ? Object.keys(S.focusSet).length : 0;
    chip.firstChild.textContent = '◎ Focus: ' + ((n && n.title) || S.focusId) + ' — ' + count + ' tech' + (count === 1 ? '' : 's') + ' in chain';
    chip.hidden = false;
  }

  /** Enter focus mode on `id` (null exits). Entering fits the subgraph; exiting restores the previous view. */
  function setFocusMode(id) {
    id = id && S.nodeMap[id] ? id : null;
    if (id === S.focusId) return;
    var wasOn = !!S.focusId;
    if (id && !wasOn) S.preFocusT = { x: S.t.x, y: S.t.y, k: S.t.k };
    S.focusId = id;
    applyFocusMode(false);
    if (id) {
      fit(true);
      S.interacted = true; // a resize must not throw the user back to the full-tree fit
    } else if (wasOn) {
      var back = S.preFocusT;
      S.preFocusT = null;
      if (back) animateTo(back, 420);
    }
    if (PSP.bus) PSP.bus.emit('graph:focusmode', { id: id });
  }

  function toggleFocusMode() {
    if (S.focusId) { setFocusMode(null); return; }
    var target = S.selectedId;
    if (!target) {
      var ae = document.activeElement;
      var g = ae && ae.closest && S.gNodes && S.gNodes.contains(ae) ? ae.closest('.g-node') : null;
      target = g ? g.getAttribute('data-id') : null;
    }
    if (!target) {
      if (PSP.util && PSP.util.toast) PSP.util.toast('Select a tech first, then press P to focus on its chain.', 'info');
      return;
    }
    setFocusMode(target);
  }

  function setHover(id) {
    if (id === S.hoverId) return;
    S.hoverId = id;
    applyHover();
  }

  function toSet(v) {
    if (v == null) return null;
    if (v instanceof Set) return v;
    if (Array.isArray(v)) return new Set(v);
    return null;
  }

  function computeMatches() {
    var f = S.filter;
    S.matches = null;
    if (!f) return;
    var q = lower(f.query).trim();
    var cats = toSet(f.categories), states = toSet(f.states);
    if (!q && !cats && !states) return;
    var terms = q ? q.split(/\s+/).filter(Boolean) : [];
    var m = Object.create(null);
    Object.keys(S.nodeMap).forEach(function (id) {
      var n = S.nodeMap[id];
      if (cats && !cats.has(n.category)) return;
      if (states && !states.has(S.states[id])) return;
      if (terms.length) {
        var hay = lower([n.title, n.description, (n.tags || []).join(' '), n.id, PSP.util.catOf(n).label].join(' '));
        for (var i = 0; i < terms.length; i++) if (hay.indexOf(terms[i]) < 0) return;
      }
      m[id] = true;
    });
    S.matches = m;
  }

  function applyFilterClasses() {
    var m = S.matches;
    toggle(S.svg, 'g-filtering', !!m);
    Object.keys(S.nodeEls).forEach(function (id) {
      toggle(S.nodeEls[id], 'g-dim', !!m && !m[id]);
      toggle(S.nodeEls[id], 'g-match', !!m && !!m[id]);
    });
    S.edgeEls.forEach(function (rec) { toggle(rec.g, 'g-dim', !!m && (!m[rec.from] || !m[rec.to])); });
    scheduleMinimap();
  }

  /* ======================================================================
   * Focus
   * ==================================================================== */
  function focus(id) {
    if (!S.inited || !id || !S.nodeMap[id]) return;
    // focusing a tech hidden by focus mode leaves focus mode (without restoring the old view)
    if (S.focusId && S.focusSet && !S.focusSet[id]) { S.preFocusT = null; setFocusMode(null); }
    if (S.selectedId !== id) {
      S.selectedId = id;
      S.lastFocusId = id;
      applySelection();
      updateRoving();
      PSP.bus.emit('node:select', { id: id });
    }
    var p = S.livePos[id];
    if (!p) return;
    var vis = visibleRect();
    if (vis.w < 10 || vis.h < 10) return;
    var k = S.t.k < 0.8 ? 1 : S.t.k;
    animateTo({ x: vis.cx - (p.x + NODE_W / 2) * k, y: vis.cy - (p.y + NODE_H / 2) * k, k: k }, 520);
    S.interacted = true;
    var el = S.nodeEls[id];
    if (el) {
      el.classList.remove('g-pulse');
      void el.getBoundingClientRect();
      el.classList.add('g-pulse');
      clearTimeout(S.pulseTimer);
      S.pulseTimer = setTimeout(function () { if (S.nodeEls[id]) S.nodeEls[id].classList.remove('g-pulse'); }, 1600);
    }
  }

  /* ======================================================================
   * Pointer interaction
   * ==================================================================== */
  function localPoint(e) {
    var r = S.svg.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  function nodeIdFromEvent(e) {
    var t = e.target;
    var g = t && t.closest ? t.closest('.g-node') : null;
    return g ? g.getAttribute('data-id') : null;
  }
  function pinchInfo() {
    var pts = Array.from(S.pointers.values());
    var a = pts[0], b = pts[1];
    return { dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
  }
  function endNodeDragVisual() {
    S.svg.classList.remove('g-dragging', 'g-panning');
    Object.keys(S.nodeEls).forEach(function (id) { S.nodeEls[id].classList.remove('g-dragged', 'g-lifted'); });
  }
  function revertNodeDrag(g) {
    if (g && g.type === 'node' && g.moved && S.livePos[g.id]) {
      S.livePos[g.id] = { x: g.origin.x, y: g.origin.y };
      positionNode(g.id);
      (S.edgesByNode[g.id] || []).forEach(updateEdge);
    }
  }

  function onPointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) return;
    stopAnim();
    clearTimeout(S.ensureTimer);
    // NOTE: pointer capture is only taken once a drag actually starts (see onPointerMove),
    // so plain clicks / dblclicks keep their real node targets.
    var p = localPoint(e);
    if (e.pointerType === 'mouse') S.pointers.clear(); // only one mouse pointer; drop stale entries
    S.pointers.set(e.pointerId, p);

    if (S.pointers.size === 2) {
      clearTimeout(S.longPress);
      revertNodeDrag(S.gesture);
      endNodeDragVisual();
      var pi = pinchInfo();
      S.gesture = { type: 'pinch', dist: pi.dist, mid: pi.mid, t0: { x: S.t.x, y: S.t.y, k: S.t.k } };
      return;
    }
    if (S.pointers.size > 2) return;

    var id = nodeIdFromEvent(e);
    if (id && e.pointerType === 'touch' && S.livePos[id]) {
      // touch: one finger on a node pans (nodes fill the screen on phones); a long press picks it up to drag
      var gst = S.gesture = { type: 'pan', start: p, t0: { x: S.t.x, y: S.t.y, k: S.t.k }, moved: false, pointerId: e.pointerId, onNode: true, nodeId: id };
      clearTimeout(S.longPress);
      S.longPress = setTimeout(function () {
        if (S.gesture !== gst || gst.moved || !S.livePos[id] || S.pointers.size !== 1) return;
        S.gesture = { type: 'node', id: id, start: gst.start, origin: { x: S.livePos[id].x, y: S.livePos[id].y }, moved: false, pointerId: gst.pointerId, touchLift: true };
        if (S.nodeEls[id]) S.nodeEls[id].classList.add('g-lifted');
        try { if (navigator.vibrate) navigator.vibrate(12); } catch (err) { /* ignore */ }
      }, LONG_PRESS_MS);
    } else if (id && e.button === 0 && S.livePos[id]) {
      S.gesture = { type: 'node', id: id, start: p, origin: { x: S.livePos[id].x, y: S.livePos[id].y }, moved: false, pointerId: e.pointerId };
    } else {
      S.gesture = { type: 'pan', start: p, t0: { x: S.t.x, y: S.t.y, k: S.t.k }, moved: false, pointerId: e.pointerId, onNode: !!id };
      if (e.button === 1) e.preventDefault();
    }
  }

  function onPointerMove(e) {
    if (!S.pointers.has(e.pointerId)) return;
    var p = localPoint(e);
    S.pointers.set(e.pointerId, p);
    var g = S.gesture;
    if (!g) return;

    if (g.type === 'pinch') {
      if (S.pointers.size < 2) return;
      var pi = pinchInfo();
      var k = clamp(g.t0.k * pi.dist / g.dist, Math.min(floorK(), g.t0.k), MAX_K);
      var wx = (g.mid.x - g.t0.x) / g.t0.k, wy = (g.mid.y - g.t0.y) / g.t0.k;
      S.t = { x: pi.mid.x - wx * k, y: pi.mid.y - wy * k, k: k };
      S.interacted = true;
      scheduleTransform();
      return;
    }
    if (e.pointerId !== g.pointerId) return;
    var dx = p.x - g.start.x, dy = p.y - g.start.y;
    if (!g.moved) {
      if (Math.hypot(dx, dy) < DRAG_PX) return;
      g.moved = true;
      try { S.svg.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      if (g.type === 'pan') S.svg.classList.add('g-panning');
      else {
        S.svg.classList.add('g-dragging');
        if (S.nodeEls[g.id]) { S.nodeEls[g.id].classList.add('g-dragged'); S.gNodes.appendChild(S.nodeEls[g.id]); }
        setHover(null);
      }
    }
    if (g.type === 'pan') {
      S.t = { x: g.t0.x + dx, y: g.t0.y + dy, k: S.t.k };
      S.interacted = true;
      scheduleTransform();
    } else if (g.type === 'node') {
      S.livePos[g.id] = { x: g.origin.x + dx / S.t.k, y: g.origin.y + dy / S.t.k };
      positionNode(g.id);
      (S.edgesByNode[g.id] || []).forEach(updateEdge);
      scheduleMinimap();
    }
  }

  function onPointerUp(e) {
    if (!S.pointers.has(e.pointerId)) return;
    S.pointers.delete(e.pointerId);
    clearTimeout(S.longPress);
    try { S.svg.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    var g = S.gesture;
    if (!g) return;
    if (g.type === 'pinch') {
      if (S.pointers.size === 0) S.gesture = null;
      else S.gesture = { type: 'none' };
      return;
    }
    if (g.type === 'none') { if (S.pointers.size === 0) S.gesture = null; return; }
    if (e.pointerId !== g.pointerId) return;
    S.gesture = null;
    endNodeDragVisual();

    if (g.type === 'pan') {
      if (!g.moved && g.nodeId) {
        var tid = g.nodeId;
        setTimeout(function () { PSP.bus.emit('node:select', { id: tid }); }, 0);
      } else if (!g.moved && !g.onNode && (e.pointerType !== 'mouse' || e.button === 0)) PSP.bus.emit('node:select', { id: null });
    } else if (g.type === 'node') {
      if (g.moved) {
        var p = S.livePos[g.id];
        var pos = { x: Math.round(p.x), y: Math.round(p.y) };
        S.livePos[g.id] = pos;
        S.interacted = true;
        try { PSP.store.setPos(g.id, pos); }
        catch (err) {
          revertNodeDrag(g);
          if (PSP.util.toast) PSP.util.toast('Could not move node: ' + (err && err.message ? err.message : err), 'error');
        }
      } else {
        // Defer: the selection handler raises the node in the DOM; doing that inside pointerup
        // re-parents the event target and makes the browser swallow click/dblclick (edit).
        var sid = g.id;
        setTimeout(function () { PSP.bus.emit('node:select', { id: sid }); }, 0);
      }
    }
  }

  function onPointerCancel(e) {
    S.pointers.delete(e.pointerId);
    clearTimeout(S.longPress);
    var g = S.gesture;
    if (g && (g.pointerId === e.pointerId || g.type === 'pinch' || g.type === 'none')) {
      revertNodeDrag(g);
      endNodeDragVisual();
      S.gesture = S.pointers.size ? { type: 'none' } : null;
    }
  }

  function onWheel(e) {
    e.preventDefault();
    var dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
    dy = clamp(dy, -300, 300);
    var factor = Math.exp(-dy * (e.ctrlKey ? 0.006 : 0.0015));
    var p = localPoint(e);
    zoomAt(p.x, p.y, S.t.k * factor, 0);
    S.interacted = true;
  }

  function onDblClick(e) {
    var id = nodeIdFromEvent(e);
    if (id) { PSP.bus.emit('node:edit', { id: id }); return; }
    var p = localPoint(e);
    zoomAt(p.x, p.y, S.t.k * 1.6, 260);
    S.interacted = true;
  }

  function onPointerOver(e) {
    if (e.pointerType === 'touch') return;
    if (S.pointers.size) return;
    setHover(nodeIdFromEvent(e));
  }

  function onKeyDown(e) {
    var arrow = e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown';
    var id = nodeIdFromEvent(e);
    if (arrow && !e.ctrlKey && !e.metaKey && !e.altKey) {
      var next = id ? neighborInDirection(id, e.key) : (S.selectedId && navigable(S.selectedId) ? S.selectedId : nearestToCenter());
      e.preventDefault();
      if (next && S.nodeEls[next]) {
        S.kbNav = true;
        try { S.nodeEls[next].focus({ preventScroll: true }); } catch (err) { S.nodeEls[next].focus(); }
        S.kbNav = false;
      }
      return;
    }
    if (!id) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (e.shiftKey || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) PSP.bus.emit('node:edit', { id: id });
      else PSP.bus.emit('node:select', { id: id });
    }
  }

  function navigable(id) { return !!S.livePos[id] && !!S.nodeEls[id] && !(S.focusSet && !S.focusSet[id]); }

  /**
   * Roving tabindex: exactly one card is in the Tab order (tabindex=0): the most recently focused/selected
   * card, else the selected one, else the first tier-1 card (top of column 0). All others are -1; arrow
   * keys move focus between cards.
   */
  function updateRoving() {
    var id = null;
    if (S.lastFocusId && navigable(S.lastFocusId)) id = S.lastFocusId;
    else if (S.selectedId && navigable(S.selectedId)) id = S.selectedId;
    else if (S.layout) {
      var col0 = S.layout.cols[0] || [];
      for (var i = 0; i < col0.length && !id; i++) if (navigable(col0[i])) id = col0[i];
      if (!id) for (var j = 0; j < S.layout.ids.length && !id; j++) if (navigable(S.layout.ids[j])) id = S.layout.ids[j];
    }
    var prev = S.rovingId;
    if (prev && prev !== id && S.nodeEls[prev]) S.nodeEls[prev].setAttribute('tabindex', '-1');
    S.rovingId = id;
    if (id && S.nodeEls[id].getAttribute('tabindex') !== '0') S.nodeEls[id].setAttribute('tabindex', '0');
  }

  function nearestToCenter() {
    var vis = visibleRect(), t = S.t, best = null, bestD = Infinity;
    var wx = (vis.cx - t.x) / t.k, wy = (vis.cy - t.y) / t.k;
    Object.keys(S.nodeEls).forEach(function (id) {
      if (!navigable(id)) return;
      var p = S.livePos[id], d = Math.hypot(p.x + NODE_W / 2 - wx, p.y + NODE_H / 2 - wy);
      if (d < bestD) { bestD = d; best = id; }
    });
    return best;
  }

  /**
   * Nearest node from `id` in an arrow direction. Left = prerequisite side, Right = children side
   * (direct prereqs/children are preferred), Up/Down = within the same column (falls back to anywhere).
   */
  function neighborInDirection(id, key) {
    var p = S.livePos[id];
    if (!p) return null;
    var cx = p.x + NODE_W / 2, cy = p.y + NODE_H / 2;
    var L = S.layout, linked = Object.create(null);
    if (key === 'ArrowLeft') (L.preds[id] || []).forEach(function (q) { linked[q] = true; });
    if (key === 'ArrowRight') (L.succs[id] || []).forEach(function (q) { linked[q] = true; });
    var best = null, bestS = Infinity, fallback = null, fallbackS = Infinity;
    Object.keys(S.nodeEls).forEach(function (o) {
      if (o === id || !navigable(o)) return;
      var q = S.livePos[o], dx = q.x + NODE_W / 2 - cx, dy = q.y + NODE_H / 2 - cy, s;
      if (key === 'ArrowLeft' || key === 'ArrowRight') {
        if (key === 'ArrowLeft' ? dx > -NODE_W * 0.5 : dx < NODE_W * 0.5) return;
        s = Math.abs(dx) + Math.abs(dy) * 2.2;
        if (linked[o]) s *= 0.45; // direct prerequisite / child wins over a merely closer card
        if (s < bestS) { bestS = s; best = o; }
      } else {
        if (key === 'ArrowUp' ? dy > -NODE_H * 0.5 : dy < NODE_H * 0.5) return;
        if (Math.abs(dx) < NODE_W * 0.6) { s = Math.abs(dy) + Math.abs(dx); if (s < bestS) { bestS = s; best = o; } }
        else { s = Math.abs(dy) + Math.abs(dx) * 2.5; if (s < fallbackS) { fallbackS = s; fallback = o; } }
      }
    });
    return best || fallback;
  }

  function onFocusIn(e) {
    var fid = nodeIdFromEvent(e);
    if (fid && S.nodeEls[fid]) { S.lastFocusId = fid; updateRoving(); }
    if (S.restoringFocus) return;
    var id = nodeIdFromEvent(e);
    if (!id || !S.livePos[id]) return;
    // keep keyboard-focused nodes visible
    var p = S.livePos[id], vis = visibleRect(), t = S.t;
    if (t.k < 0.35 && S.kbNav) {
      // too far out to read: bring the focused card up to a legible zoom, centered
      var kk = 0.75;
      animateTo({ x: vis.cx - (p.x + NODE_W / 2) * kk, y: vis.cy - (p.y + NODE_H / 2) * kk, k: kk }, 320);
      S.interacted = true;
      return;
    }
    var sx = p.x * t.k + t.x, sy = p.y * t.k + t.y, sw = NODE_W * t.k, sh = NODE_H * t.k, m = 24;
    var nx = t.x, ny = t.y;
    if (sx < m) nx += m - sx; else if (sx + sw > vis.w - m) nx -= sx + sw - (vis.w - m);
    if (sy < m) ny += m - sy; else if (sy + sh > vis.h - m) ny -= sy + sh - (vis.h - m);
    if (nx !== t.x || ny !== t.y) { animateTo({ x: nx, y: ny, k: t.k }, 220); S.interacted = true; }
  }

  /* ======================================================================
   * Minimap
   * ==================================================================== */
  function buildMinimap() {
    var root = document.getElementById('minimap');
    if (!root) return;
    clear(root);
    root.classList.add('g-mm');
    root.setAttribute('aria-label', 'Minimap');
    var canvas = document.createElement('canvas');
    canvas.className = 'g-mm-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    root.appendChild(canvas);

    var bar = document.createElement('div');
    bar.className = 'g-mm-zoom';
    function btn(label, title, fn) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'g-mm-btn';
      b.title = title;
      b.setAttribute('aria-label', title);
      b.textContent = label;
      b.addEventListener('click', function (ev) { ev.stopPropagation(); fn(); });
      b.addEventListener('pointerdown', function (ev) { ev.stopPropagation(); });
      bar.appendChild(b);
      return b;
    }
    function zoomCenter(f) { var v = visibleRect(); zoomAt(v.cx, v.cy, S.t.k * f, 200); S.interacted = true; }
    btn('−', 'Zoom out', function () { zoomCenter(1 / 1.3); });
    S.mm.zoomLabel = btn('100%', 'Reset zoom to 100%', function () { var v = visibleRect(); zoomAt(v.cx, v.cy, 1, 240); S.interacted = true; });
    S.mm.zoomLabel.classList.add('g-mm-pct');
    btn('+', 'Zoom in', function () { zoomCenter(1.3); });
    btn('⤢', 'Fit tree to view', function () { fit(true); });
    S.focusBtn = btn('◎', 'Focus mode: show only the selected tech’s chain (P)', toggleFocusMode);
    S.focusBtn.classList.add('g-mm-focus');
    S.focusBtn.setAttribute('aria-pressed', 'false');
    root.appendChild(bar);

    S.mm.root = root;
    S.mm.canvas = canvas;
    S.mm.ctx = canvas.getContext('2d');

    function panTo(ev) {
      var map = S.mm.map;
      if (!map) return;
      var r = canvas.getBoundingClientRect();
      var wx = (ev.clientX - r.left - map.ox) / map.s, wy = (ev.clientY - r.top - map.oy) / map.s;
      var v = visibleRect();
      stopAnim();
      S.t = { x: v.cx - wx * S.t.k, y: v.cy - wy * S.t.k, k: S.t.k };
      S.interacted = true;
      applyTransform();
    }
    canvas.addEventListener('pointerdown', function (ev) {
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      ev.preventDefault();
      S.mm.dragging = true;
      try { canvas.setPointerCapture(ev.pointerId); } catch (err) { /* ignore */ }
      root.classList.add('g-mm-active');
      panTo(ev);
    });
    canvas.addEventListener('pointermove', function (ev) { if (S.mm.dragging) panTo(ev); });
    function stop(ev) {
      S.mm.dragging = false;
      root.classList.remove('g-mm-active');
      try { canvas.releasePointerCapture(ev.pointerId); } catch (err) { /* ignore */ }
    }
    canvas.addEventListener('pointerup', stop);
    canvas.addEventListener('pointercancel', stop);
    canvas.addEventListener('wheel', function (ev) { ev.preventDefault(); }, { passive: false });
  }

  function scheduleMinimap() {
    if (!S.mm.canvas || S.mm.raf) return;
    S.mm.raf = requestAnimationFrame(function () { S.mm.raf = 0; drawMinimap(); });
  }

  function drawMinimap() {
    var mm = S.mm, canvas = mm.canvas, ctx = mm.ctx;
    if (!canvas || !ctx) return;
    if (mm.zoomLabel) {
      var pct = Math.round(S.t.k * 100) + '%';
      if (pct !== mm.pct) { mm.pct = pct; mm.zoomLabel.textContent = pct; }
    }
    var cw = canvas.clientWidth, ch = canvas.clientHeight;
    if (!cw || !ch) return;
    var dpr = window.devicePixelRatio || 1;
    var pw = Math.round(cw * dpr), ph = Math.round(ch * dpr);
    if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);

    var b = contentBounds();
    if (!b) { mm.map = null; return; }
    var pad = 60;
    var bx = b.x - pad, by = b.y - pad, bw = b.w + pad * 2, bh = b.h + pad * 2;
    var s = Math.min(cw / bw, ch / bh);
    var ox = (cw - bw * s) / 2 - bx * s, oy = (ch - bh * s) / 2 - by * s;
    mm.map = { s: s, ox: ox, oy: oy };

    var colors = mm.colors || (mm.colors = {
      locked: cssVar(STATE_VARS.locked, STATE_HEX.locked),
      available: cssVar(STATE_VARS.available, STATE_HEX.available),
      'in-progress': cssVar(STATE_VARS['in-progress'], STATE_HEX['in-progress']),
      unlocked: cssVar(STATE_VARS.unlocked, STATE_HEX.unlocked),
      accent: cssVar('--accent', '#38bdf8')
    });

    // edges
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(138,152,194,0.22)';
    ctx.beginPath();
    S.edgeEls.forEach(function (rec) {
      var a = S.livePos[rec.from], c = S.livePos[rec.to];
      if (!a || !c) return;
      ctx.moveTo((a.x + NODE_W) * s + ox, (a.y + NODE_H / 2) * s + oy);
      ctx.lineTo(c.x * s + ox, (c.y + NODE_H / 2) * s + oy);
    });
    ctx.stroke();

    // nodes
    var m = S.matches, fs = S.focusSet;
    var nw = Math.max(3, NODE_W * s), nh = Math.max(2, NODE_H * s);
    S.layout.ids.forEach(function (id) {
      var p = S.livePos[id];
      if (!p) return;
      var st = S.states[id];
      ctx.globalAlpha = fs && !fs[id] ? 0.1 : m && !m[id] ? 0.18 : st === 'locked' ? 0.85 : 1;
      ctx.fillStyle = st === 'locked' ? '#4a5680' : (colors[st] || colors.locked);
      ctx.fillRect(p.x * s + ox, p.y * s + oy, nw, nh);
    });
    ctx.globalAlpha = 1;
    if (S.selectedId && S.livePos[S.selectedId]) {
      var sp = S.livePos[S.selectedId];
      ctx.strokeStyle = colors.accent;
      ctx.lineWidth = 2;
      ctx.strokeRect(sp.x * s + ox - 2, sp.y * s + oy - 2, nw + 4, nh + 4);
    }

    // viewport
    var sz = viewSize(), t = S.t;
    var vx = (-t.x / t.k) * s + ox, vy = (-t.y / t.k) * s + oy, vw = (sz.w / t.k) * s, vh = (sz.h / t.k) * s;
    ctx.fillStyle = 'rgba(56,189,248,0.08)';
    ctx.fillRect(vx, vy, vw, vh);
    ctx.strokeStyle = colors.accent;
    ctx.lineWidth = 1.25;
    ctx.strokeRect(Math.round(vx) + 0.5, Math.round(vy) + 0.5, Math.round(vw), Math.round(vh));
  }

  /* ======================================================================
   * Init
   * ==================================================================== */
  function onResize() {
    if (!S.inited) return;
    var sz = viewSize(), prev = S.size;
    S.size = sz;
    if (S.needFit || !S.interacted) fit(false);
    else if (prev && prev.w && prev.h && sz.w && sz.h && (prev.w !== sz.w || prev.h !== sz.h)) {
      // keep the world point at the center of the view where it was
      stopAnim();
      S.t = { x: S.t.x + (sz.w - prev.w) / 2, y: S.t.y + (sz.h - prev.h) / 2, k: S.t.k };
      applyTransform();
    }
    if (S.interacted) updateFitK();
    scheduleMinimap();
  }

  function isTyping(t) {
    if (!t || t === document.body) return false;
    var tag = (t.tagName || '').toLowerCase();
    return tag === 'input' || tag === 'textarea' || tag === 'select' || !!t.isContentEditable;
  }
  function modalOpen() {
    var root = document.getElementById('modal-root');
    return !!((root && root.children.length) || document.querySelector('dialog[open]') || document.querySelector('.app-modal-backdrop'));
  }

  /** Global keys owned by the graph: P toggles focus mode, Esc leaves it (before the panel closes). */
  function onDocKeyDown(e) {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    if (isTyping(e.target) || modalOpen()) return;
    if (e.key === 'Escape') {
      if (!S.focusId || document.querySelector('.menu:not([hidden])')) return;
      e.preventDefault();
      setFocusMode(null);
    } else if ((e.key === 'p' || e.key === 'P') && !e.repeat) {
      e.preventDefault();
      toggleFocusMode();
    }
  }

  function init() {
    if (S.inited) return;
    S.svg = document.getElementById('graph');
    S.wrap = document.getElementById('graph-wrap') || (S.svg && S.svg.parentNode);
    if (!S.svg || !S.wrap) { console.warn('[PSP.graph] svg#graph not found'); return; }
    S.inited = true;
    S.reduced = prefersReduced();

    buildScaffold();
    buildMinimap();

    var svg = S.svg;
    svg.addEventListener('pointerdown', onPointerDown);
    svg.addEventListener('pointermove', onPointerMove);
    svg.addEventListener('pointerup', onPointerUp);
    svg.addEventListener('pointercancel', onPointerCancel);
    // only the capture *we* took on the svg counts; touch's implicit capture on the hit element is
    // released when we re-capture to the svg, and that bubbling event must not end the gesture
    svg.addEventListener('lostpointercapture', function (e) { if (e.target === svg && S.pointers.has(e.pointerId)) onPointerUp(e); });
    window.addEventListener('pointerup', function (e) { if (S.pointers.has(e.pointerId)) onPointerUp(e); });
    svg.addEventListener('wheel', onWheel, { passive: false });
    svg.addEventListener('dblclick', onDblClick);
    svg.addEventListener('pointerover', onPointerOver);
    svg.addEventListener('pointerleave', function () { if (!S.gesture) setHover(null); });
    svg.addEventListener('keydown', onKeyDown);
    svg.addEventListener('focusin', onFocusIn);
    svg.addEventListener('contextmenu', function (e) { if (S.gesture && S.gesture.moved) e.preventDefault(); });
    document.addEventListener('keydown', onDocKeyDown);

    if (typeof ResizeObserver === 'function') {
      new ResizeObserver(PSP.util.debounce(onResize, 60)).observe(S.wrap);
      // legend expand/collapse changes the usable area: refit if the user hasn't taken over the view
      var lg = document.getElementById('legend');
      if (lg) new ResizeObserver(PSP.util.debounce(function () {
        if (!S.inited) return;
        if (!S.interacted && !S.anim && !S.focusId) fit(true); else updateFitK();
      }, 120)).observe(lg);
    } else {
      window.addEventListener('resize', PSP.util.debounce(onResize, 100));
    }

    PSP.bus.on('state:changed', update);
    PSP.bus.on('node:select', function (p) { select(p && p.id ? p.id : null); });
    PSP.bus.on('node:focus', function (p) { if (p && p.id) focus(p.id); });
    PSP.bus.on('filter:changed', function (p) {
      S.filter = p || null;
      computeMatches();
      applyFilterClasses();
    });
    PSP.bus.on('view:fit', function () {
      fit(true);
      // the side panel may be sliding in/out (e.g. node:select null + view:fit): refit once it settles so the
      // tree is centred in the final visible area (unless the user grabbed the view meanwhile)
      clearTimeout(S.fitAfterPanel);
      var panel = document.getElementById('panel'), wasOpen = panel && panel.classList.contains('open');
      requestAnimationFrame(function () {
        var p = document.getElementById('panel');
        if (!p) return;
        var moving = (p.getAnimations && p.getAnimations().length > 0) || p.classList.contains('open') !== wasOpen;
        if (!moving) return;
        S.fitAfterPanel = setTimeout(function () { if (!S.interacted && !S.gesture) fit(true); }, 330);
      });
    });

    render();
    S.size = viewSize();
  }

  PSP.graph = {
    init: init,
    render: render,
    select: select,
    focus: focus,
    fit: function (animate) { fit(animate !== false); },
    zoomBy: function (f) { var v = visibleRect(); zoomAt(v.cx, v.cy, S.t.k * (f || 1.25), 200); },
    getTransform: function () { return { x: S.t.x, y: S.t.y, k: S.t.k }; },
    /** Focus mode: show only `id`'s ancestor+descendant chain (null exits). Emits 'graph:focusmode' {id}. */
    setFocusMode: function (id) { setFocusMode(id || null); },
    getFocusMode: function () { return S.focusId; },
    toggleFocusMode: toggleFocusMode,
    /** Debug/perf counters: {fullRenders, patches, layoutRuns, layoutHits, lastPatch:{cards,edges,ms}}. */
    perfStats: function () { return JSON.parse(JSON.stringify(S.perf)); },
    /** Pure, DOM-free layout (exposed for tests). */
    computeLayout: computeLayout,
    NODE_W: NODE_W,
    NODE_H: NODE_H
  };
})(window.PSP);
