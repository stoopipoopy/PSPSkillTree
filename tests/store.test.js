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
  var ctx = { console: console, setTimeout: setTimeout, clearTimeout: clearTimeout, Date: Date, Math: Math, JSON: JSON };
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
  ctx.PSP.bus.on('state:changed', function (p) { events.push(p); });
  if (!opts.skipInit) ctx.PSP.store.init();
  return { ctx: ctx, PSP: ctx.PSP, store: ctx.PSP.store, storage: opts.noStorage ? null : ctx.localStorage, events: events };
}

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

console.log('\n' + results.pass + ' passed, ' + results.fail + ' failed');
process.exitCode = results.fail ? 1 : 0;
