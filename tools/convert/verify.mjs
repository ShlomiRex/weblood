#!/usr/bin/env node
// tools/convert/verify.mjs — W6.4 (offline part): verify a B2 conversion scaffold (and optional B0 manifest).
// Checks (deterministic, no browser):
//   1. conversion-report.json exists + schema + counts consistent with items
//   2. components.toml exists and `gen_ecs --dir <converted> --check` is clean (generates if needed)
//   3. src/main.blood exists; every flagged manual API is referenced as a TODO comment
//   4. optional: <project-dir>/UNMODIFIED.sha256 verifies (sha256 of each file matches)
// Writes <converted>/verification.json; exit 0 if all run checks pass, 1 otherwise.
// Usage: node tools/convert/verify.mjs --converted <dir> [--project <three-dir>] [--json]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const argv = process.argv.slice(2);
const opt = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const conv = opt('--converted');
const proj = opt('--project');
if (!conv) { console.error('usage: verify.mjs --converted <dir> [--project <three-dir>] [--json]'); process.exit(2); }
const C = path.resolve(conv);
const checks = [];
const add = (id, ok, detail) => { checks.push({ id, ok, detail }); };
const repPath = path.join(C, 'conversion-report.json');
let rep = null;
try { rep = JSON.parse(fs.readFileSync(repPath, 'utf8')); } catch (e) { add('report', false, 'missing/unparseable conversion-report.json'); }
if (rep) {
  add('report', rep.schema === 'weblood.conversion-report/1', 'schema ' + rep.schema);
  const sum = rep.items.reduce((s, i) => s + i.count, 0);
  add('report_counts', sum === rep.counts.total, `items sum ${sum} == total ${rep.counts.total}`);
}
const manifest = path.join(C, 'components.toml');
add('manifest', fs.existsSync(manifest), 'components.toml present');
if (fs.existsSync(manifest)) {
  const gen = spawnSync(process.execPath, [path.join(ROOT, 'scripts/gen_ecs.mjs'), '--dir', C], { encoding: 'utf8' });
  const chk = spawnSync(process.execPath, [path.join(ROOT, 'scripts/gen_ecs.mjs'), '--dir', C, '--check'], { encoding: 'utf8' });
  add('gen_ecs', gen.status === 0 && chk.status === 0, (chk.stdout || chk.stderr || '').trim().split('\n').slice(-1)[0]);
}
const mainB = path.join(C, 'src', 'main.blood');
if (fs.existsSync(mainB) && rep) {
  const src = fs.readFileSync(mainB, 'utf8');
  const missing = rep.manualTasks.filter((t) => !src.includes(t.api));
  add('manual_todos', missing.length === 0, missing.length ? 'missing TODO for: ' + missing.map((t) => t.api).join(', ') : rep.manualTasks.length + ' manual APIs cited');
} else add('manual_todos', false, 'src/main.blood missing');
if (proj) {
  const mf = path.join(path.resolve(proj), 'UNMODIFIED.sha256');
  if (fs.existsSync(mf)) {
    let bad = 0, n = 0;
    for (const line of fs.readFileSync(mf, 'utf8').split('\n').filter(Boolean)) {
      const [hash, ...rest] = line.split(/\s+/); const rel = rest.join(' '); const f = path.join(path.resolve(proj), rel); n++;
      if (!fs.existsSync(f) || crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex') !== hash) bad++;
    }
    add('b0_manifest', bad === 0, `${n - bad}/${n} files match UNMODIFIED.sha256`);
  } else add('b0_manifest', false, 'no UNMODIFIED.sha256 in project dir');
}
const doc = { schema: 'weblood.conversion-verify/1', converted: path.relative(ROOT, C) || '.', project: proj || null, checks, passed: checks.filter((c) => c.ok).length, total: checks.length, ok: checks.every((c) => c.ok) };
fs.writeFileSync(path.join(C, 'verification.json'), JSON.stringify(doc, null, 1));
if (argv.includes('--json')) console.log(JSON.stringify(doc, null, 1));
else { for (const c of checks) console.log((c.ok ? 'ok   ' : 'FAIL ') + c.id.padEnd(14) + (c.detail || '')); console.log(`convert-verify: ${doc.passed}/${doc.total} checks pass`); }
process.exit(doc.ok ? 0 : 1);
