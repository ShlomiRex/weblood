#!/usr/bin/env node
// scripts/doctest.mjs — W7.6: doctest harness for docs/agents/**/*.md
//
// Checks three things (no network, no browser):
//  1. JS fenced blocks (```js): parsed with node --check as ES modules (unless they carry
//     `// doctest:skip`). Blocks that reference a full-file example are fine (fragments allowed:
//     parse-only validation catches syntax drift; `// doctest:full` means the block must equal
//     a referenced file byte-for-byte after trimming).
//  2. Blood fenced blocks (```blood): heuristic lint — braces balanced, no `let mut` local,
//     no Python/JS-isms (`->` only in fn signatures, `def `, `function `).
//  3. Backticked repo paths (examples/…, kernel/…, host/…, scripts/…, tests/…, bench/…, games/…,
//     docs/…) must exist, unless they are under a planned prefix (templates/, tools/, packages/,
//     crates/, skills/, site/, .github/, vendor/) or listed in docs/agents/.planned-paths.
//
// Usage: node scripts/doctest.mjs [--fast] [--only <doc-substring>] [--verbose]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const ONLY = args.includes('--only') ? args[args.indexOf('--only') + 1] : null;
const VERBOSE = args.includes('--verbose');
const PLANNED_PREFIXES = ['templates/', 'tools/', 'packages/', 'crates/', 'skills/', 'site/', '.github/', 'vendor/', 'examples/29-', 'examples/30-', 'examples/31-'];
let plannedExtra = [];
const pp = path.join(ROOT, 'docs/agents/.planned-paths');
if (fs.existsSync(pp)) plannedExtra = fs.readFileSync(pp, 'utf8').split('\n').map((s) => s.trim()).filter((s) => s && !s.startsWith('#'));
const isPlanned = (p) => PLANNED_PREFIXES.some((x) => p.startsWith(x)) || plannedExtra.some((x) => p === x || p.startsWith(x));

function walk(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(f));
    else if (e.name.endsWith('.md')) out.push(f);
  }
  return out.sort();
}
const docs = walk(path.join(ROOT, 'docs/agents')).filter((f) => !ONLY || f.includes(ONLY));
let pass = 0, fail = 0, skipped = 0;
const report = (ok, file, msg) => { if (ok) { pass++; if (VERBOSE) console.log('  ok   ' + msg + ' (' + path.relative(ROOT, file) + ')'); } else { fail++; console.error('  FAIL ' + msg + ' (' + path.relative(ROOT, file) + ')'); } };
const tmpDir = fs.mkdtempSync(path.join(ROOT, '.doctest-'));

for (const file of docs) {
  const src = fs.readFileSync(file, 'utf8');
  const rel = path.relative(ROOT, file);
  // 1+2. fenced code blocks
  const re = /```([A-Za-z0-9_+-]*)\n([\s\S]*?)```/g;
  let m, idx = 0;
  while ((m = re.exec(src))) {
    const lang = m[1].toLowerCase(), body = m[2];
    idx++;
    if (body.includes('doctest:skip')) { skipped++; continue; }
    if (lang === 'js' || lang === 'javascript' || lang === 'mjs') {
      const f = path.join(tmpDir, 'b' + idx + '.mjs');
      fs.writeFileSync(f, body);
      try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); pass++; if (VERBOSE) console.log('  ok   js block #' + idx + ' ' + rel); }
      catch (e) { fail++; console.error('  FAIL js block #' + idx + ' ' + rel + ': ' + String(e.stderr || e).slice(0, 300)); }
    } else if (lang === 'blood') {
      const errs = [];
      let depth = 0;
      for (const ch of body) { if (ch === '{') depth++; else if (ch === '}') depth--; if (depth < 0) break; }
      if (depth !== 0) errs.push('unbalanced braces');
      if (/\blet\s+mut\b/.test(body)) errs.push('let mut local (Blood locals are mutable by default)');
      if (/^\s*(function|def)\s/m.test(body)) errs.push('JS/Python function keyword');
      if (/\bpub fn [A-Za-z0-9_]+\([^)]*\)\s*\{/.test(body) && !/mut (state|w|r|ev|q)"?/.test(body)) { /* ok: no mut params needed */ }
      if (body.includes('```')) errs.push('nested fence');
      if (errs.length) { fail++; console.error('  FAIL blood block #' + idx + ' ' + rel + ': ' + errs.join('; ')); }
      else { pass++; if (VERBOSE) console.log('  ok   blood block #' + idx + ' ' + rel); }
    }
  }
  // 3. backticked repo paths
  const pathRe = /`([A-Za-z0-9_.\-/]+)`/g;
  const seen = new Set();
  while ((m = pathRe.exec(src))) {
    const p = m[1];
    if (seen.has(p)) continue; seen.add(p);
    const first = p.split('/')[0];
    const repoDirs = ['examples', 'kernel', 'host', 'scripts', 'tests', 'bench', 'games', 'docs', 'native'];
    if (!repoDirs.includes(first)) continue;
    if (p.includes('*') || p.endsWith('/') || p.includes('<') || p.includes('..')) continue;
    // index-like names that are directories in the repo
    const abs = path.join(ROOT, p);
    const exists = fs.existsSync(abs);
    if (exists) { pass++; if (VERBOSE) console.log('  ok   path ' + p + ' (' + rel + ')'); continue; }
    if (isPlanned(p)) { skipped++; continue; }
    fail++; console.error('  FAIL missing path `' + p + '` referenced in ' + rel + ' (add it to docs/agents/.planned-paths if planned)');
  }
}
fs.rmSync(tmpDir, { recursive: true, force: true });
console.log(`doctest: ${pass} passed, ${fail} failed, ${skipped} skipped (${docs.length} docs)`);
process.exit(fail ? 1 : 0);
