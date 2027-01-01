// W6.2/W6.3 slice-1 converter tests (no browser, no writes inside the repo).
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wl-conv-'));
const out = execFileSync(process.execPath, ['tools/convert/convert.mjs', 'games/games-fps', '--out', tmp], { encoding: 'utf8' });
assert(out.includes('scaffold written'), 'scaffold message');
const rep = JSON.parse(fs.readFileSync(path.join(tmp, 'conversion-report.json'), 'utf8'));
assert.equal(rep.schema, 'weblood.conversion-report/1');
assert(rep.items.length >= 3, 'has API items');
assert(rep.counts.auto > 0 && rep.counts.autoPct > 0 && rep.counts.autoPct <= 100, 'auto percentage in range: ' + rep.counts.autoPct);
assert(Array.isArray(rep.manualTasks) && rep.manualTasks.length >= 1, 'manual tasks listed');
assert(rep.manualTasks.some((t) => t.api === 'PhysicsAddon'), 'games-fps physics addon flagged');
assert(fs.existsSync(path.join(tmp, 'conversion-report.md')), 'md report');
assert(fs.existsSync(path.join(tmp, 'components.toml')), 'manifest emitted');
assert(fs.existsSync(path.join(tmp, 'src/main.blood')), 'blood stub emitted');
assert(fs.readFileSync(path.join(tmp, 'src/main.blood'), 'utf8').includes('TODO'), 'manual TODOs in blood stub');
// emitted manifest is valid for gen_ecs (generates + --check passes)
execFileSync(process.execPath, ['scripts/gen_ecs.mjs', '--dir', tmp], { stdio: 'pipe' });
const chk = execFileSync(process.execPath, ['scripts/gen_ecs.mjs', '--dir', tmp, '--check'], { encoding: 'utf8' });
assert(chk.includes('ok ('), 'gen_ecs --check passes on emitted manifest');
// report-only mode writes no scaffold
const tmp2 = fs.mkdtempSync(path.join(os.tmpdir(), 'wl-conv-r-'));
execFileSync(process.execPath, ['tools/convert/convert.mjs', 'games/games-fps', '--out', tmp2, '--mode', 'report'], { stdio: 'pipe' });
assert(fs.existsSync(path.join(tmp2, 'conversion-report.json')));
assert(!fs.existsSync(path.join(tmp2, 'components.toml')), 'report mode emits no manifest');
fs.rmSync(tmp, { recursive: true, force: true }); fs.rmSync(tmp2, { recursive: true, force: true });
console.log('convert.test.mjs: all assertions passed');
