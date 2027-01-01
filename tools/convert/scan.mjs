#!/usr/bin/env node
// tools/convert/scan.mjs — W6.1: static three.js project scanner ("weblood scan").
// Reports: three build/version detection, import styles (bare/relative/CDN), API usage counts,
// addons, service-worker/CSP presence, raw WebGL, and B0/B1/B2 readiness scores (documented weights).
// Usage: node tools/convert/scan.mjs <project-dir> [--json] [--quiet]
// Exit 0 always (a scan is a report); structural errors (missing dir) exit 2.
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const dir = args.find((a) => !a.startsWith('--'));
const JSON_OUT = args.includes('--json');
if (!dir) { console.error('usage: weblood scan <project-dir> [--json]'); process.exit(2); }
const ROOT = path.resolve(dir);
if (!fs.existsSync(ROOT) || !fs.statSync(ROOT).isDirectory()) { console.error('scan: not a directory: ' + dir); process.exit(2); }

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', 'out', 'vendor']);
const EXT = /\.(html?|m?js|cjs|ts|jsx|tsx)$/i;
function walk(d, acc = []) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(path.join(d, e.name), acc); }
    else if (EXT.test(e.name)) acc.push(path.join(d, e.name));
  }
  return acc;
}
const files = walk(ROOT);

