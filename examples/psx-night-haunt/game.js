// PSX Night Haunt — weblood engine version. Same scene/gameplay as bench/games/psx-night-haunt (Bevy 0.19.1).
// Assets: assets/psx/*.glb (CC0, Vuena mega starter). Kernel draws; host applies materials, sun shadows,
// point lights, fog, ACES tone mapping and post bloom. Deterministic NPC/hero motion from t = frame/60.
import { Weblood } from '../../host/web/wl.js?v=31';
import * as G from '../../host/web/wl_geo.js';

const canvas = document.getElementById('c'), hudEl = document.getElementById('hud');
const Q = new URLSearchParams(location.search);
const w = await Weblood.load(canvas, { wasmUrl: '../../host/web/wl.wasm' });
w.setGltfFlipY(false);   // glTF textures are top-left origin: upload unflipped (palette rows otherwise sample the magenta gutter)
let rt = null;
const fit = () => { const dpr = 1; w.resize(innerWidth, innerHeight, dpr); rt = w.addRenderTarget(canvas.width, canvas.height); };
fit(); addEventListener('resize', fit);

// ── assets (shared list with the Bevy build) ─────────────────────────────────
const PSX = ['blocky_01_hero','blocky_05_wizard','blocky_06_pirate','blocky_09_zombie','monster_03_ghost','monster_10_skeleton','prop_02_pumpkin_medium','prop_04_jackolantern','prop_05_gravestone_round','prop_08_candle','prop_20_skull','px_barrel','px_candle','px_chair_wood','px_crate_wood','px_note_paper','px_vhs_tape'];
w.setMaps(true);
const M = {};
for (const name of PSX) { const before = w.meshCount; const total = await w.loadGlb(`../../assets/psx/${name}.glb`); M[name] = before; if (total <= before) throw new Error('glb load failed ' + name); }
// static bind-pose bakes of the rigged NPC GLBs (tools/psx/bake_static_glb.py): same characters in both engines
const STATIC_NPCS = ['blocky_09_zombie', 'blocky_05_wizard', 'blocky_06_pirate', 'monster_03_ghost', 'monster_10_skeleton'];
for (const name of STATIC_NPCS) { const before = w.meshCount; await w.loadGlb(`../../assets/psx/static/${name}.glb`); M[name] = before; }

if (Q.has('noemis')) for (let mi = 2; mi < w.materials.length; mi++) w.setMaterial(mi, { emissiveIntensity: 0 });
// ── renderer setup: fog, lights, shadows, tone mapping ──────────────────────
w.setClear(0.02, 0.025, 0.04).setToneMapping(true, 0.85, 'aces');
w.setAmbient(0.07, 0.08, 0.12).setFog(26, 0.045, 0.055, 0.09);
if (!Q.has('nosun')) w.setDirectionalLight({ pos: [-9, 14, 6], target: [0, 0, 0], color: [0.62, 0.72, 1.0], intensity: 0.55 });
if (!Q.has('noshadow')) w.setShadows(true, { size: 1024, mode: 'pcfsoft', bias: 0.004, normalBias: 0.03 });
const CANDLE_LIGHTS = [[-6.2, 0.9, -3.6], [6.8, 0.9, -5.2], [0.4, 0.9, 7.4], [8.6, 0.9, 4.0]];
if (!Q.has('nolights')) w.setLights({ points: CANDLE_LIGHTS.map((p) => ({ pos: p, color: [1.0, 0.55, 0.22], intensity: 6, range: 7.5 })) });

// ── world ───────────────────────────────────────────────────────────────────
const ground = w.addGeometry(G.plane(44, 44, 1, 1), { color: [0.10, 0.12, 0.09], kind: 'standard', mat: { metalness: 0.0, roughness: 0.95 } });
const eGround = w.spawn(ground, 0, 0, 0, 1); w.setQuat(eGround, -0.7071, 0, 0, 0.7071);
const spawn = (name, x, y, z, s = 1, yaw = 0) => { const e = w.spawn(M[name], x, y, z, s); if (yaw) w.setQuat(e, 0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)); return e; };

