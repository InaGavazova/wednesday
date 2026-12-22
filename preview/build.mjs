// Builds the browser preview into preview/dist: a folder of static files for GitHub Pages (or any web server).
//   npm run preview:build     then serve preview/dist, for example: npx serve preview/dist
import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { thirdPartyLicenses } from '../scripts/third-party-licenses.mjs';

const OUT = 'preview/dist';
const DISCUSSIONS = 'https://github.com/InaGavazova/wednesday/discussions';
if (!fs.existsSync('public/app.js')) throw new Error('Run npm run build first (public/app.js is missing).');
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

// files the server reads at run time: the page template and the translations
const files = { 'public/index.html': fs.readFileSync('public/index.html', 'utf8') };
for (const f of fs.readdirSync('public/locales')) files[`public/locales/${f}`] = fs.readFileSync(`public/locales/${f}`, 'utf8');

const shims = { express: './preview/shims/express.ts', 'node:sqlite': './preview/shims/sqlite.ts', 'node:fs': './preview/shims/fs.ts', 'node:path': './preview/shims/path.ts', 'node:crypto': './preview/shims/crypto.ts' };
const boot = await esbuild.build({
  entryPoints: ['preview/boot.ts'], metafile: true, outfile: `${OUT}/boot.js`, bundle: true, format: 'iife', platform: 'browser', target: 'es2022', minify: true, logLevel: 'warning',
  alias: shims, inject: ['preview/shims/globals.ts'],
  plugins: [{ name: 'files', setup(b) {
    b.onResolve({ filter: /^preview-files$/ }, () => ({ path: 'files', namespace: 'preview-files' }));
    b.onLoad({ filter: /.*/, namespace: 'preview-files' }, () => ({ contents: `export default ${JSON.stringify(files)}`, loader: 'js' }));
  } }],
});
await esbuild.build({ entryPoints: ['preview/sw.ts'], outfile: `${OUT}/sw.js`, bundle: true, format: 'iife', platform: 'browser', target: 'es2022', minify: true, logLevel: 'warning' });

const copy = (from, to = path.basename(from)) => fs.cpSync(from, path.join(OUT, to), { recursive: true });
for (const f of ['app.js', 'styles.css', 'underline.svg', 'fonts']) copy(`public/${f}`);
copy('node_modules/sql.js/dist/sql-wasm-browser.js');
copy('node_modules/sql.js/dist/sql-wasm-browser.wasm');
copy('LICENSE');
// the licences of what is bundled into boot.js, and of sql.js, which is copied as it is
fs.writeFileSync(`${OUT}/THIRD-PARTY-LICENSES.txt`, thirdPartyLicenses(boot.metafile, ['sql.js']));

// the normal page, with relative paths (GitHub Pages serves it from a folder), the bar on top, and the preview's start instead of the server's data
let html = files['public/index.html'];
const swap = (a, b) => { if (!html.includes(a)) throw new Error(`index.html changed: "${a}" not found`); html = html.replace(a, b); };
swap('%LANG%', 'en');
swap('%NAME%', 'Wednesday preview');
swap('href="/fonts/montserrat.css"', 'href="fonts/montserrat.css"');
swap('href="/styles.css"', 'href="styles.css"');
swap('  <link rel="stylesheet" href="/theme.css?v=%V%" id="theme">\n', `  <style>
    .pvbar{flex:none;display:flex;gap:8px;align-items:center;justify-content:center;flex-wrap:wrap;padding:7px 14px;background:#1D2B36;color:#fff;font:500 13px/1.4 system-ui,sans-serif;text-align:center}
    .pvbar a{color:#FFCE3A;font-weight:600}
    #pvload{margin:15vh auto;font:500 15px system-ui,sans-serif;color:#555}
  </style>\n`);
swap('<body>\n', `<body>\n<div class="pvbar" role="note">This is a preview, nothing is saved. If you like it, we'd love to hear if you'd use it, so we can keep building it. <a href="${DISCUSSIONS}" target="_blank" rel="noopener">Tell us on GitHub</a></div>\n`);
swap('<main class="main" id="main"></main>', '<main class="main" id="main"><p id="pvload">Starting the preview…</p></main>');
swap('<script>window.WEDNESDAY=%BOOT%</script>\n<script src="/app.js"></script>', '<script src="sql-wasm-browser.js"></script>\n<script src="boot.js"></script>');
fs.writeFileSync(`${OUT}/index.html`, html);
fs.writeFileSync(`${OUT}/.nojekyll`, '');
console.log(`${OUT}: ${fs.readdirSync(OUT).join(', ')}`);
