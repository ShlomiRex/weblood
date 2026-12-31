// weblood host — WebGPU backend (ABI v7). Same wasm kernel, same region layout
// and same WeBlood-style API as the WebGL2 host (wl.js); only the submit path
// differs: WGSL pipeline, storage buffer for the per-slot static data (instead
// of the float texture), dynamic-offset-free per-material bind groups, one
// instanced drawIndexed per kernel command.
import { ABI } from './wl.js';

const WGSL = /* wgsl */`
struct Globals {
  vp: mat4x4<f32>,
  ld: array<vec4<f32>, 11>,
  amb: vec4<f32>,          // M12 P1: ambient (rgb, 0) — default 0
  tone: vec4<f32>,         // M12 P2: x = toneMapping on, y = exposure
  env: vec4<f32>,          // M12 P6a: rgb = hemisphere top colour, w = on/off
  envBot: vec4<f32>,       // M12 P6a: rgb = hemisphere bottom colour
  cam: vec4<f32>,          // G14: camera world position (PBR view vector)
  fogC: vec4<f32>,         // G14.5: fog colour (rgb)
  fogE: vec4<f32>,         // G14.5: x = FogExp2 density (0 = off)
  shadowVP: mat4x4<f32>,   // G15-rem: sun shadow view-projection
  shadowP: vec4<f32>,      // G15-rem: x = on, y = 1/size, z = bias, w = 0
  logD: vec4<f32>,         // G15-rem: x = log-depth FC (0 = off)
};
@group(0) @binding(0) var<uniform> G: Globals;
// static per-slot data: 3 vec4 per slot — quat(xyzw) | scale(xyz,0) | tint(rgb,0)
@group(0) @binding(1) var<storage, read> S: array<vec4<f32>>;
// bone palette: 32 mat4 as 128 columns (vec4) written per frame by wl.anim
@group(0) @binding(2) var<storage, read> BP: array<vec4<f32>>;

struct MatU { matA: vec4<f32>, matB: vec4<f32>, matC: vec4<f32>, emis: vec4<f32>, matD: vec4<f32>, matE: vec4<f32>, mapF: vec4<f32>, mapE: vec4<f32> };  // G14: matC.x kind, emis.w emissive int; matD uv offset/repeat, matE cos,sin; mapF = mr, ao, emis, 0; mapE = nrm, env, bump, 0
@group(1) @binding(0) var<uniform> M: MatU;
@group(1) @binding(1) var tex: texture_2d<f32>;
@group(1) @binding(2) var samp: sampler;
@group(1) @binding(3) var mrTex: texture_2d<f32>;    // G14.4: metallic-roughness (G, B)
@group(1) @binding(4) var aoTex: texture_2d<f32>;    // occlusion (R)
@group(1) @binding(5) var emisTex: texture_2d<f32>;  // emissive (RGB)
@group(1) @binding(6) var nrmTex: texture_2d<f32>;   // G14.8: normal map (tangent-space)
@group(1) @binding(7) var envTex: texture_2d<f32>;   // G14.8: equirect env map
@group(1) @binding(8) var shadowTex: texture_depth_2d;       // G15-rem: sun shadow map
@group(1) @binding(9) var shadowSamp: sampler_comparison;    // G15-rem

struct VOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) wpos: vec3<f32>,
  @location(1) wn: vec3<f32>,
  @location(2) uv: vec2<f32>,
  @location(3) tint: vec3<f32>,
  @location(4) fog: f32,
  @location(5) lz: f32,
};

fn perturbN(N0: vec3<f32>, wp: vec3<f32>, uvc: vec2<f32>, nm: vec3<f32>) -> vec3<f32> {
  // derivative TBN (Mikkelsen / three perturbNormal): no tangent attribute needed
  let q0 = dpdx(wp); let q1 = dpdy(wp);
  let st0 = dpdx(uvc); let st1 = dpdy(uvc);
  let q1p = cross(q1, N0); let q0p = cross(N0, q0);
  let T = q1p * st0.x + q0p * st1.x;
  let B = q1p * st0.y + q0p * st1.y;
  let det = max(dot(T, T), dot(B, B));
  if (det < 1e-12) { return N0; }
  let inv = inverseSqrt(det);
  return normalize(T * inv * nm.x + B * inv * nm.y + N0 * nm.z);
}
fn qrot(q: vec4<f32>, v: vec3<f32>) -> vec3<f32> {
  return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
}

@vertex fn vs(
  @location(0) pos: vec3<f32>,
  @location(1) nrm: vec3<f32>,
  @location(2) uv: vec2<f32>,
  @location(3) ipos: vec3<f32>,
  @location(4) slotf: f32,
  @location(5) colv: vec4<f32>,     // G14.7: vertex colours (COLOR_0; white when absent)
) -> VOut {
  let slot = i32(slotf + 0.5);
  let q = S[slot * 3];
  let sc = S[slot * 3 + 1].xyz;
  let tn = S[slot * 3 + 2].xyz;
  let wp = qrot(q, pos * sc) + ipos;
  let wn = normalize(qrot(q, nrm));
  var o: VOut;
  o.pos = G.vp * vec4<f32>(wp, 1.0);
  o.lz = 1.0 + o.pos.w;
  if (G.logD.x > 0.0) { let ww = o.pos.w; o.pos.z = (log2(1.0 + ww) * G.logD.x - 1.0) * ww; }
  o.wpos = wp;
  o.wn = wn;
  o.uv = uv;
  o.tint = tn * colv.rgb;
  o.fog = clamp(1.0 - wp.z / 46.0, 0.12, 1.0);
  return o;
}
@vertex fn vsShadow(
  @location(0) pos: vec3<f32>,
  @location(1) nrm: vec3<f32>,
  @location(2) uv: vec2<f32>,
  @location(3) ipos: vec3<f32>,
  @location(4) slotf: f32,
  @location(5) colv: vec4<f32>,
) -> @builtin(position) vec4<f32> {
  let slot = i32(slotf + 0.5);
  let q = S[slot * 3];
  let sc = S[slot * 3 + 1].xyz;
  let wp = qrot(q, pos * sc) + ipos;
  return G.shadowVP * vec4<f32>(wp, 1.0);
}

fn aces(c: vec3<f32>) -> vec3<f32> {
  return (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
}
fn tmReinhard(x: vec3<f32>) -> vec3<f32> { return x / (x + vec3<f32>(1.0)); }
fn tmCineon(x0: vec3<f32>) -> vec3<f32> {
  let x = max(x0 - vec3<f32>(0.004), vec3<f32>(0.0));
  return clamp((x * (6.2 * x + 0.5)) / (x * (6.2 * x + 1.7) + 0.06), vec3<f32>(0.0), vec3<f32>(1.0));
}
fn tmAgX(x0: vec3<f32>) -> vec3<f32> {
  let x = max(x0, vec3<f32>(1e-6));
  var v = clamp((log2(x) + vec3<f32>(12.47393)) / 16.0, vec3<f32>(0.0), vec3<f32>(1.0));
  v = v * v * (3.0 - 2.0 * v);
  return pow(v, vec3<f32>(2.2));
}
fn tmNeutral(c: vec3<f32>) -> vec3<f32> {
  let x = min(c.r, min(c.g, c.b));
  let offset = select(0.04, x - 6.25 * x * x, x < 0.08);
  var col = c - vec3<f32>(offset);
  let peak = max(col.r, max(col.g, col.b));
  let sc = 0.76;
  if (peak > sc) {
    let d = 1.0 - sc;
    let newPeak = 1.0 - d * d / (peak + d - sc);
    col = col * (newPeak / peak);
  }
  return col;
}

// M12 P3: per-pixel lighting in the fragment shader (same formula the GLSL host used in its VS)
fn shade(i: VOut) -> vec4<f32> {
  var uv = i.uv;
  if (M.matD.x != 0.0 || M.matD.y != 0.0 || M.matD.z != 1.0 || M.matD.w != 1.0 || M.matE.y != 0.0) {
    let c = uv - vec2<f32>(0.5, 0.5);              // G14.3: offset / repeat / rotation about 0.5
    uv = vec2<f32>(c.x * M.matE.x - c.y * M.matE.y, c.x * M.matE.y + c.y * M.matE.x) * vec2<f32>(M.matD.z, M.matD.w) + vec2<f32>(0.5, 0.5) + vec2<f32>(M.matD.x, M.matD.y);
  }
  var lit = G.amb.rgb + G.env.w * mix(G.envBot.rgb, G.env.rgb, i.wn.y * 0.5 + 0.5) + G.ld[1].rgb * max(dot(i.wn, G.ld[0].xyz), 0.0);
  if (M.mapE.y > 0.5) {
    let euv = vec2<f32>(atan2(i.wn.z, i.wn.x) * 0.15915494 + 0.5, acos(clamp(i.wn.y, -1.0, 1.0)) * 0.31830989);
    lit = lit + textureSample(envTex, samp, euv).rgb * M.matB.w;
  }
  let cnt = i32(G.ld[2].x);
  for (var k = 0; k < 4; k++) {
    if (k >= cnt) { break; }
    let lp = G.ld[3 + 2 * k];
    let lc = G.ld[4 + 2 * k];
    let d = lp.xyz - i.wpos;
    let dist = max(length(d), 0.0001);
    var att = clamp(1.0 - dist / lp.w, 0.0, 1.0);
    att = att * att;
    lit += lc.rgb * lc.w * att * max(dot(i.wn, d / dist), 0.0);
  }
  if (M.matC.y > 0.0) {
    if (textureSample(tex, samp, uv).a < M.matC.y) { discard; }
  }
  let texc = textureSample(tex, samp, uv).rgb;
  let kind = i32(M.matC.x + 0.5);
  var col: vec3<f32>;
  if (kind == 0) {                             // phong (default path kept bit-identical for the golden pin)
    let L = normalize(G.ld[0].xyz);
    let H = normalize(L + vec3<f32>(0.0, 0.0, -1.0));
    let spec = pow(max(dot(i.wn, H), 0.0), M.matA.w) * M.matB.x;
    col = i.tint * M.matA.rgb * lit + G.ld[1].rgb * vec3<f32>(spec);
    col = col * i.fog;
    col = col * texc;
  } else if (kind == 1) {                      // basic (unlit albedo * tint * texture)
    col = i.tint * M.matA.rgb * texc;
  } else if (kind == 2) {                      // lambert (diffuse only)
    col = i.tint * M.matA.rgb * lit * texc * i.fog;
  } else if (kind == 6) {                      // depth
    let d = clamp(i.pos.z * 0.5 + 0.5, 0.0, 1.0);
    col = vec3<f32>(d);
  } else if (kind == 7 || kind == 8) {         // standard/physical: GGX metal-rough (sun + ambient/hemi)
    var N = i.wn;
    if (M.mapE.x > 0.5) {
      let nm = textureSample(nrmTex, samp, uv).rgb * 2.0 - 1.0;
      N = perturbN(i.wn, i.wpos, uv, nm);
    }
    let L = normalize(G.ld[0].xyz);
    let V = normalize(G.cam.xyz - i.wpos);
    let ndv = max(dot(N, V), 1e-4);
    let ndl = max(dot(N, L), 0.0);
    var metal = clamp(M.matB.y, 0.0, 1.0);
    var rough = clamp(M.matB.z, 0.04, 1.0);
    if (M.mapF.x > 0.5) {
      let mrm = textureSample(mrTex, samp, uv);
      rough = clamp(rough * mrm.g, 0.04, 1.0);
      metal = clamp(metal * mrm.b, 0.0, 1.0);
    }
    let a = rough * rough;
    let a2 = a * a;
    let albedo = i.tint * M.matA.rgb * texc;
    let F0 = mix(vec3<f32>(0.04), albedo, metal);
    let kD = (1.0 - F0) * (1.0 - metal);
    let H = normalize(L + V);
    let ndh = max(dot(N, H), 0.0);
    let dd = ndh * ndh * (a2 - 1.0) + 1.0;
    let D = a2 / (3.14159265 * dd * dd);
    let kk = (rough + 1.0) * (rough + 1.0) / 8.0;
    let G1 = (ndv / (ndv * (1.0 - kk) + kk)) * (ndl / (ndl * (1.0 - kk) + kk));
    let vdh = max(dot(V, H), 0.0);
    let F = F0 + (1.0 - F0) * pow(1.0 - vdh, 5.0);
    let specT = (D * G1 * F) / (4.0 * ndv * ndl + 1e-4);
    var amb = G.amb.rgb + G.env.w * mix(G.envBot.rgb, G.env.rgb, N.y * 0.5 + 0.5);
    if (M.mapE.y > 0.5) {
      let euv = vec2<f32>(atan2(N.z, N.x) * 0.15915494 + 0.5, acos(clamp(N.y, -1.0, 1.0)) * 0.31830989);
      amb = amb + textureSample(envTex, samp, euv).rgb * M.matB.w;
    }
    col = ((kD * albedo * (1.0 / 3.14159265) + specT) * ndl * G.ld[1].rgb + kD * albedo * amb) * i.fog;
    let coat = clamp(M.matC.z, 0.0, 1.0);
    if (coat > 0.0) {                           // G14.9: clearcoat extra specular lobe (F0 0.04, fixed coat roughness 0.1)
      let ca = 0.01; let ca2 = ca * ca;
      let cdd = ndh * ndh * (ca2 - 1.0) + 1.0;
      let cD = ca2 / (3.14159265 * cdd * cdd);
      let cF = 0.04 + 0.96 * pow(1.0 - vdh, 5.0);
      let cSpec = min(cD * 0.25, 8.0) * cF;
      col = col + coat * (vec3<f32>(cSpec) * 0.08 * G.ld[1].rgb * ndl + amb * 0.25) * i.fog;
    }
    let sheen = clamp(M.matC.w, 0.0, 1.0);
    if (sheen > 0.0) {                          // G14.9: sheen fresnel grazing lift
      let fres = pow(1.0 - ndv, 4.0);
      col = col + sheen * fres * (amb * 0.5 + G.ld[1].rgb * ndl * 0.3) * i.fog;
    }
  } else if (kind == 3) {                      // toon (2-band ramp on sun ndl)
    let ndl = max(dot(i.wn, normalize(G.ld[0].xyz)), 0.0);
    let band = select(select(0.35, 0.75, ndl > 0.55), 1.0, ndl > 0.85);
    col = i.tint * M.matA.rgb * (G.amb.rgb + G.ld[1].rgb * band) * texc * i.fog;
  } else if (kind == 4) {                      // matcap (uses the material texture as matcap, normal-xy lookup)
    let uv2 = i.wn.xy * 0.5 + 0.5;
    col = i.tint * textureSample(tex, samp, uv2).rgb;
  } else if (kind == 5) {                      // normal visualisation
    col = i.wn * 0.5 + 0.5;
  } else {
    col = i.tint * M.matA.rgb * lit * texc * i.fog;
  }
  if (M.mapF.y > 0.5) {                        // G14.4: AO map multiplies the lit result
    col = col * textureSample(aoTex, samp, uv).r;
  }
  if (M.mapF.z > 0.5) {                        // G14.4: emissive map (times emissive colour/intensity when set)
    let em = textureSample(emisTex, samp, uv).rgb;
    if (M.emis.w != 0.0) { col = col + em * M.emis.rgb * M.emis.w; } else { col = col + em; }
  }
  if (M.emis.w != 0.0) {
    col = col + M.emis.rgb * M.emis.w;
  }
  if (G.shadowP.x > 0.5) {                    // G15-rem: sun shadow (mode in G.logD.y: 0 basic, 1 = 3x3 PCF)
    let sp = G.shadowVP * vec4<f32>(i.wpos + i.wn * G.shadowP.w, 1.0);   // shadowP.w = normal bias
    let suv = vec2<f32>(sp.x / sp.w * 0.5 + 0.5, 0.5 - sp.y / sp.w * 0.5);
    let sz = sp.z / sp.w;
    if (suv.x >= 0.0 && suv.x <= 1.0 && suv.y >= 0.0 && suv.y <= 1.0 && sz <= 1.0) {
      let t = G.shadowP.y * G.logD.z;   // G.logD.z = PCF radius multiplier
      let zref = clamp(sz - G.shadowP.z, 0.0, 1.0);
      var sh = 0.0;
      if (G.logD.y < 0.5) {
        sh = textureSampleCompareLevel(shadowTex, shadowSamp, suv, zref) * 9.0;
      } else {
        for (var dy = -1; dy <= 1; dy++) {
          for (var dx = -1; dx <= 1; dx++) {
            sh = sh + textureSampleCompareLevel(shadowTex, shadowSamp, suv + vec2<f32>(f32(dx), f32(dy)) * t, zref);
          }
        }
      }
      col = col * mix(0.45, 1.0, sh / 9.0);
    }
  }
  if (G.fogE.x > 0.0) {                       // G14.5: FogExp2 (distance from camera)
    let fd = length(G.cam.xyz - i.wpos);
    let fogF = clamp(1.0 - exp(-G.fogE.x * G.fogE.x * fd * fd), 0.0, 1.0);
    col = mix(G.fogC.rgb, col, fogF);
  }
  if (G.tone.x > 0.5) {                       // M12 P2 / G14.5: tone mapping modes + exposure
    col = col * G.tone.y;
    let tm = i32(G.tone.z + 0.5);
    if (tm == 2) { col = tmReinhard(col); }
    else if (tm == 3) { col = tmCineon(col); }
    else if (tm == 4) { col = tmAgX(col); }
    else if (tm == 5) { col = tmNeutral(col); }
    else if (tm == 6) { }
    else { col = aces(col); }
    col = pow(max(col, vec3<f32>(0.0)), vec3<f32>(1.0 / 2.2));
  }
  return vec4<f32>(col, clamp(M.mapF.w, 0.0, 1.0));
}
@fragment fn fs(i: VOut) -> @location(0) vec4<f32> { return shade(i); }
struct MOut { @location(0) c: vec4<f32>, @location(1) n: vec4<f32> };
@fragment fn fsMRT(i: VOut) -> MOut {
  var o: MOut;
  o.c = shade(i);
  o.n = vec4<f32>(i.wn * 0.5 + 0.5, 1.0);
  return o;
}
struct FOut { @location(0) col: vec4<f32>, @builtin(frag_depth) depth: f32 };
@fragment fn fsLog(i: VOut) -> FOut {
  var o: FOut;
  o.col = shade(i);
  o.depth = log2(max(i.lz, 1e-6)) * G.logD.x * 0.5;
  return o;
}
`;

