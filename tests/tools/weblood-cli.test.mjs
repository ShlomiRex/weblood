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
for (const c of ['version', 'new', 'scan', 'convert', 'three', 'verify', 'build', 'dev', 'test']) assert(help.includes('  ' + c), 'help lists ' + c);
const dev = execFileSync(process.execPath, ['tools/weblood.mjs', 'dev'], { encoding: 'utf8' });
assert(dev.includes('sw-helper.html') && dev.includes('orbit-camera'), 'dev prints server + recipe URLs');
const scan = execFileSync(process.execPath, ['tools/weblood.mjs', 'scan', 'games/games-fps', '--json'], { encoding: 'utf8' });
assert(JSON.parse(scan).scores.b0Ready === true, 'scan passthrough json');
let code = 0;
try { execFileSync(process.execPath, ['tools/weblood.mjs', 'bogus'], { stdio: 'pipe' }); } catch (e) { code = e.status; }
assert.equal(code, 2, 'unknown command exits 2');
// new scaffold into temp dir: generates + verifies ECS files
const tmp = path.join(os.tmpdir(), 'wl-new-' + process.pid);
// --template orbit uses the OrbitControls recipe
const tmpO = path.join(os.tmpdir(), 'wl-new-orbit-' + process.pid);
// --template inspector includes the HUD import
const tmpI = path.join(os.tmpdir(), 'wl-new-insp-' + process.pid);
// --template fps and platformer
for (const [tpl, needle] of [['fps', 'PointerLockControls'], ['platformer', 'platforms']]) {
  const d = path.join(os.tmpdir(), 'wl-new-' + tpl + '-' + process.pid);
  fs.rmSync(d, { recursive: true, force: true });
  execFileSync(process.execPath, ['tools/weblood.mjs', 'new', tpl + '-demo', '--out', d, '--template', tpl], { stdio: 'pipe' });
  const js = fs.readFileSync(path.join(d, 'game.js'), 'utf8');
  assert(js.includes(needle) && js.includes(tpl + '-demo'), tpl + ' template ok');
  assert(fs.existsSync(path.join(d, 'index.html')) && fs.existsSync(path.join(d, 'components.toml')));
  fs.rmSync(d, { recursive: true, force: true });
}
fs.rmSync(tmpI, { recursive: true, force: true });
execFileSync(process.execPath, ['tools/weblood.mjs', 'new', 'insp-demo', '--out', tmpI, '--template', 'inspector'], { stdio: 'pipe' });
assert(fs.readFileSync(path.join(tmpI, 'game.js'), 'utf8').includes('InspectorHud'), 'inspector template game.js');
assert(fs.readFileSync(path.join(tmpI, 'game.js'), 'utf8').includes('insp-demo'), 'inspector template name substituted');
fs.rmSync(tmpI, { recursive: true, force: true });
fs.rmSync(tmpO, { recursive: true, force: true });
execFileSync(process.execPath, ['tools/weblood.mjs', 'new', 'orbit-demo', '--out', tmpO, '--template', 'orbit'], { stdio: 'pipe' });
assert(fs.readFileSync(path.join(tmpO, 'game.js'), 'utf8').includes('OrbitControls'), 'orbit template game.js');
assert(fs.readFileSync(path.join(tmpO, 'game.js'), 'utf8').includes('orbit-demo'), 'orbit template name substituted');
assert(fs.existsSync(path.join(tmpO, 'index.html')) && fs.existsSync(path.join(tmpO, 'components.toml')));
let code2 = 0;
try { execFileSync(process.execPath, ['tools/weblood.mjs', 'new', 'bad-tpl', '--out', path.join(tmpO, 'x'), '--template', 'nope'], { stdio: 'pipe' }); } catch (e) { code2 = e.status; }
assert.equal(code2, 2, 'unknown template exits 2');
fs.rmSync(tmpO, { recursive: true, force: true });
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
