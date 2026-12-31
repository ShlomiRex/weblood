// G7 showcase — procedural sky, composer pass chain with multi-pass bloom, GPGPU ping-pong compute readout.
import { Weblood } from '../../host/web/wl.js';
import * as G from '../../host/web/wl_geo.js';
import { makeOrbit } from '../orbit.js';
const canvas = document.getElementById('c'), hud = document.getElementById('hud');
const w = await Weblood.load(canvas, { wasmUrl: '../../host/web/wl.wasm' });
let rt = null;
const fit = () => {
  w.resize(innerWidth, innerHeight, Math.min(devicePixelRatio || 1, 2));
  rt = w.addRenderTarget(canvas.width, canvas.height);
};
fit(); addEventListener('resize', fit);
w.setClear(0.01, 0.012, 0.02);
w.setAmbient(0.35, 0.37, 0.42);
w.setToneMapping(true, 1.1, 'aces');

// bright glow spheres (unlit basic -> pure HDR-ish colour to feed the bloom threshold)
const sA = w.addGeometry(G.sphere(0.55, 24, 16), { color: [1.0, 0.55, 0.18], kind: 'basic' });
const sB = w.addGeometry(G.sphere(0.4, 24, 16), { color: [0.3, 0.75, 1.0], kind: 'basic' });
const sC = w.addGeometry(G.sphere(0.32, 20, 12), { color: [1.0, 0.25, 0.5], kind: 'basic' });
const box = w.addGeometry(G.box(1.1, 1.1, 1.1, 1, 1, 1), { color: [0.62, 0.62, 0.66], kind: 'standard', mat: { metalness: 0.85, roughness: 0.22 } });
const eA = w.spawn(sA, -2.4, 0.4, 0.2, 1);
const eB = w.spawn(sB, 0.2, -0.5, -1.0, 1);
const eC = w.spawn(sC, 2.5, 0.1, 0.5, 1);
const eBox = w.spawn(box, 0, 0.1, 0.6, 1);
const floor = w.addGeometry(G.plane(14, 14, 1, 1), { color: [0.16, 0.17, 0.2], kind: 'standard', mat: { metalness: 0.1, roughness: 0.8 } });
const eF = w.spawn(floor, 0, -1.1, 0, 1);
w.setQuat(eF, -0.7071, 0, 0, 0.7071);

w.setSky({ top: [0.07, 0.12, 0.3], horizon: [0.5, 0.38, 0.3], ground: [0.05, 0.05, 0.06], sunDir: [-0.45, 0.12, -0.88], sunColor: [1.0, 0.6, 0.3], sunSize: 0.9994 });
w.setDirectionalLight({ pos: [-4, 2.0, 7], target: [0, 0, 0], color: [1.0, 0.78, 0.6], intensity: 1.2 });
w.setLightProbe({ sky: [0.2, 0.24, 0.36], ground: [0.05, 0.04, 0.04] });

// GPGPU: tiny 16x16 float ping-pong integration (u_tex = previous state), read back each 30 frames
const COMP = ['#version 300 es', 'precision highp float; in vec2 v_uv; out vec4 o; uniform sampler2D u_tex; uniform float u_dt;',
  'void main(){ vec4 p = texture(u_tex, v_uv); o = vec4(p.r + u_dt, p.g + 1.0, 0.0, 1.0); }'].join('\n');
const gp = w.createGPGPU(16, 16, { fragSrc: COMP, uniforms: { u_dt: 0.01 } });
const compileInfo = w.compile();
const orbit = makeOrbit(canvas, { yaw: 0.2, pitch: 0.28, dist: 9.5, minD: 4, maxD: 26 });
let frames = 0, gpgpuVal = 0;
function frame() {
  frames++;
  const t = frames * 0.01;
  gp.step();
  if (frames % 30 === 0) gpgpuVal = Math.round(gp.read(0, 0, 1, 1).data[0] * 1000) / 1000;
  w.setCamera(orbit.eye(), orbit.target, [0, 1, 0], 45 * Math.PI / 180, 0.1, 200);
  w.setQuat(eBox, 0.2, Math.sin(t) * 0.5, 0, Math.cos(t) * 0.5);
  w.renderBloom(rt, { threshold: 0.55, intensity: 0.9, radius: 1.6, scale: 0.5 });
  window.__demo = { frames, gpgpu: gpgpuVal, info: w.info().render, compile: compileInfo };
  hud.textContent = `weblood · G7 post — procedural sky · pass chain: bright-pass -> Gaussian H/V -> additive composite (bloom threshold .55, intensity .9)\n`
    + `GPGPU ping-pong RGBA16F (16x16): r=${gpgpuVal}  ·  compile() prewarm: ${compileInfo.programs} programs\n`
    + `calls ${w.info().render.calls} · tris ${w.info().render.triangles}   drag = orbit   wheel = zoom`;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
