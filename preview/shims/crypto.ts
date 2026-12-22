// The crypto the server uses. Passwords: scrypt is replaced by a quick hash, which is fine for a preview where nothing is kept.
import { Buffer } from './buffer.js';

const web = globalThis.crypto;
export function randomBytes(n: number) { const b = new Buffer(n); web.getRandomValues(b as Uint8Array<ArrayBuffer>); return b; }
export const randomUUID = () => web.randomUUID();
export function timingSafeEqual(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) throw new RangeError('Input buffers must have the same byte length');
  let d = 0; for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i]; return d === 0;
}
export function createHash(algo: string) {
  if (algo !== 'sha256') throw new Error(`only sha256 in the preview, not ${algo}`);
  const parts: Uint8Array[] = [];
  const h = {
    update(d: string | Uint8Array) { parts.push(typeof d === 'string' ? Buffer.from(d) : d); return h; },
    digest(encoding?: string) { const out = sha256(Buffer.concat(parts)); return encoding ? out.toString(encoding) : out; },
  };
  return h;
}
export function scryptSync(pw: string | Uint8Array, salt: Uint8Array, len: number) {
  const out = new Buffer(len);
  let block = sha256(Buffer.concat([Buffer.from(salt), typeof pw === 'string' ? Buffer.from(pw) : pw]));
  for (let o = 0; o < len; o += 32) { out.set(block.subarray(0, Math.min(32, len - o)), o); block = sha256(Buffer.concat([block, Buffer.from(salt)])); }
  return out;
}

const K = Uint32Array.from([0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
/** SHA-256, synchronous (the server needs it that way; the browser's own is asynchronous). */
export function sha256(data: Uint8Array): Buffer {
  const l = data.length, n = ((l + 9 + 63) >> 6) << 6, m = new Uint8Array(n);
  m.set(data); m[l] = 0x80;
  const dv = new DataView(m.buffer); dv.setUint32(n - 4, l * 8); dv.setUint32(n - 8, Math.floor(l / 0x20000000));
  const H = Uint32Array.from([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]), W = new Uint32Array(64);
  const r = (x: number, s: number) => (x >>> s) | (x << (32 - s));
  for (let o = 0; o < n; o += 64) {
    for (let i = 0; i < 16; i++) W[i] = dv.getUint32(o + i * 4);
    for (let i = 16; i < 64; i++) W[i] = (r(W[i - 15], 7) ^ r(W[i - 15], 18) ^ (W[i - 15] >>> 3)) + W[i - 16] + (r(W[i - 2], 17) ^ r(W[i - 2], 19) ^ (W[i - 2] >>> 10)) + W[i - 7];
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + W[i]) >>> 0, t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
  }
  const out = new Buffer(32), ov = new DataView(out.buffer); H.forEach((v, i) => ov.setUint32(i * 4, v)); return out;
}
export default { randomBytes, randomUUID, timingSafeEqual, createHash, scryptSync };