// static PSX props (identical positions to the Bevy scene description)
const PROPS = [
  ['prop_05_gravestone_round', -5.5, 0, -4.0, 1.1, 0.2], ['prop_05_gravestone_round', -3.4, 0, -6.2, 1.0, -0.3], ['prop_05_gravestone_round', 3.6, 0, -5.6, 1.2, 0.1],
  ['prop_05_gravestone_round', 5.9, 0, -2.4, 1.0, 0.5], ['prop_05_gravestone_round', -7.4, 0, 1.2, 1.15, -0.1], ['prop_05_gravestone_round', 2.2, 0, -7.8, 0.95, 0.25],
  ['prop_02_pumpkin_medium', -2.0, 0, 3.4, 0.9, 0.3], ['prop_02_pumpkin_medium', 4.2, 0, 2.6, 0.8, -0.6], ['prop_02_pumpkin_medium', 7.2, 0, -0.6, 0.85, 0.9],
  ['px_crate_wood', -6.6, 0, -2.2, 1.0, 0.35], ['px_crate_wood', -6.0, 0, -0.9, 0.8, -0.2], ['px_crate_wood', 8.4, 0, 3.6, 1.0, 0.1], ['px_crate_wood', 8.9, 0, 4.4, 0.75, 0.5],
  ['px_barrel', 5.4, 0, 5.6, 1.0, 0], ['px_barrel', 6.2, 0, 6.2, 1.0, 0.4], ['px_barrel', -8.2, 0, -4.8, 1.0, 0],
  ['px_chair_wood', 0.8, 0, -3.2, 1.0, 2.6], ['px_chair_wood', -0.8, 0, -3.0, 1.0, 0.5],
  ['prop_20_skull', 0.1, 0.02, -3.1, 1.2, 0.8], ['prop_08_candle', 0.0, 0.02, -2.9, 1.0, 0], ['prop_08_candle', 4.0, 0.02, 2.4, 1.0, 0],
  ['px_vhs_tape', -3.2, 0.02, 2.2, 1.0, 0.6], ['px_note_paper', 6.0, 0.02, 1.8, 1.1, 0.2],
];
const propEnts = PROPS.map(([n, x, y, z, s, yaw]) => spawn(n, x, y, z, s, yaw));
// jack-o-lanterns + candles glow (tint above the bloom threshold)
const GLOWS = [spawn('prop_04_jackolantern', -1.2, 0, 5.8, 1.0, 0.4), spawn('prop_04_jackolantern', 7.8, 0, 2.8, 1.0, -0.5), spawn('prop_08_candle', -6.2, 0.02, -3.6, 1.0, 0), spawn('px_candle', 6.8, 0.02, -5.2, 1.0, 0), spawn('px_candle', 0.4, 0.02, 7.4, 1.0, 0), spawn('prop_08_candle', 8.6, 0.02, 4.0, 1.0, 0)];
for (const e of GLOWS) w.setTint(e, 2.2, 1.25, 0.55);

// collectibles (need to be picked up) + NPCs (patrol in circles or chase)
const NOTES = [[6.0, 1.8], [-3.2, 2.2], [-7.0, -4.6], [3.0, 6.6]];
const notes = NOTES.map(([x, z], i) => spawn(i < 2 ? 'px_note_paper' : 'px_vhs_tape', x, 0.05, z, 1.2, i * 0.7));
// NOTE: weblood's kernel has one global skin bone palette (wl_hero = the player), so rigged character
// GLBs only render as the player. The rigged NPCs (zombie/ghost/skeleton/wizard/pirate) are kept in
// assets/psx for the Bevy twin; here the "haunts" are non-skinned PSX props that patrol/chase.
// Default NPC set = the rigged PSX characters (static bind-pose bakes; the kernel renders the live skinned
// hero via its single bone palette). `?npc=haunts` falls back to the non-skinned PSX prop haunts.
const NPCS_RIGGED = [
  { mesh: 'blocky_09_zombie', cx: -4, cz: 4, r: 3.2, w: 0.55, ph: 0.0, y: 0.0, s: 1.0 },
  { mesh: 'monster_03_ghost', cx: 4.5, cz: -3.5, r: 2.8, w: -0.7, ph: 1.3, y: 0.0, s: 1.0 },
  { mesh: 'monster_10_skeleton', cx: 0, cz: 0, r: 0, w: 0, ph: 0.5, chase: true, y: 0.0, s: 1.0 },
  { mesh: 'blocky_05_wizard', cx: 7, cz: 5, r: 2.4, w: 0.45, ph: 2.2, y: 0.0, s: 1.0 },
  { mesh: 'blocky_06_pirate', cx: -7, cz: -1, r: 2.0, w: -0.5, ph: 3.1, y: 0.0, s: 1.0 },
];
const NPCS_HAUNTS = [
  { mesh: 'prop_04_jackolantern', cx: -4, cz: 4, r: 3.2, w: 0.55, ph: 0.0, y: 0.9, s: 1.3 },
  { mesh: 'prop_20_skull', cx: 4.5, cz: -3.5, r: 2.8, w: -0.7, ph: 1.3, y: 1.1, s: 2.0 },
  { mesh: 'prop_02_pumpkin_medium', cx: 0, cz: 0, r: 0, w: 0, ph: 0.5, chase: true, y: 0.8, s: 1.5 },
  { mesh: 'prop_20_skull', cx: 7, cz: 5, r: 2.4, w: 0.45, ph: 2.2, y: 1.0, s: 1.8 },
  { mesh: 'prop_04_jackolantern', cx: -7, cz: -1, r: 2.0, w: -0.5, ph: 3.1, y: 0.9, s: 1.2 },
];
const NPCS = Q.get('npc') === 'haunts' ? NPCS_HAUNTS : NPCS_RIGGED;
const npcs = NPCS.map((n) => ({ ...n, ent: spawn(n.mesh, n.cx, n.y, n.cz, n.s, 0) }));
// hero: the one skinned character, rendered through the kernel skin palette (wl_hero) + animated by wl_step
const hero = w.hero(M.blocky_01_hero, 1.15) >>> 0;

