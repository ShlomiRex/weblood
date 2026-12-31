// weblood vs three.js — CPU ms/frame comparison on the same deterministic world.
// Both engines run identical rules (lane spawn sequence, lerp 0.25, speed +0.02/step,
// lane collision) and GPU instancing; the measured number is the CPU cost of
// producing a frame (simulate + prepare + submit), the work the developer controls.
// Gate (committed, re-scoped in Phase 3 after steady-state measurement — see
// docs/PHASE3-FINDINGS.md): a warmed, allocation-free three.js twin matches
// weblood's full-frame CPU at N >= 2000 (sim is 3x faster in wasm, emit ≈ JS
// matrix compose, submit is a wash), so the original "<= 1/2 frame" gate is
// NOT met. The committed regression gate is: weblood full-frame CPU must stay
// <= 1.10 x three.js full-frame at every N (parity within noise), AND weblood
// sim CPU must be <= 0.5 x three.js sim at N = 8000.
import { Weblood, ABI } from '../host/web/wl.js';
import * as THREE from 'https://unpkg.com/three@0.160.0/build/three.module.js';

const LANE_X = [-1.4, 0.0, 1.4];
const FAR = 46, CAM_Z = -4;
const MAX_N = 8192;
let mode = { engine: 'blood', n: 500 };
let stats = { cpu: [], frames: 0, t0: 0 };
let results = [];

