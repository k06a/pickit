// The WebAssembly unpacker (src/unpack.c, built into src/unpack.wasm) against the JavaScript one of src/pack.js:
// the same bytes from the same code, whole and in pieces, and the same refusals. The words of the real page go
// through both in test/bundle.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cmModel, cmColumn, cmStart, cmRun, cmWasmUse, cmWasmOn } from '../src/pack.js';
import { WASM_LIMIT, sourceMark, builtMark } from '../tools/wasm.mjs';

const wasm = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'unpack.wasm'));
function rand(seed) { let a = seed >>> 0; return () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; }; }
const column = words => new TextEncoder().encode(words.join('\n') + '\n');
// with the WebAssembly unpacker on, and off again whatever happens
function withWasm(fn) { assert.ok(cmWasmUse(wasm)); try { return fn(); } finally { cmWasmUse(null); } }
// themes of made-up words: the alphabet and the lengths vary, some lines are empty, some repeat the line above
function themes(seed, sizes, base) {
  const r = rand(seed);
  return sizes.map(n => { let last = ''; return Array.from({ length: n }, () => (last = r() < 0.1 ? '' : r() < 0.2 ? last : String.fromCodePoint(...Array.from({ length: 1 + Math.floor(r() * 14) }, () => base + Math.floor(r() * 40))))); });
}

test('src/unpack.wasm is built from the src/unpack.c that is here, and old Chrome takes it', () => {
  assert.deepEqual(builtMark(wasm), sourceMark(), 'src/unpack.c has changed: node tools/wasm.mjs');
  assert.ok(wasm.length <= WASM_LIMIT, `${wasm.length} bytes: Chrome before 115 compiles at most ${WASM_LIMIT} at once`);
  assert.deepEqual(WebAssembly.Module.exports(new WebAssembly.Module(wasm)).map(e => e.name).sort(), ['column', 'memory', 'model', 'run', 'tables']);
});

test('WebAssembly unpacks what JavaScript unpacks: alone, leaning on one language and on two, theme after theme', () => {
  const sizes = [400, 0, 1, 1500, 30];
  const a = themes(1, sizes, 0x430), b = themes(2, sizes, 0x61), c = themes(3, sizes, 0x4E00);
  b[3][7] = 'x'.repeat(5000); c[3][9] = '語'.repeat(3000); // lines far longer than a word
  for (const [own, par] of [[a, []], [b, [a]], [c, [b, a]]]) {
    let m = cmModel(par.length);
    const codes = own.map((w, i) => cmColumn(m, w.length, par.map(p => column(p[i])), column(w), null));
    m = cmModel(par.length);
    const js = own.map((w, i) => cmColumn(m, w.length, par.map(p => column(p[i])), null, codes[i]));
    withWasm(() => {
      const whole = cmModel(par.length), pieces = cmModel(par.length);
      own.forEach((w, i) => {
        const ps = par.map(p => column(p[i]));
        assert.deepEqual(cmColumn(whole, w.length, ps, null, codes[i]), js[i], `theme ${i}, at once`);
        assert.ok(whole.x && !whole.t, 'the model is an instance');
        const job = cmStart(pieces, w.length, ps, null, codes[i]);
        let calls = 1;
        while (!cmRun(job, 7)) calls++;
        assert.equal(calls, Math.max(1, Math.ceil(w.length / 7)));
        assert.deepEqual(job.out, js[i], `theme ${i}, seven lines at a time`);
        assert.deepEqual(Buffer.from(job.out), Buffer.from(w.length ? column(w) : []));
      });
    });
  }
});

test('WebAssembly refuses what JavaScript refuses, and noise is noise for both', () => {
  const en = ['one', 'two', 'three'], code = cmColumn(cmModel(1), 3, [column(en)], column(['uno', 'dos', 'tres']), null);
  withWasm(() => {
    assert.throws(() => cmColumn(cmModel(1), 3, [column(['one'])], null, code), /short column/);
    // packing stays in JavaScript: a new model packs as before, a model that has unpacked here cannot
    assert.deepEqual(cmColumn(cmModel(1), 3, [column(en)], column(['uno', 'dos', 'tres']), null), code);
    const m = cmModel(1);
    assert.equal(new TextDecoder().decode(cmColumn(m, 3, [column(en)], null, code)), 'uno\ndos\ntres\n');
    assert.throws(() => cmStart(m, 3, [column(en)], column(['uno', 'dos', 'tres']), null), /cannot pack/);
  });
  const r = rand(11);
  for (let k = 0; k < 6; k++) {
    const noise = Uint8Array.from({ length: 300 + k * 500 }, () => Math.floor(r() * 256));
    const run = () => { try { return Buffer.from(cmColumn(cmModel(0), 50, [], null, noise)).toString('base64'); } catch (e) { assert.match(e.message, /^cm: /); return e.message; } };
    assert.equal(withWasm(run), run(), `noise ${k}`);
  }
});

test('without WebAssembly, or with a file that is not one, JavaScript unpacks', () => {
  assert.equal(cmWasmUse(Uint8Array.of(1, 2, 3)), false);
  assert.equal(cmWasmOn(), false);
  const code = cmColumn(cmModel(0), 2, [], column(['да', 'нет']), null), m = cmModel(0);
  assert.deepEqual(new TextDecoder().decode(cmColumn(m, 2, [], null, code)), 'да\nнет\n');
  assert.ok(m.t && !m.x);
  const real = globalThis.WebAssembly;
  try { globalThis.WebAssembly = undefined; assert.equal(cmWasmUse(wasm), false); } finally { globalThis.WebAssembly = real; cmWasmUse(null); }
});
