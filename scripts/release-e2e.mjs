#!/usr/bin/env node
// scripts/release-e2e.mjs — §15 L12: release packaging check on top of the offline e2e harness.
// Steps: run scripts/e2e.mjs (L0-L9), verify required release artifacts exist and agree on the ABI
// version, report sizes, write bench/results/<date>-release-e2e.json, exit 1 on any failure.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const ABI_HOST = Number((read('host/web/wl.js').match(/VERSION:\s*(\d+)/) || [])[1]);
const wgpuSrc = read('host/web/wl_wgpu.js');
const ABI_WGPU = (/import \{ ABI \} from '\.\/wl\.js'/.test(wgpuSrc) && /w\.e\.wl_version\(\)/.test(wgpuSrc)) ? ABI_HOST : NaN;   // follows the kernel export, no own constant
const ABI_ROOT = Number((read('kernel/root.blood').match(/pub fn version\(\) -> u32 \{ (\d+)u32 \}/) || [])[1]);
const ABI_DOC = Number((read('docs/ABI.md').match(/ABI v(\d+)/) || [])[1]);
const REQUIRED = [
  'host/web/wl.wasm', 'host/web/wl.js', 'host/web/wl_wgpu.js', 'host/web/wl_controls.js', 'host/web/wl_hud.js',
  'host/web/wl_scene_bridge.js', 'games/three-compat/three.module.js', 'scripts/build-kernel.sh',
  'kernel/ecs/components.toml', 'docs/ABI.md', 'docs/PLAN_BEVY_TRANSITION.md', 'docs/STATUS.md',
  'site/llms.txt', 'site/llms-full.txt', 'templates/minimal/game.js', 'templates/orbit/game.js', 'templates/inspector/game.js',
  'play-weblood-games-fps.html', 'play-weblood-cannon-fps.html', 'play-weblood-turbo.html', 'play-weblood-catapult.html', 'play-weblood-sunny.html',
];
const checks = [];
const add = (id, ok, detail) => { checks.push({ id, ok, detail }); if (!ok) console.log('FAIL ' + id + ': ' + detail); };
const e2e = spawnSync(process.execPath, [path.join(ROOT, 'scripts/e2e.mjs')], { cwd: ROOT, encoding: 'utf8', timeout: 600000 });
add('e2e_offline', e2e.status === 0, (e2e.stdout || '').trim().split('\n').slice(-1)[0]);
add('abi_mirrors_agree', ABI_HOST === ABI_WGPU && ABI_HOST === ABI_ROOT && ABI_HOST === ABI_DOC, `host=${ABI_HOST} wgpu=${ABI_WGPU} kernel=${ABI_ROOT} doc=${ABI_DOC}`);
for (const f of REQUIRED) add('artifact:' + f, fs.existsSync(path.join(ROOT, f)), fs.existsSync(path.join(ROOT, f)) ? '' : 'missing');
const sz = fs.statSync(path.join(ROOT, 'host/web/wl.wasm')).size;
add('kernel_size_gate', sz < 163840, sz + ' bytes (< 160 KB per user sign-off 2027-01-02; performance-only gate)');
const doc = { schema: 'weblood.release-e2e/1', date: new Date().toISOString().slice(0, 10), abi: ABI_HOST, kernelBytes: sz, checks, passed: checks.filter((c) => c.ok).length, total: checks.length, ok: checks.every((c) => c.ok) };
fs.writeFileSync(path.join(ROOT, 'bench/results/' + doc.date + '-release-e2e.json'), JSON.stringify(doc, null, 1));
console.log(`release-e2e: ${doc.passed}/${doc.total} checks pass · ABI ${doc.abi} · kernel ${sz} B`);
process.exit(doc.ok ? 0 : 1);
