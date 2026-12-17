// SPDX-License-Identifier: MIT
// Fastest Bulk IBAN Checksum Validator (make.fun bounty
// u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9).
//
// One pass over the input bytes, driven by one small precomputed
// table: VAL packs a byte's class and contribution into a single
// integer. An alphanumeric byte maps to (multiplier << 6) | value,
// where value is 0-9 for a digit and 10-35 for a letter and the
// multiplier is 10 or 100 accordingly; space maps to -1, LF to -2,
// and every other byte (punctuation, non-ASCII, ...) to -3.
//
// Head-deferred mod-97: the rearranged number is body followed by the
// first four characters. The head always expands to exactly 6 digits
// (two letters = 4 digits, two check digits), so the whole number is
// body * 10^6 + head, and 10^6 mod 97 = 27. The scan therefore only
// accumulates the body; the head value is folded in once at line end.
// Body characters are consumed three at a time when possible: the
// accumulator starts each triple below 97, so three steps of
// acc * 100 + 35 stay well inside exact int32 range, and a single
// % 97 at the end of the triple keeps it small. (Benchmarking showed
// this beats both reducing at every character and deferring the
// reduction until the accumulator is a large double, whose
// multiplication and remainder are far more expensive.)
// A line that is already hopeless (bad character, over-long body, a
// head that cannot match) is abandoned immediately and the rest of it
// is skipped with Buffer.indexOf, a native memchr, instead of being
// walked byte by byte. Answers are written as bytes into a
// preallocated output buffer; no strings are built per line.

import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

function main(): void {
  const argv = process.argv;
  let inPath: string;
  let outPath: string;
  if (argv.length > 3) {
    // Local testing only: node main.ts <input> <output>
    inPath = argv[2];
    outPath = argv[3];
  } else {
    const name = readdirSync('/input')[0];
    inPath = '/input/' + name;
    outPath = '/output/' + name.slice(0, -3) + '.out';
  }

  let buf = readFileSync(inPath);
  let n = buf.length;
  if (n === 0) {
    writeFileSync(outPath, buf);
    return;
  }
  if (buf[n - 1] !== 10) {
    // The graded inputs always end with LF; append one locally so the
    // scan can rely on an LF sentinel instead of bounds checks.
    const grown = Buffer.allocUnsafe(n + 1);
    buf.copy(grown, 0, 0, n);
    grown[n] = 10;
    buf = grown;
    n += 1;
  }

  // Plain Uint8Array view for loads: cheaper indexed access than the
  // Buffer subclass. buf itself is kept for indexOf.
  const buf8 = new Uint8Array(buf.buffer, buf.byteOffset, n);

  const VAL = new Int32Array(256).fill(-3);
  VAL[10] = -2; // LF
  VAL[32] = -1; // space, the only whitespace in the tests
  for (let d = 0; d < 10; d++) VAL[48 + d] = 640 | d; // (10 << 6) | digit
  for (let l = 0; l < 26; l++) {
    VAL[65 + l] = 6400 | (10 + l); // (100 << 6) | letter value
    VAL[97 + l] = 6400 | (10 + l);
  }

  let cap = n >> 1;
  if (cap < 64) cap = 64;
  let out = Buffer.allocUnsafe(cap);
  let out8 = new Uint8Array(out.buffer, out.byteOffset, cap);

  let i = 0;
  let o = 0;
  while (i < n) {
    if (o + 11 > cap) {
      cap *= 2;
      const grown = Buffer.allocUnsafe(cap);
      out.copy(grown, 0, 0, o);
      out = grown;
      out8 = new Uint8Array(out.buffer, out.byteOffset, cap);
    }

    let c0 = 88; // 'X'
    let c1 = 88;
    let head = 0;
    let ok = false;
    let decided = false;

    // Head parse: two letters then two check digits, spaces anywhere.
    // A packed letter value is >= 6410, a packed digit is 640..649.
    // Benchmarking showed this sequential parse beats a separate
    // contiguous-head fast path, so there is only this one path.
    let b = buf8[i++];
    while (b === 32) b = buf8[i++];
    let v = VAL[b];
    if (v < 6410) {
      // Fewer than two leading ASCII letters: XX INVALID.
      if (v !== -2) i = buf.indexOf(10, i) + 1;
      decided = true;
    } else {
      c0 = b & ~32;
      const v0 = v & 63;
      b = buf8[i++];
      while (b === 32) b = buf8[i++];
      v = VAL[b];
      if (v < 6410) {
        c0 = 88;
        if (v !== -2) i = buf.indexOf(10, i) + 1;
        decided = true;
      } else {
        c1 = b & ~32;
        const v1 = v & 63;
        b = buf8[i++];
        while (b === 32) b = buf8[i++];
        v = VAL[b];
        if (v < 640 || v >= 650) {
          if (v !== -2) i = buf.indexOf(10, i) + 1;
          decided = true;
        } else {
          const d0 = v & 63;
          b = buf8[i++];
          while (b === 32) b = buf8[i++];
          v = VAL[b];
          if (v < 640 || v >= 650) {
            if (v !== -2) i = buf.indexOf(10, i) + 1;
            decided = true;
          } else {
            head = (v0 * 100 + v1) * 100 + d0 * 10 + (v & 63);
          }
        }
      }
    }

    if (!decided) {
      // Body scan: accumulate the rearranged number's body part,
      // three alphanumeric characters at a time when they are there.
      // A trailing space after a short run is consumed with the run,
      // which keeps grouped-by-four layouts to two iterations per
      // group instead of three.
      let acc = 0;
      let count = 4;
      for (;;) {
        const v = VAL[buf8[i]];
        if (v >= 0) {
          const v2 = VAL[buf8[i + 1]];
          if (v2 >= 0) {
            const v3 = VAL[buf8[i + 2]];
            if (v3 >= 0) {
              acc = acc * (v >> 6) + (v & 63);
              acc = acc * (v2 >> 6) + (v2 & 63);
              acc = (acc * (v3 >> 6) + (v3 & 63)) % 97;
              i += 3;
              count += 3;
            } else {
              acc = acc * (v >> 6) + (v & 63);
              acc = (acc * (v2 >> 6) + (v2 & 63)) % 97;
              i += v3 === -1 ? 3 : 2;
              count += 2;
            }
          } else {
            acc = (acc * (v >> 6) + (v & 63)) % 97;
            i += v2 === -1 ? 2 : 1;
            count++;
          }
          if (count > 34) {
            i = buf.indexOf(10, i) + 1;
            break;
          }
        } else if (v === -1) {
          i++;
        } else if (v === -2) {
          i++;
          ok = count >= 15 && count <= 34 && (acc * 27 + head) % 97 === 1;
          break;
        } else {
          i = buf.indexOf(10, i) + 1;
          break;
        }
      }
    }

    out8[o] = c0;
    out8[o + 1] = c1;
    out8[o + 2] = 32;
    if (ok) {
      out8[o + 3] = 86; // V
      out8[o + 4] = 65; // A
      out8[o + 5] = 76; // L
      out8[o + 6] = 73; // I
      out8[o + 7] = 68; // D
      out8[o + 8] = 10;
      o += 9;
    } else {
      out8[o + 3] = 73; // I
      out8[o + 4] = 78; // N
      out8[o + 5] = 86; // V
      out8[o + 6] = 65; // A
      out8[o + 7] = 76; // L
      out8[o + 8] = 73; // I
      out8[o + 9] = 68; // D
      out8[o + 10] = 10;
      o += 11;
    }
  }

  writeFileSync(outPath, out.subarray(0, o));
}

main();
