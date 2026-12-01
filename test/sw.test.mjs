// The worker that keeps the page for playing offline (src/sw.js), run here with a made-up browser around it: a site
// that hands out pages, the browser's own cache of them, the copies the worker keeps. What a real browser does with
// the worker and the page (the button, the reload) is the "offline" part of tools/e2e.mjs. node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(join(root, 'src/sw.js'), 'utf8');
const HOME = 'https://site.example/pickit/';
const notesOf = v => [{ v, text: { en: [`What is new in ${v}`, 'A second line'], ru: [`Что нового в ${v}`, 'Вторая строка'] } }];
const pageOf = v => `<!doctype html><html><head><meta charset="utf-8"><meta name="version" content="${v}"></head><body>${v}`
  + (v === '0.0.9' ? '' : `<script type="application/json" id="notes">${JSON.stringify(notesOf(v))}</script>`) + `<script>var x = 1;</script></body></html>\n`;

// A browser around a worker of the given version. site.page: what the server hands out now (a version, or null: no
// network); site.kept: what the browser's own cache answers when it is asked without "no-store"
function browser(version, site, stores = new Map()) {
  const on = {}, asked = [];
  const cacheOf = name => { if (!stores.has(name)) stores.set(name, new Map()); const m = stores.get(name); return { match: async k => (m.has(k) ? m.get(k).clone() : undefined), put: async (k, r) => { m.set(k, r); } }; };
  const self = {
    location: new URL(HOME + 'sw.js'), skipped: 0, claimed: 0,
    addEventListener: (type, fn) => { on[type] = fn; },
    skipWaiting: () => { self.skipped++; },
    clients: { claim: async () => { self.claimed++; } },
  };
  const fetch = async req => {
    const url = typeof req === 'string' ? req : req.url, fresh = typeof req !== 'string' && req.cache === 'no-store';
    asked.push((fresh ? 'server ' : 'browser ') + url.slice(HOME.length - 1));
    const v = !fresh && site.kept ? site.kept : site.page;
    if (v == null) throw new TypeError('no network');
    if (v === 404) return new Response('not found', { status: 404 });
    return new Response(v === 'half' ? pageOf(version).slice(0, 80) : pageOf(v), { headers: { 'Content-Type': 'text/html' } });
  };
  const caches = { open: async name => cacheOf(name), keys: async () => [...stores.keys()], delete: async name => stores.delete(name) };
  vm.runInNewContext(src.replace('/*VERSION*/', version), { self, caches, fetch, Request, Response, URL, encodeURIComponent, Error, JSON });
  // an event with waitUntil / respondWith, as the browser sends them
  const fire = async (type, init = {}) => { let p, answered = false; const e = Object.assign({ waitUntil: x => { p = x; }, respondWith: x => { p = x; answered = true; } }, init); on[type](e); return { answered, value: await p }; };
  const ask = (path, method = 'GET') => fire('fetch', { request: new Request(HOME.slice(0, -1) + path, { method }) });
  return { self, stores, asked, fire, ask, kept: async name => { const r = stores.get(name) && stores.get(name).get(HOME); return r ? r.clone().text() : null; } };
}
const name = v => `pickit /pickit/ ${v}`;

test('the version goes into the worker in one place', () => {
  assert.equal(src.split('/*VERSION*/').length, 2);
});

test('install: a first visit takes the page the browser has just loaded and keeps it under its version', async () => {
  const b = browser('1.0.0', { page: '1.0.0', kept: '1.0.0' });
  await b.fire('install');
  assert.deepEqual(b.asked, ['browser /'], 'one question, answered by the cache of the browser: no second download');
  assert.equal(await b.kept(name('1.0.0')), pageOf('1.0.0'));
  assert.deepEqual([...b.stores.keys()], [name('1.0.0')]);
});

test('install: a new version goes past the old page the browser still has, to the server', async () => {
  const b = browser('1.0.1', { page: '1.0.1', kept: '1.0.0' });
  await b.fire('install');
  assert.deepEqual(b.asked, ['browser /', 'server /?v=1.0.1']);
  assert.equal(await b.kept(name('1.0.1')), pageOf('1.0.1'));
});

