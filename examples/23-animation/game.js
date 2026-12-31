// G8 showcase — AnimationMixer on the kernel 2-clip skinned animator: crossfade wave <-> sweep,
// timeScale / reverse / ping-pong / once cycles, property tween on a light colour.
import { Weblood, ABI } from '../../host/web/wl.js';
const canvas = document.getElementById('c'), hud = document.getElementById('hud');
const w = await Weblood.load(canvas, { wasmUrl: '../../host/web/wl.wasm' });
const fit = () => w.resize(innerWidth, innerHeight, Math.min(devicePixelRatio || 1, 2));
fit(); addEventListener('resize', fit);
const builtin = w.meshCount;
const total = await w.loadGltf('../05-skinned/model2.gltf', '../05-skinned/model2.bin');
w.hero(total > builtin ? builtin : 1, 1.25);
w.setClear(0.02, 0.022, 0.03);
w.setAmbient(0.35, 0.37, 0.42);
w.setSky({ top: [0.05, 0.09, 0.22], horizon: [0.35, 0.3, 0.32], ground: [0.04, 0.04, 0.05], sunDir: [-0.4, 0.2, -0.9], sunColor: [1.0, 0.7, 0.45], sunSize: 0.9994 });
w.setDirectionalLight({ pos: [3, 4, 5], target: [0, 0, 0], color: [1.0, 0.92, 0.8], intensity: 1.2 });

const mixer = w.createMixer({ loop: 'repeat', timeScale: 1 });
mixer.clipAction(0).setWeight(1); mixer.clipAction(1).setWeight(0);
mixer.play(0);
const lightCol = { r: 1.0, g: 0.55, b: 0.2 };
const glow = w.tween(lightCol, 'r', [{ t: 0, v: 1.0 }, { t: 2.5, v: 0.3 }, { t: 5, v: 1.0 }], { loop: 'pingpong' });

let frames = 0, phase = 0, activeClip = 0;
const CLIPS = ['wave', 'sweep'];
const MODES = ['repeat · x1.0', 'pingpong · x1.5 · reversed', 'once pause at end', 'reverse · x1.0'];
function frame() {
  frames++;
  const t = frames / 60;
  glow.update(1 / 60);
  const m = MODES[Math.floor(t / 3) % MODES.length];
  if (frames % 180 === 1) {
    const mi = Math.floor(t / 3) % MODES.length;
    if (mi === 0) { mixer.setLoop('repeat'); mixer.setTimeScale(1); mixer.setReverse(false); mixer.resume(); }
    else if (mi === 1) { mixer.setLoop('pingpong'); mixer.setTimeScale(1.5); mixer.setReverse(false); mixer.resume(); }
    else if (mi === 2) { mixer.setLoop('once'); mixer.setTimeScale(1); mixer.setReverse(false); mixer.reset(); mixer.resume(); }
    else { mixer.setLoop('repeat'); mixer.setTimeScale(1); mixer.setReverse(true); mixer.resume(); }
  }
  if (frames % 90 === 0) { activeClip = 1 - activeClip; mixer.crossFade(1 - activeClip, activeClip, 0.8); }
  w.setCamera([Math.sin(t * 0.35) * 2.8, 0.9, Math.cos(t * 0.35) * 2.8], [0, 0, 0], [0, 1, 0], 1.0472, 0.1, 60);
  w.state[ABI.H_CAP] = 0;
  w.step(1 / 60);
  w.render();
  const st = mixer.state();
  window.__demo = { frames, mixer: { time: Math.round(st.time * 1000) / 1000, blend: Math.round(st.blend * 100) / 100, clip: CLIPS[activeClip], mode: m, paused: st.paused, finished: st.finished } };
  hud.textContent = `weblood · G8 AnimationMixer — clips: wave (A) · sweep (B) · crossFade 0.8s · ${m}\n`
    + `mixer t ${st.time.toFixed(2)}s  blend→B ${st.blend.toFixed(2)}  wA ${st.wA.toFixed(2)}  wB ${st.wB.toFixed(2)}  ${st.finished ? 'finished' : ''}\n`
    + `tween light.r ${glow.value().toFixed(2)}   ABI ${w.abi}  meshes ${w.meshCount}  animT ${w.state[ABI.H_ANIM_T].toFixed(2)}`;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
