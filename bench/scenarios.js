// Scenario benchmark suite — weblood vs a three.js twin on identical workloads.
// Every scenario is deterministic and re-runnable: serve the repo, open
// bench/scenarios.html, click "Run all scenarios", archive the JSON into
// bench/RESULTS.md. Steady-state protocol: 400 warm-up calls, best of 3 runs
// of 600 calls each (tight synchronous loops — no rAF/GPU backpressure).
//
// Scenario families:
//   tunnel_sim_*   — simulation only: wl_step vs JS twin sim
//   tunnel_emit_*  — transform stage only: wl_render (cull+emit) vs JS compose
//   tunnel_frame_* — full frame: sim+emit+submit vs sim+compose+render()
//   static_*       — N static props (wl_spawn) vs N static cubes in three.js
//   gltf_gem_*     — textured glTF scene frame cost (engine only, no twin)
import { Weblood, ABI } from '../host/web/wl.js';
import * as THREE from 'https://unpkg.com/three@0.160.0/build/three.module.js';

const LANE_X = [-1.4, 0.0, 1.4];
const FAR = 46, CAM_Z = -4, MAX_N = 8192;

const bloodCanvas = document.createElement('canvas');
let engine = null, three = null, world = null;
let mode = { engine: 'blood', n: 500 };
let results = [];
let gltfReady = false;

// ── deterministic three.js twin of the tunnel sim ───────────────────────────
function makeWorld() {
  return { player_x: 0, target_lane: 1, speed: 7, dist: 0, next_spawn: 26, spawn_index: 0, alive: 1, obs: [] };
}
function stepWorld(w, dt) {
  if (!w.alive) return;
  const dz = w.speed * dt;
  w.dist += dz; w.speed += 0.02;
  w.player_x += (LANE_X[Math.floor(w.target_lane)] - w.player_x) * 0.25;
  let active = 0;
  for (const o of w.obs) if (o.active) active++;
  let spawned = 0;
  while (active < mode.n && spawned < 256) {
    const i = w.spawn_index;
    w.obs.push({ lane: (i * 7 + Math.floor(i / 2)) % 3, z: FAR + i * 4, half: ((i * 5 + Math.floor(i / 7)) % 4) === 0 ? 0.55 : 0.38, active: true });
    w.spawn_index++; active++; spawned++;
  }
  for (const o of w.obs) {
    if (!o.active) continue;
    o.z -= dz;
    if (o.z < CAM_Z + 1) o.active = false;
    else if (o.z > 0 && o.z < 1 && Math.abs(LANE_X[o.lane] - w.player_x) < o.half + 0.3) w.alive = 0;
  }
  if (w.obs.length > 20000) w.obs = w.obs.filter(o => o.active);
}

// ── engines ─────────────────────────────────────────────────────────────────
async function init() {
  engine = await Weblood.load(bloodCanvas, { wasmUrl: '../host/web/wl.wasm' });
  engine.resize(innerWidth, innerHeight, 1);

  const canvas = document.createElement('canvas');
  canvas.width = innerWidth; canvas.height = innerHeight;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
  renderer.setPixelRatio(1);
  renderer.setSize(innerWidth, innerHeight, false);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0c10);
  const camera = new THREE.PerspectiveCamera(78, innerWidth / innerHeight, 0.1, 120);
  camera.position.set(0, 1.1, -4); camera.lookAt(0, 0, 10);
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xeb5a64 }), MAX_N);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  scene.add(mesh);
  three = { canvas, renderer, scene, camera, mesh, dummy: new THREE.Object3D() };
  world = makeWorld();
}
function mount(name) {
  const stage = document.getElementById('stage');
  stage.innerHTML = '';
  stage.appendChild(name === 'blood' ? bloodCanvas : three.canvas);
}
function setMode(engineName, n) { mode = { engine: engineName, n }; mount(engineName); }

