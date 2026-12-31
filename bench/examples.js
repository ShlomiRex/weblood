// Example benchmarks — official three.js examples (r160) ported 1:1.
//
// Apples to apples: every scenario recreates one official three.js example on
// BOTH sides.
//   three.js side — the example's own setup/animate code (r160, GUI/Stats/
//                   OrbitControls/FirstPersonControls stripped, fixed camera),
//                   same assets, same r160 three.module.js.
//   weblood side   — the same scene on the Blood kernel. Where the example
//                   generates geometry in JS (Suzanne BufferGeometryLoader JSON,
//                   terrain PlaneGeometry) that exact BufferGeometry is encoded
//                   at runtime into glTF bytes and fed to the kernel loader, so
//                   both engines consume identical vertex data. Same instance
//                   transforms (the same random/analytic matrices).
// Protocol: 400 warm-up frames, best of 3 runs x 600 synchronous frame calls,
// CPU ms per frame (no rAF, no GPU backpressure). Re-runnable: serve the repo,
// open bench/examples.html, "Run all".
//
// Scenarios
//   instancing_performance_1000 / _4000 — webgl_instancing_performance
//   instancing_dynamic_1000             — webgl_instancing_dynamic (amount=10)
//   loader_gltf_helmet                  — webgl_loader_gltf (DamagedHelmet)
//   geometry_terrain_256                — webgl_geometry_terrain (256x256)
import { Weblood, ABI } from '../host/web/wl.js';
import * as THREE from 'three';
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';

const GH = 'https://raw.githubusercontent.com/mrdoob/three.js/r160/examples/models/';
const GT = 'https://raw.githubusercontent.com/mrdoob/three.js/r160/examples/textures/';
const SUZANNE_JSON = GH + 'json/suzanne_buffergeometry.json';
const HELMET_GLTF = GH + 'gltf/DamagedHelmet/glTF/DamagedHelmet.gltf';
const HELMET_BIN = GH + 'gltf/DamagedHelmet/glTF/DamagedHelmet.bin';
const W = 1024, H = 640;

const Q = new URLSearchParams(location.search);
const SOLO = Q.get('solo');            // 'blood' | 'three' -> measure one side only (no interleaving)
const ONLY = Q.get('only');            // scenario id filter (comma-separated allowed, debugging)
const REPS = Math.max(1, parseInt(Q.get('reps') || '1', 10) || 1);   // solo mode: independent passes, median reported
const PROTO = Q.get('proto') || 'twin';
const PAIRED_B = Math.max(10, parseInt(Q.get('blocks') || '200', 10) || 200);   // frames per paired block
const PAIRED_R = Math.max(3, parseInt(Q.get('rounds') || '20', 10) || 20);   // paired blocks   // 'twin' (interleaved best-of-5) | 'paired' (per-frame alternation, median)
let engine = null, results = [];
const bloodCanvas = document.createElement('canvas');
const threeCanvas = document.createElement('canvas');

// ── helpers ─────────────────────────────────────────────────────────────────
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/** Encode one or more three BufferGeometries as a minimal glTF 2.0 document. */
function encodeGltfMany(geoms) {
  const parts = []; let off = 0; const bvs = [], accs = [], meshes = [];
  const push = (arr, type, comp, count) => {
    const b = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
    bvs.push({ buffer: 0, byteOffset: off, byteLength: b.byteLength });
    accs.push({ bufferView: bvs.length - 1, componentType: comp, count, type });
    parts.push(b); off += b.byteLength;
    return accs.length - 1;
  };
  for (const g of geoms) {
    let pos = g.position, nrm = g.normal, uv = g.uv, idx = g.index;
    if (!(pos instanceof Float32Array)) pos = Float32Array.from(pos);
    const attrs = { POSITION: push(pos, 'VEC3', 5126, pos.length / 3) };
    if (nrm) attrs.NORMAL = push(nrm instanceof Float32Array ? nrm : Float32Array.from(nrm), 'VEC3', 5126, nrm.length / 3);
    if (uv) attrs.TEXCOORD_0 = push(uv instanceof Float32Array ? uv : Float32Array.from(uv), 'VEC2', 5126, uv.length / 2);
    if (!idx) { idx = new Uint16Array(pos.length / 3); for (let i = 0; i < idx.length; i++) idx[i] = i; }
    if (!(idx instanceof Uint16Array)) idx = new Uint16Array(idx);
    attrs_indices_push: {
      meshes.push({ primitives: [{ attributes: attrs, indices: push(idx, 'SCALAR', 5123, idx.length), material: 0 }] });
    }
  }
  const bin = new Uint8Array(off); let p = 0;
  for (const part of parts) { bin.set(part, p); p += part.byteLength; }
  const doc = {
    asset: { version: '2.0' }, buffers: [{ byteLength: off }], bufferViews: bvs, accessors: accs,
    materials: [{ pbrMetallicRoughness: { baseColorFactor: [0.8, 0.8, 0.85, 1], roughnessFactor: 0.6 } }],
    meshes,
  };
  return { json: new TextEncoder().encode(JSON.stringify(doc)), bin, count: meshes.length };
}
function encodeGltf(position, normal, uv, index) {
  return encodeGltfMany([{ position, normal, uv, index }]);
}

/** Upload a generated glTF to the kernel; returns the new weblood mesh id. */
async function bloodLoadGeometry(g) {
  const before = engine.meshCount | 0;
  await engine.loadGltfData(g.json, g.bin, null);
  return before;                     // first new mesh id
}

/** Reset the kernel state (clears all entities) and park the tunnel player
 *  entity far away / at zero scale so only the scene's own entities render. */
function bloodClear() {
  engine.reset(1);
  engine.state[ABI.H_CAP] = 0;
  const ph = engine.state[ABI.H_PLAYER_H] | 0;
  if (ph) { engine.setScale(ph, 0); engine.setPos(ph, 0, -100000, 0); }
}

const tick = () => new Promise(r => setTimeout(r, 0));
/** Tight synchronous timing (the protocol of the original suite): no yields
 *  inside a run — yielding would let Chrome flush the GPU and fold GPU
 *  backpressure into the "CPU" number. Yields happen between runs only. */
// v2.1: settle with a macrotask (setTimeout 0), NOT requestAnimationFrame —
// rAF forces a compositor frame on both canvases and perturbs three's GPU queue
// on the dynamic-instancing scenes (three's min jumped 0.15 -> 2.2 ms).
const settle = () => new Promise(r => setTimeout(r, 0));
/** Stabilised twin protocol: warm both sides, then ROUNDS interleaved rounds
 *  (weblood tight loop -> settle -> three tight loop -> settle); reported time
 *  is the best round per side and the spread is kept so noise is visible. */
async function benchPair(blood, three, glSync) {
  const WARM = 400, N = 600, ROUNDS = 5;
  const sync = (side) => { if (glSync) { try { glSync(side); } catch (e) { /* context gone */ } } };
  for (let i = 0; i < WARM; i++) blood();
  sync('blood'); await settle();
  for (let i = 0; i < WARM; i++) three();
  sync('three'); await settle();
  const bAll = [], tAll = [];
  for (let r = 0; r < ROUNDS; r++) {
    let t = performance.now();
    for (let i = 0; i < N; i++) blood();
    bAll.push((performance.now() - t) / N);
    sync('blood'); await settle();
    t = performance.now();
    for (let i = 0; i < N; i++) three();
    tAll.push((performance.now() - t) / N);
    sync('three'); await settle();
  }
  return { blood: Math.min(...bAll), three: Math.min(...tAll), bAll, tAll };
}
/** Per-frame paired protocol: alternate single frames (blood, three, blood,
 *  three...) in one tight loop and take the median of each side's per-frame
 *  times — machine drift (thermal/load) hits adjacent frames equally. */
async function benchPaired(blood, three, glSync) {
  const WARM = 400, B = PAIRED_B, R = PAIRED_R;
  const drain = (side) => { if (glSync) { try { glSync(side); } catch (e) { /* context gone */ } } };
  for (let i = 0; i < WARM; i++) { blood(); three(); }
  drain('blood'); drain('three'); await settle();
  const bs = [], ts = [];
  for (let r = 0; r < R; r++) {
    let t0;
    if ((r & 1) === 0) {
      t0 = performance.now(); for (let i = 0; i < B; i++) blood(); bs.push((performance.now() - t0) / B); drain('blood');
      t0 = performance.now(); for (let i = 0; i < B; i++) three(); ts.push((performance.now() - t0) / B); drain('three');
    } else {
      t0 = performance.now(); for (let i = 0; i < B; i++) three(); ts.push((performance.now() - t0) / B); drain('three');
      t0 = performance.now(); for (let i = 0; i < B; i++) blood(); bs.push((performance.now() - t0) / B); drain('blood');
    }
  }
  const med = (a) => { const b = a.slice().sort((x, y) => x - y); return b[b.length >> 1]; };
  const b = med(bs), t = med(ts);
  return { blood: b, three: t, bAll: [b], tAll: [t] };
}

async function bench(fn) {
  const WARM = 400, N = 600;
  for (let i = 0; i < WARM; i++) fn();
  let best = Infinity;
  for (let r = 0; r < 3; r++) {
    const t = performance.now();
    for (let i = 0; i < N; i++) fn();
    best = Math.min(best, (performance.now() - t) / N);
    await tick();
  }
  return best;
}

/** Bytes held by a three.js scene's GPU-side data: buffer attributes, index,
 *  instanced matrices and textures (RGBA8 + mipmaps ~1.33x). */
function threeBytes(scene) {
  let bytes = 0; const seen = new Set();
  scene.traverse(o => {
    if (o.geometry) {
      for (const k in o.geometry.attributes) bytes += o.geometry.attributes[k].array.byteLength;
      if (o.geometry.index) bytes += o.geometry.index.array.byteLength;
    }
    if (o.isInstancedMesh) bytes += o.count * 16 * 4;
    if (o.material) {
      for (const k of ['map', 'normalMap', 'metalnessMap', 'roughnessMap', 'aoMap', 'emissiveMap']) {
        const t = o.material[k];
        if (t && t.image && !seen.has(t)) {
          seen.add(t);
          const w = t.image.width || 1, h = t.image.height || 1;
          bytes += Math.round(w * h * 4 * 1.33);
        }
      }
    }
  });
  return bytes;
}

let activeThreeCanvas = threeCanvas;
const heapBase = (typeof performance !== 'undefined' && performance.memory) ? performance.memory.usedJSHeapSize : 0;
function threeHeap() {
  if (!performance.memory) return 0;
  return Math.max(0, performance.memory.usedJSHeapSize - heapBase);
}
/** three-side GPU upload estimate: attribute + index byteLength of every geometry in the scene (uploaded once). */
function threeGpuBytes(scene) {
  let total = 0; const seen = new Set();
  scene.traverse((o) => {
    const g = o.geometry; if (!g || seen.has(g)) return; seen.add(g);
    if (g.attributes) for (const k in g.attributes) { const a = g.attributes[k]; if (a && a.array) total += a.array.byteLength; }
    if (g.index && g.index.array) total += g.index.array.byteLength;
  });
  return total;
}


