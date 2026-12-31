// M7b demo — world-space line list (grid + axes) and a point cloud drawn
// through addLines / addPoints; a rotating cube shows depth interaction.
import { Weblood, ABI } from '../../host/web/wl.js';
import { makeOrbit } from '../orbit.js';
const canvas = document.getElementById('c'), hud = document.getElementById('hud');
const w = await Weblood.load(canvas, { wasmUrl: '../../host/web/wl.wasm' });
const dpr = () => Math.min(devicePixelRatio || 1, 2);
const fit = () => w.resize(innerWidth, innerHeight, dpr());
fit(); addEventListener('resize', fit);
w.setClear(0.02, 0.02, 0.03).setAmbient(0.55, 0.55, 0.6);
// grid of lines on y = -2
const lines = [];
for (let i = -10; i <= 10; i++) {
  lines.push(i, -2, -10, i, -2, 10);
  lines.push(-10, -2, i, 10, -2, i);
}
w.addLines(lines, [0.25, 0.35, 0.5]);
// axes in bright colours
w.addLines([-12, -2, 0, 12, -2, 0], [0.95, 0.35, 0.35]);
w.addLines([0, -2, -12, 0, -2, 12], [0.35, 0.95, 0.45]);
w.addLines([0, -2, 0, 0, 10, 0], [0.35, 0.55, 0.95]);
// point cloud (spiral)
const pts = [];
for (let i = 0; i < 600; i++) {
  const a = i * 0.21, r = 1 + i * 0.02;
  pts.push(Math.cos(a) * r, -1 + i * 0.008, Math.sin(a) * r);
}
w.addPoints(pts, [1, 0.8, 0.3]);
const cube = w.spawn(0, 0, 0.5, 0, 1.2);
const orbit = makeOrbit(canvas, { yaw: 0.7, pitch: 0.3, dist: 22, minD: 4, maxD: 80 });
let frames = 0;
function frame() {
  w.setCamera(orbit.eye(), orbit.target, [0, 1, 0], 55 * Math.PI / 180, 0.1, 200);
  w.setQuat(cube, 0, Math.sin(frames * 0.01), 0, Math.cos(frames * 0.01));
  w.render();
  frames++;
  window.__demo = { frames, overlays: w.overlays.length };
  if ((frames & 15) === 0) hud.textContent = `weblood · M7b — lines + points (world-space overlays, depth-tested) · overlays ${w.overlays.length}\ndrag = orbit   wheel = zoom`;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
