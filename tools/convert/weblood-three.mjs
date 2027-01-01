#!/usr/bin/env node
// tools/convert/weblood-three.mjs — W6.1: B0 launcher ("weblood-three <dir>").
// Makes an unmodified three.js project playable on weblood via the three-compat shim:
//   1. verifies <dir>/index.html exists (the project entry; never edits it)
//   2. creates/updates <dir>/UNMODIFIED.sha256 (byte-for-byte manifest for the tracked files)
//   3. writes a play-weblood-<name>.html redirect at the repo root (unless --dry-run)
//   4. prints the before (three :8132) and after (weblood :8131) URLs + verification steps
// The dir must live inside the repo (e.g. games/<name>/) so the static server can reach it.
// Usage: node tools/convert/weblood-three.mjs <dir> [--name <name>] [--dry-run] [--no-manifest]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const dirArg = args.find((a) => !a.startsWith('--'));
const DRY = args.includes('--dry-run');
if (!dirArg) { console.error('usage: weblood-three <dir> [--name <name>] [--dry-run] [--no-manifest]'); process.exit(2); }
const dir = path.resolve(dirArg);
if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) { console.error('weblood-three: not a directory: ' + dirArg); process.exit(2); }
const rel = path.relative(ROOT, dir);
if (rel.startsWith('..') || path.isAbsolute(rel)) {
  console.error('weblood-three: project must be inside the repo so the static server can serve it (copy it to games/<name>/ first): ' + dirArg);
  process.exit(2);
}
const index = path.join(dir, 'index.html');
if (!fs.existsSync(index)) { console.error('weblood-three: no index.html in ' + rel); process.exit(2); }
const name = args.includes('--name') ? args[args.indexOf('--name') + 1] : path.basename(dir);
const playFile = 'play-weblood-' + name + '.html';
const served = '/' + rel.split(path.sep).join('/') + '/index.html';

// 1. manifest (tracked files: html/js/gltf/glb/css/png/jpg/json + jsm, excluding our own generated files)
const OWN = new Set(['UNMODIFIED.sha256', playFile, 'server.log']);
function list(dirAbs, base = '') {
  const out = [];
  for (const e of fs.readdirSync(dirAbs, { withFileTypes: true })) {
    const r = base ? base + '/' + e.name : e.name;
    if (OWN.has(r)) continue;
    if (e.isDirectory()) out.push(...list(path.join(dirAbs, e.name), r));
    else out.push(r);
  }
  return out.sort();
}
const tracked = list(dir);
const manifestLines = tracked.map((r) => crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, r))).digest('hex') + '  ' + r);
const manifestText = manifestLines.join('\n') + '\n';
if (!args.includes('--no-manifest')) {
  const mf = path.join(dir, 'UNMODIFIED.sha256');
  if (!DRY) {
    if (fs.existsSync(mf)) {
      const prev = fs.readFileSync(mf, 'utf8');
      if (prev !== manifestText) console.log('weblood-three: UNMODIFIED.sha256 differs from current files (kept existing manifest; use --no-manifest to skip)');
    } else { fs.writeFileSync(mf, manifestText); console.log('weblood-three: wrote ' + path.join(rel, 'UNMODIFIED.sha256') + ' (' + tracked.length + ' files)'); }
  } else console.log('[dry-run] would write ' + path.join(rel, 'UNMODIFIED.sha256') + ' (' + tracked.length + ' files)');
}

// 2. play redirect page (same pattern as play-weblood-games-fps.html)
const playHtml = `<!doctype html><meta charset="utf-8"><title>${name} — weblood (B0 runtime compat)</title>\n<meta http-equiv="refresh" content="0;url=${served}">\n<a href="${served}">${name} on weblood</a>\n`;
const playPath = path.join(ROOT, playFile);
if (!DRY) {
  if (!fs.existsSync(playPath) || fs.readFileSync(playPath, 'utf8') !== playHtml) { fs.writeFileSync(playPath, playHtml); console.log('weblood-three: wrote ' + playFile); }
  else console.log('weblood-three: ' + playFile + ' up to date');
} else console.log('[dry-run] would write ' + playFile + ' -> ' + served);

console.log('');
console.log('B0 URLs:');
console.log('  before (three): http://127.0.0.1:8132' + served);
console.log('  after  (weblood): http://127.0.0.1:8131/' + playFile + '   (visit http://127.0.0.1:8131/sw-helper.html once first)');
console.log('Verify: 600+ frames, __threeCompat.errors == [], gaps == [], GL error 0; compare cam + screenshot + paired bench');
console.log('        node bench/game-frame.html?game=' + name + ' (R>=3 order-balanced blocks, drain per block)');
console.log('Manifest check: shasum -a 256 -q -c UNMODIFIED.sha256 (in ' + rel + ')');
