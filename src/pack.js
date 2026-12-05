// Unpacking of the data blocks of index.html: base64 → the columns of a block → text. One coder for the words of the
// dictionaries and for the texts of the UI, written here in full: it depends on nothing the browser offers.

export function base64ToBytes(b64) {
  const bin = atob(b64), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// ---------- dictionary columns: a context-mixing coder ----------
// The words of one language in one theme (a column: n lines, each ending with "\n") are coded bit by bit with an
// arithmetic coder. The chance of every bit is mixed from a dozen predictions, each made by a counter that is found
// by a context: the letters before (1 to 6 bytes), the whole word so far, the line above (Russian is sorted), and
// the same word in one or two related languages that are unpacked first (Ukrainian leans on Russian, Portuguese on
// Spanish, Marathi on Hindi). A language keeps its model from theme to theme, so its columns are unpacked in the
// order of the page. About 40% smaller than DEFLATE on these lists; integers only, so every browser predicts the
// same bits as the build did.
const CM_BITS = 22; // counters of a language model: 2^22 of 16 bits, 8 MB, alive only while the language is unpacked
const CM_UI_BITS = 20; // the texts of the UI are short: 2 MB is enough
const CM_LINE = 4096; // a column is never longer than this a line (and 64 KB more): what is longer is not words
const cmSquash = new Int16Array(4096), cmStretch = new Int16Array(4096), cmRate = new Int32Array(16);
{
  // squash(x) = 4096 / (1 + e^(-x / 256)) from a table, stretch is its inverse: no floating point
  const q = [1, 2, 3, 6, 10, 16, 27, 45, 73, 120, 194, 310, 488, 747, 1101, 1546, 2047, 2549, 2994, 3348, 3607, 3785, 3901, 3975, 4024, 4050, 4068, 4079, 4085, 4089, 4092, 4093, 4094];
  for (let i = 1; i < 4096; i++) { const d = i - 2048, k = (d >> 7) + 16, f = d & 127; cmSquash[i] = (q[k] * (128 - f) + q[k + 1] * f + 64) >> 7; }
  for (let x = -2047, at = 0; x <= 2047; x++) { const v = cmSquash[x + 2048]; while (at <= v) cmStretch[at++] = x; if (x === 2047) while (at < 4096) cmStretch[at++] = 2047; }
  for (let i = 0; i < 16; i++) cmRate[i] = Math.floor(131072 / (2 * i + 3)); // a counter moves by 1/(n + 1.5): fast while it is new
}
const cmHash = (a, b) => Math.imul(Math.imul(a, 0x2F0B3A55) + b + 0x1234567 | 0, 0x9E3779B1) ^ (a >>> 15);

// A model of a language that leans on np other languages (0 to 2). Two sets of mixing weights are added up: one
// chosen by the place in the word, by how far the leaned-on word has been followed, by the bits of the byte so far
// and by whether the longest contexts have been seen before; the other by the byte before.
// The model takes its memory with its first column: that column decides who unpacks, WebAssembly or this file.
export function cmModel(np, bits = CM_BITS) {
  return { n: np ? 6 + 4 * np : 7, np, bits, shift: 36 - bits, x: null, t: null };
}

// ---------- the same unpacking by WebAssembly ----------
// src/unpack.c (built into src/unpack.wasm, which the page carries) does what cmRun does when it unpacks, with the
// same integers, two to three times faster. cmWasmUse takes the file once; after that a model that starts by
// unpacking is an instance of it (8 MB of its own memory, as here). Wherever the browser refuses (no WebAssembly,
// no memory), the model unpacks in JavaScript as before. Packing is always done here.
let cmWasm = null;
export function cmWasmUse(bytes) {
  cmWasm = null;
  try { if (bytes) cmWasm = new WebAssembly.Module(bytes); } catch (e) { /* JavaScript unpacks */ }
  return !!cmWasm;
}
export const cmWasmOn = () => !!cmWasm;
function cmWasmModel(np, bits) {
  try {
    const x = new WebAssembly.Instance(cmWasm, {}).exports, at = x.tables(), buf = x.memory.buffer;
    new Int16Array(buf, at, 4096).set(cmSquash);
    new Int16Array(buf, at + 8192, 4096).set(cmStretch);
    new Int32Array(buf, at + 16384, 16).set(cmRate);
    return x.model(np, bits) ? { x, io: at + 16448 } : null;
  } catch (e) { return null; }
}

// Codes one column of n lines with the model m. par: the same column of the languages it leans on (bytes).
// Packing: own is the column, the code is returned. Unpacking: own is null, code is the code, the column is returned.
export function cmColumn(m, n, par, own, code) {
  const job = cmStart(m, n, par, own, code);
  cmRun(job, n);
  return job.out;
}
// The same in pieces, so that a long column does not hold the page: cmStart, then cmRun(job, lines) codes that many
// lines more and says whether the column is finished; the result is job.out.
export function cmStart(m, n, par, own, code) {
  const dec = !own;
  if (!dec && own.length > CM_LINE * n + 65536) throw new Error('cm: a column too long');
  if (!m.x && !m.t) {
    if (dec && cmWasm && !m.js) m.x = cmWasmModel(m.np, m.bits);
    if (!m.x) Object.assign(m, { t: new Uint16Array(1 << m.bits), w: new Int32Array(4 * 16 * 256 * (m.n + 1)).fill(1 << 14), w2: new Int32Array(256 * 8 * (m.n + 1)), h: new Int32Array(m.n), st: new Int32Array(m.n + 1), bs: new Int32Array(m.n) });
  }
  if (m.x) {
    if (!dec) throw new Error('cm: a model that unpacks cannot pack');
    // the code and the leaned-on columns go into the memory of the instance, one after another
    const { x } = m.x, all = [code, ...par.slice(0, m.np)], at = x.column(n, code.length, m.np > 0 ? par[0].length : 0, m.np > 1 ? par[1].length : 0);
    if (!at) throw new Error('cm: no memory');
    const mem = new Uint8Array(x.memory.buffer);
    let to = at;
    for (const b of all) { mem.set(b, to); to += b.length; }
    return { m, n, dec, out: null };
  }
  const job = { m, n, par, own, code, dec, out: dec ? new Uint8Array(n * 24 + 64) : [], op: 0, x1: 0, x2: 0xffffffff, x: 0, ip: 0, pp: [0, 0], pos: 0, prev: -1, prevLen: 1, lo: 10, hi: 0, line: 0 };
  if (dec) for (let k = 0; k < 4; k++) job.x = ((job.x << 8) | (job.ip < code.length ? code[job.ip++] : 0)) >>> 0;
  return job;
}
export function cmRun(job, lines) {
  if (job.m.x) {
    const { x, io } = job.m.x, r = x.run(Math.min(lines, job.n));
    if (r < 0) throw new Error(r === -1 ? 'cm: a short column' : r === -2 ? 'cm: a damaged column' : 'cm: no memory');
    if (!r) return false;
    const [at, size] = new Uint32Array(x.memory.buffer, io, 2);
    job.out = new Uint8Array(x.memory.buffer, at, size).slice();
    return true;
  }
  const { m, n, par, code, dec, pp } = job, { t, w, w2, h, st, bs, np, shift } = m, nc = m.n, nw = nc + 1;
  let { out, op, x1, x2, x, ip, pos, prev, prevLen, lo, hi } = job; // lo: the last four bytes, hi: the four before them
  let own = dec ? out : job.own;
  const pl = [0, 0], ptr = [0, 0], ml = [0, 0], end = Math.min(n, job.line + lines);
  for (let line = job.line; line < end; line++) {
    for (let q = 0; q < np; q++) {
      let e = pp[q]; const p = par[q];
      while (e < p.length && p[e] !== 10) e++;
      if (e >= p.length) throw new Error('cm: a short column');
      pl[q] = e - pp[q] + 1; ptr[q] = ml[q] = 0;
    }
    const start = pos;
    let wh = 0, same = 1, b;
    do {
      const i = pos - start, c1 = lo & 255;
      h[0] = cmHash(1, c1);
      h[1] = cmHash(2, lo & 0xffff);
      h[2] = cmHash(3, lo & 0xffffff);
      h[3] = cmHash(4, lo);
      h[4] = cmHash(cmHash(6, lo), hi & 0xffff);
      h[5] = cmHash(77, wh);
      // nothing to lean on: the line above, as far as this line repeats it (the Russian words are sorted)
      if (!np) h[6] = cmHash(6, (same ? (prev < 0 ? (i ? 0 : 10) : i < prevLen ? own[prev + i] : 0) : 0) | same << 8 | (i < 3 ? i : 3) << 9 | c1 << 12);
      for (let q = 0, k = 6; q < np; q++) {
        const p = par[q], a = pp[q], len = pl[q], at = ptr[q], mq = ml[q];
        const e = at < len ? p[a + at] : 0, e2 = at + 1 < len ? p[a + at + 1] : 0;
        h[k++] = cmHash(10 + q, e | (mq < 7 ? mq : 7) << 8 | c1 << 16);
        h[k++] = cmHash(20 + q, (i < len ? p[a + i] : 0) | (i + 1 < len ? p[a + i + 1] : 0) << 8 | c1 << 16);
        h[k++] = cmHash(30 + q, e | e2 << 8 | (mq < 3 ? mq : 3) << 16 | (i ? 0 : len) << 20);
        h[k++] = cmHash(cmHash(50 + q, e | e2 << 8 | (lo & 0xffff) << 16), at > 0 && at <= len ? p[a + at - 1] : 0);
      }
      const sel = ((i < 3 ? i : 3) * 4 + (np ? (ml[0] < 3 ? ml[0] : 3) : 0)) << 8;
      // ---- one byte, the high half and then the low half: a context finds its 15 counters twice a byte ----
      let c0 = 1;
      for (let half = 0; half < 2; half++) {
        for (let k = 0; k < nc; k++) {
          let v = half ? h[k] + Math.imul(c0, 0x3D4D51CB) | 0 : h[k];
          v = Math.imul(v ^ v >>> 15, 0x2C1B3C6D); v = Math.imul(v ^ v >>> 12, 0x297A2D39); v ^= v >>> 15;
          let at = (v >>> shift) << 4;
          const check = v & 0xffff;
          if (t[at] !== check) {
            // not here: the place next door, or else start anew in the one of the two that has seen less
            const alt = at ^ 16;
            if (t[alt] === check) at = alt;
            else { if ((t[at + 1] & 15) > (t[alt + 1] & 15)) at = alt; t[at] = check; t.fill(0, at + 1, at + 16); }
          }
          bs[k] = at;
        }
        for (let bit = 3, node = 1; bit >= 0; bit--) {
          const wb = ((sel + c0) * 4 + ((t[bs[4] + node] & 15) ? 1 : 0) + ((t[bs[5] + node] & 15) ? 2 : 0)) * nw;
          const wc = ((lo & 255) << 3 | half << 2 | bit) * nw; let dot = (w[wb + nc] + w2[wc + nc]) * 256;
          for (let k = 0; k < nc; k++) { const s = st[k] = cmStretch[(t[bs[k] + node] ^ 0x8000) >> 4]; dot += (w[wb + k] + w2[wc + k]) * s; }
          const p = cmSquash[(dot >= 134152192 ? 2047 : dot <= -134152192 ? -2047 : dot >> 16) + 2048]; // a one: p of 4096
          const mid = x1 + ((x2 - x1) >>> 12) * p;
          const y = dec ? (x <= mid ? 1 : 0) : own[pos] >> (half ? bit : bit + 4) & 1;
          if (y) x2 = mid; else x1 = mid + 1;
          while (((x1 ^ x2) & 0xff000000) === 0) {
            if (dec) x = ((x << 8) | (ip < code.length ? code[ip++] : 0)) >>> 0; else out.push(x2 >>> 24);
            x1 = (x1 << 8) >>> 0; x2 = ((x2 << 8) | 255) >>> 0;
          }
          const err = ((y << 12) - p) * 24;
          for (let k = 0; k < nc; k++) {
            const dw = (st[k] * err + 0x8000) >> 16; w[wb + k] += dw; w2[wc + k] += dw;
            const j = bs[k] + node, v = t[j] ^ 0x8000, cnt = v & 15, pr = v >> 4;
            t[j] = ((pr + (((y ? 4095 : 0) - pr) * cmRate[cnt] + 0x8000 >> 16)) << 4 | (cnt < 15 ? cnt + 1 : 15)) ^ 0x8000;
          }
          w[wb + nc] += (err + 128) >> 8; w2[wc + nc] += (err + 128) >> 8;
          c0 = c0 << 1 | y; node = node << 1 | y;
        }
      }
      b = c0 & 255;
      if (dec) {
        if (op > CM_LINE * n + 65536) throw new Error('cm: a damaged column'); // noise never ends its lines
        if (op >= out.length) { const o = new Uint8Array(out.length * 2); o.set(out); own = out = o; }
        out[op++] = b;
      }
      // where the word of a leaned-on language goes on: its next byte if this one was the same, else look a little ahead
      for (let q = 0; q < np; q++) {
        const p = par[q], a = pp[q], len = pl[q], at = ptr[q];
        if (at < len && p[a + at] === b) { ptr[q] = at + 1; ml[q]++; }
        else {
          ml[q] = 0;
          let k = at + 1;
          while (k < len && k <= at + 3 && p[a + k] !== b) k++;
          ptr[q] = k < len && k <= at + 3 ? k + 1 : at + 1;
        }
      }
      if (same && (prev < 0 ? (i ? 0 : 10) : i < prevLen ? own[prev + i] : 0) !== b) same = 0;
      hi = hi << 8 | lo >>> 24; lo = lo << 8 | b; wh = cmHash(wh, b);
      pos++;
    } while (b !== 10);
    prev = start; prevLen = pos - start;
    for (let q = 0; q < np; q++) pp[q] += pl[q];
  }
  Object.assign(job, { out, op, x1, x2, x, ip, pos, prev, prevLen, lo, hi, line: end });
  if (end < n) return false;
  if (dec) job.out = out.subarray(0, op);
  else { out.push((x1 >>> 24) + 1); job.out = Uint8Array.from(out); } // any number between the two ends: the bytes after it read as zeros
  return true;
}

// A dictionary block: the columns of a theme, language by language, each coded on its own, so only the languages
// that are played get unpacked. The lengths of the codes first (7 bits a byte, the last byte below 128), then the codes.
export function cmJoin(codes) {
  const head = [];
  for (const c of codes) { let n = c.length; while (n > 127) { head.push(n & 127 | 128); n >>>= 7; } head.push(n); }
  const out = new Uint8Array(head.length + codes.reduce((s, c) => s + c.length, 0));
  out.set(head);
  let at = head.length;
  for (const c of codes) { out.set(c, at); at += c.length; }
  return out;
}
export function cmSplit(block, count) {
  const lens = [];
  let at = 0;
  for (let i = 0; i < count; i++) {
    let n = 0, sh = 0, b;
    do { if (at >= block.length || sh > 21) throw new Error('cm: a damaged block'); b = block[at++]; n |= (b & 127) << sh; sh += 7; } while (b > 127);
    lens.push(n);
  }
  if (at + lens.reduce((s, n) => s + n, 0) !== block.length) throw new Error('cm: a damaged block');
  return lens.map(n => block.subarray(at, at += n));
}

// The rarity of the words of a theme: one more column of its block, after the languages. A line per word, as in a
// language, and one letter a line: "a" for the most common band of words, "b" for the next one and so on. It is
// coded on its own, with a small model that goes from theme to theme in the order of the page.
export const rareModel = () => cmModel(0, CM_UI_BITS);
export function rareColumn(levels) {
  const out = new Uint8Array(levels.length * 2);
  for (let i = 0; i < levels.length; i++) { out[2 * i] = 97 + levels[i]; out[2 * i + 1] = 10; }
  return out;
}
// the bands of the n words of a theme out of its unpacked column; count: how many bands there are
export function rareLevels(col, n, count) {
  if (col.length !== 2 * n) throw new Error('cm: a damaged column');
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const v = col[2 * i] - 97;
    if (v < 0 || v >= count || col[2 * i + 1] !== 10) throw new Error('cm: a damaged column');
    out[i] = v;
  }
  return out;
}

