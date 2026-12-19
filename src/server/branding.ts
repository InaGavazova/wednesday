// Name, logo, colours and language of this installation (Admin > Branding), stored in the settings table.
import fs from 'node:fs';
import path from 'node:path';
import type { DB } from './db.js';
import { getSetting, setSetting } from './settings.js';
import { DEFAULT_PALETTE, PALETTES, customPalette, isHex, type Palette } from '../shared/palettes.js';

export type Branding = { name: string; palette: string; custom: { accent: string; link: string; ink: string }; logo: string | null; logoOnly: boolean; lang: string };
const DEFAULTS: Branding = { name: 'Wednesday', palette: DEFAULT_PALETTE, custom: { accent: '#CFC2F2', link: '#6550B5', ink: '#26223A' }, logo: null, logoOnly: false, lang: 'en' };

export const getBranding = (db: DB): Branding => ({ ...DEFAULTS, ...getSetting<Partial<Branding>>(db, 'branding', {}) });
export const setBranding = (db: DB, b: Branding) => setSetting(db, 'branding', b);
export const paletteOf = (b: Branding): Palette => b.palette === 'custom' ? customPalette(b.custom) : PALETTES[b.palette] ?? PALETTES[DEFAULT_PALETTE];

/** Check what the panel sends. Returns the new branding, or a message for the person. */
export function cleanBranding(old: Branding, body: any): Branding | string {
  const b = { ...old, custom: { ...old.custom } };
  if (body?.name !== undefined) {
    b.name = String(body.name).replace(/\s+/g, ' ').trim();
    if (!b.name || b.name.length > 40) return 'The name must have 1 to 40 characters.';
  }
  if (body?.palette !== undefined) {
    if (body.palette !== 'custom' && !Object.hasOwn(PALETTES, String(body.palette))) return 'Unknown palette.';
    b.palette = String(body.palette);
  }
  for (const k of ['accent', 'link', 'ink'] as const) if (body?.custom?.[k] !== undefined) {
    if (!isHex(body.custom[k])) return 'Colours must look like #A1B2C3.';
    b.custom[k] = body.custom[k];
  }
  if (typeof body?.logoOnly === 'boolean') b.logoOnly = body.logoOnly;
  if (body?.lang !== undefined) {
    if (!languages().some(l => l.code === body.lang)) return 'Unknown language.';
    b.lang = body.lang;
  }
  return b;
}

/** The colours as CSS variables; loaded after styles.css, so it wins. */
export function themeCSS(p: Palette) {
  return `:root{${Object.entries(p).filter(([k]) => k !== 'name').map(([k, v]) => `--${k}:${v}`).join(';')}}\n`;
}

/** The icon for the browser tab and empty pages. Its colours are fixed, they do not follow the palette. */
export const MARK = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="15" fill="#FFF2CC"/><path d="M8 12h9.6l5.4 17 5.6-17h7l5.6 17 5.4-17H56L46.4 41h-9.6L32 26.4 27 41h-9.4z" fill="#1B2836"/><path d="M14 50.5C25 47 40 46 50.5 47 39 48.2 29 50 21.5 54.5 30 52.6 38 52 45.5 52.8" fill="none" stroke="#FFCE3A" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

// ---------------------------------------------------------------- logo file
export const BRAND_DIR = () => path.resolve(process.env.UPLOAD_DIR || 'data/uploads', 'branding');
const TYPES: [string, (b: Buffer) => boolean][] = [
  ['png', b => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))],
  ['jpg', b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ['webp', b => b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP'],
  ['svg', b => /^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(b.toString('utf8', 0, 4096))],
];
/** The real type of an image, from its content (never from the name the browser sends). */
export const imageType = (b: Buffer) => TYPES.find(([, test]) => test(b))?.[0] ?? null;

export function saveLogo(db: DB, data: Buffer, ext: string) {
  const b = getBranding(db);
  fs.mkdirSync(BRAND_DIR(), { recursive: true });
  const file = `logo-${Date.now()}.${ext}`;
  fs.writeFileSync(path.join(BRAND_DIR(), file), data);
  removeFile(b.logo);
  setBranding(db, { ...b, logo: file });
}
export function removeLogo(db: DB) {
  const b = getBranding(db);
  removeFile(b.logo);
  setBranding(db, { ...b, logo: null, logoOnly: false });
}
function removeFile(name: string | null) { if (name) fs.rmSync(path.join(BRAND_DIR(), path.basename(name)), { force: true }); }

// ---------------------------------------------------------------- languages (public/locales/<code>.json)
const LOCALES = path.resolve('public/locales');
export function languages(): { code: string; name: string }[] {
  const out = [{ code: 'en', name: 'English' }];
  for (const f of fs.existsSync(LOCALES) ? fs.readdirSync(LOCALES).sort() : []) {
    const code = /^([a-z]{2,3}(?:-[A-Za-z]{2,4})?)\.json$/.exec(f)?.[1];
    if (code && code !== 'en') out.push({ code, name: String(dictionary(code)['@language'] ?? code) });
  }
  return out;
}
export function dictionary(code: string): Record<string, string> {
  if (code === 'en') return {};
  try { return JSON.parse(fs.readFileSync(path.join(LOCALES, `${path.basename(code)}.json`), 'utf8')); } catch (e) {
    console.error(`Translation "${code}" could not be read:`, (e as Error).message);
    return {};
  }
}

// ---------------------------------------------------------------- pieces for HTML pages made on the server
export const escHTML = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
/** JSON that is safe inside a <script> tag. */
export const scriptJSON = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
/** What every page may know, logged in or not. */
export function publicBranding(b: Branding) {
  return { name: b.name, logo: b.logo ? `/brand/logo?v=${encodeURIComponent(b.logo)}` : null, logoOnly: !!b.logo && b.logoOnly, lang: b.lang, v: version(b) };
}
/** Changes with the colours, so browsers fetch the new theme at once. */
export const version = (b: Branding) => `${b.palette}${b.palette === 'custom' ? Object.values(b.custom).join('').replace(/#/g, '-') : ''}`;
/** The uploaded logo and the name, or only the name: styles.css draws a line under it. The same block on every page. */
export function brandHTML(b: Branding) {
  const p = publicBranding(b);
  return (p.logo ? `<img src="${p.logo}" alt="${p.logoOnly ? escHTML(b.name) : ''}">` : '') + (p.logoOnly ? '' : `<span>${escHTML(b.name)}</span>`);
}
