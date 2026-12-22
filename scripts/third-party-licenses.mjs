// Writes the licence texts of the npm packages that esbuild put into a bundle, next to it,
// because those licences (MIT and others) ask that their text goes along with every copy.
//   node scripts/third-party-licenses.mjs <esbuild metafile> <output file> [extra package ...]
import fs from 'node:fs';
import path from 'node:path';

export function thirdPartyLicenses(metafile, extra = []) {
  const pkgs = new Set(extra);
  for (const f of Object.keys(metafile.inputs)) {
    const m = /node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(f.replace(/\\/g, '/'));
    if (m) pkgs.add(m[1]);
  }
  const out = ['Wednesday includes these packages. Their licences follow.', ''];
  for (const p of [...pkgs].sort()) {
    const dir = path.join('node_modules', p), pj = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
    const lic = fs.readdirSync(dir).find(f => /^(licen[cs]e|copying)(\.|$)/i.test(f));
    out.push('='.repeat(72), `${p} ${pj.version} (${pj.license ?? 'see below'})`, '='.repeat(72), lic ? fs.readFileSync(path.join(dir, lic), 'utf8').trim() : `No licence file in the package; package.json says: ${pj.license}`, '');
  }
  return out.join('\n');
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const [meta, file, ...extra] = process.argv.slice(2);
  fs.writeFileSync(file, thirdPartyLicenses(JSON.parse(fs.readFileSync(meta, 'utf8')), extra));
  console.log(file);
}
