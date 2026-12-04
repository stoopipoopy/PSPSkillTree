/* Petro Space Program — Engineering Log Timeline (modal). Prefix: .t-*  See SPEC.md "Round 2". */
(function (PSP) {
  'use strict';

  var util = PSP.util, bus = PSP.bus, el = util.el;
  var SVGNS = 'http://www.w3.org/2000/svg';
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
    'September', 'October', 'November', 'December'];
  var DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), ' +
    'textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  var EXCERPT_CHARS = 260, EXCERPT_LINES = 4;

  var inited = false;
  var m = null;            // live modal state (null when closed)
  var renderQueued = false;
  var filters = { query: '', cats: new Set(), types: { log: true, unlock: true }, order: 'desc' };
  var expanded = new Set(); // log item keys whose body is expanded

  /* ---------------- helpers ---------------- */

  function isIso(d) { return typeof d === 'string' && /^\d{4}-\d{2}-\d{2}/.test(d); }
  function parts(iso) { return { y: +iso.slice(0, 4), m: +iso.slice(5, 7), d: +iso.slice(8, 10) }; }
  function monthIndex(iso) { var p = parts(iso); return p.y * 12 + (p.m - 1); }
  function monthKeyOf(idx) { var y = Math.floor(idx / 12), mo = idx % 12 + 1; return y + '-' + (mo < 10 ? '0' : '') + mo; }
  function monthLabel(idx, long) { return (long ? MONTHS_LONG : MONTHS)[idx % 12] + ' ' + Math.floor(idx / 12); }
  function daysInMonth(idx) { return new Date(Math.floor(idx / 12), idx % 12 + 1, 0).getDate(); }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : (many || one + 's')); }

  function svg(tag, attrs, text) {
    var n = document.createElementNS(SVGNS, tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { if (attrs[k] != null) n.setAttribute(k, attrs[k]); });
    if (text != null) n.textContent = text;
    return n;
  }

  function setCat(node, cat) { node.style.setProperty('--t-cat', cat.hex || 'var(--accent)'); return node; }

  function getNodes() {
    try { return (PSP.store && typeof PSP.store.getAll === 'function' && PSP.store.getAll()) || []; }
    catch (err) { console.error('[PSP.timeline] store.getAll failed:', err); return []; }
  }

  function terms() {
    var q = filters.query.trim().toLowerCase();
    return q ? q.split(/\s+/).filter(Boolean) : [];
  }

  /** Text -> fragment with <mark> around search matches (never uses innerHTML). */
  function hl(text, ts) {
    text = String(text == null ? '' : text);
    var frag = document.createDocumentFragment();
    if (!ts.length || !text) { frag.appendChild(document.createTextNode(text)); return frag; }
    var re = new RegExp('(' + ts.map(function (t) { return t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('|') + ')', 'gi');
    var last = 0, mt;
    while ((mt = re.exec(text))) {
      if (mt.index > last) frag.appendChild(document.createTextNode(text.slice(last, mt.index)));
      frag.appendChild(el('mark', { class: 't-mark', text: mt[0] }));
      last = mt.index + mt[0].length;
      if (!mt[0].length) re.lastIndex++;
    }
    if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
    return frag;
  }

  function safeHref(url) {
    try {
      var u = new URL(String(url).trim());
      return /^(https?:|mailto:)$/.test(u.protocol) ? u.href : null;
    } catch (err) { return null; }
  }
  function prettyLink(url) {
    try {
      var u = new URL(String(url).trim());
      if (u.protocol === 'mailto:') return u.pathname;
      var p = (u.host.replace(/^www\./, '') + u.pathname.replace(/\/$/, '') + u.search);
      return p.length > 56 ? p.slice(0, 53) + '…' : p;
    } catch (err) { return String(url); }
  }

  /* ---------------- data ---------------- */

  function collect() {
    var nodes = getNodes();
    var items = [];
    var stats = { total: nodes.length, entries: 0, unlocked: 0, inProgress: 0, first: null, last: null };
    nodes.forEach(function (n) {
      var cat = util.catOf(n);
      if (n.status === 'unlocked') stats.unlocked++;
      else if (n.status === 'in-progress') stats.inProgress++;
      var nodeHay = [n.title, n.id, n.description, cat.label, (n.tags || []).join(' ')].join(' ');
      (n.log || []).forEach(function (e) {
        stats.entries++;
        if (!e || !isIso(e.date)) return;
        items.push({
          type: 'log', key: 'l:' + n.id + ':' + e.id, date: e.date.slice(0, 10), node: n, cat: cat, entry: e,
          hay: [e.title, e.body, (e.links || []).join(' '), n.title, n.id, cat.label, (n.tags || []).join(' '),
            (e.attachments || []).map(function (a) { return (a && a.name) || ''; }).join(' ')]
            .join(' ').toLowerCase()
        });
      });
      if (n.status === 'unlocked' && isIso(n.unlockedAt)) {
        items.push({
          type: 'unlock', key: 'u:' + n.id, date: n.unlockedAt.slice(0, 10), node: n, cat: cat,
          hay: ('unlocked ' + nodeHay).toLowerCase()
        });
      }
    });
    items.forEach(function (it) {
      if (!stats.first || it.date < stats.first) stats.first = it.date;
      if (!stats.last || it.date > stats.last) stats.last = it.date;
    });
    return { nodes: nodes, items: items, stats: stats };
  }

  function matches(it, ts, opts) {
    if (!opts.ignoreType && !filters.types[it.type]) return false;
    if (!opts.ignoreCat && filters.cats.size && !filters.cats.has(it.cat.key)) return false;
    for (var i = 0; i < ts.length; i++) if (it.hay.indexOf(ts[i]) < 0) return false;
    return true;
  }

  function compareItems(a, b) {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    if (a.type !== b.type) return a.type === 'log' ? -1 : 1; // within a day the unlock is the culmination
    var at = a.type === 'log' ? (a.entry.title || '') : a.node.title;
    var bt = b.type === 'log' ? (b.entry.title || '') : b.node.title;
    return at.localeCompare(bt);
  }

  function filtersActive() {
    return !!(filters.query.trim() || filters.cats.size || !filters.types.log || !filters.types.unlock);
  }

  /* ---------------- modal shell ---------------- */

  function focusables(root) {
    return Array.prototype.filter.call(root.querySelectorAll(FOCUSABLE), function (n) {
      return n.offsetParent !== null || n === document.activeElement;
    });
  }

  function open() {
    if (!inited) init();
    if (m) { focusInitial(m); return; }
    var root = document.getElementById('modal-root') || document.body;
    Array.prototype.forEach.call(root.querySelectorAll('.t-backdrop.t-leaving'), function (n) { n.remove(); });

    var titleId = util.uid('t-title');
    var gradId = util.uid('t-grad');

    var closeBtn = el('button', {
      class: 't-close', type: 'button', 'aria-label': 'Close timeline', title: 'Close (Esc)',
      'on:click': function () { close(); }
    }, '✕');
    var statsEl = el('div', { class: 't-stats', role: 'list', 'aria-label': 'Summary' });
    var head = el('header', { class: 't-head' },
      el('div', { class: 't-head-main' },
        el('div', { class: 't-badge', 'aria-hidden': 'true' }, '🛰️'),
        el('div', { class: 't-head-text' },
          el('h2', { class: 't-title', id: titleId, text: 'Engineering Log Timeline' }),
          el('p', { class: 't-subtitle', text: 'Every log entry and tech unlock across the program, month by month.' })
        ),
        closeBtn
      ),
      statsEl
    );

    var chartEl = el('section', { class: 't-chart-card', 'aria-label': 'Progress over time' });

    var search = el('input', {
      class: 'input t-search', type: 'search', placeholder: 'Search entries, techs, tags, links…',
      'aria-label': 'Search the timeline', autocomplete: 'off', spellcheck: 'false'
    });
    search.value = filters.query;
    var onSearch = util.debounce(function () {
      if (!m) return;
      filters.query = search.value;
      render({ keepScroll: false });
    }, 120);
    search.addEventListener('input', onSearch);

    var typesEl = el('div', { class: 't-types', role: 'group', 'aria-label': 'Event types' });
    var orderBtn = el('button', {
      class: 'btn btn-ghost btn-sm t-order', type: 'button',
      'on:click': function () {
        filters.order = filters.order === 'desc' ? 'asc' : 'desc';
        render({ keepScroll: false });
      }
    });
    var chipsEl = el('div', { class: 't-chips', role: 'group', 'aria-label': 'Filter by category' });
    var resultEl = el('div', { class: 't-result', 'aria-live': 'polite' });
    var toolbar = el('div', { class: 't-toolbar' },
      el('div', { class: 't-toolbar-row' },
        el('label', { class: 't-search-wrap' },
          el('span', { class: 't-search-icon', 'aria-hidden': 'true' }, '⌕'),
          search
        ),
        typesEl,
        orderBtn
      ),
      chipsEl,
      resultEl
    );
    var feedEl = el('div', { class: 't-feed' });
    var body = el('div', { class: 't-body' }, chartEl, toolbar, feedEl);

    var dialog = el('div', {
      class: 't-modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId, tabindex: '-1'
    }, head, body);
    var backdrop = el('div', { class: 't-backdrop' }, dialog);

    m = {
      backdrop: backdrop, dialog: dialog, body: body, head: head, statsEl: statsEl, chartEl: chartEl,
      search: search, typesEl: typesEl, orderBtn: orderBtn, chipsEl: chipsEl, resultEl: resultEl,
      toolbar: toolbar, feedEl: feedEl, gradId: gradId, prevFocus: document.activeElement,
      cleanup: [], chartW: 0, shown: [], gen: 0, urls: []
    };
    var me = m;
    me.cleanup.push(function () { me.gen++; revokeURLs(me); });

    var downOnBackdrop = false;
    backdrop.addEventListener('mousedown', function (e) { downOnBackdrop = e.target === backdrop; });
    backdrop.addEventListener('click', function (e) {
      if (e.target === backdrop && downOnBackdrop) close();
      downOnBackdrop = false;
    });

    backdrop.addEventListener('keydown', function (e) {
      if (m !== me) return;
      e.stopPropagation(); // keep global app shortcuts (and panel Esc) away while the timeline is open
      if (e.key === 'Escape') {
        if (e.defaultPrevented) return;
        e.preventDefault();
        if (e.target === search && search.value) {
          search.value = '';
          filters.query = '';
          render({ keepScroll: false });
          return;
        }
        close();
      } else if (e.key === 'Tab') {
        trapTab(e);
      } else if (e.key === '/' && e.target !== search && !/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) {
        e.preventDefault();
        search.focus();
        search.select();
      }
    });

    me.docKey = function (e) {
      if (m !== me || document.querySelector('dialog[open]') || dialog.contains(e.target)) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
      else if (e.key === 'Tab') { e.preventDefault(); (focusables(dialog)[0] || dialog).focus(); }
    };
    document.addEventListener('keydown', me.docKey, true);
    me.cleanup.push(function () { document.removeEventListener('keydown', me.docKey, true); });

    if (typeof ResizeObserver === 'function') {
      var ro = new ResizeObserver(function () {
        if (m !== me) return;
        var w = Math.floor(me.chartPlot ? me.chartPlot.clientWidth : 0);
        if (w && Math.abs(w - me.chartW) > 2) drawChart(me.shown);
      });
      ro.observe(chartEl);
      me.cleanup.push(function () { ro.disconnect(); });
    }

    root.appendChild(backdrop);
    document.body.classList.add('t-modal-open', 'e-modal-open');
    render({ keepScroll: false });
    requestAnimationFrame(function () {
      backdrop.classList.add('t-show');
      if (m === me) focusInitial(me);
    });
  }

  /** Search box when there is something to search; else the empty-state CTA; else the dialog itself. */
  function focusInitial(st) {
    var target = !st.toolbar.hidden ? st.search
      : (st.feedEl.querySelector('.btn-primary') || focusables(st.dialog)[0] || st.dialog);
    try { target.focus({ preventScroll: true }); } catch (err) { target.focus(); }
  }

  function trapTab(e) {
    var f = focusables(m.dialog);
    if (!f.length) { e.preventDefault(); m.dialog.focus(); return; }
    var first = f[0], last = f[f.length - 1], active = document.activeElement;
    var inside = f.indexOf(active) >= 0;
    if (e.shiftKey && (active === first || !inside)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (active === last || !inside)) { e.preventDefault(); first.focus(); }
  }

  function close(opts) {
    if (!m) return;
    var cur = m;
    m = null;
    cur.cleanup.forEach(function (fn) { try { fn(); } catch (err) { console.error(err); } });
    cur.backdrop.classList.remove('t-show');
    cur.backdrop.classList.add('t-leaving');
    setTimeout(function () { cur.backdrop.remove(); }, 180);
    document.body.classList.remove('t-modal-open');
    // Only drop the shared class if no editor modal is still showing.
    if (!document.querySelector('#modal-root .e-backdrop:not(.e-leaving)')) document.body.classList.remove('e-modal-open');
    var pf = restoreTarget(cur.prevFocus);
    if (!(opts && opts.noRestore) && pf) {
      try { pf.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
    }
  }

  function visible(n) {
    return !!(n && n.isConnected && n !== document.body && typeof n.focus === 'function' &&
      n.getClientRects().length && !n.closest('[hidden],[inert]'));
  }

  /** The opener if it is still visible; otherwise the trigger of the (now closed) menu it lived in. */
  function restoreTarget(pf) {
    if (visible(pf)) return pf;
    if (pf && pf.closest) {
      var menu = pf.closest('.menu, [role="menu"], [id$="-menu"]');
      if (menu && menu.id) {
        var trig = document.querySelector('[aria-controls="' + menu.id + '"]');
        if (visible(trig)) return trig;
      }
    }
    var fallback = document.getElementById('btn-menu');
    return visible(fallback) && pf && pf !== document.body ? fallback : null;
  }

  function navigate(id) {
    close({ noRestore: true });
    bus.emit('node:focus', { id: id });
  }

  /* ---------------- render ---------------- */

  function render(opts) {
    if (!m) return;
    opts = opts || {};
    var scroll = m.body.scrollTop;
    var active = document.activeElement;
    var focusKey = active && m.dialog.contains(active) && active.dataset ? active.dataset.tfocus : null;

    var data = collect();
    var ts = terms();
    m.data = data;

    renderStats(data.stats);

    var hasAny = data.items.length > 0;
    m.chartEl.hidden = !hasAny;
    m.toolbar.hidden = !hasAny;

    var shown = data.items.filter(function (it) { return matches(it, ts, {}); }).sort(compareItems);
    m.shown = shown;

    if (hasAny) {
      renderTypes(data.items, ts);
      renderChips(data.items, ts);
      m.orderBtn.textContent = filters.order === 'desc' ? '↓ Newest first' : '↑ Oldest first';
      m.orderBtn.title = 'Toggle sort order';
      m.resultEl.textContent = filtersActive()
        ? 'Showing ' + shown.length + ' of ' + plural(data.items.length, 'event')
        : plural(data.items.length, 'event');
      drawChart(shown);
    }
    renderFeed(shown, data, ts);

    if (opts.keepScroll !== false) m.body.scrollTop = scroll;
    else if (m.body.scrollTop > m.chartEl.offsetHeight + 8 && hasAny) m.body.scrollTop = m.chartEl.offsetHeight + 8;
    if (focusKey) {
      var again = m.dialog.querySelector('[data-tfocus="' + focusKey.replace(/["\\]/g, '\\$&') + '"]');
      if (again) { try { again.focus({ preventScroll: true }); } catch (err) { again.focus(); } }
    }
  }

  function renderStats(s) {
    var tiles = [
      { k: 'entries', v: String(s.entries), l: s.entries === 1 ? 'Log entry' : 'Log entries', icon: '📝' },
      { k: 'unlocked', v: String(s.unlocked), sub: s.total ? '/ ' + s.total : '', l: 'Techs unlocked', icon: '🏆' },
      { k: 'progress', v: String(s.inProgress), l: 'In progress', icon: '⏳' },
      { k: 'first', v: s.first ? util.formatDate(s.first) : '—', l: 'First event', icon: '🚩', date: true },
      { k: 'last', v: s.last ? util.formatDate(s.last) : '—', l: 'Latest event', icon: '📡', date: true }
    ];
    m.statsEl.textContent = '';
    tiles.forEach(function (t) {
      m.statsEl.appendChild(el('div', { class: 't-stat t-stat-' + t.k + (t.date ? ' t-stat-date' : ''), role: 'listitem' },
        el('span', { class: 't-stat-icon', 'aria-hidden': 'true' }, t.icon),
        el('span', { class: 't-stat-text' },
          el('span', { class: 't-stat-value' }, t.v, t.sub ? el('small', { text: ' ' + t.sub }) : null),
          el('span', { class: 't-stat-label', text: t.l })
        )
      ));
    });
  }

  function renderTypes(items, ts) {
    var counts = { log: 0, unlock: 0 };
    items.forEach(function (it) { if (matches(it, ts, { ignoreType: true })) counts[it.type]++; });
    m.typesEl.textContent = '';
    [['log', '📝', 'Log entries'], ['unlock', '🏆', 'Unlocks']].forEach(function (d) {
      var on = !!filters.types[d[0]];
      m.typesEl.appendChild(el('button', {
        class: 't-type t-type-' + d[0] + (on ? ' is-on' : ''), type: 'button', 'aria-pressed': on ? 'true' : 'false',
        dataset: { tfocus: 'type:' + d[0] },
        'on:click': function () { filters.types[d[0]] = !filters.types[d[0]]; render({ keepScroll: false }); }
      },
      el('span', { class: 't-type-icon', 'aria-hidden': 'true' }, d[1]),
      el('span', { text: d[2] }),
      el('span', { class: 't-count', text: String(counts[d[0]]) })));
    });
  }

  function renderChips(items, ts) {
    var counts = {};
    items.forEach(function (it) {
      if (matches(it, ts, { ignoreCat: true })) counts[it.cat.key] = (counts[it.cat.key] || 0) + 1;
    });
    // Categories that have any event at all (so chips don't jump around while typing).
    var present = {};
    items.forEach(function (it) { present[it.cat.key] = true; });
    m.chipsEl.textContent = '';
    m.chipsEl.appendChild(el('button', {
      class: 't-chip t-chip-all' + (filters.cats.size ? '' : ' is-on'), type: 'button',
      'aria-pressed': filters.cats.size ? 'false' : 'true', dataset: { tfocus: 'cat:*' },
      'on:click': function () { filters.cats.clear(); render({ keepScroll: false }); }
    }, 'All categories'));
    Object.keys(PSP.CATEGORIES).forEach(function (key) {
      if (!present[key] && !filters.cats.has(key)) return;
      var cat = PSP.CATEGORIES[key];
      var on = filters.cats.has(key);
      var chip = el('button', {
        class: 't-chip' + (on ? ' is-on' : '') + (counts[key] ? '' : ' is-empty'), type: 'button',
        'aria-pressed': on ? 'true' : 'false', title: cat.label, dataset: { tfocus: 'cat:' + key },
        'on:click': function () {
          if (filters.cats.has(key)) filters.cats.delete(key); else filters.cats.add(key);
          render({ keepScroll: false });
        }
      },
      el('span', { class: 't-chip-dot', 'aria-hidden': 'true' }),
      el('span', { text: cat.icon + ' ' + cat.label }),
      el('span', { class: 't-count', text: String(counts[key] || 0) }));
      m.chipsEl.appendChild(setCat(chip, cat));
    });
  }

  /* ---------------- chart ---------------- */

  function niceStep(raw) {
    if (raw <= 1) return 1;
    var p = Math.pow(10, Math.floor(Math.log10(raw)));
    var f = raw / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
  }

  function drawChart(shown) {
    if (!m) return;
    var card = m.chartEl;
    card.textContent = '';
    var showLine = filters.types.unlock, showBars = filters.types.log;
    var logs = shown.filter(function (t) { return t.type === 'log'; });
    var unlocks = shown.filter(function (t) { return t.type === 'unlock'; }).sort(compareItems);

    var legend = el('div', { class: 't-legend' },
      showLine ? el('span', { class: 't-legend-item t-legend-line' }, el('i', { 'aria-hidden': 'true' }), 'Cumulative unlocks') : null,
      showBars ? el('span', { class: 't-legend-item t-legend-bar' }, el('i', { 'aria-hidden': 'true' }), 'Log entries / month') : null
    );
    var sub = el('span', { class: 't-chart-sub' });
    card.appendChild(el('div', { class: 't-chart-head' },
      el('div', { class: 't-chart-titles' }, el('h3', { class: 't-chart-title', text: 'Progress over time' }), sub),
      legend));
    var plot = el('div', { class: 't-chart-plot' });
    card.appendChild(plot);
    m.chartPlot = plot;

    if (!shown.length) {
      sub.textContent = 'No events match the current filters';
      plot.appendChild(el('div', { class: 't-chart-empty', text: 'Nothing to chart — adjust the filters to see your progress curve.' }));
      m.chartW = plot.clientWidth;
      return;
    }

    var minD = shown[0].date, maxD = shown[0].date;
    shown.forEach(function (t) { if (t.date < minD) minD = t.date; if (t.date > maxD) maxD = t.date; });
    var first = monthIndex(minD), last = monthIndex(maxD);
    var nowIdx = monthIndex(util.today());
    if (nowIdx > last && nowIdx - last <= 24) last = nowIdx;
    if (last - first + 1 < 6) first = last - 5;
    var n = last - first + 1;
    sub.textContent = monthLabel(first) + ' – ' + monthLabel(last) + ' · ' +
      plural(logs.length, 'entry', 'entries') + ' · ' + plural(unlocks.length, 'unlock');

    var perMonth = [], unlocksPerMonth = [], cumAtEnd = [];
    for (var i = 0; i < n; i++) { perMonth.push(0); unlocksPerMonth.push(0); }
    logs.forEach(function (t) { perMonth[monthIndex(t.date) - first]++; });
    unlocks.forEach(function (t) { unlocksPerMonth[monthIndex(t.date) - first]++; });
    var run = 0;
    for (i = 0; i < n; i++) { run += unlocksPerMonth[i]; cumAtEnd.push(run); }

    var W = Math.max(280, Math.floor(plot.clientWidth || 640));
    var H = W < 520 ? 180 : 210;
    m.chartW = W;
    var pad = { l: 38, r: showBars ? 38 : 16, t: 14, b: 38 };
    var pw = W - pad.l - pad.r, ph = H - pad.t - pad.b, sw = pw / n;

    var leftMax = Math.max(unlocks.length, 1);
    var step = niceStep(leftMax / 4);
    var k = Math.max(2, Math.ceil(leftMax / step));
    var leftTop = k * step;
    var rightMax = Math.max.apply(null, perMonth.concat([1]));
    var rStep = Math.max(1, Math.ceil(rightMax / k));
    var rightTop = rStep * k;
    function yL(v) { return pad.t + ph - (v / leftTop) * ph; }
    function yR(v) { return pad.t + ph - (v / rightTop) * ph; }
    function xDate(iso) {
      var mi = monthIndex(iso) - first, d = parts(iso).d;
      return pad.l + mi * sw + ((d - 0.5) / daysInMonth(mi + first)) * sw;
    }

    var root = svg('svg', {
      class: 't-chart', width: W, height: H, viewBox: '0 0 ' + W + ' ' + H, role: 'img',
      'aria-label': 'Chart: ' + plural(unlocks.length, 'unlock') + ' and ' + plural(logs.length, 'log entry', 'log entries') +
        ' between ' + monthLabel(first, true) + ' and ' + monthLabel(last, true)
    });
    var defs = svg('defs');
    var gArea = svg('linearGradient', { id: m.gradId + '-area', x1: 0, y1: 0, x2: 0, y2: 1 });
    gArea.appendChild(svg('stop', { offset: '0%', class: 't-stop-ok', 'stop-opacity': '.32' }));
    gArea.appendChild(svg('stop', { offset: '100%', class: 't-stop-ok', 'stop-opacity': '0' }));
    var gBar = svg('linearGradient', { id: m.gradId + '-bar', x1: 0, y1: 0, x2: 0, y2: 1 });
    gBar.appendChild(svg('stop', { offset: '0%', class: 't-stop-amber', 'stop-opacity': '.95' }));
    gBar.appendChild(svg('stop', { offset: '100%', class: 't-stop-amber', 'stop-opacity': '.35' }));
    defs.appendChild(gArea); defs.appendChild(gBar);
    root.appendChild(defs);

    // alternate year bands for orientation
    var bands = svg('g', { class: 't-bands' });
    for (i = 0; i < n; i++) {
      if (Math.floor((first + i) / 12) % 2 === 1) {
        bands.appendChild(svg('rect', { x: pad.l + i * sw, y: pad.t, width: sw + 0.5, height: ph, class: 't-band' }));
      }
    }
    root.appendChild(bands);

    // grid + y ticks
    var grid = svg('g', { class: 't-gridlines' });
    for (i = 0; i <= k; i++) {
      var gy = Math.round(pad.t + ph - (i / k) * ph) + 0.5;
      grid.appendChild(svg('line', { x1: pad.l, x2: pad.l + pw, y1: gy, y2: gy, class: i === 0 ? 't-axis' : 't-grid' }));
      if (showLine) grid.appendChild(svg('text', { x: pad.l - 8, y: gy + 4, class: 't-tick t-tick-l', 'text-anchor': 'end' }, String(i * step)));
      if (showBars) grid.appendChild(svg('text', { x: pad.l + pw + 8, y: gy + 4, class: 't-tick t-tick-r', 'text-anchor': 'start' }, String(i * rStep)));
    }
    root.appendChild(grid);

    // x labels
    var labels = svg('g', { class: 't-xlabels' });
    var every = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(pw / 46))));
    var prevYear = null;
    for (i = 0; i < n; i++) {
      var idx = first + i;
      var cx = pad.l + i * sw + sw / 2;
      if ((n - 1 - i) % every !== 0) continue; // anchor labels on the most recent month
      labels.appendChild(svg('line', { x1: cx, x2: cx, y1: pad.t + ph, y2: pad.t + ph + 4, class: 't-xtick' }));
      labels.appendChild(svg('text', { x: cx, y: pad.t + ph + 16, class: 't-tick', 'text-anchor': 'middle' }, MONTHS[idx % 12]));
      var yr = Math.floor(idx / 12);
      if (yr !== prevYear) {
        labels.appendChild(svg('text', { x: cx, y: pad.t + ph + 29, class: 't-tick t-tick-year', 'text-anchor': 'middle' }, String(yr)));
        prevYear = yr;
      }
    }
    root.appendChild(labels);

    // bars
    if (showBars) {
      var bars = svg('g', { class: 't-bars' });
      var bw = Math.max(2, Math.min(sw * 0.56, 26));
      perMonth.forEach(function (c, j) {
        if (!c) return;
        var y = yR(c), h = pad.t + ph - y;
        var r = svg('rect', {
          x: pad.l + j * sw + (sw - bw) / 2, y: y, width: bw, height: Math.max(h, 1.5),
          rx: Math.min(3, bw / 2), class: 't-bar', fill: 'url(#' + m.gradId + '-bar)'
        });
        r.appendChild(svg('title', null, monthLabel(first + j) + ': ' + plural(c, 'log entry', 'log entries')));
        bars.appendChild(r);
      });
      root.appendChild(bars);
    }

    // cumulative unlock step line
    if (showLine) {
      var groups = [];
      unlocks.forEach(function (t) {
        var g = groups[groups.length - 1];
        if (g && g.date === t.date) g.items.push(t); else groups.push({ date: t.date, items: [t] });
      });
      var c = 0, d = 'M' + pad.l + ' ' + yL(0);
      var dots = [];
      groups.forEach(function (g) {
        var x = xDate(g.date).toFixed(1);
        d += ' L' + x + ' ' + yL(c).toFixed(1);
        c += g.items.length;
        d += ' L' + x + ' ' + yL(c).toFixed(1);
        dots.push({ x: x, y: yL(c).toFixed(1), g: g, total: c });
      });
      d += ' L' + (pad.l + pw) + ' ' + yL(c).toFixed(1);
      root.appendChild(svg('path', { d: d + ' L' + (pad.l + pw) + ' ' + yL(0) + ' Z', class: 't-area', fill: 'url(#' + m.gradId + '-area)' }));
      root.appendChild(svg('path', { d: d, class: 't-line' }));
      var dg = svg('g', { class: 't-dots' });
      var dotR = dots.length > pw / 12 ? 2.4 : 3.6;
      dots.forEach(function (p) {
        var dot = svg('circle', { cx: p.x, cy: p.y, r: dotR, class: 't-dot-pt' });
        dot.appendChild(svg('title', null, util.formatDate(p.g.date) + ' — unlocked ' +
          p.g.items.map(function (t) { return t.node.title; }).join(', ') + ' (total ' + p.total + ')'));
        dg.appendChild(dot);
      });
      root.appendChild(dg);
      var lastX = dots.length ? +dots[dots.length - 1].x : pad.l;
      if (c > 0 && pad.l + pw - lastX > 96) {
        var ly = yL(c) < pad.t + 18 ? yL(c) + 15 : yL(c) - 7;
        root.appendChild(svg('text', {
          x: pad.l + pw - 4, y: ly, class: 't-line-label', 'text-anchor': 'end'
        }, String(c) + ' unlocked'));
      }
    }

    // hover columns + tooltip
    var hiRect = svg('rect', { x: 0, y: pad.t, width: sw, height: ph, class: 't-hover', visibility: 'hidden' });
    root.insertBefore(hiRect, bands.nextSibling);
    var tip = el('div', { class: 't-tip', hidden: true, role: 'presentation' });
    var hits = svg('g', { class: 't-hits' });
    for (i = 0; i < n; i++) {
      (function (j) {
        var has = perMonth[j] || unlocksPerMonth[j];
        var hit = svg('rect', {
          x: pad.l + j * sw, y: pad.t, width: sw, height: ph + 20,
          class: 't-hit' + (has ? ' has-items' : '')
        });
        hit.addEventListener('mouseenter', function () {
          hiRect.setAttribute('x', pad.l + j * sw);
          hiRect.setAttribute('visibility', 'visible');
          tip.textContent = '';
          tip.appendChild(el('strong', { text: monthLabel(first + j, true) }));
          if (showBars) tip.appendChild(el('span', { class: 't-tip-row t-tip-log', text: plural(perMonth[j], 'log entry', 'log entries') }));
          if (showLine) {
            tip.appendChild(el('span', { class: 't-tip-row t-tip-unlock', text: plural(unlocksPerMonth[j], 'unlock') }));
            tip.appendChild(el('span', { class: 't-tip-row t-tip-dim', text: cumAtEnd[j] + ' unlocked by month end' }));
          }
          if (has) tip.appendChild(el('span', { class: 't-tip-row t-tip-hint', text: 'Click to jump to this month' }));
          tip.hidden = false;
          // beside the hovered column so it never hides the bar / step being inspected
          var tw = tip.offsetWidth || 160;
          var right = pad.l + (j + 1) * sw + 8;
          var lx = right + tw <= W ? right : pad.l + j * sw - 8 - tw;
          tip.style.left = Math.max(4, lx) + 'px';
          tip.style.top = (pad.t + 4) + 'px';
        });
        hit.addEventListener('mouseleave', function () { hiRect.setAttribute('visibility', 'hidden'); tip.hidden = true; });
        if (has) hit.addEventListener('click', function () { scrollToMonth(monthKeyOf(first + j)); });
        hits.appendChild(hit);
      })(i);
    }
    root.appendChild(hits);

    plot.appendChild(root);
    plot.appendChild(tip);
  }

  function scrollToMonth(key) {
    if (!m) return;
    var sec = m.feedEl.querySelector('[data-month="' + key + '"]');
    if (!sec) return;
    var top = sec.getBoundingClientRect().top - m.body.getBoundingClientRect().top + m.body.scrollTop;
    var sticky = m.toolbar.offsetHeight || 0;
    m.body.scrollTo({ top: Math.max(0, top - sticky - 8), behavior: 'smooth' });
    sec.classList.remove('t-flash');
    void sec.offsetWidth;
    sec.classList.add('t-flash');
  }

  /* ---------------- feed ---------------- */

  function renderFeed(shown, data, ts) {
    var feed = m.feedEl;
    m.gen++;
    revokeURLs(m);
    feed.textContent = '';
    if (!data.items.length) { feed.appendChild(emptyAll(data)); return; }
    if (!shown.length) { feed.appendChild(emptyFiltered()); return; }

    var list = filters.order === 'desc' ? shown.slice().reverse() : shown;
    var groups = [], byKey = {};
    list.forEach(function (it) {
      var key = it.date.slice(0, 7);
      var g = byKey[key];
      if (!g) { g = byKey[key] = { key: key, idx: monthIndex(it.date), items: [], logs: 0, unlocks: 0 }; groups.push(g); }
      g.items.push(it);
      if (it.type === 'log') g.logs++; else g.unlocks++;
    });

    groups.forEach(function (g) {
      var meta = [];
      if (g.logs) meta.push(plural(g.logs, 'entry', 'entries'));
      if (g.unlocks) meta.push(plural(g.unlocks, 'unlock'));
      var ol = el('ol', { class: 't-items' });
      g.items.forEach(function (it) { ol.appendChild(it.type === 'log' ? logItem(it, ts) : unlockItem(it, ts)); });
      feed.appendChild(el('section', { class: 't-month', dataset: { month: g.key }, 'aria-label': monthLabel(g.idx, true) },
        el('header', { class: 't-month-head' },
          el('h3', { class: 't-month-title' },
            el('span', { class: 't-month-name', text: MONTHS_LONG[g.idx % 12] }),
            el('span', { class: 't-month-year', text: String(Math.floor(g.idx / 12)) })),
          el('span', { class: 't-month-meta', text: meta.join(' · ') }),
          el('span', { class: 't-month-rule', 'aria-hidden': 'true' })
        ),
        ol));
    });
  }

  function dateCol(iso) {
    var p = parts(iso);
    var dow = DOW[new Date(p.y, p.m - 1, p.d).getDay()];
    return el('time', { class: 't-date', datetime: iso, title: util.formatDate(iso) },
      el('span', { class: 't-date-day', text: (p.d < 10 ? '0' : '') + p.d }),
      el('span', { class: 't-date-dow', text: dow + ' · ' + MONTHS[p.m - 1] }));
  }

  function techChip(it, ts) {
    var n = it.node;
    return setCat(el('button', {
      class: 't-tech', type: 'button', title: 'Show “' + n.title + '” in the tree',
      dataset: { tfocus: 'tech:' + it.key },
      'on:click': function () { navigate(n.id); }
    },
    el('span', { class: 't-tech-icon', 'aria-hidden': 'true', text: n.icon || it.cat.icon }),
    el('span', { class: 't-tech-title' }, hl(n.title, ts)),
    el('span', { class: 't-tech-go', 'aria-hidden': 'true', text: '↗' })), it.cat);
  }

  function logItem(it, ts) {
    var e = it.entry;
    var bodyText = String(e.body || '').replace(/\s+$/, '');
    var isLong = bodyText.length > EXCERPT_CHARS || bodyText.split('\n').length > EXCERPT_LINES;
    var hit = ts.length && ts.some(function (t) { return bodyText.toLowerCase().indexOf(t) >= 0; });
    var open = expanded.has(it.key) || (hit && isLong && bodyText.length < 1200);
    var bodyEl = null, moreBtn = null;
    if (bodyText) {
      bodyEl = el('p', { class: 't-entry-body' + (isLong && !open ? ' is-clamped' : '') }, hl(bodyText, ts));
      if (isLong) {
        moreBtn = el('button', {
          class: 't-more', type: 'button', 'aria-expanded': open ? 'true' : 'false', dataset: { tfocus: 'more:' + it.key },
          'on:click': function () {
            var nowOpen = !expanded.has(it.key) && bodyEl.classList.contains('is-clamped');
            if (nowOpen) expanded.add(it.key); else expanded.delete(it.key);
            bodyEl.classList.toggle('is-clamped', !nowOpen);
            moreBtn.setAttribute('aria-expanded', nowOpen ? 'true' : 'false');
            moreBtn.textContent = nowOpen ? 'Show less ▴' : 'Show more ▾';
          }
        }, open ? 'Show less ▴' : 'Show more ▾');
      }
    }
    var links = (e.links || []).filter(Boolean);
    var linksEl = links.length ? el('ul', { class: 't-links' }, links.map(function (u) {
      var href = safeHref(u);
      return el('li', null, href
        ? el('a', { href: href, target: '_blank', rel: 'noopener noreferrer', title: href, class: 't-link' },
          el('span', { 'aria-hidden': 'true', text: '🔗 ' }), hl(prettyLink(u), ts))
        : el('span', { class: 't-link t-link-plain' }, hl(String(u), ts)));
    })) : null;

    return setCat(el('li', { class: 't-item t-item-log' },
      dateCol(it.date),
      el('span', { class: 't-node', 'aria-hidden': 'true' }),
      el('article', { class: 't-card' },
        el('div', { class: 't-card-top' },
          techChip(it, ts),
          el('span', { class: 't-kind', text: 'Log entry' })),
        e.title ? el('h4', { class: 't-entry-title' }, hl(e.title, ts)) : null,
        bodyEl, moreBtn, shotsFor(it), linksEl)
    ), it.cat);
  }

  /* ---------------- attachment thumbnails ---------------- */

  var MAX_SHOTS = 6;

  function revokeURLs(st) {
    if (!st || !st.urls) return;
    st.urls.forEach(function (u) { try { URL.revokeObjectURL(u); } catch (err) { /* ignore */ } });
    st.urls = [];
  }

  function shotsFor(it) {
    var A = PSP.attachments;
    var atts = (it.entry.attachments || []).filter(function (a) { return a && a.id; });
    if (!atts.length || !A || typeof A.getURL !== 'function') return null;
    var me = m, gen = m.gen;
    var wrap = el('div', { class: 't-shots', role: 'group', 'aria-label': plural(atts.length, 'attached image') });
    atts.slice(0, MAX_SHOTS).forEach(function (a, i) {
      var extra = (i === MAX_SHOTS - 1 && atts.length > MAX_SHOTS) ? atts.length - MAX_SHOTS + 1 : 0;
      var img = el('img', { class: 't-shot-img', alt: a.name || 'Attachment', draggable: 'false', decoding: 'async' });
      var label = 'Open image ' + (i + 1) + ' of ' + atts.length + (a.name ? ': ' + a.name : '');
      var btn = el('button', {
        class: 't-shot is-loading', type: 'button', title: a.name || 'Open image',
        'aria-label': label, dataset: { tfocus: 'shot:' + it.key + ':' + i },
        'on:click': function (ev) {
          ev.stopPropagation();
          if (typeof A.openLightbox === 'function') {
            try { A.openLightbox(atts, i); } catch (err) { console.error('[PSP.timeline] lightbox failed:', err); }
          }
        }
      }, img, extra ? el('span', { class: 't-shot-more', 'aria-hidden': 'true', text: '+' + extra }) : null);
      wrap.appendChild(btn);
      Promise.resolve().then(function () { return A.getURL(a.id, true); }).then(function (url) {
        if (!url) { btn.classList.remove('is-loading'); btn.classList.add('is-missing'); btn.title = 'Image not stored on this computer'; return; }
        if (m !== me || me.gen !== gen) { URL.revokeObjectURL(url); return; }
        me.urls.push(url);
        img.onload = function () { btn.classList.remove('is-loading'); };
        img.onerror = function () { btn.classList.remove('is-loading'); btn.classList.add('is-missing'); };
        img.src = url;
      }, function () { btn.classList.remove('is-loading'); btn.classList.add('is-missing'); });
    });
    return wrap;
  }

  function unlockItem(it, ts) {
    var n = it.node;
    return setCat(el('li', { class: 't-item t-item-unlock' },
      dateCol(it.date),
      el('span', { class: 't-node', 'aria-hidden': 'true' }, '★'),
      el('article', { class: 't-card t-card-unlock' },
        el('div', { class: 't-card-top' },
          el('span', { class: 't-unlock-label', text: 'Tech unlocked' }),
          techChip(it, ts),
          el('span', { class: 't-kind', text: it.cat.label })),
        n.description ? el('p', { class: 't-unlock-desc' }, hl(n.description, ts)) : null)
    ), it.cat);
  }

  function emptyAll(data) {
    var s = data.stats;
    var note = s.entries && !data.items.length
      ? 'Your log entries have no valid dates yet, so they can’t be placed on the timeline.'
      : (s.inProgress ? plural(s.inProgress, 'tech is', 'techs are') + ' in progress — log your work on them to start the record.' : null);
    return el('div', { class: 't-empty' },
      el('div', { class: 't-empty-art', 'aria-hidden': 'true' },
        el('span', { class: 't-empty-orbit' }), el('span', { class: 't-empty-icon', text: '🛰️' })),
      el('h3', { class: 't-empty-title', text: 'No mission history yet' }),
      el('p', { class: 't-empty-text', text: 'The timeline fills itself from your engineering log and unlock dates.' }),
      note ? el('p', { class: 't-empty-text t-empty-note', text: note }) : null,
      el('ol', { class: 't-empty-steps' },
        el('li', null, el('b', { text: 'Pick a tech' }), ' in the tree to open its detail panel.'),
        el('li', null, el('b', { text: 'Add log entries' }), ' for builds, tests, flights and lessons learned.'),
        el('li', null, el('b', { text: 'Mark techs Unlocked' }), ' — each unlock becomes a milestone on your curve.')),
      el('button', { class: 'btn btn-primary', type: 'button', 'on:click': function () { close(); } }, 'Explore the tech tree'));
  }

  function emptyFiltered() {
    return el('div', { class: 't-empty t-empty-small' },
      el('div', { class: 't-empty-icon-sm', 'aria-hidden': 'true', text: '🔭' }),
      el('h3', { class: 't-empty-title', text: 'No events match these filters' }),
      el('p', { class: 't-empty-text', text: 'Try a different search term, another category, or turn both event types back on.' }),
      el('button', {
        class: 'btn', type: 'button', dataset: { tfocus: 'clear' },
        'on:click': function () {
          filters.query = ''; filters.cats.clear(); filters.types.log = true; filters.types.unlock = true;
          if (m) m.search.value = '';
          render({ keepScroll: false });
          if (m) m.search.focus();
        }
      }, 'Clear filters'));
  }

  /* ---------------- wiring ---------------- */

  function onState(p) {
    if (!m || (p && p.reason === 'layout') || renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(function () { renderQueued = false; render({ keepScroll: true }); });
  }

  function init() {
    if (inited) return;
    inited = true;
    bus.on('timeline:open', function () { open(); });
    bus.on('state:changed', onState);
  }

  // Safety net: if the app shell doesn't call init(), register after it had its chance.
  if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(init, 0); });
  }

  PSP.timeline = {
    init: init,
    open: open,
    close: function () { close(); },
    isOpen: function () { return !!m; }
  };
})(window.PSP);