// — weblood tunnel ops
function bloodReset(n) { engine.reset(1); engine.state[ABI.H_CAP] = n; }
function bloodSimOnce() {
  engine.state[ABI.H_CAP] = mode.n; engine.input[ABI.I_KEYS] = 0;
  engine.e.wl_step(engine.sp, ABI.STATE_FLOATS, engine.ip, ABI.INPUT_FLOATS, 0.0167, engine.gp, ABI.GEO_FLOATS);
  if (engine.state[ABI.H_ALIVE] < 0.5) { engine.reset(1); engine.state[ABI.H_CAP] = mode.n; }
}
function bloodEmitOnce() {
  engine.e.wl_render(engine.sp, ABI.STATE_FLOATS, engine.vp, ABI.VIEW_FLOATS, engine.dp, ABI.DRAWLIST_FLOATS, engine.gp, ABI.GEO_FLOATS);
}
function bloodFrameOnce() { bloodSimOnce(); engine.render(); }

// — three tunnel ops
function threeSimOnce() { stepWorld(world, 0.0167); if (!world.alive) world = makeWorld(); }
function threeComposeOnce() {
  const { mesh, dummy } = three;
  let k = 0;
  for (const o of world.obs) {
    if (!o.active || k >= MAX_N) continue;
    dummy.position.set(LANE_X[o.lane], 0.1, o.z);
    dummy.scale.setScalar(o.half * 2);
    dummy.updateMatrix();
    mesh.setMatrixAt(k, dummy.matrix);
    k++;
  }
  mesh.count = k;
  mesh.instanceMatrix.needsUpdate = true;
}
function threeFrameOnce() { threeSimOnce(); threeComposeOnce(); three.renderer.render(three.scene, three.camera); }

