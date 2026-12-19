// Admin > Branding: name, logo, colours and language of this installation.
import { BOOT, _ } from './i18n.js';
import { api, esc, sel, toast } from './state.js';

/** The uploaded logo and the name, or only the name with a line under it: top bar, login page, client view. */
export const logoHTML = () => { const b = BOOT.brand; return `<div class="logo">${b.logo ? `<img src="${esc(b.logo)}" alt="${b.logoOnly ? esc(b.name) : ''}">` : ''}${b.logoOnly ? '' : `<span>${esc(b.name)}</span>`}</div>`; };

type Colours = Record<'bg' | 'ink' | 'accent' | 'tint' | 'danger' | 'link' | 'name', string>;
type State = { branding: { name: string; palette: string; custom: Record<string, string>; logo: string | null; logoOnly: boolean; lang: string }; public: typeof BOOT.brand; palettes: Record<string, Colours>; languages: { code: string; name: string }[] };

/** Show the new look at once, without reloading the page. */
function apply(s: State, refresh: () => void) {
  const lang = BOOT.brand.lang;
  BOOT.brand = s.public;
  if (lang !== s.public.lang) { location.reload(); return; } // every text changes
  document.title = s.public.name;
  (document.getElementById('theme') as HTMLLinkElement).href = `/theme.css?v=${s.public.v}`;
  refresh();
}
let refresh = () => {};
export const onBrandChange = (fn: () => void) => { refresh = fn; };
async function save(patch: Record<string, unknown>) {
  try { apply(await api<State>('PATCH', '/api/branding', patch), refresh); toast(_('Saved')); } catch (e: any) { toast(e.message); }
}

export async function brandingHTML() {
  const { branding: b, palettes, languages } = await api<State>('GET', '/api/branding');
  const swatch = (k: string, p: Colours) => `<button class="palcard ${b.palette === k ? 'on' : ''}" data-a="bpal" data-k="${k}" aria-pressed="${b.palette === k}">
    <span class="palprev" style="background:${p.bg}"><i style="background:${p.accent}"></i><i style="background:${p.tint}"></i><i style="background:${p.link}"></i><i style="background:${p.ink}"></i></span><b>${esc(_(p.name))}</b></button>`;
  const pick = (k: string, label: string) => `<label class="palpick"><input type="color" data-brc="${k}" value="${esc(b.custom[k])}"> ${esc(label)}</label>`;
  return `<h1>${_('Branding')}</h1><p class="desc">${_('How this installation looks for everyone: in the app, on the login page and on the links you share with clients.')}</p>
  <div class="brand" data-testid="branding">
    <div class="card"><h5>${_('Name')}</h5><div class="tools" style="margin:0"><input type="text" id="brname" maxlength="40" value="${esc(b.name)}" aria-label="${_('Name of the system')}"><button class="btn" data-a="brname">${_('Save')}</button></div></div>
    <div class="card"><h5>${_('Logo')}</h5><div class="brlogo">${logoHTML()}</div>
      <div class="tools" style="margin:0"><label class="btn g attb">${_('Upload a logo')}<input type="file" id="brlogo" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden></label>${b.logo ? `<button class="btn g" data-a="brlogodel">${_('Use the default logo')}</button>` : ''}</div>
      ${b.logo ? `<label class="chk"><input type="checkbox" id="brlogoonly" ${b.logoOnly ? 'checked' : ''}> ${_('Show only the logo, without the name')}</label>` : ''}
      <small>${_('PNG, JPG, WebP or SVG, up to 1 MB. A wide image with a transparent background works best.')}</small></div>
    <div class="card"><h5>${_('Colours')}</h5><div class="pals">${Object.entries(palettes).map(([k, p]) => swatch(k, p)).join('')}</div>
      ${b.palette === 'custom' ? `<div class="palpicks">${pick('accent', _('Accent'))}${pick('link', _('Links and highlights'))}${pick('ink', _('Text and buttons'))}</div><small>${_('Colours that would be hard to read are made darker automatically.')}</small>` : ''}</div>
    <div class="card"><h5>${_('Language')}</h5>${sel(languages.map(l => [l.code, l.name] as [string, string]), b.lang, x => { void save({ lang: x }); }, { aria: _('Language') })}
      <small>${_('To add a language, see docs/TRANSLATING.md.')}</small></div>
  </div>`;
}

export async function brandClick(a: string, t: HTMLElement) {
  if (a === 'bpal') await save({ palette: t.dataset.k });
  if (a === 'brname') await save({ name: (document.getElementById('brname') as HTMLInputElement).value });
  if (a === 'brlogodel') { apply(await api<State>('DELETE', '/api/branding/logo'), refresh); toast(_('Saved')); }
}
/** Returns true when the changed field belongs to this page. */
export async function brandChange(t: HTMLInputElement): Promise<boolean> {
  if (t.dataset.brc) { await save({ custom: { [t.dataset.brc]: t.value } }); return true; }
  if (t.id === 'brlogoonly') { await save({ logoOnly: t.checked }); return true; }
  if (t.id !== 'brlogo') return false;
  const f = t.files?.[0];
  if (!f) return true;
  const r = await fetch('/api/branding/logo', { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: f });
  const out = await r.json().catch(() => ({}));
  if (!r.ok) { toast(out.error ?? _('The logo could not be saved. Is it bigger than 1 MB?')); return true; }
  apply(out, refresh); toast(_('Saved'));
  return true;
}
