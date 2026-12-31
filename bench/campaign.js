// Benchmark campaign harness — runs the same test definitions on weblood (engine=blood)
// and on three.js r160 (engine=three) in a fresh tab, 1280x720 DPR=1, verbose JSON in window.__campaign.
import * as THREE from 'three';
import * as G from '../host/web/wl_geo.js';
import { Weblood } from '../host/web/wl.js';

const W = 1280, H = 720, DPR = 1;
const Q = new URLSearchParams(location.search);
const ENGINE = Q.get('engine') || 'blood';
const OUT = (window.__campaign = {
  meta: { engine: ENGINE, ua: navigator.userAgent, viewport: [W, H], dpr: DPR, date: new Date().toISOString() },
  startup: {}, memory: {}, tests: {}, soak: {}, done: false, error: null,
});
const logEl = document.getElementById('log');
const log = (s) => { logEl.textContent = s; OUT.meta.progress = s; };
const stats = (a) => {
  const s = Array.from(a).sort((x, y) => x - y), n = s.length;
  const med = s[Math.floor(n / 2)];
  return { med: +med.toFixed(3), p95: +s[Math.max(0, Math.floor(n * 0.95) - 1)].toFixed(3), mean: +(s.reduce((x, y) => x + y, 0) / n).toFixed(3), fps: +(1000 / med).toFixed(1) };
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function gzipLen(buf) {
  try { const cs = new CompressionStream('gzip'); const ab = await new Response(new Blob([buf]).stream().pipeThrough(cs)).arrayBuffer(); return ab.byteLength; } catch (e) { return null; }
}

const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
document.body.appendChild(canvas);
let eng = null, renderer = null, scene = null, camera = null, IS_BLOOD = ENGINE === 'blood', gl = null, WeBloodCls = null;
const tModStart = performance.now();

function measure(renderFn, opts = {}) {
  const warm = opts.warm ?? 30, frames = opts.frames ?? 90;
  for (let i = 0; i < warm; i++) renderFn(i, true);
  const cpu = [], sync = [];
  for (let i = 0; i < frames; i++) {
    const t0 = performance.now(); renderFn(i, false); const t1 = performance.now();
    if (gl) gl.finish();
    const t2 = performance.now();
    cpu.push(t1 - t0); sync.push(t2 - t0);
  }
  const st = { cpu: stats(cpu), sync: stats(sync) };
  if (IS_BLOOD) { try { st.render = eng.info().render; } catch (e) {} }
  else { st.render = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }; }
  return st;
}
function memNow() {
  const o = {};
  try { if (performance.memory) o.heapMB = +(performance.memory.usedJSHeapSize / 1048576).toFixed(2); } catch (e) {}
  try { const ext = gl.getExtension('GMAN_webgl_memory'); if (ext) { const i = ext.getMemoryInfo(); o.webglTotalMB = +(i.memory.total / 1048576).toFixed(2); o.webglTexMB = +(i.memory.texture / 1048576).toFixed(2); o.webglBufMB = +(i.memory.buffer / 1048576).toFixed(2); o.webglRes = i.resources; } } catch (e) {}
  if (IS_BLOOD) { try { const m = eng.memBytes(); o.memTotalMB = +(m.total / 1048576).toFixed(2); o.memResidentMB = +(m.resident / 1048576).toFixed(2); } catch (e) {} }
  return o;
}

