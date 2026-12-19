// Translations. The English text itself is the key: _('Log out'). Files live in public/locales/<code>.json, the server
// puts the chosen one (Admin > Branding > Language) into the page before this script runs. Missing texts stay English.
type Brand = { name: string; logo: string | null; logoOnly: boolean; lang: string; v: string };
export const BOOT: { brand: Brand; dict: Record<string, string>; setup: boolean } =
  (globalThis as any).WEDNESDAY ?? { brand: { name: 'Wednesday', logo: null, logoOnly: false, lang: 'en', v: '' }, dict: {}, setup: false };

/** Translate a text and fill in its {placeholders}. */
export function _(text: string, vars?: Record<string, string | number>): string {
  const s = BOOT.dict[text] || text;
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : s;
}
/** One or many: _n(3, '{n} item', '{n} items'). Both forms are keys; languages with more forms add "{n} items|few" etc. (Intl.PluralRules names). */
export function _n(n: number, one: string, many: string, vars: Record<string, string | number> = {}): string {
  const form = new Intl.PluralRules(BOOT.brand.lang).select(n), key = form === 'one' ? one : many;
  return _(BOOT.dict[`${many}|${form}`] ? `${many}|${form}` : key, { n, ...vars });
}
