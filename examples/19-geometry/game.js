// G3 geometry builders showcase — every runtime geometry (wl_geo.js) registered in the kernel
// geo arena via addGeometry and rendered in one grid; edges overlay via addLines.
import { Weblood, ABI } from '../../host/web/wl.js';
import * as G from '../../host/web/wl_geo.js';
import { makeOrbit } from '../orbit.js';
const canvas = document.getElementById('c'), hud = document.getElementById('hud');
const w = await Weblood.load(canvas, { wasmUrl: '../../host/web/wl.wasm' });
const fit = () => w.resize(innerWidth, innerHeight, Math.min(devicePixelRatio || 1, 2));
fit(); addEventListener('resize', fit);
w.setMaps(true); w.setClear(0.02, 0.02, 0.03);
w.setAmbient(0.35, 0.36, 0.42);
w.setSun(0.4, 0.7, 0.6, 1.0, 0.96, 0.9);

// build shapes
const star = new G.Shape();
for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.45 : 1.0, a = i / 10 * Math.PI * 2 - Math.PI / 2; i === 0 ? star.moveTo(Math.cos(a) * r, Math.sin(a) * r) : star.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
star.closePath();
const blob = new G.Shape();
blob.moveTo(-0.7, -0.5).lineTo(0.3, -0.5).bezierCurveTo(1.1, -0.5, 1.1, 0.5, 0.3, 0.5).absarc(-0.1, 0, 0.35, Math.PI / 2, Math.PI * 1.5, false).closePath();
const helix = [];
for (let i = 0; i <= 12; i++) { const t = i / 12; helix.push([Math.cos(t * Math.PI * 3) * 0.55, t * 1.8 - 0.9, Math.sin(t * Math.PI * 3) * 0.55]); }

const ITEMS = [
  ['box', G.box(1.1, 1.1, 1.1, 2, 2, 2)],
  ['sphere', G.sphere(0.65, 20, 12)],
  ['cylinder', G.cylinder(0.5, 0.65, 1.2, 20, 2, false)],
  ['cone', G.cone(0.65, 1.2, 20, 2, false)],
  ['torus', G.torus(0.55, 0.22, 12, 32)],
  ['capsule', G.capsule(0.35, 0.8, 6, 14)],
  ['torusKnot', G.torusKnot(0.5, 0.14, 48, 8, 2, 3)],
  ['tube', G.tube(helix, 0.1, 40, 8, false)],
  ['lathe vase', G.lathe([[0.05, -0.8], [0.45, -0.6], [0.3, -0.1], [0.55, 0.4], [0.35, 0.75], [0.4, 0.85]], 22)],
  ['icosahedron', G.polyhedron('icosa', 0.65)],
  ['dodecahedron', G.polyhedron('dodeca', 0.65)],
  ['extrude star', G.extrude(star, { depth: 0.6 })],
  ['extrude blob', G.extrude(blob, { depth: 0.5, curveSegments: 8 })],
];
const ents = [];
let matId = -1;
ITEMS.forEach(([name, geo], i) => {
  const col = i % 3 === 0 ? [0.85, 0.55, 0.35] : i % 3 === 1 ? [0.55, 0.75, 0.85] : [0.65, 0.8, 0.5];
  const opts = matId < 0 ? { color: col, kind: 'standard', mat: { metalness: 0.25, roughness: 0.45 } } : { material: matId };
  const mid = w.addGeometry(geo, opts);
  if (matId < 0) matId = (w.geo[ABI.G_MAT_COUNT] | 0) - 1;
  const c = i % 5, r = Math.floor(i / 5);
  const e = w.spawn(mid, (c - 2) * 2.3, (1 - r) * 2.1, 0, 1);
  ents.push({ e, i });
});
// edges overlay: wireframe of a subdivided box (lattice right side)
const eb = G.edges(G.box(1.3, 1.3, 1.3, 3, 3, 3), 20);
const wire = new Float32Array(eb.length);
for (let i = 0; i < eb.length; i += 3) { wire[i] = eb[i] + 6.6; wire[i + 1] = eb[i + 1] - 2.1; wire[i + 2] = eb[i + 2]; }
w.addLines(wire, [0.9, 0.85, 0.5]);
const ref = (eb.length / 6) | 0;

const orbit = makeOrbit(canvas, { yaw: 0.25, pitch: 0.25, dist: 13.5, minD: 5, maxD: 40 });
let frames = 0;
hud.textContent = `weblood · G3 geometry builders — ${ITEMS.length} runtime meshes (${ITEMS.map(x => x[0]).join(', ')})\nwire edges overlay: ${ref} segments   drag = orbit   wheel = zoom`;
function frame() {
  frames++;
  w.setCamera(orbit.eye(), orbit.target, [0, 1, 0], 45 * Math.PI / 180, 0.1, 200);
  for (const { e, i } of ents) w.setQuat(e, 0, Math.sin(frames * 0.01 + i), 0, Math.cos(frames * 0.01 + i));
  w.render();
  window.__demo = { frames, meshes: ITEMS.length, edgeSegs: ref, cursor: w.geo[2] | 0, meshCount: w.meshCount | 0 };
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
