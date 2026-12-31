// G6 showcase — OBJ+MTL, STL, PLY, glTF with KHR_materials_* (clearcoat/sheen/specular/ior), canvas text, audio decode.
import { Weblood } from '../../host/web/wl.js?v=7';
import * as G from '../../host/web/wl_geo.js';
import { makeOrbit } from '../orbit.js';
const canvas = document.getElementById('c'), hud = document.getElementById('hud');
const w = await Weblood.load(canvas, { wasmUrl: '../../host/web/wl.wasm' });
const fit = () => w.resize(innerWidth, innerHeight, Math.min(devicePixelRatio || 1, 2));
fit(); addEventListener('resize', fit);
w.setMaps(true); w.setClear(0.015, 0.015, 0.02);
const G6 = '../06-geometries/';

const objM = await w.loadOBJ(G6 + 'cube.obj');
const stlM = await w.loadSTL(G6 + 'cube.stl');
const plyM = await w.loadPLY(G6 + 'cube.ply');
const gltfTotal = await w.loadGltf(G6 + 'ext.gltf', G6 + 'uvquad.bin');
const e1 = w.spawn(objM, -3.2, 0, 0, 1.2);
const e2 = w.spawn(stlM, -1.0, 0, 0, 1.2);
const e3 = w.spawn(plyM, 1.2, 0, 0, 1.2);
const e4 = w.spawn(gltfTotal - 1, 3.2, 0, -0.5, 1.4);
// NOTE: addGeometry resets the texture table; build the quad first, then create the text texture
const quad = w.addGeometry(G.plane(7.5, 1.0, 1, 1), { color: [1, 1, 1], kind: 'basic' });
const eText = w.spawn(quad, 0, -2.1, 0, 1);
const label = w.addTextTexture('OBJ   STL   PLY   glTF-ext', { size: 40, color: '#ffe066', bg: '#15151f' });
let qm = -1;
for (let i = 2; i < 8; i++) { const m = w.material(i); if (m && (m.kind === 'basic' || m.kind === 1) && Math.abs(m.r - 1) < 0.01 && Math.abs(m.g - 1) < 0.01) qm = i; }
if (qm >= 0) w.setMaterialTex(qm, label);
const audio = await w.loadAudio(G6 + 'tone.wav').catch(e => null);

w.setDirectionalLight({ pos: [5, 6, 6], target: [0, 0, 0], color: [1.0, 0.95, 0.85], intensity: 1.3 });
w.setLightProbe({ sky: [0.14, 0.17, 0.26], ground: [0.04, 0.035, 0.035] });
w.setLights({ points: [{ pos: [-3, 1.4, 2.5], color: [1.0, 0.45, 0.25], intensity: 10, range: 9 }] });
w.setToneMapping(true, 1.0, 'aces');
const orbit = makeOrbit(canvas, { yaw: 0.35, pitch: 0.35, dist: 13, minD: 5, maxD: 30 });
let frames = 0;
function frame() {
  frames++;
  const t = frames * 0.01;
  w.setCamera(orbit.eye(), orbit.target, [0, 1, 0], 45 * Math.PI / 180, 0.1, 200);
  w.setQuat(e1, 0, Math.sin(t), 0, Math.cos(t));
  w.setQuat(e2, 0, Math.sin(t + 1), 0, Math.cos(t + 1));
  w.setQuat(e3, 0, Math.sin(t + 2), 0, Math.cos(t + 2));
  w.setQuat(e4, 0, Math.sin(t * 0.7), 0, Math.cos(t * 0.7));
  w.render();
  window.__demo = { frames, audio: audio ? Math.round(audio.duration * 1000) / 1000 : null, info: w.info().render };
  hud.textContent = `weblood · G6 loaders — OBJ+MTL · STL · PLY · glTF KHR_materials_* (clearcoat/sheen/specular/ior) · canvas text${audio ? ` · audio ${audio.duration.toFixed(2)}s @${audio.sampleRate}Hz` : ''}\n`
    + `calls ${w.info().render.calls} · tris ${w.info().render.triangles}   drag = orbit   wheel = zoom`;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
