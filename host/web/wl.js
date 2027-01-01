// weblood host shell — engine host (ABI v7).
//
// Loads the kernel wasm, owns the five ABI regions (state, input, view,
// drawlist, geo), uploads the kernel-built geometry registry as VAOs, renders
// the draw-list with WebGL2 GPU instancing per mesh command (projection and
// lighting on the GPU), and feeds input into the input region.
//
// The numbers below mirror kernel/scene/caps.blood — keep all three in sync
// (here, caps.blood, docs/ABI.md) and bump wl_version on any change.
import { computeVertexNormals } from './wl_geo.js';
import { parseOBJ, parseMTL, parseSTL, parsePLY } from './wl_loaders.js';
import { AnimationMixer, createTween } from './wl_anim.js';
import { Raycaster } from './wl_pick.js?v=2';
import { OrbitControls, TrackballControls, PointerLockControls } from './wl_controls.js?v=1';
const _fsin = (x) => { let r = x - 6.2831853 * Math.trunc(x * 0.15915494); if (r > 3.14159265) r -= 6.2831853; else if (r < -3.14159265) r += 6.2831853; const a = r < 0 ? -r : r; const y = a > 1.5707963 ? 3.14159265 - a : a; const y2 = y * y; const s = y * (1 - y2 * (0.16666667 - y2 * 0.008333333)); return r < 0 ? -s : s; };
const _fcos = (x) => _fsin(x + 1.5707963);

export const ABI = {
  VERSION: 31,
  // ABI 25 ECS regions (allocated lazily by ecsLoad(); mirrors kernel/ecs constants)
  ECS_CAP: 65536,
  ECS_EVT_CAP: 1024,
  ECS_CMD_CAP: 65536,
  ECS_COMP_COUNT: 13,
  ECS_RES_COUNT: 4,
  ECS_EVT_COUNT: 2,
  STATE_FLOATS: 19400480, INPUT_FLOATS: 16, VIEW_FLOATS: 96, DRAWLIST_FLOATS: 2129936,
  GEO_FLOATS: 8388608, MAX_GEO_FLOATS: 8388608, DEFAULT_GEO_FLOATS: 16384,
  // state header (absolute f32 offsets)
  H_DIST: 0, H_SPEED: 1, H_PLAYER_X: 2, H_TARGET_LANE: 3, H_SPAWN_INDEX: 4,
  H_ALIVE: 5, H_FRAME: 6, H_ACC: 7, H_CAP: 8, H_SEED: 9, H_PREV_KEYS: 10,
  H_ACTIVE: 11, H_VISIBLE: 12, H_PLAYER_H: 13,
  H_DENSE_N: 17, H_DIRTY_MIN: 18, H_DIRTY_MAX: 19, H_EV_COUNT: 20, H_ANIM_T: 21, H_ANIM_W: 26,
  H_SCENE_GEN: 22, H_DLIST_GEN: 23, H_DLIST_VIEWH: 24, H_DLIST_FRESH: 25,
  PALETTE_BASE: 19398944, MAX_BONES: 64,
  EVENTS_BASE: 19398688, EV_MAX: 64, EV_STRIDE: 4,
  STATIC_BASE: 13107232, STATIC_STRIDE: 12, ENT_CAP: 524288, ENT_FLAGS: 10485792,
  ENT_DATA: 32, ENT_STRIDE: 20, E_QUAT_X: 3, E_SCALE_X: 7, E_MESH: 10,
  G_ANIM_BASE: 3, G_ANIM_DUR: 4, G_SKIN_JOINTS: 5, G_NODE_COUNT: 6, G_TRACK_COUNT: 7,
  // draw-list
  D_CMD_COUNT: 0, D_INST_COUNT: 1, D_CMDS: 16, CMD_STRIDE: 8, D_INST: 32784, INST_STRIDE: 4,
  MAX_INST_FLOATS: 524288 * 4,
  // view (input part) + output blocks
  V_EYE: 0, V_TARGET: 3, V_UP: 6, V_FOV: 9, V_ASPECT: 10, V_NEAR: 11, V_FAR: 12,
  V_TIME: 13, V_FRAME: 14, V_VP: 16, V_LIGHTS: 32, LIGHTS_FLOATS: 44,
  // input
  I_KEYS: 0, I_PTR_X: 1, I_PTR_Y: 2, I_PAD_X: 4, I_PAD_Y: 5,
  KEY_LEFT: 1, KEY_RIGHT: 2, KEY_RESTART: 4, KEY_ESC: 8, KEY_UP: 16, KEY_DOWN: 32,
  // geo registry
  G_MESH_COUNT: 0, G_MAT_COUNT: 1, G_MESH_TBL: 8, MESH_HDR: 8,
  MAX_MESH: 4096, G_MAT_TBL: 32776, MAT_HDR: 8, G_DATA: 65544,
  MESH_VOFF: 0, MESH_VCOUNT: 1, MESH_IOFF: 2, MESH_ICOUNT: 3, MESH_MAT: 4, MESH_RADIUS: 5, MESH_SKIN: 6, MESH_SKIN_OFF: 7,
  VERT_STRIDE: 8, SKIN_STRIDE: 8,
  MAT_R: 0, MAT_G: 1, MAT_B: 2, MAT_SPEC_POW: 3, MAT_SPEC_INT: 4, MAT_TEX: 5,
};

