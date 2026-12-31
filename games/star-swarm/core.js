// Star Swarm — shared deterministic game core. IDENTICAL rules for both engines.
// 200 chasing enemies (dynamic instances), autopilot ship firing laser streaks,
// 800 star points, deterministic mulberry32 spawns, distance collision, scoring.
export function mulberry32(a) {
  return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
export const N_ENEMIES = 200, N_BULLETS = 48, N_STARS = 800, DT = 1 / 60;

function respawn(e, rng, alive) {
  const a = rng() * 6.283185, r = 70 + rng() * 85;
  e.x = Math.cos(a) * r; e.y = (rng() - 0.5) * 46; e.z = Math.sin(a) * r;
  e.alive = alive || 0; e.chase = 5.5 + rng() * 6;
  return e;
}

export function createGame(seed = 1337) {
  const rng = mulberry32(seed);
  const st = { t: 0, frame: 0, score: 0, kills: 0, _rng: rng,
    player: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 },
    enemies: [], bullets: [], stars: new Float32Array(N_STARS * 3) };
  for (let i = 0; i < N_ENEMIES; i++) { const e = respawn({}, rng, 1); e.s = 1.1 + rng() * 1.7; e.ph = rng() * 6.283; st.enemies.push(e); }
  for (let i = 0; i < N_BULLETS; i++) st.bullets.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0 });
  for (let i = 0; i < N_STARS; i++) {
    const a = rng() * 6.283185, b = (rng() - 0.5) * 3.14159, r = 190 + rng() * 150;
    st.stars[i * 3] = Math.cos(b) * Math.cos(a) * r; st.stars[i * 3 + 1] = Math.sin(b) * r; st.stars[i * 3 + 2] = Math.cos(b) * Math.sin(a) * r;
  }
  return st;
}

export function step(st, dt) {
  st.frame++; st.t += dt;
  const rng = st._rng, p = st.player;
  // autopilot: figure-8 strafe path, banking look
  p.x = Math.sin(st.t * 0.7) * 14; p.y = Math.sin(st.t * 1.1) * 6; p.z = Math.cos(st.t * 0.5) * 10;
  p.yaw = st.t * 0.9; p.pitch = Math.sin(st.t * 1.7) * 0.3;
  const E = st.enemies; let best = -1, bd = 1e18;
  for (let i = 0; i < E.length; i++) {
    const e = E[i];
    if (!e.alive) { e.ph -= dt; if (e.ph <= 0) respawn(e, rng, 1); continue; }
    const dx = p.x - e.x, dy = p.y - e.y, dz = p.z - e.z, d2 = dx * dx + dy * dy + dz * dz;
    const d = Math.sqrt(d2) || 1, k = e.chase * dt / d;
    e.x += dx * k; e.y += dy * k; e.z += dz * k;
    if (d2 < bd) { bd = d2; best = i; }
  }
  // fire every 6th frame at nearest enemy
  if (st.frame % 6 === 0 && best >= 0) {
    let slot = -1;
    for (let i = 0; i < st.bullets.length; i++) if (st.bullets[i].life <= 0) { slot = i; break; }
    if (slot >= 0) {
      const e = E[best], b = st.bullets[slot];
      const dx = e.x - p.x, dy = e.y - p.y, dz = e.z - p.z, d = Math.hypot(dx, dy, dz) || 1;
      b.x = p.x; b.y = p.y; b.z = p.z; b.vx = dx / d * 95; b.vy = dy / d * 95; b.vz = dz / d * 95; b.life = 1.5;
    }
  }
  // bullets: move + sphere collision vs enemies
  for (let i = 0; i < st.bullets.length; i++) {
    const b = st.bullets[i]; if (b.life <= 0) continue;
    b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.life -= dt;
    if (b.life <= 0) { b.life = 0; continue; }
    for (let j = 0; j < E.length; j++) {
      const e = E[j]; if (!e.alive) continue;
      const dx = e.x - b.x, dy = e.y - b.y, dz = e.z - b.z, rr = e.s * 2.2;
      if (dx * dx + dy * dy + dz * dz < rr * rr) { e.alive = 0; e.ph = 1.1 + rng() * 0.8; b.life = 0; st.score += 10; st.kills++; break; }
    }
  }
  return st;
}

/** Laser streak geometry (line pair per live bullet, unused parked at -999), shared by both adapters. */
export function laserVerts(st, out) {
  let o = 0;
  for (let i = 0; i < st.bullets.length; i++) {
    const b = st.bullets[i]; if (b.life <= 0) continue;
    out[o++] = b.x; out[o++] = b.y; out[o++] = b.z;
    out[o++] = b.x - b.vx * 0.05; out[o++] = b.y - b.vy * 0.05; out[o++] = b.z - b.vz * 0.05;
  }
  for (; o < out.length; o++) out[o] = -999;
  return out;
}