// ── init ────────────────────────────────────────────────────────────────────
async function init() {
  const tInit0 = performance.now();
  if (IS_BLOOD) {
    eng = await Weblood.load(canvas, { wasmUrl: '../host/web/wl.wasm' });
    eng.resize(W, H, 1);
    eng.setClear(0.05, 0.06, 0.08);
    eng.setCamera([0, 3, 8], [0, 1.2, 0], [0, 1, 0], (60 * Math.PI) / 180, 0.1, 2000);
    eng.setToneMapping(true, 1.0, 'aces');
    eng.setSun(3, 5, 2, 2.5, 2.5, 2.5);
    eng.setEnv([0.35, 0.4, 0.5], [0.15, 0.15, 0.16]);
    gl = eng.gl;
    OUT.startup.loadMs = +(performance.now() - tInit0).toFixed(1);
    OUT.startup.breakdown = eng.loadTiming || null;
  } else {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    renderer.setPixelRatio(1); renderer.setSize(W, H, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1;
    scene = new THREE.Scene(); scene.background = new THREE.Color(0x0d0f12);
    camera = new THREE.PerspectiveCamera(60, W / H, 0.1, 2000); camera.position.set(0, 3, 8); camera.lookAt(0, 1.2, 0);
    const sun = new THREE.DirectionalLight(0xffffff, 2.5); sun.position.set(3, 5, 2); scene.add(sun);
    scene.add(new THREE.HemisphereLight(0xbfd4ff, 0x404040, 0.8));
    gl = renderer.getContext();
    OUT.startup.loadMs = +(performance.now() - tInit0).toFixed(1);
  }
  try { const dbg = gl.getExtension('WEBGL_debug_renderer_info'); OUT.meta.gpu = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); } catch (e) {}
  OUT.meta.glVersion = gl.getParameter(gl.VERSION);
  // bundle sizes
  try {
    const files = IS_BLOOD ? ['../host/web/wl.js', '../host/web/wl.wasm'] : ['https://unpkg.com/three@0.160.0/build/three.module.js'];
    const bundle = {};
    for (const f of files) { const r = await fetch(f); const b = await r.arrayBuffer(); bundle[f.split('/').pop()] = { bytes: b.byteLength, gzip: await gzipLen(b) }; }
    OUT.startup.bundle = bundle;
  } catch (e) { OUT.startup.bundleError = String(e); }
  // first frame (cold)
  const t0 = performance.now();
  if (IS_BLOOD) eng.render(); else renderer.render(scene, camera);
  OUT.startup.firstFrameMs = +(performance.now() - t0).toFixed(2);
  OUT.startup.totalToFirstFrameMs = +(performance.now() - tModStart).toFixed(1);
  await sleep(50);
  OUT.memory.afterInit = memNow();
}

// GPU time via EXT_disjoint_timer_query_webgl2 (async, frame-lagged poll; median of n)
async function gpuTimed(renderFn, n = 20) {
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  if (!ext) return { available: false };
  const ms = [];
  for (let i = 0; i < n; i++) {
    const q = gl.createQuery();
    gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
    renderFn(i);
    gl.endQuery(ext.TIME_ELAPSED_EXT);
    let guard = 0;
    while (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE) && guard++ < 60) await sleep(2);
    if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) {
      const ns = gl.getQueryParameter(q, gl.QUERY_RESULT);
      if (ns > 0) ms.push(ns / 1e6);
    }
    gl.deleteQuery(q);
  }
  if (!ms.length) return { available: false };
  return { available: true, frames: ms.length, medianMs: +stats(ms).med.toFixed(3), p95Ms: +stats(ms).p95.toFixed(3), meanMs: +stats(ms).mean.toFixed(3) };
}
// real rAF fps over a window (vsync-capped in headless; secondary metric)
function rafFps(renderFn, ms = 3000) {
  return new Promise((res) => {
    let n = 0; const t0 = performance.now();
    const loop = () => { renderFn(); n++; if (performance.now() - t0 < ms) requestAnimationFrame(loop); else res({ frames: n, seconds: +((performance.now() - t0) / 1000).toFixed(2), fps: +(n / ((performance.now() - t0) / 1000)).toFixed(1) }); };
    requestAnimationFrame(loop);
  });
}

