// The unpacking half of the coder of src/pack.js (cmStart and cmRun with nothing to pack) for WebAssembly: the same
// integers bit for bit, two to three times faster than JavaScript. src/pack.js uses it when the browser lets it and
// unpacks by itself when not; packing is always done by src/pack.js. An instance is the model of one language.
// Built by tools/wasm.mjs into src/unpack.wasm, which is kept in the repository: a change here is a change there.
typedef unsigned char u8; typedef unsigned short u16; typedef short i16; typedef unsigned int u32; typedef int i32; typedef long long i64;
#define CM_LINE 4096
#define EXPORT(name) __attribute__((export_name(name)))
extern u8 __heap_base;

// What src/pack.js reads and writes by address: its own tables (cmSquash, cmStretch, cmRate), written once, and where
// the unpacked column is and how long it has grown
static struct { i16 squash[4096], stretch[4096]; i32 rate[16]; u8 *out; u32 op; } io;
static u32 top, base;                 // the end of the memory that is taken; the same once the model is there
static u16 *t; static i32 *w, *w2;    // the model: counters and the two sets of weights
static u32 np, nc, nw, shift;
static u8 *code, *par[2]; static u32 codeLen, parLen[2], n, limit, fresh;
static u32 x1, x2, x, ip, pp[2], pos, prevLen, lo, hi, line; static i32 prev;

// so many bytes more at the end of the memory; 0 when the browser has no more to give
static u32 take(u32 size) {
  if (!top) top = (u32)&__heap_base;
  u32 at = (top + 15) & ~15u, end = at + size, have = __builtin_wasm_memory_size(0) << 16;
  if (end < at || (end > have && __builtin_wasm_memory_grow(0, (end - have + 65535) >> 16) == (u32)-1)) return 0;
  top = end;
  return at;
}
EXPORT("tables") u32 tables(void) { return (u32)&io; }
// The model of a language that leans on so many others, with 2^bits counters: 0 when there is no memory for it.
// Counters and the weights by the byte before start as zeros, and so does new memory.
EXPORT("model") u32 model(u32 parents, u32 bits) {
  np = parents; nc = np ? 6 + 4 * np : 7; nw = nc + 1; shift = 36 - bits;
  u32 n1 = 4 * 16 * 256 * nw;
  t = (u16 *)take(2u << bits); w = (i32 *)take(n1 * 4); w2 = (i32 *)take(256 * 8 * nw * 4);
  if (!t || !w || !w2) return 0;
  for (u32 i = 0; i < n1; i++) w[i] = 1 << 14;
  base = top;
  return 1;
}
// A new column of so many lines: returns where to put its code and, right after it, the same column of the
// languages it leans on (0: no memory). The column before it is forgotten.
EXPORT("column") u32 column(u32 lines, u32 cl, u32 l0, u32 l1) {
  top = base;
  u32 at = take(cl + l0 + l1 + 1);
  if (!at) return 0;
  n = lines; code = (u8 *)at; codeLen = cl; par[0] = code + cl; parLen[0] = l0; par[1] = par[0] + l0; parLen[1] = l1;
  limit = CM_LINE * n + 65536;
  io.out = (u8 *)take(0); io.op = 0; // the last thing taken: it grows as it goes
  x1 = 0; x2 = 0xffffffff; x = 0; ip = 0; pp[0] = pp[1] = 0; pos = 0; prev = -1; prevLen = 1; lo = 10; hi = 0; line = 0; fresh = 1;
  return at;
}
static u32 hash(u32 a, u32 b) { return ((a * 0x2F0B3A55u + b + 0x1234567u) * 0x9E3779B1u) ^ (a >> 15); }
static u32 next(void) { return ip < codeLen ? code[ip++] : 0; }

