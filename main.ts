// Fastest Top-10 Word Frequency Sprint in Node.
// One pass over the input bytes. Words are lowercase a-z; every other byte
// in the input is whitespace (space/tab/LF/CR, all < 'a'), so a byte >= 97
// is a letter and a byte < 97 is a separator.
//   len 1-3   : direct-indexed Int32Array by base-27 code (digits 1-26)
//   len 4-11  : open-addressing table keyed by the exact base-27 code
//               (27^11 - 1 < 2^53, so the code is an exact integer and
//               distinct words never share a code: identity, not a hash)
//   len >= 12 : open-addressing table keyed by (hash, length) with a full
//               byte-for-byte comparison against the stored occurrence
//               before any count is merged, so hash collisions (including
//               the engineered ones) cannot merge different words.
const fs = require('fs');

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const inName = fs.readdirSync(inDir)[0];
const buf = fs.readFileSync(inDir + '/' + inName);
const n = buf.length;

const small = new Int32Array(19683); // codes 1..27^3-1
let cap = 0, mask = 0, keys = null, counts = null, starts = null, lens = null;
const occupied = [];
let lcap = 0, lmask = 0, lhash = null, lcount = null, lstart = null, llen = null;
const locc = [];

function growMain() {
  const ncap = cap * 2, nmask = ncap - 1;
  const nkeys = new Float64Array(ncap), ncounts = new Int32Array(ncap);
  const nstarts = new Int32Array(ncap), nlens = new Uint8Array(ncap);
  for (let j = 0; j < occupied.length; j++) {
    const o = occupied[j], code = keys[o];
    let idx = (Math.imul((code | 0) ^ ((code / 4294967296) | 0), 2654435761) >>> 0) & nmask;
    while (nkeys[idx] !== 0) idx = (idx + 1) & nmask;
    nkeys[idx] = code; ncounts[idx] = counts[o];
    nstarts[idx] = starts[o]; nlens[idx] = lens[o];
    occupied[j] = idx;
  }
  cap = ncap; mask = nmask; keys = nkeys; counts = ncounts;
  starts = nstarts; lens = nlens;
}

function growLong() {
  const ncap = lcap * 2, nmask = ncap - 1;
  const nhash = new Int32Array(ncap), ncount = new Int32Array(ncap);
  const nstart = new Int32Array(ncap), nlen = new Int32Array(ncap);
  for (let j = 0; j < locc.length; j++) {
    const o = locc[j];
    let idx = (Math.imul(lhash[o], 2654435761) >>> 0) & nmask;
    while (ncount[idx] !== 0) idx = (idx + 1) & nmask;
    nhash[idx] = lhash[o]; ncount[idx] = lcount[o];
    nstart[idx] = lstart[o]; nlen[idx] = llen[o];
    locc[j] = idx;
  }
  lcap = ncap; lmask = nmask; lhash = nhash; lcount = ncount;
  lstart = nstart; llen = nlen;
}

let i = 0;
while (i < n) {
  while (i < n && buf[i] < 97) i++;
  if (i >= n) break;
  const start = i;
  let code = 0, len = 0;
  while (i < n && buf[i] >= 97 && len < 11) {
    code = code * 27 + (buf[i] - 96);
    i++; len++;
  }
  if (i < n && buf[i] >= 97) {
    // Long word (>= 12 letters): hash the tail, compare bytes on a hit.
    let h = 0;
    while (i < n && buf[i] >= 97) {
      h = (Math.imul(h, 31) + (buf[i] - 96)) | 0;
      i++; len++;
    }
    if (lcount === null) {
      lcap = 16384; lmask = lcap - 1;
      lhash = new Int32Array(lcap); lcount = new Int32Array(lcap);
      lstart = new Int32Array(lcap); llen = new Int32Array(lcap);
    }
    const hh = (h ^ Math.imul(len, 0x9e3779b1) ^ (code | 0)) | 0;
    let idx = (Math.imul(hh, 2654435761) >>> 0) & lmask;
    for (;;) {
      if (lcount[idx] === 0) {
        lhash[idx] = hh; lcount[idx] = 1;
        lstart[idx] = start; llen[idx] = len;
        locc.push(idx);
        if (locc.length > lcap * 0.7) growLong();
        break;
      }
      if (lhash[idx] === hh && llen[idx] === len &&
          buf.compare(buf, start, start + len, lstart[idx], lstart[idx] + len) === 0) {
        lcount[idx]++;
        break;
      }
      idx = (idx + 1) & lmask;
    }
  } else if (len <= 3) {
    small[code]++;
  } else {
    if (keys === null) {
      cap = 16384;
      while (cap < n / 8 && cap < 262144) cap *= 2;
      mask = cap - 1;
      keys = new Float64Array(cap); counts = new Int32Array(cap);
      starts = new Int32Array(cap); lens = new Uint8Array(cap);
    }
    let idx = (Math.imul((code | 0) ^ ((code / 4294967296) | 0), 2654435761) >>> 0) & mask;
    for (;;) {
      const k = keys[idx];
      if (k === code) { counts[idx]++; break; }
      if (k === 0) {
        keys[idx] = code; counts[idx] = 1;
        starts[idx] = start; lens[idx] = len;
        occupied.push(idx);
        if (occupied.length > cap * 0.7) growMain();
        break;
      }
      idx = (idx + 1) & mask;
    }
  }
}

