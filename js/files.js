/* Petro Space Program — files: save/open the tree to a real *.psp.json file on disk.
   Uses the File System Access API (showSaveFilePicker / showOpenFilePicker) when available,
   remembers the linked handle in IndexedDB, autosaves to it, and falls back to
   download / <input type=file> elsewhere. See SPEC.md "Round 2 additions". */
(function (PSP) {
  'use strict';

  var util = PSP.util;
  var bus = PSP.bus;

  var AUTOSAVE_KEY = 'psp.files.autosave';
  var DB_NAME = 'psp-files';
  var DB_STORE = 'handles';
  var DB_KEY = 'linked';
  var AUTOSAVE_DELAY = 1500;
  var REFRESH_MS = 30000;
  var PICKER_TYPES = [{ description: 'Petro Space Program tree', accept: { 'application/json': ['.psp.json', '.json'] } }];

  var st = {
    handle: null,        // FileSystemFileHandle when linked
    name: null,          // linked file name
    dirty: false,        // changes since last successful write to the linked file
    autosave: true,
    lastSaved: null,     // ms timestamp of last successful write
    phase: 'idle',       // 'idle' | 'saving' | 'error' | 'permission'
    error: null,
    lastDownload: null   // ms timestamp of last fallback download (unlinked)
  };
  var inited = false;
  var saveTimer = null;
  var refreshTimer = null;
  var suppressChange = 0;   // >0 while we import a file we just opened
  var writing = null;       // Promise of the in-flight write
  var writeAgain = false;   // another write requested while one is in flight
  var pillEl = null;

  /* ---------------- helpers ---------------- */
  function hasSaveAPI() { return typeof window.showSaveFilePicker === 'function'; }
  function hasOpenAPI() { return typeof window.showOpenFilePicker === 'function'; }
  function isAbort(err) { return err && (err.name === 'AbortError'); }
  function errMsg(err) { return (err && err.message) ? err.message : String(err); }

  function storeTitle() {
    try { return (PSP.store && PSP.store.title && (typeof PSP.store.title === 'function' ? PSP.store.title() : PSP.store.title)) || ''; }
    catch (e) { return ''; }
  }
  function suggestedName() {
    var t = storeTitle();
    var base = util.slugify(typeof t === 'string' && t ? t : 'petro-space-program');
    return base + '.psp.json';
  }
  function hasAttachments() {
    return !!(PSP.attachments && typeof PSP.attachments.exportAll === 'function');
  }
  /** Ids of attachments referenced by any log entry in an exported data object. */
  function referencedIds(data) {
    var ids = Object.create(null), any = false;
    ((data && data.nodes) || []).forEach(function (n) {
      ((n && n.log) || []).forEach(function (e) {
        ((e && e.attachments) || []).forEach(function (a) { if (a && a.id) { ids[a.id] = true; any = true; } });
      });
    });
    return any ? ids : null;
  }
  // exportAll() is cached until attachments change, so autosave doesn't re-encode every image each time.
  var attCache = null;
  function exportAttachments() {
    if (!hasAttachments()) return Promise.resolve(null);
    if (attCache) return attCache;
    var p = Promise.resolve().then(function () { return PSP.attachments.exportAll(); })
      .then(function (map) { return map && typeof map === 'object' ? map : {}; });
    attCache = p;
    p.catch(function () { if (attCache === p) attCache = null; });
    return p;
  }
  /**
   * Serialized file contents (Promise<string>). Plain store export, plus — when the attachments
   * module exists and log entries reference images — an `attachments: {id: dataURL}` map.
   * The state snapshot is taken synchronously, at call time.
   */
  function content() {
    if (!PSP.store || typeof PSP.store.exportData !== 'function') return Promise.reject(new Error('Store is not available.'));
    var data;
    try { data = PSP.store.exportData(); } catch (err) { return Promise.reject(err); }
    var refs = referencedIds(data);
    if (!refs || !hasAttachments()) return Promise.resolve(JSON.stringify(data, null, 2));
    return exportAttachments().then(function (map) {
      var out = {}, n = 0;
      Object.keys(map).forEach(function (id) {
        if (refs[id] && typeof map[id] === 'string') { out[id] = map[id]; n++; }
      });
      if (n) data.attachments = out;
      return JSON.stringify(data, null, 2);
    }, function (err) {
      console.warn('[PSP.files] could not export attachments; saving without images:', err);
      util.toast('Images could not be included in the file: ' + errMsg(err), 'warn');
      return JSON.stringify(data, null, 2);
    });
  }

  function loadAutosavePref() {
    try {
      var v = localStorage.getItem(AUTOSAVE_KEY);
      return v == null ? true : v === '1';
    } catch (e) { return true; }
  }
  function saveAutosavePref(on) {
    try { localStorage.setItem(AUTOSAVE_KEY, on ? '1' : '0'); } catch (e) { /* ignore */ }
  }

  /* ---------------- IndexedDB handle persistence ---------------- */
  function openDB() {
    return new Promise(function (resolve, reject) {
      if (!window.indexedDB) { reject(new Error('IndexedDB unavailable')); return; }
      var req;
      try { req = indexedDB.open(DB_NAME, 1); } catch (e) { reject(e); return; }
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE);
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }
  function idb(mode, fn) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(DB_STORE, mode);
        var store = tx.objectStore(DB_STORE);
        var req = fn(store);
        tx.oncomplete = function () { db.close(); resolve(req ? req.result : undefined); };
        tx.onerror = tx.onabort = function () { db.close(); reject(tx.error); };
      });
    });
  }
  function persistHandle(handle) {
    return idb('readwrite', function (s) { return handle ? s.put(handle, DB_KEY) : s.delete(DB_KEY); })
      .catch(function (e) { console.warn('[PSP.files] could not remember file handle:', e); });
  }
  function loadHandle() {
    return idb('readonly', function (s) { return s.get(DB_KEY); }).catch(function () { return null; });
  }

  /* ---------------- permission ---------------- */
  function queryPerm(handle) {
    if (!handle || typeof handle.queryPermission !== 'function') return Promise.resolve('granted');
    return Promise.resolve(handle.queryPermission({ mode: 'readwrite' })).catch(function () { return 'prompt'; });
  }
  function requestPerm(handle) {
    if (!handle || typeof handle.requestPermission !== 'function') return Promise.resolve('granted');
    return Promise.resolve(handle.requestPermission({ mode: 'readwrite' })).catch(function () { return 'denied'; });
  }
  /** Ensure readwrite permission. interactive=true may prompt (needs a user gesture). */
  function ensurePerm(interactive) {
    return queryPerm(st.handle).then(function (p) {
      if (p === 'granted') return true;
      if (!interactive) return false;
      return requestPerm(st.handle).then(function (r) { return r === 'granted'; });
    });
  }

  /* ---------------- writing ---------------- */
  function writeToHandle(handle, text) {
    return Promise.resolve(handle.createWritable()).then(function (w) {
      return Promise.resolve(w.write(text)).then(function () { return w.close(); });
    }).then(function () {
      // remember what the file looks like now, so the watcher can tell our writes from outside edits
      lastWrittenText = text;
      return stampOf(handle).then(function (s) { if (s) known = s; });
    });
  }

  /* ---------------- watching the linked file for outside edits ---------------- */
  // Another program (a text editor, a sync tool, an AI assistant…) may edit the linked .psp.json.
  // We poll its lastModified/size; when it changes and the text differs from what we last wrote,
  // the file wins if we have no unsaved changes, otherwise the user chooses.
  var WATCH_MS = 2500;
  var known = null;            // {t: lastModified, n: size} of the file as we last wrote/read it
  var lastWrittenText = null;
  var checking = null;
  var conflictOpen = false;
  var watchTimer = null;

  function stampOf(handle) {
    return Promise.resolve(handle.getFile()).then(function (f) {
      return { t: f.lastModified, n: f.size, file: f };
    }, function () { return null; });
  }
  function sameStamp(a, b) { return !!a && !!b && a.t === b.t && a.n === b.n; }

  function loadExternal(text, quiet) {
    clearTimeout(saveTimer); saveTimer = null;
    return importText(text, st.name, 'replace', false, { markEdits: true }).then(function (res) {
      lastWrittenText = text;
      st.dirty = false;
      st.lastSaved = known ? known.t : Date.now();
      st.phase = 'idle'; st.error = null;
      if (!quiet) util.toast('Reloaded ' + (st.name || 'file') + ' — it was changed outside the app (Ctrl+Z to undo).', 'info');
      bus.emit('file:reloaded', { name: st.name, result: res });
      render();
      return true;
    }, function (err) {
      util.toast((st.name || 'The linked file') + ' was changed outside the app but could not be loaded: ' + errMsg(err) +
        '. Your tree was left as it is.', 'error');
      return false;
    });
  }

  /**
   * Check the linked file for outside edits. Resolves true when the caller may go on writing,
   * false when an outside edit was found (it is then loaded or handed to the user to decide).
   */
  function checkExternal() {
    if (!st.handle || conflictOpen) return Promise.resolve(!conflictOpen);
    if (checking) return checking;
    var handle = st.handle;
    checking = queryPerm(handle).then(function (p) {
      if (p !== 'granted') return true;
      return stampOf(handle).then(function (s) {
        if (!s || handle !== st.handle) return true;
        if (!known) { known = { t: s.t, n: s.n }; return true; }
        if (sameStamp(s, known)) return true;
        return s.file.text().then(function (text) {
          known = { t: s.t, n: s.n };
          if (text === lastWrittenText) return true;      // e.g. touched but identical
          var data = null;
          try { data = JSON.parse(String(text).replace(/^\uFEFF/, '')); } catch (e) { data = null; }
          if (!data || typeof data !== 'object') return true; // half-written by the other program: wait for the next change
          if (!st.dirty) return loadExternal(text).then(function () { return false; });
          conflictOpen = true;
          clearTimeout(saveTimer); saveTimer = null;
          return util.confirm((st.name || 'Your linked file') + ' was changed outside the app, but you also have unsaved changes here.\n\n' +
            'Load the file’s version? (Your current tree stays available through Undo and the automatic backups.) ' +
            'Choose Cancel to keep your version and overwrite the file.', { okText: 'Load file version' })
            .then(function (ok) {
              conflictOpen = false;
              if (ok) return loadExternal(text).then(function () { return false; });
              lastWrittenText = null;
              setTimeout(function () { writeLinked(false); }, 0); // after this check settles, or it would block the write
              return false;
            });
        });
      });
    }).catch(function (err) {
      console.warn('[PSP.files] watch check failed:', err);
      return true;
    }).then(function (r) { checking = null; return r; });
    return checking;
  }

  function startWatching() {
    if (watchTimer) return;
    watchTimer = setInterval(function () {
      if (st.handle && !writing && st.phase !== 'saving' && st.phase !== 'permission' && !document.hidden) checkExternal();
    }, WATCH_MS);
    window.addEventListener('focus', function () { if (st.handle && !writing) checkExternal(); });
  }

  /** Write current state to the linked handle. Coalesces concurrent requests. */
  function writeLinked(interactive) {
    clearTimeout(saveTimer); saveTimer = null;
    if (!st.handle) return Promise.resolve(false);
    if (writing) { writeAgain = true; return writing; }
    var handle = st.handle;
    writing = ensurePerm(interactive).then(function (ok) {
      if (!ok) {
        st.phase = 'permission';
        render();
        return false;
      }
      st.phase = 'saving';
      render();
      return checkExternal().then(function (go) {
      if (!go) { if (st.phase === 'saving') st.phase = 'idle'; return false; } // outside edit found: loaded or user deciding
      var dirtyBefore = st.dirty;
      st.dirty = false; // changes arriving during the write mark it dirty again
      return content().then(function (text) {
        return writeToHandle(handle, text);
      }).then(function () {
        st.lastSaved = Date.now();
        st.phase = 'idle';
        st.error = null;
        return true;
      }, function (err) {
        st.dirty = st.dirty || dirtyBefore;
        st.phase = 'error';
        st.error = errMsg(err);
        console.error('[PSP.files] write failed:', err);
        if (interactive) util.toast('Could not save to ' + (st.name || 'file') + ': ' + st.error, 'error');
        return false;
      });
      });
    }).catch(function (err) {
      st.phase = 'error';
      st.error = errMsg(err);
      console.error('[PSP.files] save failed:', err);
      return false;
    }).then(function (res) {
      writing = null;
      render();
      if (writeAgain) {
        writeAgain = false;
        if (st.dirty && st.phase !== 'permission') {
          if (st.autosave) scheduleAutosave(0);
          else writeLinked(false); // an explicit save was requested while the previous write was in flight
        }
      }
      return res;
    });
    return writing;
  }

  function scheduleAutosave(delay) {
    clearTimeout(saveTimer);
    saveTimer = null;
    if (!st.handle || !st.autosave || st.phase === 'permission') return;
    saveTimer = setTimeout(function () {
      saveTimer = null;
      if (st.dirty) writeLinked(false);
    }, delay == null ? AUTOSAVE_DELAY : delay);
  }

  function download(text, name) {
    var blob = new Blob([text], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { a.remove(); URL.revokeObjectURL(url); }, 1500);
  }

  function downloadFallback() {
    var name = suggestedName();
    return content().then(function (text) {
      download(text, name);
      st.lastDownload = Date.now();
      util.toast('Downloaded ' + name, 'success');
      render();
      return true;
    }).catch(function (err) {
      util.toast('Export failed: ' + errMsg(err), 'error');
      return false;
    });
  }

  function link(handle) {
    st.handle = handle;
    st.name = (handle && handle.name) || null;
    st.phase = 'idle';
    st.error = null;
    known = null; lastWrittenText = null;
    persistHandle(handle);
  }

  function unlink() {
    clearTimeout(saveTimer); saveTimer = null;
    st.handle = null; st.name = null; st.phase = 'idle'; st.error = null; st.lastSaved = null;
    known = null; lastWrittenText = null;
    persistHandle(null);
    render();
  }

  /* ---------------- public actions ---------------- */
  function saveAs() {
    if (!hasSaveAPI()) return downloadFallback();
    var opts = { suggestedName: st.name || suggestedName(), types: PICKER_TYPES };
    if (st.handle) opts.startIn = st.handle;
    var picker;
    try { picker = Promise.resolve(window.showSaveFilePicker(opts)); }
    catch (err) { picker = Promise.reject(err); }
    return picker.then(function (handle) {
      link(handle);
      st.dirty = true;
      return writeLinked(true).then(function (ok) {
        if (ok) util.toast('Saved to ' + st.name + (st.autosave ? ' · autosave on' : ''), 'success');
        return ok;
      });
    }, function (err) {
      if (isAbort(err)) return false;
      // e.g. SecurityError when pickers are blocked (file:// or policy) → fall back
      console.warn('[PSP.files] save picker unavailable, falling back to download:', err);
      return downloadFallback();
    });
  }

  function save() {
    if (st.handle) {
      return writeLinked(true).then(function (ok) {
        if (ok && !st.autosave) util.toast('Saved ' + st.name, 'success');
        return ok;
      });
    }
    return saveAs();
  }

  function confirmReplace(name) {
    var msg = 'Open "' + name + '"? This replaces your current tree' +
      (st.handle && st.dirty ? ' (unsaved changes to ' + st.name + ' will be lost)' : '') +
      '. An automatic backup is kept.';
    return util.confirm(msg, { okText: 'Open', danger: true });
  }

  /**
   * Import a file's text (replace). Accepts plain store exports and files that carry an
   * `attachments: {id: dataURL}` map: the map is stripped, handed to PSP.attachments.importAll()
   * first (so thumbnails resolve when the UI re-renders), then the tree goes to store.importData().
   * Resolves to importData's result; rejects with a readable Error on invalid files.
   */
  function importText(text, name, mode, external, opts) {
    var data = null;
    if (text && typeof text === 'object') data = text;
    else { try { data = JSON.parse(String(text).replace(/^\uFEFF/, '')); } catch (e) { data = null; } }
    var payload = text, att = null;
    if (data && typeof data === 'object' && !Array.isArray(data) && Object.prototype.hasOwnProperty.call(data, 'attachments')) {
      att = data.attachments;
      payload = Object.assign({}, data);   // never mutate the caller's object
      delete payload.attachments;
      if (!att || typeof att !== 'object' || Array.isArray(att) || !Array.isArray(data.nodes)) att = null;
    }
    var before = Promise.resolve();
    var count = att ? Object.keys(att).length : 0;
    if (count) {
      if (PSP.attachments && typeof PSP.attachments.importAll === 'function') {
        before = Promise.resolve().then(function () { return PSP.attachments.importAll(att); })
          .then(function () { attCache = null; }, function (err) {
            console.warn('[PSP.files] importing attachments failed:', err);
            util.toast('Some images in ' + (name || 'the file') + ' could not be restored: ' + errMsg(err), 'warn');
          });
      } else {
        util.toast((name || 'This file') + ' contains ' + count + ' image' + (count === 1 ? '' : 's') +
          ' that this build can’t display; they were skipped.', 'warn');
      }
    }
    return before.then(function () {
      if (external) return PSP.store.importData(payload, mode === 'merge' ? 'merge' : 'replace', opts) || {};
      suppressChange++;
      try {
        return PSP.store.importData(payload, mode === 'merge' ? 'merge' : 'replace', opts) || {};
      } finally {
        suppressChange--;
      }
    });
  }

  function openViaInput() {
    return new Promise(function (resolve) {
      var input = document.createElement('input');
      input.type = 'file';
      input.accept = '.psp.json,.json,application/json';
      input.style.display = 'none';
      input.addEventListener('change', function () {
        var file = input.files && input.files[0];
        input.remove();
        if (!file) { resolve(false); return; }
        file.text().then(function (text) {
          return confirmReplace(file.name).then(function (ok) {
            if (!ok) return false;
            return importText(text, file.name).then(function () {
              // The opened file can't be linked (no handle); don't keep autosaving its contents over the old link.
              var wasLinked = st.handle ? st.name : null;
              if (wasLinked) unlink();
              util.toast('Opened ' + file.name + (wasLinked ? ' · no longer linked to ' + wasLinked : ''), 'success');
              render();
              return true;
            });
          });
        }).catch(function (err) {
          util.toast('Could not open ' + file.name + ': ' + errMsg(err), 'error');
          return false;
        }).then(resolve);
      });
      document.body.appendChild(input);
      input.click();
    });
  }

  function open() {
    if (!PSP.store) return Promise.resolve(false);
    if (!hasOpenAPI()) return openViaInput();
    var picker;
    try { picker = Promise.resolve(window.showOpenFilePicker({ types: PICKER_TYPES, multiple: false })); }
    catch (err) { picker = Promise.reject(err); }
    return picker.then(function (handles) {
      var handle = handles && handles[0];
      if (!handle) return false;
      return Promise.resolve(handle.getFile()).then(function (file) {
        return file.text().then(function (text) {
          return confirmReplace(file.name).then(function (ok) {
            if (!ok) return false;
            return importText(text, file.name).then(function () {  // rejects on invalid file → caught below
              clearTimeout(saveTimer); saveTimer = null;
              link(handle);
              st.dirty = false;
              st.lastSaved = file.lastModified || Date.now();
              known = { t: file.lastModified, n: file.size };
              lastWrittenText = text;
              util.toast('Opened ' + file.name + (st.autosave ? ' · autosave on' : ''), 'success');
              render();
              return true;
            });
          });
        });
      });
    }, function (err) {
      if (isAbort(err)) return null;
      console.warn('[PSP.files] open picker unavailable, falling back to file input:', err);
      return 'fallback';
    }).then(function (r) {
      if (r === 'fallback') return openViaInput();
      return !!r;
    }).catch(function (err) {
      util.toast('Could not open file: ' + errMsg(err), 'error');
      return false;
    });
  }

  function reconnect() {
    if (!st.handle) return Promise.resolve(false);
    return requestPerm(st.handle).then(function (r) {
      if (r !== 'granted') {
        util.toast('Permission to edit ' + st.name + ' was not granted.', 'warn');
        return false;
      }
      st.phase = 'idle';
      util.toast('Reconnected to ' + st.name, 'success');
      if (st.dirty && st.autosave) return writeLinked(true);
      render();
      return true;
    });
  }

  function setAutosave(on) {
    st.autosave = !!on;
    saveAutosavePref(st.autosave);
    if (st.autosave && st.dirty) scheduleAutosave(0);
    else if (!st.autosave) { clearTimeout(saveTimer); saveTimer = null; }
    render();
  }

  /* ---------------- status pill ---------------- */
  function ago(ts) {
    var s = Math.max(0, Math.round((Date.now() - ts) / 1000));
    if (s < 45) return 'just now';
    var m = Math.round(s / 60);
    if (m < 60) return m + 'm ago';
    var h = Math.round(m / 60);
    if (h < 24) return h + 'h ago';
    var d = new Date(ts);
    return util.formatDate(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'));
  }

  function pillModel() {
    if (!st.handle) {
      return {
        state: 'unlinked', icon: '💾', text: 'Not saved to a file',
        title: (st.lastDownload ? 'Last downloaded ' + ago(st.lastDownload) + '. ' : '') +
          'Your tree is kept in this browser. Click to save it to a .psp.json file on disk.',
        action: saveAs
      };
    }
    var name = st.name || 'file';
    if (st.phase === 'permission') {
      return { state: 'permission', icon: '🔌', text: 'Reconnect file', title: 'Click to allow saving to ' + name + ' again.', action: reconnect };
    }
    if (st.phase === 'saving') {
      return { state: 'saving', icon: '⏳', text: name + ' · saving…', title: 'Saving to ' + name, action: null };
    }
    if (st.phase === 'error') {
      return { state: 'error', icon: '⚠', text: name + ' · save failed', title: (st.error || 'Save failed') + ' — click to retry.', action: save };
    }
    if (st.dirty) {
      return {
        state: 'dirty', icon: '💾', text: name + ' · ' + (st.autosave ? 'saving soon' : 'unsaved changes'),
        title: 'Unsaved changes. Click (or Ctrl+S) to save to ' + name + '.' + (st.autosave ? '' : ' Autosave is off.'),
        action: save
      };
    }
    return {
      state: 'saved', icon: '💾', text: name + ' · saved ' + (st.lastSaved ? ago(st.lastSaved) : ''),
      title: 'Linked to ' + name + (st.lastSaved ? ' — last saved ' + new Date(st.lastSaved).toLocaleString() : '') +
        '. Autosave ' + (st.autosave ? 'on' : 'off') + '. Click to save now.',
      action: save
    };
  }

  function render() {
    var host = document.getElementById('file-status');
    if (host) {
      var m = pillModel();
      if (!pillEl || !host.contains(pillEl)) {
        host.textContent = '';
        pillEl = util.el('button', { type: 'button', class: 'f-pill' },
          util.el('span', { class: 'f-pill-icon', 'aria-hidden': 'true' }),
          util.el('span', { class: 'f-pill-text' }));
        pillEl.addEventListener('click', function () {
          var a = pillEl._action;
          if (typeof a === 'function') a();
        });
        host.appendChild(pillEl);
      }
      pillEl.dataset.state = m.state;
      pillEl.className = 'f-pill f-' + m.state;
      pillEl._action = m.action;
      pillEl.disabled = !m.action;
      pillEl.title = m.title;
      pillEl.setAttribute('aria-label', m.text + '. ' + m.title);
      pillEl.firstChild.textContent = m.icon;
      pillEl.lastChild.textContent = m.text;
    }
    emitStatus();
  }

  var lastStatusKey = '';
  function status() {
    return { linked: !!st.handle, name: st.name, dirty: st.dirty, autosave: st.autosave, lastSaved: st.lastSaved, phase: st.phase };
  }
  function emitStatus() {
    var s = status();
    var key = JSON.stringify(s);
    if (key === lastStatusKey) return;
    lastStatusKey = key;
    bus.emit('file:status', s);
  }

  function injectStyles() {
    if (document.getElementById('f-styles')) return;
    var css = [
      '#file-status{display:inline-flex;align-items:center;min-width:0;flex:0 1 auto;}',
      '.f-pill{display:inline-flex;align-items:center;gap:6px;max-width:240px;height:28px;padding:0 11px;',
      'border:1px solid var(--border);border-radius:999px;background:var(--bg-2);color:var(--text-dim);',
      'font:500 12px/1 var(--mono);white-space:nowrap;cursor:pointer;transition:border-color .15s,color .15s,background .15s,box-shadow .15s;}',
      '.f-pill:hover:not(:disabled){border-color:var(--accent);color:var(--text);background:var(--panel-2);}',
      '.f-pill:focus-visible{outline:2px solid var(--accent);outline-offset:2px;}',
      '.f-pill:disabled{cursor:default;}',
      '.f-pill-icon{font-size:13px;line-height:1;flex:none;}',
      '.f-pill-text{overflow:hidden;text-overflow:ellipsis;min-width:0;}',
      '.f-pill::before{content:"";flex:none;width:7px;height:7px;border-radius:50%;background:var(--state-locked);}',
      '.f-pill.f-saved::before{background:var(--ok);box-shadow:0 0 6px var(--ok);}',
      '.f-pill.f-dirty::before{background:var(--accent-2);}',
      '.f-pill.f-dirty{color:var(--text);}',
      '.f-pill.f-saving::before{background:var(--accent);animation:f-pulse 1s ease-in-out infinite;}',
      '.f-pill.f-error{border-color:var(--danger);color:var(--danger);}',
      '.f-pill.f-error::before{background:var(--danger);}',
      '.f-pill.f-permission{border-color:var(--accent-2);color:var(--accent-2);background:rgba(245,158,11,.08);}',
      '.f-pill.f-permission::before{background:var(--accent-2);animation:f-pulse 1.4s ease-in-out infinite;}',
      '.f-pill.f-unlinked{border-style:dashed;}',
      '@keyframes f-pulse{0%,100%{opacity:1}50%{opacity:.3}}',
      '@media (max-width:1240px){.f-pill{max-width:180px;}}',
      '@media (max-width:960px){.f-pill{max-width:40px;padding:0 9px;}.f-pill-text{display:none;}}',
      '@media (prefers-reduced-motion:reduce){.f-pill::before{animation:none!important;}}',
      '@media print{#file-status{display:none!important;}}'
    ].join('\n');
    var s = document.createElement('style');
    s.id = 'f-styles';
    s.textContent = css;
    document.head.appendChild(s);
  }

  /* ---------------- restore linked file on launch ---------------- */
  function restore() {
    if (!hasSaveAPI() && !hasOpenAPI()) return Promise.resolve();
    return loadHandle().then(function (handle) {
      if (!handle || typeof handle.createWritable !== 'function' || st.handle) return;
      st.handle = handle;
      st.name = handle.name || null;
      return queryPerm(handle).then(function (p) {
        if (p === 'granted') {
          return Promise.resolve(handle.getFile()).then(function (file) {
            st.lastSaved = file.lastModified || null;
            var upd = 0;
            try { upd = Date.parse((PSP.store.exportData() || {}).updatedAt) || 0; } catch (e) { /* ignore */ }
            if (upd && st.lastSaved && upd > st.lastSaved + 2000) { known = { t: file.lastModified, n: file.size }; st.dirty = true; scheduleAutosave(); return; }
            // File newer than our data (edited while the app was closed) → load it. known stays null
            // until checkExternal() reads the file, which then sees it as an outside change.
            if (upd && st.lastSaved && st.lastSaved > upd + 2000) {
              known = { t: -1, n: -1 };
              return checkExternal();
            }
            known = { t: file.lastModified, n: file.size };
          }, function (err) {
            // file moved/deleted
            console.warn('[PSP.files] linked file no longer readable:', err);
            st.phase = 'error';
            st.error = 'The linked file could not be read (moved or deleted?). Click to retry or use Save as.';
          });
        }
        if (p === 'denied') { unlink(); return; }
        st.phase = 'permission';
        util.toast('Click "Reconnect file" in the top bar to keep autosaving to ' + (st.name || 'your file') + '.', 'info');
      });
    }).catch(function (err) {
      console.warn('[PSP.files] restore failed:', err);
    }).then(render);
  }

  /* ---------------- init ---------------- */
  function onStateChanged(p) {
    if (suppressChange > 0) return;
    st.dirty = true;
    if (st.handle && st.autosave) scheduleAutosave();
    render();
  }

  function init() {
    if (inited) return;
    inited = true;
    st.autosave = loadAutosavePref();
    injectStyles();
    bus.on('state:changed', onStateChanged);
    bus.on('attachments:changed', function () { attCache = null; });
    bus.on('file:open', function () { open(); });
    bus.on('file:save', function () { save(); });
    bus.on('file:saveAs', function () { saveAs(); });
    window.addEventListener('beforeunload', function (e) {
      if (st.handle && st.dirty && !st.autosave) {
        e.preventDefault();
        e.returnValue = '';
        return '';
      }
    });
    refreshTimer = setInterval(function () { if (st.handle && st.lastSaved) render(); }, REFRESH_MS);
    render();
    restore();
    startWatching();
  }

  PSP.files = {
    init: init,
    open: open,
    save: save,
    saveAs: saveAs,
    reconnect: reconnect,
    unlink: unlink,
    isLinked: function () { return !!st.handle; },
    linkedName: function () { return st.handle ? st.name : null; },
    isDirty: function () { return st.dirty; },
    setAutosave: setAutosave,
    getAutosave: function () { return st.autosave; },
    status: status,
    /** Promise<string>: the file contents save() would write (tree + referenced attachments). */
    serialize: function () { return content(); },
    /** Import text/object (format of serialize() or a plain export) incl. attachments. Promise<importData result>. */
    importText: function (textOrObj, mode) { return importText(textOrObj, null, mode, true); }
  };
})(window.PSP);
