#!/usr/bin/env node
// scripts/convert-corpus.mjs — W6.5 (slice): run the deterministic converter (report mode) over the
// vendored three.js corpus and record the scorecard. Read-only on games/** (reports go to a temp dir).
// Usage: node scripts/convert-corpus.mjs [--json] [--save]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CORPUS = ['games/games-fps', 'games/cannon-fps', 'games/turbo-tour', 'games/catapult-blade', 'games/sunny-meadow'];
const rows = [];
for (const rel of CORPUS) {
  const dir = path.join(ROOT, rel);
  if (!fs.existsSync(path.join(dir, 'index.html'))) { rows.push({ project: rel, error: 'no index.html' }); continue; }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wl-corpus-'));
  try {
    execFileSync(process.execPath, [path.join(ROOT, 'tools/convert/convert.mjs'), dir, '--out', tmp, '--mode', 'report'], { stdio: 'pipe' });
    const r = JSON.parse(fs.readFileSync(path.join(tmp, 'conversion-report.json'), 'utf8'));
    rows.push({
      project: rel, files: r.three && r.three.builds ? r.three.builds : null, three: r.three.version,
      flags: Object.keys(r.flags || {}), b0: r.modes.b0,
      autoPct: r.counts.autoPct, total: r.counts.total, manualApis: r.manualTasks.map((t) => t.api),
      notes: r.notes,
    });
  } catch (e) { rows.push({ project: rel, error: String(e.message || e).slice(0, 200) }); }
  fs.rmSync(tmp, { recursive: true, force: true });
}
const doc = { schema: 'weblood.convert-corpus/1', date: new Date().toISOString().slice(0, 10), rows };
if (process.argv.includes('--json')) console.log(JSON.stringify(doc, null, 1));
else {
  console.log('project'.padEnd(22) + 'three'.padEnd(8) + 'auto%'.padEnd(8) + 'uses'.padEnd(7) + 'flags'.padEnd(18) + 'manual APIs');
  for (const r of rows) {
    if (r.error) { console.log(r.project.padEnd(22) + 'ERROR ' + r.error); continue; }
    console.log(r.project.padEnd(22) + String(r.three || '-').padEnd(8) + String(r.autoPct).padEnd(8) + String(r.total).padEnd(7) + (r.flags.join(',') || '-').padEnd(18) + r.manualApis.join(', '));
  }
}
if (process.argv.includes('--save')) fs.writeFileSync(path.join(ROOT, 'bench/results/' + doc.date + '-convert-corpus.json'), JSON.stringify(doc, null, 1));