export class WeBloodWgpu {
  static async load(canvas, opts = {}) {
    const gpu = navigator.gpu;
    if (!gpu) throw new Error('webgpu unavailable');
    const adapter = await gpu.requestAdapter();
    if (!adapter) throw new Error('no webgpu adapter');
    const device = await adapter.requestDevice();
    const res = await fetch(opts.wasmUrl || new URL('./wl.wasm', import.meta.url), { cache: 'no-store' });
    const { instance } = await WebAssembly.instantiate(await res.arrayBuffer());
    const w = new WeBloodWgpu();
    w.e = instance.exports;
    w.device = device;
    w.ambient = [0, 0, 0];
    w.toneOn = false; w.toneExposure = 1.0;
    w.envTop = [0, 0, 0]; w.envBot = [0, 0, 0]; w.envOn = false;
    w.format = gpu.getPreferredCanvasFormat();
    if (w.e.__wasm_call_ctors) w.e.__wasm_call_ctors();
    w.abi = w.e.wl_version();
    w.sp = w.e.blood_alloc(ABI.STATE_FLOATS * 4, 16) >>> 0;
    w.ip = w.e.blood_alloc(ABI.INPUT_FLOATS * 4, 16) >>> 0;
    w.vp = w.e.blood_alloc(ABI.VIEW_FLOATS * 4, 16) >>> 0;
    w.dp = w.e.blood_alloc(ABI.DRAWLIST_FLOATS * 4, 16) >>> 0;
    w.gp = w.e.blood_alloc(ABI.GEO_FLOATS * 4, 16) >>> 0;
    if (!w.sp || !w.ip || !w.vp || !w.dp || !w.gp) throw new Error('blood_alloc failed');
    w.refreshViews();
    w.input.fill(0);
    w.view.fill(0);
    w.keys = 0;
    w.setCamera([0, 1.0, -4.0], [0, 0.3, 10.0], [0, 1, 0], 1.0472, 0.3, 60.0);
    w.meshCount = w.e.wl_geo_build(w.gp, ABI.GEO_FLOATS);
    w.initGpu(canvas);
    w.reset(opts.seed ?? 1);
    return w;
  }

  /** (Re)create typed-array views over the wasm memory regions. */
  refreshViews() {
    const buf = this.e.memory.buffer;
    this.state = new Float32Array(buf, this.sp, ABI.STATE_FLOATS);
    this.input = new Float32Array(buf, this.ip, ABI.INPUT_FLOATS);
    this.view = new Float32Array(buf, this.vp, ABI.VIEW_FLOATS);
    this.dl = new Float32Array(buf, this.dp, ABI.DRAWLIST_FLOATS);
    this.geo = new Float32Array(buf, this.gp, ABI.GEO_FLOATS);
  }

  setCamera(eye, target, up, fov, near, far) {
    this.camEye = [eye[0], eye[1], eye[2]];
    const v = this.view;
    v[ABI.V_EYE] = eye[0]; v[ABI.V_EYE + 1] = eye[1]; v[ABI.V_EYE + 2] = eye[2];
    v[ABI.V_TARGET] = target[0]; v[ABI.V_TARGET + 1] = target[1]; v[ABI.V_TARGET + 2] = target[2];
    v[ABI.V_UP] = up[0]; v[ABI.V_UP + 1] = up[1]; v[ABI.V_UP + 2] = up[2];
    v[ABI.V_FOV] = fov; v[ABI.V_NEAR] = near; v[ABI.V_FAR] = far;
    if (!v[ABI.V_ASPECT]) v[ABI.V_ASPECT] = 1.5;
  }

