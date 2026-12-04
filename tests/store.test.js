/* Tests for js/store.js — run with: node tests/store.test.js (no dependencies). */
'use strict';

var fs = require('fs');
var path = require('path');
var vm = require('vm');
var assert = require('assert');

var ROOT = path.join(__dirname, '..');
var CORE_SRC = fs.readFileSync(path.join(ROOT, 'js', 'core.js'), 'utf8');
var STORE_SRC = fs.readFileSync(path.join(ROOT, 'js', 'store.js'), 'utf8');
var KEY = 'psp.techtree.v1';

var SEED = [
  { id: 'basics', title: 'Rocketry Basics', category: 'foundations', icon: '📐', description: 'Start here.', requires: [], tags: ['intro'] },
  { id: 'l1-rocketry', title: 'L1 Rocketry', category: 'propulsion', requires: ['basics'], tags: ['certification'] },
  { id: 'l2-rocketry', title: 'L2 Rocketry', category: 'propulsion', requires: ['l1-rocketry'] },
  { id: 'interstages', title: 'Interstages', category: 'structures', requires: ['basics'] },
  { id: 'two-stage', title: 'Two-Stage Rocketry', category: 'vehicles', requires: ['l2-rocketry', 'interstages'] },
  { id: 'flight-computers', title: 'Flight Computers', category: 'avionics', requires: [] },
  { id: 'mature-two-stage', title: 'Mature Two-Stage Rocketry', category: 'vehicles', requires: ['two-stage', 'flight-computers', 'flight-computers'] },
  { id: 'weird', title: '  Weird  Category ', category: 'nonsense', requires: ['does-not-exist'] }
];

var LIBRARY = [
  { id: 'hybrid-motors', title: 'Hybrid Motors', category: 'propulsion', requires: ['l2-rocketry', 'static-fire'], tags: ['advanced'] },
  { id: 'aerospike', title: 'Aerospike Nozzle', category: 'propulsion', requires: ['hybrid-motors'] }
];

