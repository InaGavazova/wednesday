import { Router, raw } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import type { DB } from '../db.js';
import { requireAdmin } from '../auth.js';
import { BRAND_DIR, cleanBranding, getBranding, imageType, languages, MARK, paletteOf, publicBranding, removeLogo, saveLogo, setBranding, themeCSS } from '../branding.js';
import { customPalette, PALETTES } from '../../shared/palettes.js';

/** Colours, icon and logo: public, because the login page and the client links need them. */
export function brandAssets(db: DB) {
  const r = Router();
  r.get('/theme.css', (_req, res) => { res.set('Cache-Control', 'no-cache').type('css').send(themeCSS(paletteOf(getBranding(db)))); });
  r.get('/brand/mark.svg', (_req, res) => { res.set('Cache-Control', 'no-cache').type('svg').send(MARK); });
  r.get('/brand/logo', (_req, res) => {
    const { logo } = getBranding(db), f = logo && path.join(BRAND_DIR(), path.basename(logo));
    if (!f || !fs.existsSync(f)) return res.redirect('/brand/mark.svg');
    // an uploaded SVG may contain scripts: the sandbox keeps them from running if somebody opens the file itself
    res.set({ 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox", 'Cache-Control': 'no-cache' });
    res.sendFile(f);
  });
  return r;
}

export function brandingRoutes(db: DB) {
  const r = Router();
  const state = () => { const b = getBranding(db); return { branding: b, public: publicBranding(b), palettes: { ...PALETTES, custom: customPalette(b.custom) }, languages: languages() }; };
  r.get('/branding', requireAdmin, (_req, res) => { res.json(state()); });
  r.patch('/branding', requireAdmin, (req, res) => {
    const b = cleanBranding(getBranding(db), req.body);
    if (typeof b === 'string') return res.status(400).json({ error: b });
    setBranding(db, b);
    res.json(state());
  });
  r.put('/branding/logo', requireAdmin, raw({ type: () => true, limit: '1mb' }), (req, res) => {
    const ext = Buffer.isBuffer(req.body) ? imageType(req.body) : null;
    if (!ext) return res.status(400).json({ error: 'Use a PNG, JPG, WebP or SVG image.' });
    saveLogo(db, req.body, ext);
    res.json(state());
  });
  r.delete('/branding/logo', requireAdmin, (_req, res) => { removeLogo(db); res.json(state()); });
  return r;
}
