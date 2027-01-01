#!/usr/bin/env node
// scripts/e2e.mjs — §15 end-to-end harness (offline/local slice; browser L10-L12 land separately).
// Runs every deterministic gate in order, prints a table, writes bench/results/<date>-e2e.json.
// Levels: L0 kernel build · L1 kernel tests · L2 ABI contract · L3 doc drift/doctest ·
//         L4 pins (checksum+golden) · L5 game manifests · L6 determinism (hash/sums/replay) ·
//         L7 tool tests (CLI/converter/scan/corpus/bench-matrix) · L8 agent-eval grader · L9 budgets (size/micro).
// Usage: node scripts/e2e.mjs [--json] [--fast]
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FAST = process.argv.includes('--fast');
const env = { ...process.env, PATH: (process.env.HOME + '/.local/blood:') + (process.env.PATH || '') };
const LEVELS = [
  ['L0', 'kernel build (0 imports, exports, gate)', 'sh scripts/build-kernel.sh'],
  ['L1', 'kernel tests (blood test)', 'blood test'],
  ['L2', 'ABI contract (all exports valid+edge)', 'node tests/abi/abi-contract.mjs'],
  ['L3', 'doc drift + doctest + walkthrough', 'node scripts/gen_ecs.mjs --check && node scripts/gen-agent-docs.mjs --check && node scripts/gen-agent-docs.mjs --check-release && node scripts/gen-llms.mjs --check && node scripts/doctest.mjs --fast && node scripts/doc-walkthrough.mjs'],
  ['L4', 'pins: checksum + native golden + tests', 'sh scripts/check-pins.sh'],
  ['L5', 'games/** unmodified manifests', 'sh scripts/check-game-unmodified.sh'],
  ['L6', 'determinism: hash(600) + check-sums + replay', 'node bench/hash.mjs host/web/wl.wasm 600 && node bench/check-sums.mjs && node bench/replay-check.mjs'],
  ['L7', 'tool tests: CLI, scanner, converter, verify, corpus, matrix', 'node tests/tools/weblood-cli.test.mjs && node tests/tools/scan.test.mjs && node tests/tools/weblood-three.test.mjs && node tests/tools/convert.test.mjs && node tests/tools/convert-verify.test.mjs && node bench/matrix/stats.test.mjs && node bench/matrix/runner.test.mjs'],
  ['L8', 'agent-eval grader (fast gates)', 'node bench/agent-eval/grader.mjs --task gates_kernel_tests --task gates_abi_contract --task gates_docs_drift --task protected_games'],
  ['L9', 'budgets: size + ECS micro (10k<=0.35ms)', 'node bench/size.mjs --json >/dev/null && node bench/ecs.js --n 10000 --iters 10'],
];
const rows = [];
let failed = 0;
for (const [lvl, name, cmd] of LEVELS) {
  if (FAST && ['L6', 'L8'].includes(lvl)) { rows.push({ lvl, name, ok: null, ms: 0, skipped: true }); continue; }
  const t0 = performance.now();
  const r = spawnSync(cmd, { shell: true, cwd: ROOT, env, encoding: 'utf8', timeout: 300000 });
  const ms = +(performance.now() - t0).toFixed(0);
  const ok = r.status === 0;
  if (!ok) failed++;
  rows.push({ lvl, name, ok, ms, tail: ok ? null : ((r.stdout || '') + (r.stderr || '')).trim().split('\n').slice(-3).join(' | ').slice(0, 300) });
}
if (process.argv.includes('--json')) console.log(JSON.stringify({ schema: 'weblood.e2e/1', date: new Date().toISOString().slice(0, 10), rows, failed }, null, 1));
else {
  console.log('weblood e2e (offline levels)');
  for (const r of rows) console.log((r.ok === null ? 'skip' : r.ok ? 'ok  ' : 'FAIL') + ' ' + r.lvl + ' ' + String(r.ms).padStart(6) + 'ms  ' + r.name + (r.tail ? '\n        ' + r.tail : ''));
  console.log(`e2e: ${rows.filter((r) => r.ok).length}/${rows.filter((r) => r.ok !== null).length} levels pass${failed ? ' (' + failed + ' FAILED)' : ''}`);
  const doc = { schema: 'weblood.e2e/1', date: new Date().toISOString().slice(0, 10), rows, failed };
  fs.writeFileSync(path.join(ROOT, 'bench/results/' + doc.date + '-e2e.json'), JSON.stringify(doc, null, 1));
}
process.exit(failed ? 1 : 0);