// The texts of the UI: a column per language, a line per key (the value as JSON, an empty line where a language
// has no such key), every language but English leaning on English. A language is unpacked when it is first asked
// for, so the page starts with one or two of them and not with all.
export function uiPack(texts, langs, keys) {
  const col = l => new TextEncoder().encode(keys.map(k => (texts[l][k] === undefined ? '' : JSON.stringify(texts[l][k]))).join('\n') + '\n');
  return langs.map(l => cmColumn(cmModel(l === 'en' ? 0 : 1, CM_UI_BITS), keys.length, l === 'en' ? [] : [col('en')], col(l), null));
}
export function uiTexts(codes, langs, keys) {
  const cols = {}, out = {};
  const col = l => cols[l] || (cols[l] = cmColumn(cmModel(l === 'en' ? 0 : 1, CM_UI_BITS), keys.length, l === 'en' ? [] : [col('en')], null, codes[langs.indexOf(l)]));
  for (const l of langs) {
    Object.defineProperty(out, l, { enumerable: true, configurable: true, get() {
      const lines = new TextDecoder().decode(col(l)).split('\n'), v = {};
      keys.forEach((k, i) => { if (lines[i]) v[k] = JSON.parse(lines[i]); });
      Object.defineProperty(out, l, { enumerable: true, value: v });
      return v;
    } });
  }
  return out;
}
