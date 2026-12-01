// The page as messengers and phones see it: the link preview, the icons, the license. node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tpl = readFileSync(join(root, 'src/template.html'), 'utf8');
const meta = name => (new RegExp(`<meta (?:property|name)="${name}" content="([^"]*)"`).exec(tpl) || [])[1];
// width and height of a PNG, from its header
const pngSize = f => { const b = readFileSync(join(root, f)); assert.equal(b.toString('latin1', 1, 4), 'PNG', f); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };

test('link preview: the tags messengers read, and a picture of the size they say', () => {
  for (const k of ['og:type', 'og:site_name', 'og:title', 'og:description', 'og:url', 'og:image', 'og:image:width', 'og:image:height', 'og:image:alt', 'twitter:card', 'twitter:image', 'description']) {
    assert.ok(meta(k), `${k} is set`);
  }
  assert.equal(meta('twitter:card'), 'summary_large_image');
  assert.equal(meta('og:image'), '/*URL*/og.png', 'an absolute address: the build puts the site in');
  assert.equal(meta('twitter:image'), meta('og:image'));
  assert.deepEqual(pngSize('og.png'), [+meta('og:image:width'), +meta('og:image:height')]);
  assert.deepEqual(pngSize('og.png'), [1200, 630], 'the size every messenger takes');
  assert.ok(statSync(join(root, 'og.png')).size < 300 * 1024, 'small enough for WhatsApp');
});

test('link preview: one language for everybody — no Cyrillic in the picture or its texts', () => {
  const cyr = /[Ѐ-ӿ]/;
  const og = readFileSync(join(root, 'design/brand/og.html'), 'utf8');
  assert.ok(!cyr.test(og.replace(/<style[\s\S]*?<\/style>/, '').replace(/<!--[\s\S]*?-->/g, '')), 'design/brand/og.html');
  for (const k of ['og:title', 'og:description', 'og:image:alt', 'description']) assert.ok(!cyr.test(meta(k)), k);
  assert.equal(meta('og:locale'), 'en_US');
});

test('the built page carries the preview with the address of the site', () => {
  const html = readFileSync(join(root, 'index.html'), 'utf8').slice(0, 4000);
  const img = /<meta property="og:image" content="(https:\/\/[^"]+\/og\.png)"/.exec(html);
  assert.ok(img, 'og:image is an absolute https address');
  assert.ok(html.includes(`<meta property="og:url" content="${img[1].replace('og.png', '')}"`));
  assert.ok(!html.includes('/*URL*/'));
});

test('icons and the license are in place', () => {
  assert.deepEqual(pngSize('apple-touch-icon.png'), [180, 180]);
  assert.ok(tpl.includes('rel="apple-touch-icon"') && tpl.includes('rel="icon"'));
  assert.ok(existsSync(join(root, 'design/brand/icon.svg')));
  assert.match(readFileSync(join(root, 'LICENSE'), 'utf8'), /^MIT License/);
});

test('the installed app: a manifest with icons of the sizes it names, and the page links it', () => {
  assert.ok(tpl.includes('<link rel="manifest" href="manifest.webmanifest">'), 'a relative address: the game may live anywhere');
  const m = JSON.parse(readFileSync(join(root, 'manifest.webmanifest'), 'utf8'));
  assert.equal(m.name, 'PICKIT');
  assert.equal(m.display, 'standalone');
  assert.deepEqual([m.start_url, m.scope], ['./', './'], 'the folder of the game, wherever it is');
  assert.equal(m.background_color, meta('theme-color'));
  assert.deepEqual(m.icons.map(i => i.sizes + (i.purpose ? ' ' + i.purpose : '')), ['192x192', '512x512', '512x512 maskable']);
  for (const i of m.icons) assert.deepEqual(pngSize(i.src), i.sizes.split('x').map(Number), i.src);
});
