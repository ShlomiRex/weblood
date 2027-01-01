// W6.4 (offline) conversion verification harness tests.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wl-cv-'));
execFileSync(process.execPath, ['tools/convert/convert.mjs', 'games/games-fps', '--out', tmp], { stdio: 'pipe' });
const out = execFileSync(process.execPath, ['tools/convert/verify.mjs', '--converted', tmp, '--project', 'games/games-fps'], { encoding: 'utf8' });
assert(out.includes('6/6 checks pass'), 'all checks pass: ' + out.trim());
const v = JSON.parse(fs.readFileSync(path.join(tmp, 'verification.json'), 'utf8'));
assert.equal(v.ok, true);
assert(v.checks.find((c) => c.id === 'gen_ecs').ok, 'gen_ecs check');
assert(v.checks.find((c) => c.id === 'b0_manifest').detail.includes('9/9'), 'manifest 9/9');
// tampering with the copied manifest is caught: corrupt a sha line by editing a file? (never edit games/**) —
// instead copy manifest to temp project and alter one file there.
const proj = fs.mkdtempSync(path.join(os.tmpdir(), 'wl-proj-'));
fs.writeFileSync(path.join(proj, 'a.txt'), 'hello');
const h = (await import('node:crypto')).createHash('sha256').update('hello').digest('hex');
fs.writeFileSync(path.join(proj, 'UNMODIFIED.sha256'), h + '  a.txt\n');
fs.writeFileSync(path.join(proj, 'a.txt'), 'tampered');
let code = 0;
try { execFileSync(process.execPath, ['tools/convert/verify.mjs', '--converted', tmp, '--project', proj], { stdio: 'pipe' }); } catch (e) { code = e.status; }
assert.equal(code, 1, 'tampered manifest fails verification');
fs.rmSync(tmp, { recursive: true, force: true }); fs.rmSync(proj, { recursive: true, force: true });
console.log('convert-verify.test.mjs: all assertions passed');
