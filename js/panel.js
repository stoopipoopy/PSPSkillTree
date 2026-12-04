/* Petro Space Program — detail side panel (aside#panel). See SPEC.md. */
(function (PSP) {
  'use strict';

  var util = PSP.util;
  var bus = PSP.bus;
  var el = util.el;

  var root = null;          // aside#panel
  var currentId = null;     // id of the node shown
  var isOpen = false;
  var ui = freshUi();       // transient UI state (forms, drafts) for the current node

  var STATUS_OPTIONS = [
    { value: 'none', label: 'Not started' },
    { value: 'in-progress', label: 'In progress' },
    { value: 'unlocked', label: 'Unlocked' }
  ];

  /* ---------------- helpers ---------------- */

  function blankDraft() {
    return { date: util.today(), title: '', body: '', links: '', attachments: [], newIds: [], pending: 0 };
  }

  /** Log body cap: store.js truncates bodies to MAX_LOG_BODY (50000) — mirror it so we never save a cut-off note. */
  function maxLogBody() {
    var s = PSP.store;
    var n = s && Number(s.MAX_LOG_BODY);
    return n > 0 ? n : 50000;
  }

  /* ---------------- attachments (guarded: PSP.attachments may be absent) ---------------- */

  var MAX_ATT = 12;
  var urlCache = {};      // attachment id -> Promise<objectURL|null> (thumbnails shown in the panel)
  var usedUrls = {};      // ids rendered in the current render pass
  var imgObserver = null;

  function att() { return PSP.attachments || null; }

  function attList(entry) {
    return (Array.isArray(entry && entry.attachments) ? entry.attachments : [])
      .filter(function (a) { return a && a.id; });
  }

  function cloneAtts(list) {
    return attList({ attachments: list }).map(function (a) { return Object.assign({}, a); });
  }

  /** Revoke cached object URLs that the latest render no longer shows (all of them when `all`). */
  function sweepUrls(all) {
    Object.keys(urlCache).forEach(function (id) {
      if (!all && usedUrls[id]) return;
      var p = urlCache[id];
      delete urlCache[id];
      p.then(function (u) { if (u) URL.revokeObjectURL(u); });
    });
  }

  function loadThumb(img, tile, id) {
    var A = att();
    if (!A) return;
    if (!urlCache[id]) urlCache[id] = A.getURL(id, true).catch(function () { return null; });
    urlCache[id].then(function (u) {
      if (!img.isConnected) return;
      if (!u) { tile.classList.add('p-att-missing'); tile.title = 'Image not found on this computer'; return; }
      img.src = u;
    });
  }

  function lazyThumb(img, tile, id) {
    usedUrls[id] = true;
    if (urlCache[id] || typeof IntersectionObserver !== 'function' || !root) { loadThumb(img, tile, id); return; }
    if (!imgObserver) {
      imgObserver = new IntersectionObserver(function (items) {
        items.forEach(function (it) {
          if (!it.isIntersecting) return;
          imgObserver.unobserve(it.target);
          var t = it.target;
          loadThumb(t.querySelector('img'), t, t.dataset.att);
        });
      }, { root: root, rootMargin: '200px' });
    }
    tile.dataset.att = id;
    imgObserver.observe(tile);
  }

  function attTile(list, i, pk, extra) {
    var a = list[i];
    var img = el('img', { alt: a.name || 'Attached image', draggable: 'false' });
    var tile = el('button', {
      type: 'button', class: 'p-att-thumb', dataset: { pk: pk },
      title: (a.name || 'Image') + (att() ? ' — click to view' : ' (image viewer unavailable)'),
      'aria-label': 'View image ' + (a.name || (i + 1)),
      'on:click': function () {
        var A = att();
        if (!A) { util.toast('Image attachments are not available.', 'warn'); return; }
        A.openLightbox(list, i, {
          onClose: function () {
            if (document.activeElement && document.activeElement !== document.body) return;
            restoreFocus({ key: pk });
          }
        });
      }
    }, img);
    if (list.length === 1 && a.w && a.h) tile.style.aspectRatio = Math.max(0.6, Math.min(3, a.w / a.h)).toFixed(3);
    if (att()) lazyThumb(img, tile, a.id);
    else tile.classList.add('p-att-missing');
    return extra ? el('li', { class: 'p-att-item' }, tile, extra) : el('li', { class: 'p-att-item' }, tile);
  }

  function draftLive(d) {
    return isOpen && ((ui.adding && ui.addDraft === d) || ui.editDraft === d);
  }

  /** Delete blobs uploaded into a draft that is being thrown away (they were never referenced by the store). */
  function discardDraft(d) {
    if (!d || !d.newIds || !d.newIds.length) return;
    var A = att();
    var ids = d.newIds.splice(0);
    if (A) ids.forEach(function (id) { A.unpin && A.unpin(id); A.remove(id).catch(function () {}); });
  }

  function commitDraftIds(d) {
    var A = att();
    if (d && d.newIds && A && A.unpin) d.newIds.forEach(function (id) { A.unpin(id); });
    if (d && d.newIds) d.newIds = [];
  }

  function addFiles(draft, files) {
    var A = att();
    if (!A) { util.toast('Image attachments are not available in this build.', 'warn'); return; }
    var all = Array.prototype.slice.call(files || []);
    var imgs = all.filter(function (f) { return f && /^image\//i.test(f.type || ''); });
    if (!imgs.length) { if (all.length) util.toast('Only image files can be attached.', 'warn'); return; }
    if (imgs.length < all.length) util.toast('Skipped ' + plural(all.length - imgs.length, 'non-image file') + '.', 'warn');
    var room = MAX_ATT - draft.attachments.length - (draft.pending || 0);
    if (room <= 0) { util.toast('An entry can hold at most ' + MAX_ATT + ' images.', 'warn'); return; }
    if (imgs.length > room) {
      util.toast('Only ' + plural(room, 'more image') + ' fit (max ' + MAX_ATT + ' per entry).', 'warn');
      imgs = imgs.slice(0, room);
    }
    draft.pending = (draft.pending || 0) + imgs.length;
    render();
    var failed = 0, lastErr = null;
    imgs.reduce(function (p, f) {
      return p.then(function () {
        return A.add(f).then(function (meta) {
          if (draftLive(draft)) {
            draft.attachments.push(meta);
            draft.newIds.push(meta.id);
            if (A.pin) A.pin(meta.id);
          } else {
            A.remove(meta.id).catch(function () {});
          }
        }, function (err) { failed++; lastErr = err; }).then(function () {
          draft.pending = Math.max(0, draft.pending - 1);
          if (draftLive(draft)) render();
        });
      });
    }, Promise.resolve()).then(function () {
      if (failed) util.toast('Could not attach ' + plural(failed, 'image') + ': ' + errMsg(lastErr), 'error');
    });
  }

  function filesFromTransfer(dt) {
    if (!dt) return [];
    var out = [];
    if (dt.items && dt.items.length) {
      for (var i = 0; i < dt.items.length; i++) {
        var it = dt.items[i];
        if (it.kind === 'file') { var f = it.getAsFile(); if (f) out.push(f); }
      }
    } else if (dt.files) {
      out = Array.prototype.slice.call(dt.files);
    }
    return out;
  }

  function hasFiles(dt) {
    return !!(dt && dt.types && Array.prototype.indexOf.call(dt.types, 'Files') >= 0);
  }

  function freshUi() {
    return { adding: false, addDraft: blankDraft(), editingLogId: null, editDraft: null, celebrate: false, focusAfter: null, expanded: {}, pathAll: false,
      editCriteria: false, critDraft: null, proofDraft: {} };
  }

  function store() { return PSP.store; }

  function getNode(id) {
    return id && store() ? store().get(id) : undefined;
  }

  function stateOf(id) {
    try { return store().stateOf(id); } catch (e) { return 'locked'; }
  }

  function stateInfo(state) {
    return (PSP.STATES && PSP.STATES[state]) || { key: state, label: state, color: 'var(--state-locked)' };
  }

  function depthOf(id) {
    try { return store().depthOf(id); } catch (e) { return 0; }
  }

  function childrenOf(id) {
    try { return store().children(id) || []; } catch (e) { return []; }
  }

  function titleOf(id) {
    var n = getNode(id);
    return n ? n.title : id;
  }

  function plural(n, one, many) {
    return n + ' ' + (n === 1 ? one : (many || one + 's'));
  }

  function isIsoDate(s) {
    return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
  }

  function errMsg(err) {
    return (err && err.message) ? err.message : String(err);
  }

  /** Normalize a user-entered link: http(s) URLs pass, bare domains get https://, others stay as text. */
  function normalizeLink(raw) {
    var s = String(raw || '').trim();
    if (!s) return '';
    if (/^https?:\/\//i.test(s)) return s;
    if (/^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(?::\d+)?(\/\S*)?$/i.test(s)) return 'https://' + s;
    return s;
  }

  function safeHref(link) {
    var s = String(link || '').trim();
    if (/^https?:\/\/[^\s]+$/i.test(s)) return s;
    if (/^mailto:[^\s@]+@[^\s@]+$/i.test(s)) return s;
    return null;
  }

  /** Split the links textarea into {ok:[normalized safe links], bad:[rejected raw lines]}. */
  function parseLinks(raw) {
    var ok = [], bad = [];
    String(raw || '').split(/\r?\n/).forEach(function (line) {
      var s = line.trim();
      if (!s) return;
      var n = normalizeLink(s);
      var href = safeHref(n);
      if (href) { if (ok.indexOf(href) < 0) ok.push(href); }
      else bad.push(s);
    });
    return { ok: ok, bad: bad };
  }

  function listPreview(names, max) {
    max = max || 4;
    if (names.length <= max) return names.join(', ');
    return names.slice(0, max).join(', ') + ' +' + (names.length - max) + ' more';
  }

  function prettyUrl(url) {
    var s = url.replace(/^(https?:\/\/|mailto:)/i, '').replace(/^www\./i, '').replace(/\/$/, '');
    return s.length > 64 ? s.slice(0, 61) + '…' : s;
  }

  function isLibraryNode(node) {
    return (node.tags || []).some(function (t) { return String(t).toLowerCase() === 'library'; });
  }

  /** Newest ISO date among the node's log entries, or null. */
  function lastLogDate(node) {
    var best = null;
    (node.log || []).forEach(function (e) {
      if (e && isIsoDate(e.date) && (!best || e.date > best)) best = e.date;
    });
    return best;
  }

  /**
   * All not-yet-unlocked ancestors of `id` that stand between it and being unlockable,
   * in a valid topological order (prereqs before dependents). Traversal stops at unlocked
   * techs: an unlocked prerequisite already satisfies its branch.
   */
  function pathToUnlock(id) {
    var seen = {};
    var out = [];
    var stack = (getNode(id) && getNode(id).requires || []).slice();
    while (stack.length) {
      var rid = stack.pop();
      if (seen[rid] || rid === id) continue;
      seen[rid] = true;
      var n = getNode(rid);
      if (!n || stateOf(rid) === 'unlocked') continue;
      out.push(n);
      (n.requires || []).forEach(function (r) { if (!seen[r]) stack.push(r); });
    }
    // depth(child) > depth(parent) always, so sorting by depth yields a topological order.
    var depth = {};
    out.forEach(function (n) { depth[n.id] = depthOf(n.id); });
    out.sort(function (a, b) {
      if (depth[a.id] !== depth[b.id]) return depth[a.id] - depth[b.id];
      var sa = stateOf(a.id), sb = stateOf(b.id);
      var rank = { 'in-progress': 0, available: 1, locked: 2 };
      if (rank[sa] !== rank[sb]) return (rank[sa] || 0) - (rank[sb] || 0);
      return String(a.title).localeCompare(String(b.title));
    });
    return out;
  }

  function anchor(url, label) {
    return el('a', {
      class: 'p-ext',
      href: url,
      target: '_blank',
      rel: 'noopener noreferrer',
      title: url
    }, label || prettyUrl(url));
  }

  function countChar(s, ch) {
    var n = 0;
    for (var i = 0; i < s.length; i++) if (s[i] === ch) n++;
    return n;
  }

  /** Split text into text + <a> nodes for http(s) URLs. Everything is built via DOM (no innerHTML). */
  function linkify(text) {
    var out = [];
    var re = /\bhttps?:\/\/[^\s<>"'`]+/gi;
    var last = 0;
    var m;
    text = String(text || '');
    while ((m = re.exec(text))) {
      var url = m[0];
      var trail = '';
      var tm = /[.,;:!?)\]}'"]+$/.exec(url);
      if (tm) {
        trail = tm[0];
        url = url.slice(0, url.length - trail.length);
        // Keep balanced closing parens that belong to the URL (e.g. Wikipedia links).
        while (trail.charAt(0) === ')' && countChar(url, '(') > countChar(url, ')')) {
          url += ')';
          trail = trail.slice(1);
        }
      }
      if (!/^https?:\/\/.+/i.test(url)) continue;
      if (m.index > last) out.push(text.slice(last, m.index));
      out.push(anchor(url, url));
      if (trail) out.push(trail);
      last = m.index + m[0].length;
    }
    if (last < text.length) out.push(text.slice(last));
    return out;
  }

  function stateDot(state) {
    return el('span', {
      class: 'p-dot',
      dataset: { state: state },
      style: { background: stateInfo(state).color },
      'aria-hidden': 'true'
    });
  }

  function stateBadge(state) {
    return el('span', { class: 'p-state', dataset: { state: state } }, stateDot(state), stateInfo(state).label);
  }

  function section(key, title, extra) {
    var head = el('div', { class: 'p-section-head' },
      el('h3', { class: 'p-section-title', id: 'p-sec-' + key }, title),
      extra || null
    );
    return el('section', { class: 'p-section p-section-' + key, 'aria-labelledby': 'p-sec-' + key }, head);
  }

  /* ---------------- focus preservation across re-renders ---------------- */

  function captureFocus() {
    var a = document.activeElement;
    if (!a || !root || !root.contains(a) || !a.dataset || !a.dataset.pk) return null;
    var info = { key: a.dataset.pk };
    try {
      if (typeof a.selectionStart === 'number') {
        info.start = a.selectionStart;
        info.end = a.selectionEnd;
      }
    } catch (e) { /* date inputs throw on selectionStart */ }
    return info;
  }

  function restoreFocus(info) {
    if (!info || !root) return;
    var target = null;
    var all = root.querySelectorAll('[data-pk]');
    for (var i = 0; i < all.length; i++) {
      if (all[i].dataset.pk === info.key) { target = all[i]; break; }
    }
    if (!target) return;
    try { target.focus({ preventScroll: true }); } catch (e) { target.focus(); }
    if (typeof info.start === 'number') {
      try { target.setSelectionRange(info.start, info.end); } catch (e) { /* ignore */ }
    }
  }

  /* ---------------- open / close ---------------- */

  function show() {
    if (!root) return;
    isOpen = true;
    root.classList.add('open');
    root.removeAttribute('inert');
    root.removeAttribute('aria-hidden');
  }

  function hide() {
    if (!root) return;
    var hadFocus = root.contains(document.activeElement);
    isOpen = false;
    currentId = null;
    discardDraft(ui.addDraft); discardDraft(ui.editDraft);
    ui = freshUi();
    sweepUrls(true);
    root.classList.remove('open');
    root.setAttribute('inert', '');
    root.setAttribute('aria-hidden', 'true');
    if (hadFocus) {
      var g = document.getElementById('graph');
      if (g && typeof g.focus === 'function' && g.hasAttribute('tabindex')) g.focus();
      else if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    }
  }

  function open(id) {
    if (!root) return;
    if (!getNode(id)) { if (isOpen) hide(); return; }
    var switching = id !== currentId;
    if (switching) { discardDraft(ui.addDraft); discardDraft(ui.editDraft); ui = freshUi(); }
    currentId = id;
    show();
    render();
    if (switching) root.scrollTop = 0;
  }

  /** User-initiated close: hides the panel and tells everyone the selection is cleared. */
  function close() {
    if (!isOpen) return;
    hide();
    bus.emit('node:select', { id: null });
  }

  /* ---------------- render ---------------- */

  function render() {
    if (!root || !isOpen) return;
    var node = getNode(currentId);
    if (!node) { hide(); return; }

    var focus = ui.focusAfter ? { key: ui.focusAfter } : captureFocus();
    ui.focusAfter = null;
    var scroll = root.scrollTop;

    var cat = util.catOf(node);
    root.style.setProperty('--p-cat', cat.color);
    root.dataset.state = stateOf(node.id);

    usedUrls = {};
    if (imgObserver) imgObserver.disconnect();
    var frag = document.createDocumentFragment();
    frag.appendChild(buildHeader(node, cat));
    frag.appendChild(el('div', { class: 'p-body' },
      buildStatus(node),
      buildAbout(node),
      buildProof(node),
      buildRequires(node),
      buildPath(node),
      buildUnlocks(node),
      buildLog(node)
    ));
    frag.appendChild(buildFooter(node));

    root.textContent = '';
    root.appendChild(frag);
    sweepUrls(false);
    root.scrollTop = scroll;
    ui.celebrate = false;
    restoreFocus(focus);
  }

  function buildHeader(node, cat) {
    var state = stateOf(node.id);
    var depth = depthOf(node.id);
    var meta = el('div', { class: 'p-meta' },
      el('span', { class: 'chip p-cat-chip', title: 'Category' },
        el('span', { class: 'p-cat-swatch', 'aria-hidden': 'true' }),
        cat.label),
      stateBadge(state),
      node.custom ? el('span', { class: 'chip p-custom', title: 'Created by you' }, 'custom') : null,
      isLibraryNode(node) ? el('span', { class: 'chip p-lib-badge', title: 'Added from the Tech Library' }, '📚 from Library') : null,
      el('span', {
        class: 'p-tier',
        title: depth === 0 ? 'Root tech — no prerequisites' : 'Depth ' + depth + ' in the requirement chain'
      }, 'Tier ' + (depth + 1))
    );
    var last = lastLogDate(node);
    if (last) {
      meta.appendChild(el('span', {
        class: 'p-lastlog',
        title: 'Most recent engineering log entry'
      }, 'Last log: ', el('time', { datetime: last }, util.formatDate(last))));
    }

    return el('header', { class: 'p-header' + (ui.celebrate ? ' p-celebrate' : '') },
      el('div', { class: 'p-icon', 'aria-hidden': 'true' }, node.icon || cat.icon),
      el('div', { class: 'p-head-main' },
        el('h2', { class: 'p-title', id: 'p-title' }, node.title),
        meta
      ),
      el('button', {
        type: 'button',
        class: 'btn btn-ghost p-close',
        'aria-label': 'Close details panel',
        title: 'Close (Esc)',
        dataset: { pk: 'close' },
        'on:click': close
      }, '✕')
    );
  }

  function buildStatus(node) {
    var sec = section('status', 'Status');
    var group = el('div', { class: 'p-seg', role: 'group', 'aria-label': 'Set status' });
    STATUS_OPTIONS.forEach(function (opt) {
      var active = (node.status || 'none') === opt.value;
      group.appendChild(el('button', {
        type: 'button',
        class: 'p-seg-btn' + (active ? ' active' : ''),
        dataset: { value: opt.value, pk: 'status-' + opt.value },
        'aria-pressed': active ? 'true' : 'false',
        'on:click': function () { setStatus(node.id, opt.value); }
      }, opt.label));
    });
    sec.appendChild(group);

    if (node.status === 'unlocked') {
      var dateInput = el('input', {
        type: 'date',
        class: 'input p-date-input',
        value: isIsoDate(node.unlockedAt) ? node.unlockedAt : '',
        max: util.today(),
        'aria-label': 'Unlocked date',
        dataset: { pk: 'unlocked-date' },
        'on:change': function (e) {
          var v = e.target.value;
          if (!isIsoDate(v)) { e.target.value = isIsoDate(node.unlockedAt) ? node.unlockedAt : ''; return; }
          if (v === node.unlockedAt) return;
          if (v > util.today()) {
            e.target.value = isIsoDate(node.unlockedAt) ? node.unlockedAt : '';
            util.toast('The unlock date can’t be in the future.', 'warn');
            return;
          }
          try {
            store().update(node.id, { unlockedAt: v });
            util.toast('Unlock date set to ' + util.formatDate(v), 'success');
          } catch (err) {
            util.toast('Could not update date: ' + errMsg(err), 'error');
          }
        }
      });
      sec.appendChild(el('div', { class: 'p-unlocked-row' },
        el('span', { class: 'p-unlocked-text' },
          '✔ Unlocked on ',
          el('strong', {}, node.unlockedAt ? util.formatDate(node.unlockedAt) : 'unknown date')),
        el('label', { class: 'p-date-label' }, el('span', { class: 'p-sr' }, 'Edit unlocked date'), dateInput)
      ));
    } else {
      var reqs = (node.requires || []).filter(function (r) { return getNode(r); });
      var missing = reqs.filter(function (r) { return stateOf(r) !== 'unlocked'; });
      var hint;
      if (!reqs.length) hint = 'No prerequisites — ready to start whenever you are.';
      else if (!missing.length) hint = 'All prerequisites unlocked — this tech is available.';
      else hint = (reqs.length - missing.length) + ' of ' + reqs.length + ' prerequisites unlocked.';
      sec.appendChild(el('p', { class: 'p-hint' }, hint));
    }
    return sec;
  }

  function setStatus(id, status) {
    var node = getNode(id);
    if (!node || (node.status || 'none') === status) return;

    var gate = Promise.resolve(true);
    if (status === 'unlocked') {
      var missing = (node.requires || []).filter(function (r) { return getNode(r) && stateOf(r) !== 'unlocked'; });
      if (missing.length) {
        gate = util.confirm(
          'Some prerequisites are not unlocked yet. Unlock anyway?\n(Missing: ' + listPreview(missing.map(titleOf), 6) + ')',
          { okText: 'Unlock anyway' }
        );
      }
      gate = gate.then(function (ok) {
        if (!ok || !store().proofOf) return ok;
        var pr = store().proofOf(id);
        if (pr.complete) return true;
        var need = [];
        if (!pr.artifact) need.push('an artifact (photo, file, data or link)');
        if (!pr.reflection.trim()) need.push('a reflection on what you’d do differently');
        return util.confirm(
          'No proof recorded for "' + node.title + '" yet.\nStill needed: ' + need.join(' and ') + '.\n\n' +
          'Unlock anyway? You can add the proof later in the Proof section.',
          { okText: 'Unlock without proof' }
        );
      });
    }

    gate.then(function (ok) {
      if (!ok) return;
      var fresh = getNode(id);
      if (!fresh) return;
      var before = {};
      childrenOf(id).forEach(function (c) { before[c.id] = stateOf(c.id); });
      if (status === 'unlocked') ui.celebrate = true;
      try {
        store().setStatus(id, status);
      } catch (err) {
        ui.celebrate = false;
        util.toast('Could not change status: ' + errMsg(err), 'error');
        return;
      }
      if (status === 'unlocked') {
        util.toast('🎉 Tech unlocked: ' + fresh.title + '!', 'success');
        var newly = childrenOf(id).filter(function (c) {
          return before[c.id] === 'locked' && stateOf(c.id) === 'available';
        });
        if (newly.length) {
          setTimeout(function () {
            util.toast('New techs available: ' + listPreview(newly.map(function (c) { return c.title; })), 'success');
          }, 350);
        }
      } else if (status === 'in-progress') {
        util.toast('Started working on ' + fresh.title, 'info');
      }
    });
  }

  function buildAbout(node) {
    var sec = section('about', 'About');
    var desc = String(node.description || '').trim();
    if (desc) sec.appendChild(el('p', { class: 'p-desc' }, linkify(desc)));
    else {
      sec.appendChild(el('p', { class: 'p-desc p-empty-inline' },
        'No description yet. ',
        el('button', {
          type: 'button', class: 'p-linkbtn', dataset: { pk: 'desc-edit' },
          'on:click': function () { bus.emit('node:edit', { id: node.id }); }
        }, 'Add one')
      ));
    }
    var tags = (node.tags || []).filter(Boolean);
    if (tags.length) {
      sec.appendChild(el('ul', { class: 'p-tags', 'aria-label': 'Tags' },
        tags.map(function (t) { return el('li', { class: 'chip p-tag' }, '#' + t); })
      ));
    }
    return sec;
  }

  /* ---------------- proof: unlock criteria + checklist ---------------- */

  function saveProof(id, patch, label) {
    try { store().setProof(id, patch); }
    catch (err) { util.toast('Could not save ' + label + ': ' + errMsg(err), 'error'); }
  }

  function proofCheck(key, checked, label, opts) {
    opts = opts || {};
    var box = el('input', {
      type: 'checkbox', class: 'p-proof-box', id: 'p-proof-' + key,
      dataset: { pk: 'proof-' + key }, disabled: !!opts.disabled,
      'on:change': opts.onChange || null
    });
    box.checked = !!checked;
    return el('div', { class: 'p-proof-row' + (checked ? ' is-done' : '') },
      el('label', { class: 'p-proof-label', for: 'p-proof-' + key }, box,
        el('span', { class: 'p-proof-text' }, label),
        opts.note ? el('span', { class: 'p-proof-note' }, opts.note) : null),
      opts.extra || null);
  }

  function buildProof(node) {
    var S = store();
    if (!S.proofOf || !S.criteriaOf) return null;
    var pr = S.proofOf(node.id);
    var crit = S.criteriaOf(node.id);
    var sec = section('proof', 'Proof',
      el('span', { class: 'p-count' + (pr.complete ? ' p-proof-ok' : ''), title: 'Proof checklist: ' + pr.done + ' of ' + pr.total + ' done' },
        (pr.complete ? '✔ ' : '') + pr.done + '/' + pr.total));

    // Unlock criteria
    var critBox = el('div', { class: 'p-crit' + (crit.source === 'custom' ? ' is-custom' : '') });
    critBox.appendChild(el('div', { class: 'p-crit-head' },
      el('span', { class: 'p-crit-label' }, 'Unlock criteria'),
      crit.source === 'custom' ? el('span', { class: 'p-crit-src', title: 'You wrote these criteria' }, 'yours') : null));
    if (ui.editCriteria) {
      var ta = el('textarea', {
        class: 'input p-textarea p-crit-ta', rows: '3', maxlength: String(S.LIMITS.criteria || 1000),
        'aria-label': 'Unlock criteria', dataset: { pk: 'crit-ta' },
        'on:input': function (e) { ui.critDraft = e.target.value; }
      });
      ta.value = ui.critDraft != null ? ui.critDraft : crit.text;
      critBox.appendChild(ta);
      critBox.appendChild(el('div', { class: 'p-crit-actions' },
        el('button', {
          type: 'button', class: 'btn btn-primary p-btn-sm', dataset: { pk: 'crit-save' },
          'on:click': function () {
            var v = ui.critDraft != null ? ui.critDraft : crit.text;
            ui.editCriteria = false; ui.critDraft = null;
            try { S.setCriteria(node.id, v); } catch (err) { util.toast('Could not save criteria: ' + errMsg(err), 'error'); }
            render();
          }
        }, 'Save'),
        el('button', {
          type: 'button', class: 'btn btn-ghost p-btn-sm', dataset: { pk: 'crit-cancel' },
          'on:click': function () { ui.editCriteria = false; ui.critDraft = null; render(); }
        }, 'Cancel')));
    } else {
      critBox.appendChild(el('p', { class: 'p-crit-text' }, crit.text));
      critBox.appendChild(el('div', { class: 'p-crit-actions' },
        el('button', {
          type: 'button', class: 'p-linkbtn', dataset: { pk: 'crit-edit' },
          'on:click': function () { ui.editCriteria = true; ui.critDraft = null; ui.focusAfter = 'crit-ta'; render(); }
        }, 'Edit criteria'),
        crit.source === 'custom' ? el('button', {
          type: 'button', class: 'p-linkbtn', dataset: { pk: 'crit-reset' },
          'on:click': function () {
            try { S.setCriteria(node.id, ''); util.toast('Criteria reset to the default.', 'info'); }
            catch (err) { util.toast('Could not reset criteria: ' + errMsg(err), 'error'); }
          }
        }, 'Reset to default') : null));
    }
    sec.appendChild(critBox);

    // Checklist
    var drafts = ui.proofDraft[node.id] || (ui.proofDraft[node.id] = {});
    var list = el('div', { class: 'p-proof-list', role: 'group', 'aria-label': 'Proof checklist' });
    list.appendChild(proofCheck('artifact', pr.artifact, 'Artifact attached', {
      disabled: pr.artifactAuto,
      note: pr.artifactAuto ? 'from your log' : 'a photo, file, data or link in the log',
      onChange: function (e) { saveProof(node.id, { artifact: e.target.checked }, 'proof'); }
    }));
    list.appendChild(proofCheck('prediction', pr.prediction, 'Prediction vs. measured recorded', {
      note: 'predict first, then compare with a test or a reference',
      onChange: function (e) { saveProof(node.id, { prediction: e.target.checked }, 'proof'); }
    }));
    var who = el('input', {
      type: 'text', class: 'input p-proof-input', placeholder: 'Reviewer name (mentor, prefect, professor…)',
      maxlength: String(S.LIMITS.reviewer || 120), 'aria-label': 'Reviewed by', dataset: { pk: 'proof-reviewer' },
      'on:input': function (e) { drafts.reviewer = e.target.value; },
      'on:change': function (e) { delete drafts.reviewer; saveProof(node.id, { reviewer: e.target.value }, 'reviewer'); }
    });
    who.value = drafts.reviewer != null ? drafts.reviewer : pr.reviewer;
    list.appendChild(proofCheck('reviewed', pr.reviewed, 'Reviewed by someone else', {
      onChange: function (e) {
        var patch = { reviewed: e.target.checked };
        if (!e.target.checked) patch.reviewer = '';
        saveProof(node.id, patch, 'proof');
      },
      extra: who
    }));
    var refl = el('textarea', {
      class: 'input p-textarea p-proof-ta', rows: '2', maxlength: String(S.LIMITS.reflection || 2000),
      placeholder: 'What would you do differently next time?', 'aria-label': 'Reflection: what I would do differently',
      dataset: { pk: 'proof-reflection-text' },
      'on:input': function (e) { drafts.reflection = e.target.value; },
      'on:change': function (e) { delete drafts.reflection; saveProof(node.id, { reflection: e.target.value }, 'reflection'); }
    });
    refl.value = drafts.reflection != null ? drafts.reflection : pr.reflection;
    list.appendChild(proofCheck('reflection', !!pr.reflection.trim(), 'Reflection written', {
      disabled: true, note: 'checked when the box below has text', extra: refl
    }));
    sec.appendChild(list);

    sec.appendChild(el('p', { class: 'p-hint p-proof-hint' + (pr.complete ? ' is-ok' : '') },
      pr.complete
        ? (node.status === 'unlocked' ? '✔ Proven: this unlock is backed by evidence.' : '✔ Proof complete. You can unlock this tech.')
        : 'An unlock counts as proven with at least one artifact and a reflection.'));
    return sec;
  }

  function nodeLinkButton(n, pk) {
    var st = stateOf(n.id);
    return el('button', {
      type: 'button',
      class: 'p-node-link',
      dataset: { pk: pk, state: st },
      title: 'Show ' + n.title + ' in the tree',
      'aria-label': n.title + ' (' + stateInfo(st).label + ') — show in tree',
      'on:click': function () { bus.emit('node:focus', { id: n.id }); }
    },
      stateDot(st),
      el('span', { class: 'p-node-icon', 'aria-hidden': 'true' }, n.icon || util.catOf(n).icon),
      el('span', { class: 'p-node-title' }, n.title),
      el('span', { class: 'p-node-state' }, stateInfo(st).label)
    );
  }

  function buildRequires(node) {
    var reqs = (node.requires || []).map(getNode).filter(Boolean);
    var done = reqs.filter(function (r) { return stateOf(r.id) === 'unlocked'; }).length;
    var sec = section('requires', 'Requires',
      reqs.length ? el('span', { class: 'p-count' }, done + '/' + reqs.length + ' unlocked') : null);
    if (!reqs.length) {
      sec.appendChild(el('p', { class: 'p-hint' }, 'Nothing — this is a root tech.'));
      return sec;
    }
    sec.appendChild(el('ul', { class: 'p-node-list' },
      reqs.map(function (r) { return el('li', {}, nodeLinkButton(r, 'req-' + r.id)); })
    ));
    return sec;
  }

  var PATH_PREVIEW = 8;

  /** "Path to unlock": every remaining ancestor, in an order you could actually work through. */
  function buildPath(node) {
    if (stateOf(node.id) !== 'locked') return null;
    var steps = pathToUnlock(node.id);
    if (!steps.length) return null;
    var ready = steps.filter(function (s) { return stateOf(s.id) !== 'locked'; }).length;
    var sec = section('path', 'Path to unlock',
      el('span', { class: 'p-count p-path-count' }, plural(steps.length, 'tech') + ' to go'));
    sec.appendChild(el('p', { class: 'p-hint p-path-hint' },
      ready ? plural(ready, 'step is', 'steps are') + ' ready to work on now (highlighted). Work top to bottom.'
        : 'Work top to bottom — each step only needs the ones above it.'));

    var showAll = !!ui.pathAll || steps.length <= PATH_PREVIEW + 1;
    var visible = showAll ? steps : steps.slice(0, PATH_PREVIEW);
    var list = el('ol', { class: 'p-path-list' });
    visible.forEach(function (s, i) {
      var st = stateOf(s.id);
      list.appendChild(el('li', { class: 'p-path-item', dataset: { state: st } },
        el('span', { class: 'p-path-num', 'aria-hidden': 'true' }, String(i + 1)),
        nodeLinkButton(s, 'path-' + s.id)
      ));
    });
    list.appendChild(el('li', { class: 'p-path-item p-path-goal', dataset: { state: 'goal' } },
      el('span', { class: 'p-path-num', 'aria-hidden': 'true' }, '★'),
      el('span', { class: 'p-path-goal-text' },
        el('span', { class: 'p-node-icon', 'aria-hidden': 'true' }, node.icon || util.catOf(node).icon),
        el('span', { class: 'p-node-title' }, node.title),
        el('span', { class: 'p-node-state' }, 'Goal'))
    ));
    if (!showAll) {
      var rest = steps.length - visible.length;
      list.insertBefore(el('li', { class: 'p-path-more' },
        el('button', {
          type: 'button', class: 'p-linkbtn', dataset: { pk: 'path-more' },
          'on:click': function () { ui.pathAll = true; render(); }
        }, 'Show ' + plural(rest, 'more step'))
      ), list.lastChild);
    } else if (ui.pathAll && steps.length > PATH_PREVIEW + 1) {
      list.insertBefore(el('li', { class: 'p-path-more' },
        el('button', {
          type: 'button', class: 'p-linkbtn', dataset: { pk: 'path-more' },
          'on:click': function () { ui.pathAll = false; render(); }
        }, 'Show fewer')
      ), list.lastChild);
    }
    sec.appendChild(list);
    return sec;
  }

  function buildUnlocks(node) {
    var kids = childrenOf(node.id).slice().sort(function (a, b) {
      return String(a.title).localeCompare(String(b.title));
    });
    var sec = section('unlocks', 'Unlocks / leads to',
      kids.length ? el('span', { class: 'p-count' }, plural(kids.length, 'tech')) : null);

    if (!kids.length) {
      sec.appendChild(el('p', { class: 'p-hint' }, 'Nothing builds on this yet.'));
    } else {
      sec.appendChild(el('ul', { class: 'p-node-list' }, kids.map(function (c) {
        var others = (c.requires || []).filter(function (r) { return r !== node.id; }).map(getNode).filter(Boolean);
        var combo = null;
        if (others.length) {
          combo = el('div', { class: 'p-combo' },
            el('span', { class: 'p-combo-plus', 'aria-hidden': 'true' }, '+'),
            el('span', { class: 'p-sr' }, 'Also requires: '),
            others.map(function (o, i) {
              return [
                i ? el('span', { class: 'p-combo-sep', 'aria-hidden': 'true' }, ',') : null,
                el('button', {
                  type: 'button',
                  class: 'p-combo-link',
                  dataset: { pk: 'combo-' + c.id + '-' + o.id, state: stateOf(o.id) },
                  title: stateInfo(stateOf(o.id)).label + ' — show ' + o.title,
                  'on:click': function () { bus.emit('node:focus', { id: o.id }); }
                }, stateDot(stateOf(o.id)), o.title)
              ];
            })
          );
        }
        return el('li', {}, nodeLinkButton(c, 'kid-' + c.id), combo);
      })));
    }

    sec.appendChild(el('button', {
      type: 'button',
      class: 'btn p-add-followup',
      dataset: { pk: 'add-followup' },
      'on:click': function () { bus.emit('node:new', { requires: [node.id] }); }
    }, '＋ Add follow-up tech'));
    return sec;
  }

  /* ---------------- engineering log ---------------- */

  function sortedLog(node) {
    return (node.log || []).map(function (e, i) { return { e: e, i: i }; })
      .sort(function (a, b) {
        var da = String(a.e.date || ''), db = String(b.e.date || '');
        if (da !== db) return da < db ? 1 : -1;
        return b.i - a.i;
      })
      .map(function (x) { return x.e; });
  }

  function buildLog(node) {
    var entries = sortedLog(node);
    var addBtn = ui.adding ? null : el('button', {
      type: 'button',
      class: 'btn btn-primary p-btn-sm',
      dataset: { pk: 'log-add' },
      'on:click': function () {
        ui.adding = true;
        ui.editingLogId = null;
        ui.focusAfter = 'add-title';
        render();
      }
    }, '＋ Add log entry');

    var sec = section('log', 'Engineering log', el('div', { class: 'p-section-tools' },
      entries.length ? el('span', { class: 'p-count' }, plural(entries.length, 'entry', 'entries')) : null,
      addBtn
    ));

    // Always offered: timeline.js loads after panel.js, so check for it at click time.
    sec.appendChild(el('div', { class: 'p-log-subbar' },
      el('button', {
        type: 'button', class: 'p-linkbtn p-timeline-link', dataset: { pk: 'log-timeline' },
        title: 'Open the log timeline across all techs (T)',
        'on:click': function () {
          if (!PSP.timeline) { util.toast('The log timeline is not available.', 'warn'); return; }
          bus.emit('timeline:open', {});
        }
      }, '🕒 View in timeline')
    ));

    if (ui.adding) {
      sec.appendChild(buildLogForm(ui.addDraft, {
        prefix: 'add',
        heading: 'New log entry',
        submitText: 'Add entry',
        onCancel: function () {
          discardDraft(ui.addDraft);
          ui.adding = false;
          ui.addDraft = blankDraft();
          ui.focusAfter = 'log-add';
          render();
        },
        onSubmit: function (payload) {
          var prevDraft = ui.addDraft;
          ui.adding = false;
          ui.addDraft = blankDraft();
          ui.focusAfter = 'log-add';
          try {
            store().addLog(node.id, payload);
          } catch (err) {
            ui.adding = true;
            ui.addDraft = prevDraft;
            ui.focusAfter = null;
            render();
            util.toast('Could not add log entry: ' + errMsg(err), 'error');
            return;
          }
          commitDraftIds(prevDraft);
          util.toast('Log entry added', 'success');
        }
      }));
    }

    if (!entries.length && !ui.adding) {
      sec.appendChild(el('div', { class: 'p-empty' },
        el('div', { class: 'p-empty-icon', 'aria-hidden': 'true' }, '📓'),
        el('p', {}, el('strong', {}, 'No log entries yet.')),
        el('p', {}, 'Record test flights, builds, sims and lessons learned — your log becomes your engineering portfolio.')
      ));
      return sec;
    }

    var list = el('ol', { class: 'p-log-list' });
    entries.forEach(function (entry) {
      list.appendChild(ui.editingLogId === entry.id ? buildEditItem(node, entry) : buildLogItem(node, entry));
    });
    sec.appendChild(list);
    return sec;
  }

  function buildLogItem(node, entry) {
    var links = (entry.links || []).filter(function (l) { return String(l || '').trim(); });
    var body = String(entry.body || '');
    return el('li', { class: 'p-log-entry' },
      el('div', { class: 'p-log-head' },
        el('time', { class: 'p-log-date', datetime: isIsoDate(entry.date) ? entry.date : null },
          entry.date ? util.formatDate(entry.date) : 'Undated'),
        el('div', { class: 'p-log-actions' },
          el('button', {
            type: 'button', class: 'p-icon-btn', title: 'Edit entry',
            'aria-label': 'Edit log entry ' + (entry.title || ''),
            dataset: { pk: 'log-edit-' + entry.id },
            'on:click': function () {
              ui.editingLogId = entry.id;
              ui.editDraft = {
                date: entry.date || util.today(),
                title: entry.title || '',
                body: entry.body || '',
                links: (entry.links || []).join('\n'),
                attachments: cloneAtts(entry.attachments),
                newIds: [],
                pending: 0
              };
              discardDraft(ui.addDraft);
              ui.addDraft = blankDraft();
              ui.adding = false;
              ui.focusAfter = 'edit-title';
              render();
            }
          }, '✎'),
          el('button', {
            type: 'button', class: 'p-icon-btn p-icon-danger', title: 'Delete entry',
            'aria-label': 'Delete log entry ' + (entry.title || ''),
            dataset: { pk: 'log-del-' + entry.id },
            'on:click': function () {
              util.confirm('Delete log entry “' + (entry.title || util.formatDate(entry.date) || 'untitled') + '”? This cannot be undone.',
                { okText: 'Delete', danger: true }).then(function (ok) {
                if (!ok) return;
                try {
                  store().removeLog(node.id, entry.id);
                  util.toast('Log entry deleted', 'info');
                } catch (err) {
                  util.toast('Could not delete entry: ' + errMsg(err), 'error');
                }
              });
            }
          }, '🗑')
        )
      ),
      entry.title ? el('h4', { class: 'p-log-title' }, entry.title) : null,
      body.trim() ? buildLogBody(entry, body) : null,
      links.length ? el('ul', { class: 'p-log-links', 'aria-label': 'Links' }, links.map(function (l) {
        var href = safeHref(l);
        return el('li', {}, href ? anchor(href) : el('span', { class: 'p-link-text' }, l));
      })) : null,
      buildAttStrip(entry)
    );
  }

  function buildAttStrip(entry) {
    var list = attList(entry);
    if (!list.length) return null;
    var ul = el('ul', { class: 'p-att-strip', dataset: { count: String(list.length) }, 'aria-label': plural(list.length, 'attached image') });
    list.forEach(function (a, i) { ul.appendChild(attTile(list, i, 'att-' + entry.id + '-' + a.id)); });
    return ul;
  }

  var CLAMP_CHARS = 600;
  var CLAMP_LINES = 10;

  /** Log body with a "Show more" toggle for long notes, so one entry can't swamp the panel. */
  function buildLogBody(entry, body) {
    var long = body.length > CLAMP_CHARS || countChar(body, '\n') >= CLAMP_LINES;
    var expanded = !!ui.expanded[entry.id];
    var bodyId = 'p-log-body-' + String(entry.id).replace(/[^a-z0-9_-]/gi, '');
    var div = el('div', {
      class: 'p-log-body' + (long && !expanded ? ' p-clamped' : ''),
      id: bodyId
    }, linkify(body));
    if (!long) return div;
    return [div, el('button', {
      type: 'button',
      class: 'p-linkbtn p-more',
      'aria-expanded': expanded ? 'true' : 'false',
      'aria-controls': bodyId,
      dataset: { pk: 'log-more-' + entry.id },
      'on:click': function () {
        if (expanded) delete ui.expanded[entry.id];
        else ui.expanded[entry.id] = true;
        render();
      }
    }, expanded ? 'Show less' : 'Show more')];
  }

  function buildEditItem(node, entry) {
    return el('li', { class: 'p-log-entry p-log-editing' }, buildLogForm(ui.editDraft, {
      prefix: 'edit',
      heading: 'Edit log entry',
      submitText: 'Save changes',
      onCancel: function () {
        discardDraft(ui.editDraft);
        ui.editingLogId = null;
        ui.editDraft = null;
        ui.focusAfter = 'log-edit-' + entry.id;
        render();
      },
      onSubmit: function (payload) {
        var prev = { id: ui.editingLogId, draft: ui.editDraft };
        ui.editingLogId = null;
        ui.editDraft = null;
        ui.focusAfter = 'log-edit-' + entry.id;
        try {
          store().updateLog(node.id, entry.id, payload);
        } catch (err) {
          ui.editingLogId = prev.id;
          ui.editDraft = prev.draft;
          ui.focusAfter = null;
          render();
          util.toast('Could not save entry: ' + errMsg(err), 'error');
          return;
        }
        commitDraftIds(prev.draft);
        util.toast('Log entry updated', 'success');
      }
    }));
  }

  function buildLogForm(draft, opts) {
    var p = opts.prefix;
    function bind(field) {
      return function (e) { draft[field] = e.target.value; };
    }
    var ids = {
      date: 'p-' + p + '-date', title: 'p-' + p + '-title',
      body: 'p-' + p + '-body', links: 'p-' + p + '-links'
    };

    // Notes body: no maxlength (the browser would silently truncate pastes); instead show a
    // live counter and refuse to save over the store's cap with an inline message.
    var bodyMax = maxLogBody();
    var bodyCount = el('span', { class: 'p-count', 'aria-hidden': 'true' });
    var bodyMsg = el('span', { class: 'p-field-error', id: ids.body + '-err', role: 'alert' });
    var bodyMeta = el('div', { class: 'p-field-meta' }, bodyMsg, bodyCount);
    var bodyTa = el('textarea', {
      id: ids.body, class: 'input p-textarea', rows: '5',
      placeholder: 'What did you build, test or learn? Results, numbers, lessons…',
      dataset: { pk: p + '-body' },
      'on:input': function (e) { draft.body = e.target.value; updateBodyCount(false); },
      'on:paste': function (e) {
        var cd = e.clipboardData;
        var txt = cd && typeof cd.getData === 'function' ? cd.getData('text') : '';
        if (!txt) return;
        var ta = e.target;
        var sel = (ta.selectionEnd || 0) - (ta.selectionStart || 0);
        var next = bodyLen(ta.value) - Math.max(0, sel) + bodyLen(txt);
        if (next > bodyMax) {
          // Let the paste through untruncated, but tell the user right away.
          setTimeout(function () { updateBodyCount(true); }, 0);
        }
      }
    });
    bodyTa.value = draft.body || '';
    function bodyLen(s) { return String(s || '').replace(/\r\n?/g, '\n').length; }
    function bodyOver() { return bodyLen(String(draft.body || '').replace(/\s+$/, '')) - bodyMax; }
    function updateBodyCount(announce) {
      var n = bodyLen(String(draft.body || '').replace(/\s+$/, ''));
      var over = n - bodyMax;
      bodyCount.textContent = n.toLocaleString() + ' / ' + bodyMax.toLocaleString();
      bodyMeta.classList.toggle('p-near', n >= bodyMax * 0.9);
      bodyMeta.classList.toggle('p-over', over > 0);
      bodyTa.classList.toggle('p-invalid', over > 0);
      if (over > 0) {
        bodyTa.setAttribute('aria-invalid', 'true');
        bodyTa.setAttribute('aria-describedby', bodyMsg.id);
        if (announce || bodyMsg.textContent) {
          bodyMsg.textContent = 'Notes are ' + over.toLocaleString() + ' characters over the ' +
            bodyMax.toLocaleString() + '-character limit. Shorten them to save.';
        }
      } else {
        bodyTa.removeAttribute('aria-invalid');
        bodyTa.removeAttribute('aria-describedby');
        bodyMsg.textContent = '';
      }
    }
    updateBodyCount(false);

    var form = el('form', {
      class: 'p-log-form',
      'aria-label': opts.heading,
      novalidate: true,
      'on:submit': function (e) {
        e.preventDefault();
        var title = String(draft.title || '').trim();
        var body = String(draft.body || '').replace(/\s+$/, '');
        var parsed = parseLinks(draft.links);
        var atts = cloneAtts(draft.attachments);
        if (draft.pending) {
          util.toast('Images are still being processed — try again in a moment.', 'warn');
          return;
        }
        if (bodyOver() > 0) {
          updateBodyCount(true);
          bodyTa.focus();
          return;
        }
        if (!title && !body.trim() && atts.length) title = atts.length === 1 ? 'Photo' : atts.length + ' photos';
        if (!title && !body.trim()) {
          util.toast('Give the entry a title or some notes first.', 'warn');
          var t = form.querySelector('#' + ids.title);
          if (t) t.focus();
          return;
        }
        if (parsed.bad.length) {
          util.toast('Ignored ' + plural(parsed.bad.length, 'invalid link') + ' (only http(s) and mailto links are kept): ' +
            listPreview(parsed.bad.map(function (b) { return b.length > 40 ? b.slice(0, 39) + '…' : b; }), 3), 'warn');
        }
        opts.onSubmit({
          date: isIsoDate(draft.date) ? draft.date : util.today(),
          title: title,
          body: body,
          links: parsed.ok,
          attachments: atts
        });
      },
      'on:paste': function (e) {
        var files = filesFromTransfer(e.clipboardData).filter(function (f) { return /^image\//i.test(f.type || ''); });
        if (!files.length) return;
        e.preventDefault();
        addFiles(draft, files);
      },
      'on:dragover': function (e) {
        if (!hasFiles(e.dataTransfer)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = att() ? 'copy' : 'none';
        form.classList.add('p-drop-active');
      },
      'on:dragleave': function (e) {
        if (!e.relatedTarget || !form.contains(e.relatedTarget)) form.classList.remove('p-drop-active');
      },
      'on:drop': function (e) {
        if (!hasFiles(e.dataTransfer)) return;
        e.preventDefault();
        e.stopPropagation();
        form.classList.remove('p-drop-active');
        addFiles(draft, filesFromTransfer(e.dataTransfer));
      },
      'on:keydown': function (e) {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          opts.onCancel();
        } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          if (typeof form.requestSubmit === 'function') form.requestSubmit();
          else form.dispatchEvent(new Event('submit', { cancelable: true }));
        }
      }
    },
      el('div', { class: 'p-form-title' }, opts.heading),
      el('div', { class: 'p-form-row' },
        el('label', { class: 'p-field p-field-date', for: ids.date },
          el('span', { class: 'p-label' }, 'Date'),
          el('input', {
            id: ids.date, type: 'date', class: 'input', value: draft.date || util.today(),
            required: true, dataset: { pk: p + '-date' }, 'on:input': bind('date'), 'on:change': bind('date')
          })
        ),
        el('label', { class: 'p-field p-field-grow', for: ids.title },
          el('span', { class: 'p-label' }, 'Title'),
          el('input', {
            id: ids.title, type: 'text', class: 'input', value: draft.title || '', maxlength: '200',
            placeholder: 'e.g. First static fire', dataset: { pk: p + '-title' }, 'on:input': bind('title')
          })
        )
      ),
      el('label', { class: 'p-field', for: ids.body },
        el('span', { class: 'p-label' }, 'Notes'),
        bodyTa
      ),
      bodyMeta,
      el('label', { class: 'p-field', for: ids.links },
        el('span', { class: 'p-label' }, 'Links ', el('span', { class: 'p-label-dim' }, '(one per line)')),
        (function () {
          var ta = el('textarea', {
            id: ids.links, class: 'input p-textarea p-mono', rows: '2',
            placeholder: 'https://…', spellcheck: 'false',
            dataset: { pk: p + '-links' }, 'on:input': bind('links')
          });
          ta.value = draft.links || '';
          return ta;
        })()
      ),
      buildAttField(draft, p),
      el('div', { class: 'p-form-actions' },
        el('span', { class: 'p-kbd-hint' }, 'Ctrl+Enter to save · Esc to cancel'),
        el('button', {
          type: 'button', class: 'btn btn-ghost p-btn-sm', dataset: { pk: p + '-cancel' },
          'on:click': function () { opts.onCancel(); }
        }, 'Cancel'),
        el('button', { type: 'submit', class: 'btn btn-primary p-btn-sm', dataset: { pk: p + '-submit' } }, opts.submitText)
      )
    );
    return form;
  }

  /** Attachments area of the log form: attach button, drop/paste hint, removable thumbnails. */
  function buildAttField(draft, p) {
    var A = att();
    var list = draft.attachments || (draft.attachments = []);
    if (!A && !list.length) return null;
    var count = list.length + (draft.pending || 0);
    var input = el('input', {
      type: 'file', accept: 'image/*', multiple: true, hidden: true, tabindex: '-1',
      'on:change': function (e) { var fs = e.target.files; addFiles(draft, fs); e.target.value = ''; }
    });
    var head = el('div', { class: 'p-att-zone' },
      A ? el('button', {
        type: 'button', class: 'btn p-btn-sm p-att-add', dataset: { pk: p + '-attach' },
        disabled: count >= MAX_ATT ? true : null,
        'on:click': function () { input.click(); }
      }, '📎 Attach images') : null,
      el('span', { class: 'p-att-hint' }, A ? 'or drop / paste (Ctrl+V) images here' : 'Image attachments unavailable'),
      el('span', { class: 'p-att-count' }, count + '/' + MAX_ATT),
      input
    );
    var ul = null;
    if (list.length || draft.pending) {
      ul = el('ul', { class: 'p-att-strip p-att-edit', dataset: { count: String(count) }, 'aria-label': 'Attached images' });
      list.forEach(function (a, i) {
        var rm = el('button', {
          type: 'button', class: 'p-att-remove', title: 'Remove image',
          'aria-label': 'Remove image ' + (a.name || (i + 1)), dataset: { pk: p + '-att-rm-' + a.id },
          'on:click': function () {
            var at = draft.attachments.indexOf(a);
            if (at < 0) return;
            draft.attachments.splice(at, 1);
            var ni = draft.newIds.indexOf(a.id);
            if (ni >= 0) {
              // Uploaded in this draft and never saved: safe to delete right away.
              draft.newIds.splice(ni, 1);
              if (A) { if (A.unpin) A.unpin(a.id); A.remove(a.id).catch(function () {}); }
            } // Saved images keep their blob (undo may bring the reference back; gc() cleans up).
            var next = draft.attachments[at] || draft.attachments[at - 1];
            ui.focusAfter = next ? p + '-att-rm-' + next.id : p + '-attach';
            render();
          }
        }, '✕');
        ul.appendChild(attTile(list, i, p + '-att-' + a.id, rm));
      });
      for (var k = 0; k < (draft.pending || 0); k++) {
        ul.appendChild(el('li', { class: 'p-att-item' },
          el('div', { class: 'p-att-thumb p-att-pending', role: 'status', 'aria-label': 'Processing image…' },
            el('span', { class: 'p-att-spin', 'aria-hidden': 'true' }))));
      }
    }
    return el('div', { class: 'p-field p-att-field' },
      el('span', { class: 'p-label' }, 'Images ', el('span', { class: 'p-label-dim' }, '(stored on this computer)')),
      head, ul);
  }

  /** Images dropped anywhere on the panel: attach to the open form, or start a new entry with them. */
  function onPanelDragOver(e) {
    if (!hasFiles(e.dataTransfer) || !isOpen) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = att() ? 'copy' : 'none';
  }

  function onPanelDrop(e) {
    if (!hasFiles(e.dataTransfer) || !isOpen) return;
    e.preventDefault();
    if (!att()) { util.toast('Image attachments are not available.', 'warn'); return; }
    var files = filesFromTransfer(e.dataTransfer);
    if (ui.editingLogId && ui.editDraft) { addFiles(ui.editDraft, files); return; }
    if (!ui.adding) { ui.adding = true; ui.focusAfter = 'add-title'; }
    addFiles(ui.addDraft, files);
  }

  /* ---------------- footer ---------------- */

  function buildFooter(node) {
    return el('footer', { class: 'p-footer' },
      el('button', {
        type: 'button', class: 'btn', dataset: { pk: 'foot-edit' }, title: 'Edit this tech',
        'on:click': function () { bus.emit('node:edit', { id: node.id }); }
      }, '✎ Edit'),
      el('button', {
        type: 'button', class: 'btn btn-ghost', dataset: { pk: 'foot-center' }, title: 'Center this tech in the tree',
        'on:click': function () { bus.emit('node:focus', { id: node.id }); }
      }, '◎ Center in tree'),
      el('span', { class: 'p-footer-spacer' }),
      el('button', {
        type: 'button', class: 'btn btn-danger', dataset: { pk: 'foot-delete' }, title: 'Delete this tech',
        'on:click': function () { deleteNode(node.id); }
      }, 'Delete')
    );
  }

  function deleteNode(id) {
    var node = getNode(id);
    if (!node) return;
    var deps = childrenOf(id).length;
    var logs = (node.log || []).length;
    var msg = 'Delete “' + node.title + '”?';
    if (deps) msg += ' ' + plural(deps, 'tech') + ' depend' + (deps === 1 ? 's' : '') + ' on it and will lose it as a prerequisite.';
    if (logs) msg += ' Its ' + plural(logs, 'log entry', 'log entries') + ' will be lost.';
    msg += ' This cannot be undone.';
    util.confirm(msg, { okText: 'Delete tech', danger: true }).then(function (ok) {
      if (!ok || !getNode(id)) return;
      var title = node.title;
      try {
        store().remove(id);
      } catch (err) {
        util.toast('Could not delete: ' + errMsg(err), 'error');
        return;
      }
      if (isOpen && currentId === id) hide();
      bus.emit('node:select', { id: null });
      util.toast('Deleted “' + title + '”', 'info');
    });
  }

  /* ---------------- events ---------------- */

  function modalIsOpen() {
    if (document.querySelector('dialog[open]')) return true;
    var mr = document.getElementById('modal-root');
    if (mr && mr.children.length) {
      for (var i = 0; i < mr.children.length; i++) {
        var c = mr.children[i];
        if (!c.hidden && c.offsetParent !== null) return true;
      }
    }
    return false;
  }

  function onKeydown(e) {
    if (e.key !== 'Escape' || !isOpen || e.defaultPrevented) return;
    if (modalIsOpen()) return;
    var openMenu = document.querySelector('.menu:not([hidden])');
    if (openMenu) return;
    e.preventDefault();
    close();
  }

  function init() {
    root = document.getElementById('panel');
    if (!root) { console.warn('[PSP.panel] aside#panel not found'); return; }
    root.classList.add('p-root');
    root.setAttribute('inert', '');
    root.setAttribute('aria-hidden', 'true');
    root.setAttribute('tabindex', '-1');
    root.setAttribute('aria-labelledby', 'p-title');

    bus.on('node:select', function (p) {
      if (p && p.id) open(p.id);
      else if (isOpen) hide();
    });
    bus.on('node:focus', function (p) {
      if (p && p.id && p.id !== currentId) open(p.id);
    });
    bus.on('state:changed', function (p) {
      if (!isOpen) return;
      if (p && p.reason === 'layout') return;
      if (!getNode(currentId)) { hide(); return; }
      if (p && (p.reason === 'import' || p.reason === 'reset')) { discardDraft(ui.addDraft); discardDraft(ui.editDraft); ui = freshUi(); }
      render();
    });
    root.addEventListener('dragover', onPanelDragOver);
    root.addEventListener('drop', onPanelDrop);
    document.addEventListener('keydown', onKeydown);
  }

  PSP.panel = {
    init: init,
    open: open,
    close: close,
    isOpen: function () { return isOpen; },
    currentId: function () { return currentId; }
  };
})(window.PSP);
