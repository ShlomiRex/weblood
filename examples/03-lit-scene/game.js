// Example 03 — lit scene without glTF: built-in meshes + a host-uploaded
// texture on a material. A textured floor (quad mesh) under a grid of matte
// cubes, with the shiny pyramid as the hero and an orbiting camera.
import { Weblood, ABI } from '../../host/web/wl.js';

const canvas = document.getElementById('c');
const hud = document.getElementById('hud');
const DPR = () => Math.min(devicePixelRatio || 1, 2);

try {
  const w = await Weblood.load(canvas, { wasmUrl: '../../host/web/wl.wasm' });
  w.resize(innerWidth, innerHeight, DPR());
  addEventListener('resize', () => w.resize(innerWidth, innerHeight, DPR()));
  w.reset(1);
  w.state[ABI.H_CAP] = 0;
  w.hero(1, 0.9);                                        // pyramid hero
  // texture a material WITHOUT glTF: upload an image into a texture slot and
  // point material 0 (the matte white used by cubes + quads) at it
  const slot = await w.addTexture('../04-gltf-model/gem.png');
  w.setMaterialTex(0, slot);
  // floor: a grid of textured quads (mesh 2), 6 x 6
  for (let gz = 0; gz < 6; gz++) for (let gx = 0; gx < 6; gx++)
    w.spawn(2, (gx - 2.5) * 2.2, -1.0, (gz - 2.5) * 2.2 + 2, 2.1);
  // cubes: 5 x 5 grid of matte boxes (mesh 0)
  for (let gz = 0; gz < 5; gz++) for (let gx = 0; gx < 5; gx++) {
    const h = w.spawn(0, (gx - 2) * 1.6, -0.4, (gz - 2) * 1.6, 0.7);
    if (h === 0) break;
  }

  let frames = 0, t0 = performance.now();
  function frame() {
    const t = performance.now();
    const a = (t - t0) / 1000;
    w.setCamera([Math.sin(a * 0.4) * 7, 3.2, Math.cos(a * 0.4) * 7 - 1], [0, -0.2, 0.5], [0, 1, 0], 1.0472, 0.1, 80);
    w.state[ABI.H_CAP] = 0;
    w.step(1 / 60);
    const n = w.render();
    frames++;
    hud.textContent = `weblood · lit-scene — ABI ${w.abi} | visible ${n} | texture slot ${slot} | frame ${frames}`;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  window.__lit = { abi: w.abi, slot };
} catch (e) {
  window.__lit = { err: String(e && e.stack || e) };
  hud.textContent = 'ERROR: ' + (e && e.message || e);
}