export class Weblood {
  /** Load the kernel wasm and bind it to a canvas (WebGL2). */
  static async load(canvas, opts = {}) {
    const _t0 = performance.now();
    const res = await fetch(opts.wasmUrl || new URL('./wl.wasm', import.meta.url), { cache: 'no-store' });
    const _t1 = performance.now();
    const { instance } = await WebAssembly.instantiate(await res.arrayBuffer());
    const _t2 = performance.now();
    const w = new Weblood();
    w.e = instance.exports;
    if (w.e.__wasm_call_ctors) w.e.__wasm_call_ctors();
    w.abi = w.e.wl_version();
    w.sp = w.e.blood_alloc(ABI.STATE_FLOATS * 4, 16) >>> 0;
    w.ip = w.e.blood_alloc(ABI.INPUT_FLOATS * 4, 16) >>> 0;
    w.vp = w.e.blood_alloc(ABI.VIEW_FLOATS * 4, 16) >>> 0;
    w.dp = w.e.blood_alloc(ABI.DRAWLIST_FLOATS * 4, 16) >>> 0;
    w.geoCap = Math.min(Math.max(opts.geoFloats || ABI.DEFAULT_GEO_FLOATS, ABI.G_DATA + 131072), ABI.MAX_GEO_FLOATS);
    w.gp = w.e.blood_alloc(w.geoCap * 4, 16) >>> 0;
    if (!w.sp || !w.ip || !w.vp || !w.dp || !w.gp) throw new Error('blood_alloc failed');
    w.refreshViews();
    w.input.fill(0);
    w.view.fill(0);
    w.keys = 0;
    w.setCamera([0, 1.0, -4.0], [0, 0.3, 10.0], [0, 1, 0], 1.0472, 0.3, 60.0);
    w.meshCount = w.e.wl_geo_build(w.gp, w.geoCap);
    const _t3 = performance.now();
    w.initGL(canvas);
    w._tGL0 = _t3; w._tGL3 = performance.now();
    w.loadTiming = { fetchMs: +(_t1 - _t0).toFixed(1), instantiateMs: +(_t2 - _t1).toFixed(1), preGLMs: +(_t3 - _t2).toFixed(1), initGLMs: 0, afterGLMs: 0 };
    w.canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); w.contextLost = true; });
    w.canvas.addEventListener('webglcontextrestored', () => {
      w.contextLost = false;
      w.refreshViews();     // memory may have moved; regions live in wasm linear memory
      w.initGL(w.canvas);   // rebuild program, buffers, VAOs from the same geo region
    });
    w._stateVirgin = true;
    w.reset(opts.seed ?? 1);
    if (w.loadTiming) { w.loadTiming.initGLMs = +(w._tGL3 - w._tGL0).toFixed(1); w.loadTiming.afterGLMs = +(performance.now() - w._tGL3).toFixed(1); delete w._tGL3; delete w._tGL0; }
    return w;
  }

  /** (Re)create typed-array views over the wasm memory regions. */
  refreshViews() {
    const buf = this.e.memory.buffer;
    this.state = new Float32Array(buf, this.sp, ABI.STATE_FLOATS);
    this.input = new Float32Array(buf, this.ip, ABI.INPUT_FLOATS);
    this.view = new Float32Array(buf, this.vp, ABI.VIEW_FLOATS);
    this.dl = new Float32Array(buf, this.dp, ABI.DRAWLIST_FLOATS);
    this.geo = new Float32Array(buf, this.gp, this.geoCap);
  }

  setCamera(eye, target, up, fov, near, far) {
    this.ortho = null;
    this.camEye = [eye[0], eye[1], eye[2]];
    this.camTarget = [target[0], target[1], target[2]];
    this.camUp = [up[0], up[1], up[2]];
    this.camFov = fov;
    const v = this.view;
    v[ABI.V_EYE] = eye[0]; v[ABI.V_EYE + 1] = eye[1]; v[ABI.V_EYE + 2] = eye[2];
    v[ABI.V_TARGET] = target[0]; v[ABI.V_TARGET + 1] = target[1]; v[ABI.V_TARGET + 2] = target[2];
    v[ABI.V_UP] = up[0]; v[ABI.V_UP + 1] = up[1]; v[ABI.V_UP + 2] = up[2];
    v[ABI.V_FOV] = fov; v[ABI.V_NEAR] = near; v[ABI.V_FAR] = far;
    if (!v[ABI.V_ASPECT]) v[ABI.V_ASPECT] = 1.5;
  }
  /** G4: orthographic camera. Kernel culling runs on a wide perspective frustum; the host overrides VP with the ortho matrix. */
  setCameraOrtho(eye, target, up, left, right, bottom, top, near, far) {
    this.setCamera(eye, target, up, 2.9, 0.01, 1000);
    this.ortho = { eye, target, up, left, right, bottom, top, near, far };
    this._invalidateDlist();
    return this;
  }
  /** G4: per-material/per-layer layers mask: draw only when (material.layers & camLayers) != 0. */
  setCameraLayers(mask) { this.camLayers = mask >>> 0; this._invalidateDlist(); return this; }
  /** G4: world-space clipping planes (<=4): [{normal:[nx,ny,nz], constant:d}] keeps n.p + d >= 0. */
  setClippingPlanes(planes) { this.clipPlanes = planes || []; this._invalidateDlist(); return this; }
  /** G4: bind all main-program uniform locations for prog (used for the base program and the log-depth variant). */
  _initUniformLocs(prog) {
    const gl = this.gl;
    gl.useProgram(prog);
    this.prog = prog;
    this.uVp = gl.getUniformLocation(prog, 'u_vp');
    this.uLd = gl.getUniformLocation(prog, 'u_ld');
    this.uMatA = gl.getUniformLocation(prog, 'u_matA');
    this.uMatB = gl.getUniformLocation(prog, 'u_matB');
    this.uStatic = gl.getUniformLocation(prog, 'u_static');
    gl.uniform1i(this.uStatic, 0);
    this.uTex = gl.getUniformLocation(prog, 'u_tex');
    gl.uniform1i(this.uTex, 1);
    this.uBones = gl.getUniformLocation(prog, 'u_bones');
    this.uFog = gl.getUniformLocation(prog, 'u_fog');
    this.uFogNear = gl.getUniformLocation(prog, 'u_fogNear');
    this.uFogLin = gl.getUniformLocation(prog, 'u_fogLin');
    this.uAmbient = gl.getUniformLocation(prog, 'u_ambient');
    this.uEnvTop = gl.getUniformLocation(prog, 'u_envTop');
    this.uEnvBot = gl.getUniformLocation(prog, 'u_envBot');
    this.uEnvOn = gl.getUniformLocation(prog, 'u_envOn');
    this.uEnvMap = gl.getUniformLocation(prog, 'u_envMap');
    this.uEnvMapOn = gl.getUniformLocation(prog, 'u_envMapOn');
    this.uEnvCube = gl.getUniformLocation(prog, 'u_envCube');
    this.uEnvCubeOn = gl.getUniformLocation(prog, 'u_envCubeOn');
    if (this.uEnvCube) gl.uniform1i(this.uEnvCube, 14);
    this.uShadowVp = gl.getUniformLocation(prog, 'u_shadowVp');
    this.uShadowMap = gl.getUniformLocation(prog, 'u_shadowMap');
    if (this.uShadowMap) gl.uniform1i(this.uShadowMap, 3);
    this.uShadowOn = gl.getUniformLocation(prog, 'u_shadowOn');
    this.uShadowTexel = gl.getUniformLocation(prog, 'u_shadowTexel');
    this.uAoMap = gl.getUniformLocation(prog, 'u_aoMap');
    this.uEmisMap = gl.getUniformLocation(prog, 'u_emisMap');
    // assign every sampler its unit up front: an unassigned sampler2D defaults to unit 0 and collides with
    // u_static (sampler2DArray, unit 0) -> validateProgram fails ('two textures of different types use the same
    // sampler location') and EVERY drawElementsInstanced fails with GL_INVALID_OPERATION (1282) until a
    // material with that map first binds it. (Found via the three-compat games / untextured materials.)
    if (this.uAoMap) gl.uniform1i(this.uAoMap, 4);
    if (this.uEmisMap) gl.uniform1i(this.uEmisMap, 5);
    if (this.uEnvMap) gl.uniform1i(this.uEnvMap, 5);
    this.uMapB = gl.getUniformLocation(prog, 'u_mapB');
    this.uEmis = gl.getUniformLocation(prog, 'u_emis');
    this.uKind = gl.getUniformLocation(prog, 'u_kind');
    this.uMatC = gl.getUniformLocation(prog, 'u_matC');
    this.uMatD = gl.getUniformLocation(prog, 'u_matD');
    this.uMapOn = gl.getUniformLocation(prog, 'u_mapOn');
    this.uCamPos = gl.getUniformLocation(prog, 'u_camPos');
    this.uBumpMap = gl.getUniformLocation(prog, 'u_bumpMap');
    this.uAlphaMap = gl.getUniformLocation(prog, 'u_alphaMap');
    this.uMatcapMap = gl.getUniformLocation(prog, 'u_matcapMap');
    gl.uniform1i(this.uBumpMap, 8); gl.uniform1i(this.uAlphaMap, 9); gl.uniform1i(this.uMatcapMap, 10);
    this.uBumpScale = gl.getUniformLocation(prog, 'u_bumpScale');
    this.uDispScale = gl.getUniformLocation(prog, 'u_dispScale');
    this.uDispMap = gl.getUniformLocation(prog, 'u_dispMap');
    gl.uniform1i(this.uDispMap, 11);
    this.uMatEnvMap = gl.getUniformLocation(prog, 'u_matEnvMap');
    this.uMatEnvOn = gl.getUniformLocation(prog, 'u_matEnvOn');
    gl.uniform1i(this.uMatEnvMap, 12);
    this.uMatE = gl.getUniformLocation(prog, 'u_matE');
    this.uMatMRMap = gl.getUniformLocation(prog, 'u_matMRMap');
    gl.uniform1i(this.uMatMRMap, 13);
    this.uUvA = gl.getUniformLocation(prog, 'u_uvA');
    this.uUvB = gl.getUniformLocation(prog, 'u_uvB');
    this.uNrmMap = gl.getUniformLocation(prog, 'u_nrmMap');
    gl.uniform1i(this.uNrmMap, 6);
    this.uNrmOn = gl.getUniformLocation(prog, 'u_nrmOn');
    this.uTone = gl.getUniformLocation(prog, 'u_tone');
    this.uOpacity = gl.getUniformLocation(prog, 'u_opacity');
    this.uToneMode = gl.getUniformLocation(prog, 'u_toneMode');
    this.uFogExp2 = gl.getUniformLocation(prog, 'u_fogExp2');
    this.uExposure = gl.getUniformLocation(prog, 'u_exposure');
    this.uOutEnc = gl.getUniformLocation(prog, 'u_outEnc');
    this.uShadowMode = gl.getUniformLocation(prog, 'u_shadowMode');
    this.uShadowBias = gl.getUniformLocation(prog, 'u_shadowBias');
    this.uShadowRadius = gl.getUniformLocation(prog, 'u_shadowRadius');
    this.uShadowNormalBias = gl.getUniformLocation(prog, 'u_shadowNormalBias');
    const ul = (n) => gl.getUniformLocation(prog, n) || gl.getUniformLocation(prog, n + '[0]');
    this.uPointPos = ul('u_pointPos'); this.uPointCol = ul('u_pointCol');
    this.uSpotPos = ul('u_spotPos'); this.uSpotDir = ul('u_spotDir'); this.uSpotCol = ul('u_spotCol'); this.uSpotAtt = ul('u_spotAtt');
    this.uLightCounts = gl.getUniformLocation(prog, 'u_lightCounts');
    this.uClipPlanes = ul('u_clipPlanes');
    this.uClipCount = gl.getUniformLocation(prog, 'u_clipCount');
    this.uLogDepthFC = gl.getUniformLocation(prog, 'u_logDepthFC');
    this.uMorph = gl.getUniformLocation(prog, 'u_morph');
    this.uProbeSH = ul('u_probeSH');
    this.uProbeOn = gl.getUniformLocation(prog, 'u_probeOn');
    if (this.mapsEnabled === undefined) this.mapsEnabled = false;
    if (this.toneMapping === undefined) this.toneMapping = false;
    if (this.exposure === undefined) this.exposure = 1.0;
    if (!this.matExtra) this.matExtra = [];
    if (!this.ambient) this.ambient = [0, 0, 0];
    if (!this.camEye) this.camEye = [0, 0, 0];   // keep the camera across initGL rebuilds (addGeometry)
    if (!this.matDB) this.matDB = [];
    this._cullOn = false; this._polyOn = false;
    if (!this.envTop) { this.envTop = [0, 0, 0]; this.envBot = [0, 0, 0]; this.envOn = 0; }
    if (this.envMapSlot === undefined) { this.envMapSlot = -1; this.envMapOn = 0; }
    this.uFogCol = gl.getUniformLocation(prog, 'u_fogCol');
    if (!this.fogFar) { this.fogFar = 46.0; this.fogCol = [0.043, 0.047, 0.063]; this.clearCol = [0.043, 0.047, 0.063]; }
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);

    // dynamic instance buffer: 4 floats per instance (x, y, z, slot)
    this.ibo = gl.createBuffer();
    this._instCap = 4096;   // lazy: grows on demand in the instance upload
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ibo);
    gl.bufferData(gl.ARRAY_BUFFER, this._instCap * 16, gl.DYNAMIC_DRAW);

    // static per-slot data as a 3 x ENT_CAP RGBA32F texture (quat | scale | tint)
  }
  _resetUniformCache() {
    this._uc = { vp: new Float32Array(16).fill(NaN), ld: new Float32Array(ABI.LIGHTS_FLOATS).fill(NaN), fog: NaN, fogCol: null, amb: null, envOn: -1, envTop: null, envBot: null, envMapOn: -1, envMapSlot: -2, tone: -1, exp: -1, emis: -1, shOn: -1 };
    this._lastMat = -1;
  }

  /** G4: logarithmic depth buffer for a given far plane (pass 0/null to disable). */
  setLogarithmicDepth(far) {
    const fc = (far && far > 0) ? (2.0 / Math.log2(far + 1.0)) : 0;
    this.logDepthFC = fc;
    const gl = this.gl;
    if (fc > 0) {
      if (!this._logProg) {
        // separate program variant: only the log-depth FS writes gl_FragDepth (its presence alone changes the
        // default render on ANGLE/Metal, so the base program must stay free of it)
        const marker = '        if (u_kind == 0) {';
        const mi = this._fsSrc.indexOf(marker);
        const fsLog = this._fsSrc.slice(0, mi) + '        if (u_logDepthFC > 0.0 && v_lz > 0.0) gl_FragDepth = log2(v_lz) * u_logDepthFC * 0.5;\n' + this._fsSrc.slice(mi);
        const sh = (t, src) => { const x = gl.createShader(t); gl.shaderSource(x, src); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
        const prog = gl.createProgram();
        gl.attachShader(prog, sh(gl.VERTEX_SHADER, this._vsSrc));
        gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, fsLog));
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
        this._logProg = prog;
      }
      if (this.prog !== this._logProg) { this._initUniformLocs(this._logProg); this._resetUniformCache(); }
    } else if (this.prog !== this._baseProg) {
      this._initUniformLocs(this._baseProg);
      this._resetUniformCache();
    }
    this._invalidateDlist();
    return this;
  }

  /** Resize the canvas backing store: cssW × cssH at devicePixelRatio dpr. */
  resize(cssW, cssH, dpr = 1) {
    this.canvas.width = Math.max(1, Math.round(cssW * dpr));
    this.canvas.height = Math.max(1, Math.round(cssH * dpr));
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height); this._vpW = -1;
    this.view[ABI.V_ASPECT] = this.canvas.width / this.canvas.height;
  }

  /** Fresh world (also reachable with the restart key bit). */
  reset(seed = 1) {
    // fresh wasm memory is already zero: the first reset skips the 77 MB fill(0)
    if (!this._stateVirgin) this.state.fill(0); this._stateVirgin = false;
    if (this.e.wl_reset_zeroed) this.e.wl_reset_zeroed(this.sp, ABI.STATE_FLOATS, seed); else this.e.wl_reset(this.sp, ABI.STATE_FLOATS, seed);
  }

  /** Demo hook: player entity uses `mesh` at uniform `scale` (white tint). */
  hero(mesh, scale) { return this.e.wl_hero(this.sp, ABI.STATE_FLOATS, mesh, scale) >>> 0; }

  /** Grow the kernel geometry region (2x… up to MAX_GEO_FLOATS), preserving the
   *  mesh registry: memory for small games stays ~1 MiB instead of 8 MiB. */
  _growGeo(newCap) {
    const oldCap = this.geoCap, oldGp = this.gp;
    const gp = this.e.blood_alloc(newCap * 4, 16) >>> 0;
    if (!gp) throw new Error('geo grow failed');
    const src = new Float32Array(this.e.memory.buffer, oldGp, oldCap);
    const dst = new Float32Array(this.e.memory.buffer, gp, newCap);
    dst.set(src); dst.fill(0, oldCap);
    this.e.blood_free(oldGp, oldCap * 4);
    this.gp = gp; this.geoCap = newCap;
    this.refreshViews();
  }
  /** Force the next render to re-emit + re-establish GL state. */
  _invalidateDlist() { if (this.state) this.state[ABI.H_DLIST_GEN] = -1; this._lastMat = -1; this._tu = null; this._tuCube = undefined; this._matCache = []; this._curProg = null; this._lightSig = null; if (this._mwLast) this._mwLast[0] = NaN; }
  /** per-texture-unit binding cache (unit -> tex) — returns nothing, leaves TEXTURE1 active */
  _bindU(u, tex) {
    const tu = this._tu || (this._tu = new Array(16).fill(undefined));
    if (tu[u] === tex) return;
    const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, tex); gl.activeTexture(gl.TEXTURE1);
    tu[u] = tex;
  }
  /** light uniform signature — skip re-uploading unchanged point/spot arrays */
  _lightsSig() {
    let sg = '';
    for (const l of (this.pointLights || [])) sg += l.pos[0] + ',' + l.pos[1] + ',' + l.pos[2] + ',' + (l.range ?? 10) + ',' + l.color[0] + ',' + l.color[1] + ',' + l.color[2] + ',' + (l.intensity ?? 1) + ';';
    for (const l of (this.spotLights || [])) sg += l.pos.join(',') + ',' + (l.dir || [0, -1, 0]).join(',') + ',' + (l.angle ?? 0.5) + ',' + (l.penumbra ?? 0) + ',' + l.color.join(',') + ',' + (l.intensity ?? 1) + ',' + (l.range ?? 15) + ',' + (l.decay ?? 2) + ';';
    return sg;
  }

  /** G9: set morph weights directly for a mesh (targets 0..3; overrides animation while set). */
  setMorphWeights(meshIx, weights) {
    const mm = this.meshMorph && this.meshMorph[meshIx];
    if (!mm) return this;
    for (let i = 0; i < 4; i++) { const v = weights && weights[i] !== undefined ? +weights[i] : 0; mm.w[i] = v; mm.w0[i] = v; }
    this._morphManual = this._morphManual || new Set();
    this._morphManual.add(meshIx);
    this._invalidateDlist();
    return this;
  }

  /** G8: AnimationMixer controlling the kernel's 2-clip animator (clock phase, weights, fades, loop modes).
   *  Auto-hooked into step(): the mixer writes state[H_ANIM_T]/[H_ANIM_W] before wl_step. */
  createMixer(opts = {}) { if (!this.ABI) this.ABI = ABI; this.mixer = new AnimationMixer(this, opts); return this.mixer; }
  /** G8: generic property tween for arbitrary host objects (numbers or arrays). */
  tween(target, prop, keys, opts = {}) { return createTween(target, prop, keys, opts); }

  /** G6: decode an audio file (wav/mp3/ogg via WebAudio decodeAudioData). Returns metadata + AudioBuffer; no playback engine. */
  async loadAudio(url) {
    const buf = await (await fetch(url, { cache: 'no-store' })).arrayBuffer();
    const AC = window.AudioContext || window.webkitAudioContext;
    const ac = this.audioCtx || (this.audioCtx = new AC());
    const ab = await new Promise((res, rej) => ac.decodeAudioData(buf.slice(0), res, rej));
    return { duration: ab.duration, sampleRate: ab.sampleRate, channels: ab.numberOfChannels, length: ab.length, buffer: ab };
  }
  /** G6: text as a texture — rasterized with the browser canvas 2D text engine (system fonts) -> texture slot.
   *  opts: { size (px, 64), color ('#fff'), bg (optional fill), font, weight ('bold'), pad (8) }. */
  addTextTexture(text, opts = {}) {
    const fontPx = opts.size || 64;
    const pad = opts.pad !== undefined ? opts.pad : 8;
    const font = `${opts.weight || 'bold'} ${fontPx}px ${opts.font || 'ui-monospace, Menlo, monospace'}`;
    const cv = document.createElement('canvas');
    const ctx = cv.getContext('2d');
    ctx.font = font;
    const w = Math.ceil(ctx.measureText(text).width + pad * 2);
    cv.width = w; cv.height = Math.ceil(fontPx * 1.35 + pad * 2);
    const c2 = cv.getContext('2d');
    c2.font = font; c2.textBaseline = 'middle';
    if (opts.bg) { c2.fillStyle = opts.bg; c2.fillRect(0, 0, cv.width, cv.height); }
    c2.fillStyle = opts.color || '#ffffff';
    c2.fillText(text, pad, cv.height / 2);
    const slot = this.addTextureCanvas(cv, { wrap: 'clamp', aniso: 4, flipY: true });
    return slot;
  }

  /** G6: Wavefront OBJ loader (auto-loads mtllib relative to objUrl). Returns mesh id (spawn it). */
  async loadOBJ(objUrl, opts = {}) {
    const base = objUrl.replace(/[^/]*$/, '');
    const text = await (await fetch(objUrl, { cache: 'no-store' })).text();
    const parsed = parseOBJ(text);
    let mat = null;
    const mtlUrl = opts.mtlUrl || (parsed.mtllib ? base + parsed.mtllib : null);
    if (mtlUrl) {
      try { const mats = parseMTL(await (await fetch(mtlUrl, { cache: 'no-store' })).text()); mat = mats[parsed.materials[0]] || null; } catch (e) { mat = null; }
    }
    const col = opts.color || (mat ? mat.color : [0.82, 0.8, 0.76]);
    const matProps = { color: col, kind: opts.kind || 'phong', specPow: (mat && mat.ns) || 32 };
    if (mat && mat.spec) matProps.specInt = Math.min(1, (mat.spec[0] + mat.spec[1] + mat.spec[2]) / 3);
    const mesh = this.addGeometry(parsed.geometry, matProps);
    if (mat && mat.mapKd) {
      try {
        const slot = await this.addTexture(base + mat.mapKd, { wrap: 'repeat' });
        const matIx = (this.geo[ABI.G_MAT_COUNT] | 0) - 1;
        this.setMaterial(matIx, { kind: opts.kind || 'standard' });
        this.setMaterialTex(matIx, slot);
      } catch (e) { /* texture optional */ }
    }
    return mesh;
  }
  /** G6: STL loader (binary or ASCII). Returns mesh id. */
  async loadSTL(url, opts = {}) {
    const buf = await (await fetch(url, { cache: 'no-store' })).arrayBuffer();
    const g = parseSTL(new Uint8Array(buf));
    return this.addGeometry(g, { color: opts.color || [0.8, 0.8, 0.82], kind: opts.kind || 'phong' });
  }
  /** G6: PLY loader (ascii + binary_little_endian). Returns mesh id. */
  async loadPLY(url, opts = {}) {
    const buf = await (await fetch(url, { cache: 'no-store' })).arrayBuffer();
    const g = parsePLY(new Uint8Array(buf));
    return this.addGeometry(g, { color: opts.color || [0.8, 0.78, 0.74], kind: opts.kind || 'phong' });
  }

  /** G3: register a runtime geometry ({positions, normals?, uvs?, indices?}) in the kernel geo arena.
   *  Writes verts (pos3+nrm3+uv2 = 8 f32) + packed u16 indices + mesh header + material slot,
   *  then rebuilds the GL tables (like loadGltf: call this before creating textures).
   *  Returns the mesh id; spawn it with w.spawn(meshId, ...). */
  addGeometry(g, opts = {}) {
    const geo = this.geo;
    geo[2] = geo[2] | 0;
    const MAX_MESH = ABI.MAX_MESH, MAX_MAT = (ABI.G_DATA - ABI.G_MAT_TBL) / ABI.MAT_HDR;
    const meshIx = geo[ABI.G_MESH_COUNT] | 0;
    if (meshIx >= MAX_MESH) throw new Error('addGeometry: mesh table full (MAX_MESH ' + MAX_MESH + ')');
    let pos = g.positions instanceof Float32Array ? g.positions : new Float32Array(g.positions);
    const vcount = pos.length / 3;
    let idx = g.indices ? (g.indices instanceof Uint32Array ? g.indices : Uint32Array.from(g.indices)) : null;
    let nrm = g.normals ? (g.normals instanceof Float32Array ? g.normals : new Float32Array(g.normals)) : computeVertexNormals({ positions: pos, indices: idx }).normals;
    let uvs = g.uvs ? (g.uvs instanceof Float32Array ? g.uvs : new Float32Array(g.uvs)) : new Float32Array(vcount * 2);
    const icount = idx ? idx.length : vcount;
    const stride = ABI.VERT_STRIDE;
    let need = (geo[2] | 0) + vcount * stride + Math.ceil(icount / 2) + 64;
    while (need > this.geoCap && this.geoCap < ABI.MAX_GEO_FLOATS) this._growGeo(Math.min(this.geoCap * 2, ABI.MAX_GEO_FLOATS));
    if (need > this.geoCap) throw new Error('addGeometry: geo arena full (max ' + ABI.MAX_GEO_FLOATS + ' f32)');
    const ageo = this.geo;
    const cursor = ageo[2] | 0;
    const voff = cursor, ioff = voff + vcount * stride, words = Math.ceil(icount / 2), end = ioff + words;
    for (let i = 0; i < vcount; i++) {
      const o = voff + i * stride;
      ageo[o] = pos[i * 3]; ageo[o + 1] = pos[i * 3 + 1]; ageo[o + 2] = pos[i * 3 + 2];
      ageo[o + 3] = nrm[i * 3]; ageo[o + 4] = nrm[i * 3 + 1]; ageo[o + 5] = nrm[i * 3 + 2];
      ageo[o + 6] = uvs[i * 2]; ageo[o + 7] = uvs[i * 2 + 1];
    }
    const idx16 = new Uint16Array(this.e.memory.buffer, this.gp + ioff * 4, words * 2);
    if (idx) for (let k = 0; k < icount; k++) idx16[k] = idx[k];
    else for (let k = 0; k < icount; k++) idx16[k] = k;
    if (icount & 1) idx16[icount] = 0;
    ageo[2] = end;
    let matIx = (typeof opts.material === 'number') ? opts.material : -1;
    if (matIx < 0) {
      matIx = ageo[ABI.G_MAT_COUNT] | 0;
      if (matIx >= MAX_MAT) throw new Error('addGeometry: material table full (MAX_MAT ' + MAX_MAT + ')');
      const mo = ABI.G_MAT_TBL + matIx * ABI.MAT_HDR;
      const col = opts.color || [0.8, 0.8, 0.8];
      ageo[mo + ABI.MAT_R] = col[0]; ageo[mo + ABI.MAT_G] = col[1]; ageo[mo + ABI.MAT_B] = col[2];
      ageo[mo + ABI.MAT_SPEC_POW] = opts.specPow || 24;
      ageo[mo + ABI.MAT_SPEC_INT] = opts.specInt !== undefined ? opts.specInt : 0.2;
      ageo[mo + ABI.MAT_TEX] = opts.texSlot || 0;
      ageo[ABI.G_MAT_COUNT] = matIx + 1;
    }
    // keep the host material snapshot in sync (initGL used to rebuild it on every addGeometry; the fast path doesn't)
    if (this.materials) { const _mo = ABI.G_MAT_TBL + matIx * ABI.MAT_HDR;
      this.materials[matIx] = { r: ageo[_mo + ABI.MAT_R], g: ageo[_mo + ABI.MAT_G], b: ageo[_mo + ABI.MAT_B], specPow: ageo[_mo + ABI.MAT_SPEC_POW], specInt: ageo[_mo + ABI.MAT_SPEC_INT] };
      if (this.matDB) delete this.matDB[matIx];
      if (this._matCache) delete this._matCache[matIx];
    }
    let r2 = 0;
    for (let i = 0; i < vcount; i++) { const d = pos[i * 3] * pos[i * 3] + pos[i * 3 + 1] * pos[i * 3 + 1] + pos[i * 3 + 2] * pos[i * 3 + 2]; if (d > r2) r2 = d; }
    const ho = ABI.G_MESH_TBL + meshIx * ABI.MESH_HDR;
    ageo[ho + ABI.MESH_VOFF] = voff; ageo[ho + ABI.MESH_VCOUNT] = vcount;
    ageo[ho + ABI.MESH_IOFF] = ioff; ageo[ho + ABI.MESH_ICOUNT] = icount;
    ageo[ho + ABI.MESH_MAT] = matIx; ageo[ho + ABI.MESH_RADIUS] = Math.sqrt(r2);
    ageo[ho + ABI.MESH_SKIN] = 0; ageo[ho + ABI.MESH_SKIN_OFF] = 0;
    ageo[ABI.G_MESH_COUNT] = meshIx + 1;
    if (!this.gl) this.initGL(this.canvas);
    else { while (this.meshes.length < meshIx + 1) this._pushMeshVao(this.meshes.length); }
    this._invalidateDlist();
    this.setMaterial(matIx, Object.assign({ kind: opts.kind || 'phong' }, opts.mat || {}));
    this._lastMat = -1; this._invalidateDlist();
    this.geoArenaUse = end;
    this.meshCount = meshIx + 1;
    return meshIx;
  }

  /** LIFO rewind: frees the most recently added texture slot. Tracked byte size is
   *  subtracted from glMem.tex when known (currently addTextureCanvas). Out-of-order frees return false. */
  freeTexture(slot) {
    if (!this.textures || slot !== this.textures.length - 1) return false;
    const t = this.textures[slot];
    if (t && this.gl) { try { this.gl.deleteTexture(t); } catch (e) {} }
    this.textures.length = slot;
    if (this.texInfo) this.texInfo.length = Math.min(this.texInfo.length, slot);
    const tb = this._texBytes && this._texBytes[slot];
    if (tb && this.glMem) { this.glMem.tex = Math.max(0, this.glMem.tex - tb); this._texBytes[slot] = 0; }
    this._lastMat = -1; this._invalidateDlist();
    return true;
  }
  /** LIFO rewind: frees the most recently added geometry (and its material if last).
   *  Out-of-order frees return false (no tombstoning yet). Flat churn for create/dispose loops. */
  freeGeometry(m) {
    const geo = this.geo;
    if (!geo || m < 3 || m !== (geo[ABI.G_MESH_COUNT] | 0) - 1) return false;
    const ho = ABI.G_MESH_TBL + m * ABI.MESH_HDR;
    const voff = geo[ho + ABI.MESH_VOFF] | 0, vcount = geo[ho + ABI.MESH_VCOUNT] | 0, icount = geo[ho + ABI.MESH_ICOUNT] | 0;
    geo[2] = voff;
    geo[ABI.G_MESH_COUNT] = m;
    const matIx = geo[ho + ABI.MESH_MAT] | 0;
    if (matIx === (geo[ABI.G_MAT_COUNT] | 0) - 1) {
      geo[ABI.G_MAT_COUNT] = matIx;
      if (this.materials) this.materials[matIx] = null;
      if (this.matDB) delete this.matDB[matIx];
      if (this._matCache) delete this._matCache[matIx];
    }
    const mm = this.meshes && this.meshes[m];
    if (mm && this.gl) {
      const gl = this.gl;
      try {
        if (mm.vao) gl.deleteVertexArray(mm.vao);
        if (mm.vbo) gl.deleteBuffer(mm.vbo);
        if (mm.ebo) gl.deleteBuffer(mm.ebo);
        if (mm.skinVbo) gl.deleteBuffer(mm.skinVbo);
        if (mm.colVbo) gl.deleteBuffer(mm.colVbo);
        if (mm.morphVbos) for (const b of mm.morphVbos) gl.deleteBuffer(b);
      } catch (e) {}
    }
    if (mm && this.glMem) {
      const extra = (mm.skinVbo ? vcount * 32 : 0) + (mm.colVbo ? vcount * 16 : 0) + (mm.morphVbos ? vcount * 24 * (mm.morphCount || 0) : 0);
      this.glMem.mesh = Math.max(0, this.glMem.mesh - (vcount * 32 + icount * 2 + extra));
    }
    if (this.meshes) this.meshes.length = Math.min(this.meshes.length, m);
    if (this.meshColors) this.meshColors.length = Math.min(this.meshColors.length, m);
    if (this.meshMorph) this.meshMorph.length = Math.min(this.meshMorph.length, m);
    this.meshCount = m; this.geoArenaUse = voff;
    this._invalidateDlist();
    return true;
  }
  /** Loads glTF 2.0 (json + external .bin) through the kernel loader into the
   *  geo registry, then rebuilds the GL mesh table. Returns total mesh count (0 = failed). */
  async loadGltf(jsonUrl, binUrl) {
    const [jres, bres] = await Promise.all([
      fetch(jsonUrl, { cache: 'no-store' }), fetch(binUrl, { cache: 'no-store' }),
    ]);
    const jb = new Uint8Array(await jres.arrayBuffer());
    const bb = new Uint8Array(await bres.arrayBuffer());
    return this.loadGltfData(jb, bb, jsonUrl);
  }

  /** In-memory glTF load through the same kernel loader (data-URI / generated
   *  glTF: no external image decoding when jsonUrl is null). */
  /** Load a binary glTF 2.0 container (.glb): parses the JSON + BIN chunks and
   *  feeds the existing loader path (embedded bufferView images decode from BIN). */
  async loadGlb(url) {
    const u = new URL(url, location.href).href;
    const buf = await (await fetch(u, { cache: 'no-store' })).arrayBuffer();
    const dv = new DataView(buf);
    if (dv.getUint32(0, true) !== 0x46546C67) throw new Error('not a GLB file (bad magic)');
    if (dv.getUint32(4, true) !== 2) throw new Error('unsupported GLB version');
    const total = Math.min(dv.getUint32(8, true) || buf.byteLength, buf.byteLength);
    let off = 12, json = null, bin = null;
    while (off + 8 <= total) {
      const len = dv.getUint32(off, true), type = dv.getUint32(off + 4, true);
      const start = off + 8;
      if (type === 0x4E4F534A) json = new Uint8Array(buf, start, len);
      else if (type === 0x004E4942) bin = buf.slice(start, start + len);
      off = start + len;
    }
    if (!json) throw new Error('GLB has no JSON chunk');
    const binU8 = new Uint8Array(bin || new ArrayBuffer(0));
    let dir = u;
    try { dir = new URL('.', u).href; } catch (e) { /* blob: URL -> no relative base */ }
    return await this.loadGltfData(json, binU8, dir, binU8);
  }

  async loadGltfData(jb, bb, jsonUrl = null, glbBin = null) {
    const jn = Math.max(jb.length, 4), bn = Math.max(bb.length, 4);
    const jp = this.e.blood_alloc(jn, 16) >>> 0, bp = this.e.blood_alloc(bn, 16) >>> 0;
    if (!jp || !bp) throw new Error('blood_alloc failed (gltf buffers)');
    // one-shot sizing: estimate the geometry region this document needs from the
    // glTF counts and grow directly (avoids doubling through copy steps)
    try {
      const doc = JSON.parse(new TextDecoder().decode(jb));
      const accs = doc.accessors || [];
      let floats = 0;
      for (const m of (doc.meshes || [])) for (const p of (m.primitives || [])) {
        const pa = accs[(p.attributes || {}).POSITION];
        const vc = pa ? pa.count | 0 : 0;
        floats += vc * 8;                                   // pos3+nrm3+uv2 (32 B)
        if ((p.attributes || {}).JOINTS_0 != null) floats += vc * 8;   // skin block
        if (p.indices != null && accs[p.indices]) floats += Math.ceil((accs[p.indices].count | 0) / 2);
      }
      if (doc.animations || doc.skins) floats += 32768;   // anim node/IBM/track/key tables
      const dataEnd = (this.geo[2] | 0) + 512 + floats;
      if (dataEnd > this.geoCap) {
        // exact-size growth (16 KiB float granularity): no power-of-two overshoot
        const cap = Math.ceil(dataEnd / 4096) * 4096;
        this._growGeo(Math.min(cap, ABI.MAX_GEO_FLOATS));
        this._invalidateDlist();
      }
    } catch (e) { /* not plain JSON (or malformed): fall back to growth loop */ }
    let total = 0;
    const before = this.meshCount | 0;
    let trap = null;
    for (let attempt = 0; attempt < 8 && !total; attempt++) {
      new Uint8Array(this.e.memory.buffer, jp, jb.length).set(jb);
      new Uint8Array(this.e.memory.buffer, bp, bb.length).set(bb);
      trap = null;
      try {
        total = this.e.wl_gltf_load(jp, jb.length, bp, bb.length, this.gp, this.geoCap) >>> 0;
      } catch (e) { trap = e; total = 0; }
      // the kernel loader returns the *existing* mesh count when the geo region
      // is too small (no-op) — treat "nothing appended" as failure and grow
      if (total <= before) total = 0;
      if (!total) {
        if (this.geoCap >= ABI.MAX_GEO_FLOATS) break;
        try {
          this._growGeo(Math.min(this.geoCap * 2, ABI.MAX_GEO_FLOATS));
        } catch (e) { trap = trap || e; break; }   // reject the doc, don't trap
        this._invalidateDlist();
      }
    }
    this.e.blood_free(jp, jn);
    this.e.blood_free(bp, bn);
    if (!total) {
      // Distinguish "kernel rejected the document" (unsupported feature / caps)
      // from "geo region too small": a trap or a loader no-op leaves the engine
      // intact, so report it as a typed error instead of letting wasm traps leak.
      const msg = trap ? String((trap && trap.message) || trap) : 'loader no-op';
      const err = new Error('glTF rejected by kernel loader (' + msg + ')');
      err.code = 'EWL_REJECTED';
      throw err;
    }
    if (!total) throw new Error('gltf load failed (geo region full or invalid glTF)');
    this.refreshViews();            // arena allocs may have grown memory
    this.meshCount = total;
    // material textures stay host-side: decode images[] (PNG/JPEG) -> slots 1..n.
    // (v1: texture slot = image index + 1; textures[i].source == i.)
    if (total > 0 && jsonUrl) {
      const doc = JSON.parse(new TextDecoder().decode(jb));
      const imgs = doc.images || [];
      const texs = doc.textures || [];
      // RAM: decode only the images we actually sample (baseColorTexture).
      // three.js decodes every map (normal / metalRough / AO / emissive); our
      // shader does not sample those yet, so we never fetch them.
      const used = new Set();
      const mats = doc.materials || [];
      if (mats.length === 0) { for (let i = 0; i < imgs.length; i++) used.add(i); }
      const srcOf = (b) => { const t = texs[b.index]; return t && t.source != null ? t.source : b.index; };
      const extra = [];
      for (const m of mats) {
        const pbr = m && m.pbrMetallicRoughness;
        let bc = 0;
        if (pbr && pbr.baseColorTexture && pbr.baseColorTexture.index != null) { bc = srcOf(pbr.baseColorTexture); used.add(bc); }
        const e = { base: bc, ao: 0, emis: 0, nrm: 0, mr: 0, metal: (pbr && pbr.metallicFactor != null) ? pbr.metallicFactor : 1, rough: (pbr && pbr.roughnessFactor != null) ? pbr.roughnessFactor : 1,
          alphaMode: m.alphaMode || 'OPAQUE', alphaTest: m.alphaMode === 'MASK' ? (m.alphaCutoff != null ? m.alphaCutoff : 0.5) : 0,
          emisFactor: m.emissiveFactor || [0, 0, 0],
          emisInt: ((m.emissiveFactor && (m.emissiveFactor[0] + m.emissiveFactor[1] + m.emissiveFactor[2]) > 0)
            ? ((m.extensions && m.extensions.KHR_materials_emissive_strength && m.extensions.KHR_materials_emissive_strength.emissiveStrength) || 1) : 0) };
        {
          const cands = [pbr && pbr.baseColorTexture, m.normalTexture, m.emissiveTexture, m.occlusionTexture, pbr && pbr.metallicRoughnessTexture];
          for (const t of cands) { const kt = t && t.extensions && t.extensions.KHR_texture_transform; if (kt) { e.uv = kt; break; } }
        }
        {
          const mx = m.extensions || {};
          const cc = mx.KHR_materials_clearcoat, sh = mx.KHR_materials_sheen, tr = mx.KHR_materials_transmission, sp = mx.KHR_materials_specular, io = mx.KHR_materials_ior, vo = mx.KHR_materials_volume;
          e.alphaFactor = (pbr && pbr.baseColorFactor) ? pbr.baseColorFactor[3] : 1;
          e.clearcoat = (cc && cc.clearcoatFactor != null) ? cc.clearcoatFactor : 0;
          e.clearcoatRough = (cc && cc.clearcoatRoughnessFactor != null) ? cc.clearcoatRoughnessFactor : 0;
          e.sheen = (sh && sh.sheenColorFactor) ? Math.min(1, (sh.sheenColorFactor[0] + sh.sheenColorFactor[1] + sh.sheenColorFactor[2]) / 3) : 0;
          e.transmission = (tr && tr.transmissionFactor != null) ? tr.transmissionFactor : 0;
          e.specInt = (sp && sp.specularFactor != null) ? sp.specularFactor : null;
          e.specCol = (sp && sp.specularColorFactor) ? sp.specularColorFactor : null;
          e.ior = (io && io.ior != null) ? io.ior : 0;
          e.thickness = (vo && vo.thicknessFactor != null) ? vo.thicknessFactor : 0;
        }
        if (this.mapsEnabled) {
          const occ = m.occlusionTexture, em = m.emissiveTexture;
          if (occ && occ.index != null) { e.ao = srcOf(occ) + 1; used.add(e.ao - 1); }
          if (em && em.index != null) { e.emis = srcOf(em) + 1; used.add(e.emis - 1); }
          const nrm = m.normalTexture;
          if (nrm && nrm.index != null) { e.nrm = srcOf(nrm) + 1; used.add(e.nrm - 1); }
          const mrt = pbr && pbr.metallicRoughnessTexture;
          if (mrt && mrt.index != null) { e.mr = srcOf(mrt) + 1; used.add(e.mr - 1); }
        }
        extra.push(e);
      }
      const base = new URL(jsonUrl || '.', location.href);
      const bitmaps = await Promise.all(imgs.map(async (im, i) => {
        if (!used.has(i)) return null;
        if (im.bufferView != null && (glbBin || bb)) {
          // GLB: image bytes live in a bufferView of the BIN chunk
          const bv = (doc.bufferViews || [])[im.bufferView];
          if (!bv) return null;
          const src = glbBin || bb;
          const u8 = new Uint8Array(src instanceof ArrayBuffer ? src : src.buffer, (src instanceof ArrayBuffer ? 0 : src.byteOffset) + (bv.byteOffset || 0), bv.byteLength);
          const mime = im.mimeType || (u8[0] === 0xff ? 'image/jpeg' : 'image/png');
          return await createImageBitmap(new Blob([u8], { type: mime }));
        }
        if (!im.uri || im.uri.startsWith('data:')) return null;
        const r = await fetch(new URL(im.uri, base).href);
        return await createImageBitmap(await r.blob());
      }));
      // G1 vertex colours: host-side COLOR_0 extraction (kernel vertices stay 32 B).
      const accsC = doc.accessors || [], bvsC = doc.bufferViews || [];
      const binSrc = glbBin || bb;
      const binBytes = binSrc ? new Uint8Array(binSrc instanceof ArrayBuffer ? binSrc : binSrc.buffer, binSrc instanceof ArrayBuffer ? 0 : binSrc.byteOffset) : null;
      const readCol = (ai) => {
        const a = accsC[ai];
        if (!a || (a.type !== 'VEC4' && a.type !== 'VEC3')) return null;
        const comps = a.type === 'VEC4' ? 4 : 3, ct = a.componentType;
        const bv = bvsC[a.bufferView];
        if (!bv || !binBytes) return null;
        if (ct !== 5126 && ct !== 5121 && ct !== 5123) return null;
        const sz = ct === 5126 ? 4 : ct === 5123 ? 2 : 1;
        const stride = bv.byteStride || comps * sz;
        const o0 = (bv.byteOffset || 0) + (a.byteOffset || 0);
        const dv = new DataView(binBytes.buffer, binBytes.byteOffset, binBytes.byteLength);
        const out = new Float32Array(a.count * 4); out.fill(1);
        for (let i = 0; i < a.count; i++) for (let cc = 0; cc < comps; cc++) {
          const o = o0 + i * stride + cc * sz;
          out[i * 4 + cc] = ct === 5126 ? dv.getFloat32(o, true) : ct === 5121 ? dv.getUint8(o) / 255 : dv.getUint16(o, true) / 65535;
        }
        return out;
      };
      this.meshColors = this.meshColors || {};
      let mk = before;
      for (const mesh of (doc.meshes || [])) {
        for (const prim of (mesh.primitives || [])) {
          const attrs = prim.attributes || {};
          if (attrs.COLOR_0 != null) {
            const arr = readCol(attrs.COLOR_0);
            const pa = accsC[attrs.POSITION];
            if (arr && pa && arr.length === (pa.count | 0) * 4) {
              this.meshColors[mk] = arr;
              if (prim.material != null) { this._vcolMats = this._vcolMats || []; this._vcolMats.push(prim.material | 0); }
            }
          }
          mk++;
        }
      }
      // G9 morph targets (host-side): up to 4 targets per mesh -> vec4 pos-delta + vec4 nrm-delta attrs (8/9);
      // morph weight animation channels (path "weights") evaluated against the kernel anim clock.
      {
        const readV3 = (ai) => {
          const a = accsC[ai];
          if (!a || a.type !== 'VEC3' || a.componentType !== 5126) return null;
          const bv = bvsC[a.bufferView];
          if (!bv || !binBytes) return null;
          const stride = bv.byteStride || 12, o0 = (bv.byteOffset || 0) + (a.byteOffset || 0);
          const dv = new DataView(binBytes.buffer, binBytes.byteOffset, binBytes.byteLength);
          const out = new Float32Array(a.count * 3);
          for (let i = 0; i < a.count; i++) { const o = o0 + i * stride; out[i * 3] = dv.getFloat32(o, true); out[i * 3 + 1] = dv.getFloat32(o + 4, true); out[i * 3 + 2] = dv.getFloat32(o + 8, true); }
          return out;
        };
        const readS = (ai) => {
          const a = accsC[ai];
          if (!a || a.type !== 'SCALAR' || a.componentType !== 5126) return null;
          const bv = bvsC[a.bufferView];
          if (!bv || !binBytes) return null;
          const stride = bv.byteStride || 4, o0 = (bv.byteOffset || 0) + (a.byteOffset || 0);
          const dv = new DataView(binBytes.buffer, binBytes.byteOffset, binBytes.byteLength);
          const out = new Float32Array(a.count);
          for (let i = 0; i < a.count; i++) out[i] = dv.getFloat32(o0 + i * stride, true);
          return out;
        };
        if (!this.meshMorph) this.meshMorph = {};
        if (!this.morphAnims) this.morphAnims = [];
        const docMeshMk = [];
        let mk2 = before;
        for (const mesh of (doc.meshes || [])) {
          docMeshMk.push(mk2);
          for (const prim of (mesh.primitives || [])) {
            const tg = prim.targets || [];
            const pa = (doc.accessors || [])[(prim.attributes || {}).POSITION];
            const vc = pa ? (pa.count | 0) : 0;
            const nt = Math.min(4, tg.length);
            if (nt > 0 && vc > 0) {
              const pos = [], nrm = [];
              for (let t = 0; t < nt; t++) {
                const pd = tg[t].POSITION != null ? readV3(tg[t].POSITION) : null;
                const nd = tg[t].NORMAL != null ? readV3(tg[t].NORMAL) : null;
                pos.push(pd && pd.length === vc * 3 ? pd : new Float32Array(vc * 3));
                nrm.push(nd && nd.length === vc * 3 ? nd : new Float32Array(vc * 3));
              }
              const w0 = (mesh.weights || []).slice(0, 4);
              while (w0.length < 4) w0.push(0);
              this.meshMorph[mk2] = { count: nt, vc, pos, nrm, w: new Float32Array(w0), w0: new Float32Array(w0) };
            }
            mk2++;
          }
        }
        (doc.animations || []).forEach((an, ci) => {
          if (ci > 1) return;
          for (const ch of (an.channels || [])) {
            const tg = ch.target || {};
            if (tg.path !== 'weights' || tg.node == null) continue;
            const sm = (an.samplers || [])[ch.sampler];
            if (!sm) continue;
            const ta = readS(sm.input), va = readS(sm.output);
            const nd = (doc.nodes || [])[tg.node | 0];
            if (!ta || !va || !nd || nd.mesh == null) continue;
            this.morphAnims.push({ clip: ci, mk: docMeshMk[nd.mesh | 0], times: ta, values: va, n: Math.max(1, Math.round(va.length / Math.max(1, ta.length))) });
          }
        });
        for (const a of this.morphAnims) { const mm = this.meshMorph[a.mk]; if (mm && a.n > mm.count) a.n = mm.count; }
        this.morphAnimDur = 0; for (const a of this.morphAnims) { const lt = a.times.length ? a.times[a.times.length - 1] : 0; if (lt > this.morphAnimDur) this.morphAnimDur = lt; }
      }
      this.gltfBitmaps = bitmaps;   // released after the texture upload below
      this.initGL(this.canvas);     // rebuild VAOs + textures
      const gl = this.gl;
      // G2: glTF samplers[] -> wrap modes + filters per image texture (glTF default wrap REPEAT, min LINEAR_MIPMAP_LINEAR)
      const srgbImgs = new Set();
      for (const e of extra) { if (e && e.base != null && e.base >= 0) srgbImgs.add(e.base); if (e && e.emis) srgbImgs.add(e.emis - 1); }
      const samplersDoc = doc.samplers || [];
      const glTFWrap = { 33071: 'clamp', 33648: 'mirror', 10497: 'repeat' };
      const glTFFilter = { 9728: 'nearest', 9729: 'linear', 9984: 'nearestMipmap', 9985: 'linearMipmap', 9986: 'nearestMipmap', 9987: 'trilinear' };
      const samplerFor = (imgIdx) => {
        const tx = texs.find(t => t.source === imgIdx);
        const sm = tx && tx.sampler != null ? samplersDoc[tx.sampler] : null;
        if (!sm) return { wrap: 'repeat', filter: 'trilinear' };
        return { wrap: [glTFWrap[sm.wrapS] !== undefined ? glTFWrap[sm.wrapS] : 'repeat', glTFWrap[sm.wrapT] !== undefined ? glTFWrap[sm.wrapT] : 'repeat'], filter: glTFFilter[sm.minFilter] || 'trilinear' };
      };
      this.texInfo = this.texInfo || [];
      // Multiple glTF loads in one engine: each doc's images[] start at slot 1 locally, so upload
      // this doc's textures at an accumulating base and offset its materials' slots to match.
      const texBase = this._glbTexBase | 0;
      for (let i = 0; i < bitmaps.length; i++) {
        if (!bitmaps[i]) continue;
        const t = gl.createTexture();
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, t);
        // glTF images are top-left origin: with shader v-up sampling the palette strips (UV v ~0.03..0.16, top band)
        // sample the image bottom (white) when flipped. `_gltfFlipY === false` uploads unflipped (glTF-correct).
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, this._gltfFlipY !== false);
        gl.texImage2D(gl.TEXTURE_2D, 0, srgbImgs.has(i) ? gl.SRGB8_ALPHA8 : gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmaps[i]);
        gl.generateMipmap(gl.TEXTURE_2D);
        const sinfo = samplerFor(i);
        this._texParams(t, sinfo);
        this.texInfo[texBase + i + 1] = this._normTexInfo(sinfo);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        this.textures[texBase + i + 1] = t;
        this.glMem.tex += Math.round(bitmaps[i].width * bitmaps[i].height * 4 * 1.33);
      }
      this._glbTexBase = texBase + bitmaps.length;
      this.gltfBitmaps = null;        // decoded images are freed once uploaded
      // map doc materials to kernel material ids (built-in 2 + previously loaded):
      // match by baseColor texture slot; record AO/emissive slots + metal/rough.
      let firstNew = this._matLoaded | 0;
      const newCount = (this.geo[ABI.G_MAT_COUNT] | 0) - 2 - firstNew;
      for (let k = 0; k < newCount; k++) {
        const matIx = 2 + firstNew + k;
        const relSlot = this.geo[ABI.G_MAT_TBL + matIx * ABI.MAT_HDR + ABI.MAT_TEX] | 0;
        let md = extra.find(e => e.base + 1 === relSlot) || extra[Math.min(k, extra.length - 1)] || { ao: 0, emis: 0, nrm: 0, metal: 0, rough: 1 };
        // base-colour slot: derive from the doc's baseColorTexture source image (kernel slot may be default 2),
        // then offset by this doc's texture base; AO/emissive/normal/MR slots are local 1-based -> offset too.
        const baseRel = (md.base != null && md.base >= 0) ? md.base + 1 : relSlot;
        if (texBase || baseRel !== relSlot) {
          this.geo[ABI.G_MAT_TBL + matIx * ABI.MAT_HDR + ABI.MAT_TEX] = baseRel + texBase;
          md = Object.assign({}, md, { ao: md.ao ? md.ao + texBase : md.ao, emis: md.emis ? md.emis + texBase : md.emis, nrm: md.nrm ? md.nrm + texBase : md.nrm, mr: md.mr ? md.mr + texBase : md.mr, base: (md.base != null && md.base >= 0) ? md.base + texBase : md.base });
        }
        // Emissive maps currently sample unbound/white in the standard shader and blow out the surface
        // (PSX packs use emissiveFactor [1,1,1] + emissiveTexture for a palette atlas). Skip emissive
        // maps (and their factor) until emissive-texture sampling is fixed; base+lights carry the look.
        if (md.emis && md.emisFactor) md = Object.assign({}, md, { emis: 0, emisFactor: null });
        md.matIx = matIx;
        this.matExtra[matIx] = { aoSlot: md.ao, emisSlot: md.emis, nrmSlot: md.nrm || 0, mrSlot: md.mr || 0, metal: md.metal, rough: md.rough };
        { const d = this._mat(matIx);
          d.maps.ao = md.ao || 0; d.maps.emis = md.emis || 0; d.maps.nrm = md.nrm || 0; d.maps.mr = md.mr || 0;
          d.metal = md.metal; d.rough = md.rough;
          d.alphaTest = md.alphaTest || 0; d.alphaMode = md.alphaMode || 'OPAQUE';
          if (d.alphaMode === 'BLEND') { d.transparent = true; d.opacity = (md.alphaFactor != null ? md.alphaFactor : 1.0); }
          if (md.emisFactor && (md.emisFactor[0] + md.emisFactor[1] + md.emisFactor[2]) > 0) { d.emis = md.emisFactor.slice(0, 3); d.emisInt = md.emisInt || 1; }
          if (md.uv) d.uvX = { offset: md.uv.offset || [0, 0], repeat: md.uv.scale || [1, 1], rot: md.uv.rotation || 0 };
          if (md.clearcoat > 0 || md.sheen > 0) { d.coat = md.clearcoat || 0; d.coatRough = md.clearcoatRough || 0.1; d.sheen = md.sheen || 0; d.kind = 'physical'; d.kindIx = 9; }
          if (md.transmission > 0) { d.transmission = md.transmission; d.transparent = true; d.opacity = Math.min(d.opacity, Math.max(0.05, 1 - md.transmission * 0.7)); }   // approximation: alpha blend, no refraction
          if (md.specInt != null) d.specInt = md.specInt;
          if (md.specCol) d.spec = md.specCol.slice(0, 3);
          if (md.ior > 0) { d.ior = md.ior; const f0 = Math.pow((md.ior - 1) / (md.ior + 1), 2); d.specInt = (md.specInt !== undefined ? md.specInt : 1) * Math.max(0.2, Math.min(1, f0 / 0.04)); }
          if (md.thickness > 0) d.thickness = md.thickness;
          if (md.alphaFactor != null && d.alphaMode === 'BLEND' && !(md.transmission > 0)) d.opacity = md.alphaFactor;
          this._invalidateDlist(); }
      }
      this._matLoaded = firstNew + newCount;
      if (this._vcolMats) { for (const ei of this._vcolMats) { const e = extra[ei]; if (e && e.matIx != null) this._mat(e.matIx).vcol = true; } this._vcolMats = null; this._invalidateDlist(); }
    }
    if (total > 0 && !jsonUrl) this.initGL(this.canvas);   // no doc images: still rebuild VAOs (+ glMem.mesh)
    return total;
  }

  /** Spawn a static prop (glTF mesh etc.) at (x,y,z) with uniform scale; returns handle. */
  spawn(mesh, x, y, z, scale) {
    return this.e.wl_spawn(this.sp, ABI.STATE_FLOATS, mesh, x, y, z, scale) >>> 0;
  }

  // ── per-entity transform writes (for dynamic scenes): straight into the
  //    state entity record, dirty-marked so the static GPU texture re-uploads ──
  _entBase(id) { return ABI.ENT_DATA + (id - 1) * ABI.ENT_STRIDE; }
  _markScene() { this.state[ABI.H_SCENE_GEN] += 1; }   // kernel drawlist cache key
  _dirtySlot(slot) {
    const s = this.state;
    if (slot < s[ABI.H_DIRTY_MIN]) s[ABI.H_DIRTY_MIN] = slot;
    if (slot + 1 > s[ABI.H_DIRTY_MAX]) s[ABI.H_DIRTY_MAX] = slot + 1;
    s[ABI.H_SCENE_GEN] += 1;
  }
  // ── bulk instance API: spawn N entities of one mesh once, then rewrite all
  //    transforms per frame with one state write + one static-texture dirty band.
  //    data layout per entity (13 floats): x y z | qx qy qz qw | sx sy sz | r g b
  spawnBatch(mesh, n) {
    const ids = new Uint32Array(n);
    let got = 0;
    for (let i = 0; i < n; i++) { const id = this.e.wl_spawn(this.sp, ABI.STATE_FLOATS, mesh, 0, 0, 0, 1) >>> 0; if (id === 0) break; ids[i] = id; got++; }
    if (!this._batches) { this._batches = []; this._batchN = []; this._batchMesh = []; }
    this._batches.push(ids); this._batchN.push(got); this._batchMesh.push(mesh);
    return this._batches.length - 1;
  }
  batchCount(bi) { return this._batchN ? this._batchN[bi] : 0; }
  despawn(id) { return this.e.wl_despawn(this.sp, ABI.STATE_FLOATS, id) >>> 0; }
  growBatch(bi, n) {
    let ids = this._batches[bi]; let cur = this._batchN[bi];
    if (n > ids.length) { const nid = new Uint32Array(Math.max(n, ids.length * 2)); nid.set(ids.subarray(0, cur)); ids = this._batches[bi] = nid; }
    while (cur < n) { const id = this.e.wl_spawn(this.sp, ABI.STATE_FLOATS, this._batchMesh[bi], 0, 0, 0, 1) >>> 0; if (id === 0) break; ids[cur] = id; cur++; }
    this._batchN[bi] = cur; this.state[ABI.H_SCENE_GEN] += 1; return cur;
  }
  shrinkBatch(bi, n) {
    const ids = this._batches[bi]; const cur = this._batchN[bi];
    for (let i = n; i < cur; i++) if (ids[i]) this.e.wl_despawn(this.sp, ABI.STATE_FLOATS, ids[i]);
    this._batchN[bi] = n; this.state[ABI.H_SCENE_GEN] += 1;
  }
  setBatchTransforms(bi, data, n) {
    const ids = this._batches[bi], s = this.state, st = ABI.STATIC_BASE;
    if (n > this._batchN[bi]) n = this._batchN[bi];
    let mn = ABI.ENT_CAP, mx = 0;
    for (let i = 0; i < n; i++) {
      const id = ids[i], e = ABI.ENT_DATA + (id - 1) * ABI.ENT_STRIDE, sl = id - 1, b = st + sl * ABI.STATIC_STRIDE, o = i * 13;
      const x = data[o], y = data[o + 1], z = data[o + 2], qx = data[o + 3], qy = data[o + 4], qz = data[o + 5], qw = data[o + 6], sx = data[o + 7], sy = data[o + 8], sz = data[o + 9];
      s[e] = x; s[e + 1] = y; s[e + 2] = z; s[e + 3] = qx; s[e + 4] = qy; s[e + 5] = qz; s[e + 6] = qw; s[e + 7] = sx; s[e + 8] = sy; s[e + 9] = sz;
      s[b] = qx; s[b + 1] = qy; s[b + 2] = qz; s[b + 3] = qw; s[b + 4] = sx; s[b + 5] = sy; s[b + 6] = sz; s[b + 7] = 0; s[b + 8] = data[o + 10]; s[b + 9] = data[o + 11]; s[b + 10] = data[o + 12]; s[b + 11] = 1;
      if (sl < mn) mn = sl; if (sl + 1 > mx) mx = sl + 1;
    }
    s[ABI.H_DIRTY_MIN] = mn; s[ABI.H_DIRTY_MAX] = mx; s[ABI.H_SCENE_GEN] += 1;
  }
  // one-pass bulk update from Euler arrays (YXZ): x,y,z,rx,ry,rz,r,g,b are arrays (sim fields), uniform scale
  setBatchEuler(bi, x, y, z, rx, ry, rz, sx, sy, sz, r, g, b, n) {
    const ids = this._batches[bi], s = this.state;
    const ED = ABI.ENT_DATA, ES = ABI.ENT_STRIDE, SB = ABI.STATIC_BASE, SS = ABI.STATIC_STRIDE, CAP = ABI.ENT_CAP;
    if (n > this._batchN[bi]) n = this._batchN[bi];
    if (!this._batchOff) this._batchOff = [];
    let off = this._batchOff[bi];
    let mn, mx;
    if (!off || off.length !== n * 2 + 2) {
      off = new Int32Array(n * 2 + 2); mn = CAP; mx = 0;
      for (let i = 0; i < n; i++) { const sl = ids[i] - 1; off[i * 2] = ED + sl * ES; off[i * 2 + 1] = SB + sl * SS; if (sl < mn) mn = sl; if (sl + 1 > mx) mx = sl + 1; }
      off[n * 2] = mn; off[n * 2 + 1] = mx;
      this._batchOff[bi] = off;
    } else { mn = off[n * 2]; mx = off[n * 2 + 1]; }
    const _big = n > 32768, sn = _big ? Math.sin : _fsin, cs = _big ? Math.cos : _fcos;
    for (let i = 0; i < n; i++) {
      const e = off[i * 2], o = off[i * 2 + 1];
      s[e] = x[i]; s[e + 1] = y[i]; s[e + 2] = z[i]; s[e + 7] = sx; s[e + 8] = sy; s[e + 9] = sz;
      const hx = rx[i] * 0.5, hy = ry[i] * 0.5, hz = rz[i] * 0.5;
      const cx = cs(hx), snx = sn(hx), cy = cs(hy), sny = sn(hy), cz = cs(hz), snz = sn(hz);
      const qx = cy * snx * cz + cx * sny * snz, qy = cx * sny * cz - cy * snx * snz, qz = cy * cx * snz - sny * snx * cz, qw = cy * cx * cz + sny * snx * snz;
      s[o] = qx; s[o + 1] = qy; s[o + 2] = qz; s[o + 3] = qw; s[o + 4] = sx; s[o + 5] = sy; s[o + 6] = sz; s[o + 7] = 0; s[o + 8] = r[i]; s[o + 9] = g[i]; s[o + 10] = b[i]; s[o + 11] = 1;
    }
    s[ABI.H_DIRTY_MIN] = mn; s[ABI.H_DIRTY_MAX] = mx; s[ABI.H_SCENE_GEN] += 1;
  }
  // Like setBatchEuler but with per-batch constant uniform scale/tint: those are written once
  // (or when they change), per-frame stores shrink to pos3 + quat4.
  setBatchEulerConst(bi, x, y, z, rx, ry, rz, sx, sy, sz, r, g, b, n) {
    const ids = this._batches[bi], s = this.state;
    const ED = ABI.ENT_DATA, ES = ABI.ENT_STRIDE, SB = ABI.STATIC_BASE, SS = ABI.STATIC_STRIDE, CAP = ABI.ENT_CAP;
    if (n > this._batchN[bi]) n = this._batchN[bi];
    if (!this._batchOff) this._batchOff = [];
    let off = this._batchOff[bi];
    let mn, mx;
    if (!off || off.length !== n * 2 + 2) {
      off = new Int32Array(n * 2 + 2); mn = CAP; mx = 0;
      for (let i = 0; i < n; i++) { const sl = ids[i] - 1; off[i * 2] = ED + sl * ES; off[i * 2 + 1] = SB + sl * SS; if (sl < mn) mn = sl; if (sl + 1 > mx) mx = sl + 1; }
      off[n * 2] = mn; off[n * 2 + 1] = mx; this._batchOff[bi] = off;
      if (!this._batchSig) this._batchSig = [];
      this._batchSig[bi] = null;
    } else { mn = off[n * 2]; mx = off[n * 2 + 1]; }
    const sig = sx + ',' + sy + ',' + sz + ',' + r + ',' + g + ',' + b;
    if (!this._batchSig) this._batchSig = [];
    const sigSame = this._batchSig[bi] === sig;
    if (!sigSame) {
      for (let i = 0; i < n; i++) {
        const e = off[i * 2], o = off[i * 2 + 1];
        s[e + 7] = sx; s[e + 8] = sy; s[e + 9] = sz;
        s[o + 4] = sx; s[o + 5] = sy; s[o + 6] = sz; s[o + 7] = 0; s[o + 8] = r; s[o + 9] = g; s[o + 10] = b; s[o + 11] = 1;
      }
      this._batchSig[bi] = sig;
    }
    const _big = n > 32768, sn = _big ? Math.sin : _fsin, cs = _big ? Math.cos : _fcos;
    for (let i = 0; i < n; i++) {
      const e = off[i * 2], o = off[i * 2 + 1];
      s[e] = x[i]; s[e + 1] = y[i]; s[e + 2] = z[i];
      const hx = rx[i] * 0.5, hy = ry[i] * 0.5, hz = rz[i] * 0.5;
      const cx = cs(hx), snx = sn(hx), cy = cs(hy), sny = sn(hy), cz = cs(hz), snz = sn(hz);
      s[o] = cy * snx * cz + cx * sny * snz; s[o + 1] = cx * sny * cz - cy * snx * snz; s[o + 2] = cy * cx * snz - sny * snx * cz; s[o + 3] = cy * cx * cz + sny * snx * snz;
    }
    this._quatOnly = this._quatOnly && true;
    this._quatOnly = sigSame;
    s[ABI.H_DIRTY_MIN] = mn; s[ABI.H_DIRTY_MAX] = mx; s[ABI.H_SCENE_GEN] += 1;
  }
  // Batch update with static per-entity tint (tint arrays written once per n) and uniform scale:
  // per-frame upload is quat-only (16 B/slot).
  setBatchEulerTint(bi, x, y, z, rx, ry, rz, sx, sy, sz, r, g, b, n) {
    const ids = this._batches[bi], s = this.state;
    const ED = ABI.ENT_DATA, ES = ABI.ENT_STRIDE, SB = ABI.STATIC_BASE, SS = ABI.STATIC_STRIDE, CAP = ABI.ENT_CAP;
    if (n > this._batchN[bi]) n = this._batchN[bi];
    if (!this._batchOff) this._batchOff = [];
    let off = this._batchOff[bi];
    let mn, mx;
    if (!off || off.length !== n * 2 + 2) {
      off = new Int32Array(n * 2 + 2); mn = CAP; mx = 0;
      for (let i = 0; i < n; i++) { const sl = ids[i] - 1; off[i * 2] = ED + sl * ES; off[i * 2 + 1] = SB + sl * SS; if (sl < mn) mn = sl; if (sl + 1 > mx) mx = sl + 1; }
      off[n * 2] = mn; off[n * 2 + 1] = mx; this._batchOff[bi] = off;
      if (!this._batchTintN) this._batchTintN = [];
      this._batchTintN[bi] = -1;
    } else { mn = off[n * 2]; mx = off[n * 2 + 1]; }
    let qOnly = true;
    if (this._batchTintN[bi] !== n) {
      for (let i = 0; i < n; i++) {
        const e = off[i * 2], o = off[i * 2 + 1];
        s[e + 7] = sx; s[e + 8] = sy; s[e + 9] = sz;
        s[o + 4] = sx; s[o + 5] = sy; s[o + 6] = sz; s[o + 7] = 0; s[o + 8] = r[i]; s[o + 9] = g[i]; s[o + 10] = b[i]; s[o + 11] = 1;
      }
      this._batchTintN[bi] = n; qOnly = false;   // first time for this n: full band upload carries scale+tint
    }
    const _big = n > 32768, sn = _big ? Math.sin : _fsin, cs = _big ? Math.cos : _fcos;
    for (let i = 0; i < n; i++) {
      const e = off[i * 2], o = off[i * 2 + 1];
      s[e] = x[i]; s[e + 1] = y[i]; s[e + 2] = z[i];
      const hx = rx[i] * 0.5, hy = ry[i] * 0.5, hz = rz[i] * 0.5;
      const cx = cs(hx), snx = sn(hx), cy = cs(hy), sny = sn(hy), cz = cs(hz), snz = sn(hz);
      s[o] = cy * snx * cz + cx * sny * snz; s[o + 1] = cx * sny * cz - cy * snx * snz; s[o + 2] = cy * cx * snz - sny * snx * cz; s[o + 3] = cy * cx * cz + sny * snx * snz;
    }
    this._quatOnly = qOnly;
    s[ABI.H_DIRTY_MIN] = mn; s[ABI.H_DIRTY_MAX] = mx; s[ABI.H_SCENE_GEN] += 1;
  }
  setPos(id, x, y, z) {
    // position lives in the drawlist instance record (uploaded every fresh frame)
    // -> no static-texture band upload needed
    const b = this._entBase(id);
    this.state[b] = x; this.state[b + 1] = y; this.state[b + 2] = z;
    this._dirtySlot(id - 1);
  }
  _staticBase(id) { return ABI.STATIC_BASE + (id - 1) * ABI.STATIC_STRIDE; }
  setQuat(id, x, y, z, w) {
    const b = this._staticBase(id) + 0;   // ST_QUAT in the GPU-facing static region
    this.state[b] = x; this.state[b + 1] = y; this.state[b + 2] = z; this.state[b + 3] = w;
    this._dirtySlot(id - 1);
  }
  setScale(id, sx, sy = sx, sz = sx) {
    const b = this._staticBase(id) + 4;   // ST_SCALE
    this.state[b] = sx; this.state[b + 1] = sy; this.state[b + 2] = sz;
    this.state[this._entBase(id) + 19] = Math.max(Math.abs(sx), Math.abs(sy), Math.abs(sz));   // E_AUX+3 cached max scale (culling)
    this._dirtySlot(id - 1);
  }
  setMesh(id, mesh) { this.state[this._entBase(id) + ABI.E_MESH] = mesh; this._dirtySlot(id - 1); }
  /** M7b: world-space line list (pairs of xyz) drawn unlit, depth-tested. */
  addLines(positions, color = [1, 0.85, 0.2]) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, positions instanceof Float32Array ? positions : new Float32Array(positions), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
    gl.vertexAttrib3f(1, 1, 1, 1);
    gl.bindVertexArray(null);
    const posArr = positions instanceof Float32Array ? positions.slice() : new Float32Array(positions);
    const o = { vao, vbo, count: posArr.length / 3, mode: gl.LINES, color, pos: posArr };
    this.overlays.push(o);
    this._invalidateDlist();
    return o;
  }
  /** M7b: replace the vertex data of an overlay created with addLines/addPoints. */
  updateOverlay(o, positions) {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, o.vbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, positions instanceof Float32Array ? positions : new Float32Array(positions));
    o.count = positions.length / 3;
    o.pos = positions instanceof Float32Array ? positions.slice() : new Float32Array(positions);
    this._invalidateDlist();
    return o;
  }
  /** M7b: world-space point list (xyz triplets), 5 px points. */
  addPoints(positions, color = [1, 1, 1], size = 5.0, opts = {}) {
    const gl = this.gl;
    const o = this.addLines(positions, color);
    o.mode = this.gl.POINTS;
    o.size = size;
    if (opts.alpha !== undefined) o.alpha = opts.alpha;
    if (opts.additive) o.additive = true;
    if (opts.colors && opts.colors.length === o.count * 3) {
      const cbo = gl.createBuffer(); gl.bindVertexArray(o.vao); gl.bindBuffer(gl.ARRAY_BUFFER, cbo);
      gl.bufferData(gl.ARRAY_BUFFER, opts.colors, gl.STATIC_DRAW); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 12, 0);
      gl.bindVertexArray(null); o.colors = true;
    }
    return o;
  }
  _evalScalarAnim(times, values, n, t) {
    const nt = times.length;
    if (!nt) return null;
    let i = 0;
    if (t >= times[nt - 1]) { const out = new Float32Array(n); for (let k = 0; k < n; k++) out[k] = values[(nt - 1) * n + k] || 0; return out; }
    if (t <= times[0]) { const out = new Float32Array(n); for (let k = 0; k < n; k++) out[k] = values[k] || 0; return out; }
    while (i < nt - 2 && t > times[i + 1]) i++;
    const t0 = times[i], t1 = times[i + 1];
    const f = t1 > t0 ? (t - t0) / (t1 - t0) : 0;
    const out = new Float32Array(n);
    for (let k = 0; k < n; k++) { const a = values[i * n + k] || 0; out[k] = a + ((values[(i + 1) * n + k] || 0) - a) * f; }
    return out;
  }
  /** G9: evaluate morph-weight animation tracks against the kernel anim clock (clip A/B blended by H_ANIM_W). */
  _updateMorphWeights() {
    const ma = this.morphAnims;
    if (!ma || !ma.length || !this.meshMorph) return;
    const t = this.state[ABI.H_ANIM_T] || 0;
    const wb = Math.max(0, Math.min(1, this.state[ABI.H_ANIM_W] || 0));
    for (const k in this.meshMorph) {
      const mm = this.meshMorph[k], mk = k | 0;
      if (this._morphManual && this._morphManual.has(mk)) continue;
      let A = null, B = null;
      for (const a of ma) { if (a.mk !== mk) continue; if (a.clip === 0) A = this._evalScalarAnim(a.times, a.values, a.n, t); else if (a.clip === 1 && wb > 0.001) B = this._evalScalarAnim(a.times, a.values, a.n, t); }
      if (!A && !B) continue;
      for (let i = 0; i < 4; i++) {
        const va = A && i < A.length ? A[i] : mm.w0[i];
        const vb = B && i < B.length ? B[i] : mm.w0[i];
        mm.w[i] = A ? (B ? va + (vb - va) * wb : va) : (B ? vb * wb + mm.w0[i] * (1 - wb) : mm.w0[i]);
      }
    }
  }
  _countDraw(mode, count, inst = 1) {
    if (!this._info) return;
    this._info.calls++;
    if (mode === this.gl.TRIANGLES) this._info.triangles += (count / 3) * inst;
    else this._info.lines += count * inst;
  }
  /** G17/K2: deterministic memory accounting (bytes) — replaces the non-deterministic browser JS-heap capture.
   *  Sums tracked host buffers (mesh/tex VBO+IBO bytes) plus the fixed kernel regions. */
  memBytes() {
    const gm = this.glMem || { mesh: 0, tex: 4 };
    const wasm = this.e && this.e.memory ? this.e.memory.buffer.byteLength : 0;
    const usedFloats = this.geo ? (this.geo[2] | 0) : 0;                 // kernel geo arena bytes actually in use
    const used = usedFloats * 4;
    return {
      meshBytes: gm.mesh, texBytes: gm.tex, wasmBytes: wasm, kernelUsedBytes: used,
      kernelCapBytes: (this.geoCap || 0) * 4,
      total: gm.mesh + gm.tex + wasm,                                      // peak (includes loader staging high-water)
      resident: gm.mesh + gm.tex + used,                                   // live geometry (CPU arena + GPU buffers)
      textures: this.textures ? this.textures.length : 0, geometries: this.meshes ? this.meshes.length : 0,
    };
  }
  /** G4: renderer.info-equivalent counters for the last render() call. */
  info() {
    return {
      render: { frame: this._frame || 0, calls: this._info ? this._info.calls : 0, triangles: this._info ? this._info.triangles : 0, lines: this._info ? this._info.lines : 0 },
      memory: { geometries: this.meshes ? this.meshes.length : 0, textures: this.textures ? this.textures.length : 0, ...this.glMem },
      programs: 1,
    };
  }
  _matVisible(mat) {
    if (mat.visible === false) return false;
    const m = (mat.layers !== undefined ? mat.layers : 0xffffffff) >>> 0;
    const c = (this.camLayers !== undefined ? this.camLayers : 0xffffffff) >>> 0;
    return (m & c) !== 0;
  }
  /** Build (or reuse) the per-command VAO: vertex stream + EBO + instance slice from this.ibo. */
  _ensureCmdVao(c, meshIx, first, count, mesh) {
    const gl = this.gl;
    let cv = this._cmdVaos[c];
    if (cv && cv.meshIx === meshIx && cv.first === first && cv.count === count) return cv;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vbo);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
    gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 2, gl.FLOAT, false, 32, 24);
    if (mesh.skinVbo) {
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.skinVbo);
      gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 4, gl.FLOAT, false, 32, 0);
      gl.enableVertexAttribArray(6); gl.vertexAttribPointer(6, 4, gl.FLOAT, false, 32, 16);
    }
    if (mesh.colVbo) {
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.colVbo);
      gl.enableVertexAttribArray(7); gl.vertexAttribPointer(7, 4, gl.FLOAT, false, 16, 0);
    }
    if (mesh.morphVbos) {
      for (let t = 0; t < mesh.morphCount; t++) {
        gl.bindBuffer(gl.ARRAY_BUFFER, mesh.morphVbos[t * 2]);
        gl.enableVertexAttribArray(8 + t * 2); gl.vertexAttribPointer(8 + t * 2, 3, gl.FLOAT, false, 12, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, mesh.morphVbos[t * 2 + 1]);
        gl.enableVertexAttribArray(9 + t * 2); gl.vertexAttribPointer(9 + t * 2, 3, gl.FLOAT, false, 12, 0);
      }
    }
    for (let a8 = 8; a8 < 16; a8++) gl.vertexAttrib4f(a8, 0, 0, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.ebo);
    const base = first * 16;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ibo);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 16, base + 0); gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 16, base + 12); gl.vertexAttribDivisor(3, 1);
    const matIx = this.geo[ABI.G_MESH_TBL + meshIx * ABI.MESH_HDR + 4] | 0;
    cv = { vao, meshIx, first, count, matIx, idxCount: mesh.idxCount };
    this._cmdVaos[c] = cv;
    return cv;
  }

  /** G4: transparent pass — back-to-front sorted per command, blend modes, no depth write. */
  _drawTransparent(dl) {
    const gl = this.gl;
    const cmds = dl[ABI.D_CMD_COUNT] | 0;
    const eye = this.camEye;
    let any = false;
    for (let c = 0; c < cmds; c++) {
      const o = ABI.D_CMDS + c * ABI.CMD_STRIDE;
      const meshIx = dl[o + 1] | 0, first = dl[o + 3] | 0, count = dl[o + 4] | 0;
      const mesh = this.meshes[meshIx];
      if (!mesh || count <= 0) continue;
      const matIx = this.geo[ABI.G_MESH_TBL + meshIx * ABI.MESH_HDR + 4] | 0;
      const mat = this._mat(matIx);
      if (!mat.transparent || !this._matVisible(mat)) continue;
      any = true;
      const arr = [];
      for (let k = 0; k < count; k++) {
        const io = ABI.D_INST + (first + k) * 4;
        const x = dl[io], y = dl[io + 1], z = dl[io + 2], slot = dl[io + 3];
        const dx = x - eye[0], dy = y - eye[1], dz = z - eye[2];
        arr.push([dx * dx + dy * dy + dz * dz, x, y, z, slot]);
      }
      arr.sort((a, b) => b[0] - a[0]);
      const buf = this._transBuf || (this._transBuf = new Float32Array(4096));
      for (let k = 0; k < count; k++) { const it = arr[k]; buf[k * 4] = it[1]; buf[k * 4 + 1] = it[2]; buf[k * 4 + 2] = it[3]; buf[k * 4 + 3] = it[4]; }
      if (!this.transIbo) this.transIbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.transIbo);
      gl.bufferData(gl.ARRAY_BUFFER, buf.subarray(0, count * 4), gl.DYNAMIC_DRAW);
      let tv = this._transVaos && this._transVaos[c];
      if (!tv || tv.meshIx !== meshIx) {
        const vao = gl.createVertexArray();
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vbo);
        gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
        gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
        gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 2, gl.FLOAT, false, 32, 24);
        if (mesh.skinVbo) {
          gl.bindBuffer(gl.ARRAY_BUFFER, mesh.skinVbo);
          gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 4, gl.FLOAT, false, 32, 0);
          gl.enableVertexAttribArray(6); gl.vertexAttribPointer(6, 4, gl.FLOAT, false, 32, 16);
        }
        if (mesh.colVbo) {
          gl.bindBuffer(gl.ARRAY_BUFFER, mesh.colVbo);
          gl.enableVertexAttribArray(7); gl.vertexAttribPointer(7, 4, gl.FLOAT, false, 16, 0);
        }
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.ebo);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.transIbo);
        gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 16, 0); gl.vertexAttribDivisor(2, 1);
        gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 16, 12); gl.vertexAttribDivisor(3, 1);
        tv = { vao, meshIx };
        if (!this._transVaos) this._transVaos = [];
        this._transVaos[c] = tv;
      } else gl.bindVertexArray(tv.vao);
      if (matIx !== this._lastMat) { this._bindMaterial(matIx); this._lastMat = matIx; }
      gl.enable(gl.BLEND);
      gl.depthMask(false);
      const B = mat.blending || 'normal';
      gl.blendEquation(gl.FUNC_ADD);
      if (B === 'additive') gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      else if (B === 'multiply') gl.blendFunc(gl.DST_COLOR, gl.ZERO);
      else if (B === 'subtract') { gl.blendEquation(gl.FUNC_REVERSE_SUBTRACT); gl.blendFunc(gl.SRC_ALPHA, gl.ONE); }
      else gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      {
        const dr = mat.drawRange;
        const ic = dr ? Math.max(0, Math.min(mesh.idxCount - dr.start, dr.count)) : mesh.idxCount;
        const io = dr ? dr.start * 2 : 0;
        this._countDraw(mat.wire ? gl.LINES : gl.TRIANGLES, ic, count); gl.drawElementsInstanced(mat.wire ? gl.LINES : gl.TRIANGLES, ic, gl.UNSIGNED_SHORT, io, count);
      }
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.blendEquation(gl.FUNC_ADD);
    }
    if (any) { gl.bindVertexArray(null); this._lastMat = -1; }
  }

  /** G10: camera-facing sprite (billboard). { pos:[x,y,z], size (world half-extent, default 0.5), color:[r,g,b],
   *  texture (slot from addTexture/addTextureCanvas, optional), layers, id }. Returns the sprite record. */
  addSprite(o = {}) {
    const sp = {
      pos: (o.pos || [0, 0, 0]).slice(),
      size: o.size !== undefined ? o.size : 0.5,
      color: (o.color || [1, 1, 1]).slice(),
      texture: o.texture !== undefined ? o.texture : 0,
      layers: o.layers !== undefined ? (o.layers >>> 0) : 0xffffffff,
      id: o.id !== undefined ? o.id : (this._spriteId = (this._spriteId || 0) + 1),
      visible: true,
    };
    this.sprites.push(sp);
    this._invalidateDlist();
    return sp;
  }
  removeSprite(sp) { const i = this.sprites.indexOf(sp); if (i >= 0) this.sprites.splice(i, 1); this._invalidateDlist(); }
  _drawSprites() {
    const sps = (this.sprites || []).filter(s => s.visible !== false);
    if (!sps.length) return;
    this._tu = null; this._curProg = null;
    const gl = this.gl;
    if (!this._spriteProg) {
      const vs = `#version 300 es
        uniform mat4 u_vp; uniform vec3 u_pos; uniform float u_size; uniform vec3 u_right; uniform vec3 u_up;
        out vec2 v_uv;
        void main() {
          vec2 corners[6] = vec2[6](vec2(-1.0, -1.0), vec2(1.0, -1.0), vec2(1.0, 1.0), vec2(-1.0, -1.0), vec2(1.0, 1.0), vec2(-1.0, 1.0));
          vec2 c = corners[gl_VertexID];
          v_uv = c * 0.5 + 0.5;
          vec3 wp = u_pos + u_right * (c.x * u_size) + u_up * (c.y * u_size);
          gl_Position = u_vp * vec4(wp, 1.0);
        }`;
      const fs = `#version 300 es
        precision highp float; in vec2 v_uv; out vec4 o; uniform vec4 u_col; uniform sampler2D u_tex; uniform float u_texOn;
        void main() {
          vec4 c = u_col;
          if (u_texOn > 0.5) { vec4 t = texture(u_tex, v_uv); c.rgb *= t.rgb; c.a *= t.a; }
          if (c.a < 0.02) discard;
          o = vec4(c.rgb, 1.0);
        }`;
      const sh = (t, src) => { const x = gl.createShader(t); gl.shaderSource(x, src); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
      const prog = gl.createProgram();
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, vs));
      gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, fs));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
      this._spriteProg = prog;
      const u = (n) => gl.getUniformLocation(prog, n);
      this._spriteU = { vp: u('u_vp'), pos: u('u_pos'), size: u('u_size'), right: u('u_right'), up: u('u_up'), col: u('u_col'), tex: u('u_tex'), texOn: u('u_texOn') };
      this._spriteVao = gl.createVertexArray();
    }
    // camera basis + view depth sort (far -> near)
    const v = this.view, A = this.ABI || ABI;
    const e = this.camEye || [0, 0, 0], t = this.camTarget || [0, 0, -1], up = this.camUp || [0, 1, 0];
    let f = [t[0] - e[0], t[1] - e[1], t[2] - e[2]]; let fl = Math.hypot(f[0], f[1], f[2]) || 1; f = f.map(x => x / fl);
    let r = [f[1] * up[2] - f[2] * up[1], f[2] * up[0] - f[0] * up[2], f[0] * up[1] - f[1] * up[0]]; let rl = Math.hypot(r[0], r[1], r[2]) || 1; r = r.map(x => x / rl);
    const u2 = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    const depth = (sp) => (sp.pos[0] - e[0]) * f[0] + (sp.pos[1] - e[1]) * f[1] + (sp.pos[2] - e[2]) * f[2];
    sps.sort((a, b) => depth(b) - depth(a));
    const vp = this.view.subarray(A.V_VP, A.V_VP + 16);
    gl.useProgram(this._spriteProg);
    gl.uniformMatrix4fv(this._spriteU.vp, false, vp);
    gl.uniform3f(this._spriteU.right, r[0], r[1], r[2]);
    gl.uniform3f(this._spriteU.up, u2[0], u2[1], u2[2]);
    gl.bindVertexArray(this._spriteVao);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(false);
    for (const sp of sps) {
      gl.uniform3f(this._spriteU.pos, sp.pos[0], sp.pos[1], sp.pos[2]);
      gl.uniform1f(this._spriteU.size, sp.size);
      gl.uniform4f(this._spriteU.col, sp.color[0], sp.color[1], sp.color[2], 1);
      const tex = sp.texture && this.textures[sp.texture];
      if (tex) {
        gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.uniform1i(this._spriteU.tex, 15); gl.uniform1f(this._spriteU.texOn, 1);
      } else gl.uniform1f(this._spriteU.texOn, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      if (this._info) { this._info.calls++; this._info.triangles += 2; }
    }
    gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindVertexArray(null);
    gl.depthMask(true);
    gl.useProgram(this.prog);
    this._lastMat = -1;
  }

  _ensureLineProg() {
    if (this.lineProg) return;
    const gl = this.gl;

      const lvs = `#version 300 es
        layout(location=0) in vec3 a_pos;
        layout(location=1) in vec3 a_col;
        out vec3 v_oc;
        uniform mat4 u_vp;
        uniform float u_pt;
        void main() { gl_Position = u_vp * vec4(a_pos, 1.0); gl_PointSize = u_pt; v_oc = a_col; }`;
      const lfs = `#version 300 es
        precision mediump float;
        uniform vec3 u_col; uniform float u_alpha; uniform float u_vcol; in vec3 v_oc; out vec4 o;
        void main() { o = vec4(mix(u_col, v_oc, u_vcol), u_alpha); }`;
      const sh2 = (t, src) => { const sh = gl.createShader(t); gl.shaderSource(sh, src); gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh)); return sh; };
      this.lineProg = gl.createProgram();
      gl.attachShader(this.lineProg, sh2(gl.VERTEX_SHADER, lvs));
      gl.attachShader(this.lineProg, sh2(gl.FRAGMENT_SHADER, lfs));
      gl.linkProgram(this.lineProg);
      if (!gl.getProgramParameter(this.lineProg, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(this.lineProg));
      this.uLineVp = gl.getUniformLocation(this.lineProg, 'u_vp');
      this.uLineCol = gl.getUniformLocation(this.lineProg, 'u_col');
      this.uLinePt = gl.getUniformLocation(this.lineProg, 'u_pt');
      this.uLineAlpha = gl.getUniformLocation(this.lineProg, 'u_alpha');
      this.uLineVcol = gl.getUniformLocation(this.lineProg, 'u_vcol');
      }
  _drawOverlays() {
    if (!this.overlays || this.overlays.length === 0) return;
    this._ensureLineProg();
    this._tu = null; this._curProg = null;
    const gl = this.gl;
    gl.useProgram(this.lineProg);
    gl.uniformMatrix4fv(this.uLineVp, false, this.view.subarray(ABI.V_VP, ABI.V_VP + 16));
    let _blOn = gl.isEnabled(gl.BLEND); let _blWas = _blOn;
    for (const o of this.overlays) {
      gl.uniform3f(this.uLineCol, o.color[0], o.color[1], o.color[2]);
      gl.uniform1f(this.uLinePt, o.size !== undefined ? o.size : 5.0);
      gl.uniform1f(this.uLineAlpha, o.alpha !== undefined ? o.alpha : 1.0);
      gl.uniform1f(this.uLineVcol, o.colors ? 1.0 : 0.0);
      const _wb = !!o.additive || (o.alpha !== undefined && o.alpha < 1);
      if (_wb && !_blOn) { gl.enable(gl.BLEND); _blOn = true; }
      gl.blendFunc(gl.SRC_ALPHA, o.additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
      gl.bindVertexArray(o.vao);
      this._countDraw(o.mode, o.count); gl.drawArrays(o.mode, 0, o.count);
    }
    if (_blOn && !_blWas) gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
    gl.useProgram(this.prog);
    this._lastMat = -1;
  }

  /** M7 raycast picking: screen point (canvas px, origin top-left) -> nearest
   *  alive entity whose bounding sphere the view ray hits (null when none).
   *  Uses the entity record pos/scale, mesh header radius and ENT_FLAGS liveness. */
  /** G10: triangle-accurate raycast pick. (px,py) canvas pixels (top-left origin).
   *  opts: number (legacy maxDist) or { layers, near, far, maxDist, overlays: true, lines: true, points: true, sprites: true }.
   *  Returns nearest hit { id, mesh, dist, point:[x,y,z], faceIndex, kind, hits } or null. */
  pick(px, py, opts = {}) {
    if (typeof opts === 'number') opts = { maxDist: opts };
    const rc = this.createRaycaster();
    rc.setFromCameraPx(px, py);
    if (opts.layers !== undefined) rc.setLayers(opts.layers);
    if (opts.near !== undefined) rc.near = opts.near;
    if (opts.far !== undefined) rc.far = opts.far;
    else if (opts.maxDist !== undefined) rc.far = opts.maxDist;
    let hits = rc.intersectEntities({ layers: opts.layers, maxDist: rc.far });
    const extra = [];
    if (opts.overlays !== false) {
      for (const o of (this.overlays || [])) {
        if (!o.pos) continue;
        const isLine = o.mode === this.gl.LINES;
        if (isLine && opts.lines === false) continue;
        if (!isLine && opts.points === false) continue;
        rc.intersectObject({ kind: isLine ? 'lines' : 'points', positions: o.pos, id: -1, layers: o.layers, threshold: isLine ? opts.lineThreshold : opts.pointThreshold }, extra);
      }
    }
    if (opts.sprites !== false) for (const sp of (this.sprites || [])) rc.intersectObject({ kind: 'sprite', pos: sp.pos, size: sp.size || 1, id: sp.id, layers: sp.layers }, extra);
    if (extra.length) hits = hits.concat(extra).sort((a, b) => a.distance - b.distance);
    if (!hits.length) return null;
    const h = hits[0];
    return { id: h.id, mesh: h.mesh !== undefined ? h.mesh : null, dist: h.distance, point: h.point, faceIndex: h.faceIndex, kind: h.kind, hits };
  }
  /** G10: host camera controls — createControls('orbit'|'trackball'|'pointerlock', dom, opts). */
  createControls(kind, dom, opts = {}) {
    if (kind === 'orbit') return new OrbitControls(dom, opts);
    if (kind === 'trackball') return new TrackballControls(dom, opts);
    if (kind === 'pointerlock') return new PointerLockControls(dom, opts);
    throw new Error('createControls: unknown kind ' + kind);
  }
  /** G10: Raycaster bound to this host (use for explicit object lists / NDC rays / layers / near-far). */
  createRaycaster() { if (!this.ABI) this.ABI = ABI; return new Raycaster(this); }
  setTint(id, r, g, b) { const o = this._staticBase(id) + 8; this.state[o] = r; this.state[o + 1] = g; this.state[o + 2] = b; this.state[o + 3] = 1; this._dirtySlot(id - 1); }

  /** Upload an image (PNG/JPEG) as a texture slot; returns the slot index (1+n). */
  /** G2: Basis Universal transcoder (vendor/basis/basis_transcoder.js + .wasm, three r160 build). */
  async _basis() {
    if (!this._basisMod) {
      if (!window.BASIS) {
        await new Promise((res, rej) => {
          const s = document.createElement('script');
          s.src = new URL('../../vendor/basis/basis_transcoder.js', import.meta.url).href;
          s.onload = res; s.onerror = () => rej(new Error('basis_transcoder.js load failed'));
          document.head.appendChild(s);
        });
      }
      const base = new URL('../../vendor/basis/', import.meta.url).href;
      this._basisMod = await window.BASIS({ locateFile: (f) => base + f });
      if (this._basisMod.initializeBasis) this._basisMod.initializeBasis();
    }
    return this._basisMod;
  }

  /** M8/G2 KTX2 support: uncompressed vkFormat 37 RGBA8_UNORM / 43 sRGB_ALPHA8, and Basis Universal
   *  supercompressed (vkFormat 0: ETC1S / UASTC) transcoded via the Basis transcoder (BC1/BC3 when
   *  S3TC is present, else RGBA8; full mip chain). Returns a texture slot. */
  async addTextureKTX2(url, opts = {}) {
    const buf = new Uint8Array(await (await fetch(url, { cache: 'no-store' })).arrayBuffer());
    const dv = new DataView(buf.buffer);
    const magic = [0xAB, 0x4B, 0x54, 0x58, 0x20, 0x32, 0x30, 0xBB, 0x0D, 0x0A, 0x1A, 0x0A];
    for (let i = 0; i < 12; i++) if (buf[i] !== magic[i]) throw new Error('not a KTX2 file (bad identifier)');
    const vkFormat = dv.getUint32(12, true);
    const w = dv.getUint32(20, true), h = dv.getUint32(24, true);
    const levels = dv.getUint32(40, true) || 1;      // levelCount at byte 40
    const ioff = Number(dv.getBigUint64(80, true));  // level 0 index: byteOffset u64 at 80
    const isSRGB = vkFormat === 43;
    if (vkFormat === 0) {
      // Basis Universal supercompressed (ETC1S / UASTC)
      const B = await this._basis();
      const file = new (B.KTX2File || B.BasisFile)(buf);
      if (file.isValid && !file.isValid()) throw new Error('KTX2: file invalid (unsupported supercompression?)');
      if (!file.startTranscoding()) throw new Error('KTX2 Basis: startTranscoding failed (corrupt file?)');
      const levels = file.getLevels(), w0 = file.getWidth(), h0 = file.getHeight();
      const hasAlpha = file.getHasAlpha();
      const gl = this.gl;
      const s3tc = gl.getExtension('EXT_texture_compression_s3tc') || gl.getExtension('WEBGL_compressed_texture_s3tc');
      let target, glFmt = 0, compressed = false, name = 'rgba8';
      if (s3tc) {
        if (hasAlpha) { target = 3; glFmt = s3tc.COMPRESSED_RGBA_S3TC_DXT5_EXT; compressed = true; name = 'bc3'; }
        else { target = 2; glFmt = s3tc.COMPRESSED_RGB_S3TC_DXT1_EXT; compressed = true; name = 'bc1'; }
      } else target = 13;   // RGBA32 (uncompressed)
      if (file.getHasAlpha && hasAlpha && target === 2) target = 3;
      const t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, t);
      let okAll = true;
      for (let lvl = 0; lvl < levels; lvl++) {
        const lw = Math.max(1, w0 >> lvl), lh = Math.max(1, h0 >> lvl);
        const sz = file.getImageTranscodedSizeInBytes(lvl, 0, 0, target);
        const d = new Uint8Array(sz);
        const ok = file.transcodeImage(d, lvl, 0, 0, target, 0, -1, -1);
        if (!ok) { okAll = false; break; }
        if (compressed) gl.compressedTexImage2D(gl.TEXTURE_2D, lvl, glFmt, lw, lh, 0, d);
        else gl.texImage2D(gl.TEXTURE_2D, lvl, gl.RGBA8, lw, lh, 0, gl.RGBA, gl.UNSIGNED_BYTE, d);
      }
      file.close();
      if (!okAll) throw new Error('KTX2 Basis: transcode failed (target ' + target + ')');
      this._texParams(t, opts);
      const slot = this.textures.length;
      this.textures[slot] = t;
      this.texInfo = this.texInfo || [];
      this.texInfo[slot] = Object.assign(this._normTexInfo(opts), { src: { kind: 'ktx2', basis: name, width: w0, height: h0, levels } });
      this.glMem.tex += Math.round(w0 * h0 * (compressed ? (name === 'bc3' ? 1 : 0.5) : 4) * 1.33);
      this._lastMat = -1; this._invalidateDlist();
      return slot;
    }
    if (vkFormat !== 37 && vkFormat !== 43) throw new Error('unsupported KTX2 vkFormat ' + vkFormat + ' (uncompressed RGBA8 or Basis Universal)');
    const gl = this.gl;
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, isSRGB ? gl.SRGB8_ALPHA8 : gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, buf.subarray(ioff, ioff + w * h * 4));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    const slot = this.textures.length;
    this.textures[slot] = t;
    this.glMem.tex += Math.round(w * h * 4 * 1.33);
    this._lastMat = -1;
    this._invalidateDlist();
    return slot;
  }

  /** G2 texture sampler controls: opts { wrap: 'clamp'|'repeat'|'mirror'|[s,t], filter: 'nearest'|'linear'|'nearestMipmap'|'linearMipmap'|'trilinear', aniso: number } */
  _normTexInfo(o = {}) {
    return { wrap: o.wrap !== undefined ? o.wrap : 'clamp', filter: o.filter || 'trilinear', aniso: o.aniso || 1 };
  }
  _texParams(t, o = {}) {
    const gl = this.gl;
    const W = { clamp: gl.CLAMP_TO_EDGE, repeat: gl.REPEAT, mirror: gl.MIRRORED_REPEAT };
    const F = {
      nearest: [gl.NEAREST, gl.NEAREST], linear: [gl.LINEAR, gl.LINEAR],
      nearestMipmap: [gl.NEAREST_MIPMAP_NEAREST, gl.NEAREST],
      linearMipmap: [gl.LINEAR_MIPMAP_NEAREST, gl.LINEAR],
      trilinear: [gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR],
    };
    const wrap = o.wrap !== undefined ? o.wrap : 'clamp';
    const ws = Array.isArray(wrap) ? wrap[0] : wrap, wt = Array.isArray(wrap) ? wrap[1] : wrap;
    const f = F[o.filter || 'trilinear'] || F.trilinear;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, W[ws] !== undefined ? W[ws] : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, W[wt] !== undefined ? W[wt] : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f[0]);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f[1]);
    if (o.aniso > 1) {
      if (!this._aniso) this._aniso = gl.getExtension('EXT_texture_filter_anisotropic');
      if (this._aniso) {
        const mx = gl.getParameter(this._aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1;
        gl.texParameterf(gl.TEXTURE_2D, this._aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(o.aniso, mx));
      }
    }
  }
  /** G2: linear workflow — decode sRGB textures (SRGB8_ALPHA8) and encode linear->sRGB on output. Default off keeps the pinned golden. */
  setColorManagement(on = true) {
    this.colorManagement = !!on;
    this._lastMat = -1; this._invalidateDlist();
    return this;
  }

  /** G2: change sampler state of an existing texture slot (wrap/filter/anisotropy). */
  setTextureParams(slot, opts = {}) {
    this.texInfo = this.texInfo || [];
    const info = Object.assign(this._normTexInfo({}), this.texInfo[slot] || {}, opts);
    this.texInfo[slot] = info;
    const t = this.textures[slot];
    if (t) {
      const gl = this.gl;
      const prev = gl.getParameter(gl.ACTIVE_TEXTURE);
      gl.activeTexture(gl.TEXTURE1);
      this._texParams(t, info);
      gl.activeTexture(prev);
    }
    return this;
  }

  /** G2: create a texture slot from raw RGBA bytes (Uint8Array w*h*4) — DataTexture equivalent. */
  addTextureData(width, height, data, opts = {}) {
    const gl = this.gl;
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, opts.flipY ? true : false);
    gl.texImage2D(gl.TEXTURE_2D, 0, opts.srgb ? gl.SRGB8_ALPHA8 : gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.generateMipmap(gl.TEXTURE_2D);
    this._texParams(t, opts);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    const slot = this.textures.length;
    this.textures[slot] = t;
    this.texInfo = this.texInfo || [];
    this.texInfo[slot] = Object.assign(this._normTexInfo(opts), { src: { kind: 'data', width, height, flipY: !!opts.flipY } });
    this.glMem.tex += Math.round(width * height * 4 * 1.33);
    this._lastMat = -1; this._invalidateDlist();
    return slot;
  }
  /** G2: texture slot from an HTMLCanvasElement (CanvasTexture equivalent). */
  addTextureCanvas(el, opts = {}) {
    const gl = this.gl;
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, opts.flipY ? true : false);
    gl.texImage2D(gl.TEXTURE_2D, 0, opts.srgb ? gl.SRGB8_ALPHA8 : gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, el);
    gl.generateMipmap(gl.TEXTURE_2D);
    this._texParams(t, opts);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    const slot = this.textures.length;
    this.textures[slot] = t;
    this.texInfo = this.texInfo || [];
    this.texInfo[slot] = Object.assign(this._normTexInfo(opts), { src: { kind: 'canvas', el, flipY: !!opts.flipY } });
    const _tb = Math.round((el.width || 1) * (el.height || 1) * 4 * 1.33);
    this.glMem.tex += _tb;
    this._texBytes = this._texBytes || []; this._texBytes[slot] = _tb;
    this._lastMat = -1; this._invalidateDlist();
    return slot;
  }
  /** G2: texture slot from an HTMLVideoElement (VideoTexture equivalent; call updateTexture(slot) per frame). */
  addTextureVideo(el, opts = {}) {
    const gl = this.gl;
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, opts.flipY ? true : false);
    if (el.readyState >= 2) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, el);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
    gl.generateMipmap(gl.TEXTURE_2D);
    this._texParams(t, opts);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    const slot = this.textures.length;
    this.textures[slot] = t;
    this.texInfo = this.texInfo || [];
    this.texInfo[slot] = Object.assign(this._normTexInfo(opts), { src: { kind: 'video', el, flipY: !!opts.flipY } });
    this._lastMat = -1; this._invalidateDlist();
    return slot;
  }
  /** G2: re-upload a canvas/video-backed texture slot (call after the source changed). */
  updateTexture(slot) {
    const info = this.texInfo && this.texInfo[slot];
    const el = info && info.src && info.src.el;
    if (!el) return this;
    const gl = this.gl;
    const prev = gl.getParameter(gl.ACTIVE_TEXTURE);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.textures[slot]);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, !!info.src.flipY);
    if (info.src.kind !== 'video' || el.readyState >= 2) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, el);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.activeTexture(prev);
    this._lastMat = -1;
    return this;
  }

  /** G2: static cube map from 6 face images, order [+X, -X, +Y, -Y, +Z, -Z] (CubeTexture equivalent). Returns a cube slot. */
  async addCubeTexture(urls, opts = {}) {
    if (!Array.isArray(urls) || urls.length !== 6) throw new Error('addCubeTexture: need 6 face urls [+X,-X,+Y,-Y,+Z,-Z]');
    const gl = this.gl;
    const imgs = [];
    for (const u of urls) imgs.push(await createImageBitmap(await (await fetch(u, { cache: 'no-store' })).blob()));
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE14);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, t);
    const faces = [gl.TEXTURE_CUBE_MAP_POSITIVE_X, gl.TEXTURE_CUBE_MAP_NEGATIVE_X, gl.TEXTURE_CUBE_MAP_POSITIVE_Y, gl.TEXTURE_CUBE_MAP_NEGATIVE_Y, gl.TEXTURE_CUBE_MAP_POSITIVE_Z, gl.TEXTURE_CUBE_MAP_NEGATIVE_Z];
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    for (let i = 0; i < 6; i++) gl.texImage2D(faces[i], 0, opts.srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, imgs[i]);
    gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const ws = opts.wrap === 'clamp' ? gl.CLAMP_TO_EDGE : gl.REPEAT;
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_S, ws);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_T, ws);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_R, ws);
    this.cubeTextures = this.cubeTextures || [];
    const slot = this.cubeTextures.length;
    this.cubeTextures[slot] = t;
    this.cubeInfo = this.cubeInfo || [];
    this.cubeInfo[slot] = { faces: urls.slice(), srgb: !!opts.srgb, width: imgs[0].width, height: imgs[0].height };
    this.glMem.tex += Math.round(imgs[0].width * imgs[0].height * 4 * 1.33 * 8);
    gl.activeTexture(gl.TEXTURE1);
    return slot;
  }
  /** G2: use a cube slot as the scene environment (PBR kinds sample it with samplerCube; pass -1 to disable). */
  setEnvCube(slot, intensity = 1) {
    this.envCube = slot | 0;
    this.envCubeOn = (slot | 0) >= 0 ? intensity : 0;
    this._lastMat = -1; this._invalidateDlist();
    return this;
  }

  /** G2: DDS loader — uncompressed RGBA8 or compressed S3TC (DXT1/DXT3/DXT5) with full mip chain. */
  async addTextureDDS(url, opts = {}) {
    const buf = await (await fetch(url, { cache: 'no-store' })).arrayBuffer();
    if (buf.byteLength < 128 || new Uint8Array(buf, 0, 4)[0] !== 0x44) throw new Error('DDS: bad file (len=' + buf.byteLength + ' url=' + url + ')');
    const dv = new DataView(buf), u8 = new Uint8Array(buf);
    const fourcc = String.fromCharCode(u8[84], u8[85], u8[86], u8[87]);
    const height = dv.getUint32(12, true), width = dv.getUint32(16, true);
    const mips = Math.max(1, dv.getUint32(28, true));
    const gl = this.gl;
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, t);
    const dataOff = 128;
    let usedMips = 0;
    if (fourcc === 'DXT1' || fourcc === 'DXT3' || fourcc === 'DXT5') {
      if (!this._s3tc) this._s3tc = gl.getExtension('EXT_texture_compression_s3tc') || gl.getExtension('WEBGL_compressed_texture_s3tc');
      if (!this._s3tc) throw new Error('DDS: S3TC extension unavailable');
      const fmt = fourcc === 'DXT1' ? this._s3tc.COMPRESSED_RGBA_S3TC_DXT1_EXT : fourcc === 'DXT3' ? this._s3tc.COMPRESSED_RGBA_S3TC_DXT3_EXT : this._s3tc.COMPRESSED_RGBA_S3TC_DXT5_EXT;
      const bs = fourcc === 'DXT1' ? 8 : 16;
      let off = dataOff, w = width, h = height;
      for (let m = 0; m < mips; m++) {
        const sz = Math.max(1, (w + 3) >> 2) * Math.max(1, (h + 3) >> 2) * bs;
        if (off + sz > buf.byteLength) break;
        gl.compressedTexImage2D(gl.TEXTURE_2D, m, fmt, w, h, 0, new Uint8Array(buf, off, sz));
        off += sz; usedMips++;
        w = Math.max(1, w >> 1); h = Math.max(1, h >> 1);
      }
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(buf, dataOff));
      gl.generateMipmap(gl.TEXTURE_2D);
      usedMips = 1;
    }
    const info = Object.assign({ wrap: 'repeat', filter: usedMips > 1 || fourcc.indexOf('DXT') < 0 ? 'trilinear' : 'linear' }, opts);
    this._texParams(t, info);
    const slot = this.textures.length;
    this.textures[slot] = t;
    this.texInfo = this.texInfo || [];
    this.texInfo[slot] = Object.assign(this._normTexInfo(info), { src: { kind: 'dds', fourcc, width, height, mips: usedMips } });
    this.glMem.tex += Math.round((buf.byteLength - 128) * 1.05);
    this._lastMat = -1; this._invalidateDlist();
    return slot;
  }

  /** G2: Radiance .hdr (RGBE) loader -> RGBA16F float texture slot (use for env maps / HDR base). */
  _parseHDR(b) {
    let p = 0;
    const td = new TextDecoder();
    const readLine = () => { let e = p; while (e < b.length && b[e] !== 10) e++; const out = td.decode(b.subarray(p, e)); p = e + 1; return out; };
    for (let guard = 0; guard < 256; guard++) { const line = readLine(); if (line === '') break; }
    const res = readLine().trim();
    const m = /-Y (\d+) \+X (\d+)/.exec(res) || /\+Y (\d+) \+X (\d+)/.exec(res) || /-Y (\d+) -X (\d+)/.exec(res);
    if (!m) throw new Error('HDR: bad resolution line: ' + res);
    const height = +m[1], width = +m[2];
    const out = new Float32Array(width * height * 4);
    for (let y = 0; y < height; y++) {
      let handled = false;
      if (width >= 8 && width <= 32767 && p + 4 <= b.length && b[p] === 2 && b[p + 1] === 2 && (((b[p + 2] << 8) | b[p + 3]) === width)) {
        p += 4;
        const scan = new Uint8Array(width * 4);
        for (let c = 0; c < 4; c++) {
          let x = 0;
          while (x < width) {
            const cnt = b[p++];
            if (cnt > 128) { const val = b[p++]; const n = cnt - 128; for (let i = 0; i < n; i++) scan[c * width + x++] = val; }
            else { for (let i = 0; i < cnt; i++) scan[c * width + x++] = b[p++]; }
          }
        }
        for (let x = 0; x < width; x++) {
          const r = scan[x], g2 = scan[width + x], b2 = scan[2 * width + x], ex = scan[3 * width + x];
          const f = ex ? Math.pow(2, ex - 128) / 256 : 0;
          const o = (y * width + x) * 4;
          out[o] = r * f; out[o + 1] = g2 * f; out[o + 2] = b2 * f; out[o + 3] = 1;
        }
        handled = true;
      }
      if (!handled) {
        for (let x = 0; x < width; x++) {
          const r = b[p++], g2 = b[p++], b2 = b[p++], ex = b[p++];
          const f = ex ? Math.pow(2, ex - 128) / 256 : 0;
          const o = (y * width + x) * 4;
          out[o] = r * f; out[o + 1] = g2 * f; out[o + 2] = b2 * f; out[o + 3] = 1;
        }
      }
    }
    return { width, height, data: out };
  }
  async addTextureHDR(url, opts = {}) {
    const buf = new Uint8Array(await (await fetch(url, { cache: 'no-store' })).arrayBuffer());
    const { width, height, data } = this._parseHDR(buf);
    const gl = this.gl;
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.FLOAT, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, opts.wrap === 'repeat' ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, opts.wrap === 'repeat' ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    const slot = this.textures.length;
    this.textures[slot] = t;
    this.texInfo = this.texInfo || [];
    this.texInfo[slot] = Object.assign(this._normTexInfo(Object.assign({}, opts, { filter: 'linear' })), { src: { kind: 'hdr', width, height } });
    this.glMem.tex += width * height * 8;
    this._lastMat = -1; this._invalidateDlist();
    return slot;
  }

  async addTexture(url, opts = {}) {
    const img = await createImageBitmap(await (await fetch(url, { cache: 'no-store' })).blob());
    const gl = this.gl;
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, opts.srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, img.width, img.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    this._texParams(t, opts);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    const slot = this.textures.length;
    this.textures[slot] = t;
    this.texInfo = this.texInfo || [];
    this.texInfo[slot] = Object.assign(this._normTexInfo(opts), { srgb: !!opts.srgb });
    this.glMem.tex += Math.round((img.width || 1) * (img.height || 1) * 4 * 1.33);
    this._lastMat = -1;
    this._invalidateDlist();
    return slot;
  }

  /** Point a material (geo registry material id) at a texture slot (0 = none). */
  setMaterialTex(matId, texSlot) {
    this.geo[ABI.G_MAT_TBL + matId * ABI.MAT_HDR + ABI.MAT_TEX] = texSlot;
    this._lastMat = -1;
    this._invalidateDlist();
  }

  // ── render targets + post-processing (Phase 4.1) ──────────────────────────
  /** Offscreen render target (RGBA8 colour + DEPTH_COMPONENT16). */
  /** G4 render target: addRenderTarget(w, h, { depthTexture, msaa, srgb }) ->
   *  { w, h, fbo, tex, depthTex, msaa, msFbo }. Use renderTo(rt) to draw into it and readRenderTarget(rt) to read pixels back. */
  addRenderTarget(w, h, opts = {}) {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE7);              // dedicated rt unit (0 = static, 1.. = materials)
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (opts.float) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, opts.srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, opts.nearest ? gl.NEAREST : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, opts.nearest ? gl.NEAREST : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    let depthTex = null;
    if (opts.depthTexture) {
      depthTex = gl.createTexture();
      gl.activeTexture(gl.TEXTURE7);
      gl.bindTexture(gl.TEXTURE_2D, depthTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, w, h, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depthTex, 0);
      gl.bindTexture(gl.TEXTURE_2D, null);
    } else {
      const depth = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    }
    const nAtt = Math.max(1, opts.mrt | 0);
    const texs = [tex];
    if (nAtt > 1) {
      const bufs = [gl.COLOR_ATTACHMENT0];
      for (let i = 1; i < nAtt; i++) {
        const t2 = gl.createTexture();
        gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, t2);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t2, 0);
        texs.push(t2); bufs.push(gl.COLOR_ATTACHMENT0 + i);
      }
      gl.drawBuffers(bufs);
    }
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('render target incomplete');
    // optional MSAA target: draw into msFbo, resolve (blit) into fbo (tex [+ depthTex])
    let msaa = opts.msaa | 0, msFbo = null;
    if (msaa > 1) {
      const maxS = gl.getParameter(gl.MAX_SAMPLES) || 4;
      msaa = Math.min(msaa, maxS);
      msFbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, msFbo);
      const crb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, crb);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, msaa, gl.RGBA8, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, crb);
      const drb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, drb);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, msaa, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, drb);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); throw new Error('MSAA render target incomplete'); }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE0);
    this._invalidateDlist();
    return { w, h, fbo, tex, texs, mrt: nAtt, depthTex, msaa: msaa > 1 ? msaa : 0, msFbo };
  }
  /** G4: render the scene into rt (MSAA targets resolve into rt.tex / rt.depthTex via blit). */
  renderTo(rt) {
    const gl = this.gl;
    const saveAspect = this.view[ABI.V_ASPECT];
    this.view[ABI.V_ASPECT] = rt.w / rt.h;
    const ms = rt.msaa > 1;
    gl.bindFramebuffer(gl.FRAMEBUFFER, ms ? rt.msFbo : rt.fbo);
    this._rtTarget = rt;
    const n = this.render();
    this._rtTarget = null;
    if (ms) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, rt.msFbo);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, rt.fbo);
      gl.blitFramebuffer(0, 0, rt.w, rt.h, 0, 0, rt.w, rt.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      if (rt.depthTex) gl.blitFramebuffer(0, 0, rt.w, rt.h, 0, 0, rt.w, rt.h, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height); this._vpW = -1;
    this.view[ABI.V_ASPECT] = saveAspect;
    this._invalidateDlist();
    return n;
  }
  /** G4: read RGBA8 pixels from a render target (bottom-left origin). */
  readRenderTarget(rt, x = 0, y = 0, w = rt.w, h = rt.h, att = 0) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, rt.fbo);
    if (att > 0) gl.readBuffer(gl.COLOR_ATTACHMENT0 + att);
    const data = new Uint8Array(w * h * 4);
    gl.readPixels(x, y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data);
    if (att > 0) gl.readBuffer(gl.COLOR_ATTACHMENT0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { width: w, height: h, data };
  }
  /** G4: restrict draws to a scissor rect (canvas pixels, bottom-left origin); null clears. */
  setScissor(x, y, w, h) {
    this._scissor = (x === null || x === undefined) ? null : { x: x | 0, y: y | 0, w: w | 0, h: h | 0 };
    return this;
  }
  /** G4: explicit viewport rect (canvas pixels); null restores the full target. */
  setViewport(x, y, w, h) {
    this._viewport = (x === null || x === undefined) ? null : { x: x | 0, y: y | 0, w: w | 0, h: h | 0 };
    return this;
  }

  /** M8 custom shader hook: supply your own post-pass fragment shader
   *  (interface: in vec2 v_uv, out vec4 o, uniform sampler2D u_tex, uniform vec2 u_res). */
  setPostShader(fragSrc) {
    this._customPostSrc = fragSrc || null;
    this._postProg = null;      // force recompile on next renderPost
    return this;
  }
  _ensurePost() {
    if (this._postProg) return;
    const gl = this.gl;
    const vs = `#version 300 es
      out vec2 v_uv;
      void main() {
        vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
        v_uv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
      }`;
    const fs = this._customPostSrc || `#version 300 es
      precision highp float;
      in vec2 v_uv; out vec4 o;
      uniform sampler2D u_tex; uniform int u_mode; uniform vec2 u_res;
      void main() {
        vec3 c = texture(u_tex, v_uv).rgb;
        if (u_mode == 1) { float g = dot(c, vec3(0.299, 0.587, 0.114)); c = vec3(g); }
        else if (u_mode == 2) { vec2 d = v_uv - 0.5; c *= clamp(1.0 - dot(d, d) * 1.8, 0.0, 1.0); }
        else if (u_mode == 3) { c = 1.0 - c; }
        else if (u_mode == 4) {   // 3x3 box blur
          vec2 px = 1.0 / u_res; vec3 s = vec3(0.0);
          for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) s += texture(u_tex, v_uv + vec2(float(x), float(y)) * px).rgb;
          c = s / 9.0;
        }
        o = vec4(c, 1.0);
      }`;
    const sh = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, vs));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    this._postProg = prog;
    this._postTex = gl.getUniformLocation(prog, 'u_tex');
    this._postMode = gl.getUniformLocation(prog, 'u_mode');
    this._postRes = gl.getUniformLocation(prog, 'u_res');
    this._postVao = gl.createVertexArray();
  }

  /** Render the scene into an offscreen target, then blit it to the canvas
   *  through a post pass: 0 blit, 1 grayscale, 2 vignette, 3 invert, 4 blur. */
  renderPost(rt, mode = 0) { this._tu = null; this._curProg = null;
    const gl = this.gl;
    const saveAspect = this.view[ABI.V_ASPECT];
    this.view[ABI.V_ASPECT] = rt.w / rt.h;
    gl.bindFramebuffer(gl.FRAMEBUFFER, rt.fbo);
    this._rtTarget = rt;
    this.render();                              // scene -> target (own clear)
    this._rtTarget = null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height); this._vpW = -1;
    gl.disable(gl.DEPTH_TEST);
    this._ensurePost();
    gl.useProgram(this._postProg);
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D, rt.tex);
    gl.uniform1i(this._postTex, 7);
    gl.uniform1i(this._postMode, mode | 0);
    gl.uniform2f(this._postRes, rt.w, rt.h);
    gl.bindVertexArray(this._postVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.bindTexture(gl.TEXTURE_2D, null);   // unbind rt.tex on unit 7 (feedback loop + unit 0 untouched)
    gl.activeTexture(gl.TEXTURE0);
    gl.enable(gl.DEPTH_TEST);
    this.view[ABI.V_ASPECT] = saveAspect;
    gl.useProgram(this.prog);                   // replay path assumes main program bound
    this._lastMat = -1;
    this._invalidateDlist();                    // scene program/state was replaced
    return 1;
  }

  // ── G7: post-processing pass chain (EffectComposer-style) + bloom ──────────
  /** G7: shader prewarm — force-init GL state, compile the post/bloom programs, and bind every material once so
   *  custom material shaders compile and link up front instead of on first draw. Returns a summary. */
  compile() {
    const gl = this.gl;
    if (!this.dp) throw new Error('compile: engine not initialised');
    this._ensurePost();
    const mc = this.geo ? (this.geo[ABI.G_MAT_COUNT] | 0) : 0;
    let compiled = 1;
    for (let i = 2; i < mc; i++) { try { this._bindMaterial(i); compiled++; } catch (e) { /* skip */ } }
    gl.useProgram(this.prog);
    this._lastMat = -1;
    this._invalidateDlist();
    return { programs: compiled, post: true, passProgs: this._passProgs ? this._passProgs.size : 0 };
  }
  _mat4Inv(m) {
    const inv = new Float32Array(16);
    inv[0] = m[5] * m[10] * m[15] - m[5] * m[11] * m[14] - m[9] * m[6] * m[15] + m[9] * m[7] * m[14] + m[13] * m[6] * m[11] - m[13] * m[7] * m[10];
    inv[4] = -m[4] * m[10] * m[15] + m[4] * m[11] * m[14] + m[8] * m[6] * m[15] - m[8] * m[7] * m[14] - m[12] * m[6] * m[11] + m[12] * m[7] * m[10];
    inv[8] = m[4] * m[9] * m[15] - m[4] * m[11] * m[13] - m[8] * m[5] * m[15] + m[8] * m[7] * m[13] + m[12] * m[5] * m[11] - m[12] * m[7] * m[9];
    inv[12] = -m[4] * m[9] * m[14] + m[4] * m[10] * m[13] + m[8] * m[5] * m[14] - m[8] * m[6] * m[13] - m[12] * m[5] * m[10] + m[12] * m[6] * m[9];
    inv[1] = -m[1] * m[10] * m[15] + m[1] * m[11] * m[14] + m[9] * m[2] * m[15] - m[9] * m[3] * m[14] - m[13] * m[2] * m[11] + m[13] * m[3] * m[10];
    inv[5] = m[0] * m[10] * m[15] - m[0] * m[11] * m[14] - m[8] * m[2] * m[15] + m[8] * m[3] * m[14] + m[12] * m[2] * m[11] - m[12] * m[3] * m[10];
    inv[9] = -m[0] * m[9] * m[15] + m[0] * m[11] * m[13] + m[8] * m[1] * m[15] - m[8] * m[3] * m[13] - m[12] * m[1] * m[11] + m[12] * m[3] * m[9];
    inv[13] = m[0] * m[9] * m[14] - m[0] * m[10] * m[13] - m[8] * m[1] * m[14] + m[8] * m[2] * m[13] + m[12] * m[1] * m[10] - m[12] * m[2] * m[9];
    inv[2] = m[1] * m[6] * m[15] - m[1] * m[7] * m[14] - m[5] * m[2] * m[15] + m[5] * m[3] * m[14] + m[13] * m[2] * m[7] - m[13] * m[3] * m[6];
    inv[6] = -m[0] * m[6] * m[15] + m[0] * m[7] * m[14] + m[4] * m[2] * m[15] - m[4] * m[3] * m[14] - m[12] * m[2] * m[7] + m[12] * m[3] * m[6];
    inv[10] = m[0] * m[5] * m[15] - m[0] * m[7] * m[13] - m[4] * m[1] * m[15] + m[4] * m[3] * m[13] + m[12] * m[1] * m[7] - m[12] * m[3] * m[5];
    inv[14] = -m[0] * m[5] * m[14] + m[0] * m[6] * m[13] + m[4] * m[1] * m[14] - m[4] * m[2] * m[13] - m[12] * m[1] * m[6] + m[12] * m[2] * m[5];
    inv[3] = -m[1] * m[6] * m[11] + m[1] * m[7] * m[10] + m[5] * m[2] * m[11] - m[5] * m[3] * m[10] - m[9] * m[2] * m[7] + m[9] * m[3] * m[6];
    inv[7] = m[0] * m[6] * m[11] - m[0] * m[7] * m[10] - m[4] * m[2] * m[11] + m[4] * m[3] * m[10] + m[8] * m[2] * m[7] - m[8] * m[3] * m[6];
    inv[11] = -m[0] * m[5] * m[11] + m[0] * m[7] * m[9] + m[4] * m[1] * m[11] - m[4] * m[3] * m[9] - m[8] * m[1] * m[7] + m[8] * m[3] * m[5];
    inv[15] = m[0] * m[5] * m[10] - m[0] * m[6] * m[9] - m[4] * m[1] * m[10] + m[4] * m[2] * m[9] + m[8] * m[1] * m[6] - m[8] * m[2] * m[5];
    let det = m[0] * inv[0] + m[1] * inv[4] + m[2] * inv[8] + m[3] * inv[12];
    det = det ? 1 / det : 0;
    for (let i = 0; i < 16; i++) inv[i] *= det;
    return inv;
  }
  /** G7: procedural sky backdrop — setSky({top, horizon, sunDir, sunColor, sunSize, ground}) drawn behind the scene
   *  in every render(); setSky(null) disables (clear colour only). */
  setSky(cfg) {
    this.sky = cfg || null;
    this._invalidateDlist();
    return this;
  }
  /** Scene background image (three `scene.background = Texture | CubeTexture`).
   *  bg = { kind: 'tex'|'cube', slot, aspect?, flipY?, intensity? } or null to clear. Drawn fullscreen after clear, before sky. */
  setBackground(bg) { this.bg = bg || null; return this; }
  _drawBackground() {
    const gl = this.gl, bg = this.bg;
    if (!bg) return;
    const vs = `#version 300 es
        out vec2 v_uv;
        void main() { vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); v_uv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
    const mk = (fs) => {
      const sh = (t, src) => { const x = gl.createShader(t); gl.shaderSource(x, src); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
      const prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
      const u = (n) => gl.getUniformLocation(prog, n); return { prog, u };
    };
    const e = this.camEye || [0, 0, 0], t = this.camTarget || [0, 0, -1], up = this.camUp || [0, 1, 0];
    const inten = bg.intensity !== undefined ? bg.intensity : 1;
    if (bg.kind === 'cube') {
      const tex = this.cubeTextures && this.cubeTextures[bg.slot | 0];
      if (!tex) return;
      if (!this._bgCube) {
        const m = mk(`#version 300 es
        precision highp float; in vec2 v_uv; out vec4 o;
        uniform samplerCube u_cube; uniform vec3 u_fwd; uniform vec3 u_right; uniform vec3 u_up; uniform vec2 u_tan; uniform float u_flip; uniform float u_int;
        void main() {
          vec2 ndc = v_uv * 2.0 - 1.0;
          vec3 d = normalize(u_fwd + ndc.x * u_tan.x * u_right + ndc.y * u_tan.y * u_up);
          if (u_flip > 0.5) d.y = -d.y;
          o = vec4(texture(u_cube, d).rgb * u_int, 1.0);
        }`);
        m.loc = { cube: m.u('u_cube'), fwd: m.u('u_fwd'), right: m.u('u_right'), up: m.u('u_up'), tan: m.u('u_tan'), flip: m.u('u_flip'), int: m.u('u_int') };
        m.vao = gl.createVertexArray(); this._bgCube = m;
      }
      const m = this._bgCube;
      let f = [t[0] - e[0], t[1] - e[1], t[2] - e[2]]; let fl = Math.hypot(f[0], f[1], f[2]) || 1; f = f.map(v => v / fl);
      let r = [f[1] * up[2] - f[2] * up[1], f[2] * up[0] - f[0] * up[2], f[0] * up[1] - f[1] * up[0]]; let rl = Math.hypot(r[0], r[1], r[2]) || 1; r = r.map(v => v / rl);
      const u2 = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
      const tanH = Math.tan((this.camFov || 0.8) / 2), aspect = this.view[ABI.V_ASPECT] || 1.5;
      gl.useProgram(m.prog);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
      gl.uniform1i(m.loc.cube, 2);
      gl.uniform3f(m.loc.fwd, f[0], f[1], f[2]); gl.uniform3f(m.loc.right, r[0], r[1], r[2]); gl.uniform3f(m.loc.up, u2[0], u2[1], u2[2]);
      gl.uniform2f(m.loc.tan, tanH * aspect, tanH);
      gl.uniform1f(m.loc.flip, bg.flipY === false ? 0 : 1); gl.uniform1f(m.loc.int, inten);
      gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.bindVertexArray(m.vao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null); gl.depthMask(true); gl.enable(gl.DEPTH_TEST);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_CUBE_MAP, null); gl.activeTexture(gl.TEXTURE1);
      this._tu = null; this._curProg = null; gl.useProgram(this.prog); this._lastMat = -1;
      return;
    }
    const tex = this.textures && this.textures[bg.slot | 0];
    if (!tex) return;
    if (!this._bgTex) {
      const m = mk(`#version 300 es
        precision highp float; in vec2 v_uv; out vec4 o;
        uniform sampler2D u_tex; uniform vec2 u_scale; uniform float u_flip; uniform float u_int;
        void main() {
          vec2 uv = (v_uv - 0.5) * u_scale + 0.5;
          if (u_flip > 0.5) uv.y = 1.0 - uv.y;
          o = vec4(texture(u_tex, clamp(uv, 0.0, 1.0)).rgb * u_int, 1.0);
        }`);
      m.loc = { tex: m.u('u_tex'), scale: m.u('u_scale'), flip: m.u('u_flip'), int: m.u('u_int') };
      m.vao = gl.createVertexArray(); this._bgTex = m;
    }
    const m = this._bgTex;
    const viewAspect = this.view[ABI.V_ASPECT] || 1.5, texAspect = bg.aspect || 1;
    const sc = texAspect > viewAspect ? [viewAspect / texAspect, 1] : [1, texAspect / viewAspect];
    gl.useProgram(m.prog);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(m.loc.tex, 2);
    gl.uniform2f(m.loc.scale, sc[0], sc[1]);
    gl.uniform1f(m.loc.flip, bg.flipY === false ? 0 : 1); gl.uniform1f(m.loc.int, inten);
    gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.bindVertexArray(m.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null); gl.depthMask(true); gl.enable(gl.DEPTH_TEST);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE1);
    this._tu = null; this._curProg = null; gl.useProgram(this.prog); this._lastMat = -1;
  }
  _drawSky() {
    const gl = this.gl, sk = this.sky;
    if (!this._skyProg) {
      const vs = `#version 300 es
        out vec2 v_uv;
        void main() { vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); v_uv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
      const fs = `#version 300 es
        precision highp float; in vec2 v_uv; out vec4 o;
        uniform vec3 u_top; uniform vec3 u_hor; uniform vec3 u_gnd; uniform vec3 u_sunCol; uniform vec3 u_sunDir;
        uniform float u_sunSize; uniform vec3 u_fwd; uniform vec3 u_right; uniform vec3 u_up; uniform vec2 u_tan;
        void main() {
          vec2 ndc = v_uv * 2.0 - 1.0;
          vec3 d = normalize(u_fwd + ndc.x * u_tan.x * u_right + ndc.y * u_tan.y * u_up);
          float h = clamp(d.y, -1.0, 1.0);
          vec3 c = h >= 0.0 ? mix(u_hor, u_top, pow(h, 0.55)) : mix(u_hor, u_gnd, pow(-h, 0.5));
          float sd = max(dot(d, normalize(u_sunDir)), 0.0);
          float disc = smoothstep(u_sunSize - 0.002, u_sunSize, sd);
          c += u_sunCol * (disc * 3.0 + pow(sd, 64.0) * 0.6);
          o = vec4(c, 1.0);
        }`;
      const sh = (t, src) => { const x = gl.createShader(t); gl.shaderSource(x, src); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
      const prog = gl.createProgram();
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, vs));
      gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, fs));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
      this._skyProg = prog;
      const u = (n) => gl.getUniformLocation(prog, n);
      this._skyU = { top: u('u_top'), hor: u('u_hor'), gnd: u('u_gnd'), sunCol: u('u_sunCol'), sunDir: u('u_sunDir'), sunSize: u('u_sunSize'), fwd: u('u_fwd'), right: u('u_right'), up: u('u_up'), tan: u('u_tan') };
      this._skyVao = gl.createVertexArray();
    }
    const e = this.camEye || [0, 0, 0], t = this.camTarget || [0, 0, -1], up = this.camUp || [0, 1, 0];
    let f = [t[0] - e[0], t[1] - e[1], t[2] - e[2]]; let fl = Math.hypot(f[0], f[1], f[2]) || 1; f = f.map(v => v / fl);
    let r = [f[1] * up[2] - f[2] * up[1], f[2] * up[0] - f[0] * up[2], f[0] * up[1] - f[1] * up[0]]; let rl = Math.hypot(r[0], r[1], r[2]) || 1; r = r.map(v => v / rl);
    const u2 = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    const tanH = Math.tan((this.camFov || 0.8) / 2), aspect = this.view[ABI.V_ASPECT] || 1.5;
    const top = sk.top || [0.25, 0.45, 0.85], hor = sk.horizon || [0.75, 0.82, 0.92], gnd = sk.ground || [0.12, 0.13, 0.15];
    const sd = sk.sunDir || [-0.4, -0.6, -0.5], sc = sk.sunColor || [1.0, 0.9, 0.7];
    this._tu = null; this._curProg = null; gl.useProgram(this._skyProg);
    gl.uniform3f(this._skyU.top, top[0], top[1], top[2]);
    gl.uniform3f(this._skyU.hor, hor[0], hor[1], hor[2]);
    gl.uniform3f(this._skyU.gnd, gnd[0], gnd[1], gnd[2]);
    gl.uniform3f(this._skyU.sunDir, sd[0], sd[1], sd[2]);
    gl.uniform3f(this._skyU.sunCol, sc[0], sc[1], sc[2]);
    gl.uniform1f(this._skyU.sunSize, sk.sunSize !== undefined ? sk.sunSize : 0.9995);
    gl.uniform3f(this._skyU.fwd, f[0], f[1], f[2]);
    gl.uniform3f(this._skyU.right, r[0], r[1], r[2]);
    gl.uniform3f(this._skyU.up, u2[0], u2[1], u2[2]);
    gl.uniform2f(this._skyU.tan, tanH * aspect, tanH);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.bindVertexArray(this._skyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(this.prog);
    this._lastMat = -1;
  }
  /** G7: GPGPU — float RGBA16F ping-pong target pair. opts.fragSrc: fullscreen shader sampling u_tex (previous state)
   *  and writing the next state; g.step(uniforms) swaps buffers; g.read() returns Float32Array RGBA data. */
  createGPGPU(w, h, opts = {}) {
    const gl = this.gl;
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('GPGPU: float render targets unsupported');
    const mk = () => this.addRenderTarget(w, h, { float: true, nearest: true });
    const g = { w, h, a: mk(), b: mk(), parity: 0, fragSrc: opts.fragSrc, uniforms: opts.uniforms || {} };
    g.step = (u) => {
      const src = g.parity ? g.b : g.a, dst = g.parity ? g.a : g.b;
      this._runFullscreenPass({ fragSrc: g.fragSrc, uniforms: Object.assign({}, g.uniforms, u || {}) }, dst, src.tex);
      g.parity ^= 1;
      return g.parity ? g.b : g.a;
    };
    g.read = (x = 0, y = 0, rw = w, rh = h) => { const r = g.parity ? g.b : g.a; return this.readRenderTargetFloat(r, x, y, rw, rh); };
    return g;
  }
  readRenderTargetFloat(rt, x = 0, y = 0, w = rt.w, h = rt.h) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, rt.fbo);
    const data = new Float32Array(w * h * 4);
    gl.readPixels(x, y, w, h, gl.RGBA, gl.FLOAT, data);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { width: w, height: h, data };
  }
  _runFullscreenPass(pass, dst, srcTex, extraSamplers = null) {
    const gl = this.gl;
    if (!this._chainVao) this._chainVao = gl.createVertexArray();
    const { prog, loc } = this._getPassProg(pass.fragSrc);
    gl.useProgram(prog);
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.fbo : null);
    const tw = dst ? dst.w : this.canvas.width, th = dst ? dst.h : this.canvas.height;
    gl.viewport(0, 0, tw, th); this._vpW = -1;
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(this._chainVao);
    if (loc.u_tex) { gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, srcTex); gl.uniform1i(loc.u_tex, 7); }
    for (const [un, tex] of Object.entries(extraSamplers || {})) {
      if (!loc[un]) continue;
      gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(loc[un], 6);
    }
    for (const [un, val] of Object.entries(pass.uniforms || {})) {
      const l = loc[un]; if (!l) continue;
      if (typeof val === 'number') gl.uniform1f(l, val);
      else if (val instanceof Float32Array || Array.isArray(val)) {
        const n = val.length;
        if (n % 4 === 0 && n > 4) gl.uniform4fv(l, val);
        else if (n % 3 === 0 && n >= 3) gl.uniform3fv(l, val);
        else if (n % 2 === 0 && n >= 2) gl.uniform2fv(l, val);
        else gl.uniform1fv(l, val);
      }
    }
    if (loc.u_res) gl.uniform2f(loc.u_res, tw, th);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    this._unbindPostUnits();
    gl.enable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.useProgram(this.prog);
    this._lastMat = -1;
  }

  _unbindPostUnits() {
    const gl = this.gl;
    for (const u of [6, 7]) { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, null); }
    gl.activeTexture(gl.TEXTURE0);
  }
  _getPassProg(fragSrc) {
    this._passProgs = this._passProgs || new Map();
    let c = this._passProgs.get(fragSrc);
    if (c) return c;
    const gl = this.gl;
    const vs = `#version 300 es
      out vec2 v_uv;
      void main() { vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); v_uv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
    const sh = (t, src) => { const x = gl.createShader(t); gl.shaderSource(x, src); gl.compileShader(x);
      if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, vs));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, fragSrc));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    const loc = {};
    const n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(prog, i); if (info) loc[info.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(prog, info.name); }
    c = { prog, loc };
    this._passProgs.set(fragSrc, c);
    return c;
  }
  /** G7: replace the post-processing chain. passes: [{ fragSrc, scale?, uniforms?, samplers? }] — each pass is a
   *  fullscreen fragment shader with `in vec2 v_uv; out vec4 o; uniform sampler2D u_tex` (previous pass output on
   *  unit 7, or the scene when samplers maps a uniform to 'scene'). scale < 1 renders the pass to a smaller target. */
  setPostPasses(passes) { this.postPasses = passes || []; return this; }
  clearPostPasses() { this.postPasses = []; return this; }
  /** G7: render the scene into `rt`, run the pass chain (ping-pong targets per scale), blit the last pass to the canvas. */
  renderChain(rt) {
    const gl = this.gl;
    const passes = (this.postPasses || []).slice();
    this._unbindPostUnits();   // avoid feedback loops when rt.tex was left bound on 6/7
    const saveAspect = this.view[ABI.V_ASPECT];
    if (!this._chainVao) this._chainVao = gl.createVertexArray();
    if (!passes.length) {
      this.view[ABI.V_ASPECT] = rt.w / rt.h;
      gl.bindFramebuffer(gl.FRAMEBUFFER, rt.fbo);
      this._rtTarget = rt;
      this.render();
      this._rtTarget = null;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, this.canvas.width, this.canvas.height); this._vpW = -1;
      this.view[ABI.V_ASPECT] = saveAspect;
      this._ensurePost();
      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(this._postProg);
      gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, rt.tex);
      gl.uniform1i(this._postTex, 7); gl.uniform1i(this._postMode, 0);
      gl.bindVertexArray(this._postVao); gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null); gl.enable(gl.DEPTH_TEST);
      gl.useProgram(this.prog); this._lastMat = -1; this._invalidateDlist();
      return;
    }
    this.view[ABI.V_ASPECT] = rt.w / rt.h;
    gl.bindFramebuffer(gl.FRAMEBUFFER, rt.fbo);
    this._rtTarget = rt;
    this.render();
    this._rtTarget = null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.view[ABI.V_ASPECT] = saveAspect;
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(this._chainVao);
    // ping-pong buffers per scale/size — cached across frames (re-creating RTs every frame cost ~0.7 ms)
    const cache = this._chainBufs || (this._chainBufs = {});
    const getBuf = (scale, i) => {
      const w = Math.max(1, Math.round(rt.w * scale)), h = Math.max(1, Math.round(rt.h * scale));
      const k = w + 'x' + h;
      let b = cache[k];
      if (!b) b = cache[k] = [this.addRenderTarget(w, h), this.addRenderTarget(w, h)];
      return b[i % 2];
    };
    let prevTex = rt.tex;
    for (let i = 0; i < passes.length; i++) {
      const p = passes[i], last = i === passes.length - 1;
      const ps = p.scale !== undefined ? p.scale : 1;
      const { prog, loc } = this._getPassProg(p.fragSrc);
      gl.useProgram(prog);
      let tw = this.canvas.width, th = this.canvas.height;
      if (last) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, tw, th); this._vpW = -1;
      } else {
        const t = getBuf(ps, i);
        gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
        tw = t.w; th = t.h;
        gl.viewport(0, 0, tw, th); this._vpW = -1;
      }
      // default: u_tex = previous pass output
      if (loc.u_tex) {
        gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, prevTex);
        gl.uniform1i(loc.u_tex, 7);
      }
      for (const [un, which] of Object.entries(p.samplers || {})) {
        if (!loc[un]) continue;
        const unit = which === 'scene' ? 6 : 7;
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, which === 'scene' ? rt.tex : prevTex);
        gl.uniform1i(loc[un], unit);
      }
      for (const [un, val] of Object.entries(p.uniforms || {})) {
        const l = loc[un]; if (!l) continue;
        if (typeof val === 'number') gl.uniform1f(l, val);
        else if (Array.isArray(val)) {
          if (val.length === 2) gl.uniform2f(l, val[0], val[1]);
          else if (val.length === 3) gl.uniform3f(l, val[0], val[1], val[2]);
          else if (val.length === 4) gl.uniform4f(l, val[0], val[1], val[2], val[3]);
        } else if (val && val.length !== undefined) gl.uniform1fv(l, val);
      }
      if (loc.u_res) gl.uniform2f(loc.u_res, tw, th);
      if (loc.u_time) gl.uniform1f(loc.u_time, (typeof p.time === 'number' ? p.time : performance.now() / 1000));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (!last) prevTex = getBuf(ps, i).tex;
    }
    gl.bindVertexArray(null);
    this._unbindPostUnits();
    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(this.prog);
    this._lastMat = -1;
    this._invalidateDlist();
  }
  /** G7: bloom — bright-pass (threshold) at reduced scale, separable Gaussian blur (H+V), additive composite over the scene. */
  renderBloom(rt, opts = {}) {
    const th = opts.threshold !== undefined ? opts.threshold : 0.8;
    const inten = opts.intensity !== undefined ? opts.intensity : 0.6;
    const rad = opts.radius !== undefined ? opts.radius : 1.0;
    const sc = opts.scale !== undefined ? opts.scale : 0.5;
    const brightFS = `#version 300 es
precision highp float; in vec2 v_uv; out vec4 o; uniform sampler2D u_tex; uniform float u_threshold;
void main() { vec3 c = texture(u_tex, v_uv).rgb; float l = max(c.r, max(c.g, c.b)); vec3 b = c * max(l - u_threshold, 0.0) / max(l, 1e-4); o = vec4(b, 1.0); }`;
    const blurFS = `#version 300 es
precision highp float; in vec2 v_uv; out vec4 o; uniform sampler2D u_tex; uniform vec2 u_dir; uniform vec2 u_res;
void main() { vec2 px = u_dir / u_res; vec3 s = texture(u_tex, v_uv).rgb * 0.227027;
  s += (texture(u_tex, v_uv + px * 1.384615).rgb + texture(u_tex, v_uv - px * 1.384615).rgb) * 0.316216;
  s += (texture(u_tex, v_uv + px * 3.230769).rgb + texture(u_tex, v_uv - px * 3.230769).rgb) * 0.070270; o = vec4(s, 1.0); }`;
    const compFS = `#version 300 es
precision highp float; in vec2 v_uv; out vec4 o; uniform sampler2D u_tex; uniform sampler2D u_scene; uniform float u_intensity;
void main() { vec3 c = texture(u_scene, v_uv).rgb + texture(u_tex, v_uv).rgb * u_intensity; o = vec4(c, 1.0); }`;
    const prev = this.postPasses || [];
    this.postPasses = [
      { fragSrc: brightFS, scale: sc, uniforms: { u_threshold: th } },
      { fragSrc: blurFS, scale: sc, uniforms: { u_dir: [rad, 0] } },
      { fragSrc: blurFS, scale: sc, uniforms: { u_dir: [0, rad] } },
      { fragSrc: compFS, uniforms: { u_intensity: inten }, samplers: { u_scene: 'scene' } },
    ];
    this.renderChain(rt);
    this.postPasses = prev;
    return this;
  }

  /** Sun shadow map (Phase 4.2): depth-only FBO rendered from the kernel's
   *  light-space VP (view[76..91]); the main pass samples it with 2x2 PCF. */
  /** Sun shadow map with modes: setShadows(on, size|opts), opts = {size=1024, mode:'basic'|'pcf'|'pcfsoft'|'vsm',
   *  bias=0.004, normalBias=0, radius=1, autoUpdate=true}. Rendered from the kernel's light-space VP (view[76..91]). */
  setShadows(on, optsOrSize = 1024) {
    const _sho = (optsOrSize && typeof optsOrSize === 'object') ? optsOrSize : {};
    if (_sho.extent !== undefined) this.shadowExtent = _sho.extent;
    if (_sho.depth !== undefined) this.shadowDepth = _sho.depth;
    if (!on) { this.shadows = false; this._invalidateDlist(); return this; }
    const gl = this.gl;
    const o = (typeof optsOrSize === 'object' && optsOrSize) ? optsOrSize : { size: optsOrSize };
    const MODES = { basic: 0, pcf: 1, pcfsoft: 2, vsm: 3 };
    this.shadows = true;
    this.shadowSize = o.size || 1024;
    this.shadowMode = MODES[o.mode || 'pcf'] !== undefined ? MODES[o.mode || 'pcf'] : 1;
    this.shadowBias = o.bias !== undefined ? o.bias : 0.004;
    this.shadowNormalBias = o.normalBias !== undefined ? o.normalBias : 0;
    this.shadowRadius = o.radius !== undefined ? o.radius : 1.0;
    this.shadowAutoUpdate = o.autoUpdate !== false;
    this._shadowDirty = true;
    if (this.shadowTex && this._shadowTexSize !== this.shadowSize) {
      gl.deleteTexture(this.shadowTex); gl.deleteFramebuffer(this.shadowFbo);
      this.shadowTex = null;
      if (this.shadowMomTex) { gl.deleteTexture(this.shadowMomTex); gl.deleteFramebuffer(this.shadowMomFbo); gl.deleteRenderbuffer(this.shadowMomRb); this.shadowMomTex = null; }
    }
    if (!this.shadowTex) {
      const size = this.shadowSize;
      this._shadowTexSize = size;
      this.shadowTex = gl.createTexture();
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, size, size, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this.shadowFbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0);
      gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('shadow FBO incomplete');
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    if (!this.depthProg) {
      const vs = `#version 300 es
        layout(location=0) in vec3 a_pos;
        layout(location=2) in vec3 a_ipos;
        layout(location=3) in float a_slot;
        uniform mat4 u_shadowVp; uniform highp sampler2DArray u_static;
        vec4 qrot(vec4 q, vec3 v) { return vec4(2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v), 0.0) + vec4(v, 0.0); }
        void main() {
          int slot = int(a_slot + 0.5);
          int stRow = slot & 16383; int stLay = slot >> 14;
          vec4 q = texelFetch(u_static, ivec3(0, stRow, stLay), 0);
          vec3 sc = texelFetch(u_static, ivec3(1, stRow, stLay), 0).xyz;
          vec3 wp = qrot(q, a_pos * sc).xyz + a_ipos;
          gl_Position = u_shadowVp * vec4(wp, 1.0);
        }`;
      const fs = `#version 300 es
        precision highp float;
        uniform float u_vsm;
        out vec4 o;
        void main() { if (u_vsm > 0.5) { float z = gl_FragCoord.z; o = vec4(z, z * z, 0.0, 1.0); } else o = vec4(0.0); }`;
      const sh = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
      this.depthProg = gl.createProgram();
      gl.attachShader(this.depthProg, sh(gl.VERTEX_SHADER, vs));
      gl.attachShader(this.depthProg, sh(gl.FRAGMENT_SHADER, fs));
      gl.linkProgram(this.depthProg);
      if (!gl.getProgramParameter(this.depthProg, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(this.depthProg));
      this.depthVp = gl.getUniformLocation(this.depthProg, 'u_shadowVp');
      this.depthVsm = gl.getUniformLocation(this.depthProg, 'u_vsm');
      gl.useProgram(this.depthProg); gl.uniform1i(gl.getUniformLocation(this.depthProg, 'u_static'), 0);
      gl.useProgram(this.prog);
    }
    this._invalidateDlist();
    return this;
  }
  /** VSM moment target: RGBA16F (r=depth, g=depth^2) + depth renderbuffer. */
  _makeShadowMoments(size) {
    const gl = this.gl;
    if (!this._cbf) this._cbf = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, size, size, 0, gl.RGBA, gl.HALF_FLOAT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const rb = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, size, size);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('VSM FBO incomplete');
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.shadowMomTex = tex; this.shadowMomRb = rb; this.shadowMomFbo = fbo; this.shadowMomSize = size;
  }

  /** Phase 4.3: decode occlusion + emissive maps on the next glTF loads and
   *  enable per-material metallic/roughness scalars (opt-in: costs RAM). */
  setMaps(on) { this.mapsEnabled = !!on; return this; }
  /** glTF texture upload orientation: true (default, legacy) flips Y on upload; false = glTF-native top-left. */
  setGltfFlipY(on) { this._gltfFlipY = !!on; return this; }
  /** G4/G5: tone mapping. mode: 'aces' (default) | 'reinhard' | 'cineon' | 'agx' | 'neutral' | 'linear' (or 1..6). */
  setToneMapping(on, exposure = 1.0, mode = 'aces') {
    this.toneMapping = !!on; this.exposure = exposure;
    const M = { aces: 1, reinhard: 2, cineon: 3, agx: 4, neutral: 5, linear: 6 };
    this.toneMode = typeof mode === 'number' ? mode : (M[mode] || 1);
    this._invalidateDlist(); return this;
  }
  /** G4/G5: FogExp2 — density-based exponential-squared fog (overrides linear fog when density > 0). */
  setFogExp2(density, r, g, b) {
    this.fogExp2 = density;
    if (r !== undefined) this.fogCol = [r, g, b];
    this._invalidateDlist(); return this;
  }

  /** Background / fog: clear colour rgb (linear 0..1), fog distance + colour. */
  setClear(r, g, b) { this.clearCol = [r, g, b]; return this; }
  setAmbient(r, g, b) { this.ambient = [r, g, b]; return this; }
  /** M8 hemisphere env light: sky colour (top) + ground colour (bottom) blended by world normal.y. */
  setEnv(top, bottom) { this.envTop = top; this.envBot = bottom; this.envOn = 1; this._invalidateDlist(); return this; }
  /** M8 equirect environment map: sample an addTexture() slot by world-normal direction (intensity 0 disables). */
  setEnvMap(slot, intensity = 1) { this.envMapSlot = slot; this.envMapOn = intensity; this._invalidateDlist(); return this; }
  setSun(dirX, dirY, dirZ, r, g, b) {
    this.sun = { dir: [dirX, dirY, dirZ], col: [r, g, b] };
    if (this._uc && this._uc.ld) this._uc.ld.fill(NaN);   // force u_ld re-upload
    this._invalidateDlist();
    return this;
  }
  setFog(far, r, g, b) { this.fogFar = far; this.fogLin = 0; if (r !== undefined) this.fogCol = [r, g, b]; return this; }
  /** THREE.Fog-style linear fog by camera distance: near/far are camera-space distances. */
  setFogLinear(near, far, r, g, b) { this.fogNear = near; this.fogFar = far; this.fogLin = 1; if (r !== undefined) this.fogCol = [r, g, b]; return this; }
  /** G5: light helper overlay — wireframe cone (spot/directional: needs pos+dir, optional range/angle) or
   *  an axis cross (point). Uses addLines; returns the overlay slot. */
  addLightHelper(l) {
    const seg = [];
    const push = (a, b) => { seg.push(a[0], a[1], a[2], b[0], b[1], b[2]); };
    const col = l.color || [1, 0.9, 0.4];
    if (l.dir && l.pos) {
      const d = l.dir, dl = Math.hypot(d[0], d[1], d[2]) || 1;
      const dx = d[0] / dl, dy = d[1] / dl, dz = d[2] / dl;
      const len = l.range || 3, rad = Math.tan(l.angle !== undefined ? l.angle : 0.4) * len;
      const u = Math.abs(dy) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      let ax = [dy * u[2] - dz * u[1], dz * u[0] - dx * u[2], dx * u[1] - dy * u[0]];
      const al = Math.hypot(ax[0], ax[1], ax[2]) || 1; ax = ax.map(v => v / al);
      const bx = [dy * ax[2] - dz * ax[1], dz * ax[0] - dx * ax[2], dx * ax[1] - dy * ax[0]];
      const p = l.pos, c = [p[0] + dx * len, p[1] + dy * len, p[2] + dz * len];
      const rim = [];
      for (let k = 0; k < 8; k++) {
        const t = k / 8 * Math.PI * 2, cs = Math.cos(t) * rad, sn = Math.sin(t) * rad;
        rim.push([c[0] + ax[0] * cs + bx[0] * sn, c[1] + ax[1] * cs + bx[1] * sn, c[2] + ax[2] * cs + bx[2] * sn]);
      }
      for (let k = 0; k < 8; k++) { push(p, rim[k]); push(rim[k], rim[(k + 1) % 8]); }
    } else if (l.pos) {
      const p = l.pos, sz = 0.35;
      push([p[0] - sz, p[1], p[2]], [p[0] + sz, p[1], p[2]]);
      push([p[0], p[1] - sz, p[2]], [p[0], p[1] + sz, p[2]]);
      push([p[0], p[1], p[2] - sz], [p[0], p[1], p[2] + sz]);
    }
    if (!seg.length) return -1;
    return this.addLines(new Float32Array(seg), col);
  }

  /** G5: dynamic lights — points (<=4): {pos, color, intensity, range}; spots (<=2): {pos, dir, color, intensity, angle, penumbra, range, decay}. */
  /** G5: LightProbe — SH L2 ambient. Pass {sky, ground} (hemisphere colors -> 2-coeff gradient) or 9 vec3 coeffs; null clears. */
  setLightProbe(p) {
    if (!p) { this.probeSH = null; this._invalidateDlist(); return this; }
    if (p.sky && p.ground) {
      const A = [0, 1, 2].map(i => (p.sky[i] + p.ground[i]) * 0.5);
      const B = [0, 1, 2].map(i => (p.sky[i] - p.ground[i]) * 0.5);
      const c = new Float32Array(27);
      for (let i = 0; i < 3; i++) { c[i] = A[i] / 0.282095; c[3 + i] = B[i] / 0.488603; }   // Y00 const + Y10(y) gradient
      this.probeSH = c;
    } else if (Array.isArray(p) && p.length === 9) {
      const c = new Float32Array(27);
      for (let i = 0; i < 9; i++) for (let k = 0; k < 3; k++) c[i * 3 + k] = typeof p[i] === 'number' ? p[i] : (p[i][k] || 0);
      this.probeSH = c;
    } else throw new Error('setLightProbe: pass {sky, ground} or 9 vec3 coefficients');
    this._invalidateDlist();
    return this;
  }
  /** G5: DirectionalLight with position/target (dir = pos - target) and colour*intensity -> live sun override. */
  setDirectionalLight(l) {
    const p = l.pos || [0, 1, 0], t = l.target || [0, 0, 0];
    const c = l.color || [1, 1, 1], k = l.intensity !== undefined ? l.intensity : 1;
    return this.setSun(p[0] - t[0], p[1] - t[1], p[2] - t[2], c[0] * k, c[1] * k, c[2] * k);
  }
  setLights(cfg = {}) {
    this.pointLights = (cfg.points || []).slice();
    // G5: RectAreaLight approximation (NOT LTC): area-light rough stand-in as an omni point at the rect centre,
    // intensity scaled by rect area * 0.25 (LTC integration explicitly waived).
    for (const r of (cfg.rects || [])) {
      const w = r.width !== undefined ? r.width : 1, h = r.height !== undefined ? r.height : 1;
      const k = (r.intensity !== undefined ? r.intensity : 1) * w * h * 0.25;
      this.pointLights.push({ pos: r.pos, color: r.color || [1, 1, 1], intensity: k, range: r.range !== undefined ? r.range : 12 });
    }
    if (this.pointLights.length > 256) this.pointLights = this.pointLights.slice(0, 256);
    this.spotLights = cfg.spots || [];
    this._invalidateDlist();
    return this;
  }

  /** Level-triggered key state; the kernel does edge detection itself. */
  setKey(bit, down) { if (down) this.keys |= bit; else this.keys &= ~bit; }

  /** Click-to-lock pointer: mouse deltas land in the input region (ptr x/y). */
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

  /** One host frame: writes the key mask, runs fixed 60 Hz sub-steps. */
  step(dtSeconds) {
    // replay mode: inputs + dt come from the recording (deterministic kernel)
    if (this._replay) {
      const f = this._replay.frames[this._replay.i];
      if (!f) return 0;
      this._replay.i++;
      this.input[ABI.I_KEYS] = f[0];
      return this.e.wl_step(this.sp, ABI.STATE_FLOATS, this.ip, ABI.INPUT_FLOATS, f[1], this.gp, this.geoCap);
    }
    if (this.mixer) this.mixer._preStep(dtSeconds);
    let keys = this.keys;
    if (this.gamepad) {
      const pad = this.pollGamepad();
      if (pad) {
        this.input[ABI.I_PAD_X] = pad[0];
        this.input[ABI.I_PAD_Y] = pad[1];
        if (pad[0] < -0.5) keys |= ABI.KEY_LEFT;
        if (pad[0] > 0.5) keys |= ABI.KEY_RIGHT;
        if (pad[2]) keys |= ABI.KEY_RESTART;      // A button
      }
    }
    this.input[ABI.I_KEYS] = keys;
    const r = this.e.wl_step(this.sp, ABI.STATE_FLOATS, this.ip, ABI.INPUT_FLOATS, dtSeconds, this.gp, this.geoCap);
    if (!this.mixer && this.morphAnims && this.morphAnims.length && this.geo[ABI.G_SKIN_JOINTS] === 0) {
      const d = dtSeconds < 0 ? 0 : (dtSeconds > 0.1 ? 0.1 : dtSeconds);
      const dur = this.morphAnimDur || 0;
      let t = (this.state[ABI.H_ANIM_T] || 0) + d;
      if (dur > 0) t -= Math.floor(t / dur) * dur;
      this.state[ABI.H_ANIM_T] = t;
    }
    if (this._rec) this._rec.frames.push([keys, dtSeconds]);
    return r;
  }

  // ── replay: a run is (seed, [(keys, dt)...]) — the kernel is deterministic ─
  /** Reset to the seed and start recording the input stream. */
  startRecording() {
    const seed = this.state[ABI.H_SEED] || 1;
    this._replay = null;
    this.reset(seed);
    this._rec = { seed, frames: [] };
    return this;
  }
  /** Stop recording; returns {abi, seed, frames, endHash} (endHash = state hash). */
  stopRecording() {
    const r = this._rec;
    this._rec = null;
    if (!r) return null;
    return { abi: this.abi, seed: r.seed, frames: r.frames, endHash: this.stateHash() };
  }
  /** Replaying? true while recorded frames remain. */
  get replaying() { return !!(this._replay && this._replay.i < this._replay.frames.length); }
  /** Reset to the replay's seed and feed recorded inputs from step(). */
  startReplay(rec) {
    this._rec = null;
    this.reset(rec.seed);
    this._replay = { frames: rec.frames, i: 0, expect: rec.endHash, matched: null };
    return this;
  }
  stopReplay() { this._replay = null; }
  /** When a replay reaches its last frame, true if the state hash matches. */
  replayVerified() {
    if (!this._replay || this.replaying) return null;
    if (this._replay.matched === null) this._replay.matched = this.stateHash() === this._replay.expect;
    return this._replay.matched;
  }
  /** FNV-1a 64 hash of the whole state region (hex string) — replay parity check. */
  stateHash() {
    const bytes = new Uint8Array(this.e.memory.buffer, this.sp, ABI.STATE_FLOATS * 4);
    let h = 0xcbf29ce484222325n;
    const P = 0x100000001b3n, M = (1n << 64n) - 1n;
    for (let i = 0; i < bytes.length; i++) h = ((h ^ BigInt(bytes[i])) * P) & M;
    return '0x' + h.toString(16);
  }

  /** Poll the first connected gamepad: [x, y, aPressed]. null if none. */
  pollGamepad() {
    if (!navigator.getGamepads) return null;
    const pads = navigator.getGamepads();
    for (const p of pads) {
      if (!p) continue;
      const b = p.buttons[0];
      return [p.axes[0] || 0, p.axes[1] || 0, !!(b && b.pressed)];
    }
    return null;
  }

  /** Enable gamepad polling in step() (left/right stick -> lanes, A -> restart). */
  enableGamepad() { this.gamepad = true; return this; }

  /** Drain kernel->host events since the last call: [{type, a, b}, ...].
   *  type 1 = collision (a = player x, b = obstacle z). */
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

  /** Create/resume the WebAudio context. Call from a user gesture (click/key). */
  unlockAudio() {
    if (!this.audio) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.audio = new AC();
    }
    if (this.audio.state === 'suspended') this.audio.resume();
    return true;
  }

  /** Tiny synthesized sound for an event type (1 = collision: descending blip). */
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

  /** Cull + emit in the kernel, then upload + draw.
   *  Fast paths:
   *   - static scene + same view: the kernel returns the cached drawlist
   *     (H_DLIST_FRESH = 0) and the host replays its per-command VAOs — no
   *     emit, no uniform / attribute / instance-buffer work.
   *   - the 512-float bone palette is uploaded only for skinned documents. */
  render() {
    this._lastMat = -1;   // rebind per frame: material uniform uploads must not be skipped across frames
    if (this.contextLost) return 0;
    this._info = { calls: 0, triangles: 0, lines: 0 };
    this._frame = (this._frame || 0) + 1;
    this._updateMorphWeights();
    const gl = this.gl, st = this.state, dl = this.dl;
    // explicit viewport for the active target (renderPost sets this._rtTarget)
    let vx = 0, vy = 0, vw = this.canvas.width, vh = this.canvas.height;
    if (this._viewport) { const v = this._viewport; vx = v.x; vy = v.y; vw = v.w; vh = v.h; }
    else if (this._rtTarget) { vw = this._rtTarget.w; vh = this._rtTarget.h; }
    if (this._vpX !== vx || this._vpY !== vy || this._vpW !== vw || this._vpH !== vh) { gl.viewport(vx, vy, vw, vh); this._vpX = vx; this._vpY = vy; this._vpW = vw; this._vpH = vh; }
    if (this._scissor) { gl.enable(gl.SCISSOR_TEST); gl.scissor(this._scissor.x, this._scissor.y, this._scissor.w, this._scissor.h); this._scissorWas = true; }
    else if (this._scissorWas) { gl.disable(gl.SCISSOR_TEST); this._scissorWas = false; }
    const _p = this.profOn;
    const _t0 = _p ? performance.now() : 0;
    let _t1 = _t0;
    this.view[92] = this.shadowExtent || 0; this.view[93] = this.shadowDepth || 0;
    const n = this.e.wl_render(this.sp, ABI.STATE_FLOATS, this.vp, ABI.VIEW_FLOATS, this.dp, ABI.DRAWLIST_FLOATS, this.gp, this.geoCap);
    if (this.ortho) {
      const o = this.ortho, e = o.eye, t = o.target, u = o.up;
      let z = [e[0] - t[0], e[1] - t[1], e[2] - t[2]]; let l = Math.hypot(z[0], z[1], z[2]) || 1; z = z.map(v => v / l);
      let x = [u[1] * z[2] - u[2] * z[1], u[2] * z[0] - u[0] * z[2], u[0] * z[1] - u[1] * z[0]]; l = Math.hypot(x[0], x[1], x[2]) || 1; x = x.map(v => v / l);
      const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
      const V = [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0,
        -(x[0] * e[0] + x[1] * e[1] + x[2] * e[2]), -(y[0] * e[0] + y[1] * e[1] + y[2] * e[2]), -(z[0] * e[0] + z[1] * e[1] + z[2] * e[2]), 1];
      const rl = o.right - o.left, tb = o.top - o.bottom, fn = o.far - o.near;
      const P = [2 / rl, 0, 0, 0, 0, 2 / tb, 0, 0, 0, 0, -2 / fn, 0, -(o.right + o.left) / rl, -(o.top + o.bottom) / tb, -(o.far + o.near) / fn, 1];
      const vp2 = new Float32Array(16);
      for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) vp2[c * 4 + r] = P[r] * V[c * 4] + P[4 + r] * V[c * 4 + 1] + P[8 + r] * V[c * 4 + 2] + P[12 + r] * V[c * 4 + 3];
      this.view.set(vp2, ABI.V_VP);
    }
    if (_p) { _t1 = performance.now(); this.prof.k += _t1 - _t0; }
    const _cc = this.clearCol;
    if (this._ccR !== _cc[0] || this._ccG !== _cc[1] || this._ccB !== _cc[2]) { gl.clearColor(_cc[0], _cc[1], _cc[2], 1.0); this._ccR = _cc[0]; this._ccG = _cc[1]; this._ccB = _cc[2]; }
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (this.bg) this._drawBackground();
    if (this.sky) this._drawSky();
    if (n <= 0) { if (this._scissorWas) { gl.disable(gl.SCISSOR_TEST); this._scissorWas = false; } return 0; }
    const skinned = this.geo[ABI.G_SKIN_JOINTS] > 0.5;
    const fresh = st[ABI.H_DLIST_FRESH] > 0.5;
    const cmds = dl[ABI.D_CMD_COUNT] | 0;
    if (fresh) {
      gl.useProgram(this.prog);
      // upload only the uniforms whose values changed since the last fresh frame
      const _uc = this._uc;
      const vpD = this.view.subarray(ABI.V_VP, ABI.V_VP + 16);
      let _ch = false;
      for (let i = 0; i < 16; i++) if (_uc.vp[i] !== vpD[i]) { _ch = true; break; }
      if (_ch) { _uc.vp.set(vpD); gl.uniformMatrix4fv(this.uVp, false, vpD); gl.uniform3fv(this.uCamPos, this.camEye); }
      const ldD = this.view.subarray(ABI.V_LIGHTS, ABI.V_LIGHTS + ABI.LIGHTS_FLOATS);
      _ch = false;
      for (let i = 0; i < ABI.LIGHTS_FLOATS; i++) if (_uc.ld[i] !== ldD[i]) { _ch = true; break; }
      if (_ch) { _uc.ld.set(ldD); gl.uniform4fv(this.uLd, ldD); }
      if (skinned) gl.uniformMatrix4fv(this.uBones, false, st.subarray(ABI.PALETTE_BASE, ABI.PALETTE_BASE + ABI.MAX_BONES * 16));
      if (_uc.fog !== this.fogFar) { _uc.fog = this.fogFar; gl.uniform1f(this.uFog, this.fogFar); }
      if (_uc.fogNear !== this.fogNear) { _uc.fogNear = this.fogNear; if (this.uFogNear) gl.uniform1f(this.uFogNear, this.fogNear || 0); }
      if (_uc.fogLin !== this.fogLin) { _uc.fogLin = this.fogLin; if (this.uFogLin) gl.uniform1f(this.uFogLin, this.fogLin || 0); }
      const _fc = this.fogCol;
      if (_uc.fogCol === null || _uc.fogCol[0] !== _fc[0] || _uc.fogCol[1] !== _fc[1] || _uc.fogCol[2] !== _fc[2]) {
        _uc.fogCol = [_fc[0], _fc[1], _fc[2]]; gl.uniform3fv(this.uFogCol, _fc);
      }
      const _am = this.ambient;
      if (_uc.amb === null || _uc.amb[0] !== _am[0] || _uc.amb[1] !== _am[1] || _uc.amb[2] !== _am[2]) {
        _uc.amb = [_am[0], _am[1], _am[2]]; gl.uniform3fv(this.uAmbient, _am);
      }
      const et = this.envTop, eb = this.envBot;
      if (_uc.envOn !== this.envOn || !_uc.envTop || _uc.envTop[0] !== et[0] || _uc.envTop[1] !== et[1] || _uc.envTop[2] !== et[2]
          || !_uc.envBot || _uc.envBot[0] !== eb[0] || _uc.envBot[1] !== eb[1] || _uc.envBot[2] !== eb[2]) {
        _uc.envOn = this.envOn; _uc.envTop = [et[0], et[1], et[2]]; _uc.envBot = [eb[0], eb[1], eb[2]];
        gl.uniform1f(this.uEnvOn, this.envOn);
        gl.uniform3fv(this.uEnvTop, et); gl.uniform3fv(this.uEnvBot, eb);
      }
      if (_uc.envMapOn !== this.envMapOn || _uc.envMapSlot !== this.envMapSlot) {
        _uc.envMapOn = this.envMapOn; _uc.envMapSlot = this.envMapSlot;
        gl.uniform1f(this.uEnvMapOn, this.envMapOn);
        gl.uniform1i(this.uEnvMap, 5);
        gl.activeTexture(gl.TEXTURE5);
        gl.bindTexture(gl.TEXTURE_2D, this.envMapSlot >= 0 ? this.textures[this.envMapSlot] : null);
        gl.activeTexture(gl.TEXTURE0);
        if (this._tu) { this._tu[5] = undefined; }
      }
      const _tn = this.toneMapping ? 1.0 : 0.0;
      if (_uc.tone !== _tn) { _uc.tone = _tn; gl.uniform1f(this.uTone, _tn); }
      if (_uc.toneMode !== this.toneMode) { _uc.toneMode = this.toneMode; gl.uniform1f(this.uToneMode, this.toneMode || 1); }
      if (_uc.fogExp2 !== this.fogExp2) { _uc.fogExp2 = this.fogExp2; gl.uniform1f(this.uFogExp2, this.fogExp2 || 0); }
      if (_uc.exp !== this.exposure) { _uc.exp = this.exposure; gl.uniform1f(this.uExposure, this.exposure); }
      if (this.uOutEnc && _uc.enc !== this.colorManagement) { _uc.enc = this.colorManagement; gl.uniform1f(this.uOutEnc, this.colorManagement ? 1.0 : 0.0); }
      if (_uc.emis !== 1.0) { _uc.emis = 1.0; gl.uniform3f(this.uEmis, 1.0, 1.0, 1.0); }
      if (this.uLightCounts) {
        const lsig = this._lightsSig();
        if (lsig !== this._lightSig) {
        this._lightSig = lsig;
        const nP = Math.min(256, (this.pointLights || []).length), nS = Math.min(2, (this.spotLights || []).length);
        const pp = new Float32Array(1024), pc = new Float32Array(1024);

        for (let i = 0; i < nP; i++) { const l = this.pointLights[i]; pp.set([l.pos[0], l.pos[1], l.pos[2], l.range !== undefined ? l.range : 10], i * 4); pc.set([l.color[0], l.color[1], l.color[2], l.intensity !== undefined ? l.intensity : 1], i * 4); }
        gl.uniform4fv(this.uPointPos, pp); gl.uniform4fv(this.uPointCol, pc);
        const sp = new Float32Array(8), sd = new Float32Array(8), sc = new Float32Array(8), sa = new Float32Array(8);
        for (let i = 0; i < nS; i++) {
          const l = this.spotLights[i]; const ang = l.angle !== undefined ? l.angle : 0.5, pen = l.penumbra !== undefined ? l.penumbra : 0;
          const d = l.dir || [0, -1, 0]; const dl = Math.hypot(d[0], d[1], d[2]) || 1;
          sp.set([l.pos[0], l.pos[1], l.pos[2], Math.cos(ang)], i * 4);
          sd.set([d[0] / dl, d[1] / dl, d[2] / dl, Math.cos(ang * (1 - pen))], i * 4);
          sc.set([l.color[0], l.color[1], l.color[2], l.intensity !== undefined ? l.intensity : 1], i * 4);
          sa.set([l.range !== undefined ? l.range : 15, l.decay !== undefined ? l.decay : 2, 0, 0], i * 4);
        }
        gl.uniform4fv(this.uSpotPos, sp); gl.uniform4fv(this.uSpotDir, sd); gl.uniform4fv(this.uSpotCol, sc); gl.uniform4fv(this.uSpotAtt, sa);
        gl.uniform2f(this.uLightCounts, nP, nS);
        }
      }
      if (this.uClipCount) {
        const cps = this.clipPlanes || [];
        gl.uniform1f(this.uClipCount, Math.min(4, cps.length));
        if (cps.length) {
          const cp = new Float32Array(16);
          for (let i = 0; i < Math.min(4, cps.length); i++) { const p = cps[i]; const n = p.normal || p; cp.set([n[0], n[1], n[2], p.constant !== undefined ? p.constant : (n[3] || 0)], i * 4); }
          gl.uniform4fv(this.uClipPlanes, cp);
        }
      }
      if (this.uLogDepthFC) gl.uniform1f(this.uLogDepthFC, this.logDepthFC || 0);
      if (this.uProbeOn) {
        gl.uniform1f(this.uProbeOn, this.probeSH ? 1 : 0);
        if (this.probeSH) gl.uniform3fv(this.uProbeSH, this.probeSH);
      }
      if (this.sun) {
        const arr = ldD.slice();
        const d = this.sun.dir, dl = Math.hypot(d[0], d[1], d[2]) || 1;
        arr[0] = d[0] / dl; arr[1] = d[1] / dl; arr[2] = d[2] / dl; arr[3] = 0;
        arr[4] = this.sun.col[0]; arr[5] = this.sun.col[1]; arr[6] = this.sun.col[2]; arr[7] = 1;
        gl.uniform4fv(this.uLd, arr);
      }
      if (this.shadows) {
        gl.uniformMatrix4fv(this.uShadowVp, false, this.view.subarray(76, 92));
        gl.uniform2f(this.uShadowTexel, 1 / this.shadowSize, 1 / this.shadowSize);
        gl.uniform1i(this.uShadowMap, 3);
        gl.uniform1f(this.uShadowMode, this.shadowMode !== undefined ? this.shadowMode : 1);
        gl.uniform1f(this.uShadowBias, this.shadowBias !== undefined ? this.shadowBias : 0.004);
        gl.uniform1f(this.uShadowRadius, this.shadowRadius !== undefined ? this.shadowRadius : 1.0);
        gl.uniform1f(this.uShadowNormalBias, this.shadowNormalBias || 0);
        gl.uniform1f(this.uShadowOn, 1.0);
        _uc.shOn = 1.0;
        gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, (this.shadowMode === 3 && this.shadowMomTex) ? this.shadowMomTex : this.shadowTex);
        gl.activeTexture(gl.TEXTURE0);
      } else { if (_uc.shOn !== 0.0) { _uc.shOn = 0.0; gl.uniform1f(this.uShadowOn, 0.0); } }
      // static texture: upload only the band that changed since the last frame
      const dmin = st[ABI.H_DIRTY_MIN] | 0, dmax = st[ABI.H_DIRTY_MAX] | 0;
      if (dmax > dmin) {
        const needLayers = Math.min(ABI.ENT_CAP >> 14, ((dmax - 1) >> 14) + 1);
        if (needLayers > this._statLayers) {
          this._statLayers = Math.min(ABI.ENT_CAP >> 14, Math.max(needLayers, this._statLayers * 2));
          gl.deleteTexture(this.tex);
          this.tex = gl.createTexture();
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex);
          gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA32F, 3, 16384, this._statLayers);
          gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
          gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
          gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, 0, 3, 16384, this._statLayers, gl.RGBA, gl.FLOAT,
            st.subarray(ABI.STATIC_BASE, ABI.STATIC_BASE + this._statLayers * 16384 * ABI.STATIC_STRIDE));
          st[ABI.H_DIRTY_MIN] = ABI.ENT_CAP; st[ABI.H_DIRTY_MAX] = 0;
        }
        const _dirty = st[ABI.H_DIRTY_MAX] > st[ABI.H_DIRTY_MIN];
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex);
        if (!_dirty) {
          // already uploaded by the growth copy above
        } else if (this._quatOnly) {
          const cnt = dmax - dmin;
          if (!this._qbuf || this._qbuf.length < cnt * 4) this._qbuf = new Float32Array(Math.max(cnt, 1024) * 4);
          const qb = this._qbuf, sb0 = ABI.STATIC_BASE + dmin * ABI.STATIC_STRIDE, SS = ABI.STATIC_STRIDE;
          for (let i = 0, src = sb0; i < cnt; i++, src += SS) { const o = i * 4; qb[o] = st[src]; qb[o + 1] = st[src + 1]; qb[o + 2] = st[src + 2]; qb[o + 3] = st[src + 3]; }
          for (let ly = dmin >> 14; ly <= (dmax - 1) >> 14; ly++) {
            const s0 = Math.max(dmin, ly << 14), s1 = Math.min(dmax, (ly + 1) << 14);
            gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, s0 & 16383, ly, 1, s1 - s0, 1, gl.RGBA, gl.FLOAT,
              qb.subarray((s0 - dmin) * 4, (s1 - dmin) * 4));
          }
        } else if (dmax - dmin > 8192) {
          gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA32F, 3, 16384, ABI.ENT_CAP >> 14, 0, gl.RGBA, gl.FLOAT,
            st.subarray(ABI.STATIC_BASE, ABI.STATIC_BASE + ABI.ENT_CAP * ABI.STATIC_STRIDE));
        } else {
          for (let ly = dmin >> 14; ly <= (dmax - 1) >> 14; ly++) {
            const s0 = Math.max(dmin, ly << 14), s1 = Math.min(dmax, (ly + 1) << 14);
            gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, s0 & 16383, ly, 3, s1 - s0, 1, gl.RGBA, gl.FLOAT,
              st.subarray(ABI.STATIC_BASE + s0 * ABI.STATIC_STRIDE, ABI.STATIC_BASE + s1 * ABI.STATIC_STRIDE));
          }
        }
        st[ABI.H_DIRTY_MIN] = ABI.ENT_CAP;
        st[ABI.H_DIRTY_MAX] = 0;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, this.ibo);
      if (n > this._instCap) {
        this._instCap = Math.min(ABI.MAX_INST_FLOATS / 4, Math.max(n, this._instCap * 2));
        gl.bufferData(gl.ARRAY_BUFFER, this._instCap * 16, gl.DYNAMIC_DRAW);
      }
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, dl.subarray(ABI.D_INST, ABI.D_INST + n * ABI.INST_STRIDE));
      this._lastMat = -1;
      // Phase A: per-command VAOs (must exist before the shadow pass draws them)
      for (let c = 0; c < cmds; c++) {
        const o = ABI.D_CMDS + c * ABI.CMD_STRIDE;
        const meshIx = dl[o + 1] | 0, first = dl[o + 3] | 0, count = dl[o + 4] | 0;
        const mesh = this.meshes[meshIx];
        if (!mesh || count <= 0) continue;
        this._ensureCmdVao(c, meshIx, first, count, mesh);
      }
      if (this.shadows && (this.shadowAutoUpdate !== false || this._shadowDirty)) {
        const vsm = (this.shadowMode | 0) === 3;
        if (vsm && (!this.shadowMomFbo || this.shadowMomSize !== this.shadowSize)) this._makeShadowMoments(this.shadowSize);
        if (vsm) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowMomFbo);
          gl.clearColor(1, 1, 0, 1);
          gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        } else {
          gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
          gl.clear(gl.DEPTH_BUFFER_BIT);
        }
        gl.viewport(0, 0, this.shadowSize, this.shadowSize); this._vpW = -1;
        gl.useProgram(this.depthProg);
        gl.uniformMatrix4fv(this.depthVp, false, this.view.subarray(76, 92));
        if (this.depthVsm) gl.uniform1f(this.depthVsm, vsm ? 1.0 : 0.0);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex);
        if (!vsm) gl.colorMask(false, false, false, false);
        for (let c = 0; c < cmds; c++) {
          const cv = this._cmdVaos[c];
          if (!cv) continue;
          if (!this._matVisible(this._mat(cv.matIx))) continue;
          gl.bindVertexArray(cv.vao);
          this._countDraw(this._mat(cv.matIx).wire ? gl.LINES : gl.TRIANGLES, cv.idxCount, cv.count); gl.drawElementsInstanced(this._mat(cv.matIx).wire ? gl.LINES : gl.TRIANGLES, cv.idxCount, gl.UNSIGNED_SHORT, 0, cv.count);
        }
        if (!vsm) gl.colorMask(true, true, true, true);
        gl.bindVertexArray(null);
        // restore the ACTIVE target: when rendering into a render target (renderPost/renderBloom chain)
        // the main pass must keep drawing into it, not the canvas (shadows + bloom was black otherwise)
        gl.bindFramebuffer(gl.FRAMEBUFFER, this._rtTarget ? this._rtTarget.fbo : null);
        if (this._rtTarget) { gl.viewport(0, 0, this._rtTarget.w, this._rtTarget.h); }
        else gl.viewport(0, 0, this.canvas.width, this.canvas.height);
        this._vpW = -1;
        gl.useProgram(this.prog);
        this._shadowDirty = false;
      }
      // Phase C: opaque draws (after the shadow pass so the map is current this frame), sorted by material renderOrder
      this._lastMat = -1;
      {
        const order = [];
        for (let c = 0; c < cmds; c++) {
          const cv = this._cmdVaos[c];
          if (!cv) continue;
          const m = this._mat(cv.matIx);
          if (m.transparent || !this._matVisible(m)) continue;
          order.push(c);
        }
        order.sort((a, b) => (this._mat(this._cmdVaos[a].matIx).renderOrder - this._mat(this._cmdVaos[b].matIx).renderOrder) || (a - b));
        for (const c of order) {
          const cv = this._cmdVaos[c];
          gl.bindVertexArray(cv.vao);
          if (cv.matIx !== this._lastMat) { this._bindMaterial(cv.matIx); this._lastMat = cv.matIx; }
          {
            const dr = this._mat(cv.matIx).drawRange;
            const ic = dr ? Math.max(0, Math.min(cv.idxCount - dr.start, dr.count)) : cv.idxCount;
            const io = dr ? dr.start * 2 : 0;
            if (this.uMorph) { const mm = this.meshMorph && this.meshMorph[cv.meshIx]; const zw = this._zero4 || (this._zero4 = new Float32Array(4)); const mw = mm ? mm.w : zw; const lw = this._mwLast || (this._mwLast = new Float32Array([NaN, 0, 0, 0])); if (lw[0] !== mw[0] || lw[1] !== mw[1] || lw[2] !== mw[2] || lw[3] !== mw[3]) { gl.uniform4fv(this.uMorph, mw); lw[0] = mw[0]; lw[1] = mw[1]; lw[2] = mw[2]; lw[3] = mw[3]; } }
            this._countDraw(gl.TRIANGLES, ic, cv.count); gl.drawElementsInstanced(gl.TRIANGLES, ic, gl.UNSIGNED_SHORT, io, cv.count);
          }
        }
      }
      gl.bindVertexArray(null);
    } else {
      // cached replay: same drawlist + view as the last frame — reuse GL state;
      // skinned docs only need the bone palette re-uploaded
      if (skinned) gl.uniformMatrix4fv(this.uBones, false, st.subarray(ABI.PALETTE_BASE, ABI.PALETTE_BASE + ABI.MAX_BONES * 16));
      for (let c = 0; c < cmds; c++) {
        const cv = this._cmdVaos[c];
        if (!cv) continue;
        if (this._mat(cv.matIx).transparent || !this._matVisible(this._mat(cv.matIx))) continue;
        gl.bindVertexArray(cv.vao);
        if (cv.matIx !== this._lastMat) { this._bindMaterial(cv.matIx); this._lastMat = cv.matIx; }
        {
          const dr = this._mat(cv.matIx).drawRange;
          const ic = dr ? Math.max(0, Math.min(cv.idxCount - dr.start, dr.count)) : cv.idxCount;
          const io = dr ? dr.start * 2 : 0;
          if (this.uMorph) { const mm = this.meshMorph && this.meshMorph[cv.meshIx]; const zw = this._zero4 || (this._zero4 = new Float32Array(4)); const mw = mm ? mm.w : zw; const lw = this._mwLast || (this._mwLast = new Float32Array([NaN, 0, 0, 0])); if (lw[0] !== mw[0] || lw[1] !== mw[1] || lw[2] !== mw[2] || lw[3] !== mw[3]) { gl.uniform4fv(this.uMorph, mw); lw[0] = mw[0]; lw[1] = mw[1]; lw[2] = mw[2]; lw[3] = mw[3]; } }
          this._countDraw(this._mat(cv.matIx).wire ? gl.LINES : gl.TRIANGLES, ic, cv.count); gl.drawElementsInstanced(this._mat(cv.matIx).wire ? gl.LINES : gl.TRIANGLES, ic, gl.UNSIGNED_SHORT, io, cv.count);
        }
      }
      gl.bindVertexArray(null);
    }
    this._drawTransparent(dl);
    this._drawSprites();
    this._drawOverlays();
    if (this._scissorWas) { gl.disable(gl.SCISSOR_TEST); this._scissorWas = false; }
    if (_p) this.prof.g += performance.now() - _t1;
    return n;
  }

  /** G1 main-pass custom shader hook. opts:
   *   fragment: complete GLSL ES 3.00 fragment shader (contract: built-in VS outputs
   *             in vec3 v_col, in vec2 v_uv, in vec3 v_wp, in vec3 v_wn, in vec3 v_tint,
   *             in float v_fog, in vec4 v_shadow + the core uniforms listed in _matLocs)
   *   hook:     (builtinFsSource) => patchedFsSource   (onBeforeCompile-style)
   *   uniforms: { name: number | number[] }            (uploaded on every material bind)
   *  Pass null to restore the built-in material shader. */
  setMaterialShader(m, opts) {
    const d = this._mat(m);
    if (!opts) { d.custom = null; d.customSrc = null; this._invalidateDlist(); return this; }
    let frag = opts.fragment || null;
    if (opts.hook) frag = opts.hook(this._fsSrc || '');
    if (!frag) throw new Error('setMaterialShader: need fragment or hook');
    d.customSrc = frag;
    d.custom = this._compileMatShader(frag, opts.uniforms || {});
    this._invalidateDlist();
    return this;
  }
  _compileMatShader(frag, userUniforms) {
    const gl = this.gl;
    const sh = (t, src) => { const x = gl.createShader(t); gl.shaderSource(x, src); gl.compileShader(x);
      if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, this._vsSrc));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, frag));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    const names = ['u_matA','u_matB','u_matC','u_matD','u_emis','u_mapB','u_mapOn','u_kind','u_ambient','u_envTop','u_envBot','u_envOn','u_envMapOn','u_fog','u_fogCol','u_tone','u_exposure','u_camPos','u_vp','u_ld','u_shadowVp','u_shadowOn','u_shadowTexel','u_bumpScale','u_dispScale','u_uvA','u_uvB','u_outEnc','u_toneMode','u_fogExp2','u_opacity','u_shadowMode','u_shadowBias','u_shadowRadius','u_shadowNormalBias','u_pointPos','u_pointCol','u_spotPos','u_spotDir','u_spotCol','u_spotAtt','u_lightCounts','u_clipPlanes','u_clipCount','u_logDepthFC','u_probeSH','u_probeOn','u_morph'];
    const L = {};
    for (const n of names) L[n] = gl.getUniformLocation(prog, n);
    const samplers = { u_static: 0, u_tex: 1, u_shadowMap: 3, u_aoMap: 4, u_emisMap: 5, u_nrmMap: 6, u_bumpMap: 8, u_alphaMap: 9, u_matcapMap: 10, u_dispMap: 11, u_matEnvMap: 12 };
    const saved = gl.getParameter(gl.CURRENT_PROGRAM);
    gl.useProgram(prog);
    for (const k of Object.keys(samplers)) { const l = gl.getUniformLocation(prog, k); if (l) gl.uniform1i(l, samplers[k]); }
    gl.useProgram(saved);
    const uLocs = {};
    for (const k of Object.keys(userUniforms)) uLocs[k] = gl.getUniformLocation(prog, k);
    return { prog, L, user: userUniforms, uLocs };
  }

  _mat(m) {
    this.matDB = this.matDB || [];
    let d = this.matDB[m];
    if (!d) {
      const base = (this.materials && this.materials[m]) || (this.materials && this.materials[0]) || { r: 1, g: 1, b: 1, specPow: 32, specInt: 0.2 };
      const ex = (this.matExtra && this.matExtra[m]) || {};
      d = this.matDB[m] = {
        kind: 0, r: base.r, g: base.g, b: base.b, specPow: base.specPow, specInt: base.specInt,
        metal: ex.metal || 0, rough: ex.rough !== undefined ? ex.rough : 1,
        emis: [1, 1, 1], emisInt: 0, aoInt: 0.8, alphaTest: 0, side: 2, wire: false, polyOff: [0, 0],
        envInt: 1, matcapInt: 1, bumpScale: 1, dispScale: 0, custom: null, customSrc: null, vcol: false, coat: 0, coatRough: 0.1, sheen: 0, transmission: 0, ior: 0, thickness: 0, uvX: null, transparent: false, opacity: 1.0, blending: 'normal', visible: true, renderOrder: 0, layers: 0xffffffff, drawRange: null,
        maps: { ao: ex.aoSlot || 0, emis: ex.emisSlot || 0, nrm: ex.nrmSlot || 0, bump: 0, alpha: 0, matcap: 0, disp: 0, env: 0, mr: ex.mrSlot || 0 },
      };
    }
    return d;
  }
  setMaterial(m, opts = {}) {
    const d = this._mat(m);
    if (this._matCache) this._matCache[m] = null;   // invalidate uniform signature cache (was ignoring runtime edits)
    if (this._matSig) this._matSig.last = null;
    if (opts.kind !== undefined) {
      const K = { phong: 0, basic: 1, lambert: 2, toon: 3, matcap: 4, normal: 5, depth: 6, standard: 7, physical: 8, distance: 9 };
      d.kind = typeof opts.kind === 'string' ? (K[opts.kind] ?? 0) : opts.kind | 0;
    }
    if (opts.color) { d.r = opts.color[0]; d.g = opts.color[1]; d.b = opts.color[2]; }
    if (opts.specPow !== undefined) d.specPow = opts.specPow;
    if (opts.specInt !== undefined) d.specInt = opts.specInt;
    if (opts.metalness !== undefined) d.metal = opts.metalness;
    if (opts.roughness !== undefined) d.rough = opts.roughness;
    if (opts.emissive) d.emis = [opts.emissive[0], opts.emissive[1], opts.emissive[2]];
    if (opts.emissiveIntensity !== undefined) { d.emisInt = opts.emissiveIntensity; if (opts.emissiveIntensity > 0 && !opts.emissive && d.emis[0] + d.emis[1] + d.emis[2] === 0) d.emis = [1, 1, 1]; }
    if (opts.aoIntensity !== undefined) d.aoInt = opts.aoIntensity;
    if (opts.alphaTest !== undefined) d.alphaTest = opts.alphaTest;
    if (opts.side !== undefined) d.side = typeof opts.side === 'string' ? { front: 0, back: 1, double: 2 }[opts.side] : opts.side | 0;
    if (opts.wireframe !== undefined) d.wire = !!opts.wireframe;
    if (opts.polygonOffset !== undefined) d.polyOff = [opts.polygonOffset[0] || 0, opts.polygonOffset[1] || 0];
    if (opts.envIntensity !== undefined) d.envInt = opts.envIntensity;
    if (opts.matcapIntensity !== undefined) d.matcapInt = opts.matcapIntensity;
    if (opts.bumpScale !== undefined) d.bumpScale = opts.bumpScale;
    if (opts.dispScale !== undefined) d.dispScale = opts.dispScale;
    if (opts.vertexColors !== undefined) d.vcol = !!opts.vertexColors;
    if (opts.clearcoat !== undefined) d.coat = opts.clearcoat;
    if (opts.clearcoatRoughness !== undefined) d.coatRough = opts.clearcoatRoughness;
    if (opts.sheen !== undefined) d.sheen = opts.sheen;
    if (opts.uvTransform !== undefined) { const u = opts.uvTransform || {}; d.uvX = { offset: u.offset || [0, 0], repeat: u.repeat || u.scale || [1, 1], rot: u.rotation || 0 }; }
    if (opts.maps) for (const k of Object.keys(opts.maps)) if (d.maps[k] !== undefined) d.maps[k] = opts.maps[k] | 0;
    if (opts.transparent !== undefined) d.transparent = !!opts.transparent;
    if (opts.opacity !== undefined) { d.opacity = opts.opacity; if (opts.transparent === undefined && opts.opacity < 1) d.transparent = true; }
    if (opts.blending !== undefined) d.blending = opts.blending;
    if (opts.visible !== undefined) d.visible = !!opts.visible;
    if (opts.renderOrder !== undefined) d.renderOrder = opts.renderOrder | 0;
    if (opts.layers !== undefined) d.layers = opts.layers >>> 0;
    if (opts.drawRange !== undefined) { const r = opts.drawRange; if (!r) d.drawRange = null; else if (Array.isArray(r)) d.drawRange = { start: r[0] | 0, count: r[1] | 0 }; else d.drawRange = { start: (r.start || 0) | 0, count: (r.count !== undefined ? r.count : 1e9) | 0 }; }
    this._invalidateDlist();
    return this;
  }
  material(m) { return this._mat(m); }

  /** G17-perf: fast numeric signature of a material's uniform-relevant state. */
  _matSig(mat, cp, m, texIx, useMaps, aoOn, emisOn, nrmOn, envSlot) {
    let h = 2166136261 >>> 0;
    const n = (v) => { h = Math.imul(h ^ (v | 0), 16777619) >>> 0; };
    const f = (v) => { h = Math.imul(h ^ (Math.round((v || 0) * 4096) | 0), 16777619) >>> 0; };
    n(mat.kind); f(mat.r); f(mat.g); f(mat.b); f(mat.specPow); f(mat.specInt);
    f(mat.metal); f(mat.rough); f(mat.matcapInt); f(mat.alphaTest); f(mat.emisInt); f(mat.aoInt); f(mat.envInt);
    n(mat.vcol ? 1 : 0); f(mat.emis[0]); f(mat.emis[1]); f(mat.emis[2]);
    f(mat.coat); f(mat.coatRough); f(mat.sheen); f(mat.bumpScale); f(mat.dispScale);
    n(mat.transparent ? 1 : 0); f(mat.transparent ? mat.opacity : 1);
    n(mat.wire ? 1 : 0); n(mat.side | 0); f(mat.polyOff[0]); f(mat.polyOff[1]);
    const u = mat.uvX;
    n(u ? 1 : 0);
    if (u) { f(Math.cos(u.rot)); f(Math.sin(u.rot)); f(u.offset[0]); f(u.offset[1]); f(u.repeat ? u.repeat[0] : 1); f(u.repeat ? u.repeat[1] : 1); }
    n(m.ao | 0); n(m.emis | 0); n(m.nrm | 0); n(m.bump | 0); n(m.alpha | 0); n(m.matcap | 0); n(m.disp | 0); n(m.mr | 0); n(m.env | 0);
    n(texIx); n(useMaps ? 1 : 0); n(aoOn); n(emisOn); n(nrmOn); n(envSlot);
    n(this.envCube | 0); f(this.envCubeOn || 0);
    if (cp) { n(cp.uid || (cp.uid = ++this._cpUid || 1)); for (const k in cp.user) { const v = cp.user[k]; if (typeof v === 'number') f(v); else if (v && v.length === 16) { for (let i = 0; i < 16; i++) f(v[i]); } else if (v) { for (let i = 0; i < v.length; i++) f(v[i]); } } }
    n(mat.custom ? 1 : 0);
    return h;
  }

  _bindMaterial(matIx) {
    const gl = this.gl;
    const mat = this._mat(matIx);
    const cp = mat.custom || null;
    const prog = cp ? cp.prog : this.prog;
    if (this._curProg !== prog) { gl.useProgram(prog); this._curProg = prog; }
    const texIx = this.geo[ABI.G_MAT_TBL + matIx * ABI.MAT_HDR + ABI.MAT_TEX] | 0;
    const m = mat.maps;
    const white = this.textures[0];
    const useMaps = this.mapsEnabled;
    const aoOn = useMaps && m.ao ? 1 : 0, emisOn = useMaps && m.emis ? 1 : 0, nrmOn = useMaps && m.nrm ? 1 : 0;
    const envSlot = m.env | 0;
    this._bindU(1, this.textures[texIx] || white);
    this._bindU(4, this.textures[m.ao] || white);
    this._bindU(5, this.textures[m.emis] || white);
    if (nrmOn) this._bindU(6, this.textures[m.nrm] || white);
    this._bindU(8, this.textures[m.bump] || white);
    this._bindU(9, this.textures[m.alpha] || white);
    this._bindU(10, this.textures[m.matcap] || white);
    this._bindU(11, this.textures[m.disp] || white);
    this._bindU(12, this.textures[envSlot] || white);
    this._bindU(13, this.textures[m.mr] || white);
    {
      const cube = (this.cubeTextures && this.envCube >= 0 && this.cubeTextures[this.envCube]) || null;
      if (this._tuCube !== cube) { gl.activeTexture(gl.TEXTURE14); gl.bindTexture(gl.TEXTURE_CUBE_MAP, cube); gl.activeTexture(gl.TEXTURE1); this._tuCube = cube; }
    }
    // G17-perf: skip the per-material uniform upload when nothing changed (signature cache)
    const sig = this._matSig(mat, cp, m, texIx, useMaps, aoOn, emisOn, nrmOn, envSlot);
    const mc = this._matCache || (this._matCache = []);
    const cprev = mc[matIx];
    if (cprev !== undefined && cprev === sig) {
      // still apply cheap GL state guards (cull / polygon offset) only when needed
    }
    if (true) {   // per-bind upload: GL uniform state is shared, other materials overwrite it between binds
      mc[matIx] = sig;
    if (cp) {
      const L = cp.L;
      gl.uniform4f(L.uMatA, mat.r, mat.g, mat.b, mat.specPow);
      gl.uniform4f(L.uMatB, mat.specInt, 0, 0, 0);
      gl.uniform1i(L.uKind, mat.kind);
      gl.uniform4f(L.uMatC, mat.metal, mat.rough, mat.matcapInt, mat.alphaTest);
      gl.uniform4f(L.uMatD, mat.emisInt, mat.aoInt, mat.envInt, mat.vcol ? 1 : 0);
      gl.uniform3f(L.uEmis, mat.emis[0], mat.emis[1], mat.emis[2]);
      gl.uniform4f(L.u_mapB, aoOn, mat.metal, mat.rough, emisOn);
      gl.uniform4f(L.u_mapOn, m.bump ? 1 : 0, m.alpha ? 1 : 0, m.mr ? 1 : 0, 0);
      { const u = mat.uvX; const c = u ? Math.cos(u.rot) : 1, sn = u ? Math.sin(u.rot) : 0; gl.uniform4f(L.u_uvA, c, sn, u ? u.offset[0] : 0, u ? u.offset[1] : 0); gl.uniform4f(L.u_uvB, u ? u.repeat[0] : 1, u ? u.repeat[1] : 1, 0, 0); }
      gl.uniform3fv(L.u_ambient, this.ambient);
      gl.uniform3fv(L.u_envTop, this.envTop); gl.uniform3fv(L.u_envBot, this.envBot);
      if (L.u_envOn) gl.uniform1f(L.u_envOn, this.envOn);
      if (L.u_envMapOn) gl.uniform1f(L.u_envMapOn, 0);
      gl.uniform1f(L.u_fog, this.fogFar);
      gl.uniform3fv(L.u_fogCol, this.fogCol);
      gl.uniform1f(L.u_tone, this.toneMapping ? 1.0 : 0.0);
      if (L.u_toneMode) gl.uniform1f(L.u_toneMode, this.toneMode || 1);
      if (L.u_fogExp2) gl.uniform1f(L.u_fogExp2, this.fogExp2 || 0);
      if (L.u_opacity) gl.uniform1f(L.u_opacity, mat.transparent ? mat.opacity : 1.0);
      gl.uniform1f(L.u_exposure, this.exposure);
      if (L.u_outEnc) gl.uniform1f(L.u_outEnc, this.colorManagement ? 1.0 : 0.0);
      gl.uniform3fv(L.u_camPos, this.camEye);
      gl.uniformMatrix4fv(L.u_vp, false, this.view.subarray(ABI.V_VP, ABI.V_VP + 16));
      gl.uniform4fv(L.u_ld, this.view.subarray(ABI.V_LIGHTS, ABI.V_LIGHTS + ABI.LIGHTS_FLOATS));
      gl.uniformMatrix4fv(L.u_shadowVp, false, this.view.subarray(76, 92));
      gl.uniform1f(L.u_shadowOn, 0.0);
      gl.uniform2f(L.u_shadowTexel, 1 / this.shadowSize, 1 / this.shadowSize);
      gl.uniform1f(L.u_bumpScale, mat.bumpScale);
      gl.uniform1f(L.u_dispScale, mat.dispScale);
      for (const k of Object.keys(cp.user)) {
        const l = cp.uLocs[k], v = cp.user[k];
        if (l == null) continue;
        if (typeof v === 'number') gl.uniform1f(l, v);
        else if (v.length === 2) gl.uniform2fv(l, v);
        else if (v.length === 3) gl.uniform3fv(l, v);
        else if (v.length === 4) gl.uniform4fv(l, v);
        else if (v.length === 16) gl.uniformMatrix4fv(l, false, v);
        else if (v.length === 9) gl.uniformMatrix3fv(l, false, v);
        else if (v && typeof v === 'object' && v.texSlot !== undefined) { this._bindU(v.unit | 0, this.textures[v.texSlot] || white); gl.uniform1i(l, v.unit | 0); }
      }
    } else {
      gl.uniform4f(this.uMatA, mat.r, mat.g, mat.b, mat.specPow);
      gl.uniform4f(this.uMatB, mat.specInt, 0, 0, 0);
      gl.uniform1i(this.uKind, mat.kind);
      gl.uniform4f(this.uMatC, mat.metal, mat.rough, mat.matcapInt, mat.alphaTest);
      gl.uniform4f(this.uMatD, mat.emisInt, mat.aoInt, mat.envInt, mat.vcol ? 1 : 0);
      gl.uniform3f(this.uEmis, mat.emis[0], mat.emis[1], mat.emis[2]);
      gl.uniform4f(this.uMapB, useMaps ? aoOn : 0, useMaps ? mat.metal : 0, useMaps ? mat.rough : 1, useMaps ? emisOn : 0);
      gl.uniform4f(this.uMapOn, m.bump ? 1 : 0, m.alpha ? 1 : 0, m.mr ? 1 : 0, 0);
      gl.uniform4f(this.uMatE, mat.coat, mat.coatRough, mat.sheen, 0);
      { const u = mat.uvX; const c = u ? Math.cos(u.rot) : 1, sn = u ? Math.sin(u.rot) : 0; gl.uniform4f(this.uUvA, c, sn, u ? u.offset[0] : 0, u ? u.offset[1] : 0); gl.uniform4f(this.uUvB, u ? u.repeat[0] : 1, u ? u.repeat[1] : 1, 0, 0); }
      gl.uniform1i(this.uAoMap, 4);
      gl.uniform1i(this.uEmisMap, 5);
      gl.uniform1f(this.uNrmOn, nrmOn ? 1.0 : 0.0);
      gl.uniform1f(this.uBumpScale, mat.bumpScale);
      gl.uniform1f(this.uDispScale, mat.dispScale);
      gl.uniform1f(this.uMatEnvOn, envSlot ? 1.0 : 0.0);
      if (this.uEnvCubeOn) gl.uniform1f(this.uEnvCubeOn, this.envCubeOn || 0.0);
      gl.uniform1f(this.uOpacity, mat.transparent ? mat.opacity : 1.0);
    }
    }
    const side = mat.side | 0;
    if (side === 2) { if (this._cullOn) { gl.disable(gl.CULL_FACE); this._cullOn = false; } }
    else {
      if (!this._cullOn) { gl.enable(gl.CULL_FACE); this._cullOn = true; }
      const cf = side === 1 ? gl.FRONT : gl.BACK;
      if (this._cullFace !== cf) { gl.cullFace(cf); this._cullFace = cf; }
    }
    const pf = mat.polyOff[0], pu = mat.polyOff[1];
    if (pf !== 0 || pu !== 0) { gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(pf, pu); this._polyOn = true; }
    else if (this._polyOn) { gl.disable(gl.POLYGON_OFFSET_FILL); this._polyOn = false; }
  }

  /**
   * Golden-image gate: deterministic world (seed 1, 60 fixed steps, 256x256),
   * read back the framebuffer in-frame and FNV-1a the RGBA bytes.
   * Must equal the pinned hash in bench/goldens.tsv.
   */
  golden(wpx = 256, hpx = 256) {
    const saveW = this.canvas.width, saveH = this.canvas.height;
    this.canvas.width = wpx; this.canvas.height = hpx;
    this.gl.viewport(0, 0, wpx, hpx); this._vpW = -1;
    this.view[ABI.V_ASPECT] = wpx / hpx;
    this.reset(1);
    for (let i = 0; i < 60; i++) { this.step(0.0167); this.render(); }
    const px = new Uint8Array(wpx * hpx * 4);
    this.gl.readPixels(0, 0, wpx, hpx, this.gl.RGBA, this.gl.UNSIGNED_BYTE, px);
    let h = 0xcbf29ce484222325n;
    const P = 0x100000001b3n, M = (1n << 64n) - 1n;
    for (let i = 0; i < px.length; i++) h = ((h ^ BigInt(px[i])) * P) & M;
    this.canvas.width = saveW; this.canvas.height = saveH;
    this.gl.viewport(0, 0, saveW, saveH); this._vpW = -1;
    this.view[ABI.V_ASPECT] = saveW / saveH;
    return '0x' + h.toString(16);
  }

  /** Release GL objects + wasm regions held by this engine (for hosts that
   *  create a fresh Weblood per scene on a shared context). */
  dispose() {
    this._chainBufs = null;
    const gl = this.gl;
    if (gl && !this.contextLost) {
      try {
        for (const c of (this._cmdVaos || [])) gl.deleteVertexArray(c.vao);
        for (const m of (this.meshes || [])) { gl.deleteVertexArray(m.vao); gl.deleteBuffer(m.vbo); gl.deleteBuffer(m.ebo); }
        if (this.ibo) gl.deleteBuffer(this.ibo);
        if (this.tex) gl.deleteTexture(this.tex);
        for (const t of (this.textures || [])) gl.deleteTexture(t);
        if (this.prog) gl.deleteProgram(this.prog);
      } catch (e) { /* context gone */ }
    }
    this._cmdVaos = []; this._transVaos = []; this.meshes = []; this.textures = [];
    try {
      this.e.blood_free(this.sp, ABI.STATE_FLOATS * 4);
      this.e.blood_free(this.ip, ABI.INPUT_FLOATS * 4);
      this.e.blood_free(this.vp, ABI.VIEW_FLOATS * 4);
      this.e.blood_free(this.dp, ABI.DRAWLIST_FLOATS * 4);
      this.e.blood_free(this.gp, this.geoCap * 4);
    } catch (e) { /* never allocated */ }
    this.disposed = true;
  }

  /** Build (and upload) the VAO/VBO/EBO records for one mesh of the geo region. */
  _pushMeshVao(m) {
    const gl = this.gl;
    if (!this.glMem) this.glMem = { mesh: 0, tex: 4 };
    const ho = ABI.G_MESH_TBL + m * ABI.MESH_HDR;
    const voff = this.geo[ho + ABI.MESH_VOFF] | 0;
    const vcount = this.geo[ho + ABI.MESH_VCOUNT] | 0;
    const ioff = this.geo[ho + ABI.MESH_IOFF] | 0;
    const icount = this.geo[ho + ABI.MESH_ICOUNT] | 0;
    const skinned = (this.geo[ho + ABI.MESH_SKIN] | 0) !== 0;
    const soff = this.geo[ho + ABI.MESH_SKIN_OFF] | 0;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.geo.subarray(voff, voff + vcount * 8), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
    gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 2, gl.FLOAT, false, 32, 24);
    let skinVbo = null;
    if (skinned && soff > 0) {
      skinVbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, skinVbo);
      gl.bufferData(gl.ARRAY_BUFFER, this.geo.subarray(soff, soff + vcount * 8), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 4, gl.FLOAT, false, 32, 0);
      gl.enableVertexAttribArray(6); gl.vertexAttribPointer(6, 4, gl.FLOAT, false, 32, 16);
    }
    let colVbo = null;
    const colArr = (this.meshColors && this.meshColors[m]) || null;
    if (colArr && colArr.length === vcount * 4) {
      colVbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, colVbo);
      gl.bufferData(gl.ARRAY_BUFFER, colArr, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(7); gl.vertexAttribPointer(7, 4, gl.FLOAT, false, 16, 0);
    }
    gl.vertexAttrib4f(7, 1, 1, 1, 1);
    let morphVbos = null;
    const mmA = (this.meshMorph && this.meshMorph[m]) || null;
    if (mmA && mmA.vc === vcount) {
      morphVbos = [];
      for (let t = 0; t < mmA.count && t < 4; t++) {
        const bp = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bp); gl.bufferData(gl.ARRAY_BUFFER, mmA.pos[t], gl.STATIC_DRAW);
        gl.enableVertexAttribArray(8 + t * 2); gl.vertexAttribPointer(8 + t * 2, 3, gl.FLOAT, false, 12, 0);
        const bn = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bn); gl.bufferData(gl.ARRAY_BUFFER, mmA.nrm[t], gl.STATIC_DRAW);
        gl.enableVertexAttribArray(9 + t * 2); gl.vertexAttribPointer(9 + t * 2, 3, gl.FLOAT, false, 12, 0);
        morphVbos.push(bp, bn);
      }
    }
    for (let a8 = 8; a8 < 16; a8++) gl.vertexAttrib4f(a8, 0, 0, 0, 0);
    const idx = new Uint16Array(icount);
    const words = new Uint32Array(this.e.memory.buffer, this.gp + ioff * 4, Math.ceil(icount / 2));
    for (let k = 0; k < icount; k++) idx[k] = (k & 1) ? (words[k >> 1] >>> 16) : (words[k >> 1] & 0xffff);
    const ebo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    this.glMem.mesh += vcount * 32 + icount * 2 + (skinVbo ? vcount * 32 : 0) + (colVbo ? vcount * 16 : 0) + (morphVbos ? vcount * 24 * morphVbos.length / 2 : 0);
    this.meshes.push({ vao, vbo, ebo, skinVbo, colVbo, morphVbos, morphCount: morphVbos ? morphVbos.length / 2 : 0, idxCount: icount, matId: this.geo[ho + ABI.MESH_MAT] | 0 });
  }
  initGL(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false });
    if (!gl) throw new Error('webgl2 unavailable');
    this.gl = gl;
    const vs = `#version 300 es
      layout(location=0) in vec3 a_pos;
      layout(location=1) in vec3 a_nrm;
      layout(location=2) in vec3 a_ipos;
      layout(location=3) in float a_slot;
      layout(location=4) in vec2 a_uv;
      layout(location=5) in vec4 a_j;
      layout(location=6) in vec4 a_w;
      layout(location=7) in vec4 a_col;   // G1 vertex colours (COLOR_0; constant 1,1,1,1 when absent)
      layout(location=8) in vec3 a_mp0; layout(location=9) in vec3 a_mn0;   // G9 morph target 0 pos/normal deltas
      layout(location=10) in vec3 a_mp1; layout(location=11) in vec3 a_mn1;  // target 1
      layout(location=12) in vec3 a_mp2; layout(location=13) in vec3 a_mn2;  // target 2
      layout(location=14) in vec3 a_mp3; layout(location=15) in vec3 a_mn3;  // target 3
      uniform highp vec4 u_morph;         // G9 morph weights (targets 0..3)
      uniform mat4 u_bones[64];      // bone palette (world * inverseBind)
      uniform highp sampler2DArray u_static;   // 3 RGBA32F texels per slot: quat | scale+pad | tint+pad
      uniform mat4 u_vp;
      uniform vec4 u_ld[11];   // 0 sun dir | 1 sun color | 2.x light count | 3+2i point pos/radius | 4+2i color/intensity
      uniform float u_fog;     // fog distance (world z where fog reaches full colour) / far when u_fogLin>0
      uniform float u_fogNear; // linear camera-distance fog near (u_fogLin>0)
      uniform float u_fogLin;  // 0 = legacy world-z fog, 1 = linear camera-distance fog
      uniform highp vec3 u_camPos; // camera world position (used by linear fog mode)
      uniform mat4 u_shadowVp; // sun light-space ortho VP (view[76..91])
      uniform vec3 u_ambient;  // flat ambient term (default black)
      uniform vec3 u_envTop; uniform vec3 u_envBot; uniform float u_envOn;   // M8 hemisphere env (off by default)
      uniform sampler2D u_envMap; uniform float u_envMapOn;                   // M8 equirect env map (intensity, 0 = off)
      uniform vec3 u_fogCol;   // fog/background colour
      uniform vec4 u_matA;     // albedo rgb, spec power
      uniform vec4 u_matB;     // spec intensity, -, -, -
      uniform float u_dispScale; uniform sampler2D u_dispMap;   // G1 displacement (VS height sample, default off)
      uniform float u_shadowNormalBias;   // G5 shadow normal bias (VS receiver offset)
      out vec3 v_col;
      out float v_fog;
      out vec4 v_shadow;
      uniform highp float u_logDepthFC;   // G4 logarithmic depth (0 = off; 2/log2(far+1) when on)
      out float v_lz;
      out vec2 v_uv;
      out vec3 v_wp;
      out vec3 v_wn;
      out vec3 v_tint;
      out vec3 v_colv;
      vec3 qrot(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
      void main() {
        int slot = int(a_slot + 0.5);
        int stRow = slot & 16383; int stLay = slot >> 14;
        vec4 q = texelFetch(u_static, ivec3(0, stRow, stLay), 0);
        vec3 sc = texelFetch(u_static, ivec3(1, stRow, stLay), 0).xyz;
        vec3 tn = texelFetch(u_static, ivec3(2, stRow, stLay), 0).xyz;
        v_uv = a_uv;
        vec3 lp = a_pos;
        vec3 ln = a_nrm;
        if (u_morph != vec4(0.0)) {
          lp += a_mp0 * u_morph.x + a_mp1 * u_morph.y + a_mp2 * u_morph.z + a_mp3 * u_morph.w;
          ln = normalize(ln + a_mn0 * u_morph.x + a_mn1 * u_morph.y + a_mn2 * u_morph.z + a_mn3 * u_morph.w);
        }
        float wsum = a_w.x + a_w.y + a_w.z + a_w.w;
        if (wsum > 0.0001) {
          vec3 sp = a_w.x * (u_bones[int(a_j.x + 0.5)] * vec4(a_pos, 1.0)).xyz;
          sp += a_w.y * (u_bones[int(a_j.y + 0.5)] * vec4(a_pos, 1.0)).xyz;
          sp += a_w.z * (u_bones[int(a_j.z + 0.5)] * vec4(a_pos, 1.0)).xyz;
          sp += a_w.w * (u_bones[int(a_j.w + 0.5)] * vec4(a_pos, 1.0)).xyz;
          vec3 sn = a_w.x * (mat3(u_bones[int(a_j.x + 0.5)]) * a_nrm);
          sn += a_w.y * (mat3(u_bones[int(a_j.y + 0.5)]) * a_nrm);
          sn += a_w.z * (mat3(u_bones[int(a_j.z + 0.5)]) * a_nrm);
          sn += a_w.w * (mat3(u_bones[int(a_j.w + 0.5)]) * a_nrm);
          lp = sp;
          ln = normalize(sn);
        }
        vec3 wp = qrot(q, lp * sc) + a_ipos;
        vec3 wn = normalize(qrot(q, ln));
        if (u_dispScale != 0.0) wp += wn * (textureLod(u_dispMap, a_uv, 0.0).r * u_dispScale);
        v_shadow = u_shadowVp * vec4(wp + wn * u_shadowNormalBias, 1.0);
        v_wp = wp; v_wn = wn; v_tint = tn; v_colv = a_col.rgb;
        gl_Position = u_vp * vec4(wp, 1.0);
        if (u_logDepthFC > 0.0) {
          v_lz = 1.0 + gl_Position.w;
          gl_Position.z = (log2(max(1e-6, v_lz)) * u_logDepthFC - 1.0) * gl_Position.w;
        } else v_lz = 0.0;
        vec2 envUV = vec2(atan(wn.z, wn.x) * 0.15915494 + 0.5, acos(clamp(wn.y, -1.0, 1.0)) * 0.31830989);
        vec3 lit = u_ambient + u_envOn * mix(u_envBot, u_envTop, wn.y * 0.5 + 0.5) + u_envMapOn * texture(u_envMap, envUV).rgb + u_ld[1].rgb * max(dot(wn, u_ld[0].xyz), 0.0);
        int cnt = int(u_ld[2].x);
        for (int i = 0; i < 4; i++) {
          if (i >= cnt) break;
          vec4 lp = u_ld[3 + 2 * i];
          vec4 lc = u_ld[4 + 2 * i];
          vec3 d = lp.xyz - wp;
          float dist = max(length(d), 0.0001);
          float att = clamp(1.0 - dist / lp.w, 0.0, 1.0);
          att *= att;
          lit += lc.rgb * lc.w * att * max(dot(wn, d / dist), 0.0);
        }
        vec3 L = normalize(u_ld[0].xyz);
        vec3 H = normalize(L + vec3(0.0, 0.0, -1.0));
        float spec = pow(max(dot(wn, H), 0.0), u_matA.w) * u_matB.x;
        vec3 col = tn * u_matA.rgb * lit + u_ld[1].rgb * vec3(spec);
        v_fog = clamp(1.0 - wp.z / u_fog, 0.0, 1.0);
        if (u_fogLin > 0.0) v_fog = clamp((u_fog - length(wp - u_camPos)) / max(u_fog - u_fogNear, 1e-3), 0.0, 1.0);   // v_fog = clear amount (1 near, 0 at far)
        v_col = col;
      }`;
    const fs = `#version 300 es
      precision mediump float;
      in vec3 v_col;
      in float v_fog;
      in vec4 v_shadow;
      uniform vec3 u_fogCol;
      uniform sampler2D u_shadowMap;
      uniform float u_shadowOn;
      uniform vec2 u_shadowTexel;
      uniform float u_shadowMode;   // 0 basic | 1 pcf | 2 pcfsoft | 3 vsm
      uniform float u_shadowBias;
      uniform float u_shadowRadius;
      uniform sampler2D u_aoMap; uniform sampler2D u_emisMap;
      uniform sampler2D u_nrmMap;
      uniform float u_nrmOn;    // 4.3b: normal-map path (FS lighting + derivative TBN)
      uniform highp vec4 u_ld[11]; uniform highp vec3 u_ambient; uniform highp vec4 u_matA; uniform highp vec4 u_matB;
      uniform highp vec4 u_pointPos[256]; uniform highp vec4 u_pointCol[256];   // G5 point lights (xyz pos, w range)
      uniform highp vec4 u_spotPos[2]; uniform highp vec4 u_spotDir[2];     // G5 spots (pos+w cosAngle; dir+w cosInner)
      uniform highp vec4 u_spotCol[2]; uniform highp vec4 u_spotAtt[2];     // (rgb+w intensity; range, decay, 0, 0)
      uniform highp vec2 u_lightCounts;
      uniform highp vec4 u_clipPlanes[4]; uniform highp float u_clipCount;   // G4 world-space clipping planes (n.xyz, d): discard if n.p + d < 0
      uniform highp vec3 u_probeSH[9]; uniform highp float u_probeOn;   // G5 LightProbe (SH L2, 9 vec3 coefficients)
      vec3 evalSH(vec3 n) {
        vec3 c = u_probeSH[0] * 0.282095;
        c += u_probeSH[1] * (0.488603 * n.y);
        c += u_probeSH[2] * (0.488603 * n.z);
        c += u_probeSH[3] * (0.488603 * n.x);
        c += u_probeSH[4] * (1.092548 * n.x * n.y);
        c += u_probeSH[5] * (1.092548 * n.y * n.z);
        c += u_probeSH[6] * (0.315392 * (3.0 * n.z * n.z - 1.0));
        c += u_probeSH[7] * (1.092548 * n.x * n.z);
        c += u_probeSH[8] * (0.546274 * (n.x * n.x - n.y * n.y));
        return max(c, vec3(0.0));
      }
      uniform highp vec3 u_envTop; uniform highp vec3 u_envBot; uniform highp float u_envOn;
      uniform highp sampler2D u_envMap; uniform highp float u_envMapOn;
      uniform highp samplerCube u_envCube; uniform highp float u_envCubeOn;   // G2 cube env (samplerCube, unit 14)
      in highp vec3 v_wp; in highp vec3 v_wn; in highp vec3 v_tint; in highp vec3 v_colv;
      in highp float v_lz; uniform highp float u_logDepthFC;
      vec3 litFS(vec3 wp, vec3 wn) {
        vec2 envUV = vec2(atan(wn.z, wn.x) * 0.15915494 + 0.5, acos(clamp(wn.y, -1.0, 1.0)) * 0.31830989);
        vec3 lit = u_ambient + u_envOn * mix(u_envBot, u_envTop, wn.y * 0.5 + 0.5) + u_envMapOn * texture(u_envMap, envUV).rgb + u_ld[1].rgb * max(dot(wn, u_ld[0].xyz), 0.0);
        int cnt = int(u_ld[2].x);
        for (int i = 0; i < 4; i++) {
          if (i >= cnt) break;
          vec4 lp = u_ld[3 + 2 * i];
          vec4 lc = u_ld[4 + 2 * i];
          vec3 d = lp.xyz - wp;
          float dist = max(length(d), 0.0001);
          float att = clamp(1.0 - dist / lp.w, 0.0, 1.0);
          att *= att;
          lit += lc.rgb * lc.w * att * max(dot(wn, d / dist), 0.0);
        }
        vec3 L = normalize(u_ld[0].xyz);
        vec3 H = normalize(L + vec3(0.0, 0.0, -1.0));
        float spec = pow(max(dot(wn, H), 0.0), u_matA.w) * u_matB.x;
        return v_tint * u_matA.rgb * lit + u_ld[1].rgb * vec3(spec);
      }
      uniform vec4 u_mapB;      // x aoOn | y metallic | z roughness | w emisOn
      uniform vec3 u_emis;      // emissive colour
      uniform int u_kind;       // G1: 0 phong | 1 basic | 2 lambert | 3 toon | 4 matcap | 5 normal | 6 depth | 7 standard | 8 physical
      uniform highp vec4 u_matC;   // x metalness | y roughness | z matcap int | w alphaTest
      uniform highp vec4 u_matD;   // x emissiveIntensity | y aoIntensity | z envIntensity | w vertexColours
      uniform vec4 u_mapOn;        // x bumpOn | y alphaMapOn | z -
      uniform highp vec3 u_camPos; // camera world position (PBR view vector)
      uniform sampler2D u_bumpMap; uniform sampler2D u_alphaMap; uniform sampler2D u_matcapMap;
      uniform sampler2D u_matEnvMap; uniform float u_matEnvOn;   // G1 per-material env (equirect, roughness-LOD prefilter-lite)
      uniform highp vec4 u_uvA;   // G2 texture transform: xy = (cos, sin) rotation | zw = offset
      uniform highp vec4 u_uvB;   // G2 texture transform: xy = repeat/scale
      uniform highp vec4 u_matE;   // G1 physical: x clearcoat | y clearcoatRoughness | z sheen | w -
      uniform sampler2D u_matMRMap;   // metallic-roughness map (G=roughness, B=metalness)
      vec3 lightDiffuse(vec3 wn) {
        vec2 envUV = vec2(atan(wn.z, wn.x) * 0.15915494 + 0.5, acos(clamp(wn.y, -1.0, 1.0)) * 0.31830989);
        vec3 lit = u_ambient + u_envOn * mix(u_envBot, u_envTop, wn.y * 0.5 + 0.5) + u_envMapOn * texture(u_envMap, envUV).rgb + u_ld[1].rgb * max(dot(wn, u_ld[0].xyz), 0.0);
        int cnt = int(u_ld[2].x);
        for (int i = 0; i < 4; i++) {
          if (i >= cnt) break;
          vec4 lp = u_ld[3 + 2 * i];
          vec4 lc = u_ld[4 + 2 * i];
          vec3 d = lp.xyz - v_wp;
          float dist = max(length(d), 0.0001);
          float att = clamp(1.0 - dist / lp.w, 0.0, 1.0);
          att *= att;
          lit += lc.rgb * lc.w * att * max(dot(wn, d / dist), 0.0);
        }
        return lit;
      }
      uniform float u_bumpScale;
      vec3 bumpNormal(vec3 N, vec2 uv) {
        float h = texture(u_bumpMap, uv).r;
        vec3 dpdx = dFdx(v_wp), dpdy = dFdy(v_wp);
        float dhx = dFdx(h), dhy = dFdy(h);
        vec3 R1 = cross(dpdy, N);
        vec3 R2 = cross(N, dpdx);
        float det = dot(dpdx, R1);
        vec3 grad = sign(det) * (dhx * R1 + dhy * R2);
        return normalize(abs(det) * N - u_bumpScale * grad);
      }
      uniform float u_tone; uniform float u_exposure;
      uniform float u_opacity;   // G4 alpha blending: material opacity (1.0 = opaque, default)
      uniform float u_toneMode;   // tone curve: 1 ACES | 2 Reinhard | 3 Cineon | 4 AgX(approx) | 5 Neutral | 6 linear
      uniform float u_fogExp2;    // FogExp2 density (0 = use linear fog)
      vec3 tmACES(vec3 x) { return (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14); }
      vec3 tmReinhard(vec3 x) { return x / (x + vec3(1.0)); }
      vec3 tmCineon(vec3 x) { x = max(x - 0.004, 0.0); return clamp((x * (6.2 * x + 0.5)) / (x * (6.2 * x + 1.7) + 0.06), 0.0, 1.0); }
      vec3 tmAgX(vec3 x) { x = max(x, vec3(1e-6)); vec3 v = clamp((log2(x) + 12.47393) / 16.0, 0.0, 1.0); v = v * v * (3.0 - 2.0 * v); return pow(v, vec3(2.2)); }
      vec3 tmNeutral(vec3 color) {
        const float startCompression = 0.8 - 0.04; const float desaturation = 0.15;
        float x = min(color.r, min(color.g, color.b));
        float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
        color -= offset;
        float peak = max(color.r, max(color.g, color.b));
        if (peak < startCompression) return color;
        float d = 1.0 - startCompression;
        float newPeak = 1.0 - d * d / (peak + d - startCompression);
        color *= newPeak / peak;
        float g = 1.0 - 1.0 / (desaturation * (peak - newPeak) + 1.0);
        return mix(color, vec3(newPeak), g);
      }
      uniform float u_outEnc;   // G2 colour management: 1 = encode linear -> sRGB at output (default 0)
      in vec2 v_uv;
      uniform sampler2D u_tex;      // material baseColor texture (unit 1); 1x1 white default
      out vec4 o;
      void main() {
        vec2 xuv = vec2(u_uvA.x * v_uv.x * u_uvB.x - u_uvA.y * v_uv.y * u_uvB.y + u_uvA.z,
                        u_uvA.y * v_uv.x * u_uvB.x + u_uvA.x * v_uv.y * u_uvB.y + u_uvA.w);
        for (int ci = 0; ci < 4; ci++) {
          if (float(ci) < u_clipCount && dot(v_wp, u_clipPlanes[ci].xyz) + u_clipPlanes[ci].w < 0.0) discard;
        }
        vec3 c;
        float alphaF = 1.0;
        if (u_kind == 0) {
          c = v_col;
          if (u_nrmOn > 0.5 || u_mapOn.x > 0.5) {
            vec3 N = normalize(v_wn);
            if (u_nrmOn > 0.5) {
              vec3 dpdx = dFdx(v_wp), dpdy = dFdy(v_wp);
              vec2 duvx = dFdx(v_uv), duvy = dFdy(v_uv);
              vec3 T = normalize(dpdx * duvy.y - dpdy * duvx.y);
              vec3 B = normalize(cross(N, T));
              vec3 nm = texture(u_nrmMap, xuv).xyz * 2.0 - 1.0;
              N = normalize(T * nm.x + B * nm.y + N * nm.z);
            }
            if (u_mapOn.x > 0.5) N = bumpNormal(N, xuv);
            c = litFS(v_wp, N);
          }
          c *= texture(u_tex, xuv).rgb;
          alphaF = texture(u_tex, xuv).a;
          if (u_mapB.x > 0.5) { float ao = texture(u_aoMap, xuv).r; c *= mix(1.0, ao, 0.8); }
          if (u_mapB.w > 0.5) { c += texture(u_emisMap, xuv).rgb * u_emis; }
          c *= mix(1.0, 0.8, u_mapB.y);
          if (u_matD.x > 0.0) c += u_emis * u_matD.x;
          if (u_matC.w > 0.0) {
            float alphaV = texture(u_tex, xuv).a;
            if (u_mapOn.y > 0.5) alphaV *= texture(u_alphaMap, xuv).r;
            if (alphaV < u_matC.w) discard;
          }
        } else {
          vec4 texS = texture(u_tex, xuv);
          float alphaV = texS.a;
          if (u_mapOn.y > 0.5) alphaV *= texture(u_alphaMap, xuv).r;
          if (u_matC.w > 0.0 && alphaV < u_matC.w) discard;
          alphaF = alphaV;
          vec3 N = normalize(v_wn);
          if (u_nrmOn > 0.5) {
            vec3 dpdx = dFdx(v_wp), dpdy = dFdy(v_wp);
            vec2 duvx = dFdx(v_uv), duvy = dFdy(v_uv);
            vec3 T = normalize(dpdx * duvy.y - dpdy * duvx.y);
            vec3 B = normalize(cross(N, T));
            vec3 nm = texture(u_nrmMap, xuv).xyz * 2.0 - 1.0;
            N = normalize(T * nm.x + B * nm.y + N * nm.z);
          }
          if (u_mapOn.x > 0.5) N = bumpNormal(N, xuv);
          vec3 emisC = vec3(0.0);
          if (u_mapB.w > 0.5) emisC = texture(u_emisMap, xuv).rgb * (u_matD.x > 0.0 ? u_emis * u_matD.x : vec3(1.0));
          else if (u_matD.x > 0.0) emisC = u_emis * u_matD.x;
          vec3 base = v_tint * u_matA.rgb * texS.rgb;
          if (u_kind == 1) {
            c = base + emisC;
          } else if (u_kind == 9) {
            c = vec3(clamp(length(u_camPos - v_wp) / 50.0, 0.0, 1.0));
          } else if (u_kind == 5) {
            c = N * 0.5 + 0.5;
          } else if (u_kind == 6) {
            c = vec3(gl_FragCoord.z);
          } else if (u_kind == 4) {
            c = texture(u_matcapMap, N.xy * 0.5 + 0.5).rgb;
          } else if (u_kind == 2) {
            c = base * lightDiffuse(N) + emisC;
          } else if (u_kind == 3) {
            vec3 L = normalize(u_ld[0].xyz);
            float ndl = max(dot(N, L), 0.0);
            float q = floor(ndl * 4.0 + 0.5) / 4.0;
            vec3 amb3 = u_ambient + u_envOn * mix(u_envBot, u_envTop, N.y * 0.5 + 0.5);
            float specT = step(0.92, ndl) * u_matB.x;
            c = base * (amb3 + u_ld[1].rgb * q) + u_ld[1].rgb * specT + emisC;
          } else if (u_kind == 7 || u_kind == 8) {
            float metal = clamp(u_matC.x, 0.0, 1.0);
            float rough = clamp(u_matC.y, 0.02, 1.0);
            if (u_mapOn.z > 0.5) { vec4 mrm = texture(u_matMRMap, xuv); rough = clamp(rough * mrm.g, 0.02, 1.0); metal = clamp(metal * mrm.b, 0.0, 1.0); }
            vec3 albedo = base;
            vec3 F0 = mix(vec3(0.04), albedo, metal);
            vec3 L = normalize(u_ld[0].xyz);
            vec3 V = normalize(u_camPos - v_wp);
            vec3 H = normalize(L + V);
            float ndl = max(dot(N, L), 0.0);
            float ndv = max(dot(N, V), 1e-4);
            float ndh = max(dot(N, H), 0.0);
            float vdh = max(dot(V, H), 0.0);
            float a = rough * rough, a2 = a * a;
            float dd = ndh * ndh * (a2 - 1.0) + 1.0;
            float D = a2 / (3.14159 * dd * dd);
            float k = (rough + 1.0) * (rough + 1.0) / 8.0;
            float G = (ndv / (ndv * (1.0 - k) + k)) * (ndl / (ndl * (1.0 - k) + k));
            vec3 F = F0 + (1.0 - F0) * pow(1.0 - vdh, 5.0);
            vec3 specP = (D * G * F) / (4.0 * ndv * ndl + 1e-4);
            vec3 kD = (1.0 - F) * (1.0 - metal);
            vec3 direct = (kD * albedo / 3.14159 + specP) * u_ld[1].rgb * ndl;
            // G5: point lights (physically-correct decay + range cutoff + GGX spec)
            for (int li = 0; li < 4; li++) {
              if (float(li) >= u_lightCounts.x) break;
              vec3 lp = u_pointPos[li].xyz; float rng = max(u_pointPos[li].w, 1e-3);
              vec3 Lv = lp - v_wp; float dl = max(length(Lv), 1e-4); vec3 Ld = Lv / dl;
              float ndl2 = max(dot(N, Ld), 0.0);
              float att = pow(clamp(1.0 - pow(dl / rng, 4.0), 0.0, 1.0), 2.0) / max(dl * dl, 0.01);
              vec3 lc = u_pointCol[li].rgb * u_pointCol[li].w * att;
              vec3 H2 = normalize(Ld + V);
              float ndh2 = max(dot(N, H2), 0.0), vdh2 = max(dot(V, H2), 0.0);
              float dd2 = ndh2 * ndh2 * (a2 - 1.0) + 1.0; float D2 = a2 / (3.14159 * dd2 * dd2);
              float G2 = (ndv / (ndv * (1.0 - k) + k)) * (ndl2 / (ndl2 * (1.0 - k) + k));
              vec3 F2 = F0 + (1.0 - F0) * pow(1.0 - vdh2, 5.0);
              vec3 spec2 = (D2 * G2 * F2) / (4.0 * ndv * ndl2 + 1e-4);
              direct += ((1.0 - F2) * (1.0 - metal) * albedo / 3.14159 + spec2) * lc * ndl2;
            }
            // G5: spot lights (cone + penumbra + range/decay)
            for (int si = 0; si < 2; si++) {
              if (float(si) >= u_lightCounts.y) break;
              vec3 lp = u_spotPos[si].xyz; float rng = max(u_spotAtt[si].x, 1e-3); float decay = max(u_spotAtt[si].y, 0.0);
              vec3 Lv = lp - v_wp; float dl = max(length(Lv), 1e-4); vec3 Ld = Lv / dl;
              float cone = dot(-Ld, normalize(u_spotDir[si].xyz));
              float spA = smoothstep(u_spotDir[si].w, u_spotPos[si].w, cone);
              if (spA > 0.0) {
                float ndl2 = max(dot(N, Ld), 0.0);
                float att = pow(clamp(1.0 - pow(dl / rng, 4.0), 0.0, 1.0), 2.0) / max(pow(dl, decay), 0.01);
                vec3 lc = u_spotCol[si].rgb * u_spotCol[si].w * att * spA;
                vec3 H2 = normalize(Ld + V);
                float ndh2 = max(dot(N, H2), 0.0), vdh2 = max(dot(V, H2), 0.0);
                float dd2 = ndh2 * ndh2 * (a2 - 1.0) + 1.0; float D2 = a2 / (3.14159 * dd2 * dd2);
                float G2 = (ndv / (ndv * (1.0 - k) + k)) * (ndl2 / (ndl2 * (1.0 - k) + k));
                vec3 F2 = F0 + (1.0 - F0) * pow(1.0 - vdh2, 5.0);
                vec3 spec2 = (D2 * G2 * F2) / (4.0 * ndv * ndl2 + 1e-4);
                direct += ((1.0 - F2) * (1.0 - metal) * albedo / 3.14159 + spec2) * lc * ndl2;
              }
            }
            vec2 euv = vec2(atan(N.z, N.x) * 0.15915494 + 0.5, acos(clamp(N.y, -1.0, 1.0)) * 0.31830989);
            vec3 envMapC = u_envMapOn * texture(u_envMap, euv).rgb;
            if (u_envCubeOn > 0.5) envMapC += textureLod(u_envCube, N, clamp(rough, 0.0, 1.0) * 5.0).rgb * 2.0;
            if (u_matEnvOn > 0.5) envMapC += textureLod(u_matEnvMap, euv, clamp(rough, 0.0, 1.0) * 5.0).rgb * 2.0;
            vec3 envC = u_ambient + u_envOn * mix(u_envBot, u_envTop, N.y * 0.5 + 0.5) + envMapC * (1.0 + u_matD.z);
            if (u_probeOn > 0.5) envC += evalSH(N);
            vec3 ambD = envC * albedo * (1.0 - metal) * 0.9;
            vec3 ambS = envC * F0 * (1.0 - rough * 0.6) * u_matD.z;
            c = direct + ambD + ambS + emisC;
            if (u_kind == 8) {
              float coat = clamp(u_matE.x, 0.0, 1.0);
              if (coat > 0.0) {
                float cr = clamp(u_matE.y, 0.02, 1.0);
                float ca = cr * cr, ca2 = ca * ca;
                float cdd = ndh * ndh * (ca2 - 1.0) + 1.0;
                float cD = ca2 / (3.14159 * cdd * cdd + 1e-4);
                float ck = (cr + 1.0) * (cr + 1.0) / 8.0;
                float cG = (ndv / (ndv * (1.0 - ck) + ck)) * (ndl / (ndl * (1.0 - ck) + ck));
                float cF = 0.04 + 0.96 * pow(1.0 - vdh, 5.0);
                float cSpec = cD * cG * cF / (4.0 * ndv * ndl + 1e-4);
                c = c * (1.0 - coat * 0.04) + coat * u_ld[1].rgb * cSpec * ndl + coat * envC * 0.04 * cr;
              }
              float sheen = clamp(u_matE.z, 0.0, 1.0);
              if (sheen > 0.0) {
                float fres = pow(1.0 - ndv, 3.0);
                c += sheen * fres * envC * 0.5 + sheen * u_ld[1].rgb * fres * ndl * 0.3;
              }
            }
          } else {
            c = base * lightDiffuse(N) + emisC;
          }
        }
        if (u_matD.w > 0.5) c *= v_colv;
        float sh = 1.0;
        if (u_shadowOn > 0.5) {
          vec3 sc = v_shadow.xyz * 0.5 + 0.5;
          if (sc.x > 0.0 && sc.x < 1.0 && sc.y > 0.0 && sc.y < 1.0 && sc.z < 1.0) {
            int sm = int(u_shadowMode + 0.5);
            if (sm == 3) {
              vec2 px = u_shadowTexel * u_shadowRadius;
              vec4 m = texture(u_shadowMap, sc.xy).rgba;
              m += texture(u_shadowMap, sc.xy + vec2(px.x, 0.0)).rgba;
              m += texture(u_shadowMap, sc.xy + vec2(0.0, px.y)).rgba;
              m += texture(u_shadowMap, sc.xy + px).rgba;
              float mu = m.r * 0.25, mu2 = m.g * 0.25;
              float var = max(mu2 - mu * mu, 1e-5);
              float dd = sc.z - u_shadowBias;
              sh = dd <= mu ? 1.0 : clamp(var / (var + (dd - mu) * (dd - mu)), 0.0, 1.0);
            } else {
              float d = sc.z - u_shadowBias;
              float sum = 0.0;
              if (sm == 0) {
                sum = step(d, texture(u_shadowMap, sc.xy).r);
              } else if (sm == 2) {
                vec2 px = u_shadowTexel * u_shadowRadius;
                for (int yy = -1; yy <= 1; yy++) for (int xx = -1; xx <= 1; xx++)
                  sum += step(d, texture(u_shadowMap, sc.xy + vec2(float(xx), float(yy)) * px).r);
                sum /= 9.0;
              } else {
                vec2 px = u_shadowTexel * u_shadowRadius;
                sum += step(d, texture(u_shadowMap, sc.xy).r);
                sum += step(d, texture(u_shadowMap, sc.xy + vec2(px.x, 0.0)).r);
                sum += step(d, texture(u_shadowMap, sc.xy + vec2(0.0, px.y)).r);
                sum += step(d, texture(u_shadowMap, sc.xy + px).r);
                sum *= 0.25;
              }
              sh = sum;
            }
          } else { sh = 1.0; }
        }
        if (u_kind == 0 || u_kind == 2 || u_kind == 3 || u_kind == 7 || u_kind == 8) c *= mix(0.5, 1.0, sh);
        float fogF = v_fog;
        if (u_fogExp2 > 0.0) { float fd = length(u_camPos - v_wp); fogF = clamp(1.0 - exp(-u_fogExp2 * u_fogExp2 * fd * fd), 0.0, 1.0); }
        c = mix(u_fogCol, c, fogF);
        if (u_tone > 0.5) {
          c *= u_exposure;
          int tm = int(u_toneMode + 0.5);
          if (tm == 2) c = tmReinhard(c);
          else if (tm == 3) c = tmCineon(c);
          else if (tm == 4) c = tmAgX(c);
          else if (tm == 5) c = tmNeutral(c);
          else if (tm == 6) { }
          else c = tmACES(c);
          c = pow(max(c, vec3(0.0)), vec3(1.0 / 2.2));
        }
        if (u_outEnc > 0.5) c = pow(max(c, 0.0), vec3(0.45454545));
        o = vec4(c, u_opacity < 0.999 ? clamp(u_opacity * alphaF, 0.0, 1.0) : 1.0);
      }`;
    const sh = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    this._vsSrc = vs; this._fsSrc = fs;
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, vs));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    this._baseProg = prog; this._logProg = null;
    this._initUniformLocs(prog);

    this.tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex);
    // immutable storage, no eager 25 MB upload: live slots arrive through the dirty-band path before first draw.
    // Starts at ONE layer (16384 slots, 0.8 MB) and grows on demand when slots beyond it are dirtied.
    this._statLayers = 1;
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA32F, 3, 16384, this._statLayers);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    // materials
    this.materials = [];
    const matCount = this.geo[ABI.G_MAT_COUNT] | 0;
    for (let m = 0; m < matCount; m++) {
      const o = ABI.G_MAT_TBL + m * ABI.MAT_HDR;
      this.materials.push({
        r: this.geo[o + ABI.MAT_R], g: this.geo[o + ABI.MAT_G], b: this.geo[o + ABI.MAT_B],
        specPow: this.geo[o + ABI.MAT_SPEC_POW], specInt: this.geo[o + ABI.MAT_SPEC_INT],
      });
    }

    // material textures: slot 0 is a 1x1 white fallback; glTF images fill 1..n
    const wt = gl.createTexture();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, wt);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    // Preserve already-uploaded textures across re-init (geo grow / _growGeo re-invokes initGL): resetting the
    // array wiped every earlier GLB's textures while _glbTexBase kept advancing -> white albedo for all but the last doc.
    if (!this.textures || this.textures.length === 0) this.textures = [wt]; else this.textures[0] = wt;

    // one VAO per mesh, built from the geo region (vertex = pos3 + nrm3 + uv2)
    this.meshes = [];
    this.glMem = { mesh: 0, tex: 4 };
    this._uc = { vp: new Float32Array(16).fill(NaN), ld: new Float32Array(ABI.LIGHTS_FLOATS).fill(NaN), fog: NaN, fogCol: null, amb: null, envOn: -1, envTop: null, envBot: null, envMapOn: -1, envMapSlot: -2, tone: -1, exp: -1, emis: -1, shOn: -1 };
    if (!this.prof) { this.prof = { k: 0, g: 0 }; this.profOn = false; }
    const meshCount = this.geo[ABI.G_MESH_COUNT] | 0;
    for (let m = 0; m < meshCount; m++) this._pushMeshVao(m);
    this.overlays = this.overlays || [];
    this.sprites = this.sprites || [];
    gl.useProgram(this.prog);
    // disabled skin attributes read the generic value: zero weights -> unskinned
    gl.vertexAttrib4f(5, 0, 0, 0, 0);
    gl.vertexAttrib4f(6, 0, 0, 0, 0);
    this._cmdVaos = [];
    this._lastMat = -1;
    this._invalidateDlist();
  }
}

// ── ECS host binding (ABI 25, P0.9) ─────────────────────────────────────────
// Allocates the four ECS regions (world/res/events/commands) + the extract packet buffer, calls
// wl_ecs_init and returns typed-array views + thin wrappers. Hosts read only the extract packet
// for rendering; ECS internals stay in wasm memory. Mirrors kernel/ecs constants:
//   world = 8 + cap*(3 + SUM_COMP_STRIDE(63) + COMP_COUNT(12)), res = 8 + SUM_RES_STRIDE(12),
//   events = 8 + sum over event ids of (2 + 2*EVT_CAP(1024)*stride), commands = 8 + CMD_CAP(65536)*5.
export function ecsInit(w, cap = 4096) {
  const e = w.e;
  if (!e || typeof e.wl_ecs_init !== 'function') throw new Error('kernel has no ECS exports (need ABI 25+ wl.wasm)');
  const capI = cap | 0, capF = capI;
  const SUM_COMP_STRIDE = 64, COMP_COUNT = 13, EVT_CAP = 1024, CMD_CAP = 65536;
  // ABI 26: VAL + HAS + TICK columns (3 + sumStride + 2*COMP_COUNT per slot)
  const worldFloats = 8 + capI * (3 + SUM_COMP_STRIDE + 2 * COMP_COUNT);
  const resFloats = 8 + 64;
  const evtFloats = 8 + (2 + 2 * EVT_CAP * 6) + (2 + 2 * EVT_CAP * 2);
  const cmdFloats = 8 + CMD_CAP * 5;
  const outFloats = 8 + capI * 12;
  const alloc = (n) => { const p = e.blood_alloc(n * 4, 16) >>> 0; if (!p) throw new Error('blood_alloc failed (ECS ' + n + ' floats)'); return p; };
  const wp = alloc(worldFloats), rp = alloc(resFloats), ep = alloc(evtFloats), qp = alloc(cmdFloats), op = alloc(outFloats);
  if (typeof w.refreshViews === 'function') w.refreshViews();
  e.wl_ecs_init(wp, worldFloats, capF, rp, resFloats, ep, evtFloats, qp, cmdFloats);
  const buf = () => e.memory.buffer;
  const ecs = {
    cap: capI, ptrs: { wp, rp, ep, qp, op }, lens: { worldFloats, resFloats, evtFloats, cmdFloats, outFloats },
    world: new Float32Array(buf(), wp, worldFloats),
    res: new Float32Array(buf(), rp, resFloats),
    ev: new Float32Array(buf(), ep, evtFloats),
    q: new Float32Array(buf(), qp, cmdFloats),
    out: new Float32Array(buf(), op, outFloats),
    spawn(prefab = 0) { return e.wl_world_spawn_bundle(wp, worldFloats, capF, prefab); },
    despawn(h) { return e.wl_world_despawn(wp, worldFloats, capF, h); },
    add(h, comp) { return e.wl_world_add(wp, worldFloats, capF, h, comp); },
    set(h, comp, off, v) { return e.wl_world_set(wp, worldFloats, capF, h, comp, off, v); },
    get(h, comp, off) { return e.wl_world_get(wp, worldFloats, capF, h, comp, off); },
    tick(h, comp) { return e.wl_world_tick(wp, worldFloats, capF, h, comp); },
    getState() { return e.wl_state_get(rp, resFloats); },
    setState(s) { return e.wl_state_set(rp, resFloats, ep, evtFloats, s); },
    alive() { return e.wl_world_alive_count(wp, worldFloats); },
    // ABI 31: whole-world snapshot/restore (columns, ticks, generations, free list)
    snapshot() {
      const s = new Float32Array(worldFloats);
      const p = e.blood_alloc(worldFloats * 4, 16) >>> 0;
      w.refreshViews();
      const ok = e.wl_world_snapshot(wp, worldFloats, capF, p, worldFloats);
      if (ok) s.set(new Float32Array(buffer, p, worldFloats));
      e.blood_free(p);
      return ok ? s : null;
    },
    restore(snap) {
      if (!snap || snap.length !== worldFloats) return false;
      const p = e.blood_alloc(worldFloats * 4, 16) >>> 0;
      w.refreshViews();
      new Float32Array(buffer, p, worldFloats).set(snap);
      const ok = e.wl_world_restore(wp, worldFloats, capF, p, worldFloats);
      e.blood_free(p);
      refreshViews();
      return ok !== 0;
    },
    run(dt) { return e.wl_schedule_run(wp, worldFloats, capF, rp, resFloats, ep, evtFloats, qp, cmdFloats, dt); },
    extract() { const n = e.wl_extract(wp, worldFloats, capF, op, outFloats); const o = ecs.out; return { n, count: o[2] | 0, rec: o.subarray(8, n), phases: { opaque: o[3] | 0, transparent: o[4] | 0, overlay: o[5] | 0 } }; },
  };
  w.ecs = ecs;
  return ecs;
}

// P2.1 host phase consumption: mirror RenderExtract v3 records into host draws in phase order
// (kernel groups records opaque → transparent → overlay and reports counts in ex.phases).
// `ids` is a caller-owned array reused across frames; pass phase = 'opaque'|'transparent'|'overlay'
// to draw only that pass. Returns the extract object.
export function mirrorExtract(w, ex, ids, phase) {
  const rec = ex.rec, p = ex.phases;
  const order = phase ? [phase] : ['opaque', 'transparent', 'overlay'];
  let base = 0;
  for (const ph of ['opaque', 'transparent', 'overlay']) {
    const cnt = p[ph] | 0;
    if (!phase || phase === ph) {
      for (let k = 0; k < cnt; k++) {
        const i = base + k, o = i * 12;
        const mesh = rec[o] | 0, x = rec[o + 2], y = rec[o + 3], z = rec[o + 4];
        let id = ids[i];
        if (id === undefined) { id = w.spawn(mesh, x, y, z, 1); ids[i] = id; }
        w.setPos(id, x, y, z);
        w.setQuat(id, rec[o + 5], rec[o + 6], rec[o + 7], rec[o + 8]);
        w.setScale(id, rec[o + 9], rec[o + 10], rec[o + 11]);
      }
    }
    base += cnt;
  }
  return ex;
}