// — static props family: same grid positions in both engines
function gridPos(n) {
  const p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    p[i * 3] = ((i % 16) - 8) * 0.9;
    p[i * 3 + 1] = 0;
    p[i * 3 + 2] = Math.floor(i / 16) * 0.9 - 8;
  }
  return p;
}
let staticPos = null;
function bloodStaticSetup(n) {
  engine.reset(1);
  engine.state[ABI.H_CAP] = 0;
  staticPos = gridPos(n);
  for (let i = 0; i < n; i++) engine.spawn(0, staticPos[i * 3], staticPos[i * 3 + 1], staticPos[i * 3 + 2], 0.5);
  engine.setCamera([0, 1.1, -4], [0, 0, 10], [0, 1, 0], 1.0472, 0.3, 60);
}
function bloodStaticFrameOnce() {
  engine.state[ABI.H_CAP] = 0;
  engine.step(0.0167);
  engine.render();
}
function threeStaticSetup(n) {
  staticPos = gridPos(n);
  three.mesh.count = 0;
}
function threeStaticFrameOnce() {
  const { mesh, dummy } = three;
  const n = staticPos.length / 3;
  for (let i = 0; i < n; i++) {
    dummy.position.set(staticPos[i * 3], staticPos[i * 3 + 1], staticPos[i * 3 + 2]);
    dummy.scale.setScalar(0.5);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.count = n;
  mesh.instanceMatrix.needsUpdate = true;
  three.renderer.render(three.scene, three.camera);
}

// — glTF scene (engine only): textured gem hero + spawned gem props
let gltfGem = 3;
async function bloodGltfSetup(n) {
  if (!gltfReady) {
    const total = await engine.loadGltf('../examples/04-gltf-model/model.gltf', '../examples/04-gltf-model/model.bin');
    gltfGem = total > 3 ? 3 : 1;
    gltfReady = total > 3;
  }
  engine.reset(1);
  engine.state[ABI.H_CAP] = 0;
  engine.hero(gltfGem, 1.2);
  staticPos = gridPos(n);
  for (let i = 0; i < n; i++) engine.spawn(gltfGem, staticPos[i * 3], staticPos[i * 3 + 1] + 1.2, staticPos[i * 3 + 2], 0.5);
  engine.setCamera([2.2, 1.2, -3.2], [0, 0.4, 0], [0, 1, 0], 1.0472, 0.1, 60);
}
async function bloodGltfFrameOnce() {
  engine.state[ABI.H_CAP] = 0;
  engine.step(0.0167);
  engine.render();
}

// ── measurement protocol ────────────────────────────────────────────────────
function bench(fn) {
  const WARM = 400, N = 600;
  for (let i = 0; i < WARM; i++) fn();
  let best = Infinity;
  for (let r = 0; r < 3; r++) {
    const t = performance.now();
    for (let i = 0; i < N; i++) fn();
    best = Math.min(best, (performance.now() - t) / N);
  }
  return best;
}

const scenarios = [
  { id: 'tunnel_sim_500',    group: 'tunnel', kind: 'sim',   label: 'tunnel sim only, N=500', n: 500, gate: 1.25 },
  { id: 'tunnel_sim_2000',   group: 'tunnel', kind: 'sim',   label: 'tunnel sim only, N=2000', n: 2000, gate: 1.25 },
  { id: 'tunnel_sim_8000',   group: 'tunnel', kind: 'sim',   label: 'tunnel sim only, N=8000', n: 8000, gate: 1.25 },
  { id: 'tunnel_emit_2000',  group: 'tunnel', kind: 'emit',  label: 'tunnel transform only (emit vs compose), N=2000', n: 2000, gate: 1.25 },
  { id: 'tunnel_emit_8000',  group: 'tunnel', kind: 'emit',  label: 'tunnel transform only (emit vs compose), N=8000', n: 8000, gate: 1.25 },
  { id: 'tunnel_frame_500',  group: 'tunnel', kind: 'frame', label: 'tunnel full frame, N=500', n: 500, gate: 1.25 },
  { id: 'tunnel_frame_2000', group: 'tunnel', kind: 'frame', label: 'tunnel full frame, N=2000', n: 2000, gate: 1.25 },
  { id: 'tunnel_frame_8000', group: 'tunnel', kind: 'frame', label: 'tunnel full frame, N=8000', n: 8000, gate: 1.25 },
  { id: 'static_256',        group: 'static', label: 'static props, 256', n: 256, gate: 1.0 },
  { id: 'static_1024',       group: 'static', label: 'static props, 1024', n: 1024, gate: 1.0 },
  { id: 'static_4096',       group: 'static', label: 'static props, 4096', n: 4096, gate: 1.0 },
  { id: 'gltf_gem_64',       group: 'gltf',   label: 'glTF textured gem scene, 64 props (engine only)', n: 64, twin: false },
  { id: 'gltf_gem_256',      group: 'gltf',   label: 'glTF textured gem scene, 256 props (engine only)', n: 256, twin: false },
];

async function runScenario(s) {
  status(`running ${s.id}…`);
  let bloodMs = null, threeMs = null;
  if (s.group === 'tunnel') {
    if (s.kind === 'emit') {
      // fill both worlds to the cap (crash disabled) so emit/compose see a full scene
      setMode('blood', s.n);
      bloodReset(s.n);
      for (let i = 0; i < 700; i++) {
        engine.state[ABI.H_ALIVE] = 1;
        bloodSimOnce();
        engine.state[ABI.H_ALIVE] = 1;
      }
      bloodMs = bench(bloodEmitOnce);
      setMode('three', s.n);
      world = makeWorld();
      for (let i = 0; i < 700; i++) { stepWorld(world, 0.0167); world.alive = 1; }
      threeMs = bench(threeComposeOnce);
    } else if (s.kind === 'sim') {
      setMode('blood', s.n);
      bloodReset(s.n);
      bloodMs = bench(bloodSimOnce);
      setMode('three', s.n);
      world = makeWorld();
      threeMs = bench(threeSimOnce);
    } else {
      setMode('blood', s.n);
      bloodReset(s.n);
      bloodMs = bench(bloodFrameOnce);
      setMode('three', s.n);
      world = makeWorld();
      threeMs = bench(threeFrameOnce);
    }
  } else if (s.group === 'static') {
    setMode('blood', s.n);
    bloodStaticSetup(s.n);
    bloodMs = bench(bloodStaticFrameOnce);
    setMode('three', s.n);
    threeStaticSetup(s.n);
    threeMs = bench(threeStaticFrameOnce);
  } else if (s.group === 'gltf') {
    setMode('blood', s.n);
    await bloodGltfSetup(s.n);
    bloodMs = bench(bloodGltfFrameOnce);
  }
  const ratio = (threeMs && bloodMs) ? threeMs / bloodMs : null;
  results = results.filter(r => r.id !== s.id);
  results.push({ id: s.id, group: s.group, label: s.label, n: s.n, bloodMs, threeMs, ratio, gate: s.gate ?? null, twin: s.twin !== false });
  render();
}

async function runScenarios(list) {
  for (const s of list) await runScenario(s);
  status('done');
}

// ── UI ──────────────────────────────────────────────────────────────────────
function status(t) { document.getElementById('status').textContent = t; }
function render() {
  const order = { tunnel: 0, static: 1, gltf: 2 };
  const sorted = [...results].sort((a, b) => (order[a.group] - order[b.group]) || (a.n - b.n));
  const rows = [['scenario', 'weblood ms', 'three ms', 'speedup', 'gate']];
  let gateOk = true, gateLines = [];
  for (const r of sorted) {
    const ratioTxt = r.ratio == null ? '—' : r.ratio.toFixed(2) + '×';
    let g = '—';
    if (r.gate != null && r.ratio != null) {
      const pass = r.ratio >= r.gate;
      if (!pass) gateOk = false;
      g = (pass ? 'ok ' : 'FAIL ') + '≥' + r.gate.toFixed(2) + '×';
      gateLines.push(`${r.id} ${r.ratio.toFixed(2)}× ${pass ? 'ok' : 'FAIL'}`);
    }
    rows.push([r.label, r.bloodMs.toFixed(4), r.threeMs == null ? '—' : r.threeMs.toFixed(4), ratioTxt, g]);
  }
  document.getElementById('results').innerHTML = rows.map((r, i) =>
    '<tr>' + r.map((c, j) => {
      const cls = i === 0 ? 'l' : (j === 0 ? 'l' : '');
      return i === 0 ? `<th class="${cls}">${c}</th>` : `<td class="${cls}">${c}</td>`;
    }).join('') + '</tr>').join('');
  const gate = document.getElementById('gate');
  gate.innerHTML = gateLines.length
    ? `<span class="${gateOk ? 'ok' : 'bad'}">gate: ${gateLines.join('  ')} — ${gateOk ? 'PASS' : 'FAIL'}</span>`
    : '';
  document.getElementById('json').value = JSON.stringify({
    when: new Date().toISOString(),
    protocol: 'warm 400, best of 3 x 600, tight loops, ms/frame',
    results: sorted,
  }, null, 1);
  window.__scenResults = results;
  window.__scenGate = gateLines.length ? gateOk : null;
}
const byGroup = (g) => scenarios.filter(s => s.group === g);
document.getElementById('run').onclick = async () => { results = []; await runScenarios(scenarios); };
document.getElementById('run-tunnel').onclick = async () => { results = results.filter(r => r.group !== 'tunnel'); await runScenarios(byGroup('tunnel')); };
document.getElementById('run-static').onclick = async () => { results = results.filter(r => r.group !== 'static'); await runScenarios(byGroup('static')); };
document.getElementById('run-gltf').onclick = async () => { results = results.filter(r => r.group !== 'gltf'); await runScenarios(byGroup('gltf')); };

await init();
window.__scen = { runAll: async () => { results = []; await runScenarios(scenarios); }, runGroup: async (g) => { results = results.filter(r => r.group !== g); await runScenarios(byGroup(g)); }, results: () => results };
status('ready — click "Run all scenarios"');
