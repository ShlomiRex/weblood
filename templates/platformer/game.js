// __NAME__ — side-scroller starter: 2D camera, gravity + jump physics in JS, ECS platforms (templates/platformer).
import { Weblood, ecsInit, mirrorExtract } from '../../host/web/wl.js';

const canvas = document.getElementById('view');
const hud = document.getElementById('hud');
canvas.width = innerWidth; canvas.height = innerHeight;
const w = await Weblood.load(canvas);
w.resize(innerWidth, innerHeight, Math.min(devicePixelRatio || 1, 2));
const keys = {};
addEventListener('keydown', (e) => { keys[e.key.toLowerCase()] = true; });
addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });

const C_TRANSFORM = 0, C_MESHREF = 2, PREFAB_CRATE_1B = 2;
const ecs = ecsInit(w, 1024);
// platforms: [x, y, w] — the player is a separate JS object drawn as one more crate
const platforms = [[-3, 0, 6], [5, 1.5, 4], [-8, -1, 4], [10, -0.5, 5], [-1, -3, 12]];
const platHandles = platforms.map(([x, y, wd], i) => {
  const h = ecs.spawn(PREFAB_CRATE_1B);
  ecs.set(h, C_TRANSFORM, 0, x); ecs.set(h, C_TRANSFORM, 1, y - 0.25); ecs.set(h, C_TRANSFORM, 2, 0);
  ecs.set(h, C_TRANSFORM, 7, wd); ecs.set(h, C_TRANSFORM, 8, 0.5); ecs.set(h, C_TRANSFORM, 9, 2);
  ecs.set(h, C_MESHREF, 0, i % 3); ecs.set(h, C_MESHREF, 2, 1);
  return h;
});
const player = { x: -3, y: 2, w: 0.8, h: 0.8, vx: 0, vy: 0, onGround: false };
const mirrorIds = [];
let frames = 0;
window.__demo = { frames: 0, err: null, entities: 0, records: 0, calls: 0, tris: 0, player: null, jumps: 0, jumpCount: 0 };
function frame() {
  try {
    const dt = 1 / 60;
    const left = keys.a || keys.arrowleft, right = keys.d || keys.arrowright, jump = keys.w || keys[' '] || keys.arrowup;
    player.vx = (right ? 4.5 : 0) - (left ? 4.5 : 0);
    if (jump && player.onGround) { player.vy = 7.5; player.onGround = false; window.__demo.jumpCount++; }
    player.vy -= 18 * dt;
    player.x += player.vx * dt; player.y += player.vy * dt;
    // land on the first platform whose top the player falls through
    player.onGround = false;
    for (const [px, py, pw] of platforms) {
      const top = py + 0.25;
      if (player.x + player.w / 2 > px - pw / 2 && player.x - player.w / 2 < px + pw / 2 && player.vy <= 0 && player.y - player.h / 2 <= top && player.y - player.h / 2 >= top - 0.6) {
        player.y = top + player.h / 2; player.vy = 0; player.onGround = true;
      }
    }
    if (player.y < -8) { player.x = -3; player.y = 2; player.vy = 0; }
    const ex = ecs.extract();
    // all ECS records are opaque; append the JS player as one extra opaque record and mirror once
    const rec = new Float32Array((ex.count + 1) * 12);
    rec.set(ex.rec);
    const o = ex.count * 12;
    rec[o + 2] = player.x; rec[o + 3] = player.y; rec[o + 4] = 0; rec[o + 9] = player.w; rec[o + 10] = player.h; rec[o + 11] = 1;
    mirrorExtract(w, { count: ex.count + 1, rec, phases: { opaque: ex.count + 1, transparent: 0, overlay: 0 } }, mirrorIds);
    // 2D camera follows the player
    w.setCamera([player.x, player.y + 1.5, 12], [player.x, player.y + 1.5, 0], [0, 1, 0], 1.0472, 0.1, 100);
    w.step(dt); w.render();
    frames++;
    const d = window.__demo; d.frames = frames; d.entities = ecs.alive(); d.records = ex.count; d.player = [+player.x.toFixed(2), +player.y.toFixed(2)]; d.jumps = d.jumpCount;
    if (frames % 10 === 0) { const ri = w.info().render; d.calls = ri.calls; d.tris = ri.triangles; hud.textContent = `__NAME__ — A/D move · W/Space jump · ${d.entities} platforms · player ${d.player.join(',')} · frames ${frames}`; }
  } catch (err) { window.__demo.err = String(err && (err.stack || err)); hud.textContent = 'ERROR ' + window.__demo.err; }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
