#!/usr/bin/env node
// tools/weblood.mjs — W5 (slice): unified `weblood` CLI for the authoring/conversion tools shipped so far.
//   weblood version                          ABI version + tool versions
//   weblood new <name> [--out <dir>]         create a project scaffold (components.toml + src/main.blood + README) and generate its ECS files
//   weblood scan <dir> [--json]              three.js compat scanner (tools/convert/scan.mjs)
//   weblood convert <dir> --out <dir> [...]  conversion report + B2 scaffold (tools/convert/convert.mjs)
//   weblood three <dir> [--dry-run]          B0 launcher for an unmodified three.js project (tools/convert/weblood-three.mjs)
//   weblood verify [--task <id> | --all]     run the agent-eval grader (bench/agent-eval/grader.mjs --all default)
// Exit codes: 0 ok, 2 usage/unknown command, otherwise the child command's exit code.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const cmd = argv[0];
const run = (script, args) => { const r = spawnSync(process.execPath, [path.join(ROOT, script), ...args], { stdio: 'inherit' }); process.exit(r.status ?? 1); };
const abi = Number((fs.readFileSync(path.join(ROOT, 'host/web/wl.js'), 'utf8').match(/VERSION:\s*(\d+)/) || [])[1] || 0);
const HELP = `weblood — Blood-native web engine toolkit (ABI ${abi})
usage: weblood <command> [args]
  version                        print ABI + kernel info
  new <name> [--out <dir>] [--template minimal|orbit|inspector|fps|platformer]   scaffold a runnable project + run gen_ecs --dir
  scan <dir> [--json]            static three.js compatibility scanner
  convert <dir> --out <dir>      conversion report + B2 scaffold (--mode report|scaffold)
  three <dir> [--dry-run]        make an unmodified three.js project playable on weblood (B0)
  build                          build the kernel wasm (scripts/build-kernel.sh: 0 imports, export list, size gate)
  dev                            print the local server + play URLs (add --serve to run python http.server on :8131)
  test                           run the fast gates: blood test, ABI contract, doc drift/doctest
  verify [--task <id> | --all]   run the agent-eval grader checks
`;
if (!cmd || cmd === '--help' || cmd === '-h' || cmd === 'help') { console.log(HELP); process.exit(cmd ? 0 : 2); }
if (cmd === 'version') {
  const bytes = fs.existsSync(path.join(ROOT, 'host/web/wl.wasm')) ? fs.statSync(path.join(ROOT, 'host/web/wl.wasm')).size : 0;
  console.log(`weblood cli 1 · ABI ${abi} · kernel ${bytes} bytes`);
  process.exit(0);
}
if (cmd === 'scan') run('tools/convert/scan.mjs', argv.slice(1));
if (cmd === 'convert') run('tools/convert/convert.mjs', argv.slice(1));
if (cmd === 'three') run('tools/convert/weblood-three.mjs', argv.slice(1));
if (cmd === 'verify') run('bench/agent-eval/grader.mjs', argv.slice(1).length ? argv.slice(1) : ['--all']);
if (cmd === 'build') {
  const r = spawnSync('sh', [path.join(ROOT, 'scripts/build-kernel.sh')], { stdio: 'inherit', cwd: ROOT });
  process.exit(r.status ?? 1);
}
if (cmd === 'dev') {
  console.log('serve the repo root, then visit http://127.0.0.1:8131/sw-helper.html once before any play page:');
  console.log('  cd ' + ROOT + ' && python3 -m http.server 8131');
  console.log('recipes:');
  console.log('  http://127.0.0.1:8131/examples/agent-recipes/hello-ecs/index.html');
  console.log('  http://127.0.0.1:8131/examples/agent-recipes/changed-ticks/index.html');
  console.log('  http://127.0.0.1:8131/examples/agent-recipes/orbit-camera/index.html');
  console.log('  http://127.0.0.1:8131/examples/28-ecs-world/index.html');
  if (argv.includes('--serve')) { const r = spawnSync('python3', ['-m', 'http.server', '8131'], { stdio: 'inherit', cwd: ROOT }); process.exit(r.status ?? 0); }
  process.exit(0);
}
if (cmd === 'test') {
  const env = { ...process.env, PATH: (process.env.HOME + '/.local/blood:') + (process.env.PATH || '') };
  const steps = [['blood test', 'blood test'], ['abi-contract', 'node tests/abi/abi-contract.mjs'], ['gen_ecs --check', 'node scripts/gen_ecs.mjs --check'], ['gen-agent-docs --check', 'node scripts/gen-agent-docs.mjs --check'], ['gen-agent-docs --check-release', 'node scripts/gen-agent-docs.mjs --check-release'], ['gen-llms --check', 'node scripts/gen-llms.mjs --check'], ['doctest', 'node scripts/doctest.mjs --fast']];
  let bad = 0;
  for (const [label, c] of steps) {
    const r = spawnSync(c, { shell: true, cwd: ROOT, env, encoding: 'utf8', timeout: 240000 });
    const ok = r.status === 0;
    if (!ok) bad++;
    console.log((ok ? 'ok   ' : 'FAIL ') + label);
    if (!ok) console.log(((r.stdout || '') + (r.stderr || '')).slice(-400));
  }
  console.log('weblood test: ' + (steps.length - bad) + '/' + steps.length + ' gates pass');
  process.exit(bad ? 1 : 0);
}
if (cmd === 'new') {
  const rest = argv.slice(1);
  const optVal = (n) => { const i = rest.indexOf(n); return i >= 0 ? rest[i + 1] : null; };
  const name = rest.filter((a, i) => !a.startsWith('--') && rest[i - 1] !== '--out')[0];
  if (!name || !/^[a-z0-9][a-z0-9-]*$/.test(name)) { console.error('weblood new: name must be lowercase [a-z0-9-]'); process.exit(2); }
  const tpl = optVal('--template') || 'minimal';
  if (!['minimal', 'orbit', 'inspector', 'fps', 'platformer'].includes(tpl)) { console.error('weblood new: unknown template "' + tpl + '" (minimal | orbit | inspector | fps | platformer)'); process.exit(2); }
  const outOpt = optVal('--out');
  const out = outOpt ? path.resolve(outOpt) : path.join(ROOT, 'games', name);
  if (fs.existsSync(out) && fs.readdirSync(out).length) { console.error('weblood new: target not empty: ' + out); process.exit(2); }
  fs.mkdirSync(path.join(out, 'src'), { recursive: true });
  // runnable page + game loop from templates/minimal (copy of the browser-verified hello-ecs recipe)
  const tplDir = path.join(ROOT, 'templates', tpl);
  for (const f of ['index.html', 'game.js']) {
    const src = fs.readFileSync(path.join(tplDir, f), 'utf8').replaceAll('__NAME__', name).replaceAll('__TITLE__', name + ' — weblood');
    fs.writeFileSync(path.join(out, f), src);
  }
  fs.writeFileSync(path.join(out, 'components.toml'), `# ${name} — ECS manifest (weblood new). Full core manifest: kernel/ecs/components.toml\nversion = 1\n\n[[component]]\nname = "Position"\nfields = ["x", "y", "z"]\ndefault = [0.0, 0.0, 0.0]\n\n[[component]]\nname = "Velocity"\nfields = ["x", "y", "z"]\ndefault = [0.0, 0.0, 0.0]\n\n[[query]]\nname = "Movers"\nreads = ["Velocity"]\nwrites = ["Position"]\n\n[[prefab]]\nname = "Actor"\ncomponents = ["Position", "Velocity"]\n\n[[system]]\nname = "move_movers"\nset = "FixedUpdate"\nreads = ["Velocity"]\nwrites = ["Position"]\nimpl = "wl.ecs.systems.move_posvel"\n`);
  fs.writeFileSync(path.join(out, 'src', 'main.blood'), `/// ${name} — game systems. Signature: (mut w, cap, mut r, mut ev, mut q, dt)\nnamespace ${name.replace(/-/g, '_')}.main\n\n// Add systems here, then regenerate: node scripts/gen_ecs.mjs --dir ${path.relative(ROOT, out) || '.'}\n`);
  fs.writeFileSync(path.join(out, 'README.md'), `# ${name}\n\nScaffold from \`weblood new\`. Next:\n1. \`node scripts/gen_ecs.mjs --dir ${path.relative(ROOT, out) || '.'}\` — regenerate ECS constants/queries/systems\n2. Copy \`examples/agent-recipes/hello-ecs/{index.html,game.js}\` as your page, import host from \`host/web/wl.js\`\n3. Serve repo root on :8131, visit /sw-helper.html once, open the page, check \`window.__demo\` (frames>600, err null)\n4. \`weblood verify\` (agent-eval grader)\n`);
  const g = spawnSync(process.execPath, [path.join(ROOT, 'scripts/gen_ecs.mjs'), '--dir', out], { stdio: 'inherit' });
  if (g.status !== 0) process.exit(g.status ?? 1);
  const chk = spawnSync(process.execPath, [path.join(ROOT, 'scripts/gen_ecs.mjs'), '--dir', out, '--check'], { stdio: 'inherit' });
  console.log(`weblood new: ${name} created at ${path.relative(ROOT, out)} (generated ECS files verified)`);
  process.exit(chk.status === 0 ? 0 : 1);
}
console.error('weblood: unknown command "' + cmd + '"\n' + HELP);
process.exit(2);