// ── scene builders ──────────────────────────────────────────────────────────
function boxColor(i) { const c = new THREE.Color(); c.setHSL((i * 0.618) % 1, 0.55, 0.55); return c; }
function bloodGridBoxes(N) {
  const mesh = eng.addGeometry(G.box(1, 1, 1), { color: [0.55, 0.65, 0.9], kind: 'standard', metalness: 0.1, roughness: 0.6 });
  const ents = [], side = Math.ceil(Math.cbrt(N));
  for (let i = 0; i < N; i++) {
    const x = (i % side) - side / 2, y = Math.floor(i / side) % side, z = Math.floor(i / (side * side)) - side / 2;
    ents.push(eng.spawn(mesh, x * 1.2, y * 1.2, z * 1.2 - 3, 0.7));
  }
  return ents;
}
function threeGridBoxes(N) {
  const geo = new THREE.BoxGeometry(0.7, 0.7, 0.7);
  const mat = new THREE.MeshStandardMaterial({ color: 0x8ca6e6, metalness: 0.1, roughness: 0.6 });
  const group = new THREE.Group(); const side = Math.ceil(Math.cbrt(N));
  for (let i = 0; i < N; i++) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(((i % side) - side / 2) * 1.2, (Math.floor(i / side) % side) * 1.2, (Math.floor(i / (side * side)) - side / 2) * 1.2 - 3);
    group.add(m);
  }
  scene.add(group);
  return { objs: group.children, dispose: () => { scene.remove(group); geo.dispose(); mat.dispose(); } };
}

// test: N separate meshes, each rotating (JS loop + render)
function testDrawcalls(N) {
  if (IS_BLOOD) {
    const ents = bloodGridBoxes(N);
    const q = [0, 0, 0, 1];
    const r = measure((i) => { const a = (i || 0) * 0.02; for (const e of ents) { q[1] = Math.sin(a / 2); q[3] = Math.cos(a / 2); eng.setQuat(e, q[0], q[1], q[2], q[3]); } eng.render(); });
    for (const e of ents) eng.setScale(e, 0);
    return r;
  }
  const { objs, dispose } = threeGridBoxes(N);
  const r = measure((i) => { const a = (i || 0) * 0.02; for (const o of objs) o.rotation.y = a; renderer.render(scene, camera); });
  dispose(); return r;
}

// test: instanced cubes static (three InstancedMesh; blood = N entities sharing 1 mesh)
function testInstancedStatic(N) {
  if (IS_BLOOD) {
    const mesh = eng.addGeometry(G.box(1, 1, 1), { color: [0.8, 0.55, 0.3], kind: 'standard', metalness: 0.1, roughness: 0.6 });
    const ents = [], side = Math.ceil(Math.cbrt(N));
    for (let i = 0; i < N; i++) ents.push(eng.spawn(mesh, ((i % side) - side / 2) * 1.2, (Math.floor(i / side) % side) * 1.2, (Math.floor(i / (side * side)) - side / 2) * 1.2 - 3, 0.7));
    const r = measure(() => eng.render());
    for (const e of ents) eng.setScale(e, 0);
    return r;
  }
  const geo = new THREE.BoxGeometry(0.7, 0.7, 0.7);
  const mat = new THREE.MeshStandardMaterial({ color: 0xcc8c4d, metalness: 0.1, roughness: 0.6 });
  const mesh = new THREE.InstancedMesh(geo, mat, N);
  const dummy = new THREE.Object3D(); const side = Math.ceil(Math.cbrt(N));
  for (let i = 0; i < N; i++) { dummy.position.set(((i % side) - side / 2) * 1.2, (Math.floor(i / side) % side) * 1.2, (Math.floor(i / (side * side)) - side / 2) * 1.2 - 3); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); }
  mesh.instanceMatrix.needsUpdate = true; scene.add(mesh);
  const r = measure(() => renderer.render(scene, camera));
  scene.remove(mesh); geo.dispose(); mat.dispose(); mesh.dispose && mesh.dispose();
  return r;
}

