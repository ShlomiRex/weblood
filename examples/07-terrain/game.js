// Port of three.js webgl_geometry_terrain: 256x256 ImprovedNoise terrain, the
// official colour texture, sky-coloured fog (0xefd1b5), camera (100,800,-800).
import { Weblood, ABI } from '../../host/web/wl.js';
const canvas = document.getElementById('c'), hud = document.getElementById('hud');
const w = await Weblood.load(canvas, { wasmUrl: '../../host/web/wl.wasm' });
const dpr = () => Math.min(devicePixelRatio || 1, 2);
const fit = () => w.resize(innerWidth, innerHeight, dpr());
fit(); addEventListener('resize', fit);
const sky = [0xef / 255, 0xd1 / 255, 0xb5 / 255];
w.setClear(...sky);
w.setFog(2600, ...sky);
const first = w.meshCount;
await w.loadGltf('./model.gltf', './model.bin');
w.spawn(first, 0, 0, 0, 1);
const mat = w.geo[ABI.G_MESH_TBL + first * ABI.MESH_HDR + ABI.MESH_MAT] | 0;
w.setMaterialTex(mat, await w.addTexture('./terrain.png'));
let frames = 0, t0 = performance.now();
function frame() {
  w.setCamera([100, 800, -800], [-100, 810, -800], [0, 1, 0], 60 * Math.PI / 180, 1, 10000);
  w.render();
  frames++;
  if ((frames & 15) === 0) { hud.textContent = `weblood · webgl_geometry_terrain port (256×256, fog + sky) — ABI ${w.abi}\ncpu/frame ${((performance.now() - t0) / 16).toFixed(3)} ms   tris ${(w.state[ABI.H_VISIBLE] | 0) ? '130 050' : '0'}`; t0 = performance.now(); }
  window.__demo = { frames, visible: w.state[ABI.H_VISIBLE] };
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
