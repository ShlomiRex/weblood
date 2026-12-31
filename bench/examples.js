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

const GH = 'https://raw.githubusercontent.com/mrdoob/three.js/r160/examples/models/';
const SUZANNE_JSON = GH + 'json/suzanne_buffergeometry.json';
const HELMET_GLTF = GH + 'gltf/DamagedHelmet/glTF/DamagedHelmet.gltf';
const HELMET_BIN = GH + 'gltf/DamagedHelmet/glTF/DamagedHelmet.bin';
const W = 1024, H = 640;

let engine = null, results = [];
const bloodCanvas = document.createElement('canvas');
const threeCanvas = document.createElement('canvas');

// ── helpers ─────────────────────────────────────────────────────────────────
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/** Encode a three BufferGeometry as minimal glTF 2.0 (json bytes + bin bytes). */
function encodeGltf(position, normal, uv, index) {
  const parts = []; let off = 0; const bvs = [], accs = [], attrs = {};
  const push = (arr, type, comp, count, name) => {
    const b = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
    bvs.push({ buffer: 0, byteOffset: off, byteLength: b.byteLength });
    accs.push({ bufferView: bvs.length - 1, componentType: comp, count, type });
    parts.push(b); off += b.byteLength;
    if (name) attrs[name] = accs.length - 1;
    return accs.length - 1;
  };
  push(position instanceof Float32Array ? position : Float32Array.from(position), 'VEC3', 5126, position.length / 3, 'POSITION');
  if (normal) push(normal, 'VEC3', 5126, normal.length / 3, 'NORMAL');
  if (uv) push(uv, 'VEC2', 5126, uv.length / 2, 'TEXCOORD_0');
  const idxAcc = push(index instanceof Uint16Array ? index : (index instanceof Uint32Array ? new Uint16Array(index) : Uint16Array.from(index)), 'SCALAR', 5123, index.length);
  const bin = new Uint8Array(off); let p = 0;
  for (const part of parts) { bin.set(part, p); p += part.byteLength; }
  const doc = {
    asset: { version: '2.0' }, buffers: [{ byteLength: off }], bufferViews: bvs, accessors: accs,
    materials: [{ pbrMetallicRoughness: { baseColorFactor: [0.8, 0.8, 0.85, 1], roughnessFactor: 0.6 } }],
    meshes: [{ primitives: [{ attributes: attrs, indices: idxAcc, material: 0 }] }],
  };
  return { json: new TextEncoder().encode(JSON.stringify(doc)), bin };
}

/** Upload a generated glTF to the kernel; returns the new weblood mesh id. */
async function bloodLoadGeometry(g) {
  const total = await engine.loadGltfData(g.json, g.bin, null);
  if (!total) throw new Error('weblood gltf load failed');
  return total - 1;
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

function makeThree(camera) {
  const renderer = new THREE.WebGLRenderer({ canvas: threeCanvas, antialias: false });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  return { renderer, scene: new THREE.Scene(), camera };
}
function mount(which) {
  const stage = document.getElementById('stage');
  stage.innerHTML = '';
  stage.appendChild(which === 'blood' ? bloodCanvas : threeCanvas);
}

// ── assets loaded once ──────────────────────────────────────────────────────
let suzanne = null;          // { position, index } from the official JSON
let suzMeshId = -1;           // weblood mesh id for suzanne
let helmetThree = null;       // { scene, camera, renderer }
let helmetBloodMeshId = -1;

async function init() {
  engine = await Weblood.load(bloodCanvas, { wasmUrl: '../host/web/wl.wasm' });
  engine.resize(W, H, 1);
  // Suzanne geometry: official BufferGeometryLoader JSON
  const doc = await (await fetch(SUZANNE_JSON)).json();
  const d = doc.data;
  suzanne = { position: Float32Array.from(d.attributes.position.array), index: Uint16Array.from(d.index.array) };
  suzMeshId = await bloodLoadGeometry(encodeGltf(suzanne.position, null, null, suzanne.index));
  // DamagedHelmet (webgl_loader_gltf)
  engine.input[ABI.I_KEYS] = 0;
  await setupHelmet();
  await setupTerrain();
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
    mem: () => ({ blood: engine.e.memory.buffer.byteLength + (engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0), three: threeBytes(t.scene) }),
  };
}