// test: dynamic instancing — rewrite N transforms every frame
function testInstancedDynamic(N) {
  if (IS_BLOOD) {
    const mesh = eng.addGeometry(G.box(1, 1, 1), { color: [0.4, 0.8, 0.5], kind: 'standard', metalness: 0.1, roughness: 0.6 });
    const ents = [], side = Math.ceil(Math.cbrt(N));
    for (let i = 0; i < N; i++) ents.push(eng.spawn(mesh, ((i % side) - side / 2) * 1.2, 0, ((i % side) - side / 2) * 1.2 - 3, 0.6));
    let simMs = 0;
    const r = measure((i) => { const t0 = performance.now(); const a = (i || 0) * 0.02; for (let k = 0; k < ents.length; k++) eng.setPos(ents[k], ((k % side) - side / 2) * 1.2, Math.sin(a + k) * 1.5, ((k % side) - side / 2) * 1.2 - 3); simMs = performance.now() - t0; eng.render(); });
    for (const e of ents) eng.setScale(e, 0);
    return { ...r, simMs: +simMs.toFixed(3), uploadMiBPerFrame: +(N * 12 / 1048576).toFixed(4) };
  }
  const geo = new THREE.BoxGeometry(0.6, 0.6, 0.6);
  const mat = new THREE.MeshStandardMaterial({ color: 0x66cc80, metalness: 0.1, roughness: 0.6 });
  const mesh = new THREE.InstancedMesh(geo, mat, N);
  const dummy = new THREE.Object3D(); const side = Math.ceil(Math.cbrt(N)); let simMs = 0;
  scene.add(mesh);
  const r = measure((i) => {
    const t0 = performance.now(); const a = (i || 0) * 0.02;
    for (let k = 0; k < N; k++) { dummy.position.set(((k % side) - side / 2) * 1.2, Math.sin(a + k) * 1.5, ((k % side) - side / 2) * 1.2 - 3); dummy.updateMatrix(); mesh.setMatrixAt(k, dummy.matrix); }
    mesh.instanceMatrix.needsUpdate = true; simMs = performance.now() - t0;
    renderer.render(scene, camera);
  });
  scene.remove(mesh); geo.dispose(); mat.dispose(); mesh.dispose && mesh.dispose();
  return { ...r, simMs: +simMs.toFixed(3), uploadMiBPerFrame: +(N * 64 / 1048576).toFixed(4) };
}

// test: N point lights on one lit sphere
function testLights(N) {
  if (IS_BLOOD) {
    const mid = eng.addGeometry(G.sphere(1.2, 32, 16), { color: [0.8, 0.8, 0.8], kind: 'standard', metalness: 0.2, roughness: 0.5 });
    const e = eng.spawn(mid, 0, 1.2, 0, 1);
    const pts = Array.from({ length: N }, (_, i) => ({ pos: [Math.cos(i) * 3, 2 + (i % 3), Math.sin(i) * 3], color: [1, 0.9, 0.8], intensity: 4, range: 12 }));
    eng.setLights({ points: pts });
    const r = measure(() => eng.render());
    const applied = Math.min(N, 256);
    eng.setLights({ points: [] }); eng.setScale(e, 0);
    return { ...r, requested: N, applied, appliedNote: 'host caps point lights at 4' };
  }
  const geo = new THREE.SphereGeometry(1.2, 32, 16);
  const mat = new THREE.MeshStandardMaterial({ color: 0xcccccc, metalness: 0.2, roughness: 0.5 });
  const m = new THREE.Mesh(geo, mat); m.position.set(0, 1.2, 0); scene.add(m);
  const ls = [];
  for (let i = 0; i < N; i++) { const l = new THREE.PointLight(0xffe6cc, 4, 12); l.position.set(Math.cos(i) * 3, 2 + (i % 3), Math.sin(i) * 3); scene.add(l); ls.push(l); }
  const r = measure(() => renderer.render(scene, camera));
  for (const l of ls) scene.remove(l); scene.remove(m); geo.dispose(); mat.dispose();
  return { ...r, requested: N, applied: N };
}

