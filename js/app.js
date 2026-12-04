/* Petro Space Program — app shell: boot, topbar, search/filter, stats, legend, menus, shortcuts. See SPEC.md. */
(function (PSP) {
  'use strict';

  var util = PSP.util;
  var bus = PSP.bus;
  var el = util.el;

  var WELCOME_KEY = 'psp.techtree.welcomed';
  var LEGEND_KEY = 'psp.techtree.legendCollapsed';
  var STATE_KEYS = ['locked', 'available', 'in-progress', 'unlocked'];

  var dom = {};
  var filter = {
    query: '',
    categories: new Set(Object.keys(PSP.CATEGORIES)),
    states: new Set(STATE_KEYS)
  };
  var search = { results: [], active: -1 };

  /* ---------------- helpers ---------------- */
  function $(id) { return document.getElementById(id); }

  function hasStore() {
    return !!(PSP.store && typeof PSP.store.getAll === 'function');
  }

  function allNodes() {
    if (!hasStore()) return [];
    try { return PSP.store.getAll() || []; } catch (err) { console.error(err); return []; }
  }

  function stateOf(id) {
    try { return PSP.store.stateOf(id); } catch (err) { return 'locked'; }
  }

  function depthOf(id) {
    try { return PSP.store.depthOf(id); } catch (err) { return 0; }
  }

  function computeStats() {
    if (hasStore() && typeof PSP.store.stats === 'function') {
      try { return PSP.store.stats(); } catch (err) { console.error(err); }
    }
    var s = { total: 0, unlocked: 0, inProgress: 0, available: 0, locked: 0, byCategory: {} };
    allNodes().forEach(function (n) {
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

  function lsGet(key) {
    try { return window.localStorage.getItem(key); } catch (err) { return null; }
  }
  function lsSet(key, val) {
    try { window.localStorage.setItem(key, val); } catch (err) { /* storage unavailable */ }
  }

  function isTyping(target) {
    if (!target || target === document.body) return false;
    var tag = (target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
    return !!target.isContentEditable;
  }

  function modalOpen() {
    var root = $('modal-root');
    if (root && root.children.length > 0) return true;
    if (document.querySelector('dialog[open]')) return true;
    if (document.querySelector('.app-modal-backdrop')) return true;
    return false;
  }

  function stateLabel(key) {
    return (PSP.STATES[key] && PSP.STATES[key].label) || key;
  }

  function stateColor(key) {
    return (PSP.STATES[key] && PSP.STATES[key].color) || 'var(--text-dim)';
  }

  /** Keeps the topbar (and its dropdowns) above the toast layer while any dropdown is open. */
  function syncTopbarLayer() {
    var bar = $('topbar');
    if (!bar) return;
    var open = !!bar.querySelector('.menu:not([hidden]), .app-search-results:not([hidden])');
    bar.classList.toggle('app-menu-open', open);
  }

  /* ---------------- download / markdown export ---------------- */
  function download(filename, text, mime) {
    var blob = text instanceof Blob ? text : new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = el('a', { href: url, download: filename, style: { display: 'none' } });
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      a.remove();
      URL.revokeObjectURL(url);
    }, 1500);
  }

  function mdEscapeInline(s) {
    return String(s == null ? '' : s).replace(/([\\`*_\[\]<>|#])/g, '\\$1');
  }

  function exportMarkdown() {
    var nodes = allNodes();
    var byId = {};
    nodes.forEach(function (n) { byId[n.id] = n; });
    var title = currentTitle();
    var stats = computeStats();
    var pct = stats.total ? Math.round((stats.unlocked / stats.total) * 100) : 0;
    var lines = [];

    lines.push('# ' + mdEscapeInline(title) + ' — Engineering Log');
    lines.push('');
    lines.push('_Exported ' + util.formatDate(util.today()) + '_');
    lines.push('');
    lines.push('**Progress:** ' + stats.unlocked + ' / ' + stats.total + ' techs unlocked (' + pct + '%) · ' +
      stats.inProgress + ' in progress · ' + stats.available + ' available');
    lines.push('');

    // per-category progress table
    var catRows = Object.keys(PSP.CATEGORIES).map(function (key) {
      var bc = (stats.byCategory && stats.byCategory[key]) || { total: 0, unlocked: 0 };
      return { cat: PSP.CATEGORIES[key], bc: bc };
    }).filter(function (r) { return r.bc.total > 0; });
    if (catRows.length) {
      lines.push('| Category | Unlocked | Progress |');
      lines.push('|---|---:|---|');
      catRows.forEach(function (r) {
        var p = r.bc.total ? r.bc.unlocked / r.bc.total : 0;
        var filled = Math.round(p * 10);
        lines.push('| ' + r.cat.icon + ' ' + mdEscapeInline(r.cat.label) + ' | ' + r.bc.unlocked + ' / ' + r.bc.total +
          ' | `' + '█'.repeat(filled) + '░'.repeat(10 - filled) + '` ' + Math.round(p * 100) + '% |');
      });
      lines.push('');
    }

    // what can be worked on next
    var nextUp = nodes.filter(function (n) { return stateOf(n.id) === 'available'; })
      .sort(function (a, b) { return depthOf(a.id) - depthOf(b.id) || String(a.title).localeCompare(String(b.title)); });
    if (nextUp.length) {
      lines.push('**Up next (prerequisites met):** ' + nextUp.slice(0, 12).map(function (n) {
        return mdEscapeInline(n.title);
      }).join(', ') + (nextUp.length > 12 ? ', … (+' + (nextUp.length - 12) + ' more)' : ''));
      lines.push('');
    }

    var picked = nodes.filter(function (n) {
      var st = stateOf(n.id);
      return st === 'unlocked' || st === 'in-progress' || (n.log && n.log.length > 0);
    });

    if (!picked.length) {
      lines.push('_No techs unlocked, in progress or logged yet._');
      lines.push('');
      return lines.join('\n');
    }

    var rank = { unlocked: 0, 'in-progress': 1, available: 2, locked: 3 };
    var sortNodes = function (a, b) {
      var sa = rank[stateOf(a.id)] || 0;
      var sb = rank[stateOf(b.id)] || 0;
      if (sa !== sb) return sa - sb;
      var da = depthOf(a.id), db = depthOf(b.id);
      if (da !== db) return da - db;
      return String(a.title).localeCompare(String(b.title));
    };

    Object.keys(PSP.CATEGORIES).forEach(function (key) {
      var cat = PSP.CATEGORIES[key];
      var group = picked.filter(function (n) { return util.catOf(n).key === key; }).sort(sortNodes);
      if (!group.length) return;
      lines.push('## ' + cat.icon + ' ' + mdEscapeInline(cat.label));
      lines.push('');
      group.forEach(function (n) {
        var st = stateOf(n.id);
        lines.push('### ' + (n.icon || cat.icon) + ' ' + mdEscapeInline(n.title));
        lines.push('');
        var meta = ['**Status:** ' + stateLabel(st) + (st === 'unlocked' && n.unlockedAt ? ' (' + util.formatDate(n.unlockedAt) + ')' : '')];
        var reqs = (n.requires || []).map(function (r) {
          var t = mdEscapeInline(byId[r] ? byId[r].title : r);
          return stateOf(r) === 'unlocked' ? t + ' ✓' : t;
        });
        if (reqs.length) meta.push('**Requires:** ' + reqs.join(', '));
        if (n.tags && n.tags.length) meta.push('**Tags:** ' + n.tags.map(function (t) { return '`' + String(t).replace(/`/g, '') + '`'; }).join(' '));
        lines.push(meta.join('  \n'));
        lines.push('');
        if (n.description) {
          lines.push(String(n.description).trim());
          lines.push('');
        }
        if ((st === 'unlocked' || st === 'in-progress') && PSP.store.proofOf) {
          var pr = PSP.store.proofOf(n);
          var ck = function (b) { return b ? '[x]' : '[ ]'; };
          lines.push('**Unlock criteria:** ' + mdEscapeInline(PSP.store.criteriaOf(n).text));
          lines.push('');
          lines.push('- ' + ck(pr.artifact) + ' Artifact attached');
          lines.push('- ' + ck(pr.prediction) + ' Prediction vs. measured recorded');
          lines.push('- ' + ck(pr.reviewed) + ' Reviewed' + (pr.reviewer ? ' by ' + mdEscapeInline(pr.reviewer) : ''));
          lines.push('- ' + ck(!!pr.reflection.trim()) + ' Reflection' + (pr.reflection.trim() ? ': ' + mdEscapeInline(pr.reflection.replace(/\s+/g, ' ').trim()) : ''));
          lines.push('');
        }
        var log = (n.log || []).slice().sort(function (a, b) {
          return String(b.date || '').localeCompare(String(a.date || ''));
        });
        if (log.length) {
          lines.push('#### Log');
          lines.push('');
          log.forEach(function (e) {
            var head = '- **' + (e.date ? util.formatDate(e.date) : 'Undated') + '**' +
              (e.title ? ' — ' + mdEscapeInline(e.title) : '');
            lines.push(head);
            if (e.body) {
              String(e.body).replace(/\r\n?/g, '\n').split('\n').forEach(function (ln) {
                lines.push('  ' + ln);
              });
            }
            (e.links || []).forEach(function (link) {
              if (link) lines.push('  - <' + String(link).replace(/[<>\s]/g, '') + '>');
            });
          });
          lines.push('');
        }
      });
    });

    return lines.join('\n');
  }

  function downloadMarkdown() {
    try {
      var md = exportMarkdown();
      download('petro-space-program-log-' + util.today() + '.md', md, 'text/markdown;charset=utf-8');
      util.toast('Markdown log exported.', 'success');
    } catch (err) {
      console.error(err);
      util.toast('Could not export Markdown: ' + err.message, 'error');
    }
  }

  /* ---------------- small app modal ---------------- */
  /** Shows a modal with given content and buttons. buttons: [{text, value, class}] → Promise<value|null>
   *  The returned promise carries a `.close(value)` method so body controls can close it. */
  var FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), ' +
    'textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';

  /** Visible, tabbable elements inside root (in DOM order). */
  function focusablesIn(root) {
    if (!root) return [];
    return Array.prototype.filter.call(root.querySelectorAll(FOCUSABLE), function (n) {
      if (n.closest('[hidden], [inert]')) return false;
      return !!(n.offsetWidth || n.offsetHeight || n.getClientRects().length);
    });
  }

  /** Keeps Tab / Shift+Tab cycling inside root. Returns true when the event was handled. */
  function trapTab(e, root) {
    if (e.key !== 'Tab' || !root) return false;
    var items = focusablesIn(root);
    if (!items.length) { e.preventDefault(); root.focus(); return true; }
    var first = items[0], last = items[items.length - 1];
    var active = document.activeElement;
    var inside = root.contains(active);
    if (e.shiftKey && (active === first || !inside || active === root)) {
      e.preventDefault(); last.focus(); return true;
    }
    if (!e.shiftKey && (active === last || !inside)) {
      e.preventDefault(); first.focus(); return true;
    }
    return false;
  }

  /** Moves focus back to el if it's still in the document and focusable; otherwise to a sensible fallback. */
  function restoreFocus(target) {
    var ok = target && target !== document.body && typeof target.focus === 'function' &&
      document.contains(target) && !target.closest('[hidden], [inert]') && !target.disabled;
    try {
      if (ok) { target.focus({ preventScroll: true }); if (document.activeElement === target) return; }
    } catch (err) { /* ignore */ }
    // fallback: the more-menu button (most modals are opened from there) or the graph
    var fb = (dom.moreBtn && dom.moreBtn.offsetParent) ? dom.moreBtn : document.getElementById('graph');
    if (fb && typeof fb.focus === 'function') { try { fb.focus({ preventScroll: true }); } catch (err) { /* ignore */ } }
  }

  var modalStack = [];

  function appModal(title, bodyNodes, buttons, opts) {
    opts = opts || {};
    var closeFn = null;
    var promise = new Promise(function (resolve) {
      var prevFocus = document.activeElement;
      var done = false;
      var backdrop, dialog;
      var entry = {};
      var close = function (value) {
        if (done) return;
        done = true;
        document.removeEventListener('keydown', onKey, true);
        document.removeEventListener('focusin', onFocusIn, true);
        modalStack = modalStack.filter(function (m) { return m !== entry; });
        backdrop.remove();
        // only restore when this was the top-most modal (a stacked modal restores into the one below it)
        if (!document.querySelector('dialog[open]')) restoreFocus(prevFocus);
        resolve(value);
      };
      closeFn = close;
      var isTop = function () { return modalStack[modalStack.length - 1] === entry; };
      var onKey = function (e) {
        // a confirm dialog on top of this modal handles its own keys
        if (document.querySelector('dialog[open]') || !isTop()) return;
        if (e.key === 'Tab') { trapTab(e, dialog); return; }
        if (e.key !== 'Escape') return;
        e.preventDefault(); e.stopPropagation(); close(null);
      };
      var onFocusIn = function (e) {
        if (!isTop() || document.querySelector('dialog[open]')) return;
        if (dialog.contains(e.target)) return;
        var items = focusablesIn(dialog);
        (items[0] || dialog).focus();
      };
      var btnEls = (buttons || [{ text: 'Close', value: null, class: 'btn btn-primary' }]).map(function (b) {
        return el('button', { type: 'button', class: b.class || 'btn', 'on:click': function () { close(b.value); } }, b.text);
      });
      var titleId = util.uid('app-modal-title');
      dialog = el('div', {
        class: 'app-modal' + (opts.className ? ' ' + opts.className : ''), role: 'dialog', 'aria-modal': 'true',
        'aria-labelledby': titleId, tabindex: '-1'
      },
        el('h2', { id: titleId, text: title }),
        bodyNodes,
        el('div', { class: 'app-modal-actions' }, btnEls));
      backdrop = el('div', {
        class: 'app-modal-backdrop',
        'on:mousedown': function (e) { if (e.target === backdrop) close(null); }
      }, dialog);
      document.body.appendChild(backdrop);
      modalStack.push(entry);
      document.addEventListener('keydown', onKey, true);
      document.addEventListener('focusin', onFocusIn, true);
      var primary = btnEls[btnEls.length - 1];
      if (primary) primary.focus();
    });
    promise.close = function (value) { if (closeFn) closeFn(value === undefined ? null : value); };
    return promise;
  }

  var IS_MAC = /Mac|iPhone|iPad/i.test((navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || '');
  var MOD = IS_MAC ? '⌘' : 'Ctrl+';

  function showShortcuts() {
    var rows = [
      ['N', 'New tech'],
      ['F', 'Fit tree to view'],
      ['L', 'Open suggestion library'],
      ['T', 'Open the log timeline'],
      ['/', 'Focus search'],
      ['Enter', 'In search: jump to first match'],
      ['↑ ↓', 'In search: move through results'],
      ['Esc', 'Clear search / close menus & dialogs'],
      [MOD + 'Z', 'Undo'],
      [(IS_MAC ? '⌘⇧Z' : 'Ctrl+Shift+Z'), 'Redo'],
      IS_MAC ? null : ['Ctrl+Y', 'Redo (alternative)'],
      [MOD + 'S', 'Save to file'],
      [(IS_MAC ? '⌘⇧S' : 'Ctrl+Shift+S'), 'Save to a new file'],
      [MOD + 'O', 'Open a file'],
      ['?', 'Show this help'],
      ['Double-click', 'Edit a tech (or rename the tree title)'],
      ['Drag / wheel', 'Pan / zoom the tree']
    ];
    var dl = el('dl', { class: 'app-shortcuts' });
    rows.forEach(function (r) {
      if (!r) return;
      dl.appendChild(el('dt', null, el('kbd', { text: r[0] })));
      dl.appendChild(el('dd', { text: r[1] }));
    });
    appModal('Keyboard shortcuts', [dl, el('p', { class: 'app-modal-note', text: 'Undo / redo shortcuts act on text while you are typing in a field.' })]);
  }

  function showAbout() {
    var body = [
      el('p', null, el('strong', { text: 'Petro Space Program — Tech Tree & Engineering Log.' })),
      el('p', { text: 'A KSP-style skill tree of amateur rocketry and aerospace-engineering technologies. ' +
        'Unlock techs as you master them, keep dated log entries of your builds, flights and tests, ' +
        'and add your own techs or pull from the suggestion library.' }),
      el('p', { text: 'This is a local desktop app: it runs entirely on your computer and works fully offline. ' +
        'Your data is stored in this app’s own browser profile on this machine — nothing is uploaded anywhere.' }),
      el('p', { text: 'For a real backup, use File → Save (' + MOD + 'S) to keep your tree in a .psp.json file on disk ' +
        '(turn on Autosave to keep it updated), or Restore backup… to roll back to an automatic snapshot. ' +
        'You can also export a Markdown log or a portfolio page to share.' })
    ];
    appModal('About', body);
  }

  /* ---------------- boot ---------------- */
  /** optional modules (Round 2: files, timeline, portfolio) only log a warning when absent */
  function safeInit(name, optional) {
    var mod = PSP[name];
    if (!mod || typeof mod.init !== 'function') {
      if (optional) {
        console.warn('[PSP.app] optional module "' + name + '" is not available');
        return false;
      }
      console.error('[PSP.app] module "' + name + '" is missing or has no init()');
      util.toast('Failed to load the ' + name + ' module. Some features may be unavailable.', 'error');
      return false;
    }
    try {
      mod.init();
      return true;
    } catch (err) {
      console.error('[PSP.app] ' + name + '.init() failed:', err);
      util.toast('The ' + name + ' module failed to start: ' + (err && err.message ? err.message : err), 'error');
      return false;
    }
  }

  function boot() {
    // Stop a file dropped outside the panel from navigating the app window to that file.
    ['dragover', 'drop'].forEach(function (t) {
      window.addEventListener(t, function (e) {
        if (!e.defaultPrevented && e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0) e.preventDefault();
      });
    });
    dom.title = $('app-title');
    dom.search = $('search');
    dom.searchWrap = document.querySelector('.app-search');
    dom.filterBtn = $('filter-btn');
    dom.filterMenu = $('filter-menu');
    dom.stats = $('stats');
    dom.legend = $('legend');
    dom.moreBtn = $('btn-menu');
    dom.moreMenu = $('more-menu');
    dom.importFile = $('import-file');

    // store.init() may emit seed:refreshed, so listen before the modules start
    bus.on('seed:refreshed', onSeedRefreshed);

    safeInit('store');
    // attachments.js (Round 3) has no required init(); call it if it offers one, before panel/editor start
    if (PSP.attachments && typeof PSP.attachments.init === 'function') safeInit('attachments', true);
    ['graph', 'panel', 'editor'].forEach(function (name) { safeInit(name); });
    ['files', 'timeline', 'portfolio'].forEach(function (name) { safeInit(name, true); });

    var steps = [setupTitle, setupButtonLabels, setupSearch, setupFilter, setupStats, setupLegend,
      setupButtons, setupHistory, setupMoreMenu, setupMenusDismiss, setupKeyboard, setupToasts, setupConfirmFocus,
      setupBus, renderEmptyState];
    steps.forEach(function (fn) {
      try { fn(); } catch (err) { console.error('[PSP.app] setup step failed:', err); }
    });

    booted = true;
    flushSeedToast();
    welcome();
    unregisterOldSW();
  }

  /* ---------------- title ---------------- */
  /* store exposes getTitle() plus a `title` getter property (older drafts: title() function) */
  function currentTitle() {
    var t = '';
    if (hasStore()) {
      try {
        var s = PSP.store;
        if (typeof s.getTitle === 'function') t = s.getTitle();
        else if (typeof s.title === 'function') t = s.title();
        else if (typeof s.title === 'string') t = s.title;
      } catch (err) { /* fall through */ }
    }
    return String(t || '').trim() || 'Petro Space Program';
  }

  function renderTitle() {
    if (!dom.title) return;
    var t = currentTitle();
    dom.title.textContent = t;
    document.title = t + ' — Tech Tree';
  }

  function setupTitle() {
    if (!dom.title) return;
    dom.title.setAttribute('tabindex', '0');
    dom.title.setAttribute('role', 'button');
    dom.title.title = 'Double-click to rename';
    renderTitle();
    dom.title.addEventListener('dblclick', startRename);
    dom.title.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); startRename(); }
    });
  }

  function applyTitle(val, original) {
    val = String(val || '').trim();
    if (!val || val === original) return;
    try {
      PSP.store.setTitle(val);
      util.toast('Renamed to “' + currentTitle() + '”.', 'success');
    } catch (err) {
      console.error(err);
      util.toast('Could not rename: ' + err.message, 'error');
    }
  }

  /** Rename via a small dialog (used from the more-menu, e.g. on phones where the title is hidden). */
  function renameViaModal() {
    if (!hasStore()) return;
    var original = currentTitle();
    var input = el('input', {
      class: 'input app-modal-input', type: 'text', value: original, maxlength: '80', 'aria-label': 'Tree title'
    });
    var body = [el('p', { text: 'Shown in the top bar, the page title and your exports.' }), input];
    var pending = appModal('Rename tree', body, [
      { text: 'Cancel', value: null, class: 'btn btn-ghost' },
      { text: 'Rename', value: 'ok', class: 'btn btn-primary' }
    ]);
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        var modal = input.closest('.app-modal');
        var btn = modal && modal.querySelector('.app-modal-actions .btn-primary');
        if (btn) btn.click();
      }
    });
    input.focus();
    input.select();
    pending.then(function (v) {
      if (v === 'ok') { applyTitle(input.value, original); renderTitle(); }
    });
  }

  function startRename() {
    if (!dom.title || dom.title.hidden) return;
    if (!dom.title.offsetParent) { renameViaModal(); return; }
    var original = currentTitle();
    var input = el('input', {
      class: 'app-title-input', type: 'text', value: original, maxlength: '80', 'aria-label': 'Tree title'
    });
    var finished = false;
    var finish = function (commit) {
      if (finished) return;
      finished = true;
      var val = input.value.trim();
      input.remove();
      dom.title.hidden = false;
      if (commit) applyTitle(val, original);
      renderTitle();
      dom.title.focus();
    };
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); finish(true); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); }
    });
    input.addEventListener('blur', function () { finish(true); });
    dom.title.hidden = true;
    dom.title.parentNode.insertBefore(input, dom.title);
    input.focus();
    input.select();
  }

  /* ---------------- button labels (condensable) ---------------- */
  function setupButtonLabels() {
    var labelled = [
      ['btn-new', '＋', 'New Tech'],
      ['btn-fit', '⤢', 'Fit']
    ];
    labelled.forEach(function (spec) {
      var b = $(spec[0]);
      if (!b) return;
      b.textContent = '';
      b.appendChild(el('span', { 'aria-hidden': 'true', text: spec[1] }));
      b.appendChild(el('span', { class: 'app-btn-label', text: spec[2] }));
      b.setAttribute('aria-label', spec[2]);
    });
    if (dom.moreBtn) {
      dom.moreBtn.setAttribute('aria-label', 'More actions');
      dom.moreBtn.setAttribute('aria-expanded', 'false');
    }
  }

  /* ---------------- search ---------------- */
  function activeSet(set, total) {
    return set.size === total ? null : new Set(set);
  }

  function emitFilter() {
    bus.emit('filter:changed', {
      query: filter.query,
      categories: activeSet(filter.categories, Object.keys(PSP.CATEGORIES).length),
      states: activeSet(filter.states, STATE_KEYS.length)
    });
  }

  var emitFilterDebounced = util.debounce(emitFilter, 160);

  function matchScore(n, q) {
    var title = String(n.title || '').toLowerCase();
    if (title === q) return 100;
    if (title.indexOf(q) === 0) return 80;
    if (title.split(/[\s\-\/&]+/).some(function (w) { return w.indexOf(q) === 0; })) return 65;
    if (title.indexOf(q) >= 0) return 50;
    if ((n.tags || []).some(function (t) { return String(t).toLowerCase().indexOf(q) >= 0; })) return 35;
    if (String(n.id || '').indexOf(q) >= 0) return 30;
    if (util.catOf(n).label.toLowerCase().indexOf(q) >= 0) return 20;
    if (String(n.description || '').toLowerCase().indexOf(q) >= 0) return 10;
    return 0;
  }

  function findMatches(query, limit) {
    var q = String(query || '').trim().toLowerCase();
    if (!q) return [];
    var scored = [];
    allNodes().forEach(function (n) {
      if (!filter.categories.has(util.catOf(n).key)) return;
      if (!filter.states.has(stateOf(n.id))) return;
      var s = matchScore(n, q);
      if (s > 0) scored.push({ node: n, score: s });
    });
    scored.sort(function (a, b) {
      return b.score - a.score || String(a.node.title).localeCompare(String(b.node.title));
    });
    return scored.slice(0, limit || 8).map(function (x) { return x.node; });
  }

  function ensureResultsEl() {
    if (dom.results) return dom.results;
    dom.results = el('div', { class: 'app-search-results', id: 'app-search-results', role: 'listbox', hidden: true });
    dom.searchWrap.appendChild(dom.results);
    dom.search.setAttribute('aria-controls', 'app-search-results');
    dom.search.setAttribute('aria-autocomplete', 'list');
    return dom.results;
  }

  function hideResults() {
    if (dom.results) dom.results.hidden = true;
    syncTopbarLayer();
    search.active = -1;
    if (dom.search) dom.search.setAttribute('aria-expanded', 'false');
  }

  function renderResults() {
    if (!dom.searchWrap) return;
    var box = ensureResultsEl();
    var q = filter.query.trim();
    if (!q || document.activeElement !== dom.search) { hideResults(); return; }
    search.results = findMatches(q, 8);
    if (search.active >= search.results.length) search.active = search.results.length - 1;
    box.textContent = '';
    if (!search.results.length) {
      box.appendChild(el('div', { class: 'app-search-empty', text: 'No techs match “' + q + '”' }));
    } else {
      search.results.forEach(function (n, i) {
        var st = stateOf(n.id);
        var cat = util.catOf(n);
        box.appendChild(el('button', {
          type: 'button',
          role: 'option',
          tabindex: '-1',
          class: 'app-search-item' + (i === search.active ? ' is-active' : ''),
          'aria-selected': i === search.active ? 'true' : 'false',
          'on:mousedown': function (e) { e.preventDefault(); },
          'on:click': function () { chooseResult(n.id); }
        },
          el('span', { class: 'app-si-icon', 'aria-hidden': 'true', text: n.icon || cat.icon }),
          el('span', { class: 'app-si-title', text: n.title }),
          el('span', { class: 'app-si-state', text: stateLabel(st) }),
          el('span', { class: 'app-si-dot', style: { background: cat.color }, title: cat.label })
        ));
      });
    }
    box.hidden = false;
    syncTopbarLayer();
    dom.search.setAttribute('aria-expanded', 'true');
  }

  function chooseResult(id) {
    if (!id) return;
    hideResults();
    bus.emit('node:select', { id: id });
    bus.emit('node:focus', { id: id });
    if (dom.search) dom.search.blur();
  }

  function setSearchQuery(q, immediate) {
    filter.query = q;
    if (dom.search && dom.search.value !== q) dom.search.value = q;
    if (immediate) emitFilter(); else emitFilterDebounced();
  }

  function setupSearch() {
    if (!dom.search) return;
    dom.search.setAttribute('aria-label', 'Search techs');
    dom.search.setAttribute('aria-expanded', 'false');
    dom.search.addEventListener('input', function () {
      search.active = -1;
      setSearchQuery(dom.search.value, false);
      renderResults();
    });
    dom.search.addEventListener('focus', renderResults);
    dom.search.addEventListener('blur', function () { setTimeout(hideResults, 120); });
    dom.search.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (!search.results.length) return;
        e.preventDefault();
        var n = search.results.length;
        search.active = e.key === 'ArrowDown'
          ? (search.active + 1) % n
          : (search.active <= 0 ? n - 1 : search.active - 1);
        renderResults();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        var matches = search.results.length ? search.results : findMatches(dom.search.value, 1);
        var pick = matches[search.active >= 0 ? search.active : 0];
        setSearchQuery(dom.search.value, true);
        if (pick) chooseResult(pick.id);
        else if (filter.query.trim()) util.toast('No techs match “' + filter.query.trim() + '”.', 'warn');
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (dom.search.value) {
          setSearchQuery('', true);
          hideResults();
        } else {
          dom.search.blur();
        }
      }
    });
  }

  /* ---------------- filter menu ---------------- */
  function activeFilterCount() {
    var c = 0;
    var catTotal = Object.keys(PSP.CATEGORIES).length;
    if (filter.categories.size !== catTotal) c += catTotal - filter.categories.size;
    if (filter.states.size !== STATE_KEYS.length) c += STATE_KEYS.length - filter.states.size;
    return c;
  }

  function renderFilterBtn() {
    if (!dom.filterBtn) return;
    var count = activeFilterCount();
    dom.filterBtn.textContent = '';
    dom.filterBtn.appendChild(el('span', { 'aria-hidden': 'true', text: '⏷' }));
    dom.filterBtn.appendChild(el('span', { class: 'app-filter-label', text: 'Filter' }));
    if (count) dom.filterBtn.appendChild(el('span', { class: 'app-filter-count', text: String(count) }));
    dom.filterBtn.classList.toggle('is-active', count > 0);
    dom.filterBtn.setAttribute('aria-label', count ? 'Filter (' + count + ' hidden groups)' : 'Filter');
  }

  function checkRow(label, checked, swatchColor, swatchClass, onChange) {
    var input = el('input', { type: 'checkbox' });
    input.checked = checked;
    input.addEventListener('change', function () { onChange(input.checked); });
    return el('label', { class: 'menu-check' },
      input,
      el('span', { text: label }),
      swatchColor ? el('span', { class: 'app-swatch ' + (swatchClass || ''), style: { background: swatchColor, color: swatchColor } }) : null);
  }

  function toggleIn(set, key, on) {
    if (on) set.add(key); else set.delete(key);
    renderFilterBtn();
    emitFilter();
    if (document.activeElement === dom.search) renderResults();
  }

  function renderFilterMenu() {
    var m = dom.filterMenu;
    if (!m) return;
    m.textContent = '';
    m.setAttribute('role', 'dialog');
    m.setAttribute('aria-label', 'Filter techs');

    m.appendChild(el('div', { class: 'menu-heading', text: 'Categories' }));
    Object.keys(PSP.CATEGORIES).forEach(function (key) {
      var cat = PSP.CATEGORIES[key];
      m.appendChild(checkRow(cat.icon + '  ' + cat.label, filter.categories.has(key), cat.color, '', function (on) {
        toggleIn(filter.categories, key, on);
      }));
    });

    m.appendChild(el('div', { class: 'menu-sep', role: 'separator' }));
    m.appendChild(el('div', { class: 'menu-heading', text: 'State' }));
    STATE_KEYS.forEach(function (key) {
      m.appendChild(checkRow(stateLabel(key), filter.states.has(key), stateColor(key), 'round', function (on) {
        toggleIn(filter.states, key, on);
      }));
    });

    m.appendChild(el('div', { class: 'menu-sep', role: 'separator' }));
    m.appendChild(el('div', { class: 'menu-footer' },
      el('button', {
        type: 'button', class: 'btn btn-ghost btn-sm', 'on:click': function () {
          filter.categories = new Set(Object.keys(PSP.CATEGORIES));
          filter.states = new Set(STATE_KEYS);
          renderFilterMenu();
          renderFilterBtn();
          emitFilter();
        }
      }, 'Reset'),
      el('button', {
        type: 'button', class: 'btn btn-sm', 'on:click': function () { closeMenu(dom.filterMenu, dom.filterBtn); }
      }, 'Done')
    ));
  }

  function setupFilter() {
    if (!dom.filterBtn || !dom.filterMenu) return;
    dom.filterBtn.setAttribute('aria-expanded', 'false');
    dom.filterBtn.setAttribute('aria-controls', 'filter-menu');
    renderFilterBtn();
    renderFilterMenu();
    dom.filterBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      toggleMenu(dom.filterMenu, dom.filterBtn);
    });
  }

  /* ---------------- menus (open/close) ---------------- */
  var openMenus = [];

  function openMenu(menu, btn) {
    closeAllMenus();
    menu.hidden = false;
    syncTopbarLayer();
    if (btn) btn.setAttribute('aria-expanded', 'true');
    openMenus.push({ menu: menu, btn: btn });
    var first = menu.querySelector('input, button');
    if (first) first.focus({ preventScroll: true });
  }

  function closeMenu(menu, btn, restoreFocus) {
    if (!menu || menu.hidden) return;
    menu.hidden = true;
    syncTopbarLayer();
    if (btn) btn.setAttribute('aria-expanded', 'false');
    openMenus = openMenus.filter(function (m) { return m.menu !== menu; });
    if (restoreFocus !== false && btn && menu.contains(document.activeElement)) btn.focus();
  }

  function toggleMenu(menu, btn) {
    if (menu.hidden) openMenu(menu, btn); else closeMenu(menu, btn);
  }

  function closeAllMenus(restoreFocus) {
    openMenus.slice().forEach(function (m) { closeMenu(m.menu, m.btn, restoreFocus); });
    return true;
  }

  function setupMenusDismiss() {
    document.addEventListener('pointerdown', function (e) {
      openMenus.slice().forEach(function (m) {
        if (m.menu.contains(e.target) || (m.btn && m.btn.contains(e.target))) return;
        closeMenu(m.menu, m.btn, false);
      });
      if (dom.searchWrap && dom.results && !dom.results.hidden && !dom.searchWrap.contains(e.target)) hideResults();
    });
  }

  /* ---------------- stats ---------------- */
  function setupStats() {
    if (!dom.stats) return;
    dom.stats.textContent = '';
    dom.statsCount = el('span', { class: 'app-stats-count' });
    dom.statsPct = el('span', { class: 'app-stats-pct' });
    dom.barProgress = el('span', { class: 'app-bar-progress' });
    dom.barUnlocked = el('span', { class: 'app-bar-unlocked' });
    dom.stats.appendChild(el('div', { class: 'app-stats-row' }, dom.statsCount, dom.statsPct));
    dom.stats.appendChild(el('div', {
      class: 'app-stats-bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100'
    }, dom.barProgress, dom.barUnlocked));
    dom.statsBar = dom.stats.querySelector('.app-stats-bar');
    renderStats();
  }

  function renderStats() {
    if (!dom.statsCount) return;
    var s = computeStats();
    var pct = s.total ? (s.unlocked / s.total) * 100 : 0;
    var progPct = s.total ? ((s.unlocked + s.inProgress) / s.total) * 100 : 0;
    dom.statsCount.textContent = '';
    dom.statsCount.appendChild(el('b', { text: String(s.unlocked) }));
    dom.statsCount.appendChild(document.createTextNode(' / ' + s.total + ' '));
    dom.statsCount.appendChild(el('span', { class: 'app-stats-label', text: 'unlocked' }));
    dom.statsPct.textContent = Math.round(pct) + '%';
    dom.barUnlocked.style.width = pct.toFixed(2) + '%';
    dom.barProgress.style.width = progPct.toFixed(2) + '%';
    dom.statsBar.setAttribute('aria-valuenow', String(Math.round(pct)));
    dom.statsBar.setAttribute('aria-label', Math.round(pct) + '% of techs unlocked');
    dom.stats.title = s.unlocked + ' unlocked · ' + s.inProgress + ' in progress · ' +
      s.available + ' available · ' + s.locked + ' locked';
  }

  /* ---------------- legend ---------------- */
  function setupLegend() {
    if (!dom.legend) return;
    var pref = lsGet(LEGEND_KEY);
    // small viewports: always start collapsed so the legend doesn't bury the tree (every load, not just first run)
    var small = window.matchMedia && window.matchMedia('(max-width: 1099.98px), (max-height: 759.98px)').matches;
    if (small || pref === '1') dom.legend.classList.add('collapsed');
    renderLegend();
  }

  function renderLegend() {
    var lg = dom.legend;
    if (!lg) return;
    var collapsed = lg.classList.contains('collapsed');
    var s = computeStats();
    lg.textContent = '';
    lg.setAttribute('aria-label', 'Legend');

    var head = el('button', {
      type: 'button', class: 'app-legend-head', 'aria-expanded': collapsed ? 'false' : 'true',
      'on:click': function () {
        var now = !lg.classList.contains('collapsed');
        lg.classList.toggle('collapsed', now);
        head.setAttribute('aria-expanded', now ? 'false' : 'true');
        lsSet(LEGEND_KEY, now ? '1' : '0');
      }
    }, el('span', { text: 'Legend' }), el('span', { class: 'app-legend-caret', 'aria-hidden': 'true', text: '▾' }));
    lg.appendChild(head);

    var catList = el('ul', { class: 'app-legend-list' });
    Object.keys(PSP.CATEGORIES).forEach(function (key) {
      var cat = PSP.CATEGORIES[key];
      var bc = (s.byCategory && s.byCategory[key]) || { total: 0, unlocked: 0 };
      catList.appendChild(el('li', { title: cat.label + ': ' + bc.unlocked + ' of ' + bc.total + ' unlocked' },
        el('span', { class: 'app-swatch', style: { background: cat.color, color: cat.color } }),
        el('span', { class: 'app-legend-label', text: cat.label }),
        el('span', { class: 'app-legend-n', text: bc.unlocked + '/' + bc.total })));
    });

    var stateList = el('ul', { class: 'app-legend-list' });
    var counts = { locked: s.locked, available: s.available, 'in-progress': s.inProgress, unlocked: s.unlocked };
    STATE_KEYS.forEach(function (key) {
      var c = stateColor(key);
      stateList.appendChild(el('li', null,
        el('span', { class: 'app-swatch round' + (key === 'available' ? ' ring' : ''), style: { background: c, color: c } }),
        el('span', { class: 'app-legend-label', text: stateLabel(key) }),
        el('span', { class: 'app-legend-n', text: String(counts[key] || 0) })));
    });

    lg.appendChild(el('div', { class: 'app-legend-body' },
      el('div', { class: 'app-legend-section' }, catList),
      el('div', { class: 'app-legend-section' }, stateList)));
  }

  /* ---------------- actions ---------------- */
  function doRelayout() {
    if (!hasStore()) return;
    util.confirm('Reset all manually positioned techs back to the automatic layout?', { okText: 'Auto-layout' })
      .then(function (ok) {
        if (!ok) return;
        try {
          PSP.store.clearAllPos();
          bus.emit('view:fit', {});
          util.toast('Layout reset.', 'success');
        } catch (err) {
          console.error(err);
          util.toast('Could not reset layout: ' + err.message, 'error');
        }
      });
  }

  function doExport() {
    if (!hasStore()) return;
    try {
      var name = 'petro-space-program-techtree-' + util.today() + '.json';
      if (PSP.files && typeof PSP.files.serialize === 'function') {
        // includes log images when PSP.attachments is available
        Promise.resolve(PSP.files.serialize()).then(function (text) {
          download(name, text, 'application/json');
          util.toast('Tree exported as JSON.', 'success');
        }).catch(function (err) {
          console.error(err);
          util.toast('Export failed: ' + (err && err.message || err), 'error');
        });
        return;
      }
      var json = PSP.store.exportJSON();
      download(name, json, 'application/json');
      util.toast('Tree exported as JSON.', 'success');
    } catch (err) {
      console.error(err);
      util.toast('Export failed: ' + err.message, 'error');
    }
  }

  function doImportPick() {
    if (!dom.importFile) return;
    dom.importFile.value = '';
    dom.importFile.click();
  }

  function readFileText(file) {
    if (typeof file.text === 'function') return file.text();
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(String(r.result)); };
      r.onerror = function () { reject(r.error || new Error('Could not read file')); };
      r.readAsText(file);
    });
  }

  function handleImportFile() {
    var file = dom.importFile.files && dom.importFile.files[0];
    if (!file || !hasStore()) return;
    readFileText(file).then(function (text) {
      var data;
      try { data = JSON.parse(String(text).replace(/^\uFEFF/, '')); } catch (err) { throw new Error('That file is not valid JSON.'); }
      var list = Array.isArray(data) ? data : (data && typeof data === 'object' && Array.isArray(data.nodes) ? data.nodes : null);
      if (!list) throw new Error('That file is not a Petro Space Program tech-tree export.');
      var fileTitle = !Array.isArray(data) && typeof data.title === 'string' ? data.title.trim() : '';
      var summary = 'This file contains ' + list.length + ' tech' + (list.length === 1 ? '' : 's') +
        (fileTitle ? ' (“' + fileTitle + '”)' : '') + '.';
      return appModal('Import “' + file.name + '”', [
        el('p', { text: summary }),
        el('p', null, el('strong', { text: 'Replace' }), ' wipes your current tree and loads the file.'),
        el('p', null, el('strong', { text: 'Merge' }), ' adds new techs from the file and updates matching ones, keeping everything else.')
      ], [
        { text: 'Cancel', value: null, class: 'btn btn-ghost' },
        { text: 'Replace tree', value: 'replace', class: 'btn btn-danger' },
        { text: 'Merge', value: 'merge', class: 'btn btn-primary' }
      ]).then(function (mode) {
        if (!mode) return;
        if (PSP.files && typeof PSP.files.importText === 'function') {
          return Promise.resolve(PSP.files.importText(data, file.name, mode, true)).then(function (r) { return finish(r || {}, mode); });
        }
        return finish(PSP.store.importData(data, mode) || {}, mode);
      }).then(function () {});
      function finish(res, mode) {
        var msg = (mode === 'replace' ? 'Tree replaced' : 'Merged') + ': ' +
          (res.added || 0) + ' added, ' + (res.updated || 0) + ' updated';
        if (res.skipped) msg += ', ' + res.skipped + ' skipped (invalid)';
        if (res.droppedEdges) msg += '. ' + res.droppedEdges + ' broken prerequisite link' + (res.droppedEdges === 1 ? ' was' : 's were') + ' removed';
        util.toast(msg + '.', 'success');
        renderTitle();
        bus.emit('node:select', { id: null });
        bus.emit('view:fit', {});
      }
    }).catch(function (err) {
      console.warn('[PSP.app] import failed:', err);
      var m = String(err && err.message ? err.message : err);
      if (!/[.!?]$/.test(m)) m += '.';
      util.toast('Import failed: ' + m, 'error');
    }).then(function () {
      dom.importFile.value = '';
    });
  }

  function doReset() {
    if (!hasStore()) return;
    util.confirm('Reset to the default tree?\n\nThis deletes ALL your progress, custom techs and log entries. ' +
      'Consider exporting a backup first.', { okText: 'Reset everything', danger: true })
      .then(function (ok) {
        if (!ok) return;
        try {
          PSP.store.resetToSeed();
          renderTitle();
          bus.emit('node:select', { id: null });
          bus.emit('view:fit', {});
          util.toast('Tree reset to defaults.', 'success');
        } catch (err) {
          console.error(err);
          util.toast('Reset failed: ' + err.message, 'error');
        }
      });
  }

  function setupButtons() {
    var on = function (id, fn) {
      var b = $(id);
      if (b) b.addEventListener('click', fn);
    };
    on('btn-new', function () { bus.emit('node:new', {}); });
    on('btn-library', function () { bus.emit('library:open', {}); });
    on('btn-fit', function () { bus.emit('view:fit', {}); });
    on('btn-relayout', doRelayout);
    on('btn-export', doExport);
    on('btn-import', doImportPick);
    if (dom.importFile) dom.importFile.addEventListener('change', handleImportFile);
  }

  /* ---------------- undo / redo ---------------- */
  var histState = { canUndo: false, canRedo: false };

  function hasHistory() {
    return hasStore() && typeof PSP.store.undo === 'function' && typeof PSP.store.redo === 'function';
  }

  function readHistory() {
    if (!hasHistory()) return { canUndo: false, canRedo: false };
    var s = PSP.store;
    try {
      return {
        canUndo: typeof s.canUndo === 'function' ? !!s.canUndo() : true,
        canRedo: typeof s.canRedo === 'function' ? !!s.canRedo() : true
      };
    } catch (err) { return { canUndo: false, canRedo: false }; }
  }

  function renderHistory(h) {
    if (h) histState = { canUndo: !!h.canUndo, canRedo: !!h.canRedo };
    var pairs = [[dom.undoBtn, histState.canUndo], [dom.redoBtn, histState.canRedo],
      [dom.undoItem, histState.canUndo], [dom.redoItem, histState.canRedo]];
    pairs.forEach(function (p) { if (p[0]) p[0].disabled = !p[1]; });
  }

  /** One short-lived toast, reused for rapid repeats so undo spam doesn't stack toasts. */
  var quickToast = { el: null, timer: 0 };
  function flashToast(message) {
    var root = $('toasts');
    if (!root) return;
    var t = quickToast.el;
    if (!t || !t.isConnected || t.dataset.dismissing) {
      t = quickToast.el = el('div', { class: 'toast toast-info app-toast-quick', role: 'status' });
      root.appendChild(t);
      requestAnimationFrame(function () { t.classList.add('show'); });
    }
    t.textContent = message;
    clearTimeout(quickToast.timer);
    quickToast.timer = setTimeout(function () {
      if (quickToast.el === t) quickToast.el = null;
      dismissToast(t);
    }, 1100);
  }

  function doUndo() {
    if (!hasHistory()) { flashToast('Undo is unavailable'); return; }
    var ok = false;
    try { ok = PSP.store.undo(); } catch (err) { console.error(err); util.toast('Undo failed: ' + err.message, 'error'); return; }
    flashToast(ok ? '↶ Undid' : 'Nothing to undo');
    renderHistory(readHistory());
  }

  function doRedo() {
    if (!hasHistory()) { flashToast('Redo is unavailable'); return; }
    var ok = false;
    try { ok = PSP.store.redo(); } catch (err) { console.error(err); util.toast('Redo failed: ' + err.message, 'error'); return; }
    flashToast(ok ? '↷ Redid' : 'Nothing to redo');
    renderHistory(readHistory());
  }

  function setupHistory() {
    dom.undoBtn = $('btn-undo');
    dom.redoBtn = $('btn-redo');
    if (dom.undoBtn) {
      dom.undoBtn.setAttribute('aria-label', 'Undo');
      dom.undoBtn.title = 'Undo (' + MOD + 'Z)';
      dom.undoBtn.addEventListener('click', doUndo);
    }
    if (dom.redoBtn) {
      dom.redoBtn.setAttribute('aria-label', 'Redo');
      dom.redoBtn.title = 'Redo (' + (IS_MAC ? '⌘⇧Z' : 'Ctrl+Shift+Z') + ')';
      dom.redoBtn.addEventListener('click', doRedo);
    }
    bus.on('history:changed', function (p) {
      renderHistory(p && typeof p.canUndo === 'boolean' ? p : readHistory());
    });
    renderHistory(readHistory());
  }

  /* ---------------- file / timeline / portfolio / backups ---------------- */
  function hasFiles() { return !!(PSP.files && typeof PSP.files.save === 'function'); }

  function fileAction(evt) {
    if (!hasFiles()) {
      util.toast('Saving to a file isn’t available in this build. Use Export JSON instead.', 'warn');
      return;
    }
    bus.emit(evt, {});
  }

  function getAutosave() {
    try { return !!(PSP.files && typeof PSP.files.getAutosave === 'function' && PSP.files.getAutosave()); }
    catch (err) { return false; }
  }

  function setAutosave(on) {
    if (!PSP.files || typeof PSP.files.setAutosave !== 'function') return;
    try { PSP.files.setAutosave(!!on); } catch (err) {
      console.error(err);
      util.toast('Could not change autosave: ' + err.message, 'error');
    }
    syncAutosaveCheck();
  }

  function syncAutosaveCheck() {
    if (dom.autosaveCheck) dom.autosaveCheck.checked = getAutosave();
  }

  function openTimeline() {
    if (!PSP.timeline) { util.toast('The log timeline isn’t available in this build.', 'warn'); return; }
    closeAllMenus(false);
    bus.emit('timeline:open', {});
  }

  function exportPortfolio() {
    if (!PSP.portfolio) { util.toast('Portfolio export isn’t available in this build.', 'warn'); return; }
    bus.emit('portfolio:export', {});
  }

  function formatBackupTime(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso || 'Unknown time');
    var datePart = util.formatDate(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'));
    var timePart = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return datePart + ', ' + timePart;
  }

  function relTime(iso) {
    var ms = Date.now() - new Date(iso).getTime();
    if (!isFinite(ms) || ms < 0) return '';
    var m = Math.round(ms / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return m + ' min ago';
    var h = Math.round(m / 60);
    if (h < 48) return h + ' h ago';
    return Math.round(h / 24) + ' days ago';
  }

  function showBackups() {
    var s = PSP.store;
    if (!hasStore() || typeof s.listBackups !== 'function' || typeof s.restoreBackup !== 'function') {
      util.toast('Automatic backups aren’t available in this build.', 'warn');
      return;
    }
    var list = [];
    try { list = (s.listBackups() || []).slice(); } catch (err) { console.error(err); }
    list.sort(function (a, b) { return String(b.at || '').localeCompare(String(a.at || '')); });

    var modal;
    var body = [el('p', { text: 'Automatic snapshots of your tree, kept in this app’s storage (up to 10, taken every few minutes ' +
      'while you work and before imports or resets). Restoring replaces the current tree — you can undo it.' })];
    if (!list.length) {
      body.push(el('div', { class: 'app-backup-empty', text: 'No automatic backups yet. They appear after you’ve been making changes for a while.' }));
    } else {
      var ul = el('ul', { class: 'app-backup-list', role: 'list' });
      list.forEach(function (b) {
        var count = typeof b.count === 'number' ? b.count + ' tech' + (b.count === 1 ? '' : 's') : '';
        ul.appendChild(el('li', { class: 'app-backup-item' },
          el('div', { class: 'app-backup-info' },
            el('span', { class: 'app-backup-date', text: formatBackupTime(b.at) }),
            el('span', { class: 'app-backup-meta', text: [relTime(b.at), count].filter(Boolean).join(' · ') })),
          el('button', {
            type: 'button', class: 'btn btn-sm', 'on:click': function () {
              util.confirm('Restore the backup from ' + formatBackupTime(b.at) + (count ? ' (' + count + ')' : '') + '?\n\n' +
                'Your current tree will be replaced. You can undo this with ' + MOD + 'Z.', { okText: 'Restore backup', danger: true })
                .then(function (ok) {
                  if (!ok) return;
                  try {
                    s.restoreBackup(b.id);
                    if (modal) modal.close(null);
                    renderTitle();
                    bus.emit('node:select', { id: null });
                    bus.emit('view:fit', {});
                    util.toast('Backup restored.', 'success');
                  } catch (err) {
                    console.error(err);
                    util.toast('Could not restore backup: ' + err.message, 'error');
                  }
                });
            }
          }, 'Restore')));
      });
      body.push(ul);
    }
    modal = appModal('Restore backup', body, null, { className: 'app-modal-wide' });
  }

  /* ---------------- seed refresh / image cleanup ---------------- */
  function plural(n, word) { return n + ' ' + word + (n === 1 ? '' : 's'); }

  function refreshSeedText() {
    if (!hasStore() || typeof PSP.store.refreshSeedText !== 'function') {
      util.toast('Refreshing tech descriptions isn’t available in this build.', 'warn');
      return;
    }
    var res;
    try { res = PSP.store.refreshSeedText() || {}; } catch (err) {
      console.error(err);
      util.toast('Could not refresh tech descriptions: ' + err.message, 'error');
      return;
    }
    var updated = res.updated | 0, added = res.added | 0;
    if (!updated && !added) {
      util.toast('All built-in tech descriptions are already up to date.', 'info');
      return;
    }
    var parts = [];
    if (updated) parts.push(plural(updated, 'tech') + ' updated');
    if (added) parts.push(plural(added, 'new tech') + ' added');
    util.toast('Tech descriptions refreshed: ' + parts.join(', ') + '. Your own edits were kept.', 'success');
  }

  function cleanupImages() {
    var att = PSP.attachments;
    if (!att || typeof att.gc !== 'function') {
      util.toast('Image attachments aren’t available in this build.', 'warn');
      return;
    }
    util.confirm('Delete stored images that no log entry uses anymore?\n\n' +
      'Images from entries you might still bring back with Undo will be gone for good.', { okText: 'Clean up' })
      .then(function (ok) {
        if (!ok) return null;
        return Promise.resolve(att.gc()).then(function (count) {
          count = count | 0;
          util.toast(count ? 'Removed ' + plural(count, 'unused image') + '.' : 'No unused images found.', count ? 'success' : 'info');
        });
      })
      .catch(function (err) {
        console.error(err);
        util.toast('Image cleanup failed: ' + (err && err.message ? err.message : err), 'error');
      });
  }

  /* seed:refreshed fires from store.init() during boot: hold the toast until the UI is up */
  var booted = false;
  var pendingSeed = null;
  function onSeedRefreshed(p) {
    p = p || {};
    if ((p.updated | 0) <= 0 && (p.added | 0) <= 0) return;
    pendingSeed = p;
    if (booted) flushSeedToast();
  }
  function flushSeedToast() {
    if (!pendingSeed) return;
    var p = pendingSeed;
    pendingSeed = null;
    var updated = p.updated | 0, added = p.added | 0;
    var msg = updated ? 'Updated ' + plural(updated, 'tech description') : '';
    if (added) msg += (msg ? ' · ' : '') + 'Added ' + plural(added, 'new tech');
    setTimeout(function () { util.toast(msg, 'info'); }, 900);
  }

  /* ---------------- more menu ---------------- */
  function setupMoreMenu() {
    var m = dom.moreMenu;
    if (!m || !dom.moreBtn) return;
    m.textContent = '';
    m.setAttribute('role', 'menu');
    dom.moreBtn.setAttribute('aria-controls', 'more-menu');

    var item = function (icon, label, fn, opts) {
      opts = opts || {};
      var b = el('button', {
        type: 'button', role: 'menuitem',
        class: 'menu-item' + (opts.danger ? ' menu-danger' : '') + (opts.compact ? ' ' + (opts.compact === true ? 'app-compact-only' : opts.compact) : ''),
        'on:click': function () { closeMenu(m, dom.moreBtn, false); fn(); }
      },
        el('span', { class: 'menu-icon', 'aria-hidden': 'true', text: icon }),
        el('span', { text: label }),
        opts.kbd ? el('kbd', { class: 'menu-kbd', text: opts.kbd }) : null);
      if (opts.disabled) b.disabled = true;
      return b;
    };
    var heading = function (text) { return el('div', { class: 'menu-heading', role: 'presentation', text: text }); };
    var sep = function (cls) { return el('div', { class: 'menu-sep' + (cls ? ' ' + cls : ''), role: 'separator' }); };
    var noFiles = !hasFiles();

    // File
    m.appendChild(heading('File'));
    m.appendChild(item('📂', 'Open file…', function () { fileAction('file:open'); }, { kbd: MOD + 'O', disabled: noFiles }));
    m.appendChild(item('💾', 'Save', function () { fileAction('file:save'); }, { kbd: MOD + 'S', disabled: noFiles }));
    m.appendChild(item('📄', 'Save as…', function () { fileAction('file:saveAs'); }, { disabled: noFiles }));
    dom.autosaveCheck = el('input', { type: 'checkbox', role: 'menuitemcheckbox' });
    dom.autosaveCheck.checked = getAutosave();
    dom.autosaveCheck.disabled = noFiles || typeof PSP.files.setAutosave !== 'function';
    dom.autosaveCheck.addEventListener('change', function () { setAutosave(dom.autosaveCheck.checked); });
    var autosaveRow = el('label', { class: 'menu-check app-menu-autosave', title: 'Keep the linked file updated automatically after every change' },
      dom.autosaveCheck, el('span', { text: 'Autosave to file' }));
    if (dom.autosaveCheck.disabled) autosaveRow.classList.add('is-disabled');
    m.appendChild(autosaveRow);
    m.appendChild(item('⬇️', 'Export JSON', doExport, { compact: true }));
    m.appendChild(item('⬆️', 'Import JSON', doImportPick, { compact: true }));
    m.appendChild(item('📝', 'Export as Markdown log', downloadMarkdown));
    m.appendChild(item('🖨️', 'Print / save PDF', function () { window.print(); }));

    // Edit
    m.appendChild(sep());
    m.appendChild(heading('Edit'));
    dom.undoItem = item('↶', 'Undo', doUndo, { kbd: MOD + 'Z' });
    dom.redoItem = item('↷', 'Redo', doRedo, { kbd: IS_MAC ? '⌘⇧Z' : 'Ctrl+Shift+Z' });
    m.appendChild(dom.undoItem);
    m.appendChild(dom.redoItem);
    m.appendChild(item('✏️', 'Rename tree…', renameViaModal));
    m.appendChild(item('🧭', 'Auto-layout', doRelayout, { compact: true }));

    // View
    m.appendChild(sep());
    m.appendChild(heading('View'));
    m.appendChild(item('📚', 'Suggestion library', function () { bus.emit('library:open', {}); }, { compact: 'app-compact-lib', kbd: 'L' }));
    m.appendChild(item('🗓️', 'Log timeline', openTimeline, { kbd: 'T', disabled: !PSP.timeline }));
    m.appendChild(item('🌐', 'Export portfolio page', exportPortfolio, { disabled: !PSP.portfolio }));

    // Data upkeep
    m.appendChild(sep());
    m.appendChild(heading('Data'));
    m.appendChild(item('🕘', 'Restore backup…', showBackups, { disabled: !(hasStore() && typeof PSP.store.listBackups === 'function') }));
    m.appendChild(item('🔄', 'Refresh tech descriptions', refreshSeedText, { disabled: !(hasStore() && typeof PSP.store.refreshSeedText === 'function') }));
    m.appendChild(item('🧹', 'Clean up unused images', cleanupImages, { disabled: !(PSP.attachments && typeof PSP.attachments.gc === 'function') }));

    m.appendChild(sep());
    m.appendChild(item('⌨️', 'Keyboard shortcuts', showShortcuts, { kbd: '?' }));
    m.appendChild(item('ℹ️', 'About', showAbout));
    m.appendChild(sep());
    m.appendChild(item('⚠️', 'Reset to default tree', doReset, { danger: true }));
    renderHistory();

    dom.moreBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (m.hidden) { syncAutosaveCheck(); renderHistory(readHistory()); }
      toggleMenu(m, dom.moreBtn);
    });
    bus.on('file:status', function (p) {
      if (dom.autosaveCheck && p && typeof p.autosave === 'boolean') dom.autosaveCheck.checked = p.autosave;
    });
    m.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      var items = Array.prototype.filter.call(m.querySelectorAll('.menu-item:not(:disabled), .menu-check input:not(:disabled)'), function (b) {
        return b.offsetParent !== null;
      });
      if (!items.length) return;
      e.preventDefault();
      var i = items.indexOf(document.activeElement);
      i = e.key === 'ArrowDown' ? (i + 1) % items.length : (i <= 0 ? items.length - 1 : i - 1);
      items[i].focus();
    });
  }

  /* ---------------- keyboard ---------------- */
  /** Ctrl/Cmd shortcuts. Returns true when handled. */
  function handleModShortcut(e) {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return false;
    var k = String(e.key || '').toLowerCase();
    var typing = isTyping(e.target);
    if (k === 's') {
      // always swallow the browser's "Save page" dialog
      e.preventDefault();
      if (e.repeat) return true;
      closeAllMenus(false);
      fileAction(e.shiftKey ? 'file:saveAs' : 'file:save');
      return true;
    }
    if (k === 'o') {
      e.preventDefault();
      if (e.repeat || modalOpen()) return true;
      closeAllMenus(false);
      fileAction('file:open');
      return true;
    }
    var isUndo = k === 'z' && !e.shiftKey;
    var isRedo = (k === 'z' && e.shiftKey) || (k === 'y' && e.ctrlKey && !e.metaKey && !e.shiftKey);
    if (!isUndo && !isRedo) return false;
    // while typing, leave native text undo alone; dialogs have their own context
    if (typing || modalOpen()) return false;
    e.preventDefault();
    if (isUndo) doUndo(); else doRedo();
    return true;
  }

  function setupKeyboard() {
    document.addEventListener('keydown', function (e) {
      if (e.defaultPrevented) return;
      if (e.key === 'Escape') {
        if (openMenus.length) { e.preventDefault(); closeAllMenus(); }
        return;
      }
      if (handleModShortcut(e)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isTyping(e.target) || modalOpen()) return;
      var k = e.key;
      if (k === '/') {
        e.preventDefault();
        closeAllMenus(false);
        if (dom.search) { dom.search.focus(); dom.search.select(); }
      } else if (k === 'n' || k === 'N') {
        e.preventDefault();
        closeAllMenus(false);
        bus.emit('node:new', {});
      } else if (k === 'f' || k === 'F') {
        e.preventDefault();
        bus.emit('view:fit', {});
      } else if (k === 'l' || k === 'L') {
        e.preventDefault();
        closeAllMenus(false);
        bus.emit('library:open', {});
      } else if (k === 't' || k === 'T') {
        e.preventDefault();
        openTimeline();
      } else if (k === '?') {
        e.preventDefault();
        closeAllMenus(false);
        showShortcuts();
      }
    });
  }

  /* ---------------- toasts: click to dismiss, cap the stack ---------------- */
  var MAX_TOASTS = 3;
  function dismissToast(t) {
    if (!t || t.dataset.dismissing) return;
    t.dataset.dismissing = '1';
    t.classList.remove('show');
    setTimeout(function () { t.remove(); }, 300);
  }

  function setupToasts() {
    var root = $('toasts');
    if (!root) return;
    root.addEventListener('click', function (e) {
      var t = e.target.closest && e.target.closest('.toast');
      if (t) dismissToast(t);
    });
    if (typeof MutationObserver === 'function') {
      new MutationObserver(function () {
        var live = Array.prototype.filter.call(root.children, function (t) { return !t.dataset.dismissing; });
        for (var i = 0; i < live.length - MAX_TOASTS; i++) dismissToast(live[i]);
      }).observe(root, { childList: true });
    }
  }

  /* ---------------- bus ---------------- */
  function setupBus() {
    bus.on('state:changed', function (p) {
      renderStats();
      renderLegend();
      try { renderEmptyState(); } catch (err) { console.error(err); }
      if (p && (p.reason === 'import' || p.reason === 'reset' || p.reason === 'update' || p.reason === 'undo' ||
        p.reason === 'redo' || p.reason === 'batch' || !p.reason)) renderTitle();
      // fallback for stores that don't emit history:changed
      if (hasHistory()) renderHistory(readHistory());
      if (dom.search && document.activeElement === dom.search) renderResults();
    });
  }

  /* ---------------- confirm dialog: focus trap + restore ---------------- */
  function setupConfirmFocus() {
    var dlg = $('confirm-dialog');
    if (!dlg) return;
    dlg.setAttribute('aria-modal', 'true');
    var msg = dlg.querySelector('.confirm-msg');
    if (msg) {
      if (!msg.id) msg.id = 'confirm-dialog-msg';
      dlg.setAttribute('aria-describedby', msg.id);
      dlg.setAttribute('aria-label', 'Confirm');
    }
    // remember the last element focused outside the dialog (core focuses OK right after showModal)
    var lastOutside = null;
    document.addEventListener('focusin', function (e) {
      if (!dlg.contains(e.target)) lastOutside = e.target;
    }, true);
    var opener = null;
    if (typeof MutationObserver === 'function') {
      new MutationObserver(function () {
        if (dlg.open && !opener) opener = lastOutside || null;
      }).observe(dlg, { attributes: true, attributeFilter: ['open'] });
    }
    dlg.addEventListener('keydown', function (e) { trapTab(e, dlg); });
    dlg.addEventListener('close', function () {
      var target = opener;
      opener = null;
      // let the browser's own restoration happen first, then fix it up if focus landed nowhere useful
      setTimeout(function () {
        var a = document.activeElement;
        if (a && a !== document.body && !dlg.contains(a) && document.contains(a)) return;
        var backs = document.querySelectorAll('.app-modal-backdrop .app-modal');
        var top = backs.length ? backs[backs.length - 1] : null;
        if (top && (!target || !top.contains(target))) {
          var items = focusablesIn(top);
          (items[items.length - 1] || top).focus();
          return;
        }
        restoreFocus(target);
      }, 0);
    });
  }

  /* ---------------- empty state ---------------- */
  function renderEmptyState() {
    var wrap = $('graph-wrap');
    if (!wrap) return;
    var empty = hasStore() && allNodes().length === 0;
    if (!empty) {
      if (dom.empty) { dom.empty.remove(); dom.empty = null; }
      document.body.classList.remove('app-is-empty');
      return;
    }
    document.body.classList.add('app-is-empty');
    hideOnboarding();
    if (dom.empty && dom.empty.isConnected) return;
    var hasLib = Array.isArray(PSP.LIBRARY) && PSP.LIBRARY.length > 0;
    var hasSeed = Array.isArray(PSP.SEED) && PSP.SEED.length > 0 && typeof PSP.store.resetToSeed === 'function';
    dom.empty = el('section', { class: 'app-empty', role: 'region', 'aria-label': 'Your tree is empty' },
      el('div', { class: 'app-empty-icon', 'aria-hidden': 'true', text: '🛰️' }),
      el('h2', { class: 'app-empty-title', text: 'Your tech tree is empty' }),
      el('p', { class: 'app-empty-text', text: 'Start from scratch with your own techs, bring back the built-in rocketry tree, or pick techs from the suggestion library.' }),
      el('div', { class: 'app-empty-actions' },
        el('button', { type: 'button', class: 'btn btn-primary', 'on:click': function () { bus.emit('node:new', {}); } }, '＋ Add tech'),
        hasSeed ? el('button', {
          type: 'button', class: 'btn', 'on:click': function () {
            try {
              PSP.store.resetToSeed();
              renderTitle();
              bus.emit('view:fit', {});
              util.toast('Built-in tree restored.', 'success');
            } catch (err) {
              console.error(err);
              util.toast('Could not restore the built-in tree: ' + err.message, 'error');
            }
          }
        }, '↺ Restore built-in tree') : null,
        hasLib ? el('button', { type: 'button', class: 'btn btn-ghost', 'on:click': function () { bus.emit('library:open', {}); } }, '📚 Open library') : null));
    wrap.appendChild(dom.empty);
  }

  /* ---------------- first run onboarding / service worker ---------------- */
  var onboard = { el: null, off: null };

  function hideOnboarding() {
    var card = onboard.el;
    if (!card) return;
    onboard.el = null;
    if (onboard.off) { onboard.off(); onboard.off = null; }
    card.classList.remove('show');
    setTimeout(function () { card.remove(); }, 260);
  }

  function welcome() {
    if (lsGet(WELCOME_KEY)) return;
    if (hasStore() && allNodes().length === 0) return; // the empty-state card already guides the user
    var wrap = $('graph-wrap');
    if (!wrap) return;
    lsSet(WELCOME_KEY, util.today());
    var card = el('div', { class: 'app-onboard', role: 'note', 'aria-label': 'Getting started' },
      el('span', { class: 'app-onboard-icon', 'aria-hidden': 'true', text: '🚀' }),
      el('div', { class: 'app-onboard-text' },
        el('strong', { text: 'Welcome to your tech tree' }),
        el('span', { text: 'Click a tech to open it and log your work · double-click to edit · N adds your own.' })),
      el('button', {
        type: 'button', class: 'app-onboard-close', 'aria-label': 'Dismiss', title: 'Dismiss',
        'on:click': function () { hideOnboarding(); }
      }, '×'));
    onboard.el = card;
    wrap.appendChild(card);
    requestAnimationFrame(function () { requestAnimationFrame(function () { card.classList.add('show'); }); });
    // disappears on the first real interaction with the app (but give the user a moment to see it)
    var armed = false;
    var armTimer = setTimeout(function () { armed = true; }, 700);
    var onAny = function (e) {
      if (!armed || !onboard.el) return;
      if (e.type === 'keydown' && /^(Shift|Control|Alt|Meta|CapsLock|Tab)$/.test(e.key)) return;
      hideOnboarding();
    };
    var evts = ['pointerdown', 'keydown', 'wheel'];
    evts.forEach(function (t) { document.addEventListener(t, onAny, { capture: true, passive: true }); });
    var unsub = bus.on('node:select', function (p) { if (armed && p && p.id) hideOnboarding(); });
    onboard.off = function () {
      clearTimeout(armTimer);
      evts.forEach(function (t) { document.removeEventListener(t, onAny, { capture: true, passive: true }); });
      if (typeof unsub === 'function') unsub();
    };
  }

  /* The app no longer ships a service worker (desktop app only). Unregister any left over
     from older hosted installs so they stop serving a stale cache. */
  function unregisterOldSW() {
    try {
      if (!('serviceWorker' in navigator) || !navigator.serviceWorker.getRegistrations) return;
      navigator.serviceWorker.getRegistrations().then(function (regs) {
        (regs || []).forEach(function (r) {
          try { r.unregister().catch(function () { /* ignore */ }); } catch (err) { /* ignore */ }
        });
      }).catch(function () { /* ignore */ });
    } catch (err) { /* ignore */ }
  }

  /* ---------------- public API ---------------- */
  PSP.app = {
    exportMarkdown: exportMarkdown,
    download: download
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window.PSP);