function makeThree(camera) {
  // fresh canvas per renderer: each example gets its own WebGL context
  const canvas = document.createElement('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  activeThreeCanvas = canvas;
  return { renderer, scene: new THREE.Scene(), camera };
}
function mount(which) {
  const stage = document.getElementById('stage');
  stage.innerHTML = '';
  stage.appendChild(which === 'blood' ? engine.canvas : activeThreeCanvas);
}

// ── assets loaded once ──────────────────────────────────────────────────────
let suzanne = null;          // { position, index } from the official JSON
let suzMeshId = -1;           // weblood mesh id for suzanne
let helmetThree = null;       // { scene, camera, renderer }
let helmetBloodMeshId = -1;

/** Fresh engine (own canvas/GL context/wasm instance) per scenario so RAM
 *  numbers reflect the scene, not everything loaded earlier in the run. */
async function newEngine() {
  if (engine && !engine.disposed) engine.dispose();
  // one shared canvas / GL context; each engine rebuilds its own GL state
  const e = await Weblood.load(bloodCanvas, { wasmUrl: '../host/web/wl.wasm' });
  e.resize(W, H, 1);
  engine = e;
  return e;
}
let suzanneJson = null, helmetBufs = null, terrainData = null;
async function ensureSuzanne() {
  if (!suzanne) {
    const doc = suzanneJson || (suzanneJson = await (await fetch(SUZANNE_JSON)).json());
    const d = doc.data;
    suzanne = { position: Float32Array.from(d.attributes.position.array), index: Uint16Array.from(d.index.array) };
  }
  return suzanne;
}
async function init() {
  // nothing heavy at init: assets load per scenario into fresh engines
}

// ═══ 1. webgl_instancing_performance ════════════════════════════════════════
// Official: InstancedMesh(Suzanne, MeshNormalMaterial, count) with
// randomizeMatrix(); camera fov 70 z=30; per-frame = renderer.render.
function randomizeMatrix(rng) {
  const position = new THREE.Vector3(), quaternion = new THREE.Quaternion(), scale = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  return () => {
    position.x = rng() * 40 - 20; position.y = rng() * 40 - 20; position.z = rng() * 40 - 20;
    quaternion.set(rng() * 2 - 1, rng() * 2 - 1, rng() * 2 - 1, rng() * 2 - 1).normalize();
    scale.x = scale.y = scale.z = rng();
    matrix.compose(position, quaternion, scale);
    return { matrix, position, quaternion, scale };
  };
}
let ipBloodIds = [];
async function setupInstPerf(count) {
  await newEngine();
  await ensureSuzanne();
  suzMeshId = await bloodLoadGeometry(encodeGltf(suzanne.position, null, null, suzanne.index));
  const rng = mulberry32(1337);
  const rand = randomizeMatrix(rng);
  // three.js side
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(suzanne.position, 3));
  geo.setIndex(new THREE.BufferAttribute(suzanne.index, 1));
  geo.computeVertexNormals();
  const t = makeThree(new THREE.PerspectiveCamera(70, W / H, 1, 100));
  t.scene.background = new THREE.Color(0xffffff);
  t.camera.position.z = 30;
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshNormalMaterial(), count);
  const snap = [];
  for (let i = 0; i < count; i++) {
    const r = rand();
    mesh.setMatrixAt(i, r.matrix);
    snap.push([r.position.x, r.position.y, r.position.z, r.quaternion.x, r.quaternion.y, r.quaternion.z, r.quaternion.w, r.scale.x]);
  }
  t.scene.add(mesh);
  // weblood side: same transforms, same vertex data (already loaded)
  bloodClear();
  ipBloodIds = [];
  for (let i = 0; i < count; i++) {
    const s = snap[i];
    const id = engine.spawn(suzMeshId, s[0], s[1], s[2], s[7]);
    engine.setQuat(id, s[3], s[4], s[5], s[6]);
    ipBloodIds.push(id);
  }
  engine.setCamera([0, 0, 30], [0, 0, 0], [0, 1, 0], 70 * Math.PI / 180, 1, 100);
  return {
    threeFrame: () => t.renderer.render(t.scene, t.camera),
    bloodFrame: () => { engine.render(); },
    info: () => ({ threeCalls: t.renderer.info.render.calls, threeTris: t.renderer.info.render.triangles, visible: engine.state[ABI.H_VISIBLE] }),
    mem: () => ({ threeGpu: 0, scene: engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0, blood: engine.e.memory.buffer.byteLength + (engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0), three: threeBytes(t.scene), threeGpu: threeGpuBytes(t.scene), heap: threeHeap(), mb: engine.memBytes ? engine.memBytes() : null }),
  };
}

// ═══ 1b. webgl_instancing_scatter ═══════════════════════════════════════════
// Official: InstancedMesh of Suzanne scattered over a surface with raycast
// mouse scatter. Port: deterministic scatter on a sphere (r=30) with
// mulberry32(777) positions + random quats + scale 0.25..0.6; same transforms
// both sides; static camera fov 60 at z=90; per-frame = render only.
let scatIds = [];
async function setupScatter() {
  await newEngine();
  await ensureSuzanne();
  suzMeshId = await bloodLoadGeometry(encodeGltf(suzanne.position, null, null, suzanne.index));
  const N = 2000;
  const rng = mulberry32(777);
  const snap = [];
  for (let i = 0; i < N; i++) {
    const u = rng() * 2 - 1, ph = rng() * Math.PI * 2, s = Math.sqrt(1 - u * u);
    const x = Math.cos(ph) * s * 30, y = u * 30, z = Math.sin(ph) * s * 30;
    let qx = rng() * 2 - 1, qy = rng() * 2 - 1, qz = rng() * 2 - 1, qw = rng() * 2 - 1;
    const l = Math.hypot(qx, qy, qz, qw) || 1; qx /= l; qy /= l; qz /= l; qw /= l;
    snap.push([x, y, z, qx, qy, qz, qw, 0.25 + rng() * 0.35]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(suzanne.position, 3));
  geo.setIndex(new THREE.BufferAttribute(suzanne.index, 1));
  geo.computeVertexNormals();
  const t = makeThree(new THREE.PerspectiveCamera(60, W / H, 1, 300));
  t.scene.background = new THREE.Color(0x101014);
  t.camera.position.set(0, 0, 90);
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshNormalMaterial(), N);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3();
  for (let i = 0; i < N; i++) {
    const a = snap[i];
    v.set(a[0], a[1], a[2]); q.set(a[3], a[4], a[5], a[6]); sc.setScalar(a[7]);
    m4.compose(v, q, sc);
    mesh.setMatrixAt(i, m4);
  }
  t.scene.add(mesh);
  bloodClear();
  scatIds = [];
  for (let i = 0; i < N; i++) {
    const a = snap[i];
    const id = engine.spawn(suzMeshId, a[0], a[1], a[2], a[7]);
    engine.setQuat(id, a[3], a[4], a[5], a[6]);
    scatIds.push(id);
  }
  engine.setCamera([0, 0, 90], [0, 0, 0], [0, 1, 0], 60 * Math.PI / 180, 1, 300);
  return {
    threeFrame: () => t.renderer.render(t.scene, t.camera),
    bloodFrame: () => { engine.render(); },
    info: () => ({ threeCalls: t.renderer.info.render.calls, threeTris: t.renderer.info.render.triangles, visible: engine.state[ABI.H_VISIBLE] }),
    mem: () => ({ threeGpu: 0, scene: engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0, blood: engine.e.memory.buffer.byteLength + (engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0), three: threeBytes(t.scene), threeGpu: threeGpuBytes(t.scene), heap: threeHeap(), mb: engine.memBytes ? engine.memBytes() : null }),
  };
}

// ═══ 2. webgl_instancing_dynamic ════════════════════════════════════════════
// Official: amount^3 instances of Suzanne (scaled 0.5), every frame a JS loop
// sets dummy.position / rotation.y / rotation.z + updateMatrix + setMatrixAt,
// root rotation.x/y from time; camera fov 60 at (amount*.9)^3 diagonal.
let dynBlood = null;
async function setupInstDyn(amount) {
  await newEngine();
  await ensureSuzanne();
  suzMeshId = await bloodLoadGeometry(encodeGltf(suzanne.position, null, null, suzanne.index));
  const count = amount ** 3;
  const offset = (amount - 1) / 2;
  // three.js side
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(suzanne.position, 3));
  geo.setIndex(new THREE.BufferAttribute(suzanne.index, 1));
  geo.computeVertexNormals();
  geo.scale(0.5, 0.5, 0.5);
  const cam = new THREE.PerspectiveCamera(60, W / H, 0.1, 100);
  cam.position.set(amount * 0.9, amount * 0.9, amount * 0.9);
  cam.lookAt(0, 0, 0);
  const t = makeThree(cam);
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshNormalMaterial(), count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  t.scene.add(mesh);
  const dummy = new THREE.Object3D();
  // weblood side: same instances (mesh scale 0.5 via entity scale), positions
  // static; per-frame quaternion = root(Rx(ax)Ry(ay)) * Y(v) * Z(2v)
  bloodClear();
  dynBlood = { ids: [], time: 0 };
  for (let x = 0; x < amount; x++) for (let y = 0; y < amount; y++) for (let z = 0; z < amount; z++) {
    const id = engine.spawn(suzMeshId, offset - x, offset - y, offset - z, 0.5);
    dynBlood.ids.push(id);
  }
  engine.setCamera([amount * 0.9, amount * 0.9, amount * 0.9], [0, 0, 0], [0, 1, 0], 60 * Math.PI / 180, 0.1, 100);
  function threeFrame() {
    const time = (dynBlood.time += 1 / 60);
    mesh.rotation.x = Math.sin(time / 4);
    mesh.rotation.y = Math.sin(time / 2);
    let i = 0;
    for (let x = 0; x < amount; x++) for (let y = 0; y < amount; y++) for (let z = 0; z < amount; z++) {
      dummy.position.set(offset - x, offset - y, offset - z);
      dummy.rotation.y = Math.sin(x / 4 + time) + Math.sin(y / 4 + time) + Math.sin(z / 4 + time);
      dummy.rotation.z = dummy.rotation.y * 2;
      dummy.updateMatrix();
      mesh.setMatrixAt(i++, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    t.renderer.render(t.scene, t.camera);
  }
  function bloodFrame() {
    const time = (dynBlood.time += 1 / 60);
    // root quaternion = Rx(sin(t/4)) * Ry(sin(t/2))
    const hx = Math.sin(time / 4) / 2, hy = Math.sin(time / 2) / 2;
    const cx = Math.cos(hx), sx = Math.sin(hx), cy = Math.cos(hy), sy = Math.sin(hy);
    const rw = cx * cy, rx = sx * cy, ry = cx * sy, rz = sx * sy;
    const ids = dynBlood.ids;
    let i = 0;
    for (let x = 0; x < amount; x++) for (let y = 0; y < amount; y++) for (let z = 0; z < amount; z++) {
      const v = Math.sin(x / 4 + time) + Math.sin(y / 4 + time) + Math.sin(z / 4 + time);
      // q_inst = Y(v) * Z(2v): half angles v/2 and v
      const cy2 = Math.cos(v / 2), sy2 = Math.sin(v / 2), cz = Math.cos(v), sz = Math.sin(v);
      const iw = cy2 * cz, ix = sy2 * sz, iy = sy2 * cz, iz = cy2 * sz;
      // q = q_root * q_inst
      engine.setQuat(ids[i],
        rw * ix + rx * iw + ry * iz - rz * iy,
        rw * iy - rx * iz + ry * iw + rz * ix,
        rw * iz + rx * iy - ry * ix + rz * iw,
        rw * iw - rx * ix - ry * iy - rz * iz);
      i++;
    }
    engine.render();
  }
  return { threeFrame, bloodFrame, info: () => ({ threeCalls: t.renderer.info.render.calls, threeTris: t.renderer.info.render.triangles, visible: engine.state[ABI.H_VISIBLE] }), mem: () => ({ threeGpu: 0, scene: engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0, blood: engine.e.memory.buffer.byteLength + (engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0), three: threeBytes(t.scene), threeGpu: threeGpuBytes(t.scene), heap: threeHeap(), mb: engine.memBytes ? engine.memBytes() : null }) };
}

// ═══ 3. webgl_loader_gltf ═══════════════════════════════════════════════════
// Official: GLTFLoader loads DamagedHelmet; renderer ACESFilmic; camera fov 45
// at (-1.8, 0.6, 2.7) looking at the OrbitControls target (0, 0, -0.2).
async function setupHelmet() {
  const cam = new THREE.PerspectiveCamera(45, W / H, 0.25, 20);
  cam.position.set(-1.8, 0.6, 2.7);
  cam.lookAt(0, 0, -0.2);
  const t = makeThree(cam);
  t.renderer.toneMapping = THREE.ACESFilmicToneMapping;
  t.renderer.toneMappingExposure = 1;
  t.scene.background = new THREE.Color(0x1a1a22);
  t.scene.add(new THREE.AmbientLight(0xffffff, 1.2));
  const dl = new THREE.DirectionalLight(0xffffff, 2.2); dl.position.set(1, 2, 2); t.scene.add(dl);
  const gltf = await new Promise((res, rej) => new GLTFLoader().load(HELMET_GLTF, res, undefined, rej));
  t.scene.add(gltf.scene);
  helmetThree = t;
}
async function setupHelmetScene() {
  if (!helmetThree) await setupHelmet();
  await newEngine();
  const total = await engine.loadGltf(HELMET_GLTF, HELMET_BIN);
  if (!total || total <= 3) throw new Error('weblood helmet load failed');
  helmetBloodMeshId = total - 1;
  engine.spawn(helmetBloodMeshId, 0, 0, 0, 1);
  engine.setCamera([-1.8, 0.6, 2.7], [0, 0, -0.2], [0, 1, 0], 45 * Math.PI / 180, 0.25, 20);
  return {
    threeFrame: () => helmetThree.renderer.render(helmetThree.scene, helmetThree.camera),
    bloodFrame: () => { engine.render(); },
    info: () => ({ threeCalls: helmetThree.renderer.info.render.calls, threeTris: helmetThree.renderer.info.render.triangles, visible: engine.state[ABI.H_VISIBLE] }),
    mem: () => ({ threeGpu: 0, scene: engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0, blood: engine.e.memory.buffer.byteLength + (engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0), three: threeBytes(helmetThree.scene), threeGpu: threeGpuBytes(helmetThree.scene), heap: threeHeap(), mb: engine.memBytes ? engine.memBytes() : null }),
  };
}

// ═══ 4. webgl_geometry_terrain ══════════════════════════════════════════════
// Official: 256x256 height grid from ImprovedNoise; PlaneGeometry(7500,7500,
// 255,255) rotated -90deg about X, y = data*10; color CanvasTexture (4x
// scaled); MeshBasicMaterial map; FogExp2(0xefd1b5, 0.0025); camera
// (100,800,-800) -> (-100,810,-800), fov 60. (FirstPersonControls stripped.)
const worldWidth = 256, worldDepth = 256;
function generateHeight(width, height) {
  let seed = Math.PI / 4;
  const rand = () => { const x = Math.sin(seed++) * 10000; return x - Math.floor(x); };
  const size = width * height, data = new Uint8Array(size);
  const perlin = new ImprovedNoise(), z = rand() * 100;
  let quality = 1;
  for (let j = 0; j < 4; j++) {
    for (let i = 0; i < size; i++) {
      const x = i % width, y = ~~(i / width);
      data[i] += Math.abs(perlin.noise(x / quality, y / quality, z) * quality * 1.75);
    }
    quality *= 5;
  }
  return data;
}
function generateTexture(data, width, height) {
  const vector3 = new THREE.Vector3(0, 0, 0);
  const sun = new THREE.Vector3(1, 1, 1).normalize();
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  let context = canvas.getContext('2d');
  context.fillStyle = '#000'; context.fillRect(0, 0, width, height);
  let image = context.getImageData(0, 0, width, height), imageData = image.data;
  for (let i = 0, j = 0, l = imageData.length; i < l; i += 4, j++) {
    vector3.x = data[j - 2] - data[j + 2];
    vector3.y = 2;
    vector3.z = data[j - width * 2] - data[j + width * 2];
    vector3.normalize();
    const shade = vector3.dot(sun);
    imageData[i] = (96 + shade * 128) * (0.5 + data[j] * 0.007);
    imageData[i + 1] = (32 + shade * 96) * (0.5 + data[j] * 0.007);
    imageData[i + 2] = (shade * 96) * (0.5 + data[j] * 0.007);
  }
  context.putImageData(image, 0, 0);
  const canvasScaled = document.createElement('canvas');
  canvasScaled.width = width * 4; canvasScaled.height = height * 4;
  context = canvasScaled.getContext('2d');
  context.scale(4, 4);
  context.drawImage(canvas, 0, 0);
  return { canvas, canvasScaled };
}
let terrainThree = null, terrainBloodMeshId = -1;
async function setupTerrain() {
  const data = generateHeight(worldWidth, worldDepth);
  // three.js side (official code)
  const cam = new THREE.PerspectiveCamera(60, W / H, 1, 10000);
  cam.position.set(100, 800, -800);
  cam.lookAt(-100, 810, -800);
  const t = makeThree(cam);
  t.scene.background = new THREE.Color(0xefd1b5);
  t.scene.fog = new THREE.FogExp2(0xefd1b5, 0.0025);
  const geometry = new THREE.PlaneGeometry(7500, 7500, worldWidth - 1, worldDepth - 1);
  geometry.rotateX(-Math.PI / 2);
  const vertices = geometry.attributes.position.array;
  for (let i = 0, j = 0, l = vertices.length; i < l; i++, j += 3) vertices[j + 1] = data[i] * 10;
  const { canvasScaled } = generateTexture(data, worldWidth, worldDepth);
  const texture = new THREE.CanvasTexture(canvasScaled);
  texture.wrapS = THREE.ClampToEdgeWrapping; texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  t.scene.add(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map: texture })));
  terrainThree = t;
  // weblood side: the SAME BufferGeometry (positions already displaced) -> glTF
  const pos = geometry.attributes.position.array;
  const uv = geometry.attributes.uv.array;
  const idx16 = new Uint16Array(geometry.index.array);      // max index 65535, fits u16
  terrainData = { pos, uv, idx16, texUrl: (terrainTexUrl = canvasScaled.toDataURL('image/png')) };
}
let terrainTexUrl = null;
async function setupTerrainScene() {
  if (!terrainData) await setupTerrain();
  await newEngine();
  const g = encodeGltf(terrainData.pos, null, terrainData.uv, terrainData.idx16);
  const firstId = await bloodLoadGeometry(g);
  const matId = engine.geo[ABI.G_MESH_TBL + firstId * ABI.MESH_HDR + ABI.MESH_MAT] | 0;
  const slot = await engine.addTexture(terrainTexUrl);
  engine.setMaterialTex(matId, slot);
  engine.spawn(firstId, 0, 0, 0, 1);
  engine.setCamera([100, 800, -800], [-100, 810, -800], [0, 1, 0], 60 * Math.PI / 180, 1, 10000);
  return {
    threeFrame: () => terrainThree.renderer.render(terrainThree.scene, terrainThree.camera),
    bloodFrame: () => { engine.render(); },
    info: () => ({ threeCalls: terrainThree.renderer.info.render.calls, threeTris: terrainThree.renderer.info.render.triangles, visible: engine.state[ABI.H_VISIBLE] }),
    mem: () => ({ threeGpu: 0, scene: engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0, blood: engine.e.memory.buffer.byteLength + (engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0), three: threeBytes(terrainThree.scene), threeGpu: threeGpuBytes(terrainThree.scene), heap: threeHeap(), mb: engine.memBytes ? engine.memBytes() : null }),
  };
}


