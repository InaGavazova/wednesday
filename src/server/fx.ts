// USD -> EUR at the ECB reference rate of the day (All Payments, "ECB/day rate, rounded down").
// The ECB publishes on working days; for a weekend or holiday the last published rate before it is used.
// Rates are cached in settings ("ecb_usd": { "YYYY-MM-DD": rate }). ECB_USD_RATE fixes the rate (tests).
import type { DB } from './db.js';

const URL = 'https://data-api.ecb.europa.eu/service/data/EXR/D.USD.EUR.SP00.A';

function cache(db: DB): Record<string, number> {
  const r = db.prepare("SELECT value FROM settings WHERE key = 'ecb_usd'").get() as { value: string } | undefined;
  return r ? JSON.parse(r.value) : {};
}

/** USD per 1 EUR on or before the given day, or null if the ECB cannot be reached and nothing is cached. */
export async function usdRate(db: DB, day: string): Promise<{ rate: number; date: string } | null> {
  if (process.env.ECB_USD_RATE) return { rate: Number(process.env.ECB_USD_RATE), date: day };
  const c = cache(db);
  const known = () => Object.keys(c).filter(d => d <= day).sort().pop();
  let k = known();
  // cached and close enough (the ECB skips weekends and holidays: up to 4 days back)
  if (k && (Date.parse(day) - Date.parse(k)) / 864e5 <= 4 && (c[day] || day < new Date().toISOString().slice(0, 10))) return { rate: c[k], date: k };
  try {
    const from = new Date(Date.parse(day) - 10 * 864e5).toISOString().slice(0, 10);
    const res = await fetch(`${URL}?startPeriod=${from}&endPeriod=${day}&format=csvdata`, { signal: AbortSignal.timeout(8000) });
    if (res.ok) {
      const lines = (await res.text()).trim().split('\n');
      const head = lines.shift()!.split(',');
      const ti = head.indexOf('TIME_PERIOD'), vi = head.indexOf('OBS_VALUE');
      for (const l of lines) { const f = l.split(','); const v = Number(f[vi]); if (f[ti] && v > 0) c[f[ti]] = v; }
      db.prepare("INSERT INTO settings (key, value) VALUES ('ecb_usd', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(JSON.stringify(c));
    }
  } catch { /* offline: fall back to the cache */ }
  k = known();
  return k ? { rate: c[k], date: k } : null;
}

export const usdToEur = (usd: number, rate: number) => Math.floor(usd / rate);
