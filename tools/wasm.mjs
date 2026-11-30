#!/usr/bin/env node
// Builds src/unpack.wasm, the WebAssembly unpacker of the data blocks, from src/unpack.c. Needs clang and wasm-ld
// (LLVM 18 was used); the result is kept in the repository, so nothing else needs them: tools/build.mjs puts the
// file into the page as it is. Run after every change of src/unpack.c: node tools/wasm.mjs
// The file ends with a section "src" that holds the first bytes of the SHA-256 of the source it was built from:
// test/wasm.test.mjs fails when the two have parted.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const src = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
export const WASM_LIMIT = 4096; // Chrome before 115 compiles nothing larger on the main thread without a promise
export const sourceMark = () => createHash('sha256').update(readFileSync(join(src, 'unpack.c'))).digest().subarray(0, 8);
// the mark a built file carries: its last section, when that is "src"
export function builtMark(wasm) {
  const at = wasm.length - 14;
  return at > 8 && wasm.subarray(at, at + 6).equals(Buffer.from([0, 12, 3, 0x73, 0x72, 0x63])) ? wasm.subarray(at + 6) : null;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = join(src, 'unpack.wasm');
  // small before fast: no unrolled loops and no inlining keep it under WASM_LIMIT at a tenth of the speed
  execFileSync('clang', ['--target=wasm32', '-O2', '-fno-unroll-loops', '-fno-inline', '-nostdlib', '-fno-builtin',
    '-Wl,--no-entry', '-Wl,--strip-all', '-Wl,-z,stack-size=4096', '-Wl,--initial-memory=131072', '-o', out, join(src, 'unpack.c')], { stdio: 'inherit' });
  const wasm = Buffer.concat([readFileSync(out), Buffer.from([0, 12, 3, 0x73, 0x72, 0x63]), sourceMark()]);
  writeFileSync(out, wasm);
  console.log(`src/unpack.wasm: ${wasm.length} bytes${wasm.length > WASM_LIMIT ? ` — over ${WASM_LIMIT}: old Chrome will not take it` : ''}`);
  if (wasm.length > WASM_LIMIT) process.exit(1);
}
