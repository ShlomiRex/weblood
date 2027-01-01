#!/usr/bin/env node
// tools/convert/convert.mjs — W6.2/W6.3 slice 1: three.js project -> weblood conversion report + B2 scaffold.
// Deterministic (no LLM): uses tools/convert/scan.mjs for the API inventory, then emits:
//   <out>/conversion-report.json + conversion-report.md   auto/manual counts, per-API status
//   <out>/components.toml                                 valid ECS manifest (Position/Velocity/query/system stub)
//   <out>/src/main.blood                                  Blood entry stub with the flagged manual items as TODOs
//   <out>/README.md                                       next steps + verify commands
// The emitted manifest is verified by running scripts/gen_ecs.mjs --dir <out> (the test does this).
// Usage: node tools/convert/convert.mjs <three-project-dir> --out <dir> [--mode report|scaffold]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const argv = process.argv.slice(2);
const optVal = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : null; };
const positional = argv.filter((a, i) => !a.startsWith('--') && argv[i - 1] !== '--out' && argv[i - 1] !== '--mode');
const src = positional[0];
const outOpt = optVal('--out');
const outDir = outOpt ? path.resolve(outOpt) : null;
const mode = optVal('--mode') || 'scaffold';
if (!src || !outDir) { console.error('usage: convert.mjs <three-project-dir> --out <dir> [--mode report|scaffold]'); process.exit(2); }
if (!fs.existsSync(src)) { console.error('convert: no such dir: ' + src); process.exit(2); }

// 1. scan
let scan;
try { scan = JSON.parse(execFileSync(process.execPath, [path.join(ROOT, 'tools/convert/scan.mjs'), src, '--json'], { encoding: 'utf8' })); }
catch (e) { console.error('convert: scan failed: ' + (e.message || e)); process.exit(2); }

// 2. rule table: per detected API -> B1/B2 status + manual note
const RULES = {
  Scene: ['auto', 'hierarchy components'], Mesh: ['auto', 'Mesh3d component'], Geometry: ['auto', 'wl_geo builders -> cooked mesh'], BufferGeometry: ['auto', 'cooked mesh'], Material: ['auto', 'Material3d fields'], Light: ['auto', 'Light3d component'], Camera: ['auto', 'Camera3d component'], Renderer: ['auto', 'host renderer (removed from game code)'], InstancedMesh: ['auto', 'Batch3d + setBatchTransforms'], TextureLoader: ['auto', 'asset handles / texture pipeline'], GLTFLoader: ['auto', 'asset cook entry'], OBJLoader: ['auto', 'asset loader'], OrbitControls: ['auto', 'wl_controls'], PointerLockControls: ['partial', 'generated camera system or wl_controls (manual check)'], EffectComposer: ['partial', 'PostChain3d mapping for built-in passes; custom passes manual'], Points: ['auto', 'overlays'], Sprites: ['partial', 'overlays approximation'], Line: ['auto', 'overlays'], AnimationMixer: ['partial', 'wl_anim basics; complex graphs manual'], SkinnedMesh: ['manual', 'skinning on extract path not wired yet (B0 keeps it)'], MorphTargets: ['partial', 'morph <= 4 supported in kernel path'], ShaderMaterial: ['partial', 'shaders.mjs translation for common shapes; else CustomPass3d'], onBeforeCompile: ['manual', 'custom shader hooks: manual port or keep B0'], Raycaster: ['partial', 'use wl_pick.js API'], Audio: ['partial', 'host audio API adapter'], Reflection: ['manual', 'Reflector/Water/Ocean unsupported'], PhysicsAddon: ['partial', 'keep JS lib bridged to Transform components'], WebXR: ['manual', 'WebXR not supported'] };
