// Examples 02 — tunnel-runner, reborn on the weblood engine.
// The game logic lives entirely in the Blood kernel; this file is just the
// demo: keyboard -> input region, one rAF loop, an HUD with the CPU cost.
import { Weblood, ABI } from '../../host/web/wl.js';

const canvas = document.getElementById('view');
const DPR = () => Math.min(devicePixelRatio || 1, 2);
canvas.width = innerWidth; canvas.height = innerHeight;
const w = await Weblood.load(canvas);
w.resize(innerWidth, innerHeight, DPR());
w.enableGamepad();                         // left stick -> lanes, A -> restart

const KEYMAP = {
  ArrowLeft: ABI.KEY_LEFT, a: ABI.KEY_LEFT,
  ArrowRight: ABI.KEY_RIGHT, d: ABI.KEY_RIGHT,
  r: ABI.KEY_RESTART, R: ABI.KEY_RESTART,
  Escape: ABI.KEY_ESC,
};
addEventListener('keydown', e => {
  w.unlockAudio();
  if (e.key === 'v' || e.key === 'V') { toggleReplay(); e.preventDefault(); return; }
  const b = KEYMAP[e.key]; if (b) { w.setKey(b, true); e.preventDefault(); }
});
function toggleReplay() {
  if (mode === 'live') {
    const rec = w.stopRecording();
    if (!rec || rec.frames.length < 2) { w.reset(1); w.startRecording(); return; }
    lastRec = rec; replayOk = null; replayHold = 0;
    w.startReplay(rec); mode = 'replay';
  } else {
    w.stopReplay(); w.reset(1); w.startRecording(); replayHold = 0; mode = 'live';
  }
}
addEventListener('pointerdown', () => w.unlockAudio());
addEventListener('keyup', e => { const b = KEYMAP[e.key]; if (b) w.setKey(b, false); });
addEventListener('resize', () => { w.resize(innerWidth, innerHeight, DPR()); });

const hud = document.getElementById('hud');
// replay state: the kernel is deterministic, so (seed, inputs) is the whole run
let mode = 'live', lastRec = null, replayHold = 0, replayOk = null;
w.startRecording();
let frames = 0, cpuSum = 0, cpuN = 0, fpsN = 0, fpsT0 = performance.now();
let deadFrames = 0;
let last = performance.now();

function frame() {
  try {
    frameBody();
  } catch (err) {
    window.__frameErr = String(err.message) + ' @ ' + String(err.stack || '').slice(0, 300);
    requestAnimationFrame(frame);   // keep the loop alive so the error is visible
  }
}
function frameBody() {
  const now = performance.now();
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;

  const c0 = performance.now();
  w.step(dt);
  for (const ev of w.drainEvents()) if (ev.type === 1) w.beep(1);   // kernel -> host event -> audio
  w.render();
  const ms = performance.now() - c0;
  if (frames > 30) { cpuSum += ms; cpuN++; }   // skip warm-up frames
  frames++;

  if (mode === 'replay') {
    // ghost replay: inputs come from the recording; verify the state hash at the end
    if (!w.replaying) {
      replayOk = w.replayVerified();
      replayHold++;
      if (replayHold > 30) { w.stopReplay(); w.reset(1); w.startRecording(); mode = 'live'; replayHold = 0; }
    }
  } else if (w.state[ABI.H_ALIVE] < 0.5) {
    // auto-restart shortly after a crash, exercising the kernel's restart edge:
    // hold the key bit while dead, release it the moment the world is alive again
    deadFrames++;
    if (deadFrames >= 40) w.setKey(ABI.KEY_RESTART, true);
  } else {
    deadFrames = 0;
    w.setKey(ABI.KEY_RESTART, false);
  }

  fpsN++;
  if (now - fpsT0 >= 250) {
    const fps = fpsN * 1000 / (now - fpsT0);
    const cpu = cpuN ? cpuSum / cpuN : 0;
    hud.textContent = `weblood · tunnel-runner — ABI ${w.abi}\n` +
      `distance ${w.state[ABI.H_DIST].toFixed(0)}   speed ${w.state[ABI.H_SPEED].toFixed(1)}   visible ${w.state[ABI.H_VISIBLE].toFixed(0)}\n` +
      `cpu/frame ${cpu.toFixed(3)} ms   fps ${fps.toFixed(0)}` +
      (mode === 'replay' ? `\nREPLAY of last run — inputs from recording (${lastRec ? lastRec.frames.length : 0} frames)` +
        (replayOk === true ? '  verified ✓' : replayOk === false ? '  MISMATCH ✗' : '') :
        w.state[ABI.H_ALIVE] < 0.5 ? '\nCRASHED — press R to restart' : '') +
      (mode === 'live' && replayOk === true ? '\nlast replay: verified ✓' : '');
    cpuSum = 0; cpuN = 0; fpsN = 0; fpsT0 = now;
  }
  requestAnimationFrame(frame);
}
window.__wl = { w, ABI, golden: () => w.golden(), toggleReplay, mode: () => mode, replayOk: () => replayOk };
requestAnimationFrame(frame);
