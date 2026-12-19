// Login rate limit: at most 10 wrong passwords per IP and per email in 15 minutes.
// In memory: one process, and a restart only forgets the counters.
const WINDOW = 15 * 60e3, MAX = 10;

export class FailLimiter {
  private hits = new Map<string, number[]>();
  private keys = (ip: string | undefined, email: string) => ['ip:' + (ip ?? '?'), this.emailKey(email)];
  private emailKey = (email: string) => 'em:' + email.trim().toLowerCase().slice(0, 254);
  private recent(k: string, now: number) {
    const l = (this.hits.get(k) ?? []).filter(t => t > now - WINDOW);
    if (l.length) this.hits.set(k, l); else this.hits.delete(k);
    return l;
  }
  /** Seconds to wait; 0 = may try. */
  wait(ip: string | undefined, email: string, now = Date.now()) {
    return Math.max(0, ...this.keys(ip, email).map(k => { const l = this.recent(k, now); return l.length < MAX ? 0 : Math.ceil((l[l.length - MAX] + WINDOW - now) / 1000); }));
  }
  fail(ip: string | undefined, email: string, now = Date.now()) {
    if (this.hits.size > 5000) for (const k of [...this.hits.keys()]) this.recent(k, now); // forget the old ones
    for (const k of this.keys(ip, email)) this.hits.set(k, [...this.recent(k, now), now]);
  }
  /** A right password clears that email, not the IP. */
  ok(email: string) { this.hits.delete(this.emailKey(email)); }
}
