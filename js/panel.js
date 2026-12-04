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
    return { date: util.today(), title: '', body: '', links: '' };
  }

  function freshUi() {
    return { adding: false, addDraft: blankDraft(), editingLogId: null, editDraft: null, celebrate: false, focusAfter: null, expanded: {}, pathAll: false };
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
    ui = freshUi();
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
    if (switching) ui = freshUi();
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

    var frag = document.createDocumentFragment();
    frag.appendChild(buildHeader(node, cat));
    frag.appendChild(el('div', { class: 'p-body' },
      buildStatus(node),
      buildAbout(node),
      buildRequires(node),
      buildPath(node),
      buildUnlocks(node),
      buildLog(node)
    ));
    frag.appendChild(buildFooter(node));

    root.textContent = '';
    root.appendChild(frag);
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
                links: (entry.links || []).join('\n')
              };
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
      })) : null
    );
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

    var form = el('form', {
      class: 'p-log-form',
      'aria-label': opts.heading,
      novalidate: true,
      'on:submit': function (e) {
        e.preventDefault();
        var title = String(draft.title || '').trim();
        var body = String(draft.body || '').replace(/\s+$/, '');
        var parsed = parseLinks(draft.links);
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
          links: parsed.ok
        });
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
        (function () {
          var ta = el('textarea', {
            id: ids.body, class: 'input p-textarea', rows: '5', maxlength: '50000',
            placeholder: 'What did you build, test or learn? Results, numbers, lessons…',
            dataset: { pk: p + '-body' }, 'on:input': bind('body')
          });
          ta.value = draft.body || '';
          return ta;
        })()
      ),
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
      if (p && (p.reason === 'import' || p.reason === 'reset')) { ui = freshUi(); }
      render();
    });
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
