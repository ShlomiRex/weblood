// Cube Rush — a small weblood ECS game.
// Engine work (per frame, in Blood wasm): schedule.run(time_tick, drag_velocity, move_posvel) integrates every
// entity with Position+Velocity, then RenderExtract v3 packs the visible meshes for the host to draw.
// Game rules (in JS on the ECS): player crate steers with Arrows/WASD, gems are collected by touching them,
// 3 gem slots re-spawn at random spots, enemies chase the player, 3 lives, 60 s timer, R to restart.
import { Weblood, ecsInit, mirrorExtract } from '../../host/web/wl.js';

const canvas = document.getElementById('view');
const hudEl = document.getElementById('hud');
const center = document.getElementById('center'), ctitle = document.getElementById('ctitle'), csub = document.getElementById('csub');
canvas.width = innerWidth; canvas.height = innerHeight;
const w = await Weblood.load(canvas);
w.resize(innerWidth, innerHeight, Math.min(devicePixelRatio || 1, 2));
const ecs = ecsInit(w, 512);

const C_TRANSFORM = 0, C_MESHREF = 2, C_POSITION = 9, C_VELOCITY = 10, PREFAB_CRATE_1B = 2;
const MESH_PLAYER = 0, MESH_GEM = 1, MESH_ENEMY = 2;
const FIELD = 9;                         // playfield half-extent (X/Z)
const keys = {};
addEventListener('keydown', (e) => { keys[e.key.toLowerCase()] = true; if (e.key.toLowerCase() === 'r' && state !== 'play') start(); });
addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });
addEventListener('resize', () => { canvas.width = innerWidth; canvas.height = innerHeight; w.resize(innerWidth, innerHeight, Math.min(devicePixelRatio || 1, 2)); });

function entity(mesh, x, y, z, scale) {
  const h = ecs.spawn(PREFAB_CRATE_1B);
  ecs.set(h, C_TRANSFORM, 0, x); ecs.set(h, C_TRANSFORM, 1, y); ecs.set(h, C_TRANSFORM, 2, z);
  ecs.set(h, C_POSITION, 0, x); ecs.set(h, C_POSITION, 1, y); ecs.set(h, C_POSITION, 2, z);
  ecs.set(h, C_TRANSFORM, 7, scale); ecs.set(h, C_TRANSFORM, 8, scale); ecs.set(h, C_TRANSFORM, 9, scale);
  ecs.set(h, C_MESHREF, 0, mesh); ecs.set(h, C_MESHREF, 2, 1);
  ecs.add(h, C_VELOCITY);
  return h;
}
const rnd = (s) => (Math.random() * 2 - 1) * s;
function rndFar(px, pz, minD) { for (let i = 0; i < 24; i++) { const x = rnd(FIELD), z = rnd(FIELD); if (Math.hypot(x - px, z - pz) >= minD) return [x, z]; } return [Math.sign(rnd(1)) * FIELD, 0]; }
let state = 'menu', player = 0, gems = [], enemies = [], score = 0, lives = 3, timeLeft = 60, invuln = 0, best = +(localStorage.getItem('cubeRushBest') || 0);
const mirrorIds = [];
let frames = 0, lastT = performance.now();

function start() {
  for (const h of [player, ...gems, ...enemies]) if (h) ecs.despawn(h);
  player = entity(MESH_PLAYER, 0, 0.5, 0, 1.1);
  gems = [0, 1, 2].map(() => { const [x, z] = rndFar(0, 0, 1.0); return entity(MESH_GEM, x, 0.6, z, 0.7); });
  enemies = [0, 1].map(() => { const [x, z] = rndFar(0, 0, 6.0); return entity(MESH_ENEMY, x, 0.6, z, 0.9); });
  score = 0; lives = 3; timeLeft = 60; invuln = 1.5; state = 'play';
  center.style.display = 'none';
  ecs.setState(1);
}
function gameOver(won) {
  state = 'over';
  ecs.setState(0);
  if (score > best) { best = score; localStorage.setItem('cubeRushBest', String(best)); }
  ctitle.textContent = won ? `TIME! Score ${score}` : `Caught! Score ${score}`;
  csub.textContent = `best ${best} · press R to restart`;
  center.style.display = 'flex';
}
window.__demo = { frames: 0, err: null, state: 'menu', score: 0, lives: 3, invuln: 0, entities: 0, records: 0, calls: 0, tris: 0, playerPos: [0, 0, 0] };

