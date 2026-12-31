// Phase 4.1 demo — render-target + post pass on the ported webgl_geometries
// scene. Keys: 1 grayscale, 2 vignette, 3 invert, 4 blur, 0 off.
import { Weblood, ABI } from '../../host/web/wl.js';
const canvas = document.getElementById('c'), hud = document.getElementById('hud');
const w = await Weblood.load(canvas, { wasmUrl: '../../host/web/wl.wasm' });
const dpr = () => Math.min(devicePixelRatio || 1, 2);
const fit = () => w.resize(innerWidth, innerHeight, dpr());
fit(); addEventListener('resize', fit);
w.setClear(0.05, 0.05, 0.07).setFog(4000, 0.05, 0.05, 0.07).setAmbient(0.5, 0.5, 0.55);
const first = w.meshCount, matsBefore = w.geo[ABI.G_MAT_COUNT] | 0;
await w.loadGltf('../06-geometries/model.gltf', '../06-geometries/model.bin');
const ids = [w.spawn(first, 0, 0, 0, 1)];
const slot = await w.addTexture('../06-geometries/uv_grid.jpg');
for (let m = matsBefore; m < (w.geo[ABI.G_MAT_COUNT] | 0); m++) w.setMaterialTex(m, slot);
const rt = w.addRenderTarget(1024, 640);
const MODES = [0, 1, 2, 3, 4], NAMES = ['off', 'grayscale', 'vignette', 'invert', 'blur'];
let mode = 2, t = 0, frames = 0, t0 = performance.now();
addEventListener('keydown', e => { const k = parseInt(e.key, 10); if (k >= 0 && k <= 4) mode = MODES[k]; });
function frame() {
  t += 1 / 60; const timer = t * 0.1;
  w.setCamera([Math.cos(timer) * 800, 400, Math.sin(timer) * 800], [0, 0, 0], [0, 1, 0], 45 * Math.PI / 180, 1, 2000);
  const hx = timer * 5 / 2, hy = timer * 2.5 / 2;
  const cx = Math.cos(hx), sx = Math.sin(hx), cy = Math.cos(hy), sy = Math.sin(hy);
  for (const id of ids) w.setQuat(id, sx * cy, cx * sy, sx * sy, cx * cy);
  w.renderPost(rt, mode);
  frames++;
  window.__demo = { frames, mode };
  if ((frames & 15) === 0) { hud.textContent = `weblood · phase 4.1 post-processing — offscreen RT + post pass (${NAMES[mode]})\nkeys: 0 off  1 grayscale  2 vignette  3 invert  4 blur   cpu/frame ${((performance.now() - t0) / 16).toFixed(3)} ms`; t0 = performance.now(); }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
