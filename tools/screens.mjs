#!/usr/bin/env node
// Screenshots of the game for the README: the demo screens of the built index.html in headless Chrome,
// 390×780 points at 2×, then squeezed: a 256-colour palette (ffmpeg) and Zopfli (zopflipng), when installed.
// Usage: node tools/screens.mjs [path to Chrome]     → design/screens/<name>.png, og.png (the link preview)
// and design/brand/icon-*.png (the icons of the installed app)
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, statSync, renameSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(root, 'design', 'screens');
const SHOTS = ['start', 'players', 'dicts', 'settings', 'handoff', 'main', 'summary', 'results', 'ratings', 'rules'];
const CHROME = process.argv[2] || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9300 + Math.floor(Math.random() * 600);
const profile = mkdtempSync(join(tmpdir(), 'pickit-shots-'));
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run', '--allow-file-access-from-files', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const has = cmd => { try { execFileSync('which', [cmd], { stdio: 'ignore' }); return true; } catch (e) { return false; } };

let ws, seq = 0;
const pending = new Map();
const send = (method, params = {}) => { const id = ++seq; ws.send(JSON.stringify({ id, method, params })); return new Promise((res, rej) => pending.set(id, { res, rej })); };
try {
  for (let i = 0; i < 100 && !ws; i++) {
    try { const page = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find(t => t.type === 'page'); if (page) ws = new WebSocket(page.webSocketDebuggerUrl); } catch (e) { }
    if (!ws) await sleep(100);
  }
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); } };
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 2, mobile: true });
  mkdirSync(OUT, { recursive: true });
  const quant = has('ffmpeg'), zopfli = has('zopflipng');
  const squeeze = (f, tmp) => {
    const raw = statSync(f).size;
    if (quant) { // flat colours and a few emoji: 256 colours without dithering look the same
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', f, '-vf', 'split[a][b];[a]palettegen=max_colors=256:stats_mode=full[p];[b][p]paletteuse=dither=none', tmp]);
      renameSync(tmp, f);
    }
    if (zopfli) { execFileSync('zopflipng', ['-y', '-m', f, tmp], { stdio: 'ignore' }); if (existsSync(tmp)) renameSync(tmp, f); }
    console.log(`${f.slice(root.length + 1)}  ${raw} → ${statSync(f).size} bytes`);
  };
  for (const name of SHOTS) {
    await send('Page.navigate', { url: `file://${join(root, 'index.html')}?shot=${name}#demo=${name}&lang=en` });
    await sleep(900);
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    const f = join(OUT, name + '.png');
    writeFileSync(f, Buffer.from(data, 'base64'));
    squeeze(f, join(profile, name + '.png'));
  }
  // the link preview for messengers: design/brand/og.html, 1200×630, no words but English
  await send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 630, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `file://${join(root, 'design', 'brand', 'og.html')}` });
  await sleep(900);
  writeFileSync(join(root, 'og.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  squeeze(join(root, 'og.png'), join(profile, 'og.png'));
  // the icons of the installed app (manifest.webmanifest): design/brand/icon.svg as it is, with clear corners, and
  // icon-maskable.svg, the same drawing in the safe middle of a full square, which a phone cuts to its own shape
  await send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
  for (const [svg, size, name] of [['icon', 192, 'icon-192'], ['icon', 512, 'icon-512'], ['icon-maskable', 512, 'icon-maskable-512']]) {
    await send('Emulation.setDeviceMetricsOverride', { width: size, height: size, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: `file://${join(root, 'design', 'brand', svg + '.svg')}` });
    await sleep(500);
    const f = join(root, 'design', 'brand', name + '.png');
    writeFileSync(f, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    console.log(`${f.slice(root.length + 1)}  ${statSync(f).size} bytes`); // as they are: a palette would notch the round corners
  }
} finally {
  if (chrome.exitCode === null) { const dead = new Promise(r => chrome.once('exit', r)); chrome.kill(); await Promise.race([dead, sleep(2000)]); }
  await sleep(150);
  rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}
