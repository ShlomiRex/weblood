// weblood host shell — engine host.
//
// Loads the kernel wasm, owns the four ABI memory regions, renders the
// draw-list with WebGL2 GPU instancing (projection happens on the GPU), and
// feeds keyboard/pointer state into the input region. ~250 lines.
//
// The numbers below mirror kernel/scene/caps.blood (ABI v1) — keep all three
// in sync (here, caps.blood, docs/ABI.md) and bump wl_version on any change.
export const ABI = {
  STATE_FLOATS: 180256, INPUT_FLOATS: 16, VIEW_FLOATS: 32, DRAWLIST_FLOATS: 131600,
  // state header (absolute f32 offsets)
  H_DIST: 0, H_SPEED: 1, H_PLAYER_X: 2, H_TARGET_LANE: 3, H_SPAWN_INDEX: 4,
  H_ALIVE: 5, H_FRAME: 6, H_ACC: 7, H_CAP: 8, H_SEED: 9, H_PREV_KEYS: 10,
  H_ACTIVE: 11, H_VISIBLE: 12, H_PLAYER_H: 13,
  // draw-list
  D_CMD_COUNT: 0, D_INST_COUNT: 1, D_CMDS: 16, D_INST: 528, INST_STRIDE: 16,
  // view (input part)
  V_EYE: 0, V_TARGET: 3, V_UP: 6, V_FOV: 9, V_ASPECT: 10, V_NEAR: 11, V_FAR: 12,
  V_TIME: 13, V_FRAME: 14, V_VP: 16,
  // input
  I_KEYS: 0,
  KEY_LEFT: 1, KEY_RIGHT: 2, KEY_RESTART: 4, KEY_ESC: 8, KEY_UP: 16, KEY_DOWN: 32,
};

export class Weblood {
  /** Load the kernel wasm and bind it to a canvas (WebGL2). */
  static async load(canvas, opts = {}) {
    const res = await fetch(opts.wasmUrl || new URL('./wl.wasm', import.meta.url), { cache: 'no-store' });
    const { instance } = await WebAssembly.instantiate(await res.arrayBuffer());
    const w = new Weblood();
    w.e = instance.exports;
    if (w.e.__wasm_call_ctors) w.e.__wasm_call_ctors();
    w.abi = w.e.wl_version();
    w.sp = w.e.blood_alloc(ABI.STATE_FLOATS * 4, 16) >>> 0;
    w.ip = w.e.blood_alloc(ABI.INPUT_FLOATS * 4, 16) >>> 0;
    w.vp = w.e.blood_alloc(ABI.VIEW_FLOATS * 4, 16) >>> 0;
    w.dp = w.e.blood_alloc(ABI.DRAWLIST_FLOATS * 4, 16) >>> 0;
    if (!w.sp || !w.ip || !w.vp || !w.dp) throw new Error('blood_alloc failed');
    const buf = w.e.memory.buffer;
    w.state = new Float32Array(buf, w.sp, ABI.STATE_FLOATS);
    w.input = new Float32Array(buf, w.ip, ABI.INPUT_FLOATS);
    w.view = new Float32Array(buf, w.vp, ABI.VIEW_FLOATS);
    w.dl = new Float32Array(buf, w.dp, ABI.DRAWLIST_FLOATS);
    w.input.fill(0);
    w.view.fill(0);
    w.keys = 0;
    w.setCamera([0, 1.0, -4.0], [0, 0.3, 10.0], [0, 1, 0], 1.0472, 0.3, 60.0);
    w.initGL(canvas, opts);
    w.reset(opts.seed ?? 1);
    return w;
  }

  setCamera(eye, target, up, fov, near, far) {
    const v = this.view;
    v[ABI.V_EYE] = eye[0]; v[ABI.V_EYE + 1] = eye[1]; v[ABI.V_EYE + 2] = eye[2];
    v[ABI.V_TARGET] = target[0]; v[ABI.V_TARGET + 1] = target[1]; v[ABI.V_TARGET + 2] = target[2];
    v[ABI.V_UP] = up[0]; v[ABI.V_UP + 1] = up[1]; v[ABI.V_UP + 2] = up[2];
    v[ABI.V_FOV] = fov; v[ABI.V_NEAR] = near; v[ABI.V_FAR] = far;
    if (!v[ABI.V_ASPECT]) v[ABI.V_ASPECT] = 1.5;
  }