function frame(now) {
  try {
    const dt = Math.min(0.05, (now - lastT) / 1000) || 1 / 60; lastT = now;
    if (state === 'play') {
      // input -> player velocity (drag_velocity in the kernel applies air drag, move_posvel integrates)
      const ix = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0);
      const iz = (keys.s || keys.arrowdown ? 1 : 0) - (keys.w || keys.arrowup ? 1 : 0);
      const speed = 11;
      ecs.set(player, C_VELOCITY, 0, ix * speed); ecs.set(player, C_VELOCITY, 2, iz * speed);
      // enemies chase the player slowly
      for (const e of enemies) {
        const px = ecs.get(player, C_POSITION, 0), pz = ecs.get(player, C_POSITION, 2);
        const ex = ecs.get(e, C_POSITION, 0), ez = ecs.get(e, C_POSITION, 2);
        const dx = px - ex, dz = pz - ez, L = Math.hypot(dx, dz) || 1, es = 2.4;
        ecs.set(e, C_VELOCITY, 0, dx / L * es); ecs.set(e, C_VELOCITY, 2, dz / L * es);
      }
      // kernel schedule: time_tick, drag_velocity (v *= 1 - 0.5*dt), move_posvel (pos += v*dt)
      ecs.run(dt);
      // keep everyone inside the field (bounce + clamp in JS on the ECS columns)
      for (const h of [player, ...gems, ...enemies]) {
        for (const off of [0, 2]) {
          const v = ecs.get(h, C_POSITION, off);
          if (v > FIELD) { ecs.set(h, C_POSITION, off, FIELD); const vv = ecs.get(h, C_VELOCITY, off); if (vv > 0) ecs.set(h, C_VELOCITY, off, -vv); }
          else if (v < -FIELD) { ecs.set(h, C_POSITION, off, -FIELD); const vv = ecs.get(h, C_VELOCITY, off); if (vv < 0) ecs.set(h, C_VELOCITY, off, -vv); }
        }
      }
      // RenderExtract reads Transform (comp 0); the kernel's move_posvel writes Position (comp 9) — sync for draw
      for (const h of [player, ...gems, ...enemies]) {
        ecs.set(h, C_TRANSFORM, 0, ecs.get(h, C_POSITION, 0));
        ecs.set(h, C_TRANSFORM, 1, ecs.get(h, C_POSITION, 1));
        ecs.set(h, C_TRANSFORM, 2, ecs.get(h, C_POSITION, 2));
      }
      // gems: collect when within 1.25, respawn elsewhere
      const px = ecs.get(player, C_POSITION, 0), pz = ecs.get(player, C_POSITION, 2);
      for (let i = 0; i < gems.length; i++) {
        const g = gems[i], dx = ecs.get(g, C_POSITION, 0) - px, dz = ecs.get(g, C_POSITION, 2) - pz;
        if (dx * dx + dz * dz < 1.25 * 1.25) {
          score++; ecs.set(g, C_POSITION, 0, rnd(FIELD)); ecs.set(g, C_POSITION, 2, rnd(FIELD));
          ecs.set(g, C_VELOCITY, 0, 0); ecs.set(g, C_VELOCITY, 2, 0);
        }
      }
      // enemies: caught when within 1.1 -> lose a life + 1.5 s invulnerability, enemy respawns far away
      invuln = Math.max(0, invuln - dt);
      for (const e of enemies) {
        const dx = ecs.get(e, C_POSITION, 0) - px, dz = ecs.get(e, C_POSITION, 2) - pz;
        if (invuln <= 0 && dx * dx + dz * dz < 1.1 * 1.1) {
          lives--; invuln = 1.5;
          const [ex2, ez2] = rndFar(px, pz, 7.0);
          ecs.set(e, C_POSITION, 0, ex2); ecs.set(e, C_POSITION, 2, ez2);
          ecs.set(e, C_VELOCITY, 0, 0); ecs.set(e, C_VELOCITY, 2, 0);
          if (lives <= 0) gameOver(false);
        }
      }
      if (state === 'play') { timeLeft -= dt; if (timeLeft <= 0) gameOver(true); }
    } else {
      ecs.run(dt);
    }
    const ex = ecs.extract();
    mirrorExtract(w, ex, mirrorIds);
    // camera: slight chase tilt over the field
    const cx = state === 'play' ? ecs.get(player, C_POSITION, 0) * 0.35 : 0, cz = state === 'play' ? ecs.get(player, C_POSITION, 2) * 0.35 : 0;
    w.setCamera([cx, 13, cz + 12], [cx * 0.7, 0, cz * 0.7], [0, 1, 0], 1.0472, 0.1, 100);
    w.step(dt); w.render();
    frames++;
    const d = window.__demo; d.frames = frames; d.state = state; d.score = score; d.lives = lives; d.invuln = +invuln.toFixed(2); d.entities = ecs.alive(); d.records = ex.count;
    if (state === 'play') d.playerPos = [ecs.get(player, C_POSITION, 0), ecs.get(player, C_POSITION, 1), ecs.get(player, C_POSITION, 2)].map((v) => +v.toFixed(2));
    if (frames % 10 === 0) {
      const ri = w.info().render; d.calls = ri.calls; d.tris = ri.triangles;
      hudEl.innerHTML = `CUBE RUSH &nbsp; score <b>${score}</b> &nbsp; time <b>${Math.max(0, timeLeft).toFixed(1)}</b>s &nbsp; lives <b>${'♥'.repeat(Math.max(0, lives))}</b><br><span class="dim">WASD / arrows · collect green gems · avoid red cubes · R restart · best ${best}</span>`;
    }
  } catch (err) { window.__demo.err = String(err && (err.stack || err)); hudEl.textContent = 'ERROR ' + window.__demo.err; }
  requestAnimationFrame(frame);
}
ctitle.textContent = 'CUBE RUSH'; csub.textContent = 'press R (or start) to play';
window.__start = start;
center.style.display = 'flex';
// auto-start so the page is immediately playable
start();
requestAnimationFrame(frame);