// ═══ 5. webgl_geometries ════════════════════════════════════════════════════
// Official: 12 primitives (Sphere, Icosahedron, Octahedron, Tetrahedron,
// Plane, Box, Circle, Ring, Cylinder, Lathe, Torus, TorusKnot) sharing one
// textured MeshPhongMaterial; camera orbits (cos/sin * 800, y 400), every mesh
// rotates on x/y from the timer each frame.
let geometriesData = null;
async function setupGeometries() {
  const UVTEX = GT + 'uv_grid_opengl.jpg';
  if (!geometriesData) {
    const cam = new THREE.PerspectiveCamera(45, W / H, 1, 2000);
    cam.position.y = 400;
    const t = makeThree(cam);
    t.scene.add(new THREE.AmbientLight(0xcccccc, 1.5));
    const pl = new THREE.PointLight(0xffffff, 2.5, 0, 0); cam.add(pl); t.scene.add(cam);
    const map = await new THREE.TextureLoader().loadAsync(UVTEX);
    map.wrapS = map.wrapT = THREE.RepeatWrapping; map.anisotropy = 16; map.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshPhongMaterial({ map, side: THREE.DoubleSide });
    const lathePts = [];
    for (let i = 0; i < 50; i++) lathePts.push(new THREE.Vector2(Math.sin(i * 0.2) * Math.sin(i * 0.1) * 15 + 50, (i - 5) * 2));
    const defs = [
      [new THREE.SphereGeometry(75, 20, 10), [-300, 0, 200]],
      [new THREE.IcosahedronGeometry(75, 1), [-100, 0, 200]],
      [new THREE.OctahedronGeometry(75, 2), [100, 0, 200]],
      [new THREE.TetrahedronGeometry(75, 0), [300, 0, 200]],
      [new THREE.PlaneGeometry(100, 100, 4, 4), [-300, 0, 0]],
      [new THREE.BoxGeometry(100, 100, 100, 4, 4, 4), [-100, 0, 0]],
      [new THREE.CircleGeometry(50, 20, 0, Math.PI * 2), [100, 0, 0]],
      [new THREE.RingGeometry(10, 50, 20, 5, 0, Math.PI * 2), [300, 0, 0]],
      [new THREE.CylinderGeometry(25, 75, 100, 40, 5), [-300, 0, -200]],
      [new THREE.LatheGeometry(lathePts, 20), [-100, 0, -200]],
      [new THREE.TorusGeometry(50, 20, 20, 20), [100, 0, -200]],
      [new THREE.TorusKnotGeometry(50, 10, 50, 20), [300, 0, -200]],
    ];
    for (const [geo, pos] of defs) { const m = new THREE.Mesh(geo, material); m.position.set(pos[0], pos[1], pos[2]); t.scene.add(m); }
    geometriesData = { t, geoms: defs.map(d => d[0]), positions: defs.map(d => d[1]), UVTEX };
  }
  await newEngine();
  const g = encodeGltfMany(geometriesData.geoms.map(geo => ({
    position: geo.attributes.position.array,
    normal: geo.attributes.normal ? geo.attributes.normal.array : null,
    uv: geo.attributes.uv ? geo.attributes.uv.array : null,
    index: geo.index ? geo.index.array : null,
  })));
  const firstId = await bloodLoadGeometry(g);
  const ids = [];
  for (let i = 0; i < geometriesData.positions.length; i++) {
    const p = geometriesData.positions[i];
    ids.push(engine.spawn(firstId + i, p[0], p[1], p[2], 1));
  }
  const matId = engine.geo[ABI.G_MESH_TBL + firstId * ABI.MESH_HDR + ABI.MESH_MAT] | 0;
  const slot = await engine.addTexture(geometriesData.UVTEX);
  engine.setMaterialTex(matId, slot);
  const t3 = geometriesData.t;
  let time = 0;
  const look = new THREE.Vector3(0, 0, 0);
  const setBloodCam = (tm) => engine.setCamera([Math.cos(tm) * 800, 400, Math.sin(tm) * 800], [0, 0, 0], [0, 1, 0], 45 * Math.PI / 180, 1, 2000);
  setBloodCam(0);
  function threeFrame() {
    time += 1 / 60;
    const timer = time * 0.0001 * 60;   // Date.now() * 0.0001 advances 0.1 per second → 1/600 per frame
    t3.camera.position.x = Math.cos(timer) * 800;
    t3.camera.position.z = Math.sin(timer) * 800;
    t3.camera.lookAt(look);
    t3.scene.traverse(o => { if (o.isMesh === true) { o.rotation.x = timer * 5; o.rotation.y = timer * 2.5; } });
    t3.renderer.render(t3.scene, t3.camera);
  }
  function bloodFrame() {
    time += 1 / 60;
    const timer = time * 0.0001 * 60;
    setBloodCam(timer);
    const hx = (timer * 5) / 2, hy = (timer * 2.5) / 2;
    const cx = Math.cos(hx), sx = Math.sin(hx), cy = Math.cos(hy), sy = Math.sin(hy);
    for (let i = 0; i < ids.length; i++) engine.setQuat(ids[i], sx * cy, cx * sy, sx * sy, cx * cy);
    engine.render();
  }
  return {
    threeFrame, bloodFrame,
    info: () => ({ threeCalls: t3.renderer.info.render.calls, threeTris: t3.renderer.info.render.triangles, visible: engine.state[ABI.H_VISIBLE] }),
    mem: () => ({ threeGpu: 0, scene: engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0, blood: engine.e.memory.buffer.byteLength + (engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0), three: threeBytes(t3.scene), threeGpu: threeGpuBytes(t3.scene), heap: threeHeap(), mb: engine.memBytes ? engine.memBytes() : null }),
  };
}

