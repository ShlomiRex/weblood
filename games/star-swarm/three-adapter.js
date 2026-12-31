// Star Swarm — three.js adapter (same core.js simulation and visual transforms).
import * as THREE from 'three';
import { createGame, step, N_ENEMIES, N_BULLETS, DT, laserVerts } from './core.js';

export async function setupThree(canvas, W, H) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
  renderer.setPixelRatio(1); renderer.setSize(W, H, false);
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x020205);
  scene.fog = new THREE.Fog(0x020205, 110, 300);
  const cam = new THREE.PerspectiveCamera(50, W / H, 0.5, 900); cam.position.set(0, 26, 44); cam.lookAt(0, 0, 0); scene.add(cam);
  scene.add(new THREE.AmbientLight(0xffffff, 0.55));
  const pl = new THREE.PointLight(0x99bbff, 1.6, 400, 0); pl.position.set(10, 40, 30); scene.add(pl);
  const box = new THREE.BoxGeometry(1.6, 1.6, 1.6);
  const enemies = new THREE.InstancedMesh(box, new THREE.MeshPhongMaterial({ color: 0xff3550, shininess: 30 }), N_ENEMIES);
  enemies.instanceMatrix.setUsage(THREE.DynamicDrawUsage); enemies.frustumCulled = false; scene.add(enemies);
  const player = new THREE.Mesh(box, new THREE.MeshPhongMaterial({ color: 0x40d8ff, shininess: 60 }));
  player.frustumCulled = false; scene.add(player);
  const g = createGame();
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(g.stars, 3));
  const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xbfd0ff, size: 2, sizeAttenuation: false }));
  stars.frustumCulled = false; scene.add(stars);
  const laser = new Float32Array(N_BULLETS * 6);
  const lg = new THREE.BufferGeometry();
  const lattr = new THREE.BufferAttribute(laser, 3); lattr.setUsage(THREE.DynamicDrawUsage);
  lg.setAttribute('position', lattr);
  const beams = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0xffe060 }));
  beams.frustumCulled = false; scene.add(beams);
  const M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), E = new THREE.Euler();
  function render(st) {
    const t = st.t;
    for (let i = 0; i < N_ENEMIES; i++) {
      const e = st.enemies[i];
      if (!e.alive) { M.makeScale(0, 0, 0); enemies.setMatrixAt(i, M); continue; }
      P.set(e.x, e.y, e.z); E.set(0, t * 0.8 + e.ph, 0); Q.setFromEuler(E); S.setScalar(e.s);
      M.compose(P, Q, S); enemies.setMatrixAt(i, M);
    }
    enemies.instanceMatrix.needsUpdate = true;
    const p = st.player; player.position.set(p.x, p.y, p.z); player.rotation.set(p.pitch, p.yaw, 0);
    laserVerts(st, laser); lattr.needsUpdate = true;
    renderer.render(scene, cam);
  }
  return {
    engine: 'three', game: g, render,
    frame() { step(g, DT); render(g); },
    info() { return { calls: renderer.info.render.calls, tris: renderer.info.render.triangles }; },
    ram() {
      const heap = (performance.memory && performance.memory.usedJSHeapSize) || 0;
      return { heapBytes: heap, total: heap };
    },
    drain() { const gl = renderer.getContext(); gl.finish(); const b = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); },
  };
}
