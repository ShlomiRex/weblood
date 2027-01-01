#!/usr/bin/env node
// scripts/doc-walkthrough.mjs — W7.4: execute the commands from docs/agents/* on the current checkout
// and assert their documented outputs (non-destructive: dry-run/no-write modes only, no servers).
// Usage: node scripts/doc-walkthrough.mjs [--verbose]
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SPEC = [
  // [doc section, command, expected substrings]
  ['README bootstrap', 'node scripts/gen_ecs.mjs --check', ['ok (' ]],
  ['README bootstrap', 'node scripts/gen-agent-docs.mjs --check-release', ['ok (ABI']],
  ['README bootstrap', 'node tests/abi/abi-contract.mjs', ['passed, 0 failed']],
  ['README bootstrap', 'node scripts/doctest.mjs --fast', ['0 failed']],
  ['convert-threejs B0 scanner', 'node tools/convert/scan.mjs games/games-fps --json', ['"b0Ready": true', '"b1Auto"']],
  ['convert-threejs B0 launcher', 'node tools/convert/weblood-three.mjs games/games-fps --dry-run', ['[dry-run]', '/games/games-fps/index.html', 'play-weblood-games-fps.html']],
  ['write-a-game-blood verify', 'node bench/ecs.js --n 10000 --iters 5', ['budget §12.1 (fixed-step 10k)', 'MET']],
  ['write-a-game-blood verify', 'node bench/matrix/stats.test.mjs', ['all assertions passed']],
  ['agent eval', 'node bench/agent-eval/grader.mjs --list', ['gates_kernel_tests', 'convert_threejs_b0']],
];
const env = { ...process.env, PATH: (process.env.HOME + '/.local/blood:') + (process.env.PATH || '') };
let fails = 0;
for (const [section, cmd, needles] of SPEC) {
  const r = spawnSync(cmd, { shell: true, cwd: ROOT, env, encoding: 'utf8', timeout: 180000 });
  const out = (r.stdout || '') + (r.stderr || '');
  const missing = needles.filter((n) => !out.includes(n));
  const ok = r.status === 0 && missing.length === 0;
  if (!ok) fails++;
  console.log((ok ? 'ok   ' : 'FAIL ') + section.padEnd(28) + cmd + (missing.length ? '  (missing: ' + missing.join(' | ') + ')' : ''));
  if (!ok && process.argv.includes('--verbose')) console.log(out.slice(0, 600));
}
console.log('doc-walkthrough: ' + (SPEC.length - fails) + '/' + SPEC.length + ' commands verified');
process.exit(fails ? 1 : 0);