// bulk dynamic instancing via setBatchEuler (host composes YXZ quaternion in one pass)
function testBatchEulerN(N) {
  const gid = eng.addGeometry(G.box(1, 1, 1), { color: [0.4, 0.8, 0.5], kind: 'standard', metalness: 0.1, roughness: 0.6 });
  const bi = eng.spawnBatch(gid, N);
  const x = new Float32Array(N), y = new Float32Array(N), z = new Float32Array(N), rx = new Float32Array(N), ry = new Float32Array(N), rz = new Float32Array(N);
  const cr = new Float32Array(N).fill(1), cg = new Float32Array(N).fill(1), cb = new Float32Array(N).fill(1);
  const side = Math.ceil(Math.cbrt(N));
  for (let k = 0; k < N; k++) { x[k] = ((k % side) - side / 2) * 1.2; y[k] = (Math.floor(k / side) % side) * 1.2; z[k] = (Math.floor(k / (side * side)) - side / 2) * 1.2 - 3; }
  let simMs = 0;
  const r = measure((i) => {
    const t0 = performance.now(); const a = (i || 0) * 0.02;
    for (let k = 0; k < N; k++) ry[k] = a + k * 0.001;
    simMs = performance.now() - t0;
    eng.setBatchEulerConst(bi, x, y, z, rx, ry, rz, 0.6, 0.6, 0.6, 1, 1, 1, N);
    eng.render();
  });
  return { ...r, simMs: +simMs.toFixed(3), uploadMiBPerFrame: +(N * 48 / 1048576).toFixed(3) };
}

// bulk dynamic instancing via host batch API (spawnBatch + setBatchTransforms)
function testBatchDynamic(N) {
  const gid = eng.addGeometry(G.box(1, 1, 1), { color: [0.4, 0.8, 0.5], kind: 'standard', metalness: 0.1, roughness: 0.6 });
  const bi = eng.spawnBatch(gid, N);
  const data = new Float32Array(N * 13); const side = Math.ceil(Math.cbrt(N)); let simMs = 0;
  const r = measure((i) => {
    const t0 = performance.now(); const a = (i || 0) * 0.02;
    for (let k = 0; k < N; k++) { const o = k * 13; data[o] = ((k % side) - side / 2) * 1.2 + Math.sin(a + k) * 0.3; data[o + 1] = (Math.floor(k / side) % side) * 1.2 + Math.sin(a + k) * 0.3; data[o + 2] = (Math.floor(k / (side * side)) - side / 2) * 1.2 - 3; data[o + 3] = 0; data[o + 4] = Math.sin(a / 2); data[o + 5] = 0; data[o + 6] = Math.cos(a / 2); data[o + 7] = 0.6; data[o + 8] = 0.6; data[o + 9] = 0.6; data[o + 10] = 1; data[o + 11] = 1; data[o + 12] = 1; }
    simMs = performance.now() - t0;
    eng.setBatchTransforms(bi, data, N);
    eng.render();
  });
  const st = eng.state, ids = eng._batches[bi];
  const e0 = 32 + (ids[0] - 1) * 20;
  const dbg = { id0: ids[0], idLast: ids[N - 1], ents: ids.length > 8 ? [Array.from(ids.slice(0, 6))] : null, pos0: [st[e0], st[e0 + 1], st[e0 + 2], st[e0 + 10]], flags0: [st[81952 + ids[0] - 1], st[327712 + ids[0] - 1]], denseN: st[17], active: st[11], visible: st[12], dirty: [st[18], st[19]], calls: r.render.calls };
  return { ...r, simMs: +simMs.toFixed(3), uploadMiBPerFrame: +(N * 13 * 4 / 1048576).toFixed(3), dbg };
}

