// Dictionary packing. In index.html the dictionaries are one DEFLATE-compressed base64 string.
// Format before compression: for each cell a "#id count" line, then count Russian words, then count English ones
// (column-wise and alphabetically sorted: the text compresses noticeably better this way).

// Raw DEFLATE (RFC 1951) decompression. Small and dependency-free, so it works even where
// DecompressionStream is missing (old iOS).
const INF_LBASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const INF_LEXT = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const INF_DBASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const INF_DEXT = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const INF_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

export function inflateRaw(data) {
  let ip = 0, bitbuf = 0, bitcnt = 0, op = 0;
  let out = new Uint8Array(Math.max(1024, data.length * 4));
  const grow = n => {
    if (op + n <= out.length) return;
    const o = new Uint8Array(Math.max(out.length * 2, op + n));
    o.set(out);
    out = o;
  };
  const bits = n => {
    while (bitcnt < n) {
      if (ip >= data.length) throw new Error('inflate: unexpected end');
      bitbuf |= data[ip++] << bitcnt;
      bitcnt += 8;
    }
    const v = bitbuf & ((1 << n) - 1);
    bitbuf >>>= n;
    bitcnt -= n;
    return v;
  };
  // Canonical Huffman code: count of codes per length and symbols in order
  const build = lengths => {
    const counts = new Uint16Array(16), offs = new Uint16Array(16), syms = new Uint16Array(lengths.length);
    for (let i = 0; i < lengths.length; i++) counts[lengths[i]]++;
    counts[0] = 0;
    for (let i = 1; i < 16; i++) offs[i] = offs[i - 1] + counts[i - 1];
    for (let i = 0; i < lengths.length; i++) if (lengths[i]) syms[offs[lengths[i]]++] = i;
    return { counts, syms };
  };
  const decode = h => {
    let code = 0, first = 0, index = 0;
    for (let len = 1; len < 16; len++) {
      code |= bits(1);
      const c = h.counts[len];
      if (code - c < first) return h.syms[index + (code - first)];
      index += c;
      first = (first + c) << 1;
      code <<= 1;
    }
    throw new Error('inflate: bad code');
  };
  let fixed = null;
  let last;
  do {
    last = bits(1);
    const type = bits(2);
    if (type === 0) {
      bitbuf = 0; bitcnt = 0; // align to byte boundary
      if (ip + 4 > data.length) throw new Error('inflate: unexpected end');
      const len = data[ip] | (data[ip + 1] << 8);
      ip += 4;
      if (ip + len > data.length) throw new Error('inflate: unexpected end');
      grow(len);
      out.set(data.subarray(ip, ip + len), op);
      op += len; ip += len;
      continue;
    }
    let lit, dist;
    if (type === 1) {
      if (!fixed) {
        const l = new Uint8Array(288);
        l.fill(8, 0, 144); l.fill(9, 144, 256); l.fill(7, 256, 280); l.fill(8, 280, 288);
        fixed = { lit: build(l), dist: build(new Uint8Array(30).fill(5)) };
      }
      ({ lit, dist } = fixed);
    } else if (type === 2) {
      const nlen = bits(5) + 257, ndist = bits(5) + 1, ncode = bits(4) + 4;
      const cl = new Uint8Array(19);
      for (let i = 0; i < ncode; i++) cl[INF_ORDER[i]] = bits(3);
      const lencode = build(cl);
      const ll = new Uint8Array(nlen + ndist);
      let i = 0;
      while (i < nlen + ndist) {
        const sym = decode(lencode);
        if (sym < 16) { ll[i++] = sym; continue; }
        let len = 0, rep;
        if (sym === 16) { if (!i) throw new Error('inflate: bad repeat'); len = ll[i - 1]; rep = 3 + bits(2); }
        else if (sym === 17) rep = 3 + bits(3);
        else rep = 11 + bits(7);
        if (i + rep > nlen + ndist) throw new Error('inflate: bad lengths');
        while (rep--) ll[i++] = len;
      }
      lit = build(ll.subarray(0, nlen));
      dist = build(ll.subarray(nlen));
    } else throw new Error('inflate: bad block type');
    for (;;) {
      let sym = decode(lit);
      if (sym < 256) { grow(1); out[op++] = sym; continue; }
      if (sym === 256) break;
      sym -= 257;
      if (sym >= 29) throw new Error('inflate: bad length');
      const len = INF_LBASE[sym] + bits(INF_LEXT[sym]);
      const ds = decode(dist);
      if (ds >= 30) throw new Error('inflate: bad distance');
      const d = INF_DBASE[ds] + bits(INF_DEXT[ds]);
      if (d > op) throw new Error('inflate: distance too far');
      grow(len);
      for (let k = 0; k < len; k++, op++) out[op] = out[op - d];
    }
  } while (!last);
  return out.subarray(0, op);
}

export function base64ToBytes(b64) {
  const bin = atob(b64), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// Packed text → { 'theme.age': 'russian\tenglish\n…' }
export function unpackDicts(text) {
  const lines = text.split('\n'), dicts = {};
  let i = 0;
  while (i < lines.length) {
    const m = /^#(\S+) (\d+)$/.exec(lines[i++]);
    if (!m) continue;
    const n = +m[2], ru = lines.slice(i, i + n), en = lines.slice(i + n, i + 2 * n);
    i += 2 * n;
    dicts[m[1]] = ru.map((w, k) => w + '\t' + en[k]).join('\n');
  }
  return dicts;
}

// Inverse operation for the build: { id: [{ ru, en }] } → packed text
export function packDicts(cells) {
  const parts = [];
  for (const id of Object.keys(cells).sort()) {
    const rows = cells[id].slice().sort((a, b) => a.ru.localeCompare(b.ru, 'ru') || a.en.localeCompare(b.en, 'en'));
    parts.push('#' + id + ' ' + rows.length, ...rows.map(r => r.ru), ...rows.map(r => r.en));
  }
  return parts.join('\n');
}