// ═══ 5b. webgl_geometry_shapes ═══════════════════════════════════════════════
// Official: THREE.Shape collection (circle / rounded rect / squircle / heart-ish
// spline / triangle / ellipse / arc / star) built with ShapeGeometry, static
// camera; per-frame = renderer.render only (blood side: engine.render only).
let shapesData = null;
async function buildShapes() {
  if (shapesData) return shapesData;
  const cam = new THREE.PerspectiveCamera(45, W / H, 1, 2000);
  cam.position.set(0, 0, 700);
  const t = makeThree(cam);
  t.scene.add(new THREE.AmbientLight(0xffffff, 0.7));
  const pl = new THREE.PointLight(0xffffff, 3, 0, 0); cam.add(pl); t.scene.add(cam);
  const material = new THREE.MeshPhongMaterial({ color: 0x156289, emissive: 0x072534, side: THREE.DoubleSide, flatShading: true });
  const geoms = [];
  const add = (shape, x, y, seg = 24) => {
    const g = new THREE.ShapeGeometry(shape, seg);
    g.translate(x, y, 0);
    geoms.push(g);
    t.scene.add(new THREE.Mesh(g, material));
  };
  // circle
  { const sh = new THREE.Shape(); sh.absarc(0, 0, 55, 0, Math.PI * 2, false); add(sh, -300, 150); }
  // ellipse-like ellipse path
  { const sh = new THREE.Shape(); sh.absellipse(0, 0, 70, 40, 0, Math.PI * 2, false, 0); add(sh, -100, 150); }
  // rounded rect
  { const sh = new THREE.Shape(); const w = 60, r = 14;
    sh.moveTo(-w + r, -w); sh.lineTo(w - r, -w); sh.quadraticCurveTo(w, -w, w, -w + r);
    sh.lineTo(w, w - r); sh.quadraticCurveTo(w, w, w - r, w); sh.lineTo(-w + r, w);
    sh.quadraticCurveTo(-w, w, -w, w - r); sh.lineTo(-w, -w + r); sh.quadraticCurveTo(-w, -w, -w + r, -w); add(sh, 100, 150); }
  // rectangle
  { const sh = new THREE.Shape(); sh.moveTo(-70, -45); sh.lineTo(70, -45); sh.lineTo(70, 45); sh.lineTo(-70, 45); sh.lineTo(-70, -45); add(sh, 300, 150); }
  // triangle
  { const sh = new THREE.Shape(); sh.moveTo(0, 60); sh.lineTo(-60, -50); sh.lineTo(60, -50); sh.lineTo(0, 60); add(sh, -300, -120); }
  // squircle (splineThru)
  { const sh = new THREE.Shape(); const pts = [];
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; pts.push(new THREE.Vector2(Math.cos(a) * 60, Math.sin(a) * 60)); }
    sh.moveTo(pts[0].x, pts[0].y); sh.splineThru(pts.slice(1)); sh.lineTo(pts[0].x, pts[0].y); add(sh, -100, -120, 12); }
  // heart-ish spline
  { const sh = new THREE.Shape();
    sh.moveTo(0, 0); sh.bezierCurveTo(0, -20, -40, -40, -40, -10);
    sh.bezierCurveTo(-40, 20, 0, 35, 0, 55); sh.bezierCurveTo(0, 35, 40, 20, 40, -10);
    sh.bezierCurveTo(40, -40, 0, -20, 0, 0); add(sh, 100, -120); }
  // star
  { const sh = new THREE.Shape(); const n = 5;
    for (let i = 0; i < n * 2; i++) { const r = i % 2 ? 28 : 65; const a = i / (n * 2) * Math.PI * 2 + Math.PI / 2;
      const px = Math.cos(a) * r, py = Math.sin(a) * r; if (i === 0) sh.moveTo(px, py); else sh.lineTo(px, py); }
    sh.lineTo(0, 65); add(sh, 300, -120, 1); }
  shapesData = { t, geoms };
  return shapesData;
}
async function setupShapes() {
  const d = await buildShapes();
  await newEngine();
  const g = encodeGltfMany(d.geoms.map(geo => ({ position: geo.attributes.position.array, normal: geo.attributes.normal ? geo.attributes.normal.array : null, uv: geo.attributes.uv ? geo.attributes.uv.array : null, index: geo.index ? geo.index.array : null })));
  const firstId = await bloodLoadGeometry(g);
  for (let i = 0; i < d.geoms.length; i++) engine.spawn(firstId + i, 0, 0, 0, 1);
  engine.setCamera([0, 0, 700], [0, 0, 0], [0, 1, 0], 45 * Math.PI / 180, 1, 2000);
  const t3 = d.t;
  return {
    threeFrame: () => t3.renderer.render(t3.scene, t3.camera),
    bloodFrame: () => { engine.render(); },
    info: () => ({ threeCalls: t3.renderer.info.render.calls, threeTris: t3.renderer.info.render.triangles, visible: engine.state[ABI.H_VISIBLE] }),
    mem: () => ({ threeGpu: 0, scene: engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0, blood: engine.e.memory.buffer.byteLength + (engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0), three: threeBytes(t3.scene), threeGpu: threeGpuBytes(t3.scene), heap: threeHeap(), mb: engine.memBytes ? engine.memBytes() : null }),
  };
}

// ═══ 5k. heavy TorusKnot (vertex-throughput stress) ═════════════════════════
let knotData = null;
async function setupKnot() {
  if (!knotData) {
    const cam = new THREE.PerspectiveCamera(45, W / H, 1, 2000);
    cam.position.set(0, 0, 60);
    const t = makeThree(cam);
    t.scene.add(new THREE.AmbientLight(0xffffff, 0.8));
    const pl = new THREE.PointLight(0xffffff, 3, 0, 0); cam.add(pl); t.scene.add(cam);
    const geo = new THREE.TorusKnotGeometry(10, 3, 400, 128);
    t.scene.add(new THREE.Mesh(geo, new THREE.MeshPhongMaterial({ color: 0x44aa88 })));
    knotData = { t, geo };
  }
  await newEngine();
  const d = knotData;
  const g = encodeGltfMany([{ position: d.geo.attributes.position.array, normal: d.geo.attributes.normal ? d.geo.attributes.normal.array : null, uv: d.geo.attributes.uv ? d.geo.attributes.uv.array : null, index: d.geo.index ? d.geo.index.array : null }]);
  const firstId = await bloodLoadGeometry(g);
  engine.spawn(firstId, 0, 0, 0, 1);
  engine.setCamera([0, 0, 60], [0, 0, 0], [0, 1, 0], 45 * Math.PI / 180, 1, 2000);
  const t3 = d.t;
  return {
    threeFrame: () => t3.renderer.render(t3.scene, t3.camera),
    bloodFrame: () => { engine.render(); },
    info: () => ({ threeCalls: t3.renderer.info.render.calls, threeTris: t3.renderer.info.render.triangles, visible: engine.state[ABI.H_VISIBLE] }),
    mem: () => ({ threeGpu: 0, scene: engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0, blood: engine.e.memory.buffer.byteLength + (engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0), three: threeBytes(t3.scene), threeGpu: threeGpuBytes(t3.scene), heap: threeHeap(), mb: engine.memBytes ? engine.memBytes() : null }),
  };
}

// ═══ 5l. camera orbit over 16 meshes (camera-driven per-frame path) ═════════
let orbitData = null;
async function setupOrbit() {
  if (!orbitData) {
    const cam = new THREE.PerspectiveCamera(45, W / H, 1, 2000);
    const t = makeThree(cam);
    t.scene.add(new THREE.AmbientLight(0xffffff, 0.8));
    const pl = new THREE.PointLight(0xffffff, 3, 0, 0); cam.add(pl); t.scene.add(cam);
    const material = new THREE.MeshPhongMaterial({ color: 0x6688cc });
    const geoms = [];
    for (let i = 0; i < 16; i++) {
      const g = new THREE.SphereGeometry(12 + (i % 4) * 4, 10, 8);
      g.translate((i % 4 - 1.5) * 60, (Math.floor(i / 4) - 1.5) * 60, 0);
      geoms.push(g);
      t.scene.add(new THREE.Mesh(g, material));
    }
    orbitData = { t, geoms };
  }
  await newEngine();
  const d = orbitData;
  const g = encodeGltfMany(d.geoms.map(geo => ({ position: geo.attributes.position.array, normal: geo.attributes.normal ? geo.attributes.normal.array : null, uv: geo.attributes.uv ? geo.attributes.uv.array : null, index: geo.index ? geo.index.array : null })));
  const firstId = await bloodLoadGeometry(g);
  for (let i = 0; i < d.geoms.length; i++) engine.spawn(firstId + i, 0, 0, 0, 1);
  const t3 = d.t;
  let time = 0;
  const camAt = () => { const a = time * 0.05; return [Math.cos(a) * 200, 60, Math.sin(a) * 200]; };
  function threeFrame() {
    time += 1 / 60;
    const p = camAt();
    t3.camera.position.set(p[0], p[1], p[2]);
    t3.camera.lookAt(0, 0, 0);
    t3.renderer.render(t3.scene, t3.camera);
  }
  function bloodFrame() {
    time += 1 / 60;
    const p = camAt();
    engine.setCamera(p, [0, 0, 0], [0, 1, 0], 45 * Math.PI / 180, 1, 2000);
    engine.render();
  }
  bloodFrame();
  return {
    threeFrame, bloodFrame,
    info: () => ({ threeCalls: t3.renderer.info.render.calls, threeTris: t3.renderer.info.render.triangles, visible: engine.state[ABI.H_VISIBLE] }),
    mem: () => ({ threeGpu: 0, scene: engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0, blood: engine.e.memory.buffer.byteLength + (engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0), three: threeBytes(t3.scene), threeGpu: threeGpuBytes(t3.scene), heap: threeHeap(), mb: engine.memBytes ? engine.memBytes() : null }),
  };
}

// ═══ 5h. webgl_geometry_tube (official: webgl_geometry_spline_editor family) ═
// Static CatmullRom tube (TubeGeometry 200 x 8) rendered by both sides.
let tubeData = null;
async function setupTube() {
  if (!tubeData) {
    const cam = new THREE.PerspectiveCamera(45, W / H, 1, 2000);
    cam.position.set(0, 0, 500);
    const t = makeThree(cam);
    t.scene.add(new THREE.AmbientLight(0xffffff, 0.8));
    const pl = new THREE.PointLight(0xffffff, 3, 0, 0); pl.position.set(200, 200, 400); t.scene.add(pl);
    const material = new THREE.MeshPhongMaterial({ color: 0xf00000, shininess: 80 });
    const rng = mulberry32(555);
    const pts = [];
    for (let i = 0; i < 16; i++) pts.push(new THREE.Vector3((rng() - 0.5) * 400, (rng() - 0.5) * 300, (rng() - 0.5) * 300));
    const curve = new THREE.CatmullRomCurve3(pts);
    const geo = new THREE.TubeGeometry(curve, 200, 6, 8, false);
    t.scene.add(new THREE.Mesh(geo, material));
    tubeData = { t, geo };
  }
  await newEngine();
  const d = tubeData;
  const g = encodeGltfMany([{ position: d.geo.attributes.position.array, normal: d.geo.attributes.normal ? d.geo.attributes.normal.array : null, uv: d.geo.attributes.uv ? d.geo.attributes.uv.array : null, index: d.geo.index ? d.geo.index.array : null }]);
  const firstId = await bloodLoadGeometry(g);
  engine.spawn(firstId, 0, 0, 0, 1);
  engine.setCamera([0, 0, 500], [0, 0, 0], [0, 1, 0], 45 * Math.PI / 180, 1, 2000);
  const t3 = d.t;
  return {
    threeFrame: () => t3.renderer.render(t3.scene, t3.camera),
    bloodFrame: () => { engine.render(); },
    info: () => ({ threeCalls: t3.renderer.info.render.calls, threeTris: t3.renderer.info.render.triangles, visible: engine.state[ABI.H_VISIBLE] }),
    mem: () => ({ threeGpu: 0, scene: engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0, blood: engine.e.memory.buffer.byteLength + (engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0), three: threeBytes(t3.scene), threeGpu: threeGpuBytes(t3.scene), heap: threeHeap(), mb: engine.memBytes ? engine.memBytes() : null }),
  };
}

// ═══ 5i. webgl_instancing_textured (instancing + texture combined) ══════════
// 512 instances of a unit BoxGeometry sharing the uv_grid texture.
let instTexData = null;
async function setupInstTex() {
  if (!instTexData) {
    const cam = new THREE.PerspectiveCamera(45, W / H, 1, 2000);
    cam.position.set(0, 0, 320);
    const t = makeThree(cam);
    t.scene.add(new THREE.AmbientLight(0xffffff, 0.8));
    const pl = new THREE.PointLight(0xffffff, 2.5, 0, 0); cam.add(pl); t.scene.add(cam);
    const map = await new THREE.TextureLoader().loadAsync(GT + 'uv_grid_opengl.jpg');
    map.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshPhongMaterial({ map });
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mesh = new THREE.InstancedMesh(geo, material, 512);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    const rng = mulberry32(321);
    const snap = [];
    for (let i = 0; i < 512; i++) {
      const x = (i % 16 - 7.5) * 20, y = (Math.floor(i / 16) % 8 - 3.5) * 20, z = (Math.floor(i / 128) - 1.5) * 60;
      const s = 10;
      snap.push([x, y, z, s]);
      v.set(x, y, z); q.identity(); sc.setScalar(s);
      m4.compose(v, q, sc); mesh.setMatrixAt(i, m4);
    }
    t.scene.add(mesh);
    instTexData = { t, geo, snap };
  }
  await newEngine();
  const d = instTexData;
  const g = encodeGltfMany([{ position: d.geo.attributes.position.array, normal: d.geo.attributes.normal ? d.geo.attributes.normal.array : null, uv: d.geo.attributes.uv ? d.geo.attributes.uv.array : null, index: d.geo.index ? d.geo.index.array : null }]);
  const firstId = await bloodLoadGeometry(g);
  const matId = engine.geo[ABI.G_MESH_TBL + firstId * ABI.MESH_HDR + ABI.MESH_MAT] | 0;
  const slot = await engine.addTexture(GT + 'uv_grid_opengl.jpg');
  engine.setMaterialTex(matId, slot);
  for (const s of d.snap) engine.spawn(firstId, s[0], s[1], s[2], s[3]);
  engine.setCamera([0, 0, 320], [0, 0, 0], [0, 1, 0], 45 * Math.PI / 180, 1, 2000);
  const t3 = d.t;
  return {
    threeFrame: () => t3.renderer.render(t3.scene, t3.camera),
    bloodFrame: () => { engine.render(); },
    info: () => ({ threeCalls: t3.renderer.info.render.calls, threeTris: t3.renderer.info.render.triangles, visible: engine.state[ABI.H_VISIBLE] }),
    mem: () => ({ threeGpu: 0, scene: engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0, blood: engine.e.memory.buffer.byteLength + (engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0), three: threeBytes(t3.scene), threeGpu: threeGpuBytes(t3.scene), heap: threeHeap(), mb: engine.memBytes ? engine.memBytes() : null }),
  };
}

