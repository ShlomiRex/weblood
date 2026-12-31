// Example 01 — hello triangle: the smallest weblood scene.
// Loads the wasm kernel, disables obstacles (cap 0), makes the player entity
// the built-in pyramid mesh, and renders one spinning camera orbit.
import { Weblood, ABI } from '../../host/web/wl.js';

const canvas = document.getElementById('c');
const hud = document.getElementById('hud');
const DPR = () => Math.min(devicePixelRatio || 1, 2);

try {
  const w = await Weblood.load(canvas, { wasmUrl: '../../host/web/wl.wasm' });
  w.resize(innerWidth, innerHeight, DPR());
  addEventListener('resize', () => w.resize(innerWidth, innerHeight, DPR()));
  w.state[ABI.H_CAP] = 0;          // no obstacles: just the hero mesh
  w.hero(1, 1.0);                  // built-in pyramid mesh (shiny)

  let frames = 0, t0 = performance.now();
  function frame() {
    const t = performance.now();
    const a = (t - t0) / 1000;
    w.setCamera([Math.sin(a * 0.8) * 2.4, 1.0, Math.cos(a * 0.8) * 2.4], [0, 0, 0], [0, 1, 0], 1.0472, 0.1, 60);
    w.state[ABI.H_CAP] = 0;
    w.step(1 / 60);
    const n = w.render();
    frames++;
    hud.textContent = `weblood · hello-triangle — ABI ${w.abi} | visible ${n} | frame ${frames}`;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  window.__hello = { abi: w.abi };
} catch (e) {
  window.__hello = { err: String(e && e.stack || e) };
  hud.textContent = 'ERROR: ' + (e && e.message || e);
}
