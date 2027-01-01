#!/usr/bin/env node
// bench/size.mjs — W3.6 (part) / B8: release artifact size bench.
// Measures the §12.1 binary-size budget: kernel wasm raw+gzip, host JS modules raw+gzip, play payload.
// Usage: node bench/size.mjs [--json] [--save]
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const gz = (buf) => zlib.gzipSync(buf, { level: 9 }).length;
const files = [
  ['kernel', 'host/web/wl.wasm'], ['host-wl', 'host/web/wl.js'], ['host-wl_geo', 'host/web/wl_geo.js'],
  ['host-wl_loaders', 'host/web/wl_loaders.js'], ['host-wl_anim', 'host/web/wl_anim.js'],
  ['host-wl_pick', 'host/web/wl_pick.js'], ['host-wl_controls', 'host/web/wl_controls.js'],
  ['shim-three-compat', 'games/three-compat/three.module.js'],
];
const rows = []; let raw = 0, gzip = 0;
for (const [name, rel] of files) {
  const f = path.join(ROOT, rel);
  if (!fs.existsSync(f)) continue;
  const b = fs.readFileSync(f);
  const g = gz(b);
  rows.push({ name, path: rel, rawBytes: b.length, gzipBytes: g });
  raw += b.length; gzip += g;
}
const core = rows.filter((r) => r.name === 'kernel' || r.name.startsWith('host-'));
// wasm section breakdown (find where kernel bytes go)
function wasmSections(rel) {
  const f = path.join(ROOT, rel); if (!fs.existsSync(f)) return null;
  const b = fs.readFileSync(f); let p = 8; const out = []; const names = { 1: 'type', 2: 'import', 3: 'func', 4: 'table', 5: 'memory', 6: 'global', 7: 'export', 9: 'elem', 10: 'code', 11: 'data' };
  while (p < b.length) { const id = b[p++]; let sz = 0, sh = 0; while (true) { const x = b[p++]; sz |= (x & 127) << sh; if (!(x & 128)) break; sh += 7; } let label = names[id] || ('custom/' + id); if (id === 0) { let e = p; while (b[e] !== 0) e++; label = 'custom:' + b.slice(p, e).toString(); } out.push({ section: label, bytes: sz }); p += sz; }
  return out.sort((a, b) => b.bytes - a.bytes);
}
const doc = {
  suite: 'B8', scenario: 'artifact_size', engine: 'weblood', date: new Date().toISOString().slice(0, 10),
  files: rows,
  totals: { allRawBytes: raw, allGzipBytes: gzip, coreHostRawBytes: core.reduce((s, r) => s + r.rawBytes, 0), coreHostGzipBytes: core.reduce((s, r) => s + r.gzipBytes, 0) },
  wasmSections: wasmSections('host/web/wl.wasm'),
  budgets: {
    kernel_le_160kb: { valueBytes: (rows.find((r) => r.name === 'kernel') || {}).rawBytes, met: ((rows.find((r) => r.name === 'kernel') || {}).rawBytes || Infinity) <= 160 * 1024 },
    kernel_gzip_le_48kb: { valueBytes: (rows.find((r) => r.name === 'kernel') || {}).gzipBytes, met: ((rows.find((r) => r.name === 'kernel') || {}).gzipBytes || Infinity) <= 48 * 1024 },
    host_core_raw_le_500kb: { valueBytes: docTotals(core).raw, met: docTotals(core).raw <= 500 * 1024 },
    host_core_gzip_le_140kb: { valueBytes: docTotals(core).gz, met: docTotals(core).gz <= 140 * 1024 },
  },
};
function docTotals(arr) { return { raw: arr.reduce((s, r) => s + r.rawBytes, 0), gz: arr.reduce((s, r) => s + r.gzipBytes, 0) }; }
if (process.argv.includes('--json')) console.log(JSON.stringify(doc, null, 1));
else {
  console.log('weblood artifact sizes (gzip -9)');
  console.log('file'.padEnd(20) + 'raw KB'.padStart(10) + 'gzip KB'.padStart(10));
  for (const r of rows) console.log(r.name.padEnd(20) + (r.rawBytes / 1024).toFixed(1).padStart(10) + (r.gzipBytes / 1024).toFixed(1).padStart(10));
  console.log(''.padEnd(20) + '--------'.padStart(10) + '-------'.padStart(10));
  console.log(('core (kernel+host)').padEnd(20) + (doc.totals.coreHostRawBytes / 1024).toFixed(1).padStart(10) + (doc.totals.coreHostGzipBytes / 1024).toFixed(1).padStart(10));
  for (const [k, v] of Object.entries(doc.budgets)) console.log((v.met ? 'MET    ' : 'NOT MET') + ' ' + k + ' (' + (v.valueBytes / 1024).toFixed(1) + ' KB)');
}
if (doc.wasmSections) console.log('wasm sections: ' + doc.wasmSections.map((x) => x.section + ' ' + (x.bytes / 1024).toFixed(1) + 'KB').join(', '));
if (process.argv.includes('--save')) fs.writeFileSync(path.join(ROOT, 'bench/results/' + doc.date + '-size.json'), JSON.stringify(doc, null, 1));