  resize(wpx, hpx) {
    this.gl.viewport(0, 0, wpx, hpx);
    this.view[ABI.V_ASPECT] = wpx / hpx;
  }

  /** Fresh world (also reachable with the restart key bit). */
  reset(seed = 1) { this.e.wl_reset(this.sp, ABI.STATE_FLOATS, seed); }

  /** Level-triggered key state; the kernel does edge detection itself. */
  setKey(bit, down) { if (down) this.keys |= bit; else this.keys &= ~bit; }

  /** One host frame: writes the key mask, runs fixed 60 Hz sub-steps. */
  step(dtSeconds) {
    this.input[ABI.I_KEYS] = this.keys;
    return this.e.wl_step(this.sp, ABI.STATE_FLOATS, this.ip, ABI.INPUT_FLOATS, dtSeconds);
  }

  /** Cull + emit in the kernel, then upload + one instanced draw call. */
  render() {
    const n = this.e.wl_render(this.sp, ABI.STATE_FLOATS, this.vp, ABI.VIEW_FLOATS, this.dp, ABI.DRAWLIST_FLOATS);
    const gl = this.gl;
    gl.clearColor(0.043, 0.047, 0.063, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (n > 0) {
      gl.uniformMatrix4fv(this.uVp, false, this.view.subarray(ABI.V_VP, ABI.V_VP + 16));
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.dl.subarray(ABI.D_INST, ABI.D_INST + n * ABI.INST_STRIDE));
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, n);
    }
    return n;
  }

  initGL(canvas, opts = {}) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false });
    if (!gl) throw new Error('webgl2 unavailable');
    this.gl = gl;
    const vs = `#version 300 es
      layout(location=0) in vec3 a_pos;
      layout(location=1) in vec3 a_nrm;
      layout(location=2) in vec3 a_ipos;
      layout(location=3) in vec4 a_iquat;
      layout(location=4) in vec3 a_iscale;
      layout(location=5) in vec4 a_itint;
      uniform mat4 u_vp;
      out vec3 v_col;
      vec3 qrot(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
      void main() {
        vec3 wp = qrot(a_iquat, a_pos * a_iscale) + a_ipos;
        vec3 wn = qrot(a_iquat, a_nrm);
        gl_Position = u_vp * vec4(wp, 1.0);
        vec3 lightDir = normalize(vec3(0.3, 0.8, -0.5));
        float ndl = max(dot(wn, lightDir), 0.0);
        float fog = clamp(1.0 - wp.z / 46.0, 0.12, 1.0);
        v_col = a_itint.rgb * (0.35 + 0.65 * ndl) * fog;
      }`;
    const fs = `#version 300 es
      precision mediump float;
      in vec3 v_col;
      out vec4 o;
      void main() { o = vec4(v_col, 1.0); }`;
    const sh = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, vs));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    this.uVp = gl.getUniformLocation(prog, 'u_vp');
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    // static unit cube: 36 vertices of (pos3, normal3)
    const P = [[-0.5,-0.5,-0.5],[0.5,-0.5,-0.5],[0.5,0.5,-0.5],[-0.5,0.5,-0.5],
               [-0.5,-0.5,0.5],[0.5,-0.5,0.5],[0.5,0.5,0.5],[-0.5,0.5,0.5]];
    const quads = [
      [4,5,6,7, 0,0,-1], [1,0,3,2, 0,0,1], [0,4,7,3, -1,0,0],
      [5,1,2,6, 1,0,0], [4,5,1,0, 0,1,0], [2,3,7,6, 0,-1,0],
    ];
    const verts = [];
    for (const [a,b,c,d,nx,ny,nz] of quads)
      for (const i of [a,b,c,a,c,d]) verts.push(...P[i], nx, ny, nz);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    // instance stream: straight out of the draw-list region (16 floats each)
    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ARRAY_BUFFER, ABI.DRAWLIST_FLOATS * 4, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 64, 0);  gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 64, 12); gl.vertexAttribDivisor(3, 1);
    gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 3, gl.FLOAT, false, 64, 28); gl.vertexAttribDivisor(4, 1);
    gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 4, gl.FLOAT, false, 64, 40); gl.vertexAttribDivisor(5, 1);
    gl.vertexAttribDivisor(0, 0); gl.vertexAttribDivisor(1, 0);
  }
}
