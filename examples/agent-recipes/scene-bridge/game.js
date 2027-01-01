// Recipe: scene-bridge — SceneBridge diffing importer (three-like objects -> ECS entities) (P1.6 building block).
import { Weblood, ecsInit, mirrorExtract } from '../../../host/web/wl.js';
import { SceneBridge } from '../../../host/web/wl_scene_bridge.js';

const canvas = document.getElementById('view');
const hud = document.getElementById('hud');
canvas.width = innerWidth; canvas.height = innerHeight;
const w = await Weblood.load(canvas);
w.resize(innerWidth, innerHeight, Math.min(devicePixelRatio || 1, 2));
const ecs = ecsInit(w, 1024);
const bridge = new SceneBridge(ecs);
const mirrorIds = [];
let frames = 0, lastWritten = 0, stableFrames = 0;
window.__demo = { frames: 0, err: null, entities: 0, records: 0, calls: 0, tris: 0, bridge: 0, fieldsWritten: 0, stableFrames: 0 };
function frame() {
  try {
    const t = frames / 60;
    // 30 orbiting crates; every 90 frames one despawns (list shrinks) to exercise despawn diffing
    const count = 30 - Math.floor(frames / 90) % 6;
    const objs = [];
    for (let i = 0; i < count; i++) {
      const a = (i / 30) * Math.PI * 2 + t * 0.4, r = 2.2 + (i % 4) * 0.7;
      objs.push({ key: 'crate' + i, mesh: i % 3, material: 0, pos: [Math.cos(a) * r, -0.4 + (i % 3) * 0.45, Math.sin(a) * r], visible: true });
    }
    const before = bridge.stats.fieldsWritten;
    const n = bridge.sync(objs);
    const wrote = bridge.stats.fieldsWritten - before;
    if (wrote === 0) stableFrames++;
    lastWritten = wrote;
    ecs.run(1 / 60);
    const ex = ecs.extract();
    mirrorExtract(w, ex, mirrorIds);
    w.setCamera([0, 6, 11], [0, 0, 0], [0, 1, 0], 1.0472, 0.1, 100);
    w.step(1 / 60); w.render();
    frames++;
    const d = window.__demo; d.frames = frames; d.entities = ecs.alive(); d.records = ex.count; d.calls = w.info().render.calls; d.tris = w.info().render.triangles;
    d.bridge = n; d.fieldsWritten = wrote; d.stableFrames = stableFrames;
    if (frames % 10 === 0) hud.textContent = `scene-bridge — ${n} objs -> ${d.entities} entities, ${ex.count} records, wrote ${wrote} fields (${bridge.stats.spawned} spawned, ${bridge.stats.despawned} despawned), frames ${frames}`;
  } catch (err) { window.__demo.err = String(err && (err.stack || err)); hud.textContent = 'ERROR ' + window.__demo.err; }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