// ---- Top 10: threshold first, then only the words that can appear. ----
// Pass 1 finds the 10th-largest count (with duplicates) by keeping the ten
// largest counts seen. Pass 2 collects words above the threshold (at most
// nine) and keeps only the lexicographically smallest words tied at the
// threshold, comparing bytes in place instead of materialising every tied
// word (a hidden test ties tens of thousands of words at the threshold).
function decode(code) {
  let s = '';
  while (code > 0) {
    const d = code % 27;
    s = String.fromCharCode(96 + d) + s;
    code = (code - d) / 27;
  }
  return s;
}

const top = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
let distinct = 0;
for (let j = 0; j < 19683; j++) {
  const c = small[j];
  if (c) {
    distinct++;
    if (c > top[9]) { let k = 9; while (k > 0 && top[k - 1] < c) { top[k] = top[k - 1]; k--; } top[k] = c; }
  }
}
for (let j = 0; j < occupied.length; j++) {
  const c = counts[occupied[j]];
  distinct++;
  if (c > top[9]) { let k = 9; while (k > 0 && top[k - 1] < c) { top[k] = top[k - 1]; k--; } top[k] = c; }
}
for (let j = 0; j < locc.length; j++) {
  const c = lcount[locc[j]];
  distinct++;
  if (c > top[9]) { let k = 9; while (k > 0 && top[k - 1] < c) { top[k] = top[k - 1]; k--; } top[k] = c; }
}

const thr = distinct <= 10 ? 0 : top[9];
const above = []; // [word, count], count > thr
const tied = [];  // {start, len, str} smallest words with count === thr, sorted

function cmpItem(a, b) {
  if (a.str !== null && b.str !== null) return a.str < b.str ? -1 : a.str > b.str ? 1 : 0;
  if (a.str !== null) {
    const m = a.str.length < b.len ? a.str.length : b.len;
    for (let k = 0; k < m; k++) { const d = a.str.charCodeAt(k) - buf[b.start + k]; if (d) return d; }
    return a.str.length - b.len;
  }
  if (b.str !== null) return -cmpItem(b, a);
  const m = a.len < b.len ? a.len : b.len;
  for (let k = 0; k < m; k++) { const d = buf[a.start + k] - buf[b.start + k]; if (d) return d; }
  return a.len - b.len;
}

function considerTie(start, len, str) {
  const item = { start, len, str };
  if (tied.length < 10) {
    let k = tied.length;
    tied.push(item);
    while (k > 0 && cmpItem(item, tied[k - 1]) < 0) { tied[k] = tied[k - 1]; k--; }
    tied[k] = item;
  } else if (cmpItem(item, tied[9]) < 0) {
    let k = 9;
    while (k > 0 && cmpItem(item, tied[k - 1]) < 0) { tied[k] = tied[k - 1]; k--; }
    tied[k] = item;
  }
}

for (let j = 0; j < 19683; j++) {
  const c = small[j];
  if (c > thr) above.push([decode(j), c]);
  else if (c === thr && c) considerTie(0, 0, decode(j));
}
for (let j = 0; j < occupied.length; j++) {
  const idx = occupied[j], c = counts[idx];
  if (c > thr) above.push([buf.toString('latin1', starts[idx], starts[idx] + lens[idx]), c]);
  else if (c === thr) considerTie(starts[idx], lens[idx], null);
}
for (let j = 0; j < locc.length; j++) {
  const idx = locc[j], c = lcount[idx];
  if (c > thr) above.push([buf.toString('latin1', lstart[idx], lstart[idx] + llen[idx]), c]);
  else if (c === thr) considerTie(lstart[idx], llen[idx], null);
}

const need = 10 - above.length;
for (let j = 0; j < need && j < tied.length; j++) {
  const it = tied[j];
  above.push([it.str !== null ? it.str : buf.toString('latin1', it.start, it.start + it.len), thr]);
}
above.sort((x, y) => (y[1] - x[1]) || (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0));

let out = '';
for (let j = 0; j < above.length; j++) out += above[j][0] + ' ' + above[j][1] + '\n';

const outName = inName.endsWith('.in') ? inName.slice(0, -3) + '.out' : inName + '.out';
const outPath = outDir + '/' + outName;
fs.writeFileSync(outPath, out);
fs.chmodSync(outPath, 0o644);
