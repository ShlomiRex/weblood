// G2 textures showcase — cycles texture features on one cube: sRGB/linear workflow, wrap/aniso,
// uv transform, KTX2 Basis (ETC1S/UASTC), DDS S3TC, HDR RGBA16F env, cube env, data texture.
import { Weblood, ABI } from '../../host/web/wl.js';
import { makeOrbit } from '../orbit.js';
const canvas = document.getElementById('c'), hud = document.getElementById('hud');
const w = await Weblood.load(canvas, { wasmUrl: '../../host/web/wl.wasm' });
const fit = () => w.resize(innerWidth, innerHeight, Math.min(devicePixelRatio || 1, 2));
fit(); addEventListener('resize', fit);
w.setMaps(true); w.setClear(0.02, 0.02, 0.03); w.setAmbient(0.3, 0.32, 0.38);
w.setSun(0.45, 0.7, 0.55, 1.0, 0.96, 0.9);
const G = '../06-geometries/';
// UV-mapped mesh from the loader (the kernel's built-in cube has constant UVs)
const base = w.meshCount | 0;
await w.loadGltf(G + 'uvquad.gltf', G + 'uvquad.bin');
const matId = w.geo[ABI.G_MESH_TBL + base * ABI.MESH_HDR + 4] | 0;
const cubeEnt = w.spawn(base, 0, 0, 0, 1.6);
// NOTE: loadGltf/initGL resets the texture table, so load meshes before creating textures.
const uvGrid = await w.addTexture(G + 'uv_grid.jpg', { wrap: 'repeat', aniso: 4 });
const uvSrgb = await w.addTexture(G + 'uv_grid.jpg', { wrap: 'repeat', srgb: true, aniso: 8 });
const etc1s = await w.addTextureKTX2(G + 'etc1s.ktx2', { wrap: 'repeat' });
const uastc = await w.addTextureKTX2(G + 'uastc.ktx2', { wrap: 'repeat' });
const dds = await w.addTextureDDS(G + 'red.dds');
const hdr = await w.addTextureHDR(G + 'test.hdr');
const cube = await w.addCubeTexture(['px','nx','py','ny','pz','nz'].map(n => G + 'cube_' + n + '.png'));
const dataTex = w.addTextureData(2, 1, new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255]), { filter: 'nearest', wrap: 'repeat' });
const CFG = [
  ['png jpg uv_grid + repeat + aniso 4', { kind: 'basic', color: [1, 1, 1] }, () => { w.setMaterialTex(matId, uvGrid); w.setColorManagement(false); w.setEnvCube(-1); }],
  ['same texture with sRGB decode (SRGB8_ALPHA8)', { kind: 'basic', color: [1, 1, 1] }, () => { w.setMaterialTex(matId, uvSrgb); w.setColorManagement(false); }],
  ['sRGB decode + colour management output encode', { kind: 'basic', color: [1, 1, 1] }, () => { w.setColorManagement(true); }],
  ['uvTransform offset/repeat/rotation', { kind: 'basic', color: [1, 1, 1], uvTransform: { offset: [0.35, 0.2], repeat: [3, 3], rotation: 0.4 } }, () => { w.setMaterialTex(matId, uvSrgb); w.setColorManagement(true); }],
  ['data texture (2x1 red|green) + uv offset 0.5', { kind: 'basic', color: [1, 1, 1], uvTransform: { offset: [0.5, 0], repeat: [1, 1], rotation: 0 } }, () => { w.setMaterialTex(matId, dataTex); w.setColorManagement(false); }],
  ['KTX2 Basis ETC1S -> transcoded BC1', { kind: 'basic', color: [1, 1, 1], uvTransform: null }, () => { w.setMaterialTex(matId, etc1s); w.setColorManagement(false); }],
  ['KTX2 Basis UASTC -> transcoded BC1', { kind: 'basic', color: [1, 1, 1] }, () => { w.setMaterialTex(matId, uastc); }],
  ['DDS S3TC DXT1 (red.dds)', { kind: 'basic', color: [1, 1, 1] }, () => { w.setMaterialTex(matId, dds); }],
  ['HDR (.hdr RGBE -> RGBA16F) as base', { kind: 'basic', color: [1, 1, 1] }, () => { w.setMaterialTex(matId, hdr); }],
  ['standard + HDR equirect env', { kind: 'standard', metalness: 1, roughness: 0.15, uvTransform: null }, () => { w.setMaterialTex(matId, uvGrid); w.setEnvMap(hdr, 0.8); }],
  ['standard + cube env (6 faces, samplerCube)', { kind: 'standard', metalness: 1, roughness: 0.1 }, () => { w.setEnvMap(-1, 0); w.setEnvCube(cube, 1.0); }],
  ['emissive map from KTX2 Basis etc1s', { kind: 'phong', uvTransform: null, maps: { emis: etc1s }, emissive: [1, 1, 1], emissiveIntensity: 1.0 }, () => { w.setEnvCube(-1); w.setMaterialTex(matId, uvGrid); }],
];
const orbit = makeOrbit(canvas, { yaw: 0.7, pitch: 0.3, dist: 6.5, minD: 3, maxD: 30 });
let frames = 0, idx = -1;
function apply(i) {
  w.setMaterial(matId, { kind: 'phong', color: [1, 1, 1], maps: { emis: 0, env: 0 }, emissiveIntensity: 0, uvTransform: null, metalness: 0, roughness: 1 });
  const [name, cfg, fn] = CFG[i];
  w.setMaterial(matId, cfg); fn();
  hud.textContent = `weblood · G2 textures — [${i + 1}/${CFG.length}] ${name}\ndrag = orbit   wheel = zoom`;
}
function frame() {
  frames++;
  const i = Math.floor(frames / 110) % CFG.length;
  if (i !== idx) { idx = i; apply(i); }
  w.setCamera(orbit.eye(), orbit.target, [0, 1, 0], 50 * Math.PI / 180, 0.1, 200);
  w.setQuat(cubeEnt, 0, Math.sin(frames * 0.01), 0, Math.cos(frames * 0.01));
  w.render();
  window.__demo = { frames, idx, name: CFG[idx][0], total: CFG.length };
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
