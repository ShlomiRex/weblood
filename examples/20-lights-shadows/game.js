// G4/G5 showcase — shadows (basic/pcf/pcfsoft/vsm), directional + point + spot lights, SH light probe,
// tone mapping, clipping plane, RT readback (MSAA offscreen preview), light helpers, drawRange.
import { Weblood, ABI } from '../../host/web/wl.js';
import * as G from '../../host/web/wl_geo.js';
import { makeOrbit } from '../orbit.js';
const canvas = document.getElementById('c'), hud = document.getElementById('hud');
const w = await Weblood.load(canvas, { wasmUrl: '../../host/web/wl.wasm' });
const fit = () => w.resize(innerWidth, innerHeight, Math.min(devicePixelRatio || 1, 2));
fit(); addEventListener('resize', fit);
w.setMaps(true); w.setClear(0.015, 0.015, 0.02);

// runtime geometry: ground quad + boxes (addGeometry resets texture table, so build first)
const ground = w.addGeometry(G.plane(14, 14, 1, 1), { color: [0.55, 0.57, 0.62], kind: 'standard', mat: { metalness: 0, roughness: 0.85 } });
const matGround = 2;
const boxA = w.addGeometry(G.box(1.4, 1.4, 1.4, 1, 1, 1), { material: matGround });
const boxB = w.addGeometry(G.box(1.0, 2.2, 1.0, 1, 1, 1), { material: matGround });
const sph = w.addGeometry(G.sphere(0.8, 20, 12), { material: matGround });
const g = w.spawn(ground, 0, -0.9, 0, 1); w.setQuat(g, -0.7071, 0, 0, 0.7071);
const eA = w.spawn(boxA, -1.8, -0.1, 0, 1);
const eB = w.spawn(boxB, 1.6, 0.2, -0.8, 1);
const eS = w.spawn(sph, 0.2, -0.1, -2.2, 1);

// lights: directional (live override) + point + spot with helper
const sunDir = { pos: [4, 7, 4], target: [0, 0, 0] };
const sunCol = [1.0, 0.93, 0.82];
w.setDirectionalLight({ pos: sunDir.pos, target: sunDir.target, color: sunCol, intensity: 1.4 });
w.setLightProbe({ sky: [0.16, 0.2, 0.3], ground: [0.05, 0.04, 0.04] });
const SPOT = { pos: [3.0, 3.2, 2.5], dir: [-0.65, -0.75, -0.55], color: [0.35, 0.55, 1.0], intensity: 160, angle: 0.42, penumbra: 0.45, range: 12, decay: 2 };
w.setLights({
  points: [{ pos: [-2.6, 1.2, 1.6], color: [1.0, 0.25, 0.15], intensity: 14, range: 9 }],
  spots: [SPOT],
});
w.addLightHelper(SPOT);
w.setToneMapping(true, 1.05, 'aces');

const MODES = ['basic', 'pcf', 'pcfsoft', 'vsm'];
const orbit = makeOrbit(canvas, { yaw: 0.65, pitch: 0.42, dist: 11, minD: 4, maxD: 30 });
let frames = 0, lastMode = -1;
function frame() {
  try { frameBody(); } catch (e) { hud.textContent = 'ERROR ' + (e && (e.stack || e.message) || e); window.__demo = { err: String(e && (e.message || e)) }; }
}
function frameBody() {
  frames++;
  const modeIx = Math.floor(frames / 140) % MODES.length;
  if (modeIx !== lastMode) {
    const m = MODES[modeIx];
    if (m === 'off') w.setShadows(false);
    else w.setShadows(true, { size: 1024, mode: m, bias: 0.006, normalBias: 0.03, radius: 1.5 });
    lastMode = modeIx;
  }
  w.setCamera(orbit.eye(), orbit.target, [0, 1, 0], 45 * Math.PI / 180, 0.1, 200);
  const t = frames * 0.012;
  w.setQuat(eA, 0, Math.sin(t), 0, Math.cos(t));
  w.setQuat(eB, 0, Math.sin(t * 0.8 + 1), 0, Math.cos(t * 0.8 + 1));
  w.setQuat(eS, 0, Math.sin(t * 0.6 + 2), 0, Math.cos(t * 0.6 + 2));
  w.render();
  window.__demo = { frames, shadowMode: MODES[modeIx], info: w.info().render };
  hud.textContent = `weblood · G4/G5 — shadows: ${MODES[modeIx]} (1024, bias .006, normalBias .03)\n`
    + `directional sun + red point light + blue spot (cone helper) + SH light probe · ACES tone\n`
    + `calls ${w.info().render.calls} · tris ${w.info().render.triangles}   drag = orbit   wheel = zoom`;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
