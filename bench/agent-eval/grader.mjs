#!/usr/bin/env node
// bench/agent-eval/grader.mjs — W7.7 agent eval grader.
// Runs the executable checks for one or all tasks in tasks.json (deterministic, no browser);
// records pass/fail + durations to bench/results/<date>-agent-eval.json.
// Usage: node bench/agent-eval/grader.mjs --list | --task <id> | --all [--json]
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const spec = JSON.parse(fs.readFileSync(path.join(ROOT, 'bench/agent-eval/tasks.json'), 'utf8'));
const args = process.argv.slice(2);
const JSON_OUT = args.includes('--json');
if (args.includes('--list')) { for (const t of spec.tasks) console.log(t.id.padEnd(24) + t.title); process.exit(0); }
const want = args.includes('--task') ? [args[args.indexOf('--task') + 1]] : args.includes('--all') ? spec.tasks.map((t) => t.id) : null;
if (!want) { console.error('usage: grader.mjs --list | --task <id> | --all'); process.exit(2); }
const env = { ...process.env, PATH: (process.env.HOME + '/.local/blood:') + (process.env.PATH || '') };
const results = [];
for (const id of want) {
  const t = spec.tasks.find((x) => x.id === id);
  if (!t) { console.error('grader: unknown task ' + id); process.exit(2); }
  const checks = [];
  for (const cmd of t.checks || []) {
    const t0 = performance.now();
    const r = spawnSync(cmd, { shell: true, cwd: ROOT, env, encoding: 'utf8', timeout: 240000 });
    const ms = +(performance.now() - t0).toFixed(0);
    checks.push({ cmd, ok: r.status === 0, status: r.status, ms, tail: (r.stdout || r.stderr || '').trim().split('\n').slice(-1)[0] });
  }
  const ok = checks.every((c) => c.ok);
  results.push({ id, title: t.title, ok, checks, manualBrowserProbe: t.manualBrowserProbe || null });
  if (!JSON_OUT) console.log((ok ? 'PASS ' : 'FAIL ') + id.padEnd(24) + checks.map((c) => (c.ok ? 'ok' : 'FAIL') + '(' + c.ms + 'ms)').join(' '));
}
const doc = { schema: 'weblood.agent-eval-result/1', date: new Date().toISOString().slice(0, 10), results, passed: results.filter((r) => r.ok).length, total: results.length };
if (JSON_OUT) console.log(JSON.stringify(doc, null, 1));
else { console.log(`agent-eval: ${doc.passed}/${doc.total} tasks pass`); fs.writeFileSync(path.join(ROOT, 'bench/results/' + doc.date + '-agent-eval.json'), JSON.stringify(doc, null, 1)); }
process.exit(doc.passed === doc.total ? 0 : 1);
