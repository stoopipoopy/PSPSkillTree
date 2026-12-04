/* Petro Space Program — core: namespace, event bus, utilities. See SPEC.md. */
(function () {
  'use strict';
  var PSP = (window.PSP = window.PSP || {});

  PSP.CATEGORIES = {
    foundations:   { key: 'foundations',   label: 'Foundations',              color: 'var(--cat-foundations)',   hex: '#94a3b8', icon: '📐' },
    propulsion:    { key: 'propulsion',    label: 'Propulsion',               color: 'var(--cat-propulsion)',    hex: '#f97316', icon: '🔥' },
    structures:    { key: 'structures',    label: 'Structures & Materials',   color: 'var(--cat-structures)',    hex: '#a78bfa', icon: '🧱' },
    aerodynamics:  { key: 'aerodynamics',  label: 'Aerodynamics',             color: 'var(--cat-aerodynamics)',  hex: '#22d3ee', icon: '🌬️' },
    avionics:      { key: 'avionics',      label: 'Avionics & Electronics',   color: 'var(--cat-avionics)',      hex: '#4ade80', icon: '📟' },
    software:      { key: 'software',      label: 'Software & Simulation',    color: 'var(--cat-software)',      hex: '#60a5fa', icon: '💻' },
    recovery:      { key: 'recovery',      label: 'Recovery',                 color: 'var(--cat-recovery)',      hex: '#f472b6', icon: '🪂' },
    manufacturing: { key: 'manufacturing', label: 'Manufacturing',            color: 'var(--cat-manufacturing)', hex: '#facc15', icon: '🛠️' },
    testing:       { key: 'testing',       label: 'Testing & Ground Systems', color: 'var(--cat-testing)',       hex: '#fb7185', icon: '🧪' },
    vehicles:      { key: 'vehicles',      label: 'Vehicles & Milestones',    color: 'var(--cat-vehicles)',      hex: '#38bdf8', icon: '🛰️' }
  };

  PSP.STATES = {
    locked:        { key: 'locked',      label: 'Locked',      color: 'var(--state-locked)' },
    available:     { key: 'available',   label: 'Available',   color: 'var(--state-available)' },
    'in-progress': { key: 'in-progress', label: 'In progress', color: 'var(--state-progress)' },
    unlocked:      { key: 'unlocked',    label: 'Unlocked',    color: 'var(--state-unlocked)' }
  };

  /* ---------------- event bus ---------------- */
  var handlers = {};
  PSP.bus = {
    on: function (evt, fn) {
      (handlers[evt] = handlers[evt] || []).push(fn);
      return function () { PSP.bus.off(evt, fn); };
    },
    off: function (evt, fn) {
      var list = handlers[evt];
      if (!list) return;
      var i = list.indexOf(fn);
      if (i >= 0) list.splice(i, 1);
    },
    emit: function (evt, payload) {
      var list = (handlers[evt] || []).slice();
      for (var i = 0; i < list.length; i++) {
        try { list[i](payload || {}); }
        catch (err) { console.error('[PSP.bus] handler for "' + evt + '" failed:', err); }
      }
    }
  };

  /* ---------------- utilities ---------------- */
  var util = (PSP.util = {});

  util.esc = function (s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  };

  util.SLUG_MAX = 48;

  /** Slug [a-z0-9-]+ of at most `max` (default 48) chars, cut at a hyphen when possible; HTML-ish junk stripped. */
  util.slugify = function (s, max) {
    max = max > 0 ? Math.floor(max) : util.SLUG_MAX;
    var slug = String(s == null ? '' : s)
      .replace(/\x3c!--[\s\S]*?--\x3e/g, ' ')
      .replace(/<\/?[a-z!?][^<>]*>?/gi, ' ')               // tags (incl. unterminated ones)
      .replace(/&(?:#\d+|#x[0-9a-f]+|[a-z][a-z0-9]*);?/gi, ' ') // entities
      .toLowerCase()
      .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    if (slug.length > max) {
      var cut = slug.slice(0, max + 1);
      var dash = cut.lastIndexOf('-');
      slug = (dash >= Math.floor(max / 2) ? cut.slice(0, dash) : slug.slice(0, max)).replace(/-+$/, '');
    }
    return slug || 'tech';
  };

  util.uid = function (prefix) {
    return (prefix || 'id') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  };

  util.today = function () {
    var d = new Date();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + m + '-' + day;
  };

  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  util.formatDate = function (iso) {
    if (!iso) return '';
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
    if (!m) return String(iso);
    return MONTHS[parseInt(m[2], 10) - 1] + ' ' + parseInt(m[3], 10) + ', ' + m[1];
  };

  util.debounce = function (fn, ms) {
    var t;
    return function () {
      var args = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, ms);
    };
  };

  /** el('div', {class:'x', text:'hi', 'on:click': fn, dataset:{id:1}}, child, 'text', [moreChildren]) */
  util.el = function (tag, attrs) {
    var node = document.createElement(tag);
    attrs = attrs || {};
    Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (k === 'html') node.innerHTML = v;
      else if (k === 'dataset') Object.keys(v).forEach(function (d) { node.dataset[d] = v[d]; });
      else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
      else if (k.indexOf('on:') === 0) node.addEventListener(k.slice(3), v);
      else if (v === true) node.setAttribute(k, '');
      else node.setAttribute(k, v);
    });
    var append = function (c) {
      if (c == null || c === false) return;
      if (Array.isArray(c)) { c.forEach(append); return; }
      node.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
    };
    for (var i = 2; i < arguments.length; i++) append(arguments[i]);
    return node;
  };

  util.catOf = function (node) {
    return (node && PSP.CATEGORIES[node.category]) || PSP.CATEGORIES.foundations;
  };

  util.toast = function (message, kind) {
    var root = typeof document !== 'undefined' ? document.getElementById('toasts') : null;
    if (!root) { console.log('[toast]', message); return; }
    var t = util.el('div', { class: 'toast toast-' + (kind || 'info') }, message);
    root.appendChild(t);
    requestAnimationFrame(function () { t.classList.add('show'); });
    setTimeout(function () {
      t.classList.remove('show');
      setTimeout(function () { t.remove(); }, 300);
    }, kind === 'error' ? 5000 : 3000);
  };

  // Confirms are queued so overlapping calls each get their own answer.
  var confirmQueue = Promise.resolve();
  util.confirm = function (message, opts) {
    var run = function () { return showConfirm(message, opts); };
    var p = confirmQueue.then(run, run);
    confirmQueue = p.catch(function () {});
    return p;
  };

  function showConfirm(message, opts) {
    opts = opts || {};
    var dlg = document.getElementById('confirm-dialog');
    if (!dlg || typeof dlg.showModal !== 'function') return Promise.resolve(window.confirm(message));
    dlg.querySelector('.confirm-msg').textContent = message;
    var ok = dlg.querySelector('.confirm-ok');
    ok.textContent = opts.okText || 'OK';
    ok.className = 'btn confirm-ok ' + (opts.danger ? 'btn-danger' : 'btn-primary');
    dlg.returnValue = '';
    return new Promise(function (resolve) {
      dlg.addEventListener('close', function onClose() {
        dlg.removeEventListener('close', onClose);
        resolve(dlg.returnValue === 'ok');
      });
      dlg.showModal();
      ok.focus();
    });
  }
})();
