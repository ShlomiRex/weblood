// WebGL2 vs WebGPU backend check — golden-image parity + tunnel frame CPU.
// Both engines run the same kernel (ABI v7) and the same tunnel scene; the
// measured number is the CPU cost of step() + render() (sim + emit + submit).
import { Weblood, ABI } from '../host/web/wl.js';
import { WeBloodWgpu } from '../host/web/wl_wgpu.js';

const cvGL = document.getElementById('cv-gl');
const cvGPU = document.getElementById('cv-gpu');
let glW = null, gpuW = null;
let results = [];
let liveN = 500;
let frames = 0, t0 = performance.now();

function sizeCanvases() {
  const w = Math.max(1, Math.floor(innerWidth / 2)), h = Math.max(1, innerHeight);
  for (const [cv, eng] of [[cvGL, glW], [cvGPU, gpuW]]) {
    if (!eng) continue;
    cv.width = w; cv.height = h;
    eng.resize(w, h, 1);
  }
}

async function init() {
  document.getElementById('live').textContent = 'loading webgl2 host…';
  glW = await Weblood.load(cvGL, { wasmUrl: '../host/web/wl.wasm' });
  document.getElementById('live').textContent = 'loading webgpu host…';
  gpuW = await WeBloodWgpu.load(cvGPU, { wasmUrl: '../host/web/wl.wasm' });
  sizeCanvases();
  for (const w of [glW, gpuW]) {
    w.setCamera([0, 1.0, -4.0], [0, 0.3, 10.0], [0, 1, 0], 1.0472, 0.3, 60.0);
  }
  window.__wgpuBench = { ready: true, abi: glW.abi, gpuAbi: gpuW.abi };
  document.getElementById('live').textContent = `ready — ABI ${glW.abi} (gl) / ${gpuW.abi} (gpu)`;
  requestAnimationFrame(frame);
}

function frame() {
  const t = performance.now();
  const dt = Math.min((t - t0) / 1000, 0.1); t0 = t;
  try {
    for (const w of [glW, gpuW]) {
      w.state[ABI.H_CAP] = liveN;
      w.step(dt);
      w.render();
    }
    frames++;
  } catch (e) {
    window.__wgpuErr = String(e && e.stack || e);
    document.getElementById('live').textContent = 'ERROR: ' + e.message;
    return;
  }
  requestAnimationFrame(frame);
}

// steady-state protocol: warm 400, best of 3 x 600, tight loops
function bench(fn) {
  for (let i = 0; i < 400; i++) fn();
  let best = Infinity;
  for (let r = 0; r < 3; r++) {
    const t = performance.now();
    for (let i = 0; i < 600; i++) fn();
    best = Math.min(best, (performance.now() - t) / 600);
  }
  return best;
}

function frameOnce(w, n) {
  w.state[ABI.H_CAP] = n;
  w.step(0.0167);
  w.render();
  if (w.state[ABI.H_ALIVE] < 0.5) { w.reset(1); w.state[ABI.H_CAP] = n; }
}

async function run() {
  status('benchmarking…');
  // golden-image parity
  const gGL = glW.golden();
  const gGPU = await gpuW.golden();
  const same = gGL === gGPU;
  const pins = { gl: '0x92cd3d0bb5ac71bd', gpu: '0x8d4054537d642325' };
  const ok = gGL === pins.gl && gGPU === pins.gpu;
  document.getElementById('golden').innerHTML =
    `golden 256×256: webgl2 <b>${gGL}</b>  webgpu <b>${gGPU}</b>  ` +
    `<span class="${ok ? 'ok' : 'bad'}">${ok ? 'matches pins (per-backend)' : same ? 'identical' : 'DIFFERS from pins'}</span>`;
  window.__wgpuGolden = { gl: gGL, gpu: gGPU, same, ok };

  results = [];
  for (const n of [500, 2000, 8000]) {
    for (const [name, w] of [['webgl2', glW], ['webgpu', gpuW]]) {
      w.reset(1); w.state[ABI.H_CAP] = n;
      const ms = bench(() => frameOnce(w, n));
      results.push({ n, backend: name, ms });
    }
  }
  render();
  status('done');
  window.__wgpuResults = results;
}

function status(t) { document.getElementById('live').textContent = t; }
function render() {
  const rows = [['N', 'webgl2 ms', 'webgpu ms', 'gpu/gl ratio']];
  let gateOk = !!(window.__wgpuGolden && window.__wgpuGolden.ok);     // hard gate: per-backend golden pins
  let lines = [];
  for (const n of [500, 2000, 8000]) {
    const gl = results.find(r => r.n === n && r.backend === 'webgl2');
    const gp = results.find(r => r.n === n && r.backend === 'webgpu');
    if (!gl || !gp) continue;
    const ratio = gp.ms / gl.ms;            // <1 means webgpu is cheaper on CPU
    const pass = ratio <= 5.0;              // regression guard (webgpu submit is slower on CPU)
    if (!pass) gateOk = false;
    rows.push([n, gl.ms.toFixed(4), gp.ms.toFixed(4), ratio.toFixed(2) + '×']);
    lines.push(`N=${n} gpu/gl ${ratio.toFixed(2)}× ${pass ? 'ok' : 'FAIL'}`);
  }
  document.getElementById('results').innerHTML = rows.map((r, i) =>
    '<tr>' + r.map(c => i === 0 ? `<th>${c}</th>` : `<td>${c}</td>`).join('') + '</tr>').join('');
  document.getElementById('gate').innerHTML = lines.length
    ? `<span class="${gateOk ? 'ok' : 'bad'}">gate (per-backend golden pins + webgpu submit ≤ 5× webgl2): ${window.__wgpuGolden && window.__wgpuGolden.ok ? 'golden ok' : 'golden FAIL'}  ${lines.join('  ')} — ${gateOk ? 'PASS' : 'FAIL'}</span>` : '';
  window.__wgpuGate = lines.length ? gateOk : null;
}

document.getElementById('run').onclick = run;
await init();
window.__wgpuRun = run;