// texture upload throughput (512x512 RGBA canvas, 1 MiB) — 40 uploads
function testTextureUpload() {
  const c = document.createElement('canvas'); c.width = c.height = 512; const cx = c.getContext('2d'); cx.fillStyle = '#4a7'; cx.fillRect(0, 0, 512, 512);
  const times = [];
  if (IS_BLOOD) {
    for (let i = 0; i < 40; i++) { const t0 = performance.now(); eng.addTextureCanvas(c); times.push(performance.now() - t0); }
  } else {
    const geo = new THREE.PlaneGeometry(2, 2); const tex = new THREE.CanvasTexture(c);
    const mat = new THREE.MeshBasicMaterial({ map: tex }); const m = new THREE.Mesh(geo, mat); m.position.set(0, 1, 0); scene.add(m);
    renderer.render(scene, camera);
    for (let i = 0; i < 40; i++) { const t0 = performance.now(); tex.needsUpdate = true; renderer.render(scene, camera); times.push(performance.now() - t0); }
    scene.remove(m); geo.dispose(); mat.dispose(); tex.dispose();
  }
  return { ...stats(times), sizeMiB: +(512 * 512 * 4 / 1048576).toFixed(2), uploads: times.length };
}
// picking: 50 rays against N mesh boxes
function testPick(N) {
  const times = [];
  if (IS_BLOOD) {
    const gid = eng.addGeometry(G.box(1, 1, 1), { color: [0.6, 0.6, 0.6], kind: 'standard' });
    const side = Math.ceil(Math.cbrt(N));
    for (let i = 0; i < N; i++) eng.spawn(gid, ((i % side) - side / 2) * 1.2, (Math.floor(i / side) % side) * 1.2, (Math.floor(i / (side * side)) - side / 2) * 1.2 - 3, 0.7);
    eng.render();
    for (let i = 0; i < 50; i++) { const t0 = performance.now(); eng.pick(640 + (i % 20), 360 + (i % 7)); times.push(performance.now() - t0); }
  } else {
    const geo = new THREE.BoxGeometry(0.7, 0.7, 0.7); const mat = new THREE.MeshStandardMaterial({ color: 0x999999 });
    const objs = []; const side = Math.ceil(Math.cbrt(N)); const grp = new THREE.Group();
    for (let i = 0; i < N; i++) { const m = new THREE.Mesh(geo, mat); m.position.set(((i % side) - side / 2) * 1.2, (Math.floor(i / side) % side) * 1.2, (Math.floor(i / (side * side)) - side / 2) * 1.2 - 3); grp.add(m); objs.push(m); }
    scene.add(grp); camera.updateMatrixWorld(); renderer.render(scene, camera);
    const rc = new THREE.Raycaster();
    for (let i = 0; i < 50; i++) { const t0 = performance.now(); rc.setFromCamera({ x: ((640 + (i % 20)) / W) * 2 - 1, y: -(((360 + (i % 7)) / H) * 2 - 1) }, camera); rc.intersectObjects(objs, false); times.push(performance.now() - t0); }
    scene.remove(grp); geo.dispose(); mat.dispose();
  }
  return { ...stats(times), n: N, picks: times.length };
}

// soak: create/dispose churn
async function testSoak() {
  const samples = [];
  if (IS_BLOOD) {
    // (a) arena growth: 24 geometries + textures + entities, no free API in host (grow-only arenas)
    for (let i = 0; i < 24; i++) {
      const c = document.createElement('canvas'); c.width = c.height = 128; const cx = c.getContext('2d'); cx.fillStyle = `hsl(${i * 15},60%,50%)`; cx.fillRect(0, 0, 128, 128);
      const tslot = eng.addTextureCanvas(c);
      const gid = eng.addGeometry(G.box(1, 1, 1, 4, 4, 4), { color: [0.6, 0.5, 0.4], kind: 'standard', texSlot: tslot, metalness: 0.1, roughness: 0.7 });
      const e = eng.spawn(gid, (i % 5) - 2, 0.5, -3 - (i % 3), 0.5);
      eng.render();
      eng.despawn(e); eng.freeGeometry(gid); eng.freeTexture(tslot);   // LIFO rewind (free APIs)
      if (i % 6 === 5) { await sleep(0); samples.push({ i, ...memNow() }); }
    }
    // (b) full engine dispose/recreate loop: checks GL resources are released
    const re = [];
    for (let k = 0; k < 4; k++) {
      const c2 = document.createElement('canvas'); c2.width = W; c2.height = H; document.body.appendChild(c2);
      const e2 = await Weblood.load(c2, { wasmUrl: '../host/web/wl.wasm' });
      e2.resize(W, H, 1); const gid = e2.addGeometry(G.box(1, 1, 1), { color: [0.5, 0.6, 0.7], kind: 'standard' });
      e2.setCamera([0, 2, 5], [0, 0, 0], [0, 1, 0], 1.0, 0.1, 100); e2.spawn(gid, 0, 0, 0, 1); e2.render(); e2.render();
      e2.dispose(); c2.remove();
      re.push({ k, ...memNow() });
      await sleep(30);
    }
    return { arenaGrowth: samples, reloadLoop: re };
  }
  const tex = document.createElement('canvas'); tex.width = tex.height = 128; tex.getContext('2d').fillRect(0, 0, 128, 128);
  for (let i = 0; i < 40; i++) {
    const c = document.createElement('canvas'); c.width = c.height = 128; const cx = c.getContext('2d'); cx.fillStyle = `hsl(${i * 9},60%,50%)`; cx.fillRect(0, 0, 128, 128);
    const g = new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
    const t = new THREE.CanvasTexture(c);
    const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.7 });
    const mesh = new THREE.Mesh(g, m); mesh.position.set((i % 5) - 2, 0.5, -3 - (i % 3)); scene.add(mesh);
    renderer.render(scene, camera);
    scene.remove(mesh); g.dispose(); m.dispose(); t.dispose();
    if (i % 10 === 9) { await sleep(0); samples.push({ i, ...memNow() }); }
  }
  return { churn: samples };
}