test('install fails, and nothing is kept, when the page of this version cannot be had', async () => {
  for (const [why, site] of [['the site still hands out the old page', { page: '1.0.0', kept: '1.0.0' }], ['no network', { page: null }], ['the page broke off', { page: 'half' }], ['the site answers 404', { page: 404 }]]) {
    const b = browser('1.0.1', site);
    await assert.rejects(b.fire('install'), /1\.0\.1 is not on the site yet/, why);
    assert.equal(await b.kept(name('1.0.1')), null, why);
  }
});

test('activate: the copies of other versions of this game go, anything else of the site stays', async () => {
  const stores = new Map([[name('0.9.9'), new Map()], ['pickit /other-game/ 0.9.9', new Map()], ['something else', new Map()]]);
  const b = browser('1.0.0', { page: '1.0.0' }, stores);
  await b.fire('install');
  await b.fire('activate');
  assert.deepEqual([...stores.keys()].sort(), [name('1.0.0'), 'pickit /other-game/ 0.9.9', 'something else'].sort());
  assert.equal(b.self.claimed, 1);
});

test('the page is answered from the copy, under both its names, with or without a network', async () => {
  const site = { page: '1.0.0' };
  const b = browser('1.0.0', site);
  await b.fire('install');
  site.page = null; // offline
  b.asked.length = 0;
  for (const path of ['/', '/index.html', '/?source=pwa', '/index.html?shot=start']) {
    const r = await b.ask(path);
    assert.ok(r.answered, path);
    assert.equal(await r.value.text(), pageOf('1.0.0'), path);
    assert.match(r.value.headers.get('content-type'), /^text\/html/);
  }
  site.page = '1.0.1'; // a newer page on the site changes nothing for this worker
  assert.equal(await (await b.ask('/')).value.text(), pageOf('1.0.0'));
  assert.deepEqual(b.asked, [], 'the network is not touched');
});

test('everything else is left to the browser', async () => {
  const b = browser('1.0.0', { page: '1.0.0' });
  await b.fire('install');
  for (const path of ['/sw.js', '/manifest.webmanifest', '/design/sketches.html', '/apple-touch-icon.png', '/index.htmlx', '']) assert.equal((await b.ask(path)).answered, false, path);
  assert.equal((await b.ask('/', 'POST')).answered, false);
  assert.equal((await b.fire('fetch', { request: new Request('https://other.example/pickit/') })).answered, false);
});

test('a copy the browser has thrown away is brought again, of this very version', async () => {
  const site = { page: '1.0.0', kept: '0.9.9' }; // the cache of the browser has an older page
  const b = browser('1.0.0', site);
  await b.fire('install');
  b.stores.clear();
  assert.equal(await (await b.ask('/')).value.text(), pageOf('1.0.0'));
  assert.equal(await b.kept(name('1.0.0')), pageOf('1.0.0'));
  // the site has moved on: the newer page is shown, but not kept under this version
  b.stores.clear(); site.page = '1.0.1'; site.kept = null;
  assert.equal(await (await b.ask('/')).value.text(), pageOf('1.0.1'));
  assert.equal(await b.kept(name('1.0.0')), null);
});

test('"about": the worker tells the asking page its version and what is new, from its own page', async () => {
  const b = browser('1.0.1', { page: '1.0.1' });
  await b.fire('install');
  const got = [];
  await b.fire('message', { data: 'about', source: { postMessage: m => got.push(m) } });
  const plain = x => JSON.parse(JSON.stringify(x)); // what crosses from a worker to a page is copied
  assert.deepEqual(plain(got), [{ pickit: '1.0.1', notes: notesOf('1.0.1') }]);
  assert.equal(b.self.skipped, 0, 'asking is not taking over');
  // a page without notes, or no page at all: the version alone
  const old = browser('0.0.9', { page: '0.0.9' });
  await old.fire('install');
  await old.fire('message', { data: 'about', source: { postMessage: m => got.push(m) } });
  old.stores.clear();
  await old.fire('message', { data: 'about', source: { postMessage: m => got.push(m) } });
  assert.deepEqual(plain(got.slice(1)), [{ pickit: '0.0.9', notes: [] }, { pickit: '0.0.9', notes: [] }]);
});

test('the waiting worker takes over when the page says "update", and at nothing else', async () => {
  const b = browser('1.0.0', { page: '1.0.0' });
  b.fire('message', { data: 'hello' });
  b.fire('message', { data: { type: 'update' } });
  assert.equal(b.self.skipped, 0);
  b.fire('message', { data: 'update' });
  assert.equal(b.self.skipped, 1);
});
