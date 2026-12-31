// Checksum gate: the wasm kernel must reproduce every pinned hash in bench/sums.tsv.
// Native parity is enforced separately by `blood test` (same constants pinned there).
//   node bench/check-sums.mjs
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const rows = fs.readFileSync('bench/sums.tsv', 'utf8').trim().split('\n');
let ok = true;
for (const row of rows) {
  const [name, hash] = row.split('\t');
  if (!name || name.startsWith('#')) continue;
  const steps = Number((row.match(/steps=(\d+)/) || [])[1] || 600);
  const out = JSON.parse(execFileSync(process.execPath, ['bench/hash.mjs', 'host/web/wl.wasm', String(steps)], { encoding: 'utf8' }));
  const match = out.hash_dec === hash;
  console.log(`${match ? 'ok  ' : 'FAIL'} ${name}: wasm=${out.hash_dec} pinned=${hash}`);
  if (!match) ok = false;
}
process.exit(ok ? 0 : 1);