// ═══ 5j. 32-mesh multi-draw scene ═══════════════════════════════════════════
// 32 separate small meshes (distinct geometries) — exercises many draw commands.
let manyData = null;
async function setupMany() {
  if (!manyData) {
    const cam = new THREE.PerspectiveCamera(45, W / H, 1, 2000);
    cam.position.set(0, 0, 600);
    const t = makeThree(cam);
    t.scene.add(new THREE.AmbientLight(0xffffff, 0.8));
    const pl = new THREE.PointLight(0xffffff, 3, 0, 0); cam.add(pl); t.scene.add(cam);
    const material = new THREE.MeshPhongMaterial({ color: 0x44aa88 });
    const geoms = [];
    for (let i = 0; i < 32; i++) {
      const g = new THREE.SphereGeometry(18 + (i % 5) * 3, 8 + (i % 4), 6 + (i % 3));
      g.translate((i % 8 - 3.5) * 70, (Math.floor(i / 8) - 1.5) * 70, 0);
      geoms.push(g);
      t.scene.add(new THREE.Mesh(g, material));
    }
    manyData = { t, geoms };
  }
  await newEngine();
  const d = manyData;
  const g = encodeGltfMany(d.geoms.map(geo => ({ position: geo.attributes.position.array, normal: geo.attributes.normal ? geo.attributes.normal.array : null, uv: geo.attributes.uv ? geo.attributes.uv.array : null, index: geo.index ? geo.index.array : null })));
  const firstId = await bloodLoadGeometry(g);
  for (let i = 0; i < d.geoms.length; i++) engine.spawn(firstId + i, 0, 0, 0, 1);
  engine.setCamera([0, 0, 600], [0, 0, 0], [0, 1, 0], 45 * Math.PI / 180, 1, 2000);
  const t3 = d.t;
  return {
    threeFrame: () => t3.renderer.render(t3.scene, t3.camera),
    bloodFrame: () => { engine.render(); },
    info: () => ({ threeCalls: t3.renderer.info.render.calls, threeTris: t3.renderer.info.render.triangles, visible: engine.state[ABI.H_VISIBLE] }),
    mem: () => ({ threeGpu: 0, scene: engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0, blood: engine.e.memory.buffer.byteLength + (engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0), three: threeBytes(t3.scene), threeGpu: threeGpuBytes(t3.scene), heap: threeHeap(), mb: engine.memBytes ? engine.memBytes() : null }),
  };
}

// ═══ 5g. webgl_texture_grid ═════════════════════════════════════════════════
// Official-style textured quads (webgl_texture_filter family): 12 textured
// planes sharing one uv_grid texture; weblood side uploads the same texture
// through addTexture/setMaterialTex; static camera; per-frame = render only.
let texGridData = null;
async function setupTexGrid() {
  if (!texGridData) {
    const cam = new THREE.PerspectiveCamera(45, W / H, 1, 2000);
    cam.position.set(0, 0, 300);
    const t = makeThree(cam);
    t.scene.add(new THREE.AmbientLight(0xffffff, 0.8));
    const pl = new THREE.PointLight(0xffffff, 2.5, 0, 0); cam.add(pl); t.scene.add(cam);
    const map = await new THREE.TextureLoader().loadAsync(GT + 'uv_grid_opengl.jpg');
    map.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshPhongMaterial({ map, side: THREE.DoubleSide });
    const geo = new THREE.PlaneGeometry(70, 70, 1, 1);
    for (let i = 0; i < 12; i++) {
      const o = new THREE.Mesh(geo, material);
      o.position.set((i % 4 - 1.5) * 80, (Math.floor(i / 4) - 1) * 80, 0);
      t.scene.add(o);
    }
    texGridData = { t, geo };
  }
  await newEngine();
  const d = texGridData;
  const g = encodeGltfMany([{
    position: d.geo.attributes.position.array,
    normal: d.geo.attributes.normal ? d.geo.attributes.normal.array : null,
    uv: d.geo.attributes.uv ? d.geo.attributes.uv.array : null,
    index: d.geo.index ? d.geo.index.array : null,
  }]);
  const firstId = await bloodLoadGeometry(g);
  const matId = engine.geo[ABI.G_MESH_TBL + firstId * ABI.MESH_HDR + ABI.MESH_MAT] | 0;
  const slot = await engine.addTexture(GT + 'uv_grid_opengl.jpg');
  engine.setMaterialTex(matId, slot);
  for (let i = 0; i < 12; i++) engine.spawn(firstId, (i % 4 - 1.5) * 80, (Math.floor(i / 4) - 1) * 80, 0, 1);
  engine.setCamera([0, 0, 300], [0, 0, 0], [0, 1, 0], 45 * Math.PI / 180, 1, 2000);
  const t3 = d.t;
  return {
    threeFrame: () => t3.renderer.render(t3.scene, t3.camera),
    bloodFrame: () => { engine.render(); },
    info: () => ({ threeCalls: t3.renderer.info.render.calls, threeTris: t3.renderer.info.render.triangles, visible: engine.state[ABI.H_VISIBLE] }),
    mem: () => ({ threeGpu: 0, scene: engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0, blood: engine.e.memory.buffer.byteLength + (engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0), three: threeBytes(t3.scene), threeGpu: threeGpuBytes(t3.scene), heap: threeHeap(), mb: engine.memBytes ? engine.memBytes() : null }),
  };
}

// ═══ 5f. webgl_lod ══════════════════════════════════════════════════════════
// Official: THREE.LOD objects with 3 sphere detail levels, level chosen by
// camera distance. Port: 8 objects spread in x/z with distances straddling the
// LOD thresholds [0, 20, 40]; weblood side picks the same level per object by
// distance and renders that mesh. Static camera; per-frame = render only.
let lodData = null;
async function setupLod() {
  if (!lodData) {
    const cam = new THREE.PerspectiveCamera(45, W / H, 1, 500);
    cam.position.set(0, 10, 70);
    cam.lookAt(0, 0, 0);
    const t = makeThree(cam);
    t.scene.add(new THREE.AmbientLight(0xffffff, 0.8));
    const pl = new THREE.PointLight(0xffffff, 3, 0, 0); t.scene.add(pl);
    pl.position.set(0, 20, 40);
    const material = new THREE.MeshPhongMaterial({ color: 0x156289, emissive: 0x072534, flatShading: true });
    const levels = [new THREE.SphereGeometry(4, 4, 2), new THREE.SphereGeometry(4, 8, 4), new THREE.SphereGeometry(4, 16, 8)];
    const objs = [];
    const rng = mulberry32(99);
    for (let i = 0; i < 8; i++) {
      const x = (i % 4 - 1.5) * 22, z = (Math.floor(i / 4) ? 1 : -1) * 24 + (rng() - 0.5) * 8;
      const lod = new THREE.LOD();
      for (let l = 0; l < 3; l++) lod.addLevel(new THREE.Mesh(levels[l], material), [0, 20, 40][l]);
      lod.position.set(x, 0, z);
      t.scene.add(lod);
      objs.push({ pos: [x, 0, z] });
    }
    const camDist = (p) => Math.hypot(p[0] - cam.position.x, p[1] - cam.position.y, p[2] - cam.position.z);
    lodData = { t, levels, objs, camDist };
  }
  await newEngine();
  const d = lodData;
  const g = encodeGltfMany(d.levels.map(geo => ({
    position: geo.attributes.position.array,
    normal: geo.attributes.normal ? geo.attributes.normal.array : null,
    uv: geo.attributes.uv ? geo.attributes.uv.array : null,
    index: geo.index ? geo.index.array : null,
  })));
  const firstId = await bloodLoadGeometry(g);
  for (const o of d.objs) {
    const dist = d.camDist(o.pos);
    const lvl = dist < 20 ? 0 : (dist < 40 ? 1 : 2);
    engine.spawn(firstId + lvl, o.pos[0], o.pos[1], o.pos[2], 1);
  }
  engine.setCamera([0, 10, 70], [0, 0, 0], [0, 1, 0], 45 * Math.PI / 180, 1, 500);
  const t3 = d.t;
  return {
    threeFrame: () => { t3.camera.updateMatrixWorld(); t3.scene.traverse(o => { if (o.isLOD) o.update(t3.camera); }); t3.renderer.render(t3.scene, t3.camera); },
    bloodFrame: () => { engine.render(); },
    info: () => ({ threeCalls: t3.renderer.info.render.calls, threeTris: t3.renderer.info.render.triangles, visible: engine.state[ABI.H_VISIBLE] }),
    mem: () => ({ threeGpu: 0, scene: engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0, blood: engine.e.memory.buffer.byteLength + (engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0), three: threeBytes(t3.scene), threeGpu: threeGpuBytes(t3.scene), heap: threeHeap(), mb: engine.memBytes ? engine.memBytes() : null }),
  };
}