function makeStorage(initial) {
  var data = Object.assign({}, initial || {});
  return {
    data: data,
    getItem: function (k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
    setItem: function (k, v) { data[k] = String(v); },
    removeItem: function (k) { delete data[k]; },
    clear: function () { Object.keys(data).forEach(function (k) { delete data[k]; }); }
  };
}

/** Builds a fresh sandbox with core.js, the fixtures and store.js loaded. */
function makeEnv(opts) {
  opts = opts || {};
  var ctx = { console: console, setTimeout: setTimeout, clearTimeout: clearTimeout, Date: opts.Date || Date, Math: Math, JSON: JSON };
  ctx.window = ctx;
  if (opts.noStorage) {
    Object.defineProperty(ctx, 'localStorage', { get: function () { throw new Error('SecurityError'); } });
  } else {
    ctx.localStorage = opts.storage || makeStorage();
  }
  vm.createContext(ctx);
  vm.runInContext(CORE_SRC, ctx, { filename: 'core.js' });
  ctx.PSP.SEED = JSON.parse(JSON.stringify(opts.seed || SEED));
  ctx.PSP.LIBRARY = JSON.parse(JSON.stringify(LIBRARY));
  vm.runInContext(STORE_SRC, ctx, { filename: 'store.js' });
  var events = [];
  var hevents = [];
  ctx.PSP.bus.on('state:changed', function (p) { events.push(p); });
  ctx.PSP.bus.on('history:changed', function (p) { hevents.push(p); });
  if (!opts.skipInit) ctx.PSP.store.init();
  return { ctx: ctx, PSP: ctx.PSP, store: ctx.PSP.store, storage: opts.noStorage ? null : ctx.localStorage, events: events, hevents: hevents };
}

/** A controllable clock: env Date whose "now" is clock.t (ms). */
function makeClock(start) {
  var clock = { t: start || Date.UTC(2026, 11, 1, 12, 0, 0) };
  class FakeDate extends Date {
    constructor() { if (arguments.length) super(...arguments); else super(clock.t); }
    static now() { return clock.t; }
  }
  clock.Date = FakeDate;
  clock.advance = function (ms) { clock.t += ms; };
  return clock;
}
var MIN = 60 * 1000;
var BKEY = 'psp.techtree.backups';

// Objects from the vm context have a different prototype realm; normalize for deepStrictEqual.
function plain(v) { return JSON.parse(JSON.stringify(v)); }
function ids(nodes) { return plain(nodes.map(function (n) { return n.id; }).sort()); }
function persisted(env) { return JSON.parse(env.storage.getItem(KEY)); }

var results = { pass: 0, fail: 0 };
function test(name, fn) {
  try { fn(); results.pass++; console.log('  \u2713 ' + name); }
  catch (e) { results.fail++; console.log('  \u2717 ' + name + '\n      ' + (e && e.stack || e)); }
}

console.log('PSP.store');

test('init from seed normalizes nodes and defaults', function () {
  var env = makeEnv();
  var all = env.store.getAll();
  assert.strictEqual(all.length, SEED.length);
  var w = env.store.get('weird');
  assert.strictEqual(w.title, 'Weird Category');
  assert.strictEqual(w.category, 'foundations');
  assert.deepStrictEqual(plain(w.requires), []);
  var m = env.store.get('mature-two-stage');
  assert.deepStrictEqual(plain(m.requires), ['two-stage', 'flight-computers']);
  assert.strictEqual(m.status, 'none');
  assert.strictEqual(m.unlockedAt, null);
  assert.strictEqual(m.pos, null);
  assert.strictEqual(m.custom, false);
  assert.deepStrictEqual(plain(m.log), []);
  assert.deepStrictEqual(plain(m.tags), []);
  assert.ok(env.storage.getItem(KEY), 'saved on init');
  assert.strictEqual(persisted(env).version, 1);
  assert.strictEqual(env.store.title, 'Petro Space Program');
});

test('init survives corrupt JSON and missing localStorage', function () {
  var storage = makeStorage({});
  storage.data[KEY] = '{not json';
  var origWarn = console.warn; console.warn = function () {};
  try {
    var env = makeEnv({ storage: storage });
    assert.strictEqual(env.store.getAll().length, SEED.length);
    assert.strictEqual(storage.data[KEY + '.corrupt'], '{not json');
    var env2 = makeEnv({ noStorage: true });
    assert.strictEqual(env2.store.getAll().length, SEED.length);
    env2.store.add({ title: 'Works Without Storage' });
    assert.ok(env2.store.get('works-without-storage'));
  } finally { console.warn = origWarn; }
});

test('get/getAll return copies (no internal mutation)', function () {
  var env = makeEnv();
  var n = env.store.get('l1-rocketry');
  n.title = 'Hacked'; n.requires.push('x');
  env.store.getAll()[0].title = 'Hacked';
  assert.strictEqual(env.store.get('l1-rocketry').title, 'L1 Rocketry');
  assert.deepStrictEqual(plain(env.store.get('l1-rocketry').requires), ['basics']);
  assert.strictEqual(env.store.get('basics').title, 'Rocketry Basics');
  assert.strictEqual(env.store.get('nope'), undefined);
});

test('stateOf derives locked/available/in-progress/unlocked', function () {
  var env = makeEnv();
  var s = env.store;
  assert.strictEqual(s.stateOf('basics'), 'available');
  assert.strictEqual(s.stateOf('l1-rocketry'), 'locked');
  s.setStatus('basics', 'unlocked');
  assert.strictEqual(s.stateOf('basics'), 'unlocked');
  assert.strictEqual(s.stateOf('l1-rocketry'), 'available');
  s.setStatus('l1-rocketry', 'in-progress');
  assert.strictEqual(s.stateOf('l1-rocketry'), 'in-progress');
  assert.strictEqual(s.stateOf('missing'), 'locked');
});

test('setStatus sets/clears unlockedAt, validates, emits', function () {
  var env = makeEnv();
  var today = env.PSP.util.today();
  var n = env.store.setStatus('basics', 'unlocked');
  assert.strictEqual(n.unlockedAt, today);
  assert.strictEqual(env.events.pop().reason, 'status');
  n = env.store.setStatus('basics', 'none');
  assert.strictEqual(n.unlockedAt, null);
  assert.throws(function () { env.store.setStatus('basics', 'done'); }, /Invalid status/);
  assert.throws(function () { env.store.setStatus('nope', 'none'); }, /Unknown tech/);
  assert.strictEqual(persisted(env).nodes.find(function (x) { return x.id === 'basics'; }).status, 'none');
});

test('depthOf computes tiers and is invalidated on change', function () {
  var env = makeEnv();
  var s = env.store;
  assert.strictEqual(s.depthOf('basics'), 0);
  assert.strictEqual(s.depthOf('l2-rocketry'), 2);
  assert.strictEqual(s.depthOf('two-stage'), 3);
  assert.strictEqual(s.depthOf('mature-two-stage'), 4);
  assert.strictEqual(s.depthOf('flight-computers'), 0);
  s.update('flight-computers', { requires: ['l2-rocketry'] });
  assert.strictEqual(s.depthOf('flight-computers'), 3);
  assert.strictEqual(s.depthOf('mature-two-stage'), 4);
  s.update('interstages', { requires: ['flight-computers'] });
  assert.strictEqual(s.depthOf('two-stage'), 5);
  assert.strictEqual(s.depthOf('mature-two-stage'), 6);
  assert.strictEqual(s.depthOf('unknown'), 0);
});

test('children lists dependents', function () {
  var env = makeEnv();
  assert.deepStrictEqual(ids(env.store.children('basics')), ['interstages', 'l1-rocketry']);
  assert.deepStrictEqual(ids(env.store.children('mature-two-stage')), []);
});

test('canAdd / add validate, generate unique slugs, fill defaults', function () {
  var env = makeEnv();
  var s = env.store;
  assert.deepStrictEqual(plain(s.canAdd({ title: '   ' })), { ok: false, error: 'Title is required.' });
  assert.strictEqual(s.canAdd({ title: 'X', requires: ['ghost'] }).ok, false);
  assert.ok(/Unknown prerequisite/.test(s.canAdd({ title: 'X', requires: ['ghost'] }).error));
  assert.strictEqual(s.canAdd({ title: 'X', requires: ['basics'] }).ok, true);
  assert.strictEqual(s.canAdd({ title: 'X', id: 'basics' }).ok, false);

  var a = s.add({ title: 'L1 Rocketry', category: 'bogus', requires: ['basics', 'basics'], tags: 'a, b, A' });
  assert.strictEqual(a.id, 'l1-rocketry-2');
  assert.strictEqual(a.category, 'foundations');
  assert.deepStrictEqual(plain(a.requires), ['basics']);
  assert.deepStrictEqual(plain(a.tags), ['a', 'b']);
  assert.strictEqual(a.custom, true);
  assert.strictEqual(a.status, 'none');
  var b = s.add({ title: 'L1 Rocketry' });
  assert.strictEqual(b.id, 'l1-rocketry-3');
  var c = s.add({ title: 'Seedish', custom: false, status: 'unlocked' });
  assert.strictEqual(c.custom, false);
  assert.strictEqual(c.unlockedAt, env.PSP.util.today());
  var d = s.add({ title: 'Bad status', status: 'whatever' });
  assert.strictEqual(d.status, 'none');
  assert.throws(function () { s.add({ title: '' }); }, /Title is required/);
  assert.throws(function () { s.add({ title: 'Y', requires: ['nope'] }); }, /Unknown prerequisite/);
  var last = env.events[env.events.length - 1];
  assert.strictEqual(last.reason, 'add');
  assert.strictEqual(last.id, 'bad-status');
  assert.ok(persisted(env).nodes.some(function (n) { return n.id === 'l1-rocketry-3'; }));
});

test('update validates self-reference, unknown prereqs and cycles', function () {
  var env = makeEnv();
  var s = env.store;
  assert.throws(function () { s.update('basics', { requires: ['basics'] }); }, /cannot require itself/);
  assert.throws(function () { s.update('basics', { requires: ['ghost'] }); }, /Unknown prerequisite/);
  assert.throws(function () { s.update('basics', { requires: ['mature-two-stage'] }); }, /loop/);
  assert.throws(function () { s.update('basics', { title: ' ' }); }, /Title is required/);
  assert.throws(function () { s.update('ghost', { title: 'x' }); }, /Unknown tech/);
  assert.deepStrictEqual(plain(s.get('basics').requires), [], 'failed update left node intact');
  var u = s.update('flight-computers', { title: 'Flight Computers II', requires: ['basics'], category: 'software', status: 'unlocked' });
  assert.strictEqual(u.title, 'Flight Computers II');
  assert.strictEqual(u.id, 'flight-computers', 'title change does not rename');
  assert.strictEqual(u.category, 'software');
  assert.strictEqual(u.unlockedAt, env.PSP.util.today());
  u = s.update('flight-computers', { unlockedAt: '2025-02-03' });
  assert.strictEqual(u.unlockedAt, '2025-02-03');
  u = s.update('flight-computers', { description: 'x' });
  assert.strictEqual(u.unlockedAt, '2025-02-03', 'unlock date preserved');
  u = s.update('flight-computers', { status: 'none' });
  assert.strictEqual(u.unlockedAt, null);
  assert.strictEqual(env.events.pop().reason, 'update');
});

test('wouldCycle', function () {
  var env = makeEnv();
  var s = env.store;
  assert.strictEqual(s.wouldCycle('basics', ['two-stage']), true);
  assert.strictEqual(s.wouldCycle('basics', ['basics']), true);
  assert.strictEqual(s.wouldCycle('two-stage', ['basics', 'flight-computers']), false);
  assert.strictEqual(s.wouldCycle('brand-new', ['basics']), false);
  assert.strictEqual(s.wouldCycle('flight-computers', ['mature-two-stage']), true);
});

test('update renames id and rewrites references', function () {
  var env = makeEnv();
  var s = env.store;
  s.addLog('l1-rocketry', { title: 'First flight' });
  var r = s.update('l1-rocketry', { id: 'Level 1 Cert' });
  assert.strictEqual(r.id, 'level-1-cert');
  assert.strictEqual(r.log.length, 1);
  assert.strictEqual(s.get('l1-rocketry'), undefined);
  assert.deepStrictEqual(plain(s.get('l2-rocketry').requires), ['level-1-cert']);
  var ev = env.events.pop();
  assert.strictEqual(ev.id, 'level-1-cert');
  assert.strictEqual(ev.oldId, 'l1-rocketry');
  assert.throws(function () { s.update('level-1-cert', { id: 'basics' }); }, /already uses/);
  assert.throws(function () { s.update('level-1-cert', { id: 'x', requires: ['x'] }); }, /cannot require itself/);
  assert.strictEqual(s.depthOf('l2-rocketry'), 2);
  // renamed seed id must not come back from the seed on reload
  assert.ok(s.getRemovedSeedIds().indexOf('l1-rocketry') >= 0);
  var env2 = makeEnv({ storage: env.storage });
  assert.strictEqual(env2.store.get('l1-rocketry'), undefined);
  assert.ok(env2.store.get('level-1-cert'));
});

test('remove strips references and persists removedSeedIds', function () {
  var env = makeEnv();
  var s = env.store;
  var custom = s.add({ title: 'My Thing', requires: ['interstages'] });
  assert.strictEqual(s.remove('interstages'), true);
  assert.deepStrictEqual(plain(s.get('two-stage').requires), ['l2-rocketry']);
  assert.deepStrictEqual(plain(s.get(custom.id).requires), []);
  assert.strictEqual(env.events.pop().reason, 'remove');
  assert.strictEqual(s.remove('interstages'), false);
  s.remove(custom.id);
  assert.deepStrictEqual(plain(s.getRemovedSeedIds()), ['interstages'], 'custom nodes not recorded');
  assert.deepStrictEqual(plain(persisted(env).removedSeedIds), ['interstages']);
  var env2 = makeEnv({ storage: env.storage });
  assert.strictEqual(env2.store.get('interstages'), undefined, 'deleted seed node does not reappear');
  assert.strictEqual(env2.store.getAll().length, SEED.length - 1);
});

test('init appends new seed nodes (forward compat) and drops dangling requires', function () {
  var storage = makeStorage();
  var env = makeEnv({ storage: storage });
  env.store.remove('weird');
  var saved = persisted(env);
  saved.nodes.push({ id: 'orphan', title: 'Orphan', requires: ['gone-forever'] });
  storage.setItem(KEY, JSON.stringify(saved));
  var seed2 = SEED.concat([{ id: 'new-seed', title: 'New Seed Tech', requires: ['two-stage'] }]);
  var env2 = makeEnv({ storage: storage, seed: seed2 });
  assert.ok(env2.store.get('new-seed'));
  assert.strictEqual(env2.store.get('weird'), undefined);
  assert.deepStrictEqual(plain(env2.store.get('orphan').requires), []);
  assert.strictEqual(env2.store.depthOf('new-seed'), 4);
});

test('logs: add, update, remove, validation', function () {
  var env = makeEnv();
  var s = env.store;
  var e = s.addLog('basics', { date: '2026-11-02', title: 'First L1 flight', body: 'Line1\r\nLine2', links: ['https://a.example', 'javascript:alert(1)', 'example.com/x', ''] });
  assert.ok(e.id && e.id.indexOf('log-') === 0);
  assert.strictEqual(e.body, 'Line1\nLine2');
  assert.deepStrictEqual(plain(e.links), ['https://a.example', 'https://example.com/x']);
  assert.strictEqual(env.events.pop().reason, 'log');
  var e2 = s.addLog('basics', { date: 'garbage', body: 'only body' });
  assert.strictEqual(e2.date, env.PSP.util.today());
  assert.throws(function () { s.addLog('basics', { title: '', body: '  ' }); }, /needs a title/);
  var up = s.updateLog('basics', e.id, { title: 'Edited', id: 'hijack' });
  assert.strictEqual(up.id, e.id);
  assert.strictEqual(up.title, 'Edited');
  assert.strictEqual(up.date, '2026-11-02');
  assert.throws(function () { s.updateLog('basics', 'nope', { title: 'x' }); }, /not found/);
  assert.strictEqual(s.get('basics').log.length, 2);
  assert.strictEqual(s.removeLog('basics', e2.id), true);
  assert.strictEqual(s.removeLog('basics', e2.id), false);
  assert.strictEqual(s.get('basics').log.length, 1);
  assert.strictEqual(persisted(env).nodes.find(function (n) { return n.id === 'basics'; }).log[0].title, 'Edited');
});

test('setPos / clearAllPos', function () {
  var env = makeEnv();
  var s = env.store;
  s.setPos('basics', { x: 10.5, y: -3 });
  assert.deepStrictEqual(plain(s.get('basics').pos), { x: 10.5, y: -3 });
  var ev = env.events.pop();
  assert.strictEqual(ev.reason, 'layout');
  assert.strictEqual(ev.id, 'basics');
  s.setPos('l1-rocketry', { x: 1, y: 2 });
  s.setPos('l1-rocketry', null);
  assert.strictEqual(s.get('l1-rocketry').pos, null);
  s.setPos('l2-rocketry', { x: 'a', y: 2 });
  assert.strictEqual(s.get('l2-rocketry').pos, null);
  s.setPos('l1-rocketry', { x: 1, y: 2 });
  s.clearAllPos();
  assert.ok(s.getAll().every(function (n) { return n.pos === null; }));
  assert.strictEqual(env.events.pop().reason, 'layout');
});

test('stats', function () {
  var env = makeEnv();
  var s = env.store;
  s.setStatus('basics', 'unlocked');
  s.setStatus('l1-rocketry', 'in-progress');
  var st = s.stats();
  assert.strictEqual(st.total, 8);
  assert.strictEqual(st.unlocked, 1);
  assert.strictEqual(st.inProgress, 1);
  // available: interstages, flight-computers, weird
  assert.strictEqual(st.available, 3);
  assert.strictEqual(st.locked, 3);
  assert.deepStrictEqual(plain(st.byCategory.foundations), { total: 2, unlocked: 1 });
  assert.deepStrictEqual(plain(st.byCategory.propulsion), { total: 2, unlocked: 0 });
  assert.deepStrictEqual(plain(st.byCategory.testing), { total: 0, unlocked: 0 });
  assert.strictEqual(Object.keys(st.byCategory).length, 10);
});

test('title / setTitle', function () {
  var env = makeEnv();
  var s = env.store;
  assert.strictEqual(s.setTitle('  My  Program '), 'My Program');
  assert.strictEqual(s.title, 'My Program');
  assert.strictEqual(s.getTitle(), 'My Program');
  assert.strictEqual(env.events.pop().reason, 'update');
  s.setTitle('');
  assert.strictEqual(s.title, 'Petro Space Program');
  s.title = 'Via setter';
  assert.strictEqual(persisted(env).title, 'Via setter');
});

test('export / import round trip (replace)', function () {
  var env = makeEnv();
  var s = env.store;
  s.setStatus('basics', 'unlocked');
  s.addLog('basics', { title: 'Log A' });
  s.remove('weird');
  s.setTitle('Round Trip');
  var data = s.exportData();
  assert.strictEqual(data.format, 'psp-techtree');
  assert.strictEqual(data.version, 1);
  var json = s.exportJSON();
  assert.ok(json.indexOf('\n  "format"') >= 0, 'pretty printed');

  var env2 = makeEnv();
  var res = env2.store.importData(json);
  assert.strictEqual(res.updated, 0);
  assert.strictEqual(res.added, SEED.length - 1);
  assert.strictEqual(env2.events.pop().reason, 'import');
  assert.deepStrictEqual(plain(env2.store.getAll()), plain(s.getAll()));
  assert.strictEqual(env2.store.title, 'Round Trip');
  assert.deepStrictEqual(plain(env2.store.getRemovedSeedIds()), ['weird']);
  // importing the object form also works
  env2.store.resetToSeed();
  env2.store.importData(data, 'replace');
  assert.deepStrictEqual(plain(env2.store.getAll()), plain(s.getAll()));
  // persisted and survives reload
  var env3 = makeEnv({ storage: env2.storage });
  assert.deepStrictEqual(plain(env3.store.getAll()), plain(s.getAll()));
});

test('import bare array; absent seed nodes are treated as removed', function () {
  var env = makeEnv();
  var res = env.store.importData([{ title: 'Only One' }, { id: 'two', title: 'Two', requires: ['only-one', 'ghost'] }, 42, { nothing: true }]);
  assert.strictEqual(res.added, 2);
  assert.strictEqual(res.skipped, 2);
  assert.deepStrictEqual(ids(env.store.getAll()), ['only-one', 'two']);
  assert.deepStrictEqual(plain(env.store.get('two').requires), ['only-one']);
  var env2 = makeEnv({ storage: env.storage });
  assert.deepStrictEqual(ids(env2.store.getAll()), ['only-one', 'two'], 'seed nodes do not reappear');
});

test('import breaks cycles and rejects unrecognized files', function () {
  var env = makeEnv();
  var s = env.store;
  var res = s.importData({ format: 'psp-techtree', version: 1, removedSeedIds: SEED.map(function (n) { return n.id; }), nodes: [
    { id: 'a', title: 'A', requires: ['c'] },
    { id: 'b', title: 'B', requires: ['a'] },
    { id: 'c', title: 'C', requires: ['b', 'c'] }
  ] });
  assert.strictEqual(res.droppedEdges, 2);
  var all = s.getAll();
  assert.strictEqual(all.length, 3);
  all.forEach(function (n) { assert.strictEqual(s.wouldCycle(n.id, n.requires), false); });
  assert.deepStrictEqual(plain(all.map(function (n) { return [n.id, n.requires]; })), [['a', ['c']], ['b', []], ['c', ['b']]]);
  assert.strictEqual(s.depthOf('a'), 2);

  var bad = [null, 42, 'not json', '{"foo":1}', { nodes: 'x' }, { format: 'other', nodes: [] }, { hello: 'world' }, [{ nothing: 1 }]];
  bad.forEach(function (b) {
    assert.throws(function () { s.importData(b); }, function (e) { return e.message === 'Not a Petro Space Program tech-tree file'; }, JSON.stringify(b));
  });
  assert.throws(function () { s.importData({ format: 'psp-techtree', version: 99, nodes: [] }); }, /newer version/);
  assert.strictEqual(s.getAll().length, 3, 'failed imports leave state untouched');
  // persisted-state shape (no "format") is accepted
  s.importData({ version: 1, title: 'T', nodes: [{ id: 'z', title: 'Z' }], removedSeedIds: [] });
  assert.ok(s.get('z'));
  assert.ok(s.get('basics'), 'seed nodes not in removedSeedIds are merged back on replace');
});

test('import merge adds and overwrites by id', function () {
  var env = makeEnv();
  var s = env.store;
  s.setStatus('basics', 'unlocked');
  s.setTitle('Keep Me');
  var res = s.importData(JSON.stringify({ format: 'psp-techtree', version: 1, title: 'Ignored', nodes: [
    { id: 'l1-rocketry', title: 'L1 (merged)', category: 'propulsion', requires: ['basics'], status: 'unlocked', unlockedAt: '2026-01-01' },
    { id: 'new-node', title: 'New Node', requires: ['l1-rocketry', 'missing'] },
    { id: 'basics', title: 'Basics (merged)', requires: ['new-node'] }
  ] }), 'merge');
  assert.strictEqual(res.added, 1);
  assert.strictEqual(res.updated, 2);
  assert.strictEqual(s.getAll().length, SEED.length + 1);
  assert.strictEqual(s.get('l1-rocketry').title, 'L1 (merged)');
  assert.strictEqual(s.get('l1-rocketry').unlockedAt, '2026-01-01');
  assert.deepStrictEqual(plain(s.get('new-node').requires), ['l1-rocketry']);
  assert.strictEqual(s.get('basics').status, 'none', 'merged node overwritten');
  assert.strictEqual(res.droppedEdges >= 2, true, 'dangling + cycle edges dropped');
  s.getAll().forEach(function (n) { assert.strictEqual(s.wouldCycle(n.id, n.requires), false); });
  assert.strictEqual(s.title, 'Keep Me');
  assert.strictEqual(env.events.pop().mode, 'merge');
});

test('resetToSeed wipes data and removedSeedIds', function () {
  var env = makeEnv();
  var s = env.store;
  s.remove('basics');
  s.add({ title: 'Custom' });
  s.setTitle('Changed');
  s.resetToSeed();
  assert.deepStrictEqual(ids(s.getAll()), ids(SEED));
  assert.deepStrictEqual(plain(s.getRemovedSeedIds()), []);
  assert.strictEqual(s.title, 'Petro Space Program');
  assert.strictEqual(env.events.pop().reason, 'reset');
  assert.deepStrictEqual(plain(persisted(env).removedSeedIds), []);
});

test('addFromLibrary copies entry, tags it, drops missing requires', function () {
  var env = makeEnv();
  var s = env.store;
  var r = s.addFromLibrary('hybrid-motors');
  assert.strictEqual(r.node.id, 'hybrid-motors');
  assert.strictEqual(r.node.custom, false);
  assert.deepStrictEqual(plain(r.node.requires), ['l2-rocketry']);
  assert.deepStrictEqual(plain(r.dropped), ['static-fire']);
  assert.deepStrictEqual(plain(r.node.tags), ['advanced', 'library']);
  assert.strictEqual(env.events.pop().reason, 'add');
  assert.throws(function () { s.addFromLibrary('hybrid-motors'); }, /already in your tree/);
  assert.throws(function () { s.addFromLibrary('nope'); }, /Unknown library tech/);
  var r2 = s.addFromLibrary('aerospike');
  assert.deepStrictEqual(plain(r2.dropped), []);
  assert.strictEqual(s.depthOf('aerospike'), 4);
  s.remove('aerospike');
  assert.deepStrictEqual(plain(s.getRemovedSeedIds()), [], 'library nodes are not seed nodes');
});

test('methods lazily init if init() was not called', function () {
  var env = makeEnv({ skipInit: true });
  assert.strictEqual(env.store.getAll().length, SEED.length);
});

console.log('\nRound 2: history / batch / backups');

test('undo/redo basics, canUndo/canRedo, events', function () {
  var env = makeEnv();
  var s = env.store;
  assert.strictEqual(s.canUndo(), false);
  assert.strictEqual(s.canRedo(), false);
  assert.strictEqual(s.undo(), false);
  assert.strictEqual(s.redo(), false);
  var before = plain(s.getAll());
  s.setStatus('basics', 'unlocked');
  s.addLog('basics', { title: 'Flight' });
  assert.strictEqual(s.canUndo(), true);
  assert.deepStrictEqual(plain(env.hevents[env.hevents.length - 1]), { canUndo: true, canRedo: false });
  var afterTwo = plain(s.getAll());
  assert.strictEqual(s.undo(), true);
  assert.strictEqual(env.events[env.events.length - 1].reason, 'undo');
  assert.strictEqual(s.get('basics').log.length, 0);
  assert.strictEqual(s.get('basics').status, 'unlocked');
  assert.deepStrictEqual(plain(env.hevents[env.hevents.length - 1]), { canUndo: true, canRedo: true });
  assert.strictEqual(s.undo(), true);
  assert.deepStrictEqual(plain(s.getAll()), before);
  assert.strictEqual(s.canUndo(), false);
  assert.strictEqual(persisted(env).nodes.find(function (n) { return n.id === 'basics'; }).status, 'none', 'undo persisted');
  assert.strictEqual(s.redo(), true);
  assert.strictEqual(env.events[env.events.length - 1].reason, 'redo');
  assert.strictEqual(s.redo(), true);
  assert.deepStrictEqual(plain(s.getAll()), afterTwo);
  assert.strictEqual(s.canRedo(), false);
  assert.strictEqual(s.redo(), false);
  // derived caches are rebuilt after undo
  s.update('flight-computers', { requires: ['l2-rocketry'] });
  assert.strictEqual(s.depthOf('flight-computers'), 3);
  s.undo();
  assert.strictEqual(s.depthOf('flight-computers'), 0);
  assert.strictEqual(s.stateOf('l1-rocketry'), 'available');
});

test('new mutation clears redo; no-op mutations add no step; history:changed after every mutation', function () {
  var env = makeEnv();
  var s = env.store;
  s.setTitle('A');
  s.setTitle('B');
  s.undo();
  assert.strictEqual(s.title, 'A');
  assert.strictEqual(s.canRedo(), true);
  s.add({ title: 'New' });
  assert.strictEqual(s.canRedo(), false);
  var h = env.hevents.length;
  s.setPos('basics', null);         // already null -> no-op
  assert.strictEqual(env.hevents.length, h + 1, 'history:changed still emitted');
  s.undo();
  assert.strictEqual(s.get('new'), undefined, 'no-op did not create an empty step');
  assert.strictEqual(s.title, 'A');
});

test('history is capped at 100 steps', function () {
  var env = makeEnv();
  var s = env.store;
  for (var i = 0; i < 120; i++) s.setTitle('T' + i);
  var n = 0;
  while (s.undo()) n++;
  assert.strictEqual(n, 100);
  assert.strictEqual(s.title, 'T19');
  var r = 0;
  while (s.redo()) r++;
  assert.strictEqual(r, 100);
  assert.strictEqual(s.title, 'T119');
});

test('consecutive setPos on the same node within 1.5s coalesce into one step', function () {
  var clock = makeClock();
  var env = makeEnv({ Date: clock.Date });
  var s = env.store;
  s.setStatus('basics', 'unlocked');
  for (var i = 1; i <= 10; i++) { clock.advance(100); s.setPos('basics', { x: i, y: i }); }
  assert.deepStrictEqual(plain(s.get('basics').pos), { x: 10, y: 10 });
  s.undo();
  assert.strictEqual(s.get('basics').pos, null, 'one undo reverts the whole drag');
  assert.strictEqual(s.get('basics').status, 'unlocked');
  s.redo();
  assert.deepStrictEqual(plain(s.get('basics').pos), { x: 10, y: 10 });
  s.undo();
  // pause > 1.5s splits steps
  s.setPos('basics', { x: 1, y: 1 });
  clock.advance(2000);
  s.setPos('basics', { x: 2, y: 2 });
  s.undo();
  assert.deepStrictEqual(plain(s.get('basics').pos), { x: 1, y: 1 });
  s.undo();
  assert.strictEqual(s.get('basics').pos, null);
  // different node splits steps
  s.setPos('basics', { x: 1, y: 1 });
  s.setPos('l1-rocketry', { x: 5, y: 5 });
  s.undo();
  assert.deepStrictEqual(plain(s.get('basics').pos), { x: 1, y: 1 });
  assert.strictEqual(s.get('l1-rocketry').pos, null);
  // an intervening mutation splits steps
  s.setPos('basics', { x: 3, y: 3 });
  s.setTitle('Between');
  s.setPos('basics', { x: 4, y: 4 });
  s.undo();
  assert.deepStrictEqual(plain(s.get('basics').pos), { x: 3, y: 3 });
  // clearAllPos (no id) never coalesces
  s.clearAllPos();
  s.undo();
  assert.deepStrictEqual(plain(s.get('basics').pos), { x: 3, y: 3 });
});

test('undo/redo keep removedSeedIds consistent (remove, rename, library re-add)', function () {
  var env = makeEnv();
  var s = env.store;
  s.remove('interstages');
  assert.deepStrictEqual(plain(s.getRemovedSeedIds()), ['interstages']);
  s.undo();
  assert.ok(s.get('interstages'));
  assert.deepStrictEqual(plain(s.getRemovedSeedIds()), []);
  assert.deepStrictEqual(plain(s.get('two-stage').requires), ['l2-rocketry', 'interstages'], 'references restored');
  assert.deepStrictEqual(plain(persisted(env).removedSeedIds), []);
  s.redo();
  assert.strictEqual(s.get('interstages'), undefined);
  assert.deepStrictEqual(plain(s.getRemovedSeedIds()), ['interstages']);
  s.undo();
  // rename
  s.update('l1-rocketry', { id: 'level-one' });
  assert.ok(s.getRemovedSeedIds().indexOf('l1-rocketry') >= 0);
  s.undo();
  assert.ok(s.get('l1-rocketry'));
  assert.strictEqual(s.get('level-one'), undefined);
  assert.deepStrictEqual(plain(s.getRemovedSeedIds()), []);
  assert.deepStrictEqual(plain(s.get('l2-rocketry').requires), ['l1-rocketry']);
  // library add + remove, then undo both
  s.addFromLibrary('hybrid-motors');
  s.remove('hybrid-motors');
  s.undo();
  assert.ok(s.get('hybrid-motors'));
  s.undo();
  assert.strictEqual(s.get('hybrid-motors'), undefined);
  assert.deepStrictEqual(plain(s.getRemovedSeedIds()), []);
  // reload after undo: removed seed ids are never present nodes, and deleted nodes stay deleted
  s.remove('weird');
  var env2 = makeEnv({ storage: env.storage });
  assert.strictEqual(env2.store.get('weird'), undefined);
  assert.ok(env2.store.get('l1-rocketry'));
  var present = new Set(env2.store.getAll().map(function (n) { return n.id; }));
  env2.store.getRemovedSeedIds().forEach(function (id) { assert.ok(!present.has(id)); });
  assert.strictEqual(env2.store.canUndo(), false, 'history not persisted across reloads');
});

test('import, reset and restore are undoable', function () {
  var env = makeEnv();
  var s = env.store;
  s.setTitle('Mine');
  s.remove('weird');
  var mine = plain(s.getAll());
  s.importData([{ title: 'Only' }]);
  assert.deepStrictEqual(ids(s.getAll()), ['only']);
  s.undo();
  assert.deepStrictEqual(plain(s.getAll()), mine);
  assert.strictEqual(s.title, 'Mine');
  assert.deepStrictEqual(plain(s.getRemovedSeedIds()), ['weird']);
  s.resetToSeed();
  assert.strictEqual(s.getAll().length, SEED.length);
  s.undo();
  assert.deepStrictEqual(plain(s.getAll()), mine);
  assert.deepStrictEqual(plain(s.getRemovedSeedIds()), ['weird']);
});

test('batch: one save, one step, one state:changed; nested-safe; returns value', function () {
  var env = makeEnv();
  var s = env.store;
  var saves = 0;
  var origSet = env.storage.setItem;
  env.storage.setItem = function (k, v) { if (k === KEY) saves++; return origSet.call(this, k, v); };
  var ev0 = env.events.length, h0 = env.hevents.length;
  var ret = s.batch(function (st) {
    st.setStatus('basics', 'unlocked');
    var n = st.add({ title: 'Batched', requires: ['basics'] });
    assert.strictEqual(st.get('batched').id, 'batched', 'reads inside batch see changes');
    assert.strictEqual(st.stateOf('l1-rocketry'), 'available');
    s.batch(function () { s.addLog(n.id, { title: 'inner' }); s.setPos(n.id, { x: 1, y: 2 }); });
    return 42;
  });
  assert.strictEqual(ret, 42);
  assert.strictEqual(saves, 1);
  assert.strictEqual(env.events.length - ev0, 1);
  var ev = env.events[env.events.length - 1];
  assert.strictEqual(ev.reason, 'batch');
  assert.deepStrictEqual(plain(ev.reasons).sort(), ['add', 'layout', 'log', 'status']);
  assert.strictEqual(env.hevents.length - h0, 1);
  assert.strictEqual(persisted(env).nodes.some(function (n) { return n.id === 'batched'; }), true);
  s.undo();
  assert.strictEqual(s.get('batched'), undefined);
  assert.strictEqual(s.get('basics').status, 'none');
  assert.strictEqual(s.canUndo(), false, 'whole batch was one step');
  s.redo();
  assert.strictEqual(s.get('batched').log.length, 1);
  // empty batch emits nothing
  var ev1 = env.events.length;
  assert.strictEqual(s.batch(function () { return 'x'; }), 'x');
  assert.strictEqual(env.events.length, ev1);
  assert.throws(function () { s.batch(null); }, /needs a function/);
  // undo is refused mid-batch
  s.batch(function () { s.setTitle('Z'); assert.strictEqual(s.undo(), false); });
  assert.strictEqual(s.title, 'Z');
});

test('batch rolls back on throw and rethrows; inner rollback keeps outer changes', function () {
  var env = makeEnv();
  var s = env.store;
  s.setTitle('Before');
  var snap = plain(s.getAll());
  var saved = env.storage.getItem(KEY);
  var ev0 = env.events.length, h0 = env.hevents.length;
  assert.throws(function () {
    s.batch(function () {
      s.setStatus('basics', 'unlocked');
      s.remove('interstages');
      s.importData([{ title: 'Replace All' }]);
      s.batch(function () { s.setTitle('Inner'); });
      throw new Error('boom');
    });
  }, /boom/);
  assert.deepStrictEqual(plain(s.getAll()), snap);
  assert.strictEqual(s.title, 'Before');
  assert.deepStrictEqual(plain(s.getRemovedSeedIds()), []);
  assert.strictEqual(env.storage.getItem(KEY), saved, 'nothing saved');
  assert.strictEqual(env.events.length, ev0, 'no state:changed');
  assert.strictEqual(env.hevents.length, h0);
  s.undo();
  assert.strictEqual(s.title, 'Petro Space Program', 'undo skips the failed batch');
  s.redo();
  // validation error thrown by a store method inside a batch
  assert.throws(function () { s.batch(function () { s.add({ title: 'Ok' }); s.update('basics', { requires: ['ghost'] }); }); }, /Unknown prerequisite/);
  assert.strictEqual(s.get('ok'), undefined);
  // inner failure caught by outer: only the inner part rolls back
  s.batch(function () {
    s.setTitle('Outer');
    try { s.batch(function () { s.remove('basics'); throw new Error('inner'); }); } catch (e) { /* handled */ }
    s.add({ title: 'After Inner' });
  });
  assert.strictEqual(s.title, 'Outer');
  assert.ok(s.get('basics'));
  assert.deepStrictEqual(plain(s.getRemovedSeedIds()), []);
  assert.ok(s.get('after-inner'));
  assert.strictEqual(env.events[env.events.length - 1].reason, 'batch');
  s.undo();
  assert.strictEqual(s.title, 'Before');
  assert.strictEqual(s.get('after-inner'), undefined);
  // store still works normally after failures
  s.setTitle('Fine');
  assert.strictEqual(persisted(env).title, 'Fine');
});

test('backups: throttled to one per 10 min, newest first, max 10', function () {
  var clock = makeClock();
  var env = makeEnv({ Date: clock.Date });
  var s = env.store;
  assert.deepStrictEqual(plain(s.listBackups()), [], 'fresh seed start makes no backup');
  s.setTitle('One');                   // first change -> backup of pre-change state
  var b = s.listBackups();
  assert.strictEqual(b.length, 1);
  assert.strictEqual(b[0].count, SEED.length);
  assert.strictEqual(b[0].at, new Date(clock.t).toISOString());
  assert.ok(/^bk/.test(b[0].id));
  clock.advance(5 * MIN);
  s.setTitle('Two');
  assert.strictEqual(s.listBackups().length, 1, 'throttled');
  clock.advance(6 * MIN);
  s.add({ title: 'Extra' });
  b = s.listBackups();
  assert.strictEqual(b.length, 2);
  assert.ok(b[0].at > b[1].at, 'newest first');
  for (var i = 0; i < 15; i++) { clock.advance(11 * MIN); s.setTitle('Loop ' + i); }
  b = s.listBackups();
  assert.strictEqual(b.length, 10);
  assert.strictEqual(JSON.parse(env.storage.getItem(BKEY)).length, 10);
  // reload with stored data takes a startup backup when due
  clock.advance(11 * MIN);
  var env2 = makeEnv({ storage: env.storage, Date: clock.Date });
  var b2 = env2.store.listBackups();
  assert.strictEqual(b2.length, 10);
  assert.strictEqual(b2[0].at, new Date(clock.t).toISOString());
});

test('backups: always taken before importData / resetToSeed / restoreBackup', function () {
  var clock = makeClock();
  var env = makeEnv({ Date: clock.Date });
  var s = env.store;
  s.setTitle('Precious');
  s.remove('weird');
  var n0 = s.listBackups().length;
  s.importData([{ title: 'Only' }]);
  var b = s.listBackups();
  assert.strictEqual(b.length, n0 + 1, 'forced despite throttle');
  var preImport = b[0];
  assert.strictEqual(preImport.count, SEED.length - 1);
  s.resetToSeed();
  b = s.listBackups();
  assert.strictEqual(b.length, n0 + 2);
  assert.strictEqual(b[0].count, 1, 'pre-reset state was the imported tree');
  // failed import does not take a backup
  assert.throws(function () { s.importData('garbage'); });
  assert.strictEqual(s.listBackups().length, n0 + 2);
  // restore
  var ev0 = env.events.length;
  assert.strictEqual(s.restoreBackup(preImport.id), true);
  var ev = env.events[env.events.length - 1];
  assert.strictEqual(env.events.length, ev0 + 1);
  assert.strictEqual(ev.reason, 'import');
  assert.strictEqual(s.title, 'Precious');
  assert.strictEqual(s.get('weird'), undefined);
  assert.deepStrictEqual(plain(s.getRemovedSeedIds()), ['weird']);
  assert.strictEqual(s.getAll().length, SEED.length - 1);
  assert.strictEqual(persisted(env).title, 'Precious');
  assert.strictEqual(s.listBackups().length, n0 + 3, 'pre-restore backup taken');
  assert.strictEqual(s.listBackups()[0].count, SEED.length, 'it holds the reset tree');
  // restore is undoable
  s.undo();
  assert.strictEqual(s.title, 'Petro Space Program');
  assert.strictEqual(s.getAll().length, SEED.length);
  assert.throws(function () { s.restoreBackup('nope'); }, /Backup not found/);
});

test('restoreBackup merges seed techs added since the backup and keeps removals', function () {
  var storage = makeStorage();
  var env = makeEnv({ storage: storage });
  env.store.remove('weird');
  env.store.importData([{ title: 'Temp' }]);    // forced backup of the 7-node tree
  var id = env.store.listBackups()[0].id;
  var seed2 = SEED.concat([{ id: 'new-seed', title: 'New Seed', requires: ['basics'] }]);
  var env2 = makeEnv({ storage: storage, seed: seed2 });
  env2.store.restoreBackup(id);
  assert.ok(env2.store.get('new-seed'));
  assert.strictEqual(env2.store.get('weird'), undefined);
  assert.deepStrictEqual(plain(env2.store.getRemovedSeedIds()), ['weird']);
});

test('backups: identical state is not duplicated; corrupt backup key is tolerated', function () {
  var clock = makeClock();
  var env = makeEnv({ Date: clock.Date });
  var s = env.store;
  s.importData(s.exportData());   // forced backup of seed state
  s.importData(s.exportData());   // same state again -> deduped
  assert.strictEqual(s.listBackups().length, 1);
  env.storage.setItem(BKEY, '{broken');
  assert.deepStrictEqual(plain(s.listBackups()), []);
  s.resetToSeed();
  assert.strictEqual(s.listBackups().length, 1, 'rewritten after corruption');
  env.storage.setItem(BKEY, JSON.stringify([{ id: 1 }, null, { id: 'ok', at: new Date(clock.t).toISOString(), count: 0, data: { nodes: [] } }]));
  assert.deepStrictEqual(plain(s.listBackups()), [{ id: 'ok', at: new Date(clock.t).toISOString(), count: 0 }]);
});

test('backups: quota errors drop oldest backups; main save is protected', function () {
  var clock = makeClock();
  var storage = makeStorage();
  var limit = Infinity;
  storage.setItem = function (k, v) {
    v = String(v);
    var total = 0;
    Object.keys(storage.data).forEach(function (key) { if (key !== k) total += storage.data[key].length; });
    if (total + v.length > limit) { var e = new Error('QuotaExceededError'); e.name = 'QuotaExceededError'; throw e; }
    storage.data[k] = v;
  };
  var env = makeEnv({ storage: storage, Date: clock.Date });
  var s = env.store;
  for (var i = 0; i < 6; i++) { clock.advance(11 * MIN); s.setTitle('T' + i); }
  assert.strictEqual(s.listBackups().length, 6);
  var oneBackup = JSON.stringify(JSON.parse(storage.data[BKEY])[0]).length;
  // allow room for main state + ~3 backups
  limit = storage.data[KEY].length + 200 + oneBackup * 3.5;
  clock.advance(11 * MIN);
  var origWarn = console.warn; console.warn = function () {};
  try {
    s.setTitle('Squeezed');
    var b = s.listBackups();
    assert.ok(b.length >= 1 && b.length <= 4, 'oldest dropped, got ' + b.length);
    assert.strictEqual(persisted(env).title, 'Squeezed', 'main state saved');
    // when main data alone grows past what fits alongside backups, backups give way
    limit = storage.data[KEY].length + 900;   // node JSON grew in round 3 (origin, edited) and with proof/criteria
    s.add({ title: 'Big', description: 'x'.repeat(400) });
    assert.ok(persisted(env).nodes.some(function (n) { return n.id === 'big'; }), 'main save succeeded by dropping backups');
  } finally { console.warn = origWarn; }
});

test('history and backups work without localStorage', function () {
  var env = makeEnv({ noStorage: true });
  var s = env.store;
  s.setTitle('X');
  assert.strictEqual(s.undo(), true);
  assert.strictEqual(s.title, 'Petro Space Program');
  assert.deepStrictEqual(plain(s.listBackups()), []);
  s.resetToSeed();
  s.batch(function () { s.setTitle('Y'); });
  assert.strictEqual(s.title, 'Y');
});

test('clearHistory empties both stacks', function () {
  var env = makeEnv();
  var s = env.store;
  s.setTitle('A'); s.setTitle('B'); s.undo();
  s.clearHistory();
  assert.strictEqual(s.canUndo(), false);
  assert.strictEqual(s.canRedo(), false);
  assert.deepStrictEqual(plain(env.hevents[env.hevents.length - 1]), { canUndo: false, canRedo: false });
});

/* ---------------- Round 3 ---------------- */
function seedWith(changes) {
  return SEED.map(function (n) { return Object.assign({}, n, changes[n.id] || {}); });
}

test('R3: origin and edited tracking in update()', function () {
  var env = makeEnv();
  var s = env.store;
  assert.strictEqual(s.get('basics').origin, 'seed');
  assert.deepStrictEqual(plain(s.get('basics').edited), []);
  s.update('basics', { title: 'My Basics', status: 'unlocked', pos: { x: 1, y: 1 } });
  assert.deepStrictEqual(plain(s.get('basics').edited), ['title']);
  s.update('basics', { description: 'Mine', tags: ['intro'], edited: [], origin: 'custom' });
  assert.deepStrictEqual(plain(s.get('basics').edited), ['title', 'description'], 'patch cannot reset edited/origin; same tags not marked');
  assert.strictEqual(s.get('basics').origin, 'seed');
  var c = s.add({ title: 'Custom One' });
  assert.strictEqual(c.origin, 'custom');
  s.update(c.id, { title: 'Custom Two' });
  assert.deepStrictEqual(plain(s.get(c.id).edited), []);
  assert.strictEqual(s.addFromLibrary('hybrid-motors').node.origin, 'library');
  // rename rewrites dependents' requires and marks them edited so refresh won't drop the edge
  s.update('l1-rocketry', { id: 'level-1' });
  assert.ok(s.get('l2-rocketry').edited.indexOf('requires') >= 0);
  s.refreshSeedText();
  assert.deepStrictEqual(plain(s.get('l2-rocketry').requires), ['level-1']);
});

test('R3: refreshSeedText updates only unedited fields, adds new seeds, one undo step', function () {
  var storage = makeStorage();
  var env = makeEnv({ storage: storage });
  env.store.update('basics', { title: 'Mine' });
  env.store.remove('weird');
  var seed2 = seedWith({ basics: { title: 'Basics v2', description: 'New desc' }, 'l2-rocketry': { description: 'L2 desc', tags: ['cert'] } })
    .concat([{ id: 'brand-new', title: 'Brand New', requires: ['basics'] }]);
  env.PSP.SEED = seed2;
  var ev0 = env.events.length;
  var res = env.store.refreshSeedText();
  assert.deepStrictEqual(plain(res), { updated: 2, added: 1 });
  assert.strictEqual(env.events.length, ev0 + 1);
  assert.strictEqual(env.events[env.events.length - 1].reason, 'batch');
  var b = env.store.get('basics');
  assert.strictEqual(b.title, 'Mine');
  assert.strictEqual(b.description, 'New desc');
  assert.strictEqual(env.store.get('l2-rocketry').description, 'L2 desc');
  assert.ok(env.store.get('brand-new'));
  assert.strictEqual(env.store.get('weird'), undefined, 'removed seeds stay removed');
  assert.strictEqual(env.store.undo(), true);
  assert.strictEqual(env.store.get('brand-new'), undefined);
  assert.strictEqual(env.store.get('basics').description, 'Start here.');
  assert.strictEqual(env.store.redo(), true);
  assert.strictEqual(env.store.get('basics').description, 'New desc');
  assert.deepStrictEqual(plain(env.store.refreshSeedText()), { updated: 0, added: 0 });
});

test('R3: init auto-refreshes on seedVersion change (no history step) and emits seed:refreshed', function () {
  var storage = makeStorage();
  var env = makeEnv({ storage: storage });
  env.store.update('l1-rocketry', { description: 'My L1 notes' });
  var v1 = persisted(env).seedVersion;
  assert.ok(v1);
  var env2 = makeEnv({ storage: storage, seed: seedWith({ 'l1-rocketry': { description: 'Seed L1', title: 'L1 Cert' } }), skipInit: true });
  var got = [];
  env2.PSP.bus.on('seed:refreshed', function (p) { got.push(plain(p)); });
  env2.store.init();
  assert.strictEqual(env2.store.get('l1-rocketry').description, 'My L1 notes');
  assert.strictEqual(env2.store.get('l1-rocketry').title, 'L1 Cert');
  assert.strictEqual(env2.store.canUndo(), false);
  assert.notStrictEqual(persisted(env2).seedVersion, v1);
  assert.deepStrictEqual(plain(env2.store.lastSeedRefresh()), { updated: 1, added: 0 });
  (pending = pending || []).push(function () { assert.deepStrictEqual(got, [{ updated: 1, added: 0 }], 'seed:refreshed emitted (deferred)'); });
  // same seed again: no refresh
  var env3 = makeEnv({ storage: storage, seed: seedWith({ 'l1-rocketry': { description: 'Seed L1', title: 'L1 Cert' } }) });
  assert.strictEqual(env3.store.lastSeedRefresh(), null);
});

test('R3: round 1/2 data (no edited / seedVersion) migrates without losing user edits', function () {
  var storage = makeStorage();
  var env = makeEnv({ storage: storage });
  env.store.update('basics', { title: 'Custom Basics', description: 'User text' });
  env.store.update('interstages', { tags: ['mine'] });
  var saved = persisted(env);
  delete saved.seedVersion;
  saved.nodes.forEach(function (n) { delete n.edited; delete n.origin; });
  storage.setItem(KEY, JSON.stringify(saved));
  var env2 = makeEnv({ storage: storage, seed: seedWith({ basics: { title: 'B2', description: 'D2' }, interstages: { tags: ['x'] }, 'l1-rocketry': { description: 'fresh' } }) });
  var s = env2.store;
  assert.strictEqual(s.get('basics').title, 'Custom Basics');
  assert.strictEqual(s.get('basics').description, 'User text');
  assert.deepStrictEqual(plain(s.get('basics').edited), ['title', 'description']);
  assert.deepStrictEqual(plain(s.get('interstages').tags), ['mine']);
  // Without an edit record, any difference from the CURRENT seed counts as a user edit (conservative).
  assert.strictEqual(s.get('l1-rocketry').description, '', 'differs from new seed -> treated as edited, kept');
  assert.ok(s.get('l1-rocketry').edited.indexOf('description') >= 0);
  assert.deepStrictEqual(plain(s.get('l2-rocketry').edited), [], 'identical to seed -> not edited');
  assert.ok(persisted(env2).seedVersion);
  assert.ok(s.listBackups().length >= 1, 'restore point before auto-refresh');
});

test('R3: log attachments normalized (image only, max 12, no blobs)', function () {
  var env = makeEnv();
  var s = env.store;
  var atts = [{ id: 'a1', name: 'pic.jpg', type: 'IMAGE/JPEG', size: 1234.6, w: 800, h: 600, blob: 'data:xxx' },
    { id: 'a2', name: 'doc.pdf', type: 'application/pdf' }, { id: 'a1', type: 'image/png' }, { name: 'noid', type: 'image/png' }, 'junk'];
  for (var i = 0; i < 20; i++) atts.push({ id: 'x' + i, type: 'image/png', size: -5 });
  var e = s.addLog('basics', { title: 'Photos', attachments: atts });
  assert.strictEqual(e.attachments.length, 12);
  assert.deepStrictEqual(plain(e.attachments[0]), { id: 'a1', name: 'pic.jpg', type: 'image/jpeg', size: 1235, w: 800, h: 600 });
  assert.strictEqual(e.attachments[1].size, 0);
  var photoOnly = s.addLog('basics', { attachments: [{ id: 'p', type: 'image/webp' }] });
  assert.strictEqual(photoOnly.attachments.length, 1, 'attachment-only entry allowed');
  s.updateLog('basics', e.id, { attachments: [] });
  assert.deepStrictEqual(plain(s.get('basics').log.find(function (l) { return l.id === e.id; }).attachments), []);
  s.undo();
  assert.strictEqual(s.get('basics').log.find(function (l) { return l.id === e.id; }).attachments.length, 12, 'undo restores attachments');
  var env2 = makeEnv({ storage: env.storage });
  assert.strictEqual(env2.store.get('basics').log.length, 2, 'persisted');
  assert.strictEqual(s.get('basics').log[0].attachments.length, 12);
  assert.ok(env.storage.getItem(KEY).indexOf('data:xxx') < 0);
});

test('R3: description max 5000', function () {
  var env = makeEnv();
  var n = env.store.add({ title: 'Long', description: 'y'.repeat(6000) });
  assert.strictEqual(n.description.length, 5000);
  assert.strictEqual(env.store.MAX_DESC, 5000);
});

test('R3: second init() re-emits state:changed init without losing state/history', function () {
  var env = makeEnv();
  var s = env.store;
  assert.strictEqual(env.events[0].reason, 'init');
  s.setTitle('Kept');
  var ev0 = env.events.length;
  s.init();
  assert.strictEqual(env.events.length, ev0 + 1);
  assert.strictEqual(env.events[env.events.length - 1].reason, 'init');
  assert.strictEqual(s.title, 'Kept');
  assert.strictEqual(s.canUndo(), true);
  s.init({ reload: true });
  assert.strictEqual(s.title, 'Kept');
  assert.strictEqual(s.canUndo(), false, 'reload resets history');
});

test('R3: undo/redo round-trips every mutation type', function () {
  var env = makeEnv();
  var s = env.store;
  function snap() { return JSON.stringify({ n: plain(s.getAll()), r: plain(s.getRemovedSeedIds()), t: s.title }); }
  var ops = [
    function () { s.add({ title: 'Op Node' }); },
    function () { s.update('basics', { title: 'Upd' }); },
    function () { s.remove('weird'); },
    function () { s.setStatus('basics', 'unlocked'); },
    function () { s.addLog('basics', { title: 'L', attachments: [{ id: 'q', type: 'image/png' }] }); },
    function () { s.updateLog('basics', s.get('basics').log[0].id, { title: 'L2' }); },
    function () { s.removeLog('basics', s.get('basics').log[0].id); },
    function () { s.setPos('basics', { x: 5, y: 5 }); },
    function () { s.clearAllPos(); },
    function () { s.setTitle('T'); },
    function () { s.importData({ format: 'psp-techtree', version: 1, removedSeedIds: [], nodes: [{ id: 'imp', title: 'Imp' }] }, 'merge'); },
    function () { s.resetToSeed(); },
    function () { s.addFromLibrary('aerospike'); },
    function () { s.update('l1-rocketry', { id: 'l1-renamed' }); },
    function () { s.batch(function () { s.setStatus('interstages', 'in-progress'); s.addLog('interstages', { title: 'b' }); }); }
  ];
  ops.forEach(function (op, i) {
    var before = snap();
    op();
    var after = snap();
    assert.notStrictEqual(after, before, 'op ' + i + ' changed state');
    assert.strictEqual(s.undo(), true, 'undo op ' + i);
    assert.strictEqual(snap(), before, 'undo restores op ' + i);
    assert.strictEqual(s.redo(), true, 'redo op ' + i);
    assert.strictEqual(snap(), after, 'redo reapplies op ' + i);
  });
  // restoreBackup
  var bk = s.listBackups()[0];
  var before = snap();
  s.restoreBackup(bk.id);
  var after = snap();
  s.undo(); assert.strictEqual(snap(), before);
  s.redo(); assert.strictEqual(snap(), after);
});

/* ---------------- Round 4 ---------------- */
test('R4: generated ids are capped at 48 chars (cut at a hyphen), junk stripped, still unique', function () {
  var env = makeEnv();
  var s = env.store;
  var long = 'Advanced Regenerative Cooling Channel Design For Liquid Bipropellant Engines Part Two';
  var a = s.add({ title: long });
  assert.ok(a.id.length <= 48, a.id + ' too long');
  assert.ok(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(a.id));
  assert.strictEqual(a.id, 'advanced-regenerative-cooling-channel-design-for');
  var b = s.add({ title: long });
  var c = s.add({ title: long });
  assert.ok(b.id.length <= 48 && c.id.length <= 48);
  assert.ok(/-2$/.test(b.id) && /-3$/.test(c.id), b.id + ' / ' + c.id);
  assert.strictEqual(new Set([a.id, b.id, c.id]).size, 3);
  var x = s.add({ title: '<script>alert(1)</script> <b>Bold</b> &amp; Tech &#39;X&#39;' });
  assert.strictEqual(x.id, 'alert-1-bold-tech-x');
  assert.strictEqual(env.PSP.util.slugify('<img src=x onerror=alert(1)>'), 'tech');
  assert.strictEqual(env.PSP.util.slugify('a'.repeat(70)).length, 48, 'no hyphen -> hard cut');
  assert.strictEqual(env.PSP.util.slugify('Thrust < 5 N & Isp > 200 s'), 'thrust-5-n-isp-200-s');
  assert.strictEqual(env.PSP.util.slugify('Ünïcödé Rocket'), 'unicode-rocket');
  // explicit ids up to 80 chars keep working
  var id80 = 'x'.repeat(70) + '-explicit';
  assert.strictEqual(s.add({ title: 'Explicit', id: id80 }).id, id80);
  // import of nodes without ids gets capped generated ids too
  s.importData({ format: 'psp-techtree', version: 1, removedSeedIds: [], nodes: [{ title: long + ' imported' }] }, 'merge');
  assert.ok(s.getAll().every(function (n) { return n.id.length <= 80; }));
});

test('R4: LIMITS is the single source of truth and is enforced', function () {
  var env = makeEnv();
  var s = env.store, L = s.LIMITS;
  assert.deepStrictEqual(plain({ title: L.title, description: L.description, logTitle: L.logTitle, logBody: L.logBody, links: L.links, tags: L.tags, attachments: L.attachments }),
    { title: 120, description: 5000, logTitle: 200, logBody: 50000, links: 50, tags: 30, attachments: 12 });
  assert.ok(Object.isFrozen(L));
  assert.strictEqual(s.MAX_DESC, L.description);
  assert.strictEqual(s.MAX_ATTACHMENTS, L.attachments);
  var tags = []; for (var i = 0; i < 40; i++) tags.push('t' + i);
  var n = s.add({ title: 'T'.repeat(200), tags: tags });
  assert.strictEqual(n.title.length, L.title);
  assert.strictEqual(n.tags.length, L.tags);
  var links = []; for (var j = 0; j < 60; j++) links.push('https://e.com/' + j);
  var e = s.addLog(n.id, { title: 'L'.repeat(300), body: 'b'.repeat(L.logBody + 10), links: links });
  assert.strictEqual(e.title.length, L.logTitle);
  assert.strictEqual(e.body.length, L.logBody);
  assert.strictEqual(e.links.length, L.links);
});

function quotaStorage() {
  var storage = makeStorage();
  storage.full = false;
  storage.setItem = function (k, v) {
    if (storage.full) { var e = new Error('The quota has been exceeded.'); e.name = 'QuotaExceededError'; e.code = 22; throw e; }
    storage.data[k] = String(v);
  };
  return storage;
}

test('R4: quota errors keep data in memory, emit store:save-error and toast once', function () {
  var storage = quotaStorage();
  var env = makeEnv({ storage: storage });
  var s = env.store;
  var toasts = [], errs = [];
  env.PSP.util.toast = function (msg, kind) { toasts.push({ msg: msg, kind: kind }); };
  env.PSP.bus.on('store:save-error', function (p) { errs.push(p); });
  s.setTitle('Before Full');
  assert.strictEqual(s.saveStatus().ok, true);
  storage.full = true;
  var origWarn = console.warn; console.warn = function () {};
  try {
    s.add({ title: 'In Memory One' });
    s.add({ title: 'In Memory Two' });
  } finally { console.warn = origWarn; }
  assert.ok(s.get('in-memory-one') && s.get('in-memory-two'), 'data kept in memory');
  assert.strictEqual(errs.length, 2, 'emitted per failed save');
  assert.strictEqual(errs[0].error.name, 'QuotaExceededError');
  assert.strictEqual(errs[0].quota, true);
  assert.strictEqual(toasts.length, 1, 'toast only once');
  assert.strictEqual(toasts[0].kind, 'error');
  assert.ok(/Save to a file/.test(toasts[0].msg), toasts[0].msg);
  var st = s.saveStatus();
  assert.strictEqual(st.ok, false);
  assert.strictEqual(st.quota, true);
  assert.strictEqual(persisted(env).title, 'Before Full', 'old data untouched in storage');
  assert.ok(s.canUndo());
  // storage frees up: next save succeeds and a later failure toasts again
  storage.full = false;
  s.setTitle('After Full');
  assert.strictEqual(s.saveStatus().ok, true);
  assert.ok(persisted(env).nodes.some(function (n) { return n.id === 'in-memory-two'; }));
  storage.full = true;
  console.warn = function () {};
  try { s.setTitle('Full Again'); } finally { console.warn = origWarn; }
  assert.strictEqual(toasts.length, 2);
});

test('R4: save errors without document/toast do not throw', function () {
  var storage = quotaStorage();
  var env = makeEnv({ storage: storage });
  storage.full = true;
  var origWarn = console.warn, origLog = console.log; console.warn = function () {}; console.log = function () {};
  try { env.store.add({ title: 'Still Works' }); }
  finally { console.warn = origWarn; console.log = origLog; }
  assert.ok(env.store.get('still-works'));
});

test('R4: seed history - text matching an older seed version counts as unedited', function () {
  var storage = makeStorage();
  var OLD_DESC = 'Old seed wording for L1.';
  var OLD_TITLE = 'Level One';
  // A round-2 save: no edited/seedVersion, holding old seed text for l1 and a real user edit on basics.
  var env = makeEnv({ storage: storage, seed: seedWith({ 'l1-rocketry': { title: OLD_TITLE, description: OLD_DESC } }) });
  env.store.update('basics', { description: 'My own words' });
  var saved = persisted(env);
  delete saved.seedVersion;
  saved.nodes.forEach(function (n) { delete n.edited; delete n.origin; });
  storage.setItem(KEY, JSON.stringify(saved));
  var h = env.store.hashText;
  var history = { 'l1-rocketry': { t: [h(OLD_TITLE)], d: [h(OLD_DESC)] }, basics: { d: [h('Start here (v0).')] } };
  var newSeed = seedWith({ 'l1-rocketry': { description: 'New L1 wording.' }, basics: { description: 'New basics.' } });
  var env2 = makeEnv({ storage: storage, seed: newSeed, skipInit: true });
  env2.PSP.SEED_HISTORY = history;
  env2.store.init();
  var l1 = env2.store.get('l1-rocketry');
  assert.strictEqual(l1.description, 'New L1 wording.', 'old seed text upgraded');
  assert.strictEqual(l1.title, 'L1 Rocketry', 'old seed title upgraded');
  assert.deepStrictEqual(plain(l1.edited), []);
  assert.strictEqual(env2.store.get('basics').description, 'My own words', 'real edits kept');
  // Without history the same data keeps the old text (conservative behaviour preserved).
  var storage3 = makeStorage(); storage3.setItem(KEY, JSON.stringify(saved));
  var env3 = makeEnv({ storage: storage3, seed: newSeed });
  assert.strictEqual(env3.store.get('l1-rocketry').description, OLD_DESC);
});

test('R4: seed history repairs round-3 data wrongly marked edited, even without a seed change', function () {
  var storage = makeStorage();
  var env = makeEnv({ storage: storage, seed: seedWith({ 'l1-rocketry': { description: 'Old L1.' } }) });
  var saved = persisted(env);
  var l1 = saved.nodes.find(function (n) { return n.id === 'l1-rocketry'; });
  l1.edited = ['description'];           // what the R3 migration did to old text
  var b = saved.nodes.find(function (n) { return n.id === 'basics'; });
  b.description = 'User wrote this'; b.edited = ['description'];
  storage.setItem(KEY, JSON.stringify(saved));
  var newSeed = seedWith({ 'l1-rocketry': { description: 'New L1.' } });
  // first load with the new seed but no history -> stays (edited)
  var envA = makeEnv({ storage: storage, seed: newSeed });
  assert.strictEqual(envA.store.get('l1-rocketry').description, 'Old L1.');
  assert.strictEqual(persisted(envA).seedVersion, envA.store.getSeedVersion());
  // now the history file ships: same seedVersion, but the stale text is detected and refreshed
  var envB = makeEnv({ storage: storage, seed: newSeed, skipInit: true });
  envB.PSP.SEED_HISTORY = { 'l1-rocketry': { d: [envB.store.hashText('Old L1.')] }, basics: { d: ['zzz'] } };
  envB.store.init();
  assert.strictEqual(envB.store.get('l1-rocketry').description, 'New L1.');
  assert.deepStrictEqual(plain(envB.store.get('l1-rocketry').edited), []);
  assert.strictEqual(envB.store.get('basics').description, 'User wrote this');
  assert.deepStrictEqual(plain(envB.store.get('basics').edited), ['description']);
  assert.strictEqual(envB.store.canUndo(), false);
  // malformed history is ignored
  var envC = makeEnv({ storage: makeStorage(), skipInit: true });
  envC.PSP.SEED_HISTORY = { basics: 'nope', 'l1-rocketry': { d: 'x' } };
  envC.store.init();
  envC.store.refreshSeedText();
});

test('R4: data/seed-history.js loads and has the expected shape', function () {
  var file = path.join(ROOT, 'data', 'seed-history.js');
  if (!fs.existsSync(file)) return;
  var ctx = { console: console }; ctx.window = ctx; ctx.PSP = {};
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: 'seed-history.js' });
  var h = ctx.PSP.SEED_HISTORY;
  assert.ok(h && typeof h === 'object');
  var keys = Object.keys(h);
  assert.ok(keys.length >= 50, 'entries: ' + keys.length);
  keys.forEach(function (id) {
    assert.ok(/^[a-z0-9-]+$/.test(id), id);
    ['t', 'd'].forEach(function (k) {
      if (h[id][k] == null) return;
      assert.ok(Array.isArray(h[id][k]) && h[id][k].every(function (x) { return /^[0-9a-z]+$/.test(x); }), id + '.' + k);
    });
  });
  // The hash function must agree with store.hashText (same FNV-1a over normalized text).
  var env = makeEnv();
  var real = fs.readFileSync(path.join(ROOT, 'data', 'seed.js'), 'utf8');
  var sctx = { console: console }; sctx.window = sctx; sctx.PSP = {};
  vm.createContext(sctx); vm.runInContext(real, sctx);
  var hits = (sctx.PSP.SEED || []).filter(function (n) {
    return h[n.id] && h[n.id].d && h[n.id].d.indexOf(env.store.hashText(String(n.description || '').trim())) >= 0;
  }).length;
  assert.ok(hits > 0, 'some current seed descriptions are recorded in history');
});