// ═══ 2. webgl_instancing_dynamic ════════════════════════════════════════════
// Official: amount^3 instances of Suzanne (scaled 0.5), every frame a JS loop
// sets dummy.position / rotation.y / rotation.z + updateMatrix + setMatrixAt,
// root rotation.x/y from time; camera fov 60 at (amount*.9)^3 diagonal.
let dynBlood = null;
async function setupInstDyn(amount) {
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
  return { threeFrame, bloodFrame, info: () => ({ threeCalls: t.renderer.info.render.calls, threeTris: t.renderer.info.render.triangles, visible: engine.state[ABI.H_VISIBLE] }), mem: () => ({ blood: engine.e.memory.buffer.byteLength, three: threeBytes(t.scene) }) };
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
  // weblood side: same glTF through the kernel loader (textures decoded)
  const total = await engine.loadGltf(HELMET_GLTF, HELMET_BIN);
  if (!total) throw new Error('weblood helmet load failed');
  helmetBloodMeshId = total - 1;
}
async function setupHelmetScene() {
  bloodClear();
  engine.spawn(helmetBloodMeshId, 0, 0, 0, 1);
  engine.setCamera([-1.8, 0.6, 2.7], [0, 0, -0.2], [0, 1, 0], 45 * Math.PI / 180, 0.25, 20);
  return {
    threeFrame: () => helmetThree.renderer.render(helmetThree.scene, helmetThree.camera),
    bloodFrame: () => { engine.render(); },
    info: () => ({ threeCalls: helmetThree.renderer.info.render.calls, threeTris: helmetThree.renderer.info.render.triangles, visible: engine.state[ABI.H_VISIBLE] }),
    mem: () => ({ blood: engine.e.memory.buffer.byteLength + (engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0), three: threeBytes(helmetThree.scene) }),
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
  terrainBloodMeshId = await bloodLoadGeometry(encodeGltf(pos, null, uv, idx16));
  const matId = engine.geo[ABI.G_MESH_TBL + terrainBloodMeshId * ABI.MESH_HDR + ABI.MESH_MAT] | 0;
  const slot = await engine.addTexture(canvasScaled.toDataURL('image/png'));
  engine.setMaterialTex(matId, slot);
}
async function setupTerrainScene() {
  bloodClear();
  engine.spawn(terrainBloodMeshId, 0, 0, 0, 1);
  engine.setCamera([100, 800, -800], [-100, 810, -800], [0, 1, 0], 60 * Math.PI / 180, 1, 10000);
  return {
    threeFrame: () => terrainThree.renderer.render(terrainThree.scene, terrainThree.camera),
    bloodFrame: () => { engine.render(); },
    info: () => ({ threeCalls: terrainThree.renderer.info.render.calls, threeTris: terrainThree.renderer.info.render.triangles, visible: engine.state[ABI.H_VISIBLE] }),
    mem: () => ({ blood: engine.e.memory.buffer.byteLength + (engine.glMem ? engine.glMem.mesh + engine.glMem.tex : 0), three: threeBytes(terrainThree.scene) }),
  };
}

// ── scenario table + runner ─────────────────────────────────────────────────
const scenarios = [
  { id: 'instancing_performance_1000', group: 'instperf', label: 'webgl_instancing_performance — 1 000 instances (static)', setup: () => setupInstPerf(1000) },
  { id: 'instancing_performance_4000', group: 'instperf', label: 'webgl_instancing_performance — 4 000 instances (static)', setup: () => setupInstPerf(4000) },
  { id: 'instancing_dynamic_1000',     group: 'instdyn',  label: 'webgl_instancing_dynamic — 1 000 instances (JS matrix update / frame)', setup: () => setupInstDyn(10) },
  { id: 'loader_gltf_helmet',          group: 'gltf',     label: 'webgl_loader_gltf — DamagedHelmet (render only)', setup: () => setupHelmetScene() },
  { id: 'geometry_terrain_256',        group: 'terrain',  label: 'webgl_geometry_terrain — 256×256 terrain (render only)', setup: () => setupTerrainScene() },
];

async function runScenario(s) {
  status(`running ${s.id}…`);
  const frames = await s.setup();
  mount('blood');
  await tick();
  const bloodMs = await bench(frames.bloodFrame);
  mount('three');
  await tick();
  const threeMs = await bench(frames.threeFrame);
  const ratio = threeMs / bloodMs;
  results = results.filter(r => r.id !== s.id);
  results.push({ id: s.id, group: s.group, label: s.label, bloodMs, threeMs, ratio, info: frames.info ? frames.info() : null, mem: frames.mem ? frames.mem() : null });
  render();
}
async function runAll() { for (const s of scenarios) await runScenario(s); status('done'); }

// ── UI ──────────────────────────────────────────────────────────────────────
function status(t) { document.getElementById('status').textContent = t; }
function render() {
  const order = { instperf: 0, instdyn: 1, gltf: 2, terrain: 3 };
  const sorted = [...results].sort((a, b) => (order[a.group] - order[b.group]) || a.id.localeCompare(b.id));
  let html = '<tr><th class="l">scenario (official three.js example)</th><th>weblood ms</th><th>three.js ms</th><th>speedup</th><th>weblood RAM</th><th>three.js data</th></tr>';
  for (const r of sorted) {
    const mb = (b) => (b / 1048576).toFixed(2) + ' MB';
    html += `<tr><td class="l">${r.label}</td><td>${r.bloodMs.toFixed(4)}</td><td>${r.threeMs.toFixed(4)}</td>` +
      `<td class="${r.ratio >= 1 ? 'ok' : 'bad'}">${r.ratio.toFixed(2)}×</td>` +
      `<td>${r.mem ? mb(r.mem.blood) : '—'}</td><td>${r.mem ? mb(r.mem.three) : '—'}</td></tr>`;
  }
  document.getElementById('results').innerHTML = html;
  const gate = sorted.length === scenarios.length && sorted.every(r => r.ratio >= 1.0);
  document.getElementById('gate').innerHTML = sorted.length === scenarios.length
    ? `<span class="${gate ? 'ok' : 'bad'}">gate (weblood ≥ three.js on every official example): ${gate ? 'PASS' : 'FAIL'}</span>`
    : '<span class="dim">gate: run all scenarios</span>';
  document.getElementById('json').value = JSON.stringify(sorted.map(r => ({
    id: r.id, bloodMs: +r.bloodMs.toFixed(4), threeMs: +r.threeMs.toFixed(4), speedup: +r.ratio.toFixed(2),
    webloodRamMB: r.mem ? +(r.mem.blood / 1048576).toFixed(2) : null, threeDataMB: r.mem ? +(r.mem.three / 1048576).toFixed(2) : null,
  })), null, 1);
  window.__exResults = results;
}

document.getElementById('run').onclick = runAll;
document.getElementById('run-instperf').onclick = () => (async () => { for (const s of scenarios.filter(x => x.group === 'instperf')) await runScenario(s); status('done'); })();
document.getElementById('run-instdyn').onclick = () => (async () => { for (const s of scenarios.filter(x => x.group === 'instdyn')) await runScenario(s); status('done'); })();
document.getElementById('run-gltf').onclick = () => runScenario(scenarios.find(s => s.group === 'gltf'));
document.getElementById('run-terrain').onclick = () => runScenario(scenarios.find(s => s.group === 'terrain'));

init().then(() => { status('ready — run all scenarios'); window.__exEngine = engine; window.__exReady = true; })
  .catch(e => { status('init error: ' + (e && e.stack || e)); window.__exErr = String(e && e.stack || e); });
