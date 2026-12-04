/* Petro Space Program — image attachments for log entries (IndexedDB blobs + lightbox). See SPEC.md Round 3. */
(function (PSP) {
  'use strict';

  var util = PSP.util;
  var bus = PSP.bus;
  var el = util.el;

  var DB_NAME = 'psp-attachments';
  var STORE_NAME = 'blobs';
  var MAX_EDGE = 1600;
  var THUMB_EDGE = 320;
  var JPEG_Q = 0.85;
  var THUMB_Q = 0.8;
  var KEEP_ORIGINAL_MAX = 1.5 * 1024 * 1024; // small, already-web-friendly images are stored as-is

  var dbPromise = null;
  var pinned = new Set(); // ids referenced by unsaved drafts (protected from gc)

  /* ---------------- IndexedDB ---------------- */

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      var idb;
      try { idb = window.indexedDB; } catch (e) { idb = null; }
      if (!idb) { reject(new Error('Image storage (IndexedDB) is not available in this browser.')); return; }
      var req;
      try { req = idb.open(DB_NAME, 1); } catch (e) { reject(e); return; }
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
      };
      req.onsuccess = function () {
        var db = req.result;
        db.onversionchange = function () { db.close(); dbPromise = null; };
        db.onclose = function () { dbPromise = null; };
        resolve(db);
      };
      req.onerror = function () { reject(req.error || new Error('Could not open image storage.')); };
      req.onblocked = function () { reject(new Error('Image storage is blocked by another window of the app.')); };
    });
    dbPromise.catch(function () { dbPromise = null; });
    return dbPromise;
  }

  function reqP(req) {
    return new Promise(function (resolve, reject) {
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('Image storage request failed.')); };
    });
  }

  /** Run fn(store) in a transaction; resolves with fn's (promised) value after the transaction completes. */
  function withStore(mode, fn) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx;
        try { tx = db.transaction(STORE_NAME, mode); } catch (e) { dbPromise = null; reject(e); return; }
        var result;
        Promise.resolve(fn(tx.objectStore(STORE_NAME))).then(function (r) { result = r; }, reject);
        tx.oncomplete = function () { resolve(result); };
        tx.onerror = function () { reject(tx.error || new Error('Image storage transaction failed.')); };
        tx.onabort = function () {
          var err = tx.error;
          if (err && err.name === 'QuotaExceededError') err = new Error('Not enough disk space to store the image.');
          reject(err || new Error('Image storage transaction aborted.'));
        };
      });
    });
  }

  function getRecord(id) {
    if (!id) return Promise.resolve(null);
    return withStore('readonly', function (s) { return reqP(s.get(String(id))); })
      .then(function (r) { return r || null; });
  }

  function allRecords() {
    return withStore('readonly', function (s) {
      return new Promise(function (resolve, reject) {
        var out = [];
        var c = s.openCursor();
        c.onsuccess = function () {
          var cur = c.result;
          if (!cur) { resolve(out); return; }
          out.push({ id: String(cur.key), rec: cur.value });
          cur.continue();
        };
        c.onerror = function () { reject(c.error); };
      });
    });
  }

  function allKeys() {
    return withStore('readonly', function (s) {
      if (typeof s.getAllKeys === 'function') return reqP(s.getAllKeys());
      return new Promise(function (resolve, reject) {
        var out = [];
        var c = s.openKeyCursor ? s.openKeyCursor() : s.openCursor();
        c.onsuccess = function () { var cur = c.result; if (!cur) { resolve(out); return; } out.push(cur.key); cur.continue(); };
        c.onerror = function () { reject(c.error); };
      });
    }).then(function (keys) { return (keys || []).map(String); });
  }

  /* ---------------- image processing ---------------- */

  function decodeViaImg(blob) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(blob);
      var img = new Image();
      img.decoding = 'async';
      img.onload = function () {
        var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
        if (!w || !h) { URL.revokeObjectURL(url); reject(new Error('The image has no size.')); return; }
        resolve({ src: img, w: w, h: h, close: function () { URL.revokeObjectURL(url); } });
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('Not a readable image.')); };
      img.src = url;
    });
  }

  function decode(blob) {
    if (typeof window.createImageBitmap === 'function' && !/svg/i.test(blob.type || '')) {
      return window.createImageBitmap(blob).then(function (bmp) {
        return { src: bmp, w: bmp.width, h: bmp.height, close: function () { if (bmp.close) bmp.close(); } };
      }, function () { return decodeViaImg(blob); });
    }
    return decodeViaImg(blob);
  }

  function drawScaled(dec, maxEdge) {
    var scale = Math.min(1, maxEdge / Math.max(dec.w, dec.h));
    var w = Math.max(1, Math.round(dec.w * scale));
    var h = Math.max(1, Math.round(dec.h * scale));
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    var ctx = c.getContext('2d');
    if (!ctx) throw new Error('Canvas is not available.');
    ctx.imageSmoothingEnabled = true;
    try { ctx.imageSmoothingQuality = 'high'; } catch (e) { /* ignore */ }
    ctx.drawImage(dec.src, 0, 0, w, h);
    return { canvas: c, ctx: ctx, w: w, h: h, scale: scale };
  }

  function hasAlpha(ctx, w, h) {
    try {
      var d = ctx.getImageData(0, 0, w, h).data;
      for (var i = 3; i < d.length; i += 4) if (d[i] < 255) return true;
    } catch (e) { /* tainted or unsupported: assume opaque */ }
    return false;
  }

  function toBlob(canvas, type, q) {
    return new Promise(function (resolve, reject) {
      if (typeof canvas.toBlob !== 'function') {
        try { resolve(dataURLToBlob(canvas.toDataURL(type, q))); } catch (e) { reject(e); }
        return;
      }
      canvas.toBlob(function (b) {
        if (b) resolve(b); else reject(new Error('Could not encode the image.'));
      }, type, q);
    });
  }

  function mayBeTransparent(type) {
    return !/^image\/(jpeg|jpg|bmp)$/i.test(type || '');
  }

  /** Decode + downscale + thumbnail. Resolves {blob, thumb, w, h}. */
  function processImage(blob) {
    return decode(blob).then(function (dec) {
      try {
        var full = drawScaled(dec, MAX_EDGE);
        var th = drawScaled(dec, THUMB_EDGE);
        var alpha = mayBeTransparent(blob.type) && hasAlpha(th.ctx, th.w, th.h);
        var keepOriginal = full.scale === 1 && blob.size <= KEEP_ORIGINAL_MAX &&
          /^image\/(jpeg|png|webp|gif)$/i.test(blob.type || '');
        var fullP = keepOriginal ? Promise.resolve(blob)
          : toBlob(full.canvas, alpha ? 'image/png' : 'image/jpeg', alpha ? undefined : JPEG_Q);
        var thumbP = toBlob(th.canvas, alpha ? 'image/png' : 'image/jpeg', alpha ? undefined : THUMB_Q);
        return Promise.all([fullP, thumbP]).then(function (r) {
          return { blob: r[0], thumb: r[1], w: full.w, h: full.h };
        });
      } finally {
        dec.close();
      }
    });
  }

  function cleanName(name, type) {
    var s = String(name || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!s || /^image\.(png|jpe?g|gif|webp)$/i.test(s)) {
      s = 'Pasted image ' + util.today() + '.' + (/png/i.test(type) ? 'png' : 'jpg');
    }
    return s.slice(0, 120);
  }

  function dataURLToBlob(dataURL) {
    var m = /^data:([^;,]*)(;base64)?,(.*)$/i.exec(String(dataURL || ''));
    if (!m) throw new Error('Bad data URL.');
    var type = m[1] || 'application/octet-stream';
    var raw = m[2] ? atob(m[3]) : decodeURIComponent(m[3]);
    var bytes = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return new Blob([bytes], { type: type });
  }

  function blobToDataURL(blob) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(String(r.result)); };
      r.onerror = function () { reject(r.error || new Error('Could not read the image.')); };
      r.readAsDataURL(blob);
    });
  }

  function metaOf(rec, id) {
    return { id: id, name: rec.name || 'image', type: rec.type || (rec.blob && rec.blob.type) || 'image/jpeg',
      size: rec.size || (rec.blob && rec.blob.size) || 0, w: rec.w || 0, h: rec.h || 0 };
  }

  function changed() { bus.emit('attachments:changed', {}); }

  /* ---------------- public API ---------------- */

  function add(file) {
    if (!file || typeof file.size !== 'number') return Promise.reject(new Error('No file given.'));
    var type = String(file.type || '');
    if (!/^image\//i.test(type)) {
      return Promise.reject(new Error('“' + (file.name || 'File') + '” is not an image.'));
    }
    return openDB().then(function () { return processImage(file); }).then(function (p) {
      var meta = {
        id: util.uid('att'),
        name: cleanName(file.name, p.blob.type),
        type: p.blob.type || type,
        size: p.blob.size,
        w: p.w,
        h: p.h
      };
      var rec = Object.assign({}, meta, { blob: p.blob, thumb: p.thumb, createdAt: new Date().toISOString() });
      return withStore('readwrite', function (s) { return reqP(s.put(rec, meta.id)); }).then(function () {
        changed();
        return meta;
      });
    });
  }

  function getURL(id, thumb) {
    return getRecord(id).then(function (rec) {
      if (!rec) return null;
      var b = (thumb && rec.thumb) || rec.blob;
      return b ? URL.createObjectURL(b) : null;
    }).catch(function () { return null; });
  }

  function getDataURL(id, thumb) {
    return getRecord(id).then(function (rec) {
      if (!rec) return null;
      var b = (thumb && rec.thumb) || rec.blob;
      return b ? blobToDataURL(b) : null;
    }).catch(function () { return null; });
  }

  function getMeta(id) {
    return getRecord(id).then(function (rec) { return rec ? metaOf(rec, String(id)) : null; })
      .catch(function () { return null; });
  }

  function remove(id) {
    if (!id) return Promise.resolve(false);
    pinned.delete(String(id));
    return withStore('readwrite', function (s) { return reqP(s.delete(String(id))); })
      .then(function () { changed(); return true; });
  }

  function referencedIds() {
    var set = new Set();
    var nodes = [];
    try { nodes = (PSP.store && PSP.store.getAll()) || []; } catch (e) { nodes = []; }
    nodes.forEach(function (n) {
      (n.log || []).forEach(function (e) {
        (Array.isArray(e && e.attachments) ? e.attachments : []).forEach(function (a) {
          if (a && a.id) set.add(String(a.id));
        });
      });
    });
    pinned.forEach(function (id) { set.add(id); });
    return set;
  }

  /** Deletes blobs that no node log (or unsaved draft) references. Manual only (undo can resurrect references). */
  function gc() {
    if (!PSP.store) return Promise.resolve(0);
    var keep = referencedIds();
    return allKeys().then(function (keys) {
      var dead = keys.filter(function (k) { return !keep.has(k); });
      if (!dead.length) return 0;
      return withStore('readwrite', function (s) {
        dead.forEach(function (k) { s.delete(k); });
      }).then(function () { changed(); return dead.length; });
    });
  }

  function exportAll() {
    return allRecords().then(function (list) {
      var out = {};
      return list.reduce(function (p, item) {
        return p.then(function () {
          if (!item.rec || !item.rec.blob) return;
          return blobToDataURL(item.rec.blob).then(function (d) { out[item.id] = d; });
        });
      }, Promise.resolve()).then(function () { return out; });
    });
  }

  /** Stores {id: dataURL} images (e.g. from an export). Existing ids are kept. Resolves with the count added. */
  function importAll(map) {
    if (!map || typeof map !== 'object') return Promise.resolve(0);
    var ids = Object.keys(map).filter(function (id) {
      return /^[\w.:-]{1,120}$/.test(id) && typeof map[id] === 'string' && /^data:image\//i.test(map[id]);
    });
    if (!ids.length) return Promise.resolve(0);
    var names = {};
    try {
      (PSP.store ? PSP.store.getAll() : []).forEach(function (n) {
        (n.log || []).forEach(function (e) {
          (e.attachments || []).forEach(function (a) { if (a && a.id) names[a.id] = a.name; });
        });
      });
    } catch (e) { /* ignore */ }
    var count = 0;
    return allKeys().then(function (existing) {
      var have = new Set(existing);
      return ids.reduce(function (p, id) {
        return p.then(function () {
          if (have.has(id)) return;
          var blob;
          try { blob = dataURLToBlob(map[id]); } catch (e) { return; }
          return decode(blob).then(function (dec) {
            try {
              var th = drawScaled(dec, THUMB_EDGE);
              var alpha = mayBeTransparent(blob.type) && hasAlpha(th.ctx, th.w, th.h);
              var w = dec.w, h = dec.h;
              return toBlob(th.canvas, alpha ? 'image/png' : 'image/jpeg', alpha ? undefined : THUMB_Q).then(function (thumb) {
                var rec = { id: id, name: names[id] || 'image', type: blob.type, size: blob.size, w: w, h: h,
                  blob: blob, thumb: thumb, createdAt: new Date().toISOString() };
                return withStore('readwrite', function (s) { return reqP(s.put(rec, id)); }).then(function () { count++; });
              });
            } finally { dec.close(); }
          }).catch(function (err) { console.warn('[PSP.attachments] import skipped', id, err); });
        });
      }, Promise.resolve());
    }).then(function () {
      if (count) changed();
      return count;
    });
  }

  function isAvailable() {
    return openDB().then(function () { return true; }, function () { return false; });
  }

  function pin(id) { if (id) pinned.add(String(id)); }
  function unpin(id) { if (id) pinned.delete(String(id)); }

  /* ---------------- lightbox ---------------- */

  var lb = null; // { root, img, caption, counter, list, index, prevFocus, url, token, opts, ... }

  function fmtSize(bytes) {
    if (!bytes) return '';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  }

  function normItem(x) {
    if (typeof x === 'string') return { id: x, name: '' };
    return x && typeof x === 'object' ? x : null;
  }

  function lbFocusables() {
    if (!lb) return [];
    return Array.prototype.filter.call(
      lb.root.querySelectorAll('button:not([disabled]), a[href]'),
      function (n) { return !n.hidden && n.offsetParent !== null; }
    );
  }

  function lbKey(e) {
    if (!lb) return;
    var k = e.key;
    if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); closeLightbox(); return; }
    if (k === 'ArrowLeft' || k === 'ArrowUp' || k === 'PageUp') { e.preventDefault(); e.stopPropagation(); lbGo(lb.index - 1); return; }
    if (k === 'ArrowRight' || k === 'ArrowDown' || k === 'PageDown' || k === ' ') { e.preventDefault(); e.stopPropagation(); lbGo(lb.index + 1); return; }
    if (k === 'Home') { e.preventDefault(); e.stopPropagation(); lbGo(0); return; }
    if (k === 'End') { e.preventDefault(); e.stopPropagation(); lbGo(lb.list.length - 1); return; }
    if (k === 'Tab') {
      var f = lbFocusables();
      e.stopPropagation();
      if (!f.length) { e.preventDefault(); return; }
      var i = f.indexOf(document.activeElement);
      if (e.shiftKey && (i <= 0)) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && (i === f.length - 1 || i < 0)) { e.preventDefault(); f[0].focus(); }
      return;
    }
    if (k === 'Enter') return; // let buttons activate
    // Swallow everything else so global shortcuts don't fire behind the viewer.
    e.stopPropagation();
  }

  function lbRevoke() {
    if (lb && lb.url) { URL.revokeObjectURL(lb.url); lb.url = null; }
  }

  function lbGo(index) {
    if (!lb) return;
    var n = lb.list.length;
    if (!n) return;
    index = Math.max(0, Math.min(n - 1, index));
    if (index === lb.index && lb.loaded) return;
    lb.index = index;
    lb.loaded = true;
    var item = lb.list[index];
    var token = ++lb.token;

    var many = n > 1;
    lb.prev.hidden = !many;
    lb.next.hidden = !many;
    lb.prev.disabled = index === 0;
    lb.next.disabled = index === n - 1;
    lb.counter.textContent = many ? (index + 1) + ' / ' + n : '';
    lb.counter.hidden = !many;

    var bits = [];
    if (item.w && item.h) bits.push(item.w + '×' + item.h);
    if (item.size) bits.push(fmtSize(item.size));
    lb.name.textContent = item.name || 'Image';
    lb.info.textContent = bits.join(' · ');
    lb.root.setAttribute('aria-label', 'Image viewer: ' + (item.name || 'image') + (many ? ' (' + (index + 1) + ' of ' + n + ')' : ''));

    lb.stage.classList.add('att-loading');
    lb.stage.classList.remove('att-missing');
    lb.download.hidden = true;
    lb.img.removeAttribute('src');
    lb.img.alt = item.name || 'Attached image';

    var urlP = item.url ? Promise.resolve(item.url) : getURL(item.id, false);
    urlP.then(function (url) {
      if (!lb || token !== lb.token) { if (url && !item.url) URL.revokeObjectURL(url); return; }
      lbRevoke();
      if (!url) {
        lb.stage.classList.remove('att-loading');
        lb.stage.classList.add('att-missing');
        return;
      }
      if (!item.url) lb.url = url;
      lb.img.onload = function () { if (lb && token === lb.token) lb.stage.classList.remove('att-loading'); };
      lb.img.onerror = function () {
        if (lb && token === lb.token) { lb.stage.classList.remove('att-loading'); lb.stage.classList.add('att-missing'); }
      };
      lb.img.src = url;
      lb.download.href = url;
      lb.download.setAttribute('download', item.name || 'image');
      lb.download.hidden = false;
    });
  }

  /**
   * openLightbox(list, index, opts?) — list of attachment metas ({id,name,w,h,size}) or ids
   * (or {url,name} items). opts.onClose() is called after closing (focus already restored when possible).
   */
  function openLightbox(list, index, opts) {
    var items = (Array.isArray(list) ? list : [list]).map(normItem).filter(function (x) { return x && (x.id || x.url); });
    if (!items.length) return;
    if (lb) closeLightbox(true);
    opts = opts || {};

    var prevFocus = document.activeElement;
    var btnClose = el('button', { type: 'button', class: 'att-lb-btn att-lb-close', 'aria-label': 'Close image viewer', title: 'Close (Esc)',
      'on:click': function () { closeLightbox(); } }, '✕');
    var btnPrev = el('button', { type: 'button', class: 'att-lb-btn att-lb-nav att-lb-prev', 'aria-label': 'Previous image', title: 'Previous (←)',
      'on:click': function () { lbGo(lb.index - 1); } }, '‹');
    var btnNext = el('button', { type: 'button', class: 'att-lb-btn att-lb-nav att-lb-next', 'aria-label': 'Next image', title: 'Next (→)',
      'on:click': function () { lbGo(lb.index + 1); } }, '›');
    var img = el('img', { class: 'att-lb-img', alt: '', draggable: 'false' });
    var stage = el('div', { class: 'att-lb-stage' },
      img,
      el('div', { class: 'att-lb-spinner', 'aria-hidden': 'true' }),
      el('div', { class: 'att-lb-missing-msg' }, '⚠ This image isn’t stored on this computer.')
    );
    var nameEl = el('span', { class: 'att-lb-name' });
    var infoEl = el('span', { class: 'att-lb-info' });
    var counter = el('span', { class: 'att-lb-counter' });
    var download = el('a', { class: 'att-lb-link', title: 'Save this image', hidden: true }, '⤓ Save');
    var root = el('div', { class: 'att-lb', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Image viewer' },
      el('div', { class: 'att-lb-backdrop', 'on:click': function () { closeLightbox(); } }),
      el('figure', { class: 'att-lb-figure' },
        stage,
        el('figcaption', { class: 'att-lb-caption' },
          el('span', { class: 'att-lb-text' }, nameEl, infoEl),
          counter,
          download)
      ),
      btnPrev, btnNext, btnClose
    );

    // Click on the empty stage area (outside the image) closes, like the backdrop.
    stage.addEventListener('click', function (e) { if (e.target === stage) closeLightbox(); });
    // Swipe left/right on touch / pen / mouse drag.
    var sx = null, sy = null;
    stage.addEventListener('pointerdown', function (e) { sx = e.clientX; sy = e.clientY; });
    stage.addEventListener('pointerup', function (e) {
      if (sx == null || !lb) return;
      var dx = e.clientX - sx, dy = e.clientY - sy;
      sx = sy = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) lbGo(lb.index + (dx < 0 ? 1 : -1));
    });

    var host = document.getElementById('modal-root') || document.body;
    host.appendChild(root);
    lb = { root: root, img: img, stage: stage, name: nameEl, info: infoEl, counter: counter, download: download,
      prev: btnPrev, next: btnNext, close: btnClose, list: items, index: -1, loaded: false,
      prevFocus: prevFocus, url: null, token: 0, opts: opts };
    window.addEventListener('keydown', lbKey, true);
    requestAnimationFrame(function () { if (lb && lb.root === root) root.classList.add('att-lb-open'); });
    var start = Math.max(0, Math.min(items.length - 1, Number(index) || 0));
    lbGo(start);
    try { btnClose.focus({ preventScroll: true }); } catch (e) { btnClose.focus(); }
  }

  function closeLightbox(silent) {
    if (!lb) return;
    var cur = lb;
    lb = null;
    window.removeEventListener('keydown', lbKey, true);
    if (cur.url) URL.revokeObjectURL(cur.url);
    cur.root.remove();
    var pf = cur.prevFocus;
    if (!silent && pf && pf.isConnected && typeof pf.focus === 'function') {
      try { pf.focus({ preventScroll: true }); } catch (e) { pf.focus(); }
    }
    if (!silent && typeof cur.opts.onClose === 'function') {
      try { cur.opts.onClose(); } catch (e) { console.error(e); }
    }
  }

  PSP.attachments = {
    MAX_PER_ENTRY: 12,
    add: add,
    getURL: getURL,
    getDataURL: getDataURL,
    getMeta: getMeta,
    remove: remove,
    gc: gc,
    exportAll: exportAll,
    importAll: importAll,
    isAvailable: isAvailable,
    pin: pin,
    unpin: unpin,
    openLightbox: openLightbox,
    closeLightbox: function () { closeLightbox(); },
    isLightboxOpen: function () { return !!lb; }
  };
})(window.PSP);