function J(v) { return JSON.parse(JSON.stringify(v)); }
test('proof: criteria defaults/overrides, checklist, auto artifact, persistence and undo', function () {
  var env = makeEnv();
  var s = env.store;
  var id = s.getAll()[0].id;
  var cat = s.get(id).category;
  // generic fallback, then category default, then per-id default, then custom
  assert.strictEqual(s.criteriaOf(id).source, 'generic');
  env.PSP.CRITERIA_BY_CATEGORY = {}; env.PSP.CRITERIA_BY_CATEGORY[cat] = 'Cat rule';
  assert.deepStrictEqual(J(s.criteriaOf(id)), { text: 'Cat rule', source: 'generic' });
  env.PSP.CRITERIA = {}; env.PSP.CRITERIA[id] = 'Id rule';
  assert.deepStrictEqual(J(s.criteriaOf(id)), { text: 'Id rule', source: 'default' });
  s.setCriteria(id, '  My own rule \r\n line 2 ');
  assert.deepStrictEqual(J(s.criteriaOf(id)), { text: 'My own rule \n line 2', source: 'custom' });
  s.setCriteria(id, 'Id rule');            // equal to the default -> stored as ''
  assert.strictEqual(s.get(id).criteria, '');
  s.setCriteria(id, 'x'.repeat(5000));
  assert.strictEqual(s.get(id).criteria.length, s.LIMITS.criteria);

  var p = s.proofOf(id);
  assert.strictEqual(p.done, 0); assert.strictEqual(p.complete, false);
  s.setProof(id, { prediction: true, reviewer: '  Jane  Doe ', reflection: 'Thicker fins.' });
  p = s.proofOf(id);
  assert.strictEqual(p.reviewer, 'Jane Doe'); assert.ok(p.reviewed && p.prediction);
  assert.strictEqual(p.complete, false, 'no artifact yet');
  s.addLog(id, { title: 'Test', links: ['example.com/data.csv'] });
  p = s.proofOf(id);
  assert.ok(p.artifact && p.artifactAuto && p.complete); assert.strictEqual(p.done, 4);
  // junk is normalized; unknown keys dropped
  s.setProof(id, { artifact: 'yes', evil: 1, reviewer: 42 });
  assert.deepStrictEqual(J(Object.keys(s.get(id).proof).sort()), ['artifact', 'prediction', 'reflection', 'reviewed', 'reviewer']);
  assert.strictEqual(s.get(id).proof.artifact, false);
  // persisted + round-trips through export/import
  assert.strictEqual(persisted(env).nodes.find(function (n) { return n.id === id; }).proof.reflection, 'Thicker fins.');
  var json = s.exportJSON();
  s.setProof(id, { reflection: '' });
  s.importData(json, 'replace');
  assert.strictEqual(s.get(id).proof.reflection, 'Thicker fins.');
  // undo restores the previous proof
  s.setProof(id, { reflection: 'Changed' });
  s.undo();
  assert.strictEqual(s.get(id).proof.reflection, 'Thicker fins.');
  // no-op patches don't add history
  var before = s.canUndo();
  var n0 = env.events.length;
  s.setProof(id, { reflection: 'Thicker fins.' });
  assert.strictEqual(env.events.length, n0); assert.strictEqual(s.canUndo(), before);
  // old data without proof/criteria loads with empty defaults
  var raw = JSON.parse(json); raw.nodes.forEach(function (n) { delete n.proof; delete n.criteria; });
  s.importData(raw, 'replace');
  assert.strictEqual(s.get(id).criteria, ''); assert.strictEqual(s.get(id).proof.reviewed, false);
});

var pending = pending || [];
setTimeout(function () {
  pending.forEach(function (fn, i) { test('R3: deferred check ' + (i + 1), fn); });
  console.log('\n' + results.pass + ' passed, ' + results.fail + ' failed');
  process.exitCode = results.fail ? 1 : 0;
}, 20);