  resize(cssW, cssH, dpr = 1) {
    this.canvas.width = Math.max(1, Math.round(cssW * dpr));
    this.canvas.height = Math.max(1, Math.round(cssH * dpr));
    this.view[ABI.V_ASPECT] = this.canvas.width / this.canvas.height;
    this._makeDepth(this.canvas.width, this.canvas.height);
  }

  _makeDepth(w, h) {
    if (this._depthTex) this._depthTex.destroy();
    this._depthTex = this.device.createTexture({
      size: [w, h], format: 'depth24plus',
      usage: GPUTextureUsage.RENDER_ATTACHMENT,
    });
    this._depthView = this._depthTex.createView();
  }

  reset(seed = 1) { this.e.wl_reset(this.sp, ABI.STATE_FLOATS, seed); }
  setKey(bit, down) { if (down) this.keys |= bit; else this.keys &= ~bit; }

  enablePointerLock() {
    const c = this.canvas;
    c.addEventListener('click', () => { if (document.pointerLockElement !== c) c.requestPointerLock(); });
    addEventListener('mousemove', e => {
      if (document.pointerLockElement === c) {
        this.input[ABI.I_PTR_X] += e.movementX;
        this.input[ABI.I_PTR_Y] += e.movementY;
      }
    });
  }

  pollGamepad() {
    if (!navigator.getGamepads) return null;
    for (const p of navigator.getGamepads()) {
      if (!p) continue;
      const b = p.buttons[0];
      return [p.axes[0] || 0, p.axes[1] || 0, !!(b && b.pressed)];
    }
    return null;
  }
  enableGamepad() { this.gamepad = true; return this; }

  step(dtSeconds) {
    if (this._replay) {
      const f = this._replay.frames[this._replay.i];
      if (!f) return 0;
      this._replay.i++;
      this.input[ABI.I_KEYS] = f[0];
      return this.e.wl_step(this.sp, ABI.STATE_FLOATS, this.ip, ABI.INPUT_FLOATS, f[1], this.gp, ABI.GEO_FLOATS);
    }
    let keys = this.keys;
    if (this.gamepad) {
      const pad = this.pollGamepad();
      if (pad) {
        this.input[ABI.I_PAD_X] = pad[0];
        this.input[ABI.I_PAD_Y] = pad[1];
        if (pad[0] < -0.5) keys |= ABI.KEY_LEFT;
        if (pad[0] > 0.5) keys |= ABI.KEY_RIGHT;
        if (pad[2]) keys |= ABI.KEY_RESTART;
      }
    }
    this.input[ABI.I_KEYS] = keys;
    const r = this.e.wl_step(this.sp, ABI.STATE_FLOATS, this.ip, ABI.INPUT_FLOATS, dtSeconds, this.gp, ABI.GEO_FLOATS);
    if (this._rec) this._rec.frames.push([keys, dtSeconds]);
    return r;
  }

  // ── replay (same contract as the WebGL2 host) ──────────────────────────────
  startRecording() {
    const seed = this.state[ABI.H_SEED] || 1;
    this._replay = null;
    this.reset(seed);
    this._rec = { seed, frames: [] };
    return this;
  }
  stopRecording() {
    const r = this._rec;
    this._rec = null;
    if (!r) return null;
    return { abi: this.abi, seed: r.seed, frames: r.frames, endHash: this.stateHash() };
  }
  get replaying() { return !!(this._replay && this._replay.i < this._replay.frames.length); }
  startReplay(rec) {
    this._rec = null;
    this.reset(rec.seed);
    this._replay = { frames: rec.frames, i: 0, expect: rec.endHash, matched: null };
    return this;
  }
  stopReplay() { this._replay = null; }
  replayVerified() {
    if (!this._replay || this.replaying) return null;
    if (this._replay.matched === null) this._replay.matched = this.stateHash() === this._replay.expect;
    return this._replay.matched;
  }
  stateHash() {
    const bytes = new Uint8Array(this.e.memory.buffer, this.sp, ABI.STATE_FLOATS * 4);
    let h = 0xcbf29ce484222325n;
    const P = 0x100000001b3n, M = (1n << 64n) - 1n;
    for (let i = 0; i < bytes.length; i++) h = ((h ^ BigInt(bytes[i])) * P) & M;
    return '0x' + h.toString(16);
  }

  drainEvents() {
    const n = Math.min(this.state[ABI.H_EV_COUNT] | 0, ABI.EV_MAX);
    const out = [];
    for (let i = 0; i < n; i++) {
      const o = ABI.EVENTS_BASE + i * ABI.EV_STRIDE;
      out.push({ type: this.state[o] | 0, a: this.state[o + 1], b: this.state[o + 2] });
    }
    this.state[ABI.H_EV_COUNT] = 0;
    return out;
  }

