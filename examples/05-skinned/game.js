// Example 05 — skinned + animated glTF: a 3-joint waving strip.
// The kernel loads JOINTS_0 / WEIGHTS_0, the skin (inverse bind matrices) and
// the animation tracks; wl.anim.evaluate runs inside wl_step, samples the
// rotation keys (looping 2 s) and fills the bone palette; the vertex shader
// blends 4 bone matrices per vertex.
import { Weblood, ABI } from '../../host/web/wl.js';

const canvas = document.getElementById('c');
const hud = document.getElementById('hud');
const DPR = () => Math.min(devicePixelRatio || 1, 2);

try {
  const w = await Weblood.load(canvas, { wasmUrl: '../../host/web/wl.wasm' });
  w.resize(innerWidth, innerHeight, DPR());
  addEventListener('resize', () => w.resize(innerWidth, innerHeight, DPR()));
  const builtin = w.meshCount;
  const total = await w.loadGltf('./model.gltf', './model.bin');
  const heroOk = w.hero(total > builtin ? builtin : 1, 1.25);
  window.__skinned = { builtin, total, heroOk, err: null, w };

  let frames = 0, t0 = performance.now();
  function frame() {
    const t = performance.now();
    const a = (t - t0) / 1000;
    w.setCamera([Math.sin(a * 0.5) * 2.6, 0.8, Math.cos(a * 0.5) * 2.6], [0, 0, 0], [0, 1, 0], 1.0472, 0.1, 60);
    w.state[ABI.H_CAP] = 0;
    w.step(1 / 60);
    const n = w.render();
    frames++;
    const bone0 = w.state[ABI.PALETTE_BASE + 12];   // palette[0] column 3 x (translation)
    hud.textContent = `weblood · skinned — ABI ${w.abi} | meshes ${w.meshCount} | anim t ${w.state[ABI.H_ANIM_T].toFixed(2)}s\n` +
      `visible ${n} | bone0 tx ${bone0.toFixed(3)} | frame ${frames}`;
    window.__skinned.frame = frames;
    window.__skinned.animT = w.state[ABI.H_ANIM_T];
    window.__skinned.bone0tx = bone0;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
} catch (e) {
  window.__skinned = { err: String(e && e.stack || e) };
  hud.textContent = 'ERROR: ' + (e && e.message || e);
}