// ═══ 5e. webgl_buffergeometry_uint ══════════════════════════════════════════
// Official: random triangle soup built with a Uint32 index buffer, flat
// Phong material; static camera. Deviation: our glTF encode writes a Uint16
// index accessor (values < 65536 fit) and no vertex colours; 2000 triangles
// (both sides use the same reduced count).
let uintData = null;
async function setupUint() {
  if (!uintData) {
    const cam = new THREE.PerspectiveCamera(45, W / H, 1, 3000);
    cam.position.set(0, 0, 700);
    const t = makeThree(cam);
    t.scene.add(new THREE.AmbientLight(0xffffff, 0.7));
    const pl = new THREE.PointLight(0xffffff, 3, 0, 0); cam.add(pl); t.scene.add(cam);
    const mat = new THREE.MeshPhongMaterial({ color: 0x00bfff, side: THREE.DoubleSide, flatShading: true });
    const rng = mulberry32(4242);
    const NT = 2000;
    const pos = new Float32Array(NT * 9), idx = new Uint32Array(NT * 3);
    for (let i = 0; i < NT; i++) {
      for (let k = 0; k < 3; k++) {
        const o = (i * 3 + k) * 3;
        pos[o] = (rng() - 0.5) * 400; pos[o + 1] = (rng() - 0.5) * 300; pos[o + 2] = (rng() - 0.5) * 300;
        idx[i * 3 + k] = i * 3 + k;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeVertexNormals();
    t.scene.add(new THREE.Mesh(g, mat));
    uintData = { t, g };
  }
  await newEngine();
  const gd = uintData.g;
  const g = encodeGltfMany([{
    position: gd.attributes.position.array,
    normal: gd.attributes.normal ? gd.attributes.normal.array : null,
    uv: gd.attributes.uv ? gd.attributes.uv.array : null,
    index: gd.index ? gd.index.array : null,
  }]);
  const firstId = await bloodLoadGeometry(g);
  engine.spawn(firstId, 0, 0, 0, 1);
  engine.setCamera([0, 0, 700], [0, 0, 0], [0, 1, 0], 45 * Math.PI / 180, 1, 3000);
  const t3 = uintData.t;
  return {
    threeFrame: () => t3.renderer.render(t3.scene, t3.camera),
    bloodFrame: () => { engine.render(); },
    info: () => ({ threeCalls: t3.renderer.info.render.calls, threeTris: t3.renderer.info.render.triangles, visible: engine.state[ABI.H_VISIBLE] }),
    mem: () => ({ threeGpu: 0, scene: engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0, blood: engine.e.memory.buffer.byteLength + (engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0), three: threeBytes(t3.scene), threeGpu: threeGpuBytes(t3.scene), heap: threeHeap(), mb: engine.memBytes ? engine.memBytes() : null }),
  };
}

// ═══ 5d. webgl_geometry_convex ══════════════════════════════════════════════
// Official: ConvexGeometry hulls built from random points (convex-mesh demo);
// weblood side gets the exact hull BufferGeometry via encodeGltfMany, static
// camera; per-frame = renderer.render / engine.render only.
let convexData = null;
async function setupConvex() {
  if (!convexData) {
    const cam = new THREE.PerspectiveCamera(45, W / H, 1, 2000);
    cam.position.set(0, 0, 700);
    const t = makeThree(cam);
    t.scene.add(new THREE.AmbientLight(0xffffff, 0.8));
    const pl = new THREE.PointLight(0xffffff, 3, 0, 0); cam.add(pl); t.scene.add(cam);
    const material = new THREE.MeshPhongMaterial({ color: 0x156289, emissive: 0x072534, side: THREE.DoubleSide, flatShading: true });
    const rng = mulberry32(1337);
    const geoms = [];
    for (let k = 0; k < 6; k++) {
      const pts = [];
      for (let i = 0; i < 30; i++) pts.push(new THREE.Vector3((rng() - 0.5) * 140, (rng() - 0.5) * 140, (rng() - 0.5) * 140));
      const g = new ConvexGeometry(pts);
      g.translate((k % 3 - 1) * 180, (Math.floor(k / 3) ? 1 : -1) * 90, 0);
      geoms.push(g);
      t.scene.add(new THREE.Mesh(g, material));
    }
    convexData = { t, geoms };
  }
  await newEngine();
  const g = encodeGltfMany(convexData.geoms.map(geo => ({
    position: geo.attributes.position.array,
    normal: geo.attributes.normal ? geo.attributes.normal.array : null,
    uv: geo.attributes.uv ? geo.attributes.uv.array : null,
    index: geo.index ? geo.index.array : null,
  })));
  const firstId = await bloodLoadGeometry(g);
  for (let i = 0; i < convexData.geoms.length; i++) engine.spawn(firstId + i, 0, 0, 0, 1);
  engine.setCamera([0, 0, 700], [0, 0, 0], [0, 1, 0], 45 * Math.PI / 180, 1, 2000);
  const t3 = convexData.t;
  return {
    threeFrame: () => t3.renderer.render(t3.scene, t3.camera),
    bloodFrame: () => { engine.render(); },
    info: () => ({ threeCalls: t3.renderer.info.render.calls, threeTris: t3.renderer.info.render.triangles, visible: engine.state[ABI.H_VISIBLE] }),
    mem: () => ({ threeGpu: 0, scene: engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0, blood: engine.e.memory.buffer.byteLength + (engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0), three: threeBytes(t3.scene), threeGpu: threeGpuBytes(t3.scene), heap: threeHeap(), mb: engine.memBytes ? engine.memBytes() : null }),
  };
}

// ═══ 5c. webgl_animation_skinning_blending ═══════════════════════════════════
// Official: GLTFLoader loads Xbot.glb (idle + walking + running clips) and the
// AnimationMixer blends two actions with weights; camera fixed. weblood side:
// the same Xbot.glb through loadGlb (skinned, 49 joints, 2 clips into clips A/B)
// with H_ANIM_W = 0.5 crossfade; per-frame = step(1/60) + render.
let xbotData = null;
const XBOT_GLB = GH + 'gltf/Xbot.glb';
async function setupXbot() {
  if (!xbotData) {
    const cam = new THREE.PerspectiveCamera(45, W / H, 0.1, 100);
    cam.position.set(0, 1.2, 4);
    const t = makeThree(cam);
    t.scene.background = new THREE.Color(0x101014);
    const amb = new THREE.AmbientLight(0xffffff, 1.2); t.scene.add(amb);
    const gltf = await new Promise((res, rej) => new GLTFLoader().load(XBOT_GLB, res, undefined, rej));
    t.scene.add(gltf.scene);
    const mixer = new THREE.AnimationMixer(gltf.scene);
    const clips = gltf.animations;
    const a0 = mixer.clipAction(clips[0]); a0.setEffectiveWeight(0.5); a0.play();
    const a1 = mixer.clipAction(clips[1 % clips.length]); a1.setEffectiveWeight(0.5); a1.play();
    xbotData = { t, mixer, clipCount: clips.length };
  }
  await newEngine();
  const total = await engine.loadGlb(XBOT_GLB);
  if (!total) throw new Error('Xbot loadGlb failed');
  engine.state[ABI.H_ANIM_W] = 0.5;
  engine.hero(total - 1, 1);
  engine.setCamera([0, 1.2, 4], [0, 1, 0], [0, 1, 0], 45 * Math.PI / 180, 0.1, 100);
  const t3 = xbotData.t;
  const t3gl = t3.renderer.getContext();
  return {
    threeFrame: () => { xbotData.mixer.update(1 / 60); t3.renderer.render(t3.scene, t3.camera); },
    bloodFrame: () => { engine.state[ABI.H_CAP] = 0; engine.step(1 / 60); engine.render(); },
    info: () => ({ threeCalls: t3.renderer.info.render.calls, threeTris: t3.renderer.info.render.triangles, visible: engine.state[ABI.H_VISIBLE], joints: engine.geo[ABI.G_SKIN_JOINTS] | 0, nodes: engine.geo[ABI.G_NODE_COUNT] | 0, tracks: engine.geo[ABI.G_TRACK_COUNT] | 0, dur: +engine.geo[ABI.G_ANIM_DUR].toFixed(2) }),
    mem: () => ({ threeGpu: 0, scene: engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0, blood: engine.e.memory.buffer.byteLength + (engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0), three: threeBytes(t3.scene), threeGpu: threeGpuBytes(t3.scene), heap: threeHeap(), mb: engine.memBytes ? engine.memBytes() : null }),
  };
}

// ═══ 6. webgl_geometry_extrude_shapes ═══════════════════════════════════════
// Official: three ExtrudeGeometry shapes (closed-spline triangle tube, orange
// zig-zag tube along a random spline, bevelled small extrusion); camera fixed
// at (0, 0, 500) fov 45; per-frame = renderer.render.
let extrudeData = null;
async function setupExtrude() {
  if (!extrudeData) {
    const cam = new THREE.PerspectiveCamera(45, W / H, 1, 1000);
    cam.position.set(0, 0, 500);
    const t = makeThree(cam);
    t.scene.background = new THREE.Color(0x222222);
    t.scene.add(new THREE.AmbientLight(0x666666));
    const light = new THREE.PointLight(0xffffff, 3, 0, 0); light.position.copy(cam.position); t.scene.add(light);
    const closedSpline = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-60, -100, 60), new THREE.Vector3(-60, 20, 60), new THREE.Vector3(-60, 120, 60),
      new THREE.Vector3(60, 20, -60), new THREE.Vector3(60, -100, -60),
    ]);
    closedSpline.curveType = 'catmullrom'; closedSpline.closed = true;
    const extrudeSettings1 = { steps: 100, bevelEnabled: false, extrudePath: closedSpline };
    const pts1 = [], count = 3;
    for (let i = 0; i < count; i++) { const l = 20; const a = 2 * i / count * Math.PI; pts1.push(new THREE.Vector2(Math.cos(a) * l, Math.sin(a) * l)); }
    const shape1 = new THREE.Shape(pts1);
    const geometry1 = new THREE.ExtrudeGeometry(shape1, extrudeSettings1);
    const material1 = new THREE.MeshLambertMaterial({ color: 0xb00000, wireframe: false });
    t.scene.add(new THREE.Mesh(geometry1, material1));
    const randomPoints = [];
    for (let i = 0; i < 10; i++) randomPoints.push(new THREE.Vector3((i - 4.5) * 50, THREE.MathUtils.randFloat(-50, 50), THREE.MathUtils.randFloat(-50, 50)));
    const randomSpline = new THREE.CatmullRomCurve3(randomPoints);
    const extrudeSettings2 = { steps: 200, bevelEnabled: false, extrudePath: randomSpline };
    const pts2 = [], numPts = 5;
    for (let i = 0; i < numPts * 2; i++) { const l = i % 2 == 1 ? 10 : 20; const a = i / numPts * Math.PI; pts2.push(new THREE.Vector2(Math.cos(a) * l, Math.sin(a) * l)); }
    const shape2 = new THREE.Shape(pts2);
    const geometry2 = new THREE.ExtrudeGeometry(shape2, extrudeSettings2);
    const material2 = new THREE.MeshLambertMaterial({ color: 0xff8000, wireframe: false });
    t.scene.add(new THREE.Mesh(geometry2, material2));
    const extrudeSettings3 = { depth: 20, steps: 1, bevelEnabled: true, bevelThickness: 2, bevelSize: 4, bevelSegments: 1 };
    const geometry3 = new THREE.ExtrudeGeometry(shape2, extrudeSettings3);
    const mesh3 = new THREE.Mesh(geometry3, [material1, material2]);
    mesh3.position.set(50, 100, 50);
    t.scene.add(mesh3);
    extrudeData = { t, geoms: [geometry1, geometry2, geometry3], positions: [[0, 0, 0], [0, 0, 0], [50, 100, 50]] };
  }
  await newEngine();
  const g = encodeGltfMany(extrudeData.geoms.map(geo => ({
    position: geo.attributes.position.array,
    normal: geo.attributes.normal ? geo.attributes.normal.array : null,
    uv: geo.attributes.uv ? geo.attributes.uv.array : null,
    index: geo.index ? geo.index.array : null,
  })));
  const firstId = await bloodLoadGeometry(g);
  for (let i = 0; i < extrudeData.positions.length; i++) {
    const p = extrudeData.positions[i];
    engine.spawn(firstId + i, p[0], p[1], p[2], 1);
  }
  engine.setCamera([0, 0, 500], [0, 0, 0], [0, 1, 0], 45 * Math.PI / 180, 1, 1000);
  const t3 = extrudeData.t;
  return {
    threeFrame: () => t3.renderer.render(t3.scene, t3.camera),
    bloodFrame: () => { engine.render(); },
    info: () => ({ threeCalls: t3.renderer.info.render.calls, threeTris: t3.renderer.info.render.triangles, visible: engine.state[ABI.H_VISIBLE] }),
    mem: () => ({ threeGpu: 0, scene: engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0, blood: engine.e.memory.buffer.byteLength + (engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0), three: threeBytes(t3.scene), threeGpu: threeGpuBytes(t3.scene), heap: threeHeap(), mb: engine.memBytes ? engine.memBytes() : null }),
  };
}

// ── scenario table + runner ─────────────────────────────────────────────────

