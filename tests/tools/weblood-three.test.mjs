// W6.1 B0 launcher tests (no browser, no writes in dry-run).
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const out = execFileSync(process.execPath, ['tools/convert/weblood-three.mjs', 'games/games-fps', '--dry-run'], { encoding: 'utf8' });
assert(out.includes('http://127.0.0.1:8132/games/games-fps/index.html'), 'before URL printed');
assert(out.includes('play-weblood-games-fps.html'), 'after play page printed');
assert(out.includes('UNMODIFIED.sha256'), 'manifest mentioned');
// outside the repo -> exit 2
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wl-b0-'));
fs.writeFileSync(path.join(tmp, 'index.html'), '<!doctype html>');
let code = 0;
try { execFileSync(process.execPath, ['tools/convert/weblood-three.mjs', tmp], { stdio: 'pipe' }); } catch (e) { code = e.status; }
assert.equal(code, 2, 'outside-repo project rejected with exit 2');
// missing index.html inside the repo path style -> exit 2 (temp dir inside repo)
const inside = 'tests/.tmp-b0-' + process.pid;
fs.mkdirSync(inside, { recursive: true });
code = 0;
try { execFileSync(process.execPath, ['tools/convert/weblood-three.mjs', inside], { stdio: 'pipe' }); } catch (e) { code = e.status; }
fs.rmSync(inside, { recursive: true, force: true });
assert.equal(code, 2, 'dir without index.html rejected');
fs.rmSync(tmp, { recursive: true, force: true });
console.log('weblood-three.test.mjs: all assertions passed');
