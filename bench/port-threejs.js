// Bake page: builds official three.js r160 example geometry (webgl_geometries,
// webgl_geometry_terrain, webgl_geometry_extrude_shapes, suzanne) and saves
// glTF (json+bin) + textures into examples/0X-*/ via the local save server.
import * as THREE from 'three';
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';

const SAVE = 'http://127.0.0.1:8140/save?path=';
const GH = 'https://raw.githubusercontent.com/mrdoob/three.js/r160/examples/models/';
const GT = 'https://raw.githubusercontent.com/mrdoob/three.js/r160/examples/textures/';
const log = [];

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
    meshes.push({ primitives: [{ attributes: attrs, indices: push(idx, 'SCALAR', 5123, idx.length), material: 0 }] });
  }
  const bin = new Uint8Array(off); let p = 0;
  for (const part of parts) { bin.set(part, p); p += part.byteLength; }
  const doc = {
    asset: { version: '2.0', generator: 'weblood bake (three.js r160 geometry)' },
    buffers: [{ byteLength: off }], bufferViews: bvs, accessors: accs,
    materials: [{ pbrMetallicRoughness: { baseColorFactor: [0.85, 0.85, 0.9, 1], roughnessFactor: 0.55 } }],
    meshes,
  };
  return { json: new TextEncoder().encode(JSON.stringify(doc)), bin };
}
async function save(path, data) {
  const r = await fetch(SAVE + path, { method: 'POST', body: data });
  log.push(path + ' ← ' + (await r.text()));
}
async function saveMesh(dir, geoms, meta) {
  const g = encodeGltfMany(geoms);
  await save(dir + '/model.gltf', g.json);
  await save(dir + '/model.bin', g.bin);
  if (meta) await save(dir + '/meta.json', JSON.stringify(meta));
  log.push(dir + ': ' + g.bin.length + ' B bin');
}
function mergeGeos(list, offsets) {
  let vc = 0, ic = 0;
  for (const g of list) { vc += g.position.length / 3; ic += g.index ? g.index.length : g.position.length / 3; }
  const P = new Float32Array(vc * 3), N = new Float32Array(vc * 3), U = new Float32Array(vc * 2), I = new Uint16Array(ic);
  let vo = 0, io = 0, vo0 = 0;
  for (const g of list) {
    const n = g.position.length / 3;
    const o = offsets ? offsets[vo0++] : [0, 0, 0];
    for (let k = 0; k < n * 3; k += 3) { P[(vo * 3) + k] = g.position[k] + o[0]; P[(vo * 3) + k + 1] = g.position[k + 1] + o[1]; P[(vo * 3) + k + 2] = g.position[k + 2] + o[2]; }
    N.set(g.normal, vo * 3); U.set(g.uv, vo * 2);
    if (g.index) { for (let k = 0; k < g.index.length; k++) I[io + k] = g.index[k] + vo; io += g.index.length; }
    else { for (let k = 0; k < n; k++) I[io + k] = vo + k; io += n; }
    vo += n;
  }
  return { position: P, normal: N, uv: U, index: I };
}
function geoPayload(geo) {
  return { position: geo.attributes.position.array, normal: geo.attributes.normal ? geo.attributes.normal.array : null,
           uv: geo.attributes.uv ? geo.attributes.uv.array : null, index: geo.index ? geo.index.array : null };
}

async function bakeGeometries() {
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
  const blob = await (await fetch(GT + 'uv_grid_opengl.jpg')).blob();
  await save('examples/06-geometries/uv_grid.jpg', blob);
  // kernel material table holds 8 — merge the 12 primitives into one mesh (visuals identical)
  const merged = mergeGeos(defs.map(d => geoPayload(d[0])), defs.map(d => d[1]));
  await saveMesh('examples/06-geometries', [merged], null);
}