// ═══ 6a. shadow_directional_pcf (G17) ═════════════════════════════════════════
// Directional light shadow: 16 casters (8 boxes / 8 spheres) over a ground plane.
let shadowData = null;
async function buildShadowScene() {
  if (shadowData) return shadowData;
  const cam = new THREE.PerspectiveCamera(50, W / H, 0.5, 200);
  cam.position.set(0, 9, 13); cam.lookAt(0, 1, 0);
  const t = makeThree(cam);
  t.renderer.shadowMap.enabled = true;
  t.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  t.scene.background = new THREE.Color(0x20242c);
  const sun = new THREE.DirectionalLight(0xffffff, 1.1);
  sun.position.set(8, 12, 6); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  const sc = sun.shadow.camera; sc.left = -14; sc.right = 14; sc.top = 14; sc.bottom = -14; sc.near = 1; sc.far = 45; sc.updateProjectionMatrix();
  sun.shadow.bias = -0.002; sun.shadow.radius = 1;
  t.scene.add(sun);
  const groundG = new THREE.PlaneGeometry(28, 28, 1, 1);
  const boxG = new THREE.BoxGeometry(1, 1, 1);
  const sphG = new THREE.SphereGeometry(0.6, 16, 12);
  const ground = new THREE.Mesh(groundG, new THREE.MeshPhongMaterial({ color: 0x777a82 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; t.scene.add(ground);
  const m1 = new THREE.MeshPhongMaterial({ color: 0xd98a4a }), m2 = new THREE.MeshPhongMaterial({ color: 0x5b8fd6 });
  const places = [];
  for (let i = 0; i < 16; i++) {
    const isBox = (i & 1) === 0;
    const m = new THREE.Mesh(isBox ? boxG : sphG, isBox ? m1 : m2);
    const x = (i % 4 - 1.5) * 2.4, z = (Math.floor(i / 4) - 1.5) * 2.4;
    const y = isBox ? 0.5 + (i % 3) * 0.45 : 0.9;
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
    t.scene.add(m);
    places.push({ isBox, x, y, z });
  }
  shadowData = { t, groundG, boxG, sphG, places };
  return shadowData;
}
async function setupShadow() {
  const d = await buildShadowScene();
  await newEngine();
  const geo = (g) => ({ position: g.attributes.position.array, normal: g.attributes.normal ? g.attributes.normal.array : null, uv: g.attributes.uv ? g.attributes.uv.array : null, index: g.index ? g.index.array : null });
  const g = encodeGltfMany([geo(d.groundG), geo(d.boxG), geo(d.sphG)]);
  const firstId = await bloodLoadGeometry(g);
  const matOf = (id) => engine.geo[ABI.G_MESH_TBL + id * ABI.MESH_HDR + ABI.MESH_MAT] | 0;
  engine.setMaterial(matOf(firstId), { color: [0.47, 0.48, 0.51] });
  engine.setMaterial(matOf(firstId + 1), { color: [0.85, 0.54, 0.29] });
  engine.setMaterial(matOf(firstId + 2), { color: [0.36, 0.56, 0.84] });
  engine.setAmbient(0.15, 0.15, 0.18);
  engine.setClear(0.125, 0.14, 0.17);
  engine.setDirectionalLight({ pos: [8, 12, 6], target: [0, 0, 0], color: [1, 1, 1], intensity: 1.1 });
  engine.setShadows(true, { size: 1024, mode: 'pcfsoft', bias: 0.002, radius: 1, normalBias: 0 });
  const groundEnt = engine.spawn(firstId, 0, 0, 0, 1);
  engine.setQuat(groundEnt, Math.sin(-Math.PI / 4), 0, 0, Math.cos(-Math.PI / 4));
  for (const pl of d.places) engine.spawn(firstId + (pl.isBox ? 1 : 2), pl.x, pl.y, pl.z, 1);
  engine.setCamera([0, 9, 13], [0, 1, 0], [0, 1, 0], 50 * Math.PI / 180, 0.5, 200);
  const t3 = d.t;
  return {
    threeFrame: () => t3.renderer.render(t3.scene, t3.camera),
    bloodFrame: () => { engine.render(); },
    info: () => ({ threeCalls: t3.renderer.info.render.calls, threeTris: t3.renderer.info.render.triangles, visible: engine.state[ABI.H_VISIBLE], shadowOn: engine.shadows ? 1 : 0 }),
    mem: () => ({ threeGpu: 0, scene: engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0, blood: engine.e.memory.buffer.byteLength + (engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0), three: threeBytes(t3.scene), threeGpu: threeGpuBytes(t3.scene), heap: threeHeap(), mb: engine.memBytes ? engine.memBytes() : null }),
  };
}

// ═══ 6b. picking_raycast_16 (G17) ════════════════════════════════════════════
// Per-frame raycaster on 16 meshes (circling NDC point) + render, both sides.
let pickData = null;
async function buildPickScene() {
  if (pickData) return pickData;
  const cam = new THREE.PerspectiveCamera(45, W / H, 0.1, 200);
  cam.position.set(0, 2, 9); cam.lookAt(0, 0, 0);
  const t = makeThree(cam);
  t.scene.add(new THREE.AmbientLight(0xffffff, 0.7));
  const sun = new THREE.DirectionalLight(0xffffff, 1.0); sun.position.set(3, 5, 4); t.scene.add(sun);
  const boxG = new THREE.BoxGeometry(1, 1, 1), sphG = new THREE.SphereGeometry(0.6, 16, 12);
  const m1 = new THREE.MeshPhongMaterial({ color: 0xd98a4a }), m2 = new THREE.MeshPhongMaterial({ color: 0x5b8fd6 });
  const meshes = [], places = [];
  for (let i = 0; i < 16; i++) {
    const isBox = (i & 1) === 0;
    const m = new THREE.Mesh(isBox ? boxG : sphG, isBox ? m1 : m2);
    const x = (i % 4 - 1.5) * 2.2, y = (Math.floor(i / 4) - 1.5) * 1.8;
    m.position.set(x, y, 0);
    t.scene.add(m); meshes.push(m); places.push({ isBox, x, y });
  }
  pickData = { t, boxG, sphG, meshes, places };
  return pickData;
}
async function setupPick() {
  const d = await buildPickScene();
  await newEngine();
  const geo = (g) => ({ position: g.attributes.position.array, normal: g.attributes.normal ? g.attributes.normal.array : null, uv: g.attributes.uv ? g.attributes.uv.array : null, index: g.index ? g.index.array : null });
  const g = encodeGltfMany([geo(d.boxG), geo(d.sphG)]);
  const firstId = await bloodLoadGeometry(g);
  const ents = [];
  for (const pl of d.places) ents.push(engine.spawn(firstId + (pl.isBox ? 0 : 1), pl.x, pl.y, 0, 1));
  engine.setCamera([0, 2, 9], [0, 0, 0], [0, 1, 0], 45 * Math.PI / 180, 0.1, 200);
  const rc = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let f3 = 0, fb = 0, lastThreeHits = 0, lastBloodHit = 0;
  function threeFrame() {
    const a = f3 * 0.03; ndc.set(Math.cos(a) * 0.5, Math.sin(a * 0.7) * 0.4);
    rc.setFromCamera(ndc, d.t.camera);
    const hits = rc.intersectObjects(d.meshes, false);
    lastThreeHits = hits.length;
    d.t.renderer.render(d.t.scene, d.t.camera);
    f3++;
  }
  function bloodFrame() {
    const a = fb * 0.03; const nx = Math.cos(a) * 0.5, ny = Math.sin(a * 0.7) * 0.4;
    const px = (nx * 0.5 + 0.5) * W, py = (0.5 - ny * 0.5) * H;     // NDC y up -> pixel y down
    const hit = engine.pick(px, py, {});
    lastBloodHit = hit ? 1 : 0;
    engine.render();
    fb++;
  }
  return {
    threeFrame, bloodFrame,
    info: () => ({ threeCalls: d.t.renderer.info.render.calls, threeTris: d.t.renderer.info.render.triangles, visible: engine.state[ABI.H_VISIBLE], threeHits: lastThreeHits, bloodHit: lastBloodHit }),
    mem: () => ({ threeGpu: 0, scene: engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0, blood: engine.e.memory.buffer.byteLength + (engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0), three: threeBytes(d.t.scene), threeGpu: threeGpuBytes(d.t.scene), heap: threeHeap(), mb: engine.memBytes ? engine.memBytes() : null }),
  };
}


// ═══ 6c. post_bloom (G17) ═════════════════════════════════════════════════════
// Scene with bright emitters rendered through a bloom chain, both sides.
let bloomData = null;
async function buildBloomScene() {
  if (bloomData) return bloomData;
  const { EffectComposer } = await import('three/addons/postprocessing/EffectComposer.js');
  const { RenderPass } = await import('three/addons/postprocessing/RenderPass.js');
  const { UnrealBloomPass } = await import('three/addons/postprocessing/UnrealBloomPass.js');
  const cam = new THREE.PerspectiveCamera(45, W / H, 0.1, 200);
  cam.position.set(0, 1.6, 7.5); cam.lookAt(0, 0.4, 0);
  const t = makeThree(cam);
  t.renderer.toneMapping = THREE.NoToneMapping;
  t.scene.background = new THREE.Color(0x04060a);
  const sphG = new THREE.SphereGeometry(0.45, 16, 12);
  const emitters = [[1.0, 0.75, 0.25], [0.3, 0.85, 1.0], [1.0, 0.3, 0.5], [0.55, 1.0, 0.4]];
  const places = [];
  emitters.forEach((c, k) => {
    const m = new THREE.Mesh(sphG, new THREE.MeshBasicMaterial({ color: new THREE.Color(c[0], c[1], c[2]) }));
    const x = (k - 1.5) * 1.8; m.position.set(x, 0.6 + (k % 2) * 0.4, 0);
    t.scene.add(m); places.push({ x, y: m.position.y, c });
  });
  const dim = new THREE.Mesh(sphereCopy(sphG), new THREE.MeshPhongMaterial({ color: 0x556070 }));
  dim.position.set(0, -1.1, 0); dim.scale.setScalar(1.6); t.scene.add(dim);
  t.scene.add(new THREE.AmbientLight(0xffffff, 0.25));
  const dl = new THREE.DirectionalLight(0xffffff, 0.8); dl.position.set(2, 4, 5); t.scene.add(dl);
  const composer = new EffectComposer(t.renderer);
  composer.setSize(W, H);
  composer.addPass(new RenderPass(t.scene, cam));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(W, H), 0.9, 0.6, 0.55));
  bloomData = { t, cam, sphG, places, composer };
  return bloomData;
}
function sphereCopy(g) { return g.clone(); }
async function setupBloom() {
  const d = await buildBloomScene();
  await newEngine();
  const geo = (g) => ({ position: g.attributes.position.array, normal: g.attributes.normal ? g.attributes.normal.array : null, uv: g.attributes.uv ? g.attributes.uv.array : null, index: g.index ? g.index.array : null });
  const nEmit = d.places.length;
  const g = encodeGltfMany(Array.from({ length: nEmit + 1 }, () => geo(d.sphG)));
  const firstId = await bloodLoadGeometry(g);
  const matOf = (id) => engine.geo[ABI.G_MESH_TBL + id * ABI.MESH_HDR + ABI.MESH_MAT] | 0;
  for (let k = 0; k < nEmit; k++) {
    engine.setMaterial(matOf(firstId + k), { kind: 'basic', color: d.places[k].c });
    engine.spawn(firstId + k, d.places[k].x, d.places[k].y, 0, 1);
  }
  engine.setMaterial(matOf(firstId + nEmit), { kind: 'phong', color: [0.33, 0.38, 0.44] });
  engine.spawn(firstId + nEmit, 0, -1.1, 0, 1.6);
  engine.setAmbient(0.25, 0.25, 0.25);
  engine.setClear(0.016, 0.024, 0.04);
  engine.setDirectionalLight({ pos: [2, 4, 5], target: [0, 0, 0], color: [1, 1, 1], intensity: 0.8 });
  engine.setCamera([0, 1.6, 7.5], [0, 0.4, 0], [0, 1, 0], 45 * Math.PI / 180, 0.1, 200);
  const rt = engine.addRenderTarget(W, H);
  const t3 = d.t;
  return {
    threeFrame: async () => { d.composer.render(); },
    bloodFrame: () => { engine.renderBloom(rt, { threshold: 0.55, intensity: 0.9, radius: 0.6, scale: 0.5 }); },
    info: () => ({ threeCalls: t3.renderer.info.render.calls, threeTris: t3.renderer.info.render.triangles, visible: engine.state[ABI.H_VISIBLE] }),
    mem: () => ({ threeGpu: 0, scene: engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0, blood: engine.e.memory.buffer.byteLength + (engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0), three: threeBytes(t3.scene), threeGpu: threeGpuBytes(t3.scene), heap: threeHeap(), mb: engine.memBytes ? engine.memBytes() : null }),
  };
}

// ═══ 6d. morph_flamingo (G17) ═════════════════════════════════════════════════
// Flamingo.glb morph targets + weights clip driven by each engine's own clock.
let morphData = null;
async function buildMorphScene() {
  if (morphData) return morphData;
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const cam = new THREE.PerspectiveCamera(45, W / H, 0.1, 200);
  cam.position.set(1.02, 1.0, 3.98); cam.lookAt(0, 0.35, 0);
  const t = makeThree(cam);
  t.scene.background = new THREE.Color(0x050608);
  t.scene.add(new THREE.AmbientLight(0xffffff, 0.55));
  const dl = new THREE.DirectionalLight(0xfff0d9, 1.3); dl.position.set(3, 5, 6); t.scene.add(dl);
  const gltf = await new GLTFLoader().loadAsync('../examples/06-geometries/Flamingo.glb').catch(() => null);
  if (!gltf) return null;
  const root = gltf.scene;
  root.scale.setScalar(0.022); root.position.set(0.55, 0.1, 0);
  t.scene.add(root);
  const mixer = new THREE.AnimationMixer(root);
  if (gltf.animations.length) mixer.clipAction(gltf.animations[0]).play();
  morphData = { t, cam, root, mixer, clips: gltf.animations.length };
  return morphData;
}
async function setupMorph() {
  const d = await buildMorphScene();
  await newEngine();
  const total = await engine.loadGlb('../examples/06-geometries/Flamingo.glb');
  const mesh = total - 1;
  engine.spawn(mesh, 0.55, 0.1, 0, 0.022);
  engine.setAmbient(0.55, 0.55, 0.55);
  engine.setClear(0.02, 0.024, 0.031);
  engine.setDirectionalLight({ pos: [3, 5, 6], target: [0, 0, 0], color: [1, 0.94, 0.85], intensity: 1.3 });
  engine.setCamera([1.02, 1.0, 3.98], [0, 0.35, 0], [0, 1, 0], 45 * Math.PI / 180, 0.1, 200);
  const t3 = d.t;
  let bf = 0, tf = 0;
  return {
    threeFrame: () => { d.mixer.update(1 / 60); t3.renderer.render(t3.scene, t3.camera); tf++; },
    bloodFrame: () => { engine.step(1 / 60); engine.render(); bf++; },
    info: () => ({ threeCalls: t3.renderer.info.render.calls, threeTris: t3.renderer.info.render.triangles, visible: engine.state[ABI.H_VISIBLE], clips: d.clips, morphMeshes: Object.keys(engine.meshMorph || {}).length }),
    mem: () => ({ threeGpu: 0, scene: engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0, blood: engine.e.memory.buffer.byteLength + (engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0), three: threeBytes(t3.scene), threeGpu: threeGpuBytes(t3.scene), heap: threeHeap(), mb: engine.memBytes ? engine.memBytes() : null }),
  };
}

// ═══ 6e. animation_mixer_crossfade (G17) ═════════════════════════════════════
// Xbot.glb 3 clips, cyclic crossfade every 1 s driven by each engine's mixer.
let mixerData = null;
async function buildMixerScene() {
  if (mixerData) return mixerData;
  const cam = new THREE.PerspectiveCamera(45, W / H, 0.1, 100);
  cam.position.set(0, 1.2, 4);
  const t = makeThree(cam);
  t.scene.background = new THREE.Color(0x101014);
  t.scene.add(new THREE.AmbientLight(0xffffff, 1.2));
  const gltf = await new Promise((res, rej) => new GLTFLoader().load(XBOT_GLB, res, undefined, rej));
  t.scene.add(gltf.scene);
  const mixer = new THREE.AnimationMixer(gltf.scene);
  const clips = gltf.animations;
  const acts = clips.map(c => mixer.clipAction(c));
  acts[0].play();
  mixerData = { t, mixer, acts, clips: clips.length, cur: 0, next: 1 % acts.length, timer: 0 };
  return mixerData;
}
async function setupMixer() {
  const d = await buildMixerScene();
  await newEngine();
  const total = await engine.loadGlb(XBOT_GLB);
  if (!total) throw new Error('Xbot loadGlb failed');
  engine.hero(total - 1, 1);
  engine.setCamera([0, 1.2, 4], [0, 1, 0], [0, 1, 0], 45 * Math.PI / 180, 0.1, 100);
  const mx = engine.createMixer({});
  mx.play(0);
  let bcur = 0, bnext = 1, bframes = 0;
  const t3 = d.t;
  return {
    threeFrame: () => {
      d.timer += 1 / 60;
      if (d.timer >= 1.0 && d.acts.length > 1) {
        d.timer = 0;
        const a = d.acts[d.cur], b = d.acts[d.next];
        b.reset(); b.play(); a.crossFadeTo(b, 0.35, false);
        d.cur = d.next; d.next = (d.next + 1) % d.acts.length;
      }
      d.mixer.update(1 / 60);
      t3.renderer.render(t3.scene, t3.camera);
    },
    bloodFrame: () => {
      bframes++;
      if (bframes % 60 === 0) {
        mx.crossFade(bcur, bnext, 0.35);
        bcur = bnext; bnext = (bnext + 1) % 2;
      }
      engine.step(1 / 60); engine.render();
    },
    info: () => ({ threeCalls: t3.renderer.info.render.calls, threeTris: t3.renderer.info.render.triangles, visible: engine.state[ABI.H_VISIBLE], clips: d.clips, joints: engine.geo[ABI.G_SKIN_JOINTS] | 0 }),
    mem: () => ({ threeGpu: 0, scene: engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0, blood: engine.e.memory.buffer.byteLength + (engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0), three: threeBytes(t3.scene), threeGpu: threeGpuBytes(t3.scene), heap: threeHeap(), mb: engine.memBytes ? engine.memBytes() : null }),
  };
}

const scenarios = [
  { id: 'instancing_performance_1000', group: 'instperf', label: 'webgl_instancing_performance — 1 000 instances (static)', setup: () => setupInstPerf(1000) },
  { id: 'instancing_performance_4000', group: 'instperf', label: 'webgl_instancing_performance — 4 000 instances (static)', setup: () => setupInstPerf(4000) },
  { id: 'instancing_scatter_2000',    group: 'instperf', label: 'webgl_instancing_scatter — 2 000 Suzanne scattered on a sphere (static)', setup: () => setupScatter() },
  { id: 'instancing_dynamic_1000',     group: 'instdyn',  label: 'webgl_instancing_dynamic — 1 000 instances (JS matrix update / frame)', setup: () => setupInstDyn(10) },
  { id: 'instancing_dynamic_3375',     group: 'instdyn',  label: 'webgl_instancing_dynamic — 3 375 instances (JS matrix update / frame)', setup: () => setupInstDyn(15) },
  { id: 'loader_gltf_helmet',          group: 'gltf',     label: 'webgl_loader_gltf — DamagedHelmet (render only)', setup: () => setupHelmetScene() },
  { id: 'geometry_terrain_256',        group: 'terrain',  label: 'webgl_geometry_terrain — 256×256 terrain (render only)', setup: () => setupTerrainScene() },
  { id: 'geometries_12',               group: 'geoms',    label: 'webgl_geometries — 12 primitives, orbit camera + per-mesh rotation', setup: () => setupGeometries() },
  { id: 'geometry_shapes',             group: 'geoms',    label: 'webgl_geometry_shapes — ShapeGeometry collection (8 shapes, static)', setup: () => setupShapes() },
  { id: 'geometry_convex',             group: 'geoms',    label: 'webgl_geometry_convex — 6 ConvexGeometry hulls (static)', setup: () => setupConvex() },
  { id: 'buffergeometry_uint',         group: 'geoms',    label: 'webgl_buffergeometry_uint — 2 000 random triangles (indexed, static)', setup: () => setupUint() },
  { id: 'lod_scene',                   group: 'geoms',    label: 'webgl_lod — 8 THREE.LOD objects, 3 sphere detail levels by distance', setup: () => setupLod() },
  { id: 'texture_grid',                group: 'geoms',    label: 'webgl_texture_grid — 12 textured planes sharing one uv_grid texture', setup: () => setupTexGrid() },
  { id: 'geometry_tube',               group: 'geoms',    label: 'webgl_geometry_tube — static CatmullRom TubeGeometry (200 x 8)', setup: () => setupTube() },
  { id: 'instancing_textured_512',     group: 'instperf', label: 'instancing + texture — 512 textured unit boxes (static)', setup: () => setupInstTex() },
  { id: 'multi_mesh_32',               group: 'geoms',    label: 'multi-draw — 32 separate meshes (distinct geometries, static)', setup: () => setupMany() },
  { id: 'heavy_torus_knot',            group: 'geoms',    label: 'heavy geometry — TorusKnotGeometry 400 x 128 (102 400 tris)', setup: () => setupKnot() },
  { id: 'camera_orbit_16',             group: 'geoms',    label: 'camera orbit — 16 meshes, moving camera every frame', setup: () => setupOrbit() },
  { id: 'animation_skinning_blending', group: 'anim',     label: 'webgl_animation_skinning_blending — Xbot.glb, 2-clip crossfade (H_ANIM_W 0.5)', setup: () => setupXbot() },
  { id: 'shadow_directional_pcf', group: 'shadows', label: 'shadow map — directional PCF soft, 16 casters + ground plane', setup: () => setupShadow() },
  { id: 'picking_raycast_16',     group: 'pick',    label: 'raycaster — 16 meshes, per-frame pick + render (circling NDC)', setup: () => setupPick() },
  { id: 'post_bloom',            group: 'post',    label: 'post-processing — bloom chain (bright-pass + blur + composite)', setup: () => setupBloom() },
  { id: 'morph_flamingo',          group: 'morph',   label: 'morph targets — Flamingo.glb, 4 targets + weights clip', setup: () => setupMorph() },
  { id: 'animation_mixer_crossfade', group: 'anim', label: 'animation mixer — Xbot.glb, 3-clip cyclic crossfade (1 s cycle)', setup: () => setupMixer() },
  { id: 'geometry_extrude_shapes',     group: 'extrude',  label: 'webgl_geometry_extrude_shapes — 3 extruded shapes (render only)', setup: () => setupExtrude() },
];

async function runScenario(s) {
  status(`running ${s.id}…`);
  try {
    await runScenarioInner(s);
  } catch (e) {
    status('error in ' + s.id + ': ' + (e && e.message || e));
    window.__exErr = String(e && e.stack || e);
  }
}
async function runScenarioInner(s) {
  const frames = await s.setup();
  mount('blood');
  await tick();
  if (window.__exProf) { engine.profOn = true; engine.prof = { k: 0, g: 0 }; }
  let pair;
  if (SOLO === 'blood') {
    const reps = [];
    for (let k = 0; k < REPS; k++) { reps.push(await bench(frames.bloodFrame)); await settle(); }
    reps.sort((a, b) => a - b);
    pair = { blood: reps[reps.length >> 1], three: NaN, bAll: reps, tAll: [] };
  } else if (SOLO === 'three') {
    const reps = [];
    for (let k = 0; k < REPS; k++) { reps.push(await bench(frames.threeFrame)); await settle(); }
    reps.sort((a, b) => a - b);
    pair = { blood: NaN, three: reps[reps.length >> 1], bAll: [], tAll: reps };
  } else if (PROTO === 'paired') {
    const drainFn = frames.glSync || ((side) => {
      const gl = side === 'blood' ? engine.gl : (typeof activeThreeCanvas !== 'undefined' && activeThreeCanvas ? activeThreeCanvas.getContext('webgl2') : threeCanvas.getContext('webgl2'));
      if (!gl) return;
      gl.finish();
      const b = new Uint8Array(4);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b);
    });
    pair = await benchPaired(frames.bloodFrame, frames.threeFrame, drainFn);
  }
  else pair = await benchPair(frames.bloodFrame, frames.threeFrame, frames.glSync);
  const prof = window.__exProf ? { kMs: +(engine.prof.k / 3400).toFixed(4), gMs: +(engine.prof.g / 3400).toFixed(4), bloodMs: +pair.blood.toFixed(4) } : null;
  if (window.__exProf) { engine.profOn = false; }
  const bloodMs = pair.blood, threeMs = pair.three;
  const ratio = threeMs / bloodMs;
  const spread = (a) => { const mn = Math.min(...a), mx = Math.max(...a); return +(mn > 0 ? (mx - mn) / mn : 0).toFixed(2); };
  results = results.filter(r => r.id !== s.id);
  results.push({ id: s.id, group: s.group, label: s.label, bloodMs, threeMs, ratio, prof, spBlood: spread(pair.bAll), spThree: spread(pair.tAll), info: frames.info ? frames.info() : null, mem: frames.mem ? frames.mem() : null });
  render();
}
window.__EX = { get scenarios() { return scenarios; }, get engine() { return engine; }, get bench() { return bench; }, runScenario, runScenarioInner };
async function runAll() { window.__exErr = null; const onlySet = ONLY ? ONLY.split(',') : null; for (const s of scenarios) { if (onlySet && !onlySet.includes(s.id)) continue; await runScenario(s); } if (!window.__exErr) status('done'); }

