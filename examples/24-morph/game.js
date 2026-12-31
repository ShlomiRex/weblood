// G9 showcase — morph targets end-to-end: Flamingo.glb (4 POSITION targets + weights track) and a
// local morph quad (1 target, 0->1->0 weights track), both driven by step(dt) host clock.
import { Weblood, ABI } from '../../host/web/wl.js?v=8';
import { makeOrbit } from '../orbit.js';
const canvas = document.getElementById('c'), hud = document.getElementById('hud');
const w = await Weblood.load(canvas, { wasmUrl: '../../host/web/wl.wasm' });
const fit = () => w.resize(innerWidth, innerHeight, Math.min(devicePixelRatio || 1, 2));
fit(); addEventListener('resize', fit);
w.setClear(0.02, 0.025, 0.035);
w.setAmbient(0.55, 0.57, 0.62);
const base = w.meshCount;
const total = await w.loadGlb('../06-geometries/Flamingo.glb');
const flamMesh = total - 1;
const mks = Object.keys(w.meshMorph || {});
const flamMk = mks.map(Number).sort((a, b) => a - b)[0];
w.spawn(flamMesh, 0.55, 0.1, 0, 0.022);
const quadTotal = await w.loadGltf('../06-geometries/morph.gltf', '../06-geometries/morph.bin');
const quadMk = Object.keys(w.meshMorph || {}).map(Number).sort((a, b) => a - b).slice(-1)[0];
w.spawn(quadTotal - 1, -1.5, 0.35, 0.3, 0.4);
w.setSky({ top: [0.08, 0.12, 0.3], horizon: [0.55, 0.42, 0.36], ground: [0.05, 0.05, 0.06], sunDir: [-0.4, 0.18, -0.9], sunColor: [1.0, 0.65, 0.35], sunSize: 0.9994 });
w.setDirectionalLight({ pos: [3, 5, 6], target: [0, 1, 0], color: [1.0, 0.94, 0.85], intensity: 1.3 });
const orbit = makeOrbit(canvas, { yaw: 0.25, pitch: 0.16, dist: 4.2, minD: 1.5, maxD: 20, target: [0, 0.35, 0] });
let frames = 0;
function frame() {
  try { frameBody(); } catch (e) { hud.textContent = 'ERROR ' + (e && (e.stack || e.message) || e); window.__demo = { err: String(e && (e.message || e)) }; }
}
function frameBody() {
  frames++;
  w.setCamera(orbit.eye(), orbit.target, [0, 1, 0], 45 * Math.PI / 180, 0.1, 200);
  w.step(1 / 60);
  w.render();
  const mm = w.meshMorph[flamMk], qm = w.meshMorph[quadMk];
  window.__demo = { frames, t: Math.round(w.state[ABI.H_ANIM_T] * 1000) / 1000, flamW: Array.from(mm.w).map(v => Math.round(v * 100) / 100), quadW: Math.round(qm.w[0] * 100) / 100, meshes: Object.keys(w.meshMorph).length };
  hud.textContent = `weblood · G9 morph targets — Flamingo.glb (4 POSITION targets + 15-key weights track) · local quad (1 target)\n`
    + `anim t ${w.state[ABI.H_ANIM_T].toFixed(2)}s  flamingo weights [${Array.from(mm.w).map(v => v.toFixed(2)).join(', ')}]  quad w ${qm.w[0].toFixed(2)}\n`
    + `morph meshes ${Object.keys(w.meshMorph).length}  calls ${w.info().render.calls}  tris ${w.info().render.triangles}   drag = orbit`;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
