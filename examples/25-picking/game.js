// G10 showcase — triangle-accurate picking (meshes + sprites + lines) with OrbitControls.
import { Weblood, ABI } from '../../host/web/wl.js';
import * as G from '../../host/web/wl_geo.js';
const canvas = document.getElementById('c'), hud = document.getElementById('hud');
const w = await Weblood.load(canvas, { wasmUrl: '../../host/web/wl.wasm' });
const fit = () => w.resize(innerWidth, innerHeight, Math.min(devicePixelRatio || 1, 2));
fit(); addEventListener('resize', fit);
w.setClear(0.02, 0.025, 0.04); w.setAmbient(0.45, 0.47, 0.52);
w.setSky({ top: [0.07, 0.11, 0.26], horizon: [0.45, 0.38, 0.36], ground: [0.04, 0.04, 0.05], sunDir: [-0.4, 0.25, -0.9], sunColor: [1.0, 0.7, 0.4], sunSize: 0.9994 });
w.setDirectionalLight({ pos: [4, 6, 5], target: [0, 0, 0], color: [1.0, 0.94, 0.85], intensity: 1.2 });

// grid of runtime meshes (box / sphere / cone / torus)
const kinds = [[G.box(1.1, 1.1, 1.1, 1, 1, 1), 'box'], [G.sphere(0.7, 20, 12), 'sphere'], [G.cone(0.7, 1.3, 16), 'cone'], [G.torus(0.55, 0.24, 12, 20), 'torus']];
const cols = [[0.85, 0.45, 0.3], [0.35, 0.7, 0.85], [0.75, 0.7, 0.35], [0.6, 0.5, 0.85]];
const ents = [], info = {};
const meshes = kinds.map((k, i) => w.addGeometry(k[0], { color: cols[i], kind: 'standard', mat: { metalness: 0.2, roughness: 0.45 } }));
let ei = 0;
for (let r = 0; r < 2; r++) for (let cix = 0; cix < 4; cix++) {
  const mi = ei % 4;
  const id = w.spawn(meshes[mi], (cix - 1.5) * 2.0, 0.6, -r * 2.0 + 0.6, 1);
  ents.push(id); info[id] = { name: kinds[mi][1] + ' #' + (ei + 1), base: cols[mi] };
  ei++;
}
// pickable sprites + a line
const sp1 = w.addSprite({ pos: [-3.4, 2.2, 1.5], size: 0.45, color: [1.0, 0.3, 0.6] });
const sp2 = w.addSprite({ pos: [3.4, 2.2, 1.5], size: 0.45, color: [0.3, 1.0, 0.6] });
w.addLines(new Float32Array([-4, 0.05, 2.0, 4, 0.05, 2.0]), [1, 1, 0.4]);
const floor = w.addGeometry(G.plane(14, 10, 1, 1), { color: [0.12, 0.13, 0.17], kind: 'standard', mat: { metalness: 0.05, roughness: 0.9 } });
const fEnt = w.spawn(floor, 0, 0, -0.5, 1); w.setQuat(fEnt, -0.7071, 0, 0, 0.7071);

const ctl = w.createControls('orbit', canvas, { target: [0, 0.6, -0.4], dist: 9.5, yaw: 0.0, pitch: 0.42, minD: 3, maxD: 24, enableDamping: true, dampingFactor: 0.14 });
let selected = null, lastHit = null;
canvas.addEventListener('pointerup', (e) => {
  if (e.button !== 0) return;
  const hit = w.pick(e.clientX * (canvas.width / innerWidth), e.clientY * (canvas.height / innerHeight));
  lastHit = hit;
  if (selected) { const inf = info[selected]; if (inf) w.setTint(selected, inf.base[0], inf.base[1], inf.base[2]); selected = null; }
  if (hit && hit.kind === 'mesh' && info[hit.id]) {
    selected = hit.id; w.setTint(hit.id, 1.0, 0.9, 0.2);
  } else if (hit && hit.kind === 'sprite') { sp1.color = [1, 0.9, 0.3]; sp2.color = [1, 0.9, 0.3]; }
});
let frames = 0;
function frame() {
  frames++;
  ctl.update(1 / 60);
  w.setCamera(ctl.eye(), ctl.target, [0, 1, 0], 45 * Math.PI / 180, 0.1, 200);
  w.render();
  const sel = selected ? info[selected].name : '—';
  window.__demo = { frames, ctl: ctl.state(), lastHit: lastHit ? { kind: lastHit.kind, id: lastHit.id, dist: Math.round(lastHit.dist * 100) / 100, face: lastHit.faceIndex } : null, selected: sel };
  hud.textContent = `weblood · G10 picking — triangle-accurate raycast · OrbitControls (drag rotate, wheel zoom, right-drag pan)\n`
    + `click an object/sprite: selected ${sel}  ${lastHit ? `last hit ${lastHit.kind} d=${lastHit.dist.toFixed(2)} face ${lastHit.faceIndex}` : 'no hit yet'}\n`
    + `objects ${ents.length} · sprites 2 · calls ${w.info().render.calls} · tris ${w.info().render.triangles}`;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
