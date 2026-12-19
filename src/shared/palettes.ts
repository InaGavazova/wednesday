// Colour palettes for Admin > Branding. Add one here and it shows up in the panel.
// Every key becomes a CSS variable (bg -> --bg). Keep ink, mute, link and danger dark enough to read on white (4.5:1).
export type Palette = { name: string; bg: string; ink: string; accent: string; tint: string; select: string; danger: string; link: string; line: string; soft: string; mute: string };

export const PALETTES: Record<string, Palette> = {
  butter: { name: 'Butter', bg: '#FFFDF7', ink: '#2B2718', accent: '#FBE08E', tint: '#FDF1C9', select: '#FEF8E3', danger: '#BC3A48', link: '#80650F', line: '#EBE5D3', soft: '#F6F2E5', mute: '#6C6650' }, // i18n-name
  sky: { name: 'Sky', bg: '#F9FCFE', ink: '#1B2836', accent: '#B5D8F3', tint: '#DFEFFB', select: '#EDF6FD', danger: '#C2384F', link: '#23699F', line: '#DBE6EE', soft: '#EDF4F9', mute: '#586878' }, // i18n-name
  sage: { name: 'Sage', bg: '#FAFCF9', ink: '#1F2A24', accent: '#B9DCC0', tint: '#E3F2E5', select: '#EEF6EF', danger: '#C2384F', link: '#2F7350', line: '#DDE6DD', soft: '#EFF4EE', mute: '#5C6B61' }, // i18n-name
  lavender: { name: 'Lavender', bg: '#FBFAFE', ink: '#26223A', accent: '#CFC2F2', tint: '#ECE6FB', select: '#F3F0FC', danger: '#C2384F', link: '#6550B5', line: '#E3DFEF', soft: '#F2F0F9', mute: '#665F7D' }, // i18n-name
  peach: { name: 'Peach', bg: '#FFFBF8', ink: '#33241C', accent: '#FFCDAE', tint: '#FFE9DB', select: '#FFF3EB', danger: '#B93A45', link: '#A9501F', line: '#EFE2D9', soft: '#F9F0EA', mute: '#75625A' }, // i18n-name
  rose: { name: 'Rose', bg: '#FFFAFB', ink: '#35202A', accent: '#F7C3D0', tint: '#FCE5EB', select: '#FDF0F3', danger: '#B8314A', link: '#A63D63', line: '#EEDFE4', soft: '#F8EFF2', mute: '#75606A' }, // i18n-name
};
export const DEFAULT_PALETTE = 'butter';

export const isHex = (s: unknown): s is string => typeof s === 'string' && /^#[0-9a-f]{6}$/i.test(s);
const rgb = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
/** Mix a with b: 0 = all a, 1 = all b. */
export const mix = (a: string, b: string, t: number) => '#' + rgb(a).map((x, i) => Math.round(x + (rgb(b)[i] - x) * t).toString(16).padStart(2, '0')).join('').toUpperCase();
export function contrast(a: string, b: string) {
  const lum = (h: string) => { const [r, g, c] = rgb(h).map(v => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * c; };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
/** Make a colour darker until it can be read on white. */
const readable = (c: string) => { let out = c; for (let i = 0; i < 20 && contrast(out, '#FFFFFF') < 4.6; i++) out = mix(out, '#000000', 0.1); return out; };

/** A full palette from the three colours people choose themselves. */
export function customPalette(c: { accent: string; link: string; ink: string }): Palette {
  const ink = readable(c.ink), link = readable(c.link);
  return { name: 'Custom', bg: mix(c.accent, '#FFFFFF', 0.95), ink, accent: contrast(c.accent, ink) < 4.5 ? mix(c.accent, '#FFFFFF', 0.6) : c.accent.toUpperCase(), // i18n-name
    tint: mix(c.accent, '#FFFFFF', 0.65), select: mix(c.accent, '#FFFFFF', 0.8), danger: '#C2384F', link, line: mix(c.accent, '#EDEDED', 0.85), soft: mix(c.accent, '#F7F7F7', 0.85), mute: readable(mix(ink, '#FFFFFF', 0.28)) };
}