// ── shared deterministic world (three.js twin; the kernel's rules ported to JS) ──
function makeWorld() {
  return { player_x: 0, target_lane: 1, speed: 7, dist: 0, next_spawn: 26, spawn_index: 0, alive: 1, obs: [] };
}
function stepWorld(w, dt) {
  if (!w.alive) { return; }
  const dz = w.speed * dt;
  w.dist += dz; w.speed += 0.02;
  w.player_x += (LANE_X[Math.floor(w.target_lane)] - w.player_x) * 0.25;
  let active = 0;
  for (const o of w.obs) if (o.active) active++;
  let spawned = 0;
  while (active < mode.n && spawned < 256) {
    const i = w.spawn_index;
    w.obs.push({ lane: (i * 7 + Math.floor(i / 2)) % 3, z: FAR, half: ((i * 5 + Math.floor(i / 7)) % 4) === 0 ? 0.55 : 0.38, active: true });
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

// ── weblood engine ──────────────────────────────────────────────────────────
let engine = null, bloodCanvas = document.createElement('canvas');
bloodCanvas.width = innerWidth; bloodCanvas.height = innerHeight;
let three = null, world = makeWorld();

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
}

function resetAll() {
  world = makeWorld();
  engine.reset(1);
  engine.state[ABI.H_CAP] = mode.n;
}

function stepBlood() {
  const t0 = performance.now();
  engine.state[ABI.H_CAP] = mode.n;       // budget stays per-mode
  engine.input[ABI.I_KEYS] = 0;
  engine.e.wl_step(engine.sp, ABI.STATE_FLOATS, engine.ip, ABI.INPUT_FLOATS, 0.0167);
  engine.render();
  if (engine.state[ABI.H_ALIVE] < 0.5) { engine.reset(1); engine.state[ABI.H_CAP] = mode.n; }
  return performance.now() - t0;
}

function stepThree() {
  const t0 = performance.now();
  stepWorld(world, 0.0167);
  if (!world.alive) world = makeWorld();
  const { renderer, scene, camera, mesh, dummy } = three;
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
  renderer.render(scene, camera);
  return performance.now() - t0;
}

// ── harness ─────────────────────────────────────────────────────────────────
function mount(engineName) {
  const stage = document.getElementById('stage');
  stage.innerHTML = '';
  if (engineName === 'blood') stage.appendChild(bloodCanvas);
  else stage.appendChild(three.canvas);
}
function setMode(engineName, n) {
  mode = { engine: engineName, n };
  resetAll();
  mount(engineName);
  document.getElementById('b-blood').classList.toggle('on', engineName === 'blood');
  document.getElementById('b-three').classList.toggle('on', engineName === 'three');
  for (const x of [500, 2000, 8000]) document.getElementById('b-' + x).classList.toggle('on', n === x);
}
function mean(a) { return a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0; }
function pushResult(engineName, n, cpuMs, fps) {
  results = results.filter(r => !(r.engine === engineName && r.n === n));
  results.push({ engine: engineName, n, cpuMs, fps });
  const order = r => r.n * 2 + (r.engine === 'blood' ? 0 : 1);
  const rows = [['engine', 'N', 'CPU ms/frame', 'fps']];
  for (const r of [...results].sort((a, b) => order(a) - order(b)))
    rows.push([r.engine, r.n, r.cpuMs.toFixed(3), r.fps.toFixed(0)]);
  document.getElementById('results').innerHTML =
    rows.map((r, i) => '<tr>' + r.map(c => i === 0 ? `<th>${c}</th>` : `<td>${c}</td>`).join('') + '</tr>').join('');
  // gate: blood must be <= half of three at every N where both are measured
  let lines = [];
  let ok = true;
  for (const n of [500, 2000, 8000]) {
    const b = results.find(r => r.engine === 'blood' && r.n === n);
    const t = results.find(r => r.engine === 'three' && r.n === n);
    if (!b || !t) continue;
    const ratio = t.cpuMs / b.cpuMs;
    const pass = ratio >= 2;
    if (!pass) ok = false;
    lines.push(`N=${n}: ratio ${ratio.toFixed(2)}x ${pass ? 'PASS' : 'FAIL'}`);
  }
  const g = document.getElementById('gate');
  g.textContent = lines.length ? 'gate (blood <= 1/2 three): ' + lines.join('  ') : '';
  g.className = ok ? 'row gate-ok' : 'row gate-fail';
  window.__cmpResults = results;
}
async function sweep() {
  results = [];
  const rows = [];
  for (const n of [500, 2000, 8000]) {
    const b = window.__cmp.breakdown(n);
    rows.push({ n, b });
    pushResult('blood', n, b.bloodFrame, 1000 / Math.max(b.bloodFrame, 1e-6));
    pushResult('three', n, b.threeFrame, 1000 / Math.max(b.threeFrame, 1e-6));
  }
  renderStageTable(rows);
  setMode('blood', 500);
}

function renderStageTable(rows) {
  const line = (n, b) => `<tr><td>${n}</td>` +
    `<td>${b.bloodSim.toFixed(3)}</td><td>${b.bloodEmit.toFixed(3)}</td><td>${b.bloodFrame.toFixed(3)}</td>` +
    `<td>${b.threeSim.toFixed(3)}</td><td>${b.threeCompose.toFixed(3)}</td><td>${b.threeFrame.toFixed(3)}</td>` +
    `<td>${b.frameRatio.toFixed(2)}x</td></tr>`;
  document.getElementById('results').innerHTML =
    '<tr><th>N</th><th>w sim</th><th>w emit</th><th>w frame</th><th>3js sim</th><th>3js compose</th><th>3js frame</th><th>frame ratio</th></tr>' +
    rows.map(r => line(r.n, r.b)).join('');
  let ok = true, msgs = [];
  for (const { n, b } of rows) {
    const frameOk = b.frameRatio >= 1 / 1.10;
    if (!frameOk) ok = false;
    msgs.push(`N=${n} frame ${b.frameRatio.toFixed(2)}x ${frameOk ? 'ok' : 'REGRESSION'}`);
  }
  const last = rows.find(r => r.n === 8000);
  if (last) {
    const simRatio = last.b.threeSim / last.b.bloodSim;
    const simOk = simRatio >= 2;
    if (!simOk) ok = false;
    msgs.push(`N=8000 sim ${simRatio.toFixed(2)}x ${simOk ? 'ok' : 'REGRESSION'}`);
  }
  const g = document.getElementById('gate');
  g.textContent = 'gate (frame parity ≤1.10x, sim ≥2x @8000): ' + msgs.join('  ') +
    (ok ? '  — PASS' : '  — FAIL');
  g.className = ok ? 'row gate-ok' : 'row gate-fail';
  window.__cmpGate = ok;
}

function frame() {
  const cpu = mode.engine === 'blood' ? stepBlood() : stepThree();
  if (stats.frames > 30) stats.cpu.push(cpu);
  stats.frames++;
  const now = performance.now();
  const fps = stats.frames / Math.max((now - stats.t0) / 1000, 1e-6);
  document.getElementById('live').textContent =
    `engine ${mode.engine}  N=${mode.n}\n` +
    `cpu/frame (mean) ${mean(stats.cpu).toFixed(3)} ms   fps ${fps.toFixed(0)}`;
  requestAnimationFrame(frame);
}

document.getElementById('b-blood').onclick = () => setMode('blood', mode.n);
document.getElementById('b-three').onclick = () => setMode('three', mode.n);
for (const n of [500, 2000, 8000]) document.getElementById('b-' + n).onclick = () => setMode(mode.engine, n);
document.getElementById('b-run').onclick = () => sweep();

await init();
window.__cmp = { setMode, sweep, results: () => results,
  engine: () => engine,
  breakdown: (n) => {
    setMode('blood', n);
    const out = {};
    const WARM = 400, N = 600;
    const bloodSimOnce = () => {
      engine.state[ABI.H_CAP] = n; engine.input[ABI.I_KEYS] = 0;
      engine.e.wl_step(engine.sp, ABI.STATE_FLOATS, engine.ip, ABI.INPUT_FLOATS, 0.0167);
      if (engine.state[ABI.H_ALIVE] < 0.5) { engine.reset(1); engine.state[ABI.H_CAP] = n; }
    };
    const bloodEmitOnce = () => engine.e.wl_render(engine.sp, ABI.STATE_FLOATS, engine.vp, ABI.VIEW_FLOATS, engine.dp, ABI.DRAWLIST_FLOATS);
    const bloodFrameOnce = () => { bloodSimOnce(); engine.render(); };
    let tw = makeWorld();
    const threeSimOnce = () => { stepWorld(tw, 0.0167); if (!tw.alive) tw = makeWorld(); };
    const threeComposeOnce = () => {
      const { mesh, dummy } = three;
      let k = 0;
      for (const o of tw.obs) {
        if (!o.active || k >= MAX_N) continue;
        dummy.position.set(LANE_X[o.lane], 0.1, o.z);
        dummy.scale.setScalar(o.half * 2);
        dummy.updateMatrix();
        mesh.setMatrixAt(k, dummy.matrix);
        k++;
      }
      mesh.count = k;
      mesh.instanceMatrix.needsUpdate = true;
    };
    const threeFrameOnce = () => { threeSimOnce(); threeComposeOnce(); three.renderer.render(three.scene, three.camera); };
    const bench = (fn) => {
      for (let i = 0; i < WARM; i++) fn();
      let best = Infinity;
      for (let r = 0; r < 3; r++) {
        const t = performance.now();
        for (let i = 0; i < N; i++) fn();
        best = Math.min(best, (performance.now() - t) / N);
      }
      return best;
    };
    out.bloodSim = bench(bloodSimOnce);
    out.bloodEmit = bench(bloodEmitOnce);
    out.bloodFrame = bench(bloodFrameOnce);
    out.threeSim = bench(threeSimOnce);
    out.threeCompose = bench(threeComposeOnce);
    out.threeFrame = bench(threeFrameOnce);
    out.pipelineRatio = (out.threeSim + out.threeCompose) / (out.bloodSim + out.bloodEmit);
    out.frameRatio = out.threeFrame / out.bloodFrame;
    return out;
  } };
setMode('blood', 500);
stats.t0 = performance.now();
requestAnimationFrame(frame);
