// G1 materials showcase — auto-cycles every material model / map on one cube.
import { Weblood, ABI } from '../../host/web/wl.js';
import { makeOrbit } from '../orbit.js';
const canvas = document.getElementById('c'), hud = document.getElementById('hud');
const w = await Weblood.load(canvas, { wasmUrl: '../../host/web/wl.wasm' });
const dpr = () => Math.min(devicePixelRatio || 1, 2);
const fit = () => w.resize(innerWidth, innerHeight, dpr());
fit(); addEventListener('resize', fit);
w.setMaps(true);
w.setClear(0.02, 0.02, 0.03);
w.setAmbient(0.35, 0.36, 0.42);
w.setSun(0.45, 0.7, 0.55, 1.0, 0.96, 0.9);
const slot = await w.addTexture('../06-geometries/uv_grid.jpg');
w.setEnv([0.22, 0.28, 0.45], [0.06, 0.05, 0.04]);
w.setEnvMap(slot, 0.35);
const matId = w.geo[ABI.G_MESH_TBL + 0 * ABI.MESH_HDR + 4] | 0;
const cube = w.spawn(0, 0, 0, 0, 1.6);
const CFG = [
  ['phong (legacy)', { kind: 'phong' }],
  ['basic (unlit)', { kind: 'basic', color: [0.9, 0.6, 0.2] }],
  ['lambert', { kind: 'lambert', color: [0.6, 0.85, 0.7] }],
  ['toon (4-step ramp)', { kind: 'toon', color: [0.9, 0.55, 0.35] }],
  ['matcap (uv_grid as matcap)', { kind: 'matcap', maps: { matcap: slot } }],
  ['normal', { kind: 'normal' }],
  ['depth', { kind: 'depth' }],
  ['standard metal 1 / rough 0.15 + env', { kind: 'standard', metalness: 1, roughness: 0.15, maps: { env: slot } }],
  ['standard dielectric + env + emissive', { kind: 'standard', metalness: 0, roughness: 0.5, environment: 1, maps: { env: slot }, emissive: [0.8, 0.2, 0.1], emissiveIntensity: 0.35 }],
  ['physical clearcoat 1 / 0.05', { kind: 'physical', metalness: 0, roughness: 0.4, clearcoat: 1.0, clearcoatRoughness: 0.05, maps: { env: slot } }],
  ['physical sheen 1', { kind: 'physical', metalness: 0, roughness: 0.6, sheen: 1.0, maps: { env: slot } }],
  ['standard + metallicRoughness map (uv_grid)', { kind: 'standard', metalness: 1, roughness: 0.8, maps: { mr: slot, env: slot } }],
  ['bump map (bumpScale 2.5)', { kind: 'phong', maps: { bump: slot }, bumpScale: 2.5 }],
  ['wireframe', { kind: 'phong', wireframe: true }],
  ['side: front + polygonOffset', { kind: 'phong', side: 'front', polygonOffset: [1, 1] }],
  ['distance', { kind: 'distance' }],
  ['custom shader hook (vignette stripes)', { hook: (src) => src.replace('o = vec4(c, 1.0);', 'o = vec4(mix(c, vec3(0.95, 0.85, 0.3), step(0.5, fract(v_uv.x * 8.0))), 1.0);') }],
];
const orbit = makeOrbit(canvas, { yaw: 0.7, pitch: 0.3, dist: 6.5, minD: 3, maxD: 30 });
let frames = 0, idx = -1;
function apply(i) {
  // reset record first
  w.setMaterial(matId, { kind: 'phong', wireframe: false, side: 'double', polygonOffset: [0, 0], clearcoat: 0, sheen: 0, emissiveIntensity: 0, metalness: 0, roughness: 1, color: [1, 1, 1], bumpScale: 1, maps: { bump: 0, env: 0, mr: 0, matcap: 0, disp: 0, alpha: 0 } });
  w.setMaterialShader(matId, null);
  const [name, cfg] = CFG[i];
  if (cfg.hook) w.setMaterialShader(matId, { hook: cfg.hook }); else w.setMaterial(matId, cfg);
  hud.textContent = `weblood · G1 materials — [${i + 1}/${CFG.length}] ${name}\ndrag = orbit   wheel = zoom`;
}
function frame() {
  frames++;
  const i = Math.floor(frames / 110) % CFG.length;
  if (i !== idx) { idx = i; apply(i); }
  w.setCamera(orbit.eye(), orbit.target, [0, 1, 0], 50 * Math.PI / 180, 0.1, 200);
  w.setQuat(cube, 0, Math.sin(frames * 0.01), 0, Math.cos(frames * 0.01));
  w.render();
  window.__demo = { frames, idx, name: CFG[idx][0], total: CFG.length };
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