// ── gameplay state ──────────────────────────────────────────────────────────
const keys = {};
addEventListener('keydown', (e) => { keys[e.key.toLowerCase()] = true; });
addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });
let heroPos = [0, 0, 1.5], heroYaw = 0, score = 0, timeLeft = 60, frames = 0, lastT = performance.now();
const perfSamples = []; let perfT0 = 0;
const taken = new Array(notes.length).fill(false);
const FIELD = 12;
window.__w = w; window.__demo = { mapsEnabled: w.mapsEnabled, matKinds: (w.materials || []).slice(0, 8), frames: 0, err: null, score: 0, notes: 0, timeLeft: 60, heroPos: [0, 0, 1.5], calls: 0, tris: 0, meshes: w.meshCount, lights: CANDLE_LIGHTS.length };

function frame(now) {
  try {
    if (Q.has('perf')) perfT0 = performance.now();
    const dt = Math.min(0.05, (now - lastT) / 1000) || 1 / 60; lastT = now;
    const t = frames / 60;
    // input (WASD / arrows) relative to world; hero turns to face movement direction
    const ix = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0);
    const iz = (keys.s || keys.arrowdown ? 1 : 0) - (keys.w || keys.arrowup ? 1 : 0);
    if (ix || iz) {
      const L = Math.hypot(ix, iz) || 1;
      heroPos[0] = Math.max(-FIELD, Math.min(FIELD, heroPos[0] + ix / L * 6.5 * dt));
      heroPos[2] = Math.max(-FIELD, Math.min(FIELD, heroPos[2] + iz / L * 6.5 * dt));
      heroYaw = Math.atan2(ix, iz);
    }
    // deterministic NPC motion: patrollers orbit (t), chaser follows the hero
    for (const n of npcs) {
      let x, z, yaw;
      if (n.chase) { const dx = heroPos[0] - n.cx, dz = heroPos[2] - n.cz; x = heroPos[0] - dx * 0.35; z = heroPos[2] - dz * 0.35; yaw = Math.atan2(dx, dz); }
      else { const a = t * n.w + n.ph; x = n.cx + Math.cos(a) * n.r; z = n.cz + Math.sin(a) * n.r; yaw = a + Math.PI / 2; }
      w.setPos(n.ent, x, n.y, z); w.setQuat(n.ent, 0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2));
    }
    if (hero) w.setPos(hero, heroPos[0], 0, heroPos[2]); w.setQuat(hero, 0, Math.sin(heroYaw / 2), 0, Math.cos(heroYaw / 2));
    // collect notes/vhs
    let got = 0;
    for (let i = 0; i < notes.length; i++) {
      if (taken[i]) { got++; continue; }
      const sx = NOTES[i][0] - heroPos[0], sz = NOTES[i][1] - heroPos[2];
      if (sx * sx + sz * sz < 1.3 * 1.3) { taken[i] = true; score += 10; w.setScale(notes[i], 0); got++; }
    }
    // third-person chase camera
    const tgt = [heroPos[0], 1.35, heroPos[2]];
    const cam = [heroPos[0] * 0.72, 5.6, heroPos[2] * 0.72 + 8.2];
    w.setCamera(cam, tgt, [0, 1, 0], 55 * Math.PI / 180, 0.1, 80);
    w.setFog(26 + Math.sin(t * 0.2) * 1.5, 0.045, 0.055, 0.09);       // slow fog breathing
    w.step(dt);   // kernel anim evaluate + bone palette for the skinned hero
    if (Q.has('nobloom')) { w.render(); } else if (Q.has('plainpost')) { w.renderPost(rt, 0); } else { w.renderBloom(rt, { threshold: 0.6, intensity: 0.7, radius: 1.6, scale: 0.5 }); }
    if (Q.has('perf')) { w.gl.finish(); perfSamples.push(performance.now() - perfT0); }
    if (Q.has('perf') && perfSamples.length === 120) { const a = perfSamples.slice().sort((x, y) => x - y); window.__demo.perf = { lab_ms: +a[60].toFixed(3), p95_ms: +a[113].toFixed(3), n: 120, note: 'CPU+gl.finish per frame, 1280x720 DPR1, includes bloom+shadow pass' }; Q.delete('perf'); }
    frames++;
    const ri = w.info().render, d = window.__demo;
    d.glErr = w.gl ? w.gl.getError() : null;
    d.frames = frames; d.score = score; d.notes = got; d.heroPos = heroPos.map((v) => +v.toFixed(2)); d.calls = ri.calls; d.tris = ri.triangles;
    if (frames % 10 === 0) hudEl.innerHTML = `PSX NIGHT HAUNT &nbsp;·&nbsp; score <b>${score}</b> &nbsp; notes <b>${got}/${notes.length}</b> &nbsp; calls ${ri.calls} · tris ${ri.triangles}<br><span class="dim">WASD / arrows move · collect notes + tapes · ${w.meshCount} meshes · ${CANDLE_LIGHTS.length} candle lights · sun shadows · bloom</span>`;
  } catch (err) { window.__demo.err = String(err && (err.stack || err)); hudEl.textContent = 'ERROR ' + window.__demo.err; }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
