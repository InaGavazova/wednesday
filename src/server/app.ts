import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import type { DB } from './db.js';
import { sessionMiddleware } from './auth.js';
import { brandHTML, dictionary, escHTML, getBranding, publicBranding, scriptJSON, version } from './branding.js';
import { needsSetup } from './setup.js';
import { authRoutes } from './routes/auth.js';
import { workspaceRoutes } from './routes/workspaces.js';
import { boardEngineRoutes } from './routes/board-engine.js';
import { bugRoutes } from './routes/bugs.js';
import { updateRoutes } from './routes/updates.js';
import { myworkRoutes } from './routes/mywork.js';
import { projectRoutes } from './routes/projects.js';
import { shareRoutes } from './routes/share.js';
import { apiKeyMiddleware, apiKeyRoutes } from './apikeys.js';
import { mcpRoute } from './mcp-route.js';
import { fileRoutes } from './routes/files.js';
import { brandAssets, brandingRoutes } from './routes/branding.js';

export function createApp(db: DB) {
  const app = express();
  app.disable('x-powered-by');
  // Whose X-Forwarded-* headers to believe. Default: a reverse proxy on this machine, nobody else.
  // A number means: that many proxies in front, whatever their addresses (in a container they are not on loopback).
  const trust = process.env.TRUST_PROXY || 'loopback';
  app.set('trust proxy', /^\d+$/.test(trust) ? Number(trust) : trust);
  app.use((_req, res, next) => {
    res.set({ 'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin' }); // HSTS belongs to the reverse proxy
    next();
  });
  app.use(brandAssets(db)); // before the JSON parser and the sessions: needs neither
  app.use(express.json({ limit: '2mb' }));
  app.use(sessionMiddleware(db));
  app.use(apiKeyMiddleware(db));

  app.get('/api/health', (_req, res) => {
    const v = db.prepare('SELECT version FROM schema_version').get() as { version: number };
    res.json({ ok: true, schema: v.version });
  });

  app.use(shareRoutes(db)); // public client links, before the /api auth guards
  app.use('/api', fileRoutes(db));
  app.use(mcpRoute());
  app.use('/api', authRoutes(db));
  app.use('/api', apiKeyRoutes(db));
  app.use('/api', brandingRoutes(db));
  app.use('/api', workspaceRoutes(db));
  app.use('/api', boardEngineRoutes(db));
  app.use('/api', bugRoutes(db));
  app.use('/api', updateRoutes(db));
  app.use('/api', myworkRoutes(db));
  app.use('/api', projectRoutes(db));
  app.use('/api', (_req, res) => res.status(404).json({ error: 'not found' }));

  const pub = path.resolve('public');
  app.use(express.static(pub, { index: false }));
  // The page shell, with this installation's name, colours and language.
  const shell = fs.readFileSync(path.join(pub, 'index.html'), 'utf8');
  app.get('*', (_req, res) => {
    const b = getBranding(db);
    const fill: Record<string, string> = { LANG: escHTML(b.lang), NAME: escHTML(b.name), V: escHTML(version(b)), LOGO: brandHTML(b), BOOT: scriptJSON({ brand: publicBranding(b), dict: dictionary(b.lang), setup: needsSetup(db) }) };
    res.set('Cache-Control', 'no-cache').type('html').send(shell.replace(/%(LANG|NAME|V|LOGO|BOOT)%/g, (_m, k) => fill[k]));
  });
  // Whatever goes wrong: a short answer without details of this server. The details go to the log.
  app.use((err: any, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(err);
    const status = err instanceof URIError ? 400 : Number(err?.status) >= 400 && Number(err?.status) < 500 ? Number(err.status) : 500;
    if (status === 500) console.error(err);
    if (status === 413) return res.status(413).json({ error: req.path === '/api/branding/logo' ? 'The logo can be up to 1 MB' : 'The file is too big (max 25 MB)' });
    res.status(status).json({ error: status === 500 ? 'Something went wrong on the server' : 'The request could not be read' });
  });
  return app;
}
