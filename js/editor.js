/* Petro Space Program — editor: node create/edit modal + suggestion-library browser. See SPEC.md. */
(function (PSP) {
  'use strict';

  var util = PSP.util;
  var bus = PSP.bus;
  /* util.el plus support for CSS custom properties in `style` objects (Object.assign ignores them). */
  function el(tag, attrs) {
    var vars = null;
    if (attrs && attrs.style && typeof attrs.style === 'object') {
      var plain = {};
      Object.keys(attrs.style).forEach(function (k) {
        if (k.indexOf('--') === 0) (vars = vars || {})[k] = attrs.style[k];
        else plain[k] = attrs.style[k];
      });
      attrs = Object.assign({}, attrs, { style: plain });
    }
    var args = Array.prototype.slice.call(arguments);
    args[1] = attrs;
    var node = util.el.apply(null, args);
    if (vars) Object.keys(vars).forEach(function (k) { node.style.setProperty(k, vars[k]); });
    return node;
  }

  var EMOJI = [
    '🚀', '🛰️', '🔥', '💥', '🧨', '⛽', '🧪', '⚗️', '🔬', '🧱',
    '🔩', '⚙️', '🛠️', '🔧', '🖨️', '📐', '📏', '🧮', '📊', '📈',
    '💻', '🖥️', '📟', '📡', '🔋', '⚡', '🔌', '🧭', '🌬️', '🪂',
    '🎯', '🌡️', '⏱️', '🔭', '🌍', '🌙', '☄️', '🛡️', '🏁', '🏆',
    '🎓', '📦', '🧰', '🧲', '💨', '❄️'
  ];
  var ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
  var DESC_MAX = 5000;          // SPEC round 3: description max length everywhere
  var DESC_WARN = 4500;

  /* Quick-start templates for the new-tech form: prefill category, icon and tags. */
  var TEMPLATES = [
    { key: 'milestone', label: 'Milestone', icon: '🏁', cat: 'vehicles', tags: ['milestone'],
      hint: 'A flight, certification or program milestone',
      titlePh: 'e.g. First Successful L2 Flight',
      descPh: 'What does reaching this milestone prove? Date, vehicle, success criteria…' },
    { key: 'component', label: 'Component', icon: '🔩', cat: 'structures', tags: ['component', 'hardware'],
      hint: 'A part or subsystem you design and build',
      titlePh: 'e.g. Composite Nose Cone',
      descPh: 'What is this part, what does it do and what are its key requirements?' },
    { key: 'skill', label: 'Skill', icon: '🎓', cat: 'foundations', tags: ['skill'],
      hint: 'A skill or body of knowledge to learn',
      titlePh: 'e.g. Orbital Mechanics Basics',
      descPh: 'What will you be able to do once you have learned this?' },
    { key: 'test-campaign', label: 'Test campaign', icon: '🧪', cat: 'testing', tags: ['test-campaign', 'testing'],
      hint: 'A series of ground or flight tests',
      titlePh: 'e.g. Motor Static-Fire Campaign',
      descPh: 'What are you testing, how, and what counts as a pass?' }
  ];

  function copyTitle(t) {
    var base = String(t || 'Untitled tech');
    var suffix = ' (copy)';
    return base.slice(0, 120 - suffix.length) + suffix;
  }

  /**
   * Prerequisite-search relevance (lower is better, Infinity = no match):
   * 0 title prefix · 1 a title word starts with q · 2 title contains q ·
   * 3 id / tag / category match · 4 description match.
   */
  function relevance(n, q) {
    var title = String(n.title || '').toLowerCase();
    if (title.indexOf(q) === 0) return 0;
    var words = title.split(/[^a-z0-9]+/i);
    for (var i = 0; i < words.length; i++) if (words[i] && words[i].indexOf(q) === 0) return 1;
    if (title.indexOf(q) >= 0) return 2;
    var meta = [n.id, util.catOf(n).label, (n.tags || []).join(' ')].join(' ').toLowerCase();
    if (meta.indexOf(q) >= 0) return 3;
    if (String(n.description || '').toLowerCase().indexOf(q) >= 0) return 4;
    return Infinity;
  }
  var FOCUSABLE = 'button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), ' +
    'textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

  var current = null;   // the open modal record
  var inited = false;

  /* ---------------- helpers ---------------- */

  function S() { return PSP.store; }

  function categories() {
    return Object.keys(PSP.CATEGORIES).map(function (k) { return PSP.CATEGORIES[k]; });
  }

  function confirmOpen() {
    var d = document.getElementById('confirm-dialog');
    return !!(d && d.open);
  }

  function nodeTitle(id) {
    var store = S();
    var n = store && store.get(id);
    if (n) return n.title;
    var lib = libraryEntries();
    for (var i = 0; i < lib.length; i++) if (lib[i].id === id) return lib[i].title;
    return id;
  }

  function libraryEntries() {
    return Array.isArray(PSP.LIBRARY) ? PSP.LIBRARY.filter(function (e) { return e && e.id; }) : [];
  }

  function parseTags(str) {
    var seen = {};
    return String(str || '').split(',').map(function (t) { return t.trim(); }).filter(function (t) {
      if (!t) return false;
      var k = t.toLowerCase();
      if (seen[k]) return false;
      seen[k] = true;
      return true;
    });
  }

  function dot(cat) {
    return el('span', { class: 'e-dot', style: { background: cat.color }, 'aria-hidden': 'true' });
  }

  function isVisible(node) {
    return !!(node.offsetWidth || node.offsetHeight || node.getClientRects().length);
  }

  function focusables(root) {
    return Array.prototype.filter.call(root.querySelectorAll(FOCUSABLE), isVisible);
  }

  function errMessage(e) {
    return (e && e.message) ? e.message : String(e || 'Unknown error');
  }

  /* ---------------- modal shell ---------------- */

  function openModal(o) {
    close();
    var root = document.getElementById('modal-root') || document.body;
    var titleId = util.uid('e-title');

    var head = el('header', { class: 'e-head' },
      el('div', { class: 'e-head-text' },
        el('h2', { class: 'e-title', id: titleId, text: o.title }),
        o.subtitle ? el('p', { class: 'e-subtitle', text: o.subtitle }) : null
      ),
      el('button', {
        class: 'e-close', type: 'button', 'aria-label': 'Close', title: 'Close (Esc)',
        'on:click': function () { requestClose(); }
      }, '×')
    );
    var body = el('div', { class: 'e-body' });
    var foot = el('footer', { class: 'e-foot' });
    var modal = el('div', {
      class: 'e-modal' + (o.cls ? ' ' + o.cls : ''), role: 'dialog', 'aria-modal': 'true',
      'aria-labelledby': titleId, tabindex: '-1'
    }, head, o.toolbar || null, body, foot);
    var backdrop = el('div', { class: 'e-backdrop' }, modal);

    var m = {
      kind: o.kind, backdrop: backdrop, modal: modal, head: head, body: body, foot: foot,
      prevFocus: document.activeElement, isDirty: o.isDirty || null, onKey: o.onKey || null,
      onState: o.onState || null, cleanup: [], busy: false
    };

    var downOnBackdrop = false;
    backdrop.addEventListener('mousedown', function (e) { downOnBackdrop = e.target === backdrop; });
    backdrop.addEventListener('click', function (e) {
      if (e.target === backdrop && downOnBackdrop) requestClose();
      downOnBackdrop = false;
    });

    // Keys pressed inside the modal: handle and keep them away from global app shortcuts.
    backdrop.addEventListener('keydown', function (e) {
      if (current !== m) return;
      e.stopPropagation();
      if (e.key === 'Escape') {
        if (e.defaultPrevented) return;
        e.preventDefault();
        requestClose();
        return;
      }
      if (e.key === 'Tab') { trapTab(e, m); return; }
      if (m.onKey) m.onKey(e);
    });

    // Fallback when focus somehow escaped the modal.
    m.docKey = function (e) {
      if (current !== m || confirmOpen() || m.modal.contains(e.target)) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); requestClose(); }
      else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && m.onKey) { e.stopPropagation(); m.onKey(e); }
      else if (e.key === 'Tab') {
        e.preventDefault();
        var f = focusables(m.modal);
        (f[0] || m.modal).focus();
      }
    };
    document.addEventListener('keydown', m.docKey, true);

    root.appendChild(backdrop);
    document.body.classList.add('e-modal-open');
    current = m;
    requestAnimationFrame(function () { backdrop.classList.add('e-show'); });
    return m;
  }

  function trapTab(e, m) {
    var f = focusables(m.modal);
    if (!f.length) { e.preventDefault(); m.modal.focus(); return; }
    var first = f[0], last = f[f.length - 1], active = document.activeElement;
    var inside = f.indexOf(active) >= 0;
    if (e.shiftKey && (active === first || !inside)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (active === last || !inside)) { e.preventDefault(); first.focus(); }
  }

  function requestClose() {
    var m = current;
    if (!m || m.busy) return;
    if (m.isDirty && m.isDirty()) {
      m.busy = true;
      var back = document.activeElement;
      util.confirm('Discard your unsaved changes?', { okText: 'Discard', danger: true }).then(function (ok) {
        m.busy = false;
        if (ok && current === m) close();
        else if (current === m) {
          if (back && m.modal.contains(back) && isVisible(back) && !back.disabled) back.focus();
          else {
            var f = focusables(m.modal).filter(function (x) { return !x.classList.contains('e-close'); });
            (f[0] || m.modal).focus();
          }
        }
      });
      return;
    }
    close();
  }

  function close() {
    if (!current) return;
    var m = current;
    current = null;
    document.removeEventListener('keydown', m.docKey, true);
    m.cleanup.forEach(function (fn) { try { fn(); } catch (err) { console.error(err); } });
    m.backdrop.classList.remove('e-show');
    m.backdrop.classList.add('e-leaving');
    setTimeout(function () { m.backdrop.remove(); }, 160);
    if (!current) document.body.classList.remove('e-modal-open');
    var pf = m.prevFocus;
    if (pf && typeof pf.focus === 'function' && document.contains(pf) && pf !== document.body) {
      try { pf.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
    }
  }

  /* ---------------- node editor ---------------- */

  function openNew(opts) {
    opts = opts || {};
    openNodeEditor(null, Array.isArray(opts.requires) ? opts.requires : []);
  }

  function openEdit(id) {
    var store = S();
    var node = store && store.get(id);
    if (!node) { util.toast('That tech no longer exists.', 'error'); return; }
    openNodeEditor(node, null);
  }

  /** Open the new-tech form prefilled from an existing node (title + " (copy)", no logs/status). */
  function duplicate(id) {
    var store = S();
    var src = store && store.get(id);
    if (!src) { util.toast('That tech no longer exists.', 'error'); return; }
    openNodeEditor(null, (src.requires || []).slice(), src);
  }

  function openNodeEditor(node, presetRequires, dupSrc) {
    var store = S();
    if (!store) { util.toast('Data store is not ready yet.', 'error'); return; }

    var isEdit = !!node;
    var dup = !isEdit && dupSrc ? dupSrc : null;
    var src = node || dup;   // where prefilled field values come from
    var origId = isEdit ? node.id : null;
    var defaultCat = 'foundations';
    if (dup && PSP.CATEGORIES[dup.category]) defaultCat = dup.category;
    else if (!isEdit && presetRequires && presetRequires.length) {
      var firstReq = store.get(presetRequires[0]);
      if (firstReq && PSP.CATEGORIES[firstReq.category]) defaultCat = firstReq.category;
    }

    var st = {
      idTouched: isEdit,
      requires: [],
      query: '',
      active: null,
      template: null
    };
    (isEdit ? (node.requires || []) : presetRequires || []).forEach(function (r) {
      if (r !== origId && store.get(r) && st.requires.indexOf(r) < 0) st.requires.push(r);
    });

    /* --- controls --- */
    var titleIn = el('input', {
      class: 'input', type: 'text', id: util.uid('e-f'), maxlength: '120', autocomplete: 'off',
      placeholder: 'e.g. Two-Stage Rocketry', required: true,
      value: isEdit ? node.title : dup ? copyTitle(dup.title) : ''
    });
    var idIn = el('input', {
      class: 'input e-mono', type: 'text', id: util.uid('e-f'), maxlength: '60', autocomplete: 'off',
      spellcheck: 'false', placeholder: 'auto-generated-from-title', value: isEdit ? node.id : ''
    });
    var iconIn = el('input', {
      class: 'input e-icon-input', type: 'text', id: util.uid('e-f'), maxlength: '16', autocomplete: 'off',
      placeholder: 'Emoji', value: src ? (src.icon || '') : ''
    });
    var iconPreview = el('span', { class: 'e-icon-preview', 'aria-hidden': 'true' });
    var catSel = el('select', { class: 'input e-select', id: util.uid('e-f') },
      categories().map(function (c) {
        return el('option', { value: c.key, text: c.icon + '  ' + c.label });
      })
    );
    catSel.value = src && PSP.CATEGORIES[src.category] ? src.category : defaultCat;
    var catSwatch = el('span', { class: 'e-swatch', 'aria-hidden': 'true' });
    var statusSel = el('select', { class: 'input e-select', id: util.uid('e-f') },
      el('option', { value: 'none', text: 'Not started' }),
      el('option', { value: 'in-progress', text: 'In progress' }),
      el('option', { value: 'unlocked', text: 'Unlocked' })
    );
    statusSel.value = isEdit && node.status ? node.status : 'none';
    var descIn = el('textarea', {
      class: 'input e-textarea', id: util.uid('e-f'), rows: '3', maxlength: String(DESC_MAX),
      placeholder: 'What is this tech and why does it matter? (1–3 sentences)'
    });
    descIn.value = src ? String(src.description || '').slice(0, DESC_MAX) : '';
    var descCount = el('span', { class: 'e-count', id: util.uid('e-d') });
    var descHint = el('span', { class: 'e-hint', id: util.uid('e-d'), text: 'Plain text. Line breaks are kept.' });
    var tagsIn = el('input', {
      class: 'input', type: 'text', id: util.uid('e-f'), autocomplete: 'off',
      placeholder: 'comma, separated, tags', value: src ? (src.tags || []).filter(function (t) {
        // A duplicate is a custom tech, so it should not inherit the library-origin marker.
        return !dup || String(t).toLowerCase() !== 'library';
      }).join(', ') : ''
    });

    function errBox(extra) {
      return el('div', { class: 'e-error' + (extra ? ' ' + extra : ''), id: util.uid('e-err'), role: 'alert' });
    }
    var errs = {
      title: errBox(),
      id: errBox(),
      requires: errBox(),
      general: errBox('e-error-general')
    };
    var idHint = el('div', { class: 'e-hint', id: util.uid('e-d') });
    var tagsHint = el('div', { class: 'e-hint', id: util.uid('e-d'), text: 'Separate tags with commas.' });
    var statusWarn = el('div', { class: 'e-warn', id: util.uid('e-d') });
    var srStatus = el('div', { class: 'e-sr', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' });
    titleIn.setAttribute('aria-describedby', errs.title.id);
    idIn.setAttribute('aria-describedby', idHint.id + ' ' + errs.id.id);
    descIn.setAttribute('aria-describedby', descCount.id + ' ' + descHint.id);
    tagsIn.setAttribute('aria-describedby', tagsHint.id);
    statusSel.setAttribute('aria-describedby', statusWarn.id);

    function announce(msg) {
      // Clear first so repeating the same message is still announced.
      srStatus.textContent = '';
      setTimeout(function () { srStatus.textContent = msg; }, 30);
    }

    /* --- emoji grid --- */
    var emojiGrid = el('div', { class: 'e-emoji-grid', role: 'group', 'aria-label': 'Pick an icon' },
      EMOJI.map(function (em) {
        return el('button', {
          type: 'button', class: 'e-emoji', tabindex: '-1', title: 'Use ' + em, text: em,
          'on:click': function () { iconIn.value = em; refreshIcon(); iconIn.focus(); }
        });
      })
    );
    var iconClear = el('button', {
      type: 'button', class: 'btn btn-ghost btn-sm', title: 'Use the category icon',
      'on:click': function () { iconIn.value = ''; refreshIcon(); iconIn.focus(); }
    }, 'Reset');

    /* --- prerequisite picker (combobox: focus stays in the search box, options via aria-activedescendant) --- */
    var chipsBox = el('div', { class: 'e-chips' });
    var optList = el('div', {
      class: 'e-options', id: util.uid('e-opts'), role: 'listbox', 'aria-multiselectable': 'true',
      'aria-label': 'Available prerequisites'
    });
    var pickHint = el('span', { class: 'e-sr', id: util.uid('e-d'),
      text: 'Use Up and Down to move through the list, Enter to add or remove the highlighted tech, Backspace on an empty search to remove the last prerequisite.' });
    var searchIn = el('input', {
      class: 'input e-prereq-search', type: 'text', autocomplete: 'off', spellcheck: 'false',
      placeholder: 'Search techs to add as prerequisites…', 'aria-label': 'Search prerequisites',
      role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': 'true', 'aria-controls': optList.id,
      'aria-describedby': errs.requires.id + ' ' + pickHint.id
    });
    var optCount = el('span', { class: 'e-hint e-opt-count', 'aria-hidden': 'true' });
    var optPrefix = util.uid('e-o') + '-';
    var preview = el('div', { class: 'e-preview' });

    /* --- quick-start templates (fresh new techs only) --- */
    var tplRow = null;
    if (!isEdit && !dup) {
      tplRow = el('div', { class: 'e-tpl-row', role: 'group', 'aria-label': 'Quick start templates' },
        el('span', { class: 'e-tpl-label', text: 'Quick start' }),
        TEMPLATES.map(function (t) {
          var c = PSP.CATEGORIES[t.cat] || PSP.CATEGORIES.foundations;
          return el('button', {
            type: 'button', class: 'e-tpl', 'aria-pressed': 'false', title: t.hint,
            style: { '--e-c': c.color }, dataset: { tpl: t.key },
            'on:click': function () { applyTemplate(t); }
          }, el('span', { class: 'e-tpl-icon', 'aria-hidden': 'true', text: t.icon }), t.label);
        })
      );
    }

    /* --- layout --- */
    function field(label, control, extra, cls) {
      return el('div', { class: 'e-field' + (cls ? ' ' + cls : '') },
        el('label', { class: 'e-label', for: control.id || null, text: label }),
        control, extra || null
      );
    }

    var form = el('form', { class: 'e-form', novalidate: true, autocomplete: 'off' },
      tplRow,
      el('div', { class: 'e-row e-row-icon' },
        el('div', { class: 'e-field e-field-icon' },
          el('label', { class: 'e-label', for: iconIn.id, text: 'Icon' }),
          el('div', { class: 'e-icon-wrap' }, iconPreview, iconIn)
        ),
        field('Title *', titleIn, errs.title, 'e-grow')
      ),
      el('div', { class: 'e-emoji-row' }, emojiGrid, iconClear),
      field('ID / slug', idIn, [idHint, errs.id]),
      el('div', { class: 'e-row' },
        field('Category', el('div', { class: 'e-select-wrap', id: null }, catSwatch, catSel), null, 'e-grow'),
        field('Status', statusSel, statusWarn, 'e-grow')
      ),
      field('Description', descIn, el('div', { class: 'e-field-foot' }, descHint, descCount)),
      field('Tags', tagsIn, tagsHint),
      el('div', { class: 'e-field' },
        el('div', { class: 'e-label-row' },
          el('span', { class: 'e-label', text: 'Prerequisites' }),
          el('span', { class: 'e-hint', text: 'All are required to unlock this tech.' })
        ),
        el('div', { class: 'e-prereq' },
          chipsBox,
          el('div', { class: 'e-prereq-searchrow' }, searchIn, optCount),
          optList,
          pickHint
        ),
        errs.requires
      ),
      preview,
      errs.general,
      srStatus
    );
    // Fix label association for category (select is nested in a wrapper).
    form.querySelectorAll('.e-label').forEach(function (lab) {
      if (lab.textContent === 'Category') lab.setAttribute('for', catSel.id);
    });
    form.addEventListener('submit', function (e) { e.preventDefault(); save(); });

    var deleteBtn = isEdit ? el('button', {
      type: 'button', class: 'btn btn-danger', 'on:click': onDelete
    }, 'Delete') : null;
    var dupBtn = isEdit ? el('button', {
      type: 'button', class: 'btn btn-ghost e-dup-btn', title: 'Create a new tech prefilled from this one',
      'on:click': onDuplicate
    }, '⧉ Duplicate') : null;
    var saveBtn = el('button', {
      type: 'button', class: 'btn btn-primary', 'on:click': function () { save(); }
    }, isEdit ? 'Save changes' : dup ? 'Create copy' : 'Create tech');

    var snapshot;
    function values() {
      return JSON.stringify([titleIn.value, idIn.value, iconIn.value, catSel.value, statusSel.value,
        descIn.value, tagsIn.value, st.requires.slice().sort()]);
    }

    var m = openModal({
      kind: 'editor',
      title: isEdit ? 'Edit tech' : dup ? 'Duplicate tech' : 'New tech',
      subtitle: isEdit ? node.title : dup ? 'Copy of “' + dup.title + '” — logs and status are not copied' : 'Add a technology to your tree',
      isDirty: function () { return values() !== snapshot; },
      onKey: function (e) {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save(); }
      },
      onState: function () {
        if (m.saving) return;
        if (isEdit && !store.get(origId)) {
          close();
          util.toast('The tech you were editing was removed.', 'warn');
          return;
        }
        st.requires = st.requires.filter(function (r) { return !!store.get(r); });
        renderPicker();
      }
    });
    m.body.appendChild(form);
    m.foot.appendChild(el('div', { class: 'e-foot-left' }, deleteBtn, dupBtn));
    m.foot.appendChild(el('div', { class: 'e-foot-right' },
      el('span', { class: 'e-kbd-hint' }, el('kbd', { text: navigator.platform && /Mac/i.test(navigator.platform) ? '⌘' : 'Ctrl' }), '+', el('kbd', { text: 'Enter' }), ' to save'),
      el('button', { type: 'button', class: 'btn btn-ghost', 'on:click': function () { requestClose(); } }, 'Cancel'),
      saveBtn
    ));

    /* --- behaviours --- */
    function uniqueSlug(text) {
      var base = util.slugify(text).replace(/-+$/, '') || 'tech';
      var id = base, n = 2;
      while (store.get(id) && id !== origId) {
        var suffix = '-' + n;
        id = base.slice(0, 60 - suffix.length).replace(/-+$/, '') + suffix;
        n++;
      }
      return id;
    }

    function refreshIcon() {
      var v = iconIn.value.trim();
      var cat = PSP.CATEGORIES[catSel.value] || PSP.CATEGORIES.foundations;
      iconPreview.textContent = v || cat.icon;
      iconPreview.classList.toggle('e-icon-fallback', !v);
      iconPreview.title = v ? '' : 'Category icon (default)';
      emojiGrid.querySelectorAll('.e-emoji').forEach(function (b) {
        b.classList.toggle('e-on', b.textContent === v);
      });
    }

    function refreshCat() {
      var cat = PSP.CATEGORIES[catSel.value] || PSP.CATEGORIES.foundations;
      catSwatch.style.background = cat.color;
      m.modal.style.setProperty('--e-cat', cat.color);
      refreshIcon();
    }

    function refreshId() {
      var v = idIn.value.trim();
      if (!isEdit) {
        idHint.textContent = st.idTouched ? 'Custom ID. Lowercase letters, numbers and dashes.' :
          'Generated from the title. Edit to customise.';
      } else if (v && v !== origId) {
        var refs = store.children ? store.children(origId).length : 0;
        idHint.textContent = 'Renaming from “' + origId + '”' +
          (refs ? ' — ' + refs + ' dependent tech' + (refs === 1 ? '' : 's') + ' will be updated.' : '.');
      } else {
        idHint.textContent = 'Lowercase letters, numbers and dashes.';
      }
      idHint.classList.toggle('e-hint-accent', isEdit && !!v && v !== origId);
    }

    function refreshStatusWarn() {
      var notReady = st.requires.filter(function (r) {
        return store.stateOf ? store.stateOf(r) !== 'unlocked' : false;
      });
      var msgs = [];
      if (statusSel.value === 'unlocked' && notReady.length) {
        msgs.push('Heads up: ' + notReady.length + ' prerequisite' +
          (notReady.length === 1 ? ' is' : 's are') + ' not unlocked yet.');
      }
      var wasUnlocked = isEdit && store.get(origId) && store.get(origId).status === 'unlocked';
      if (statusSel.value === 'unlocked' && !wasUnlocked && store.proofOf) {
        var pr = isEdit && store.get(origId) ? store.proofOf(origId) : { complete: false };
        if (!pr.complete) msgs.push('No proof recorded yet: add an artifact and a reflection in the panel’s Proof section.');
      }
      if (msgs.length) {
        statusWarn.textContent = msgs.join(' ');
        statusWarn.hidden = false;
      } else {
        statusWarn.textContent = '';
        statusWarn.hidden = true;
      }
    }

    function refreshPreview() {
      preview.textContent = '';
      var title = titleIn.value.trim() || 'Untitled tech';
      var reqs = st.requires.map(function (r) { return store.get(r); }).filter(Boolean);
      var label = reqs.length > 1 ? 'Combines:' : reqs.length === 1 ? 'Builds on:' : 'Root tech:';
      preview.appendChild(el('span', { class: 'e-preview-label', text: label }));
      if (!reqs.length) {
        preview.appendChild(el('span', { class: 'e-preview-muted', text: 'no prerequisites' }));
      }
      reqs.forEach(function (n, i) {
        if (i) preview.appendChild(el('span', { class: 'e-preview-op', text: '+' }));
        preview.appendChild(el('span', { class: 'e-preview-item', style: { '--e-c': util.catOf(n).color } },
          dot(util.catOf(n)), n.title));
      });
      preview.appendChild(el('span', { class: 'e-preview-op e-preview-arrow', text: '→' }));
      var cat = PSP.CATEGORIES[catSel.value] || PSP.CATEGORIES.foundations;
      preview.appendChild(el('strong', { class: 'e-preview-result' },
        el('span', { class: 'e-preview-icon', text: iconIn.value.trim() || cat.icon }), title));
    }

    function applyTemplate(t) {
      var allTplTags = {};
      TEMPLATES.forEach(function (x) { x.tags.forEach(function (tag) { allTplTags[tag.toLowerCase()] = true; }); });
      var prev = st.template;
      var turningOff = prev === t.key;
      var kept = parseTags(tagsIn.value).filter(function (tag) { return !allTplTags[tag.toLowerCase()]; });
      var prevTpl = TEMPLATES.filter(function (x) { return x.key === prev; })[0];
      if (turningOff) {
        st.template = null;
        if (iconIn.value.trim() === t.icon) iconIn.value = '';
        catSel.value = defaultCat;
        tagsIn.value = kept.join(', ');
        titleIn.placeholder = 'e.g. Two-Stage Rocketry';
        descIn.placeholder = 'What is this tech and why does it matter? (1–3 sentences)';
      } else {
        st.template = t.key;
        // Only replace the icon if the user hasn't chosen their own.
        var curIcon = iconIn.value.trim();
        if (!curIcon || (prevTpl && curIcon === prevTpl.icon)) iconIn.value = t.icon;
        catSel.value = t.cat;
        tagsIn.value = kept.concat(t.tags).join(', ');
        titleIn.placeholder = t.titlePh;
        descIn.placeholder = t.descPh;
      }
      if (tplRow) {
        tplRow.querySelectorAll('.e-tpl').forEach(function (b) {
          var on = b.dataset.tpl === st.template;
          b.classList.toggle('e-on', on);
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
      }
      refreshCat();
      refreshPreview();
    }

    var cycParent = {};   // descendant id -> the node it was reached from (for explaining cycles)
    function cycleSet() {
      var blocked = new Set();
      cycParent = {};
      if (!isEdit) return blocked;
      var all = store.getAll();
      var kids = {};
      all.forEach(function (n) {
        (n.requires || []).forEach(function (r) { (kids[r] = kids[r] || []).push(n.id); });
      });
      var queue = [origId];
      while (queue.length) {
        var cur = queue.shift();
        (kids[cur] || []).forEach(function (k) {
          if (!blocked.has(k) && k !== origId) { blocked.add(k); cycParent[k] = cur; queue.push(k); }
        });
      }
      if (typeof store.wouldCycle === 'function') {
        all.forEach(function (n) {
          if (n.id === origId || blocked.has(n.id) || st.requires.indexOf(n.id) >= 0) return;
          try { if (store.wouldCycle(origId, st.requires.concat(n.id))) blocked.add(n.id); }
          catch (err) { /* ignore */ }
        });
      }
      return blocked;
    }

    /** Human explanation of why `id` can't be a prerequisite (it already depends on this tech). */
    function cycleMessage(id) {
      var chain = [id], guard = 0;
      while (cycParent[chain[0]] && chain[0] !== origId && guard++ < 50) chain.unshift(cycParent[chain[0]]);
      var me = titleIn.value.trim() || nodeTitle(origId);
      var names = chain.map(function (x) { return x === origId ? me : nodeTitle(x); });
      var path = names.length > 1 && names.length <= 6 ? ' (' + names.join(' → ') + ')' : '';
      return '“' + nodeTitle(id) + '” can’t be a prerequisite: it already builds on “' + me + '”' + path +
        ', so adding it would create a cycle.';
    }

    function toggleReq(id) {
      var i = st.requires.indexOf(id);
      var adding = i < 0;
      if (adding) st.requires.push(id); else st.requires.splice(i, 1);
      errs.requires.textContent = '';
      errs.requires.classList.remove('e-error-info');
      searchIn.removeAttribute('aria-invalid');
      renderPicker();
      var n = st.requires.length;
      announce((adding ? 'Added ' : 'Removed ') + nodeTitle(id) + '. ' +
        (n ? n + ' prerequisite' + (n === 1 ? '' : 's') + '.' : 'No prerequisites.'));
    }

    /** Toggle the option for `id`, or explain why it can't be picked. */
    function pickOption(id) {
      if (!id) return;
      if (st.requires.indexOf(id) < 0 && cycleSet().has(id)) {
        errs.requires.classList.add('e-error-info');
        errs.requires.textContent = cycleMessage(id);
        return;
      }
      toggleReq(id);
      setActive(id, false);
    }

    function renderChips() {
      chipsBox.textContent = '';
      if (!st.requires.length) {
        chipsBox.appendChild(el('span', { class: 'e-muted', text: 'No prerequisites — this will be a root tech.' }));
        return;
      }
      st.requires.forEach(function (id) {
        var n = store.get(id);
        if (!n) return;
        var cat = util.catOf(n);
        chipsBox.appendChild(el('span', { class: 'e-chip', style: { '--e-c': cat.color } },
          dot(cat),
          el('span', { class: 'e-chip-text', text: n.title }),
          el('button', {
            type: 'button', class: 'e-chip-x', 'aria-label': 'Remove ' + n.title, title: 'Remove',
            'on:click': function () { toggleReq(id); searchIn.focus(); }
          }, '×')
        ));
      });
    }

    function renderOptions() {
      var q = st.query.trim().toLowerCase();
      var blocked = cycleSet();
      var all = store.getAll().filter(function (n) { return n.id !== origId; });
      var shown;
      if (!q) {
        shown = all.slice().sort(function (a, b) { return String(a.title).localeCompare(String(b.title)); });
      } else {
        var scored = [];
        all.forEach(function (n) {
          var s = relevance(n, q);
          if (s < Infinity) scored.push({ n: n, s: s });
        });
        scored.sort(function (a, b) {
          return a.s - b.s || String(a.n.title).localeCompare(String(b.n.title));
        });
        shown = scored.map(function (x) { return x.n; });
      }
      optList.textContent = '';
      optCount.textContent = shown.length + ' of ' + all.length;
      if (!shown.length) {
        optList.appendChild(el('div', { class: 'e-empty-small', text: all.length ? 'No techs match “' + st.query.trim() + '”.' : 'No other techs yet.' }));
        return;
      }
      var frag = document.createDocumentFragment();
      shown.forEach(function (n) {
        var cat = util.catOf(n);
        var selected = st.requires.indexOf(n.id) >= 0;
        var cyc = !selected && blocked.has(n.id);
        var state = safeState(n.id);
        var stInfo = (PSP.STATES && PSP.STATES[state]) || { label: state, color: 'var(--state-locked)' };
        var tier = safeDepth(n.id) + 1;
        frag.appendChild(el('div', {
          class: 'e-option' + (selected ? ' e-selected' : '') + (cyc ? ' e-disabled' : '') + (st.active === n.id ? ' e-active' : ''),
          role: 'option', id: optPrefix + n.id, 'aria-selected': selected ? 'true' : 'false',
          'aria-disabled': cyc ? 'true' : null,
          title: (cyc ? 'Would create a cycle' : (selected ? 'Click to remove' : 'Click to add')) + ' · ' + stInfo.label + ' · Tier ' + tier,
          dataset: { id: n.id, state: state },
          style: { '--e-c': cat.color },
          // Keep focus in the search box (combobox pattern).
          'on:mousedown': function (ev) { ev.preventDefault(); },
          'on:click': function () { pickOption(n.id); searchIn.focus(); }
        },
          el('span', { class: 'e-sdot', dataset: { state: state }, style: { background: stInfo.color }, 'aria-hidden': 'true' }),
          el('span', { class: 'e-opt-icon', text: n.icon || cat.icon, 'aria-hidden': 'true' }),
          el('span', { class: 'e-opt-title', text: n.title }),
          el('span', { class: 'e-sr', text: ' — ' + stInfo.label + ', tier ' + tier + ', ' + cat.label }),
          el('span', { class: 'e-opt-tier', text: 'T' + tier, 'aria-hidden': 'true' }),
          cyc ? el('span', { class: 'e-opt-tag', text: 'cycle' }) : el('span', { class: 'e-opt-cat', text: cat.label, 'aria-hidden': 'true' }),
          el('span', { class: 'e-opt-check', 'aria-hidden': 'true', text: selected ? '✓' : '' })
        ));
      });
      optList.appendChild(frag);
      setActive(st.active, false);
    }

    function safeState(id) {
      try { return store.stateOf ? store.stateOf(id) : 'locked'; } catch (err) { return 'locked'; }
    }

    function safeDepth(id) {
      try { return store.depthOf ? store.depthOf(id) || 0 : 0; } catch (err) { return 0; }
    }

    function renderPicker() {
      renderChips();
      renderOptions();
      refreshPreview();
      refreshStatusWarn();
    }

    function cssEsc(s) {
      return (window.CSS && CSS.escape) ? CSS.escape(s) : String(s).replace(/["\\]/g, '\\$&');
    }

    function setActive(id, scroll) {
      st.active = id || null;
      var found = null;
      optList.querySelectorAll('.e-option').forEach(function (o) {
        var on = o.dataset.id === st.active;
        o.classList.toggle('e-active', on);
        if (on) found = o;
      });
      if (found) {
        searchIn.setAttribute('aria-activedescendant', found.id);
        if (scroll !== false) found.scrollIntoView({ block: 'nearest' });
      } else {
        st.active = null;
        searchIn.removeAttribute('aria-activedescendant');
      }
    }

    function moveActive(dir) {
      var opts = Array.prototype.slice.call(optList.querySelectorAll('.e-option'));
      if (!opts.length) return;
      var ids = opts.map(function (o) { return o.dataset.id; });
      var i = ids.indexOf(st.active);
      var next;
      if (dir === 'first') next = 0;
      else if (dir === 'last') next = ids.length - 1;
      else next = i < 0 ? (dir > 0 ? 0 : ids.length - 1) : Math.max(0, Math.min(ids.length - 1, i + dir));
      setActive(ids[next]);
    }

    titleIn.addEventListener('input', function () {
      errs.title.textContent = '';
      titleIn.removeAttribute('aria-invalid');
      if (!st.idTouched) idIn.value = titleIn.value.trim() ? uniqueSlug(titleIn.value) : '';
      refreshId();
      refreshPreview();
    });
    idIn.addEventListener('input', function () {
      errs.id.textContent = '';
      idIn.removeAttribute('aria-invalid');
      // Clearing the field hands the ID back to auto-generation (refilled on blur, not mid-typing).
      st.idTouched = isEdit || idIn.value.trim() !== '';
      refreshId();
      // Live, non-intrusive duplicate check (no focus change).
      var v = idIn.value.trim();
      var other = v && v !== origId && ID_RE.test(v) ? store.get(v) : null;
      if (other) {
        errs.id.textContent = 'ID “' + v + '” is already used by “' + other.title + '”.';
        idIn.setAttribute('aria-invalid', 'true');
      }
    });
    idIn.addEventListener('blur', function () {
      var v = idIn.value.trim();
      if (!v) {
        if (isEdit) idIn.value = origId;
        else if (titleIn.value.trim()) idIn.value = uniqueSlug(titleIn.value);
        refreshId();
      } else if (!ID_RE.test(v)) { idIn.value = util.slugify(v).replace(/-+$/, ''); refreshId(); }
    });
    iconIn.addEventListener('input', function () { refreshIcon(); refreshPreview(); });
    catSel.addEventListener('change', function () { refreshCat(); refreshPreview(); });
    statusSel.addEventListener('change', refreshStatusWarn);
    var descWasMax = false;
    function refreshDescCount() {
      var len = descIn.value.length;
      descCount.textContent = len.toLocaleString() + ' / ' + DESC_MAX.toLocaleString();
      descCount.classList.toggle('e-count-warn', len >= DESC_WARN && len < DESC_MAX);
      descCount.classList.toggle('e-count-max', len >= DESC_MAX);
      if (len >= DESC_MAX && !descWasMax) announce('Description limit of ' + DESC_MAX + ' characters reached.');
      descWasMax = len >= DESC_MAX;
    }
    descIn.addEventListener('input', refreshDescCount);
    searchIn.addEventListener('input', util.debounce(function () {
      st.query = searchIn.value;
      st.active = null;
      renderOptions();
      // Highlight the best match so Enter picks it.
      if (st.query.trim()) {
        var first = optList.querySelector('.e-option:not(.e-disabled)');
        if (first) setActive(first.dataset.id);
      }
    }, 80));
    searchIn.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); moveActive(1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); moveActive(-1); }
      else if (e.key === 'PageDown') { e.preventDefault(); moveActive(8); }
      else if (e.key === 'PageUp') { e.preventDefault(); moveActive(-8); }
      else if (e.key === 'Enter' && !(e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        if (st.query !== searchIn.value) { st.query = searchIn.value; renderOptions(); }
        var id = st.active;
        if (!id && st.query.trim()) {
          var first = optList.querySelector('.e-option:not(.e-disabled):not(.e-selected)');
          id = first && first.dataset.id;
        }
        if (id) { pickOption(id); searchIn.select(); }
      } else if (e.key === 'Backspace' && !searchIn.value && st.requires.length &&
                 !(e.ctrlKey || e.metaKey || e.altKey)) {
        e.preventDefault();
        toggleReq(st.requires[st.requires.length - 1]);
      } else if (e.key === 'Escape' && searchIn.value) {
        e.preventDefault();
        searchIn.value = '';
        st.query = '';
        st.active = null;
        renderOptions();
      }
    });
    // Plain Enter in single-line inputs should not submit implicitly; Ctrl/Cmd+Enter saves (handled by modal).
    form.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !(e.ctrlKey || e.metaKey) && e.target.tagName === 'INPUT') e.preventDefault();
    });

    /* --- save / delete --- */
    function clearErrors() {
      Object.keys(errs).forEach(function (k) { errs[k].textContent = ''; });
      errs.requires.classList.remove('e-error-info');
      [titleIn, idIn, searchIn].forEach(function (i) { i.removeAttribute('aria-invalid'); });
    }

    function fail(key, msg, input) {
      errs[key].textContent = msg;
      if (input) { input.setAttribute('aria-invalid', 'true'); input.focus(); }
      else if (key === 'requires') { searchIn.setAttribute('aria-invalid', 'true'); searchIn.focus(); }
    }

    function save() {
      if (m.busy || current !== m) return;
      clearErrors();
      var title = titleIn.value.trim();
      if (!title) { fail('title', 'Title is required.', titleIn); return; }
      var id = idIn.value.trim();
      if (!id) id = isEdit ? origId : uniqueSlug(title);
      if (!ID_RE.test(id)) {
        fail('id', 'Use lowercase letters, numbers and single dashes (e.g. "two-stage-rocketry").', idIn);
        return;
      }
      if ((!isEdit || id !== origId) && store.get(id)) {
        fail('id', 'ID “' + id + '” is already used by “' + store.get(id).title + '”.', idIn);
        return;
      }
      var requires = st.requires.filter(function (r) { return !!store.get(r); });
      if (isEdit && typeof store.wouldCycle === 'function') {
        var cyc = false;
        try { cyc = store.wouldCycle(origId, requires); } catch (err) { cyc = false; }
        if (cyc) { fail('requires', 'These prerequisites would create a cycle.'); return; }
      }
      var data = {
        id: id,
        title: title,
        icon: iconIn.value.trim(),
        category: catSel.value,
        description: descIn.value.trim(),
        tags: parseTags(tagsIn.value),
        requires: requires
      };
      var status = statusSel.value;
      var saved;
      m.saving = true;
      try {
        if (!isEdit) {
          data.custom = true;
          if (typeof store.canAdd === 'function') {
            var chk = store.canAdd(data);
            if (chk && chk.ok === false) throw new Error(chk.error || 'This tech cannot be added.');
          }
          saved = store.add(data);
          var newId = (saved && saved.id) || id;
          if (status !== 'none') store.setStatus(newId, status);
          saved = store.get(newId) || saved;
        } else {
          saved = store.update(origId, data);
          var nid = (saved && saved.id) || id;
          var prev = store.get(nid);
          if (prev && (prev.status || 'none') !== status) store.setStatus(nid, status);
          saved = store.get(nid) || saved;
        }
      } catch (err) {
        m.saving = false;
        var msg = errMessage(err);
        if (/cycle|prereq|requires/i.test(msg)) fail('requires', msg);
        else if (/\bid\b|slug/i.test(msg)) fail('id', msg, idIn);
        else if (/title/i.test(msg)) fail('title', msg, titleIn);
        else fail('general', msg);
        return;
      }
      m.saving = false;
      var finalId = (saved && saved.id) || id;
      snapshot = values();
      close();
      util.toast((isEdit ? 'Saved “' : 'Created “') + title + '”', 'success');
      bus.emit('node:select', { id: finalId });
      bus.emit('node:focus', { id: finalId });
    }

    function onDelete() {
      if (m.busy) return;
      var n = store.get(origId);
      if (!n) { close(); return; }
      var kids = store.children ? store.children(origId) : [];
      var logs = (n.log || []).length;
      var msg = 'Delete “' + n.title + '”?';
      if (kids.length) msg += ' It is a prerequisite for ' + kids.length + ' tech' + (kids.length === 1 ? '' : 's') + '; those links will be removed.';
      if (logs) msg += ' Its ' + logs + ' log entr' + (logs === 1 ? 'y' : 'ies') + ' will be lost.';
      msg += ' This cannot be undone.';
      m.busy = true;
      util.confirm(msg, { okText: 'Delete', danger: true }).then(function (ok) {
        m.busy = false;
        if (current !== m) return;
        if (!ok) { deleteBtn.focus(); return; }
        m.saving = true;
        try {
          store.remove(origId);
        } catch (err) {
          m.saving = false;
          fail('general', errMessage(err));
          return;
        }
        m.saving = false;
        close();
        util.toast('Deleted “' + n.title + '”', 'success');
        bus.emit('node:select', { id: null });
      });
    }

    function onDuplicate() {
      if (m.busy || current !== m) return;
      var go = values() !== snapshot ?
        util.confirm('Discard your unsaved changes and duplicate the saved version of this tech?', { okText: 'Discard & duplicate', danger: true }) :
        Promise.resolve(true);
      m.busy = true;
      go.then(function (ok) {
        m.busy = false;
        if (current !== m) return;
        if (!ok) { dupBtn.focus(); return; }
        if (!store.get(origId)) { close(); util.toast('That tech no longer exists.', 'error'); return; }
        var back = m.prevFocus;
        close();
        duplicate(origId);
        // Return focus to whatever opened the original editor, not the (removed) Duplicate button.
        if (current && back && document.contains(back)) current.prevFocus = back;
      });
    }

    /* --- initial render --- */
    if (dup) idIn.value = uniqueSlug(titleIn.value);
    refreshCat();
    refreshId();
    refreshDescCount();
    renderPicker();
    statusWarn.hidden = !statusWarn.textContent;
    snapshot = values();
    setTimeout(function () {
      if (current !== m) return;
      titleIn.focus();
      if (isEdit || dup) titleIn.select();
    }, 0);
  }

  /* ---------------- library browser ---------------- */

  function addFromLibrary(entry) {
    var store = S();
    var res;
    if (typeof store.addFromLibrary === 'function') {
      res = store.addFromLibrary(entry.id);
      if (res && !res.node && res.id) res = { node: res, dropped: [] };
    } else {
      var reqs = Array.isArray(entry.requires) ? entry.requires : [];
      var keep = reqs.filter(function (r) { return !!store.get(r); });
      var node = store.add(Object.assign({}, entry, {
        custom: false, requires: keep, tags: (entry.tags || []).slice(), status: 'none', log: []
      }));
      res = { node: node, dropped: reqs.filter(function (r) { return keep.indexOf(r) < 0; }) };
    }
    res = res || {};
    res.dropped = Array.isArray(res.dropped) ? res.dropped : [];
    return res;
  }

  function openLibrary() {
    var store = S();
    if (!store) { util.toast('Data store is not ready yet.', 'error'); return; }

    var st = { query: '', cats: new Set(), added: new Set(), hideAdded: false };
    var searchIn = el('input', {
      class: 'input e-lib-search', type: 'search', autocomplete: 'off',
      placeholder: 'Search the library…', 'aria-label': 'Search library'
    });
    var countEl = el('span', { class: 'e-hint e-lib-count', 'aria-live': 'polite' });
    var hideBtn = el('button', {
      type: 'button', class: 'e-fchip e-lib-hide', 'aria-pressed': 'false',
      title: 'Hide techs that are already in your tree',
      'on:click': function () {
        st.hideAdded = !st.hideAdded;
        hideBtn.setAttribute('aria-pressed', st.hideAdded ? 'true' : 'false');
        hideBtn.classList.toggle('e-on', st.hideAdded);
        render();
      }
    }, 'Hide added');
    var chipsRow = el('div', { class: 'e-lib-chips', role: 'group', 'aria-label': 'Filter by category' });
    var toolbar = el('div', { class: 'e-toolbar' },
      el('div', { class: 'e-lib-searchrow' }, searchIn, countEl, hideBtn),
      chipsRow
    );
    var list = el('div', { class: 'e-lib-list' });
    var addAllBtn = el('button', { type: 'button', class: 'btn', 'on:click': addAll }, 'Add all shown');

    var m = openModal({
      kind: 'library',
      title: 'Tech Library',
      subtitle: 'Optional, advanced techs you can graft onto your tree.',
      cls: 'e-modal-wide',
      toolbar: toolbar,
      onState: function () { if (!m.batch) render(); }
    });
    m.body.appendChild(list);
    m.foot.appendChild(el('div', { class: 'e-foot-left' },
      el('span', { class: 'e-hint', text: 'Missing prerequisites are dropped when a tech is added.' })));
    m.foot.appendChild(el('div', { class: 'e-foot-right' },
      addAllBtn,
      el('button', { type: 'button', class: 'btn btn-primary', 'on:click': function () { close(); } }, 'Done')
    ));

    function pool() {
      // Techs already in the tree stay visible (marked "In your tree") unless hidden.
      return libraryEntries().filter(function (e) { return !st.hideAdded || !store.get(e.id); });
    }

    /** id -> [{id,title,lib}] of tree nodes / library techs that list id as a prerequisite. */
    var unlockMap = {};
    function buildUnlocks() {
      unlockMap = {};
      var seen = {};
      function add(src, lib) {
        (src.requires || []).forEach(function (r) {
          var k = r + '>' + src.id;
          if (seen[k]) return;
          seen[k] = true;
          (unlockMap[r] = unlockMap[r] || []).push({ id: src.id, title: src.title || src.id, lib: lib });
        });
      }
      store.getAll().forEach(function (n) { add(n, false); });
      libraryEntries().forEach(function (e) { if (!store.get(e.id)) add(e, true); });
    }

    function matches(e) {
      if (st.cats.size && !st.cats.has(util.catOf(e).key)) return false;
      var q = st.query.trim().toLowerCase();
      if (!q) return true;
      return [e.title, e.id, e.description, util.catOf(e).label, (e.tags || []).join(' ')]
        .join(' ').toLowerCase().indexOf(q) >= 0;
    }

    function renderChips(all) {
      var counts = {}, present = {};
      all.forEach(function (e) {
        var k = util.catOf(e).key;
        present[k] = true;
        if (store.get(e.id)) return;
        counts[k] = (counts[k] || 0) + 1;
      });
      chipsRow.textContent = '';
      chipsRow.appendChild(el('button', {
        type: 'button', class: 'e-fchip' + (st.cats.size ? '' : ' e-on'), 'aria-pressed': st.cats.size ? 'false' : 'true',
        'on:click': function () { st.cats.clear(); render(); }
      }, 'All'));
      categories().forEach(function (c) {
        if (!present[c.key] && !st.cats.has(c.key)) return;
        var on = st.cats.has(c.key);
        chipsRow.appendChild(el('button', {
          type: 'button', class: 'e-fchip' + (on ? ' e-on' : ''), 'aria-pressed': on ? 'true' : 'false',
          style: { '--e-c': c.color }, title: c.label,
          'on:click': function () {
            if (st.cats.has(c.key)) st.cats.delete(c.key); else st.cats.add(c.key);
            render();
          }
        }, dot(c), c.label, el('span', { class: 'e-fchip-n', text: String(counts[c.key] || 0) })));
      });
    }

    function card(e) {
      var cat = util.catOf(e);
      var added = !!store.get(e.id);
      var reqs = Array.isArray(e.requires) ? e.requires : [];
      var libIds = {};
      libraryEntries().forEach(function (x) { libIds[x.id] = true; });
      var missing = reqs.filter(function (r) { return !store.get(r); });

      var reqBox = el('div', { class: 'e-card-reqs' },
        el('span', { class: 'e-card-reqs-label', text: 'Requires' }));
      if (!reqs.length) reqBox.appendChild(el('span', { class: 'e-muted', text: 'Nothing — root tech' }));
      var live = added ? store.get(e.id) : null;
      reqs.forEach(function (r) {
        if (live && (live.requires || []).indexOf(r) < 0) {
          // Link was dropped when the tech was added (prereq was not in the tree then).
          reqBox.appendChild(el('span', {
            class: 'e-req e-req-dropped', title: 'Dropped — this prerequisite was not in your tree when the tech was added'
          }, el('span', { class: 'e-req-mark', 'aria-hidden': 'true', text: '–' }),
            nodeTitle(r), el('span', { class: 'e-sr', text: ' (dropped)' })));
          return;
        }
        var have = !!store.get(r);
        var inLib = !have && libIds[r];
        reqBox.appendChild(el('span', {
          class: 'e-req ' + (have ? 'e-req-ok' : 'e-req-missing'),
          title: have ? 'In your tree' : inLib ? 'Not in your tree yet — add it from the library first to keep this link' : 'Not in your tree — this link will be dropped'
        }, el('span', { class: 'e-req-mark', 'aria-hidden': 'true', text: have ? '✓' : '✕' }),
          nodeTitle(r),
          !have ? el('span', { class: 'e-sr', text: ' (missing)' }) : null));
      });

      var unl = unlockMap[e.id] || [];
      var unlBox = null;
      if (unl.length) {
        unlBox = el('div', { class: 'e-card-reqs e-card-unl' },
          el('span', { class: 'e-card-reqs-label', text: 'Unlocks' }));
        unl.slice(0, 4).forEach(function (u) {
          unlBox.appendChild(el('span', {
            class: 'e-req e-req-unl' + (u.lib ? ' e-req-lib' : ''),
            title: u.lib ? 'Library tech (not in your tree yet)' : 'In your tree'
          }, el('span', { class: 'e-req-mark', 'aria-hidden': 'true', text: u.lib ? '📚' : '→' }), u.title,
            u.lib ? el('span', { class: 'e-sr', text: ' (library)' }) : null));
        });
        if (unl.length > 4) unlBox.appendChild(el('span', { class: 'e-hint', text: '+' + (unl.length - 4) + ' more' }));
      }

      var actions;
      if (added) {
        actions = el('div', { class: 'e-card-actions' },
          el('span', { class: 'e-added', text: '✓ In your tree' }),
          el('button', {
            type: 'button', class: 'btn btn-ghost btn-sm', 'on:click': function () {
              close();
              bus.emit('node:select', { id: e.id });
              bus.emit('node:focus', { id: e.id });
            }
          }, 'View')
        );
      } else {
        actions = el('div', { class: 'e-card-actions' },
          missing.length ? el('span', {
            class: 'e-card-note', text: missing.length + ' missing prereq' + (missing.length === 1 ? '' : 's')
          }) : null,
          el('button', { type: 'button', class: 'btn btn-primary btn-sm', 'on:click': function () { addOne(e); } }, '＋ Add to tree')
        );
      }

      return el('article', {
        class: 'e-card' + (added ? ' e-card-added' : ''), style: { '--e-c': cat.color }, dataset: { id: e.id }
      },
        el('div', { class: 'e-card-head' },
          el('span', { class: 'e-card-icon', 'aria-hidden': 'true', text: e.icon || cat.icon }),
          el('div', { class: 'e-card-titles' },
            el('h4', { class: 'e-card-title', text: e.title || e.id }),
            el('span', { class: 'e-card-cat' }, dot(cat), cat.label)
          )
        ),
        e.description ? el('p', { class: 'e-card-desc', text: e.description }) : null,
        reqBox,
        unlBox,
        actions
      );
    }

    function render() {
      if (current !== m) return;
      var scroll = m.body.scrollTop;
      var all = pool();
      var shown = all.filter(matches);
      var addable = shown.filter(function (e) { return !store.get(e.id); });
      buildUnlocks();
      renderChips(all);
      list.textContent = '';
      var lib = libraryEntries();
      var remaining = lib.filter(function (e) { return !store.get(e.id); }).length;
      countEl.textContent = shown.length + ' shown · ' + remaining + ' available · ' + (lib.length - remaining) + ' in tree';
      addAllBtn.textContent = 'Add all shown' + (addable.length ? ' (' + addable.length + ')' : '');
      addAllBtn.disabled = !addable.length;

      if (!lib.length) {
        list.appendChild(el('div', { class: 'e-empty' }, el('div', { class: 'e-empty-icon', text: '📚' }), 'The library is empty.'));
      } else if (!all.length) {
        list.appendChild(el('div', { class: 'e-empty' }, el('div', { class: 'e-empty-icon', text: '🎉' }),
          'Every library tech is already in your tree.',
          el('button', { type: 'button', class: 'btn btn-ghost btn-sm', 'on:click': function () { hideBtn.click(); } }, 'Show added techs')));
      } else if (!shown.length) {
        list.appendChild(el('div', { class: 'e-empty' }, el('div', { class: 'e-empty-icon', text: '🔭' }),
          'No techs match your filters.',
          el('button', {
            type: 'button', class: 'btn btn-ghost btn-sm', 'on:click': function () {
              st.query = ''; searchIn.value = ''; st.cats.clear(); render(); searchIn.focus();
            }
          }, 'Clear filters')));
      } else {
        var groups = {};
        shown.forEach(function (e) { (groups[util.catOf(e).key] = groups[util.catOf(e).key] || []).push(e); });
        categories().forEach(function (c) {
          var g = groups[c.key];
          if (!g) return;
          g.sort(function (a, b) {
            return (store.get(a.id) ? 1 : 0) - (store.get(b.id) ? 1 : 0) ||
              String(a.title).localeCompare(String(b.title));
          });
          list.appendChild(el('section', { class: 'e-group', style: { '--e-c': c.color } },
            el('h3', { class: 'e-group-title' }, dot(c), c.label, el('span', { class: 'e-group-n', text: String(g.length) })),
            el('div', { class: 'e-cards' }, g.map(card))
          ));
        });
      }
      m.body.scrollTop = scroll;
    }

    function addOne(e) {
      var res;
      try { res = addFromLibrary(e); }
      catch (err) { util.toast('Could not add “' + e.title + '”: ' + errMessage(err), 'error'); return; }
      st.added.add(e.id);
      if (res.dropped.length) {
        util.toast('Added “' + e.title + '” — dropped missing prereq' + (res.dropped.length === 1 ? '' : 's') + ': ' +
          res.dropped.map(nodeTitle).join(', '), 'warn');
      } else {
        util.toast('Added “' + e.title + '” to your tree', 'success');
      }
      render();
      var btn = list.querySelector('.e-card[data-id="' + ((window.CSS && CSS.escape) ? CSS.escape(e.id) : e.id) + '"] button');
      if (btn) btn.focus(); else searchIn.focus();
    }

    function addAll() {
      var targets = pool().filter(matches).filter(function (e) { return !store.get(e.id); });
      if (!targets.length) return;
      var go = targets.length === 1 ? Promise.resolve(true) :
        util.confirm('Add ' + targets.length + ' techs from the library to your tree?', { okText: 'Add ' + targets.length });
      m.busy = true;
      go.then(function (ok) {
        m.busy = false;
        if (!ok || current !== m) return;
        var added = 0, dropped = 0, failed = 0;
        var pending = targets.slice();
        var addEntry = function (e) {
          try {
            var r = addFromLibrary(e);
            st.added.add(e.id);
            added++;
            dropped += r.dropped.length;
          } catch (err) { failed++; console.warn('[PSP.editor] library add failed', e.id, err); }
        };
        m.batch = true;
        var runAll = function () {
          // Add in dependency order so links between library techs survive.
          var progress = true;
          while (pending.length && progress) {
            progress = false;
            var old = pending;
            pending = old.filter(function (e) {
              var blocked = (e.requires || []).some(function (r) {
                return !store.get(r) && old.some(function (p) { return p.id === r && p !== e && !store.get(p.id); });
              });
              if (blocked) return true;
              addEntry(e);
              progress = true;
              return false;
            });
          }
          pending.forEach(addEntry);
        };
        try {
          // One save, one undo step and one state:changed when the store supports batching.
          if (typeof store.batch === 'function') store.batch(runAll);
          else runAll();
        } catch (err) {
          console.error('[PSP.editor] library batch failed', err);
        } finally {
          m.batch = false;
        }
        // Trust the store over our counters (a failed batch may have rolled everything back).
        var real = targets.filter(function (e) { return !!store.get(e.id); }).length;
        if (real !== added) { added = real; failed = targets.length - real; }
        render();
        var msg = 'Added ' + added + ' tech' + (added === 1 ? '' : 's');
        if (dropped) msg += ' — ' + dropped + ' missing prereq link' + (dropped === 1 ? '' : 's') + ' dropped';
        if (failed) msg += ' (' + failed + ' failed)';
        util.toast(msg, failed ? 'error' : dropped ? 'warn' : 'success');
        searchIn.focus();
      });
    }

    searchIn.addEventListener('input', util.debounce(function () { st.query = searchIn.value; render(); }, 100));
    searchIn.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && searchIn.value) {
        e.preventDefault();
        searchIn.value = '';
        st.query = '';
        render();
      }
    });

    render();
    setTimeout(function () { if (current === m) searchIn.focus(); }, 0);
  }

  /* ---------------- init / public API ---------------- */

  function init() {
    if (inited) return;
    inited = true;
    bus.on('node:new', function (p) { openNew(p || {}); });
    bus.on('node:edit', function (p) { if (p && p.id) openEdit(p.id); });
    bus.on('library:open', function () { openLibrary(); });
    bus.on('state:changed', function (p) {
      if (current && current.onState) current.onState(p || {});
    });
  }

  PSP.editor = {
    init: init,
    openNew: openNew,
    openEdit: openEdit,
    openLibrary: openLibrary,
    duplicate: duplicate,
    close: close,
    isOpen: function () { return !!current; }
  };
})(window.PSP);