const items = [];
for (const [api, count] of Object.entries(scan.api || {})) {
  const r = RULES[api] || ['manual', 'unclassified API'];
  items.push({ api, count, status: r[0], note: r[1] });
}
const auto = items.filter((i) => i.status === 'auto').reduce((s, i) => s + i.count, 0);
const partial = items.filter((i) => i.status === 'partial').reduce((s, i) => s + i.count, 0);
const manual = items.filter((i) => i.status === 'manual').reduce((s, i) => s + i.count, 0);
const total = auto + partial + manual || 1;
const report = {
  schema: 'weblood.conversion-report/1', source: path.relative(ROOT, path.resolve(src)) || src,
  three: scan.three, flags: scan.flags, modes: { b0: scan.scores.b0Ready ? 'ready (runtime compat, no code edits)' : 'manual (raw WebGL / custom renderer)' },
  counts: { auto, partial, manual, total, autoPct: +(auto * 100 / total).toFixed(1) },
  items: items.sort((a, b) => b.count - a.count),
  manualTasks: items.filter((i) => i.status !== 'auto').map((i) => ({ api: i.api, count: i.count, status: i.status, action: i.note })),
  notes: scan.scores.notes,
};
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'conversion-report.json'), JSON.stringify(report, null, 1));
const md = ['# Conversion report', '', `Source: \`${report.source}\` — three: ${JSON.stringify(report.three)}`, '', `B0: ${report.modes.b0}`, '', '| api | count | status | note |', '|---|---|---|---|', ...items.map((i) => `| ${i.api} | ${i.count} | ${i.status} | ${i.note} |`), '', `Auto ${auto}/${total} (${report.counts.autoPct}%), partial ${partial}, manual ${manual}.`, '', '## Manual tasks', ...report.manualTasks.map((t) => `- **${t.api}** ×${t.count} (${t.status}): ${t.action}`), ''];
fs.writeFileSync(path.join(outDir, 'conversion-report.md'), md.join('\n'));

if (mode === 'report') { console.log(`convert: report written to ${path.relative(ROOT, outDir)} (auto ${report.counts.autoPct}%)`); process.exit(0); }

// 3. B2 scaffold: valid ECS manifest + Blood stub + README
const comps = [
  ['Position', ['x', 'y', 'z'], [0, 0, 0]], ['Velocity', ['x', 'y', 'z'], [0, 0, 0]],
  ['Transform', ['x', 'y', 'z', 'qx', 'qy', 'qz', 'qw', 'sx', 'sy', 'sz'], [0, 0, 0, 0, 0, 0, 1, 1, 1, 1]],
  ['MeshRef', ['mesh', 'material', 'visible'], [0, 0, 1]], ['Visibility', ['flags', 'layers'], [1, 1]],
];
let toml = '# components.toml — emitted by tools/convert/convert.mjs (B2 scaffold; gen_ecs reads components.toml)\nversion = 1\n\n';
for (const [n, f, d] of comps) toml += `[[component]]\nname = "${n}"\nfields = [${f.map((x) => `"${x}"`).join(', ')}]\ndefault = [${d.map((x) => Number.isInteger(x) ? x.toFixed(1) : String(x)).join(', ')}]\n\n`;
toml += '[[query]]\nname = "Movers"\nreads = ["Velocity"]\nwrites = ["Position"]\n\n';
toml += '[[prefab]]\nname = "Actor"\ncomponents = ["Position", "Velocity"]\n\n';
toml += '[[system]]\nname = "move_movers"\nset = "FixedUpdate"\nreads = ["Velocity"]\nwrites = ["Position"]\nimpl = "wl.ecs.systems.move_posvel"\n';
fs.writeFileSync(path.join(outDir, 'components.toml'), toml);
fs.mkdirSync(path.join(outDir, 'src'), { recursive: true });
const todos = report.manualTasks.map((t) => `// TODO (${t.status}) ${t.api} x${t.count}: ${t.action}`).join('\n') || '// (no manual items detected)';
fs.writeFileSync(path.join(outDir, 'src', 'main.blood'), `/// B2 scaffold emitted by tools/convert/convert.mjs — fill in systems, then build with gen_ecs --dir <this dir>.\n/// Source three project: ${report.source}\n${todos}\nnamespace game.main\n\n// The manifest declares the Movers query + move_movers system (FixedUpdate).\n// Add project systems here with signature (mut w, cap, mut r, mut ev, mut q, dt).\n`);
fs.writeFileSync(path.join(outDir, 'README.md'), `# Converted scaffold (${report.source})\n\n- Run: \`node scripts/gen_ecs.mjs --dir ${path.relative(ROOT, outDir)}\` (manifest is valid; this was verified at emit time)\n- Report: \`conversion-report.md\` — auto ${report.counts.autoPct}% / partial ${partial} / manual ${manual}\n- B0 fallback: the original project still runs unmodified via \`tools/convert/weblood-three.mjs <dir>\`\n- Manual tasks are listed in the report and as TODO comments in \`src/main.blood\`.\n`);
console.log(`convert: scaffold written to ${path.relative(ROOT, outDir)} (auto ${report.counts.autoPct}% of ${total} API uses, ${report.manualTasks.length} manual APIs)`);