  unlockAudio() {
    if (!this.audio) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.audio = new AC();
    }
    if (this.audio.state === 'suspended') this.audio.resume();
    return true;
  }

  beep(type = 1) {
    if (!this.audio || this.audio.state !== 'running') return false;
    const ctx = this.audio, t = ctx.currentTime;
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = type === 1 ? 'sawtooth' : 'sine';
    osc.frequency.setValueAtTime(type === 1 ? 220 : 660, t);
    osc.frequency.exponentialRampToValueAtTime(type === 1 ? 55 : 440, t + 0.18);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.25, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.24);
    return true;
  }

  hero(mesh, scale) { return this.e.wl_hero(this.sp, ABI.STATE_FLOATS, mesh, scale) >>> 0; }
  spawn(mesh, x, y, z, scale) {
    return this.e.wl_spawn(this.sp, ABI.STATE_FLOATS, mesh, x, y, z, scale) >>> 0;
  }

  setMaterialTex(matId, texSlot) {
    this.geo[ABI.G_MAT_TBL + matId * ABI.MAT_HDR + ABI.MAT_TEX] = texSlot;
    this.createMaterialGroups();
  }

  _uploadBitmap(bitmap, srgb = false) {
    const t = this.device.createTexture({
      size: [bitmap.width, bitmap.height], format: srgb ? 'rgba8unorm-srgb' : 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    this.device.queue.copyExternalImageToTexture({ source: bitmap, flipY: true }, { texture: t }, [bitmap.width, bitmap.height]);
    return t;
  }

  async addTexture(url, opts = {}) {
    const img = await createImageBitmap(await (await fetch(url, { cache: 'no-store' })).blob());
    const slot = this.textures.length;
    this.textures[slot] = this._uploadBitmap(img, !!(opts && opts.srgb));
    this.createMaterialGroups();
    return slot;
  }

  async loadGltf(jsonUrl, binUrl) {
    const [jres, bres] = await Promise.all([
      fetch(jsonUrl, { cache: 'no-store' }), fetch(binUrl, { cache: 'no-store' }),
    ]);
    const jb = new Uint8Array(await jres.arrayBuffer());
    const bb = new Uint8Array(await bres.arrayBuffer());
    const jn = Math.max(jb.length, 4), bn = Math.max(bb.length, 4);
    const jp = this.e.blood_alloc(jn, 16) >>> 0, bp = this.e.blood_alloc(bn, 16) >>> 0;
    if (!jp || !bp) throw new Error('blood_alloc failed (gltf buffers)');
    new Uint8Array(this.e.memory.buffer, jp, jb.length).set(jb);
    new Uint8Array(this.e.memory.buffer, bp, bb.length).set(bb);
    this._colsBase = this.meshCount | 0;
    const total = this.e.wl_gltf_load(jp, jb.length, bp, bb.length, this.gp, ABI.GEO_FLOATS) >>> 0;
    this.e.blood_free(jp, jn);
    this.e.blood_free(bp, bn);
    this.refreshViews();
    this.meshCount = total;
    if (total > 0) {
      const doc = JSON.parse(new TextDecoder().decode(jb));
      const imgs = doc.images || [];
      const base = new URL(jsonUrl, location.href);
      const bitmaps = await Promise.all(imgs.map(async (im) => {
        if (!im.uri || im.uri.startsWith('data:')) return null;
        const r = await fetch(new URL(im.uri, base).href);
        return await createImageBitmap(await r.blob());
      }));
      // G14.7: host-side COLOR_0 extraction (per mesh, Float32Array vec4; meshes without colours use white)
      {
        const accs = doc.accessors || [], bvs = doc.bufferViews || [];
        const dv = new DataView(bb.buffer, bb.byteOffset, bb.byteLength);
        const readCol = (ai) => {
          const a = accs[ai];
          if (!a || (a.type !== 'VEC4' && a.type !== 'VEC3')) return null;
          const comps = a.type === 'VEC4' ? 4 : 3, ct = a.componentType, bv = bvs[a.bufferView];
          if (!bv || (ct !== 5126 && ct !== 5121 && ct !== 5123)) return null;
          const sz = ct === 5126 ? 4 : ct === 5123 ? 2 : 1;
          const stride = bv.byteStride || comps * sz, o0 = (bv.byteOffset || 0) + (a.byteOffset || 0);
          const out = new Float32Array(a.count * 4); out.fill(1);
          for (let i = 0; i < a.count; i++) for (let c = 0; c < comps; c++) {
            const o = o0 + i * stride + c * sz;
            out[i * 4 + c] = ct === 5126 ? dv.getFloat32(o, true) : ct === 5121 ? dv.getUint8(o) / 255 : dv.getUint16(o, true) / 65535;
          }
          return out;
        };
        this.meshCols = this.meshCols || {};
        let mk = this._colsBase | 0;
        for (const mesh of (doc.meshes || [])) for (const prim of (mesh.primitives || [])) {
          const attrs = prim.attributes || {};
          if (attrs.COLOR_0 != null) {
            const arr = readCol(attrs.COLOR_0);
            const pa = accs[attrs.POSITION];
            if (arr && pa && arr.length === (pa.count | 0) * 4) this.meshCols[mk] = arr;
          }
          mk++;
        }
      }
      this.initGpu(this.canvas);
      for (let i = 0; i < bitmaps.length; i++) {
        if (bitmaps[i]) this.textures[i + 1] = this._uploadBitmap(bitmaps[i]);
      }
      this.createMaterialGroups();
    }
    return total;
  }

  /** (Re)build the whole GPU pipeline state from the geo region. */
  initGpu(canvas) {
    this.canvas = canvas;
    const device = this.device;
    this.ctx = canvas.getContext('webgpu');
    this.ctx.configure({ device, format: this.format, alphaMode: 'opaque' });

    const module = device.createShaderModule({ code: WGSL });
    const bgl0 = device.createBindGroupLayout({ entries: [
      { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
      { binding: 1, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'read-only-storage' } },
      { binding: 2, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'read-only-storage' } },
    ]});
    const bgl1 = device.createBindGroupLayout({ entries: [
      { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
      { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
      { binding: 2, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } },
      { binding: 3, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
      { binding: 4, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
      { binding: 5, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
      { binding: 6, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
      { binding: 7, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
      { binding: 8, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth' } },
      { binding: 9, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'comparison' } },
    ]});
    this.l0 = bgl0; this.l1 = bgl1;
    const pipeDesc = {
      layout: device.createPipelineLayout({ bindGroupLayouts: [bgl0, bgl1] }),
      vertex: {
        module, entryPoint: 'vs',
        buffers: [
          { arrayStride: 32, attributes: [
            { shaderLocation: 0, offset: 0, format: 'float32x3' },   // pos
            { shaderLocation: 1, offset: 12, format: 'float32x3' },  // nrm
            { shaderLocation: 2, offset: 24, format: 'float32x2' },  // uv
          ]},
          { arrayStride: 16, stepMode: 'instance', attributes: [
            { shaderLocation: 3, offset: 0, format: 'float32x3' },   // instance pos
            { shaderLocation: 4, offset: 12, format: 'float32' },    // slot
          ]},
          { arrayStride: 16, stepMode: 'vertex', attributes: [
            { shaderLocation: 5, offset: 0, format: 'float32x4' },   // G14.7: vertex colour
          ]},
        ],
      },
      fragment: { module, entryPoint: 'fs', targets: [{ format: this.format }] },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less-equal' },
    };
    this._pipeBase = pipeDesc;
    this.pipeline = device.createRenderPipeline(pipeDesc);
    this._pipeCache = new Map();
    this._pipeCache.set('none:0:0', this.pipeline);
    this.matSide = this.matSide || [];
    this.matBias = this.matBias || [];

    // globals: vp (16) + lights (44) + ambient (4) + tone (4) = 272 bytes
    this.globalsBuf = device.createBuffer({ size: 448, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.gf = new Float32Array(112);
    // static per-slot storage: ENT_CAP * 12 f32
    this.staticBuf = device.createBuffer({ size: ABI.ENT_CAP * 12 * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(this.staticBuf, 0,
      this.state.subarray(ABI.STATIC_BASE, ABI.STATIC_BASE + ABI.ENT_CAP * ABI.STATIC_STRIDE));
    this.paletteBuf = device.createBuffer({ size: ABI.MAX_BONES * 16 * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.group0 = device.createBindGroup({ layout: bgl0, entries: [
      { binding: 0, resource: { buffer: this.globalsBuf } },
      { binding: 1, resource: { buffer: this.staticBuf } },
      { binding: 2, resource: { buffer: this.paletteBuf } },
    ]});
    this.instanceBuf = device.createBuffer({ size: ABI.MAX_INST_FLOATS * 4, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    this.sampler = device.createSampler({
      magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge',
    });

    // default 1x1 white texture at slot 0 (rebuilt on every initGpu)
    const wt = device.createTexture({ size: [1, 1], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    device.queue.writeTexture({ texture: wt }, new Uint8Array([255, 255, 255, 255]), { bytesPerRow: 4, rowsPerImage: 1 }, [1, 1]);
    const keep = this.textures || [];
    this.textures = [wt];
    for (let i = 1; i < keep.length; i++) if (keep[i]) this.textures[i] = keep[i];

    // meshes
    this.meshes = [];
    const meshCount = this.geo[ABI.G_MESH_COUNT] | 0;
    for (let m = 0; m < meshCount; m++) {
      const ho = ABI.G_MESH_TBL + m * ABI.MESH_HDR;
      const voff = this.geo[ho + ABI.MESH_VOFF] | 0;
      const vcount = this.geo[ho + ABI.MESH_VCOUNT] | 0;
      const ioff = this.geo[ho + ABI.MESH_IOFF] | 0;
      const icount = this.geo[ho + ABI.MESH_ICOUNT] | 0;
      const vbo = device.createBuffer({ size: vcount * 32, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
      device.queue.writeBuffer(vbo, 0, this.geo.subarray(voff, voff + vcount * 8));
      const idx = new Uint16Array(Math.ceil(icount / 2) * 2);   // pad to 4-byte size for writeBuffer
      const words = new Uint32Array(this.e.memory.buffer, this.gp + ioff * 4, Math.ceil(icount / 2));
      for (let k = 0; k < icount; k++) idx[k] = (k & 1) ? (words[k >> 1] >>> 16) : (words[k >> 1] & 0xffff);
      const ibo = device.createBuffer({ size: Math.max(4, idx.byteLength), usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
      device.queue.writeBuffer(ibo, 0, idx);
      let colVbo = null;
      const cc = (this.meshCols && this.meshCols[m]) || null;
      if (cc && cc.length === vcount * 4) {
        colVbo = device.createBuffer({ size: Math.max(16, cc.byteLength), usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
        device.queue.writeBuffer(colVbo, 0, cc);
      }
      this.meshes.push({ vbo, ibo, idxCount: icount, vcount, colVbo });
      if (vcount > (this._maxV || 0)) this._maxV = vcount;
    }
    {
      const n = this._maxV || 0;
      if (n > 0) {
        const ones = new Float32Array(n * 4); ones.fill(1);
        this.whiteColBuf = device.createBuffer({ size: n * 16, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
        device.queue.writeBuffer(this.whiteColBuf, 0, ones);
      }
    }
    // G15-rem: shadow depth texture (lazy: created on setShadows(true)) + comparison sampler + depth-only pipeline
    this.shadowSampler = device.createSampler({ compare: 'less', magFilter: 'linear', minFilter: 'linear' });
    this._dummyShadowView = device.createTexture({ size: [1, 1], format: 'depth32float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING }).createView();
    this.shadowPipe = device.createRenderPipeline({
      layout: device.createPipelineLayout({ bindGroupLayouts: [bgl0] }),
      vertex: {
        module, entryPoint: 'vsShadow',
        buffers: [
          { arrayStride: 32, stepMode: 'vertex', attributes: [
            { shaderLocation: 0, offset: 0, format: 'float32x3' },
            { shaderLocation: 1, offset: 12, format: 'float32x3' },
            { shaderLocation: 2, offset: 24, format: 'float32x2' },
          ]},
          { arrayStride: 16, stepMode: 'instance', attributes: [
            { shaderLocation: 3, offset: 0, format: 'float32x3' },
            { shaderLocation: 4, offset: 12, format: 'float32' },
          ]},
          { arrayStride: 16, stepMode: 'vertex', attributes: [
            { shaderLocation: 5, offset: 0, format: 'float32x4' },
          ]},
        ],
      },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' },
    });
    this._makeDepth(canvas.width || 1, canvas.height || 1);
    this.createMaterialGroups();
  }

  /** G14.6: pipeline variant cache — cull mode ('none'|'back'|'front') + depth bias (polygonOffset). */
  getPipeline(cull = 'none', bias = 0, slope = 0, blend = false, samples = 1) {
    const key = cull + ':' + bias + ':' + slope + (blend ? ':b' : '') + ':m' + samples;
    let pl = this._pipeCache.get(key);
    if (pl) return pl;
    const device = this.device;
    const base = this._pipeBase;
    pl = device.createRenderPipeline(Object.assign({}, base, {
      ...(samples > 1 ? { multisample: { count: samples } } : {}),
      primitive: { topology: 'triangle-list', cullMode: cull },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less-equal', depthBias: bias, depthBiasSlopeScale: slope },
      ...(blend ? { fragment: Object.assign({}, base.fragment, { targets: [{ format: this.format, blend: {
        color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
        alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
      } }] }) } : {}),
    }));
    this._pipeCache.set(key, pl);
    return pl;
  }
  createMaterialGroups() {
    const device = this.device;
    const keepU = this.matU || [];
    this.matGroups = [];
    this.matU = [];
    this.matBufs = [];
    const matCount = this.geo[ABI.G_MAT_COUNT] | 0;
    for (let m = 0; m < matCount; m++) {
      const o = ABI.G_MAT_TBL + m * ABI.MAT_HDR;
      const prev = keepU[m];
      const u = prev || new Float32Array(32);
      if (!prev) {
        u[0] = this.geo[o + ABI.MAT_R]; u[1] = this.geo[o + ABI.MAT_G]; u[2] = this.geo[o + ABI.MAT_B];
        u[3] = this.geo[o + ABI.MAT_SPEC_POW];
        u[4] = this.geo[o + ABI.MAT_SPEC_INT];
        u[18] = 1; u[19] = 1; u[20] = 1;   // matD repeat = (1,1), matE = (cos 1, sin 0) -> identity
      u[27] = 1;                        // mapF.w = opacity default 1
      }
      this.matU[m] = u;
      const buf = device.createBuffer({ size: 128, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      device.queue.writeBuffer(buf, 0, u);
      this.matBufs[m] = buf;
      const texIx = this.geo[o + ABI.MAT_TEX] | 0;
      const tex = this.textures[texIx] || this.textures[0];
      const maps = (this.matMaps && this.matMaps[m]) || {};
      const white = this.textures[0];
      this.matGroups[m] = device.createBindGroup({ layout: this.l1, entries: [
        { binding: 0, resource: { buffer: buf } },
        { binding: 1, resource: tex.createView() },
        { binding: 2, resource: this.sampler },
        { binding: 3, resource: (this.textures[maps.mr] || white).createView() },
        { binding: 4, resource: (this.textures[maps.ao] || white).createView() },
        { binding: 5, resource: (this.textures[maps.emis] || white).createView() },
        { binding: 6, resource: (this.textures[maps.nrm] || white).createView() },
        { binding: 7, resource: (this.textures[maps.env] || white).createView() },
        { binding: 8, resource: this._shadowView || this._dummyShadowView },
        { binding: 9, resource: this.shadowSampler },
      ]});
    }
  }

  /** M12 P1: ambient light (rgb), default [0,0,0]. */
  setAmbient(r, g, b) { this.ambient = [r, g, b]; return this; }
  /** M12 P2: tone mapping (ACES approx + gamma 2.2) with exposure; off by default. */
  setToneMapping(on, exposure = 1.0, mode = 'aces') {
    const MODES = { aces: 1, reinhard: 2, cineon: 3, agx: 4, neutral: 5, linear: 6 };
    this.toneOn = !!on; this.toneExposure = exposure;
    this.toneMode = typeof mode === 'number' ? mode : (MODES[mode] || 1);
    return this;
  }
  /** G14.5: FogExp2 density (0 = off) + fog colour. */
  setFogExp2(density, color) { this.fogExp2 = density || 0; if (color) this.fogCol = color; return this; }
  setFogColor(r, g, b) { this.fogCol = [r, g, b]; return this; }
  /** M12 P6a: hemisphere env light (top/bottom colours blended by world normal.y). */
  setEnv(top, bottom) { this.envTop = top; this.envBot = bottom; this.envOn = true; return this; }
  /** G14.3: sampler controls (wrap modes, filter, anisotropy) — recreates the sampler + material bind groups. */
  setSampler(opts = {}) {
    const gpu = navigator.gpu, device = this.device;
    const wrap = (w) => (w === 'clamp' ? 'clamp-to-edge' : w === 'mirror' ? 'mirror-repeat' : 'repeat');
    this.sampler = device.createSampler({
      addressModeU: wrap(opts.wrapS || opts.wrap || 'repeat'), addressModeV: wrap(opts.wrapT || opts.wrap || 'repeat'),
      magFilter: opts.filter === 'nearest' ? 'nearest' : 'linear',
      minFilter: opts.filter === 'nearest' ? 'nearest' : (opts.filter === 'linear' ? 'linear' : 'linear'),
      mipmapFilter: opts.filter === 'nearest' ? 'nearest' : 'linear',
      maxAnisotropy: opts.aniso !== undefined ? opts.aniso : 1,
    });
    this.createMaterialGroups();
    return this;
  }
  /** G14: material controls on the WebGPU host — kind ('phong'|'basic'|'lambert'|'depth'), emissive rgb, emissiveIntensity. */
  setMaterial(m, opts = {}) {
    const KIND = { phong: 0, basic: 1, lambert: 2, toon: 3, matcap: 4, normal: 5, depth: 6, standard: 7, physical: 8, distance: 6 };
    const u = this.matU && this.matU[m];
    if (!u) return this;
    if (opts.kind !== undefined) u[8] = KIND[opts.kind] !== undefined ? KIND[opts.kind] : 0;
    if (opts.emissive !== undefined) { const e = opts.emissive; u[12] = e[0]; u[13] = e[1]; u[14] = e[2]; if (u[15] === 0 && (e[0] + e[1] + e[2]) > 0) u[15] = 1; }
    if (opts.emissiveIntensity !== undefined) u[15] = opts.emissiveIntensity;
    if (opts.color !== undefined) { u[0] = opts.color[0]; u[1] = opts.color[1]; u[2] = opts.color[2]; }
    if (opts.metalness !== undefined) u[5] = opts.metalness;
    if (opts.envIntensity !== undefined) u[7] = opts.envIntensity;
    if (opts.roughness !== undefined) u[6] = opts.roughness;
    if (opts.alphaTest !== undefined) u[9] = opts.alphaTest;
    if (opts.opacity !== undefined) u[27] = opts.opacity;
    if (opts.transparent !== undefined) { this.matTransp = this.matTransp || []; this.matTransp[m] = !!opts.transparent; }
    if (opts.clearcoat !== undefined) u[10] = opts.clearcoat;
    if (opts.sheen !== undefined) u[11] = opts.sheen;
    if (opts.maps !== undefined) {
      this.matMaps = this.matMaps || [];
      const mm = this.matMaps[m] = this.matMaps[m] || {};
      for (const k of ['mr', 'ao', 'emis', 'nrm', 'env']) if (opts.maps[k] !== undefined) { mm[k] = opts.maps[k] | 0; if (opts.maps[k]) this.createMaterialGroups(); }
      u[24] = mm.mr ? 1 : 0; u[25] = mm.ao ? 1 : 0; u[26] = mm.emis ? 1 : 0; u[28] = mm.nrm ? 1 : 0; u[29] = mm.env ? 1 : 0;
    }
    if (opts.side !== undefined) {
      this.matSide[m] = opts.side === 'double' ? 'none' : (opts.side === 'front' ? 'front' : 'back');
    }
    if (opts.polygonOffset !== undefined) {
      const po = opts.polygonOffset || [0, 0];
      this.matBias[m] = po;
    }
    if (opts.uvTransform !== undefined) {
      const t = opts.uvTransform || {};
      const off = t.offset || [0, 0], rep = t.repeat || [1, 1], rot = t.rotation || 0;
      u[16] = off[0]; u[17] = off[1]; u[18] = rep[0]; u[19] = rep[1];
      u[20] = Math.cos(rot); u[21] = Math.sin(rot);
    }
    this.device.queue.writeBuffer(this.matBufs[m], 0, u);
    return this;
  }
  material(m) {
    const u = this.matU && this.matU[m];
    if (!u) return null;
    const kind = ['phong', 'basic', 'lambert', 'toon', 'matcap', 'normal', 'depth', 'standard', 'physical'][u[8] | 0] || 'phong';
    return { kind: kind, emissive: [u[12], u[13], u[14]], emissiveIntensity: u[15], metalness: u[5], roughness: u[6], alphaTest: u[9], clearcoat: u[10], sheen: u[11], opacity: u[27], transparent: !!(this.matTransp && this.matTransp[m]), uvTransform: { offset: [u[16], u[17]], repeat: [u[18], u[19]], rotation: Math.atan2(u[21], u[20]) }, maps: { mr: u[24] > 0.5, ao: u[25] > 0.5, emis: u[26] > 0.5, nrm: u[28] > 0.5, env: u[29] > 0.5 }, envIntensity: u[7], side: (this.matSide && this.matSide[m]) || 'none', polygonOffset: (this.matBias && this.matBias[m]) || [0, 0] };
  }

  /** Cull + emit in the kernel, then record one instanced drawIndexed per command. */
  render() {
    if (!this.ctx) return 0;
    const n = this.e.wl_render(this.sp, ABI.STATE_FLOATS, this.vp, ABI.VIEW_FLOATS, this.dp, ABI.DRAWLIST_FLOATS, this.gp, ABI.GEO_FLOATS);
    const device = this.device, q = device.queue;
    this.gf.set(this.view.subarray(ABI.V_VP, ABI.V_VP + 16), 0);
    this.gf.set(this.view.subarray(ABI.V_LIGHTS, ABI.V_LIGHTS + ABI.LIGHTS_FLOATS), 16);
    if (this.pointLights !== undefined) {
      const pl = this.pointLights || [];
      this.gf[24] = Math.min(4, pl.length); this.gf[25] = 0; this.gf[26] = 0; this.gf[27] = 0;
      for (let k = 0; k < 4; k++) {
        const o = 28 + k * 8, l = pl[k];
        if (l) {
          const p = l.pos || [0, 0, 0], c = l.color || [1, 1, 1];
          this.gf[o] = p[0]; this.gf[o + 1] = p[1]; this.gf[o + 2] = p[2]; this.gf[o + 3] = l.range !== undefined ? l.range : 10;
          this.gf[o + 4] = c[0]; this.gf[o + 5] = c[1]; this.gf[o + 6] = c[2]; this.gf[o + 7] = l.intensity !== undefined ? l.intensity : 1;
        } else { this.gf[o] = 0; this.gf[o + 1] = 0; this.gf[o + 2] = 0; this.gf[o + 3] = 1; this.gf[o + 4] = 0; this.gf[o + 5] = 0; this.gf[o + 6] = 0; this.gf[o + 7] = 0; }
      }
    }
    this.gf[60] = this.ambient[0]; this.gf[61] = this.ambient[1]; this.gf[62] = this.ambient[2]; this.gf[63] = 0;
    this.gf[64] = this.toneOn ? 1 : 0; this.gf[65] = this.toneExposure; this.gf[66] = this.toneMode || 1; this.gf[67] = 0;
    this.gf[68] = this.envTop[0]; this.gf[69] = this.envTop[1]; this.gf[70] = this.envTop[2]; this.gf[71] = this.envOn ? 1 : 0;
    this.gf[72] = this.envBot[0]; this.gf[73] = this.envBot[1]; this.gf[74] = this.envBot[2]; this.gf[75] = 0;
    const ce = this.camEye || [0, 0, 0];
    this.gf[76] = ce[0]; this.gf[77] = ce[1]; this.gf[78] = ce[2]; this.gf[79] = 1;
    const fc = this.fogCol || [0, 0, 0];
    this.gf[80] = fc[0]; this.gf[81] = fc[1]; this.gf[82] = fc[2]; this.gf[83] = 0;
    this.gf[84] = this.fogExp2 || 0; this.gf[85] = 0; this.gf[86] = 0; this.gf[87] = 0;
    if (this.shadows && this._shadowView) {
      const ly = ABI.V_LIGHTS;
      let dx = this.view[ly], dy = this.view[ly + 1], dz = this.view[ly + 2];
      let dl = Math.hypot(dx, dy, dz) || 1; dx /= dl; dy /= dl; dz /= dl;
      const svp = this._shadowMatrix(dx, dy, dz);
      this.gf.set(svp, 88);
      this.gf[104] = 1; this.gf[105] = 1 / this.shadowSize; this.gf[106] = this.shadowBias; this.gf[107] = this.shadowNormalBias || 0;
    } else { this.gf[104] = 0; this.gf[105] = 0; this.gf[106] = 0; this.gf[107] = 0; }
    this.gf[108] = this.logDepthFc || 0; this.gf[109] = this.shadows ? (this.shadowMode || 0) : 0; this.gf[110] = this.shadows && this.shadowRadius !== undefined ? this.shadowRadius : 1; this.gf[111] = 0;
    q.writeBuffer(this.globalsBuf, 0, this.gf);
    q.writeBuffer(this.paletteBuf, 0, this.state.subarray(ABI.PALETTE_BASE, ABI.PALETTE_BASE + ABI.MAX_BONES * 16));
    const dmin = this.state[ABI.H_DIRTY_MIN] | 0, dmax = this.state[ABI.H_DIRTY_MAX] | 0;
    if (dmax > dmin) {
      q.writeBuffer(this.staticBuf, dmin * 12 * 4,
        this.state.subarray(ABI.STATIC_BASE + dmin * 12, ABI.STATIC_BASE + dmax * 12));
      this.state[ABI.H_DIRTY_MIN] = ABI.ENT_CAP;
      this.state[ABI.H_DIRTY_MAX] = 0;
    }
    if (n > 0) q.writeBuffer(this.instanceBuf, 0, this.dl.subarray(ABI.D_INST, ABI.D_INST + n * ABI.INST_STRIDE));

    const rt = this._rt || null;
    const target = rt ? rt.tex : (this._target || this.ctx.getCurrentTexture());
    const depthV = rt ? rt.depthView : this._depthView;
    const MS = (rt && rt.samples > 1) ? rt.samples : 1;
    const tw = rt ? rt.w : (this._targetW || this.canvas.width), th = rt ? rt.h : (this._targetH || this.canvas.height);
    const enc = device.createCommandEncoder();
    if (this.shadows && this._shadowView && n > 0 && (this.shadowAutoUpdate !== false || this._shadowDirty)) {
      this._shadowDirty = false;
      const sp = enc.beginRenderPass({
        colorAttachments: [],
        depthStencilAttachment: { view: this._shadowView, depthClearValue: 1.0, depthLoadOp: 'clear', depthStoreOp: 'store' },
      });
      sp.setPipeline(this.shadowPipe);
      sp.setBindGroup(0, this.group0);
      const scmds = this.dl[ABI.D_CMD_COUNT] | 0;
      for (let c = 0; c < scmds; c++) {
        const o = ABI.D_CMDS + c * ABI.CMD_STRIDE;
        const meshIx = this.dl[o + 1] | 0, first = this.dl[o + 3] | 0, count = this.dl[o + 4] | 0;
        const mesh = this.meshes[meshIx];
        if (!mesh || count <= 0) continue;
        sp.setVertexBuffer(0, mesh.vbo);
        sp.setVertexBuffer(1, this.instanceBuf, first * 16);
        sp.setVertexBuffer(2, mesh.colVbo || this.whiteColBuf, 0, mesh.vcount * 16);
        sp.setIndexBuffer(mesh.ibo, 'uint16');
        sp.drawIndexed(mesh.idxCount, count);
      }
      sp.end();
    }
    const pass = enc.beginRenderPass({
      colorAttachments: (rt && rt.mrt > 1) ? rt.views.map((v) => ({
        view: v,
        clearValue: { r: 0.043, g: 0.047, b: 0.063, a: 1 },
        loadOp: 'clear', storeOp: 'store',
      })) : [{
        view: (rt && rt.samples > 1) ? rt.msaaView : target.createView(),
        ...((rt && rt.samples > 1) ? { resolveTarget: rt.view } : {}),
        clearValue: { r: 0.043, g: 0.047, b: 0.063, a: 1 },
        loadOp: 'clear', storeOp: 'store',
      }],
      depthStencilAttachment: {
        view: depthV,
        depthClearValue: 1.0, depthLoadOp: 'clear', depthStoreOp: 'store',
      },
    });
    if (this._scissor) { const sc = this._scissor; pass.setScissorRect(sc.x, Math.max(0, th - (sc.y + sc.h)), Math.max(1, sc.w), Math.max(1, sc.h)); }
    if (this._viewport) { const v = this._viewport; pass.setViewport(v.x, Math.max(0, th - (v.y + v.h)), Math.max(1, v.w), Math.max(1, v.h), 0, 1); }
    if (this.sky) {
      this._ensureSky();
      const k = this._skyData, sk = this.sky;
      k.set(this._inv4(this.view.subarray(ABI.V_VP, ABI.V_VP + 16)), 0);
      k[16] = sk.top[0]; k[17] = sk.top[1]; k[18] = sk.top[2]; k[19] = 0;
      k[20] = sk.horizon[0]; k[21] = sk.horizon[1]; k[22] = sk.horizon[2]; k[23] = 0;
      k[24] = sk.ground[0]; k[25] = sk.ground[1]; k[26] = sk.ground[2]; k[27] = 0;
      k[28] = sk.sunDir[0]; k[29] = sk.sunDir[1]; k[30] = sk.sunDir[2]; k[31] = sk.sunSize;
      k[32] = sk.sunColor[0]; k[33] = sk.sunColor[1]; k[34] = sk.sunColor[2]; k[35] = 0;
      const ce2 = this.camEye || [0, 0, 0];
      k[36] = ce2[0]; k[37] = ce2[1]; k[38] = ce2[2]; k[39] = 1;
      k[40] = tw; k[41] = th; k[42] = 0; k[43] = 0;
      q.writeBuffer(this._skyBuf, 0, k);
      pass.setPipeline(this._skyPipe);
      pass.setBindGroup(0, this._skyGroup);
      pass.draw(3);
      this._curPipe = null;
    }
    if (n > 0) {
      const basePl = (rt && rt.mrt > 1) ? this._mrtPipeline(rt.mrt) : (MS > 1 ? this._msaaBase(MS) : this.pipeline);
      pass.setPipeline(basePl);
      this._curPipe = basePl;
      pass.setBindGroup(0, this.group0);
      const cmds = this.dl[ABI.D_CMD_COUNT] | 0;
      const tr = [];
      for (let c = 0; c < cmds; c++) {
        const o = ABI.D_CMDS + c * ABI.CMD_STRIDE;
        const meshIx = this.dl[o + 1] | 0, first = this.dl[o + 3] | 0, count = this.dl[o + 4] | 0;
        const mesh = this.meshes[meshIx];
        if (!mesh || count <= 0) continue;
        const matIx = this.geo[ABI.G_MESH_TBL + meshIx * ABI.MESH_HDR + ABI.MESH_MAT] | 0;
        if (this.matTransp && this.matTransp[matIx]) { tr.push({ o, meshIx, first, count, matIx }); continue; }
        {
          const cull = (this.matSide && this.matSide[matIx]) || 'none';
          const po = (this.matBias && this.matBias[matIx]) || null;
          const def = (cull === 'none' && !po);
          const pl = def ? (this.logDepthFc > 0 ? this._logPipeline() : basePl) : this.getPipeline(cull, po ? po[1] | 0 : 0, po ? po[0] : 0, false, MS);
          if (pl !== this._curPipe) { pass.setPipeline(pl); this._curPipe = pl; }
        }
        pass.setBindGroup(1, this.matGroups[matIx] || this.matGroups[0]);
        pass.setVertexBuffer(0, mesh.vbo);
        pass.setVertexBuffer(1, this.instanceBuf, first * 16);
        pass.setVertexBuffer(2, mesh.colVbo || this.whiteColBuf, 0, mesh.vcount * 16);
        pass.setIndexBuffer(mesh.ibo, 'uint16');
        pass.drawIndexed(mesh.idxCount, count);
      }
      if (tr.length) {
        // G15-rem: alpha-blended pass, back-to-front by instance distance from the camera
        const ce = this.camEye || [0, 0, 0];
        for (const t of tr) {
          const io = ABI.D_INST + t.first * ABI.INST_STRIDE;
          const dx = this.dl[io] - ce[0], dy = this.dl[io + 1] - ce[1], dz = this.dl[io + 2] - ce[2];
          t.d = dx * dx + dy * dy + dz * dz;
        }
        tr.sort((a, b) => b.d - a.d);
        for (const t of tr) {
          const mesh = this.meshes[t.meshIx];
          const cull = (this.matSide && this.matSide[t.matIx]) || 'none';
          const pl = this.getPipeline(cull, 0, 0, true, MS);
          if (pl !== this._curPipe) { pass.setPipeline(pl); this._curPipe = pl; }
          pass.setBindGroup(1, this.matGroups[t.matIx] || this.matGroups[0]);
          pass.setVertexBuffer(0, mesh.vbo);
          pass.setVertexBuffer(1, this.instanceBuf, t.first * 16);
          pass.setVertexBuffer(2, mesh.colVbo || this.whiteColBuf, 0, mesh.vcount * 16);
          pass.setIndexBuffer(mesh.ibo, 'uint16');
          pass.drawIndexed(mesh.idxCount, t.count);
        }
      }
    }
    if (n > 0 && this._lineBufs && this._lineBufs.length) {
      this._ensureLinePipe();
      pass.setPipeline(this._linePipe);
      pass.setBindGroup(0, this.group0);
      for (const lb of this._lineBufs) {
        pass.setVertexBuffer(0, lb.buf);
        pass.draw(lb.count);
      }
      this._curPipe = null;
    }
    pass.end();
    q.submit([enc.finish()]);
    return n;
  }

  /** Golden-image hash — async (WebGPU readback needs mapAsync). Same scene as
   *  the WebGL2 host: seed 1, 60 steps, 256x256, FNV-1a over RGBA (bottom-up). */
  /** G15-rem: procedural sky (gradient top/horizon/ground + sun disc). { top, horizon, ground, sunDir, sunColor, sunSize }. */
  setSky(o = {}) {
    if (!o) { this.sky = null; return this; }
    this.sky = {
      top: o.top || [0.12, 0.2, 0.45], horizon: o.horizon || [0.6, 0.55, 0.5], ground: o.ground || [0.05, 0.05, 0.06],
      sunDir: o.sunDir || [0.3, 0.2, -0.9], sunColor: o.sunColor || [1, 0.95, 0.85], sunSize: o.sunSize !== undefined ? o.sunSize : 0.9994,
    };
    return this;
  }
  _ensureSky() {
    if (this._skyPipe) return;
    const device = this.device;
    const code = `
struct SkyU { invVP: mat4x4<f32>, top: vec4<f32>, hor: vec4<f32>, gnd: vec4<f32>, sun: vec4<f32>, sunC: vec4<f32>, cam: vec4<f32>, res: vec4<f32> };
@group(0) @binding(0) var<uniform> K: SkyU;
@vertex fn svs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4<f32> {
  var p = array<vec2<f32>, 3>(vec2<f32>(-1.0, -1.0), vec2<f32>(3.0, -1.0), vec2<f32>(-1.0, 3.0));
  return vec4<f32>(p[i], 0.0, 1.0);
}
@fragment fn sfs(@builtin(position) p: vec4<f32>) -> @location(0) vec4<f32> {
  let ndc = vec2<f32>(p.x / K.res.x * 2.0 - 1.0, p.y / K.res.y * 2.0 - 1.0);
  let pf = K.invVP * vec4<f32>(ndc, 1.0, 1.0);
  let dir = normalize(pf.xyz / pf.w - K.cam.xyz);
  let h = clamp(dir.y, -1.0, 1.0);
  var c = mix(K.hor.rgb, K.top.rgb, clamp(pow(max(h, 0.0), 0.45), 0.0, 1.0));
  c = mix(K.gnd.rgb, c, clamp(pow(max(-h, 0.0) * 4.0 + 1.0, 0.0), 0.0, 1.0));
  if (h < 0.0) { c = mix(K.hor.rgb, K.gnd.rgb, clamp(pow(-h, 0.45), 0.0, 1.0)); }
  let sd = normalize(K.sun.xyz);
  let d = dot(normalize(dir), sd);
  let disc = smoothstep(K.sun.w, K.sun.w + (1.0 - K.sun.w) * 0.5 + 1e-5, d);
  let glow = pow(max(d, 0.0), 64.0) * 0.35;
  return vec4<f32>(c + K.sunC.rgb * (disc * 2.0 + glow), 1.0);
}`;
    const module = device.createShaderModule({ code });
    const bgl = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } }] });
    this._skyBuf = device.createBuffer({ size: 176, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this._skyData = new Float32Array(44);
    this._skyGroup = device.createBindGroup({ layout: bgl, entries: [{ binding: 0, resource: { buffer: this._skyBuf } }] });
    this._skyPipe = device.createRenderPipeline({
      layout: device.createPipelineLayout({ bindGroupLayouts: [bgl] }),
      vertex: { module, entryPoint: 'svs' },
      fragment: { module, entryPoint: 'sfs', targets: [{ format: this.format }] },
      primitive: { topology: 'triangle-list' },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: false, depthCompare: 'always' },
    });
  }
  /** Invert a column-major 4x4. */
  _inv4(m) {
    const a = m, inv = new Float32Array(16);
    const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3], a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
    const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11], a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];
    const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10;
    const b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12;
    const b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30;
    const b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
    let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
    if (!det) return inv;
    det = 1 / det;
    inv[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det; inv[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
    inv[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det; inv[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
    inv[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det; inv[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
    inv[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det; inv[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
    inv[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det; inv[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
    inv[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det; inv[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
    inv[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det; inv[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
    inv[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det; inv[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
    return inv;
  }

  /** G15-rem (WGSL): GPGPU ping-pong — two RGBA8 targets, a custom fragment runs per step reading the
   *  previous state via `t` (plus `s` sampler); `init` fragment seeds the first target.
   *  Fragment contract: `@fragment fn pfs(@builtin(position) p: vec4<f32>) -> @location(0) vec4<f32>`. */
  createGPGPU(w, h, opts = {}) {
    if (!opts.fragment) throw new Error('createGPGPU: opts.fragment required');
    const rtA = this.addRenderTarget(w, h), rtB = this.addRenderTarget(w, h);
    const g = { w, h, cur: rtA, next: rtB };
    if (opts.init) { this.renderPost(rtA, { target: rtB, fragment: opts.init }); const t = g.cur; g.cur = g.next; g.next = t; }
    return {
      width: w, height: h,
      step: () => { this.renderPost(g.cur, { target: g.next, fragment: opts.fragment }); const t = g.cur; g.cur = g.next; g.next = t; return this; },
      read: (x = 0, y = 0, wd = w, ht = h) => this.readRenderTarget(g.cur, x, y, wd, ht),
      target: () => g.cur,
    };
  }

  /** G15-rem (WGSL): bloom chain — bright-pass (reduced scale) -> separable Gaussian blur (H+V) -> additive
   *  composite. Params { threshold=0.8, intensity=0.6, radius=1.0, scale=0.5, target }. */
  renderBloom(srcRt, opts = {}) {
    const th = opts.threshold !== undefined ? opts.threshold : 0.8;
    const inten = opts.intensity !== undefined ? opts.intensity : 0.6;
    const rad = opts.radius !== undefined ? opts.radius : 1.0;
    const sc = opts.scale !== undefined ? opts.scale : 0.5;
    const bw = Math.max(1, Math.round(srcRt.w * sc)), bh = Math.max(1, Math.round(srcRt.h * sc));
    if (!this._bloomRt) this._bloomRt = {};
    const pool = this._bloomRt;
    const getRT = (k) => { let r = pool[k]; if (!r || r.w !== bw || r.h !== bh) { r = pool[k] = this.addRenderTarget(bw, bh); } return r; };
    const rBright = getRT('bright'), rA = getRT('a'), rB = getRT('b');
    const brightF = `@fragment fn pfs(@builtin(position) p: vec4<f32>) -> @location(0) vec4<f32> {\n` +
      `  let uv = p.xy / vec2<f32>(textureDimensions(t));\n  let c = textureSample(t, s, uv).rgb;\n` +
      `  let l = dot(c, vec3<f32>(0.299, 0.587, 0.114));\n  let k = clamp((l - ${th.toFixed(5)}) * 4.0, 0.0, 1.0);\n  return vec4<f32>(c * k, 1.0);\n}\n`;
    const blurF = (dx, dy) => `@fragment fn pfs(@builtin(position) p: vec4<f32>) -> @location(0) vec4<f32> {\n` +
      `  let uv = p.xy / vec2<f32>(textureDimensions(t));\n  let tx = 1.0 / vec2<f32>(textureDimensions(t));\n` +
      `  let d = vec2<f32>(${dx.toFixed(5)}, ${dy.toFixed(5)}) * tx * ${(rad * 1.0).toFixed(5)};\n` +
      `  var c = textureSample(t, s, uv).rgb * 0.316;\n` +
      `  c = c + (textureSample(t, s, uv + d).rgb + textureSample(t, s, uv - d).rgb) * 0.227;\n` +
      `  c = c + (textureSample(t, s, uv + d * 2.0).rgb + textureSample(t, s, uv - d * 2.0).rgb) * 0.070;\n` +
      `  return vec4<f32>(c, 1.0);\n}\n`;
    const compF = `@fragment fn pfs(@builtin(position) p: vec4<f32>) -> @location(0) vec4<f32> {\n` +
      `  let uv = p.xy / vec2<f32>(textureDimensions(t));\n` +
      `  let c = textureSample(t, s, uv).rgb;\n  let b = textureSample(t2, s, uv).rgb;\n` +
      `  return vec4<f32>(c + b * ${inten.toFixed(5)}, 1.0);\n}\n`;
    this.renderPost(srcRt, { target: rBright, fragment: brightF });
    this.renderPost(rBright, { target: rA, fragment: blurF(1, 0) });
    this.renderPost(rA, { target: rB, fragment: blurF(0, 1) });
    this.renderPost(srcRt, { target: opts.target || null, fragment: compF, src2: rB });
    return this;
  }

  /** G15-rem (WGSL): fullscreen post pass. Draws srcRt (or the bound target via renderTo) to `opts.target`
   *  (an RT) or the canvas, with the default passthrough fragment or a custom WGSL `opts.fragment`
   *  (source for `@fragment fn pfs(@builtin(position) p: vec4<f32>) -> @location(0) vec4<f32>`, free to use `t`, `s`, `textureDimensions(t)`). */
  renderPost(srcRt, opts = {}) {
    const device = this.device;
    if (!this._postHdr) {
      this._postHdr = `@group(0) @binding(0) var t: texture_2d<f32>;\n@group(0) @binding(1) var s: sampler;\n@group(0) @binding(2) var t2: texture_2d<f32>;\n@vertex fn pvs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4<f32> {\n  var p = array<vec2<f32>, 3>(vec2<f32>(-1.0, -1.0), vec2<f32>(3.0, -1.0), vec2<f32>(-1.0, 3.0));\n  return vec4<f32>(p[i], 0.0, 1.0);\n}\n`;
      this._postDefFrag = `@fragment fn pfs(@builtin(position) p: vec4<f32>) -> @location(0) vec4<f32> {\n  let uv = p.xy / vec2<f32>(textureDimensions(t));\n  return textureSample(t, s, uv);\n}\n`;
      this._postSampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
      this._postBgl = device.createBindGroupLayout({ entries: [
        { binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } },
        { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
      ]});
      this._postLayout = device.createPipelineLayout({ bindGroupLayouts: [this._postBgl] });
      this._postCache = new Map();
    }
    const frag = opts.fragment || this._postDefFrag;
    let entry = this._postCache.get(frag);
    if (!entry) {
      const module = device.createShaderModule({ code: this._postHdr + frag });
      const pipeline = device.createRenderPipeline({
        layout: this._postLayout,
        vertex: { module, entryPoint: 'pvs' },
        fragment: { module, entryPoint: 'pfs', targets: [{ format: this.format }] },
        primitive: { topology: 'triangle-list' },
        depthStencil: { format: 'depth24plus', depthWriteEnabled: false, depthCompare: 'always' },
      });
      entry = { pipeline };
      this._postCache.set(frag, entry);
    }
    const bindGroup = device.createBindGroup({ layout: this._postBgl, entries: [
      { binding: 0, resource: srcRt.view },
      { binding: 1, resource: this._postSampler },
      { binding: 2, resource: (opts.src2 || srcRt).view },
    ]});
    const out = opts.target || null;
    const target = out ? out.tex : (this._rt ? this._rt.tex : (this._target || this.ctx.getCurrentTexture()));
    const depthV = out ? out.depthView : (this._rt ? this._rt.depthView : this._depthView);
    const enc = device.createCommandEncoder();
    const pass = enc.beginRenderPass({
      colorAttachments: [{ view: target.createView(), clearValue: { r: 0, g: 0, b: 0, a: 1 }, loadOp: 'clear', storeOp: 'store' }],
      depthStencilAttachment: { view: depthV, depthClearValue: 1.0, depthLoadOp: 'clear', depthStoreOp: 'store' },
    });
    pass.setPipeline(entry.pipeline);
    pass.setBindGroup(0, bindGroup);
    pass.draw(3);
    pass.end();
    device.queue.submit([enc.finish()]);
    this._curPipe = null;
    return this;
  }

  /** G15-rem: line overlays (replaces the list). items: { a:[x,y,z], b:[x,y,z], color:[r,g,b] }. */
  setLines(list = []) {
    if (this._lineBufs) { for (const b of this._lineBufs) b.buf.destroy(); }
    this._lineBufs = [];
    const device = this.device;
    const segs = [];
    for (const l of (list || [])) {
      const c = l.color || [1, 1, 1];
      segs.push(l.a[0], l.a[1], l.a[2], c[0], c[1], c[2], l.b[0], l.b[1], l.b[2], c[0], c[1], c[2]);
    }
    if (!segs.length) return this;
    const arr = new Float32Array(segs);
    const buf = device.createBuffer({ size: arr.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(buf, 0, arr);
    this._lineBufs.push({ buf, count: arr.length / 6 });
    return this;
  }
  _ensureLinePipe() {
    if (this._linePipe) return;
    const device = this.device;
    const code = `struct Globals { vp: mat4x4<f32>, ld: array<vec4<f32>, 11>, amb: vec4<f32>, tone: vec4<f32>, env: vec4<f32>, envBot: vec4<f32>, cam: vec4<f32>, fogC: vec4<f32>, fogE: vec4<f32>, shadowVP: mat4x4<f32>, shadowP: vec4<f32>, logD: vec4<f32> };
@group(0) @binding(0) var<uniform> G: Globals;
struct LineOut { @builtin(position) pos: vec4<f32>, @location(0) col: vec3<f32> };
@vertex fn lvs(@location(0) p: vec3<f32>, @location(1) c: vec3<f32>) -> LineOut {
  var o: LineOut; o.pos = G.vp * vec4<f32>(p, 1.0); o.col = c; return o;
}
@fragment fn lfs(i: LineOut) -> @location(0) vec4<f32> { return vec4<f32>(i.col, 1.0); }`;
    const module = device.createShaderModule({ code });
    this._linePipe = device.createRenderPipeline({
      layout: device.createPipelineLayout({ bindGroupLayouts: [this.l0] }),
      vertex: { module, entryPoint: 'lvs', buffers: [{ arrayStride: 24, stepMode: 'vertex', attributes: [
        { shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'float32x3' },
      ]}]},
      fragment: { module, entryPoint: 'lfs', targets: [{ format: this.format }] },
      primitive: { topology: 'line-list' },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: false, depthCompare: 'less-equal' },
    });
  }

  /** G15-rem: point lights (up to 4) written into G.ld[2..10] (count, pos+range, colour+intensity). */
  setLights(cfg = {}) {
    const pts = (cfg.points || []).slice();
    // G15-rem: RectAreaLight approximation (same as the GL host's stand-in: point at the rect centre,
    // intensity scaled by rect area * 0.25; NOT an LTC integral).
    for (const r of (cfg.rects || [])) {
      const w = r.width !== undefined ? r.width : 1, h = r.height !== undefined ? r.height : 1;
      const k = (r.intensity !== undefined ? r.intensity : 1) * w * h * 0.25;
      pts.push({ pos: r.pos, color: r.color || [1, 1, 1], intensity: k, range: r.range !== undefined ? r.range : 12 });
    }
    this.pointLights = pts.slice(0, 4);
    return this;
  }
  setAmbient(r, g, b) { this.ambient = [r, g, b]; return this; }
  /** G15-rem: logarithmic depth (separate FS entrypoint writing gl_FragDepth + VS z remap). far = 0 disables. */
  setLogarithmicDepth(far) {
    this.logDepthFar = far || 0;
    this.logDepthFc = far ? 2 / Math.log2(far + 1) : 0;
    this._curPipe = null;
    return this;
  }
  _mrtPipeline(n) {
    const key = 'mrt:' + n;
    const c = this._pipeCache || (this._pipeCache = new Map());
    let pl = c.get(key);
    if (!pl) {
      const base = this._pipeBase;
      pl = this.device.createRenderPipeline(Object.assign({}, base, {
        fragment: { module: base.fragment.module, entryPoint: 'fsMRT', targets: Array.from({ length: n }, () => ({ format: this.format })) },
      }));
      c.set(key, pl);
    }
    return pl;
  }
  _msaaBase(samples) {
    const base = this._pipeBase;
    const key = 'base:m' + samples;
    const c = this._pipeCache || (this._pipeCache = new Map());
    let pl = c.get(key);
    if (!pl) { pl = this.device.createRenderPipeline(Object.assign({}, base, { multisample: { count: samples } })); c.set(key, pl); }
    return pl;
  }
  _logPipeline() {
    if (this._logPipe) return this._logPipe;
    const base = this._pipeBase;
    this._logPipe = this.device.createRenderPipeline(Object.assign({}, base, {
      fragment: Object.assign({}, base.fragment, { entryPoint: 'fsLog' }),
    }));
    return this._logPipe;
  }
  /** G15-rem: sun shadow map (depth-only pass + 3x3 PCF in the FS). opts { size, bias }. */
  setShadows(on, opts = {}) {
    this.shadows = !!on;
    if (opts.size) this.shadowSize = opts.size | 0;
    if (opts.bias !== undefined) this.shadowBias = opts.bias;
    if (opts.normalBias !== undefined) this.shadowNormalBias = opts.normalBias;
    if (opts.mode !== undefined) this.shadowMode = opts.mode === 'basic' || opts.mode === 0 ? 0 : 1;
    else if (this.shadowMode === undefined) this.shadowMode = 1;
    if (opts.autoUpdate !== undefined) this.shadowAutoUpdate = !!opts.autoUpdate;
    if (opts.radius !== undefined) this.shadowRadius = opts.radius;
    this._shadowDirty = true;
    if (this.shadows && !this._shadowView) {
      const size = this.shadowSize || 1024;
      this.shadowSize = size;
      this._shadowTex = this.device.createTexture({ size: [size, size], format: 'depth32float',
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC });
      this._shadowView = this._shadowTex.createView();
      this.createMaterialGroups();
    }
    return this;
  }
  /** Light view-projection (WebGPU ortho, z in [0,1]) around the origin looking along -dir. */
  _shadowMatrix(dx, dy, dz) {
    const ex = dx * 35, ey = dy * 35, ez = dz * 35;
    let ux = 0, uy = 1, uz = 0;
    if (Math.abs(dy) > 0.95) { ux = 0; uy = 0; uz = 1; }
    // z axis = normalize(eye) (points from target to light), x = normalize(cross(up, z)), y = cross(z, x)
    let zx = dx, zy = dy, zz = dz;
    let xx = uy * zz - uz * zy, xy = uz * zx - ux * zz, xz = ux * zy - uy * zx;
    let xl = Math.hypot(xx, xy, xz) || 1; xx /= xl; xy /= xl; xz /= xl;
    const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    const tx = -(xx * ex + xy * ey + xz * ez), ty = -(yx * ex + yy * ey + yz * ez), tz = -(zx * ex + zy * ey + zz * ez);
    const n = 1, f = 90, r = 25, b = -25, t = 25, l = -25;
    const P = [2 / (r - l), 0, 0, 0, 0, 2 / (t - b), 0, 0, 0, 0, 1 / (n - f), 0, -(r + l) / (r - l), -(t + b) / (t - b), n / (n - f), 1];
    const V = [xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0, tx, ty, tz, 1];
    const out = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let rr = 0; rr < 4; rr++) {
      out[c * 4 + rr] = P[rr] * V[c * 4] + P[4 + rr] * V[c * 4 + 1] + P[8 + rr] * V[c * 4 + 2] + P[12 + rr] * V[c * 4 + 3];
    }
    return out;
  }
  /** G15-rem (WGSL): offscreen colour+depth render target. */
  addRenderTarget(w, h, opts = {}) {
    const device = this.device;
    const samples = Math.max(1, opts.samples | 0 || 1);
    const tex = device.createTexture({ size: [w, h], format: this.format,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC | GPUTextureUsage.TEXTURE_BINDING });
    const depth = device.createTexture({ size: [w, h], format: 'depth24plus', usage: GPUTextureUsage.RENDER_ATTACHMENT });
    const rt = { w, h, samples, tex, view: tex.createView(), depth, depthView: depth.createView() };
    const mrt = Math.max(1, Math.min(4, opts.mrt | 0 || 1));
    if (mrt > 1) {
      rt.mrt = mrt; rt.texs = [tex]; rt.views = [rt.view];
      for (let i = 1; i < mrt; i++) {
        const t = device.createTexture({ size: [w, h], format: this.format,
          usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC | GPUTextureUsage.TEXTURE_BINDING });
        rt.texs.push(t); rt.views.push(t.createView());
      }
    }
    if (samples > 1) {
      // G15-rem: MSAA colour + depth, resolved into `tex` at pass end
      rt.msaaTex = device.createTexture({ size: [w, h], format: this.format, sampleCount: samples, usage: GPUTextureUsage.RENDER_ATTACHMENT });
      rt.msaaView = rt.msaaTex.createView();
      rt.msaaDepth = device.createTexture({ size: [w, h], format: 'depth24plus', sampleCount: samples, usage: GPUTextureUsage.RENDER_ATTACHMENT });
      rt.depthView = rt.msaaDepth.createView();
    }
    return rt;
  }
  /** Bind (or clear with null) an offscreen render target for subsequent render() calls. */
  renderTo(rt) {
    this._rt = rt || null;
    if (rt) this.view[ABI.V_ASPECT] = rt.w / rt.h;
    return this;
  }
  /** G15-rem (WGSL): scissor / viewport in GL bottom-up pixel coords (null clears). */
  setScissor(x, y, w, h) { this._scissor = (x === null || x === undefined) ? null : { x: x | 0, y: y | 0, w: w | 0, h: h | 0 }; return this; }
  setViewport(x, y, w, h) { this._viewport = (x === null || x === undefined) ? null : { x: x | 0, y: y | 0, w: w | 0, h: h | 0 }; return this; }
  /** G15-rem (WGSL): read RGBA8 pixels back from a render target (GL row order: bottom-up). */
  async readRenderTarget(rt, x = 0, y = 0, w = rt.w, h = rt.h, att = 0) {
    const srcTex = (rt.mrt > 1 && rt.texs[att]) ? rt.texs[att] : rt.tex;
    const device = this.device;
    w = Math.max(1, Math.min(w | 0, rt.w)); h = Math.max(1, Math.min(h | 0, rt.h));
    x = Math.max(0, Math.min(x | 0, rt.w - w)); y = Math.max(0, Math.min(y | 0, rt.h - h));
    const bpr = Math.ceil(rt.w * 4 / 256) * 256;
    const buf = device.createBuffer({ size: bpr * rt.h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = device.createCommandEncoder();
    enc.copyTextureToBuffer({ texture: srcTex }, { buffer: buf, bytesPerRow: bpr }, [rt.w, rt.h]);
    device.queue.submit([enc.finish()]);
    await buf.mapAsync(GPUMapMode.READ);
    const raw = new Uint8Array(buf.getMappedRange());
    const out = new Uint8Array(w * h * 4);
    const bgra = this.format === 'bgra8unorm';
    for (let ry = 0; ry < h; ry++) {
      const srcRow = (rt.h - 1 - (y + ry)) * bpr;      // GL bottom-up order: first returned row = lowest y
      const dstRow = ry * w * 4;
      for (let rx = 0; rx < w; rx++) {
        const o = srcRow + (x + rx) * 4, d = dstRow + rx * 4;
        if (bgra) { out[d] = raw[o + 2]; out[d + 1] = raw[o + 1]; out[d + 2] = raw[o]; out[d + 3] = raw[o + 3]; }
        else { out[d] = raw[o]; out[d + 1] = raw[o + 1]; out[d + 2] = raw[o + 2]; out[d + 3] = raw[o + 3]; }
      }
    }
    buf.unmap(); buf.destroy();
    return { width: w, height: h, data: out };
  }
  async golden(wpx = 256, hpx = 256) {
    const device = this.device;
    const saveW = this.canvas.width, saveH = this.canvas.height;
    const tex = device.createTexture({
      size: [wpx, hpx], format: this.format,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
    });
    const depth = device.createTexture({ size: [wpx, hpx], format: 'depth24plus', usage: GPUTextureUsage.RENDER_ATTACHMENT });
    const savedDepth = this._depthView;
    this._depthView = depth.createView();
    this._target = tex; this._targetW = wpx; this._targetH = hpx;
    this.view[ABI.V_ASPECT] = wpx / hpx;
    this.reset(1);
    for (let i = 0; i < 60; i++) { this.step(0.0167); this.render(); }
    this._target = null; this._targetW = 0; this._targetH = 0;
    this._depthView = savedDepth;
    depth.destroy();
    const bpr = Math.ceil(wpx * 4 / 256) * 256;
    const buf = device.createBuffer({ size: bpr * hpx, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = device.createCommandEncoder();
    enc.copyTextureToBuffer({ texture: tex }, { buffer: buf, bytesPerRow: bpr }, [wpx, hpx]);
    device.queue.submit([enc.finish()]);
    await buf.mapAsync(GPUMapMode.READ);
    const raw = new Uint8Array(buf.getMappedRange());
    let h = 0xcbf29ce484222325n;
    const P = 0x100000001b3n, M = (1n << 64n) - 1n;
    const bgra = this.format === 'bgra8unorm';
    for (let y = hpx - 1; y >= 0; y--) {            // bottom-up like gl.readPixels
      const row = y * bpr;
      for (let x = 0; x < wpx; x++) {
        const o = row + x * 4;
        if (bgra) {
          h = ((h ^ BigInt(raw[o + 2])) * P) & M;
          h = ((h ^ BigInt(raw[o + 1])) * P) & M;
          h = ((h ^ BigInt(raw[o])) * P) & M;
          h = ((h ^ BigInt(raw[o + 3])) * P) & M;
        } else {
          for (let c = 0; c < 4; c++) h = ((h ^ BigInt(raw[o + c])) * P) & M;
        }
      }
    }
    buf.unmap();
    buf.destroy();
    tex.destroy();
    this.canvas.width = saveW; this.canvas.height = saveH;
    this.view[ABI.V_ASPECT] = saveW / saveH;
    this._makeDepth(saveW, saveH);
    return '0x' + h.toString(16);
  }
}
