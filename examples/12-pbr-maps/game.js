// Phase 4.3 demo — DamagedHelmet with occlusion + emissive maps, metallic /
// roughness scalars and ACES tone mapping (setMaps + setToneMapping).
// Keys: T toggles tone mapping, M toggles the maps (reloads the glTF).
import { Weblood, ABI } from '../../host/web/wl.js';
import { makeOrbit } from '../orbit.js';
const HELMET = 'https://raw.githubusercontent.com/mrdoob/three.js/r160/examples/models/gltf/DamagedHelmet/glTF/DamagedHelmet.gltf';
const HELMET_BIN = 'https://raw.githubusercontent.com/mrdoob/three.js/r160/examples/models/gltf/DamagedHelmet/glTF/DamagedHelmet.bin';
const canvas = document.getElementById('c'), hud = document.getElementById('hud');
const w = await Weblood.load(canvas, { wasmUrl: '../../host/web/wl.wasm' });
const dpr = () => Math.min(devicePixelRatio || 1, 2);
const fit = () => w.resize(innerWidth, innerHeight, dpr());
fit(); addEventListener('resize', fit);
w.setClear(0.02, 0.02, 0.025).setAmbient(0.35, 0.35, 0.4);
w.setMaps(true);
w.setToneMapping(true, 1.3);
let mesh = -1;
w.setMaps(true);
mesh = await w.loadGltf(HELMET, HELMET_BIN);
if (!mesh) throw new Error('helmet load failed');
w.spawn(mesh - 1, 0, 0, 0, 1);
const orbit = makeOrbit(canvas, { yaw: 0.5, pitch: 0.15, dist: 3.6, minD: 1.5, maxD: 10 });
let tone = true, frames = 0, t0 = performance.now();
addEventListener('keydown', e => {
  if (e.key === 't' || e.key === 'T') { tone = !tone; w.setToneMapping(tone, 1.3); }
});
function frame() {
  orbit.yaw += 0.004;
  w.setCamera(orbit.eye(), orbit.target, [0, 1, 0], 45 * Math.PI / 180, 0.25, 20);
  w.render();
  frames++;
  window.__demo = { frames, tone };
  if ((frames & 15) === 0) { hud.textContent = `weblood · phase 4.3 — DamagedHelmet + AO/emissive maps, metal/rough scalars, ACES tone mapping (${tone ? 'on' : 'off'})\npress T: tone mapping   drag = orbit   wheel = zoom   cpu/frame ${((performance.now() - t0) / 16).toFixed(3)} ms`; t0 = performance.now(); }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
