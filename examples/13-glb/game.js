// Phase 4.4a demo — .glb container: embedded JSON + BIN chunks and embedded
// bufferView textures loaded through the same kernel loader path.
import { Weblood } from '../../host/web/wl.js';
import { makeOrbit } from '../orbit.js';
const GLB = '../06-geometries/model.glb';
const canvas = document.getElementById('c'), hud = document.getElementById('hud');
const w = await Weblood.load(canvas, { wasmUrl: '../../host/web/wl.wasm' });
const dpr = () => Math.min(devicePixelRatio || 1, 2);
const fit = () => w.resize(innerWidth, innerHeight, dpr());
fit(); addEventListener('resize', fit);
w.setClear(0.05, 0.05, 0.07).setAmbient(0.5, 0.5, 0.55);
w.setMaps(true);
const total = await w.loadGlb(GLB);
if (!total) throw new Error('GLB load failed');
w.spawn(total - 1, 0, 0, 0, 1);
const orbit = makeOrbit(canvas, { yaw: 0.5, pitch: 0.15, dist: 900, minD: 50, maxD: 2500 });
let frames = 0, t0 = performance.now();
function frame() {
  orbit.yaw += 0.004;
  w.setCamera(orbit.eye(), orbit.target, [0, 1, 0], 45 * Math.PI / 180, 1, 3000);
  w.render();
  frames++;
  window.__demo = { frames, meshes: total };
  if ((frames & 15) === 0) { hud.textContent = `weblood · phase 4.4a — .glb container (examples/06-geometries/model.glb, JSON+BIN chunks)\nmeshes loaded: ${total} (3 builtin + 1 from GLB)   drag = orbit   wheel = zoom`; }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
