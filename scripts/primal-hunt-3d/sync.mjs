#!/usr/bin/env node
/**
 * Copies Primal Hunt 3D from its own repo (tony-toubia/map-mobile-game) into
 * public/primal-hunt-3d. Don't edit the copy; change the source and re-run:
 *
 *   node scripts/primal-hunt-3d/sync.mjs ../map-mobile-game
 *
 * Two things differ from the source. File names are lowercased, because the
 * middleware redirects any path with a capital letter. And index.html gets a
 * <base>, because the page is served at /primal-hunt-3d with no trailing slash.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const src = path.resolve(process.argv[2] ?? '../map-mobile-game');
const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public/primal-hunt-3d');
if (!fs.existsSync(path.join(src, 'js/render/baked.js'))) throw new Error(`No Primal Hunt 3D source at ${src}`);

fs.rmSync(out, { recursive: true, force: true });
const copy = (rel) => {
  const from = path.join(src, rel);
  if (fs.statSync(from).isDirectory()) { for (const f of fs.readdirSync(from)) copy(path.join(rel, f)); return; }
  const to = path.join(out, rel.toLowerCase());
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
};
for (const dir of ['css', 'js', 'models', 'vendor']) copy(dir);

const html = fs.readFileSync(path.join(src, 'index.html'), 'utf8')
  .replace('<head>', '<head>\n    <base href="/primal-hunt-3d/">')
  .replace('<title>Primal Hunt</title>', '<title>Primal Hunt 3D</title>')
  .replace(/((?:src|href)=")((?:css|js|vendor)\/[^"]+)/g, (_, a, p) => a + p.toLowerCase());
fs.writeFileSync(path.join(out, 'index.html'), html);

// Every local file the page asks for must exist under that exact name.
const missing = [...html.matchAll(/(?:src|href)="((?:css|js|vendor)\/[^"]+)"/g)].map((m) => m[1]).filter((p) => !fs.existsSync(path.join(out, p)));
if (missing.length) throw new Error(`Missing: ${missing.join(', ')}`);
console.log(`Copied to ${path.relative(process.cwd(), out)}`);