// ── run ─────────────────────────────────────────────────────────────────────
(async () => {
  try {
    log('init…'); await init();
    const ONLY = (Q.get('only') || '').split(',');
    if (ONLY[0]) {
      if (ONLY.includes('texup')) OUT.tests.tex_upload = testTextureUpload();
      if (ONLY.includes('pick')) OUT.tests.pick_1000 = testPick(1000);
      if (ONLY.includes('draw4096')) OUT.tests.drawcalls_4096 = testDrawcalls(4096);
      if (ONLY.includes('cap')) OUT.tests.instanced_static_16384 = testInstancedStatic(16384);
      if (ONLY.includes('cap65')) OUT.tests.instanced_static_65536 = testInstancedStatic(65536);
      if (ONLY.includes('cap131')) OUT.tests.instanced_static_131072 = testInstancedStatic(131072);
      if (ONLY.includes('batch4')) OUT.tests.batch_4096 = testBatchDynamic(4096);
      if (ONLY.includes('soak')) { OUT.soak = await testSoak(); }
      if (ONLY.includes('lights8')) OUT.tests.lights_8 = testLights(8);
      if (ONLY.includes('be10')) OUT.tests.batch_euler_10000 = testBatchEulerN(10000);
      if (ONLY.includes('be10split')) {
        const gid = eng.addGeometry(G.box(1, 1, 1), { color: [0.4, 0.8, 0.5], kind: 'standard', metalness: 0.1, roughness: 0.6 });
        const N = 10000, bi2 = eng.spawnBatch(gid, N), side = Math.ceil(Math.cbrt(N));
        const X = new Float32Array(N), Y = new Float32Array(N), Z = new Float32Array(N), RX = new Float32Array(N), RY = new Float32Array(N), RZ = new Float32Array(N);
        for (let k = 0; k < N; k++) { X[k] = ((k % side) - side / 2) * 1.2; Y[k] = (Math.floor(k / side) % side) * 1.2; Z[k] = (Math.floor(k / (side * side)) - side / 2) * 1.2 - 3; }
        eng.setBatchEulerConst(bi2, X, Y, Z, RX, RY, RZ, 0.6, 0.6, 0.6, 1, 1, 1, N);
        const tA = measure(() => { eng.setBatchEulerConst(bi2, X, Y, Z, RX, RY, RZ, 0.6, 0.6, 0.6, 1, 1, 1, N); });
        const tB = measure(() => { eng.render(); });
        OUT.tests.be10_split = { batchOnly: tA.cpu, renderOnly: tB.cpu };
      }
      if (ONLY.includes('be100')) OUT.tests.batch_euler_100000 = testBatchEulerN(100000);
      if (ONLY.includes('lights64')) OUT.tests.lights_64 = testLights(64);
      if (ONLY.includes('lights256')) OUT.tests.lights_256 = testLights(256);
      if (ONLY.includes('batch16')) OUT.tests.batch_16384 = testBatchDynamic(16384);
      OUT.done = true; log('done'); return;
    }
    OUT.tests.memoryBase = memNow();
    log('drawcalls 500'); OUT.tests.drawcalls_500 = testDrawcalls(500);
    log('drawcalls 2000'); OUT.tests.drawcalls_2000 = testDrawcalls(2000);
    if (IS_BLOOD) {
      log('inst static 512'); OUT.tests.instanced_static_512 = testInstancedStatic(512);
      log('inst static 2048'); OUT.tests.instanced_static_2048 = testInstancedStatic(2048);
      log('inst static 4096'); OUT.tests.instanced_static_4096 = testInstancedStatic(4096);
      log('inst dyn 1024'); OUT.tests.instanced_dynamic_1024 = testInstancedDynamic(1024);
      log('inst dyn 4096'); OUT.tests.instanced_dynamic_4096 = testInstancedDynamic(4096);
      log('lights 8 (cap 4)'); OUT.tests.lights_8 = testLights(8);
    } else {
      log('inst static 10000'); OUT.tests.instanced_static_10000 = testInstancedStatic(10000);
      log('inst static 100000'); OUT.tests.instanced_static_100000 = testInstancedStatic(100000);
      log('inst dyn 10000'); OUT.tests.instanced_dynamic_10000 = testInstancedDynamic(10000);
      log('lights 8'); OUT.tests.lights_8 = testLights(8);
      log('lights 64'); OUT.tests.lights_64 = testLights(64);
      log('lights 256'); OUT.tests.lights_256 = testLights(256);
    }
    // GPU timing + raf capacity probes (same scene shape both engines)
    log('gpu timing…');
    if (IS_BLOOD) {
      const gid = eng.addGeometry(G.box(1, 1, 1), { color: [0.5, 0.6, 0.8], kind: 'standard', metalness: 0.1, roughness: 0.6 });
      for (let i = 0; i < 2048; i++) eng.spawn(gid, ((i % 16) - 8) * 1.2, Math.floor(i / 256) * 1.2, (Math.floor(i / 16) % 16 - 8) * 1.2 - 3, 0.7);
      OUT.tests.gpu_instanced_2048 = { ...(await gpuTimed(() => eng.render())), raf: await rafFps(() => eng.render()) };
    } else {
      const geo = new THREE.BoxGeometry(0.7, 0.7, 0.7);
      const mat = new THREE.MeshStandardMaterial({ color: 0x8c9be6, metalness: 0.1, roughness: 0.6 });
      const mesh = new THREE.InstancedMesh(geo, mat, 10000);
      const dummy = new THREE.Object3D(); for (let i = 0; i < 10000; i++) { dummy.position.set(((i % 16) - 8) * 1.2, Math.floor(i / 256) * 1.2, ((Math.floor(i / 16) % 16) - 8) * 1.2); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); }
      mesh.instanceMatrix.needsUpdate = true; scene.add(mesh);
      OUT.tests.gpu_instanced_10000 = { ...(await gpuTimed(() => renderer.render(scene, camera))), raf: await rafFps(() => renderer.render(scene, camera)) };
      // 1M static instanced capacity
      const mesh1 = new THREE.InstancedMesh(geo, mat, 1000000);
      for (let i = 0; i < 1000000; i++) { dummy.position.set(((i % 100) - 50) * 1.2, (Math.floor(i / 100) % 100) * 0.6, (Math.floor(i / 10000) - 50) * 1.2); dummy.updateMatrix(); mesh1.setMatrixAt(i, dummy.matrix); if (i % 50000 === 49999) await sleep(0); }
      mesh1.instanceMatrix.needsUpdate = true; scene.add(mesh1); scene.remove(mesh);
      OUT.tests.instanced_static_1000000 = measure(() => renderer.render(scene, camera));
      OUT.tests.raf_instanced_1000000 = await rafFps(() => renderer.render(scene, camera), 3000);
    }
    log('soak…'); OUT.soak = await testSoak();
    OUT.tests.memoryEnd = memNow();
    OUT.done = true; log('done');
  } catch (e) { OUT.error = String(e && e.stack || e); log('ERROR ' + OUT.error.slice(0, 200)); }
})();