async function bakeExtrude() {
  const closedSpline = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-60, -100, 60), new THREE.Vector3(-60, 20, 60), new THREE.Vector3(-60, 120, 60),
    new THREE.Vector3(60, 20, -60), new THREE.Vector3(60, -100, -60)]);
  closedSpline.curveType = 'catmullrom'; closedSpline.closed = true;
  const pts1 = [], count = 3;
  for (let i = 0; i < count; i++) { const l = 20; const a = 2 * i / count * Math.PI; pts1.push(new THREE.Vector2(Math.cos(a) * l, Math.sin(a) * l)); }
  const shape1 = new THREE.Shape(pts1);
  const geometry1 = new THREE.ExtrudeGeometry(shape1, { steps: 100, bevelEnabled: false, extrudePath: closedSpline });
  const rnd = (() => { let s = 12345; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  const randomPoints = [];
  for (let i = 0; i < 10; i++) randomPoints.push(new THREE.Vector3((i - 4.5) * 50, rnd() * 100 - 50, rnd() * 100 - 50));
  const randomSpline = new THREE.CatmullRomCurve3(randomPoints);
  const pts2 = [], numPts = 5;
  for (let i = 0; i < numPts * 2; i++) { const l = i % 2 == 1 ? 10 : 20; const a = i / numPts * Math.PI; pts2.push(new THREE.Vector2(Math.cos(a) * l, Math.sin(a) * l)); }
  const shape2 = new THREE.Shape(pts2);
  const geometry2 = new THREE.ExtrudeGeometry(shape2, { steps: 200, bevelEnabled: false, extrudePath: randomSpline });
  const geometry3 = new THREE.ExtrudeGeometry(shape2, { depth: 20, steps: 1, bevelEnabled: true, bevelThickness: 2, bevelSize: 4, bevelSegments: 1 });
  await saveMesh('examples/09-extrude-shapes', [geometry1, geometry2, geometry3].map(geoPayload),
    { positions: [[0, 0, 0], [0, 0, 0], [50, 100, 50]], tints: [[0.69, 0, 0], [1, 0.5, 0], [1, 0.5, 0]] });
}

async function bakeSuzanne() {
  const doc = await (await fetch(GH + 'json/suzanne_buffergeometry.json')).json();
  const d = doc.data;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(d.attributes.position.array), 3));
  geometry.setIndex(new THREE.BufferAttribute(Uint16Array.from(d.index.array), 1));
  geometry.computeVertexNormals();
  await saveMesh('examples/08-instanced-suzanne', [geoPayload(geometry)], null);
}

async function bakeTerrain() {
  const worldWidth = 256, worldDepth = 256;
  let seed = Math.PI / 4;
  const rand = () => { const x = Math.sin(seed++) * 10000; return x - Math.floor(x); };
  const size = worldWidth * worldDepth, data = new Uint8Array(size);
  const perlin = new ImprovedNoise(), z = rand() * 100; let quality = 1;
  for (let j = 0; j < 4; j++) { for (let i = 0; i < size; i++) { const x = i % worldWidth, y = ~~(i / worldWidth); data[i] += Math.abs(perlin.noise(x / quality, y / quality, z) * quality * 1.75); } quality *= 5; }
  const geometry = new THREE.PlaneGeometry(7500, 7500, worldWidth - 1, worldDepth - 1);
  geometry.rotateX(-Math.PI / 2);
  const vertices = geometry.attributes.position.array;
  for (let i = 0, j = 0, l = vertices.length; i < l; i++, j += 3) vertices[j + 1] = data[i] * 10;
  // texture (official generateTexture)
  const vector3 = new THREE.Vector3(0, 0, 0); const sun = new THREE.Vector3(1, 1, 1).normalize();
  const cv = document.createElement('canvas'); cv.width = worldWidth; cv.height = worldDepth;
  const ctx = cv.getContext('2d'); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, worldWidth, worldDepth);
  const image = ctx.getImageData(0, 0, worldWidth, worldDepth), im = image.data;
  for (let i = 0, j = 0, l = im.length; i < l; i += 4, j++) {
    vector3.x = data[j - 2] - data[j + 2]; vector3.y = 2; vector3.z = data[j - worldWidth * 2] - data[j + worldWidth * 2];
    vector3.normalize(); const shade = vector3.dot(sun);
    im[i] = (96 + shade * 128) * (0.5 + data[j] * 0.007);
    im[i + 1] = (32 + shade * 96) * (0.5 + data[j] * 0.007);
    im[i + 2] = (shade * 96) * (0.5 + data[j] * 0.007);
  }
  ctx.putImageData(image, 0, 0);
  const cv2 = document.createElement('canvas'); cv2.width = worldWidth * 4; cv2.height = worldDepth * 4;
  const c2 = cv2.getContext('2d'); c2.scale(4, 4); c2.drawImage(cv, 0, 0);
  const blob = await new Promise(res => cv2.toBlob(res, 'image/png'));
  await save('examples/07-terrain/terrain.png', blob);
  await saveMesh('examples/07-terrain', [geoPayload(geometry)], null);
}

try {
  await bakeGeometries(); log.push('ok geometries');
  await bakeExtrude(); log.push('ok extrude');
  await bakeSuzanne(); log.push('ok suzanne');
  await bakeTerrain(); log.push('ok terrain');
  window.__portLog = log; window.__portDone = true;
} catch (e) {
  window.__portErr = String(e && e.stack || e); window.__portLog = log; window.__portDone = true;
}
