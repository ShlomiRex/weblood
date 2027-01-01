// W5 CLI tests (no browser).
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const v = execFileSync(process.execPath, ['tools/weblood.mjs', 'version'], { encoding: 'utf8' });
const abi = Number((fs.readFileSync('host/web/wl.js', 'utf8').match(/VERSION:\s*(\d+)/) || [])[1]);
assert(v.includes('ABI ' + abi) && v.includes('kernel '), 'version line: ' + v.trim());
const help = execFileSync(process.execPath, ['tools/weblood.mjs', '--help'], { encoding: 'utf8' });
for (const c of ['version', 'new', 'scan', 'convert', 'three', 'verify']) assert(help.includes('  ' + c), 'help lists ' + c);
const scan = execFileSync(process.execPath, ['tools/weblood.mjs', 'scan', 'games/games-fps', '--json'], { encoding: 'utf8' });
assert(JSON.parse(scan).scores.b0Ready === true, 'scan passthrough json');
let code = 0;
try { execFileSync(process.execPath, ['tools/weblood.mjs', 'bogus'], { stdio: 'pipe' }); } catch (e) { code = e.status; }
assert.equal(code, 2, 'unknown command exits 2');
// new scaffold into temp dir: generates + verifies ECS files
const tmp = path.join(os.tmpdir(), 'wl-new-' + process.pid);
fs.rmSync(tmp, { recursive: true, force: true });
const out = execFileSync(process.execPath, ['tools/weblood.mjs', 'new', 'demo-game', '--out', tmp], { encoding: 'utf8' });
assert(out.includes('created at') && out.includes('generated ECS files verified'), 'new output');
for (const f of ['components.toml', 'src/main.blood', 'README.md', 'index.html', 'game.js', 'gen/queries.blood', 'gen/systems.blood', 'gen/comp_ids.blood']) assert(fs.existsSync(path.join(tmp, f)), 'created ' + f);
assert(fs.readFileSync(path.join(tmp, 'game.js'), 'utf8').includes('demo-game'), 'template game.js substituted name');
assert(fs.readFileSync(path.join(tmp, 'index.html'), 'utf8').includes('demo-game'), 'template index.html substituted title');
// bad name rejected
code = 0;
try { execFileSync(process.execPath, ['tools/weblood.mjs', 'new', 'Bad_Name', '--out', path.join(tmp, 'x')], { stdio: 'pipe' }); } catch (e) { code = e.status; }
assert.equal(code, 2, 'bad project name exits 2');
fs.rmSync(tmp, { recursive: true, force: true });
console.log('weblood-cli.test.mjs: all assertions passed');
