// The game without a network. The game is one page, and this worker keeps a copy of it: the page then opens from the
// copy, with or without a network, and a new version is brought in the background while the old one is played.
// tools/build.mjs writes this file next to index.html as sw.js, with the version of the page in it: a release
// changes these bytes, which is how a browser learns that there is a new version. (A worker has to be a file of its
// own: a browser does not take one from inside a page.)
//
// The life of a version:
//   install    the page of exactly this version is downloaded and put away. Only then is the worker "installed": the
//              open game learns about it at that moment and shows its "update" button, never earlier
//   waiting    the game that is open goes on with the old page, as long as it likes; it may ask what is new
//   activate   the button was pressed (the message "update"), or every window of the old version was closed: the
//              copies of other versions are thrown away, and the page opens from the new one
const VERSION = '/*VERSION*/';
const HOME = new URL('./', self.location).href; // the address of the game: the folder this file lies in
const MINE = 'pickit ' + new URL(HOME).pathname + ' '; // copies of the game at this address, whatever the version
const CACHE = MINE + VERSION;
const MARK = '<meta name="version" content="' + VERSION + '">';

// The page of this version. First as the browser has it: on a first visit it has just been loaded, and is not
// downloaded a second time. Then straight from the server, past every cache on the way. A page of another version
// (the site may still be handing out the old one for a few minutes after a release) or half a page is not taken:
// the installation fails and the browser tries again the next time it looks for an update.
async function page() {
  const tries = [new Request(HOME), new Request(HOME + '?v=' + encodeURIComponent(VERSION), { cache: 'no-store' })];
  for (const req of tries) {
    try {
      const res = await fetch(req);
      if (!res.ok) continue;
      const text = await res.text();
      if (text.includes(MARK) && /<\/html>\s*$/.test(text)) return text;
    } catch (e) { /* no network, or it broke off: the next try */ }
  }
  throw new Error('PICKIT ' + VERSION + ' is not on the site yet');
}
const copy = text => new Response(text, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });

self.addEventListener('install', e => e.waitUntil(page().then(text => caches.open(CACHE).then(c => c.put(HOME, copy(text))))));

self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const name of await caches.keys()) if (name.startsWith(MINE) && name !== CACHE) await caches.delete(name);
  await self.clients.claim(); // a game opened before the very first installation is looked after from now on too
})()));

// What the page of an older version asks the worker of a newer one, while that one waits:
//   "about"   which version are you, and what is new in it? The answer goes back to the asking page as
//             { pickit: version, notes: […] }, the notes as this worker's own page carries them (the block
//             <script type="application/json" id="notes">, written by tools/build.mjs); none, if there are none
//   "update"  take over now: the button was pressed
// Old pages are in the wild for as long as they like, so these two words and the shape of the answer stay.
async function notes() {
  try {
    const hit = await (await caches.open(CACHE)).match(HOME);
    return JSON.parse(/<script type="application\/json" id="notes">([^<]*)<\/script>/.exec(await hit.text())[1]);
  } catch (e) { return []; }
}
self.addEventListener('message', e => {
  if (e.data === 'update') self.skipWaiting();
  else if (e.data === 'about' && e.source) e.waitUntil(notes().then(list => e.source.postMessage({ pickit: VERSION, notes: list })));
});

// Only the page itself is answered, under its two names and with any "?…" after them: from the copy at once. Should
// the browser have thrown the copy away, the page of this version is brought and put away again; and when there is
// none to be had, the network answers as if there were no worker.
self.addEventListener('fetch', e => {
  const req = e.request, at = req.url.split(/[?#]/)[0];
  if (req.method !== 'GET' || (at !== HOME && at !== HOME + 'index.html')) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(HOME);
    if (hit) return hit;
    let text;
    try { text = await page(); } catch (err) { return fetch(req); }
    cache.put(HOME, copy(text)).catch(() => { });
    return copy(text);
  })());
});