// So many lines more. 1: the column is finished, 0: not yet, -1: a leaned-on column is too short, -2: the column is
// damaged (it never ends its lines), -3: no memory.
EXPORT("run") i32 run(u32 lines) {
  u32 h[14], bs[14]; i32 st[14];
  u32 pl[2] = {0, 0}, ptr[2] = {0, 0}, ml[2] = {0, 0};
  u32 end = lines < n - line ? line + lines : n, op = io.op;
  u8 *own = io.out;
  if (fresh) { fresh = 0; for (int k = 0; k < 4; k++) x = x << 8 | next(); }
  for (; line < end; line++) {
    for (u32 q = 0; q < np; q++) {
      u32 e = pp[q]; const u8 *p = par[q];
      while (e < parLen[q] && p[e] != 10) e++;
      if (e >= parLen[q]) return -1;
      pl[q] = e - pp[q] + 1; ptr[q] = ml[q] = 0;
    }
    u32 start = pos, wh = 0, same = 1, b;
    do {
      u32 i = pos - start, c1 = lo & 255;
      h[0] = hash(1, c1);
      h[1] = hash(2, lo & 0xffff);
      h[2] = hash(3, lo & 0xffffff);
      h[3] = hash(4, lo);
      h[4] = hash(hash(6, lo), hi & 0xffff);
      h[5] = hash(77, wh);
      if (!np) h[6] = hash(6, (same ? (prev < 0 ? (i ? 0 : 10) : i < prevLen ? own[prev + i] : 0) : 0) | same << 8 | (i < 3 ? i : 3) << 9 | c1 << 12);
      for (u32 q = 0, k = 6; q < np; q++) {
        const u8 *p = par[q] + pp[q]; u32 len = pl[q], at = ptr[q], mq = ml[q];
        u32 e = at < len ? p[at] : 0, e2 = at + 1 < len ? p[at + 1] : 0;
        h[k++] = hash(10 + q, e | (mq < 7 ? mq : 7) << 8 | c1 << 16);
        h[k++] = hash(20 + q, (i < len ? p[i] : 0) | (i + 1 < len ? p[i + 1] : 0) << 8 | c1 << 16);
        h[k++] = hash(30 + q, e | e2 << 8 | (mq < 3 ? mq : 3) << 16 | (i ? 0 : len) << 20);
        h[k++] = hash(hash(50 + q, e | e2 << 8 | (lo & 0xffff) << 16), at > 0 && at <= len ? p[at - 1] : 0);
      }
      u32 sel = ((i < 3 ? i : 3) * 4 + (np ? (ml[0] < 3 ? ml[0] : 3) : 0)) << 8;
      u32 c0 = 1;
      for (u32 half = 0; half < 2; half++) {
        for (u32 k = 0; k < nc; k++) {
          u32 v = half ? h[k] + c0 * 0x3D4D51CBu : h[k];
          v = (v ^ v >> 15) * 0x2C1B3C6Du; v = (v ^ v >> 12) * 0x297A2D39u; v ^= v >> 15;
          u32 at = (v >> shift) << 4, check = v & 0xffff;
          if (t[at] != check) {
            u32 alt = at ^ 16;
            if (t[alt] == check) at = alt;
            else { if ((t[at + 1] & 15) > (t[alt + 1] & 15)) at = alt; t[at] = check; for (u32 j = 1; j < 16; j++) t[at + j] = 0; }
          }
          bs[k] = at;
        }
        for (u32 bit = 4, node = 1; bit-- > 0;) {
          i32 *wa = w + ((sel + c0) * 4 + ((t[bs[4] + node] & 15) ? 1 : 0) + ((t[bs[5] + node] & 15) ? 2 : 0)) * nw;
          i32 *wd = w2 + ((lo & 255) << 3 | half << 2 | bit) * nw;
          i64 dot = ((i64)wa[nc] + wd[nc]) * 256;
          for (u32 k = 0; k < nc; k++) { i32 s = st[k] = io.stretch[(t[bs[k] + node] ^ 0x8000) >> 4]; dot += ((i64)wa[k] + wd[k]) * s; }
          i32 p = io.squash[(dot >= 134152192 ? 2047 : dot <= -134152192 ? -2047 : (i32)dot >> 16) + 2048];
          u32 mid = x1 + ((x2 - x1) >> 12) * (u32)p;
          u32 y = x <= mid;
          if (y) x2 = mid; else x1 = mid + 1;
          while (!((x1 ^ x2) & 0xff000000)) { x = x << 8 | next(); x1 <<= 8; x2 = x2 << 8 | 255; }
          i32 err = ((i32)(y << 12) - p) * 24, to = y ? 4095 : 0, de = (err + 128) >> 8;
          for (u32 k = 0; k < nc; k++) {
            u32 dw = (u32)((st[k] * err + 0x8000) >> 16);
            wa[k] = (i32)((u32)wa[k] + dw); wd[k] = (i32)((u32)wd[k] + dw);
            u16 *c = t + bs[k] + node; i32 v = *c ^ 0x8000, cnt = v & 15, pr = v >> 4;
            *c = (u16)(((pr + (((to - pr) * io.rate[cnt] + 0x8000) >> 16)) << 4 | (cnt < 15 ? cnt + 1 : 15)) ^ 0x8000);
          }
          wa[nc] = (i32)((u32)wa[nc] + (u32)de); wd[nc] = (i32)((u32)wd[nc] + (u32)de);
          c0 = c0 << 1 | y; node = node << 1 | y;
        }
      }
      b = c0 & 255;
      if (op > limit) return -2;
      if ((u32)(own + op) >= top && !take(65536)) return -3;
      own[op++] = (u8)b;
      for (u32 q = 0; q < np; q++) {
        const u8 *p = par[q] + pp[q]; u32 len = pl[q], at = ptr[q];
        if (at < len && p[at] == b) { ptr[q] = at + 1; ml[q]++; }
        else {
          ml[q] = 0;
          u32 k = at + 1;
          while (k < len && k <= at + 3 && p[k] != b) k++;
          ptr[q] = k < len && k <= at + 3 ? k + 1 : at + 1;
        }
      }
      if (same && (prev < 0 ? (i ? 0 : 10) : i < prevLen ? own[prev + i] : 0) != b) same = 0;
      hi = hi << 8 | lo >> 24; lo = lo << 8 | b; wh = hash(wh, b);
      pos++;
    } while (b != 10);
    prev = (i32)start; prevLen = pos - start;
    for (u32 q = 0; q < np; q++) pp[q] += pl[q];
    io.op = op;
  }
  return end < n ? 0 : 1;
}
