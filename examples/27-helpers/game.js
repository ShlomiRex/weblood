// Helpers demo: three-compat shim — GridHelper, AxesHelper, BoxHelper, LineSegments over wl.addLines
import * as THREE from '/games/three-compat/three.module.js?v=2';
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas });
renderer.setSize(640, 360, false);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x406080);
const camera = new THREE.PerspectiveCamera(55, 640 / 360, 0.1, 100);
camera.position.set(4, 3.5, 6); camera.lookAt(0, 0.5, 0);

const grid = new THREE.GridHelper(10, 10, 0x556677, 0x333a44);
const axes = new THREE.AxesHelper(1.2);
axes.position.set(0.6, 1.0, -1.6);
scene.add(grid, axes);
const helper = new THREE.BoxHelper(axes, 0xffdd22);   // world AABB of a child group
scene.add(helper);
// extra LineSegments demo: a small cyan wireframe diamond
const dg = new THREE.BufferGeometry();
dg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array([
  -1, 0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 0, -1, 0, 0, -1, 0, -1, 0, 0,
  -1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, -1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 0, -1,
]), 3));
const diamond = new THREE.LineSegments(dg, new THREE.LineBasicMaterial({ color: 0x00e5ff }));
diamond.position.set(-2.5, 1.4, -1.0);
scene.add(diamond);

const demo = { frames: 0, err: null, calls: 0, lines: 0 };
window.__demo = demo; window.__r = renderer;
let t = 0;
function loop() {
  try {
    t += 1 / 60; axes.rotation.y = t;
    if (demo.frames % 20 === 0) helper.update();
    renderer.render(scene, camera);
    demo.frames++; demo.calls = renderer.info.render.calls;
    const w = renderer._engine; demo.lines = (w && w.overlays) ? w.overlays.length : 0;
  } catch (e) { demo.err = String(e && (e.stack || e)); console.error(e); }
  requestAnimationFrame(loop);
}
loop();