// API patterns: name -> { re, w0: B0 weight, w1: B1 auto weight, manual: B2 manual note }
const API = {
  Scene: { re: /\bnew\s+THREE\.Scene\b|\bScene\s*\(/g, auto: 1.0 },
  Mesh: { re: /\bnew\s+THREE\.Mesh\b/g, auto: 1.0 },
  Geometry: { re: /\b(Box|Sphere|Plane|Cylinder|Cone|Torus|Capsule|Circle|Ring|Tube|Lathe|Extrude|Icosahedron|Octahedron|Tetrahedron|Dodecahedron|TorusKnot)(Buffer)?Geometry\b/g, auto: 1.0 },
  BufferGeometry: { re: /\bnew\s+THREE\.BufferGeometry\b/g, auto: 0.8 },
  Material: { re: /\b(MeshStandardMaterial|MeshBasicMaterial|MeshLambertMaterial|MeshPhongMaterial|MeshPhysicalMaterial|MeshToonMaterial|MeshNormalMaterial|MeshMatcapMaterial|MeshDepthMaterial|MeshDistanceMaterial|PointsMaterial|LineBasicMaterial|SpriteMaterial|ShaderMaterial)\b/g, auto: 0.95 },
  Light: { re: /\b(DirectionalLight|AmbientLight|HemisphereLight|PointLight|SpotLight|RectAreaLight)\b/g, auto: 1.0 },
  Camera: { re: /\b(PerspectiveCamera|OrthographicCamera)\b/g, auto: 1.0 },
  Renderer: { re: /\bWebGLRenderer\b/g, auto: 1.0 },
  InstancedMesh: { re: /\bInstancedMesh\b/g, auto: 0.9 },
  SkinnedMesh: { re: /\bSkinnedMesh\b/g, auto: 0.5 },
  MorphTargets: { re: /\bmorphTarget/gi, auto: 0.6 },
  TextureLoader: { re: /\b(TextureLoader|CubeTextureLoader|DataTexture|CanvasTexture|CompressedTextureLoader)\b/g, auto: 0.9 },
  GLTFLoader: { re: /\bGLTFLoader\b/g, auto: 0.95 },
  OBJLoader: { re: /\b(OBJLoader|MTLLoader|STLLoader|PLYLoader)\b/g, auto: 0.95 },
  AnimationMixer: { re: /\b(AnimationMixer|AnimationClip|KeyframeTrack)\b/g, auto: 0.7 },
  OrbitControls: { re: /\bOrbitControls\b/g, auto: 0.95 },
  PointerLockControls: { re: /\bPointerLockControls\b/g, auto: 0.6 },
  EffectComposer: { re: /\b(EffectComposer|RenderPass|UnrealBloomPass|ShaderPass|BloomPass|FilmPass|OutlinePass|SSAOPass)\b/g, auto: 0.75 },
  ShaderMaterial: { re: /\bShaderMaterial\b/g, auto: 0.45 },
  onBeforeCompile: { re: /\.onBeforeCompile\b/g, auto: 0.2 },
  Points: { re: /\bnew\s+THREE\.Points\b|PointsMaterial/g, auto: 0.9 },
  Sprites: { re: /\bnew\s+THREE\.Sprite\b|SpriteMaterial/g, auto: 0.8 },
  Line: { re: /\bnew\s+THREE\.Line(Segments|Loop)?\b|LineBasicMaterial/g, auto: 0.95 },
  Raycaster: { re: /\bRaycaster\b/g, auto: 0.55 },
  Audio: { re: /\bAudio(Listener)?\b/g, auto: 0.5 },
  Reflection: { re: /\b(Reflector|Refractor|Water|Ocean)\b/g, auto: 0.1 },
  PhysicsAddon: { re: /\b(cannon|CANNON|Rapier|Ammo|Oimo|Octree|Capsule)\b/g, auto: 0.5 },
  WebXR: { re: /\bVRButton\b|\.xr\.|\bWebXR\b/g, auto: 0.1 },
};
const summary = { dir: ROOT, files: files.length, three: { version: null, builds: [] }, imports: { bare: 0, relative: 0, cdn: [] }, api: {}, flags: {}, scores: {} };
let allText = '';
for (const f of files) {
  const rel = path.relative(ROOT, f);
  const src = fs.readFileSync(f, 'utf8');
  allText += '\n' + src;
  // imports
  for (const m of src.matchAll(/(?:import\s[^'"]*?from\s*|import\s*\(\s*|src\s*=\s*)['"]([^'"]+)['"]/g)) {
    const s = m[1];
    if (/^https?:\/\//.test(s)) { if (/three/i.test(s) || /unpkg|jsdelivr|cdnjs|esm\.sh/i.test(s)) { summary.imports.cdn.push(rel + ' -> ' + s); } }
    else if (s.startsWith('.')) summary.imports.relative++;
    else if (s === 'three' || s.startsWith('three/')) summary.imports.bare++;
  }
  for (const m of src.matchAll(/three(?:\.module(?:\.min)?\.js|\.js)?.*?r(1[0-9]{2})|REVISION\s*[:=]\s*['"]?([0-9]{3})['"]?/g)) {
    const v = m[1] || m[2];
    if (v && !summary.three.builds.includes(v)) summary.three.builds.push(v);
  }
  if (/(serviceWorker|navigator\.serviceWorker)/.test(src)) summary.flags.serviceWorker = true;
  if (/http-equiv\s*=\s*["']Content-Security-Policy/i.test(src)) summary.flags.csp = true;
  if (/getContext\(\s*['"](webgl|experimental-webgl)['"]/.test(src)) summary.flags.rawWebGL = true;
}
// API counts (aggregate)
const counts = {};
for (const [name, def] of Object.entries(API)) {
  const m = allText.match(def.re);
  if (m && m.length) counts[name] = m.length;
}
summary.api = counts;
summary.three.version = summary.three.builds[0] || (counts.Renderer ? 'unknown (recent r1xx)' : null);

// Scores (documented in docs/agents/convert-threejs.md):
//  B0: 1.0 unless a blocker flag is present (raw WebGL / SW / CSP handled at serve time: B0 still works, -0.1 flag)
//  B1/B2: frequency-weighted average of per-API auto weights (manual-only items pull the score down).
const total = Object.entries(counts).reduce((s, [, n]) => s + n, 0) || 1;
let autoSum = 0;
for (const [name, n] of Object.entries(counts)) { const w = API[name].auto; autoSum += w * n; }
const auto = autoSum / total;
summary.scores = {
  b0Ready: !(summary.flags.rawWebGL && !counts.Renderer) , // B0 needs a three renderer page; raw extra GL is manual
  b0: summary.flags.rawWebGL ? 0.8 : 1.0,
  b1Auto: +auto.toFixed(3),
  b2Auto: +(auto * 0.75).toFixed(3),
  notes: [
    summary.flags.serviceWorker ? 'service-worker app: B0 served with SW guard; B1/B2 manual' : null,
    summary.flags.csp ? 'CSP meta: B0 serve-time strip; B1/B2 manual' : null,
    summary.flags.rawWebGL ? 'raw WebGL calls present: manual for B1/B2' : null,
    counts.ShaderMaterial ? 'ShaderMaterial: translated by shaders.mjs where common, else CustomPass3d' : null,
    counts.onBeforeCompile ? 'onBeforeCompile chains: flagged manual' : null,
    counts.Reflection ? 'Reflector/Water/Ocean: unsupported (flagged)' : null,
    counts.PhysicsAddon ? 'physics addon stays as JS lib in B0/B1; B2 flagged' : null,
  ].filter(Boolean),
};

if (JSON_OUT) { console.log(JSON.stringify(summary, null, 1)); }
else {
  console.log(`project: ${summary.dir}`);
  console.log(`files: ${summary.files}   three: ${summary.three.version || 'not detected'}${summary.three.builds.length ? ' (builds: ' + summary.three.builds.join(', ') + ')' : ''}`);
  console.log(`imports: bare 'three' x${summary.imports.bare}, relative x${summary.imports.relative}, CDN x${summary.imports.cdn.length}`);
  for (const c of summary.imports.cdn.slice(0, 6)) console.log('  cdn: ' + c);
  const flags = Object.entries(summary.flags).filter(([, v]) => v).map(([k]) => k);
  console.log('flags: ' + (flags.join(', ') || 'none'));
  console.log('api usage:');
  for (const [k, n] of Object.entries(counts).sort((a, b) => b[1] - a[1])) console.log(`  ${String(n).padStart(4)}  ${k}  (auto ${API[k].auto})`);
  console.log(`scores: B0 ${summary.scores.b0.toFixed(2)}${summary.scores.b0Ready ? ' (ready)' : ' (needs manual renderer wiring)'}  ·  B1 auto ~${(summary.scores.b1Auto * 100).toFixed(0)}%  ·  B2 auto ~${(summary.scores.b2Auto * 100).toFixed(0)}%`);
  for (const n of summary.scores.notes) console.log('  note: ' + n);
}
