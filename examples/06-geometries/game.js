// Port of three.js webgl_geometries: 12 primitives on the uv grid texture,
// orbiting camera + per-mesh rotation (weblood host only; geometry baked to glTF).
import { Weblood, ABI } from '../../host/web/wl.js';
const canvas = document.getElementById('c'), hud = document.getElementById('hud');
const w = await Weblood.load(canvas, { wasmUrl: '../../host/web/wl.wasm' });
const dpr = () => Math.min(devicePixelRatio || 1, 2);
const fit = () => w.resize(innerWidth, innerHeight, dpr());
fit(); addEventListener('resize', fit);
w.setClear(0.05, 0.05, 0.07);
w.setFog(4000, 0.05, 0.05, 0.07);
w.setAmbient(0.5, 0.5, 0.55);
const first = w.meshCount, matsBefore = w.geo[ABI.G_MAT_COUNT] | 0;
await w.loadGltf('./model.gltf', './model.bin');
const ids = [w.spawn(first, 0, 0, 0, 1)];          // 12 primitives merged into one mesh
const slot = await w.addTexture('./uv_grid.jpg');
for (let m = matsBefore; m < (w.geo[ABI.G_MAT_COUNT] | 0); m++) w.setMaterialTex(m, slot);
let t = 0, frames = 0, t0 = performance.now();
function frame() {
  t += 1 / 60;
  const timer = t * 0.1;                                       // official Date.now()*0.0001 slope
  w.setCamera([Math.cos(timer) * 800, 400, Math.sin(timer) * 800], [0, 0, 0], [0, 1, 0], 45 * Math.PI / 180, 1, 2000);
  const hx = timer * 5 / 2, hy = timer * 2.5 / 2;
  const cx = Math.cos(hx), sx = Math.sin(hx), cy = Math.cos(hy), sy = Math.sin(hy);
  for (const id of ids) w.setQuat(id, sx * cy, cx * sy, sx * sy, cx * cy);
  w.render();
  frames++;
  if ((frames & 15) === 0) hud.textContent = `weblood · webgl_geometries port (12 primitives, uv grid) — ABI ${w.abi}\ncpu/frame ${((performance.now() - t0) / 16).toFixed(3)} ms   fps ${(1000 * 16 / (performance.now() - t0)).toFixed(0)}`;
  if ((frames & 15) === 0) t0 = performance.now();
  window.__demo = { frames, visible: w.state[ABI.H_VISIBLE] };
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
