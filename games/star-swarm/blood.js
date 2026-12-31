// Star Swarm — weblood adapter.
import { Weblood, ABI } from '../../host/web/wl.js';
import { createGame, step, N_ENEMIES, N_BULLETS, DT, laserVerts } from './core.js';

export async function setupBlood(canvas, W, H) {
  const w = await Weblood.load(canvas, { wasmUrl: '../../host/web/wl.wasm' });
  w.resize(W, H, 1);
  w.setClear(0.006, 0.006, 0.016);
  w.setAmbient(0.32, 0.34, 0.48);
  w.setEnv([0.16, 0.24, 0.55], [0.09, 0.045, 0.03]);
  const enemyIds = [];
  for (let i = 0; i < N_ENEMIES; i++) { const id = w.spawn(0, 0, -999, 0, 1); w.setTint(id, 1.0, 0.22, 0.32); enemyIds.push(id); }
  const player = w.spawn(0, 0, 0, 0, 3); w.setTint(player, 0.25, 0.9, 1.0);
  const g = createGame();
  w.addPoints(g.stars, [0.75, 0.82, 1.0]);
  const laser = new Float32Array(N_BULLETS * 6);
  const lines = w.addLines(laser, [1.0, 0.88, 0.35]);
  w.setCamera([0, 26, 44], [0, 0, 0], [0, 1, 0], 50 * Math.PI / 180, 0.5, 900);
  const setScale = (id, s) => { const o = w._entBase(id) + 7; w.state[o] = s; w.state[o + 1] = s; w.state[o + 2] = s; };
  function render(st) {
    const t = st.t;
    for (let i = 0; i < N_ENEMIES; i++) {
      const e = st.enemies[i], id = enemyIds[i];
      if (!e.alive) { w.setPos(id, 0, -999, 0); continue; }
      w.setPos(id, e.x, e.y, e.z);
      setScale(id, e.s);
      const q = (t * 0.8 + e.ph) * 0.5;
      w.setQuat(id, 0, Math.sin(q), 0, Math.cos(q));
    }
    const p = st.player; w.setPos(player, p.x, p.y, p.z);
    const qy = p.yaw * 0.5, qp = p.pitch * 0.5, sy = Math.sin(qy), cy = Math.cos(qy), sp = Math.sin(qp), cp = Math.cos(qp);
    w.setQuat(player, cy * sp, sy * cp, -sy * sp, cy * cp);
    laserVerts(st, laser);
    w.updateOverlay(lines, laser);
    w.render();
  }
  return {
    engine: 'weblood', game: g, render,
    frame() { step(g, DT); render(g); },
    info() { return { visible: w.state[ABI.H_VISIBLE], overlays: w.overlays.length }; },
    ram() { const glB = w.glMem ? w.glMem.mesh + w.glMem.tex : 0; return { wasmBytes: w.e.memory.buffer.byteLength, glBytes: glB, total: w.e.memory.buffer.byteLength + glB }; },
    drain() { const gl = w.gl; gl.finish(); const b = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); },
    golden() { return typeof w.golden === 'function' ? w.golden() : null; },
  };
}
