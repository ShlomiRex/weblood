#!/usr/bin/env node
// bench/matrix/report.mjs — W3.5: turn result JSON files (bench/results/**/matrix-*.json or any
// schema-conformant result) into a terminal table + bench/results/summary.json.
// Usage: node bench/matrix/report.mjs [files...]   (default: bench/results/*games-*.json excluded; pass paths)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const files = process.argv.slice(2).map((f) => path.resolve(f));
if (!files.length) { console.error('report: pass result JSON files'); process.exit(2); }
const rows = [];
for (const f of files) {
  const d = JSON.parse(fs.readFileSync(f, 'utf8'));
  if (!d.engines) continue;
  for (const [eng, e] of Object.entries(d.engines)) {
    rows.push({ suite: d.suite, scenario: d.scenario, engine: eng, median: e.stats.median, p95: e.stats.p95, n: e.n, ratio: d.comparison ? (typeof d.comparison.ratio === 'number' ? +d.comparison.ratio.toFixed(3) : null) : null });
  }
}
const pad = (v, n) => String(v).padEnd(n);
console.log(pad('suite', 6) + pad('scenario', 22) + pad('engine', 10) + pad('median', 10) + pad('p95', 10) + pad('n', 7) + 'ratio');
for (const r of rows) console.log(pad(r.suite, 6) + pad(r.scenario, 22) + pad(r.engine, 10) + pad(r.median, 10) + pad(r.p95, 10) + pad(r.n, 7) + (r.ratio ?? ''));
const summary = { generatedBy: 'bench/matrix/report.mjs', files: files.map((f) => path.relative(ROOT, f)), rows };
fs.writeFileSync(path.join(ROOT, 'bench/results/summary.json'), JSON.stringify(summary, null, 1));
console.log('\nwrote bench/results/summary.json (' + rows.length + ' rows)');
