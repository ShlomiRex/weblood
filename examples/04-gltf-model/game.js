// Example 04 — glTF 2.0 model loaded by the Blood kernel (wl_gltf_load).
// The model (examples/04-gltf-model/model.gltf + model.bin) holds two meshes:
//   0 "gem"  — smooth octahedron, shiny material
//   1 "base" — flat quad, matte material
// The loader appends them to the geo registry after the 3 built-in meshes
// (so gem = mesh id 3, base = 4). The gem becomes the player entity via
// wl_hero; obstacles are switched off (cap = 0) and the camera orbits.
import { Weblood, ABI } from '../../host/web/wl.js';

const canvas = document.getElementById('c');
const hud = document.getElementById('hud');
const DPR = () => Math.min(devicePixelRatio || 1, 2);

try {
  const w = await Weblood.load(canvas, { wasmUrl: '../../host/web/wl.wasm' });
  w.resize(innerWidth, innerHeight, DPR());
  addEventListener('resize', () => w.resize(innerWidth, innerHeight, DPR()));

  const builtin = w.meshCount;                       // 3
  const total = await w.loadGltf('./model.gltf', './model.bin');
  const g = w.geo;
  // mesh headers: G_MESH_TBL 8, stride 8  [voff, vcount, ioff, icount, mat, 0, 0, 0]
  const mh = (i) => 8 + i * 8;
  const gemInfo = total > builtin ? { v: g[mh(builtin) + 1] | 0, i: g[mh(builtin) + 3] | 0 } : null;
  const baseInfo = total > builtin + 1 ? { v: g[mh(builtin + 1) + 1] | 0, i: g[mh(builtin + 1) + 3] | 0 } : null;
  const heroMesh = total > builtin ? builtin : 1;
  const heroOk = w.hero(heroMesh, 1.2);
  // static prop via wl_spawn: the "base" quad mesh sits under the gem
  const baseMesh = total > builtin + 1 ? builtin + 1 : 2;
  const baseH = w.spawn(baseMesh, 0, 0, 0, 1.0);
  window.__gltf = { builtin, total, gemInfo, baseInfo, heroOk, baseH, err: null };

  let frames = 0, cpuSum = 0, t0 = performance.now();
  function frame() {
    const t = performance.now();
    const a = (t - t0) / 1000;
    // orbit camera around the gem
    const eye = [Math.sin(a * 0.6) * 2.7, 0.9 + Math.sin(a * 0.33) * 0.5, Math.cos(a * 0.6) * 2.7];
    w.setCamera(eye, [0, 0, 0], [0, 1, 0], 1.0472, 0.1, 60);
    w.state[ABI.H_CAP] = 0;                          // showcase: no obstacles
    w.step(1 / 60);
    w.render();
    frames++;
    cpuSum += performance.now() - t;
    const fps = frames / Math.max((t - t0) / 1000, 1e-6);
    hud.textContent =
      `weblood · gltf — ABI ${w.abi} | meshes ${w.meshCount} (builtin ${builtin})\n` +
      `gem ${gemInfo ? gemInfo.v + 'v/' + gemInfo.i + 'i' : '—'}  base ${baseInfo ? baseInfo.v + 'v/' + baseInfo.i + 'i' : '—'}  hero ${heroOk ? 'ok' : 'FAIL'}  spawn ${baseH}\n` +
      `cpu/frame ${(cpuSum / frames).toFixed(3)} ms  fps ${fps.toFixed(0)}  frame ${frames}`;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
} catch (e) {
  window.__gltf = { err: String(e && e.stack || e) };
  hud.textContent = 'ERROR: ' + (e && e.message || e);
}
