// M8 demo — user-supplied post-pass fragment shader (setPostShader): sepia +
// scanlines + vignette in custom GLSL over a lit builtin cube.
import { Weblood, ABI } from '../../host/web/wl.js';
import { makeOrbit } from '../orbit.js';
const CUSTOM_FS = `#version 300 es
  precision highp float;
  in vec2 v_uv; out vec4 o;
  uniform sampler2D u_tex; uniform vec2 u_res;
  void main() {
    vec3 c = texture(u_tex, v_uv).rgb;
    float g = dot(c, vec3(0.299, 0.587, 0.114));
    c = mix(c, vec3(g * 1.1, g * 0.9, g * 0.62), 0.85) * 2.2;          // sepia
    c *= 0.92 + 0.08 * sin(v_uv.y * u_res.y * 1.2);               // scanlines
    vec2 d = v_uv - 0.5;
    c *= clamp(1.0 - dot(d, d) * 1.3, 0.0, 1.0);                  // vignette
    o = vec4(c * 1.25, 1.0);
  }`;
const canvas = document.getElementById('c'), hud = document.getElementById('hud');
const w = await Weblood.load(canvas, { wasmUrl: '../../host/web/wl.wasm' });
window.__w = w;
const dpr = () => Math.min(devicePixelRatio || 1, 2);
const fit = () => w.resize(innerWidth, innerHeight, dpr());
fit(); addEventListener('resize', fit);
w.setClear(0.03, 0.03, 0.05);
w.setAmbient(1.6, 1.6, 1.75);
w.setSun(0.4, 0.7, 0.6, 1.0, 0.96, 0.9);
const cube = w.spawn(0, 0, 0, 0, 1.6);
w.setPostShader(CUSTOM_FS);
const rt = w.addRenderTarget(1024, 640);
window.__rt = rt;
const orbit = makeOrbit(canvas, { yaw: 0.6, pitch: 0.3, dist: 9, minD: 3, maxD: 40 });
let frames = 0;
function frame() {
  orbit.yaw += 0.006;
  w.setCamera(orbit.eye(), orbit.target, [0, 1, 0], 55 * Math.PI / 180, 0.1, 200);
  w.renderPost(rt, 0);
  frames++;
  window.__demo = { frames, custom: true };
  if ((frames & 15) === 0) hud.textContent = `weblood · M8 — custom post shader (user GLSL: sepia + scanlines + vignette) via setPostShader()\ndrag = orbit   wheel = zoom`;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