// ── UI ──────────────────────────────────────────────────────────────────────
function status(t) { document.getElementById('status').textContent = t; }
function render() {
  const order = { instperf: 0, instdyn: 1, gltf: 2, terrain: 3, geoms: 4, shadows: 5, pick: 6, post: 7, morph: 8, extrude: 9 };
  const sorted = [...results].sort((a, b) => (order[a.group] - order[b.group]) || a.id.localeCompare(b.id));
  let html = '<tr><th class="l">scenario (official three.js example)</th><th>weblood ms</th><th>three.js ms</th><th>speedup</th><th>weblood RAM</th><th>three.js data</th><th>three.js JS heap</th></tr>';
  for (const r of sorted) {
    const mb = (b) => (b / 1048576).toFixed(2) + ' MB';
    html += `<tr><td class="l">${r.label}</td><td>${r.bloodMs.toFixed(4)}</td><td>${r.threeMs.toFixed(4)}</td>` +
      `<td class="${r.ratio >= 1 ? 'ok' : 'bad'}">${r.ratio.toFixed(2)}×</td>` +
      `<td>${r.mem ? mb(r.mem.blood) : '—'}</td><td>${r.mem ? mb(r.mem.three) : '—'}</td>` +
      `<td>${r.mem ? mb(r.mem.heap) : '—'}</td></tr>`;
  }
  document.getElementById('results').innerHTML = html;
  const gate = sorted.length === scenarios.length && sorted.every(r => r.ratio >= 1.0);
  document.getElementById('gate').innerHTML = sorted.length === scenarios.length
    ? `<span class="${gate ? 'ok' : 'bad'}">gate (weblood ≥ three.js on every official example): ${gate ? 'PASS' : 'FAIL'}</span>`
    : '<span class="dim">gate: run all scenarios</span>';
  document.getElementById('json').value = JSON.stringify(sorted.map(r => ({
    id: r.id, bloodMs: +r.bloodMs.toFixed(4), threeMs: +r.threeMs.toFixed(4), speedup: +r.ratio.toFixed(2), prof: r.prof || null, spreadBlood: r.spBlood, spreadThree: r.spThree,
    webloodSceneDataMB: r.mem && r.mem.scene != null ? +(r.mem.scene / 1048576).toFixed(2) : null,
    webloodMemBytesMB: r.mem && r.mem.mb ? { total: +(r.mem.mb.total / 1048576).toFixed(2), resident: +(r.mem.mb.resident / 1048576).toFixed(2), mesh: +(r.mem.mb.meshBytes / 1048576).toFixed(2), kernelUsed: +(r.mem.mb.kernelUsedBytes / 1048576).toFixed(2), wasm: +(r.mem.mb.wasmBytes / 1048576).toFixed(2) } : null, threeGpuMB: r.mem && r.mem.threeGpu != null ? +(r.mem.threeGpu / 1048576).toFixed(2) : null, webloodRamMB: r.mem ? +(r.mem.blood / 1048576).toFixed(2) : null, threeDataMB: r.mem ? +(r.mem.three / 1048576).toFixed(2) : null, threeJsHeapMB: r.mem ? +(r.mem.heap / 1048576).toFixed(2) : null,
  })), null, 1);
  window.__exResults = results;
}

document.getElementById('run').onclick = runAll;
document.getElementById('run-instperf').onclick = () => (async () => { for (const s of scenarios.filter(x => x.group === 'instperf')) await runScenario(s); status('done'); })();
document.getElementById('run-instdyn').onclick = () => (async () => { for (const s of scenarios.filter(x => x.group === 'instdyn')) await runScenario(s); status('done'); })();
document.getElementById('run-gltf').onclick = () => runScenario(scenarios.find(s => s.group === 'gltf'));
document.getElementById('run-terrain').onclick = () => runScenario(scenarios.find(s => s.group === 'terrain'));
document.getElementById('run-geoms').onclick = () => runScenario(scenarios.find(s => s.group === 'geoms'));
document.getElementById('run-extrude').onclick = () => runScenario(scenarios.find(s => s.group === 'extrude'));

init().then(() => { status('ready — run all scenarios'); window.__exEngine = engine; window.__exReady = true; })
  .catch(e => { status('init error: ' + (e && e.stack || e)); window.__exErr = String(e && e.stack || e); });
