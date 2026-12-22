// Just the Buffer the server uses (hex, base64url, utf8, equals), on top of Uint8Array.
const enc = new TextEncoder(), dec = new TextDecoder();
// (the base is cast so that Buffer.from may take an encoding, as Node's does)
const Base = Uint8Array as unknown as new (...a: any[]) => Uint8Array;
export class Buffer extends Base {
  static from(x: unknown, encoding?: string): Buffer {
    if (typeof x === 'string') {
      if (encoding === 'hex') { const b = new Buffer(x.length >> 1); for (let i = 0; i < b.length; i++) b[i] = parseInt(x.substr(i * 2, 2), 16); return b; }
      if (encoding === 'base64' || encoding === 'base64url') {
        const s = atob(x.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(x.length / 4) * 4, '='));
        const b = new Buffer(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b;
      }
      return Buffer.copy(enc.encode(x));
    }
    if (x instanceof ArrayBuffer) return Buffer.copy(new Uint8Array(x));
    return Buffer.copy(Uint8Array.from(x as ArrayLike<number>));
  }
  private static copy(u: Uint8Array) { const b = new Buffer(u.length); b.set(u); return b; }
  static isBuffer(x: unknown): x is Buffer { return x instanceof Buffer; }
  static alloc(n: number) { return new Buffer(n); }
  static byteLength(s: string) { return enc.encode(s).length; }
  static concat(list: Uint8Array[]) { const b = new Buffer(list.reduce((n, x) => n + x.length, 0)); let o = 0; for (const x of list) { b.set(x, o); o += x.length; } return b; }
  equals(o: Uint8Array) { return o.length === this.length && this.every((v, i) => v === o[i]); }
  toString(encoding = 'utf8'): string {
    if (encoding === 'hex') return Array.from(this, v => v.toString(16).padStart(2, '0')).join('');
    if (encoding === 'base64' || encoding === 'base64url') {
      const s = btoa(Array.from(this, v => String.fromCharCode(v)).join(''));
      return encoding === 'base64' ? s : s.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }
    return dec.decode(this);
  }
}
