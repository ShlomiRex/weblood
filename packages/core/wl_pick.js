// weblood G10 — picking: Raycaster (Möller–Trumbore triangle tests, entity transforms, lines, points, sprites)
// plus camera-ray construction shared with w.pick().

export const V = {
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  // quaternion rotate vector
  qrot: (q, v) => {
    const qx = q[0], qy = q[1], qz = q[2], qw = q[3];
    const ix = qw * v[0] + qy * v[2] - qz * v[1], iy = qw * v[1] + qz * v[0] - qx * v[2];
    const iz = qw * v[2] + qx * v[1] - qy * v[0], iw = -qx * v[0] - qy * v[1] - qz * v[2];
    return [ix * qw + iw * -qx + iy * -qz - iz * -qy, iy * qw + iw * -qy + iz * -qx - ix * -qz, iz * qw + iw * -qz + ix * -qy - iy * -qx];
  },
  // inverse-quaternion rotation (conjugate)
  qrotInv: (q, v) => V.qrot([-q[0], -q[1], -q[2], q[3]], v),
};

/** Möller–Trumbore ray/triangle (two-sided). Returns t (>0) or -1. */
export function rayTriangle(o, d, a, b, c) {
  const e1x = b[0] - a[0], e1y = b[1] - a[1], e1z = b[2] - a[2];
  const e2x = c[0] - a[0], e2y = c[1] - a[1], e2z = c[2] - a[2];
  const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x;
  const det = e1x * px + e1y * py + e1z * pz;
  if (Math.abs(det) < 1e-12) return -1;
  const inv = 1 / det;
  const tx = o[0] - a[0], ty = o[1] - a[1], tz = o[2] - a[2];
  const u = (tx * px + ty * py + tz * pz) * inv;
  if (u < 0 || u > 1) return -1;
  const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
  const v = (d[0] * qx + d[1] * qy + d[2] * qz) * inv;
  if (v < 0 || u + v > 1) return -1;
  const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
  return t > 1e-6 ? t : -1;
}

/** Extract (and cache) a mesh's triangles from the kernel geometry arena through the host. */
export function meshTriangles(w, meshIx) {
  const g = w.geo, A = w.ABI;
  const ho = A.G_MESH_TBL + meshIx * A.MESH_HDR;
  const voff = g[ho + A.MESH_VOFF] | 0, vcount = g[ho + A.MESH_VCOUNT] | 0;
  const ioff = g[ho + A.MESH_IOFF] | 0, icount = g[ho + A.MESH_ICOUNT] | 0;
  w._triCache = w._triCache || {};
  const sig = voff + ':' + vcount + ':' + ioff + ':' + icount;
  let c = w._triCache[meshIx];
  if (c && c.sig === sig) return c;
  const pos = new Float32Array(vcount * 3);
  for (let i = 0; i < vcount; i++) { const s = voff + i * 8; pos[i * 3] = g[s]; pos[i * 3 + 1] = g[s + 1]; pos[i * 3 + 2] = g[s + 2]; }
  const idx = new Uint32Array(icount);
  const words = new Uint32Array(w.e.memory.buffer, w.gp + ioff * 4, Math.ceil(icount / 2));
  for (let k = 0; k < icount; k++) idx[k] = (k & 1) ? (words[k >> 1] >>> 16) : (words[k >> 1] & 0xffff);
  c = { sig, pos, idx };
  w._triCache[meshIx] = c;
  return c;
}

export class Raycaster {
  constructor(w) {
    this.w = w;
    this.origin = [0, 0, 0];
    this.dir = [0, 0, -1];
    this.near = 0;
    this.far = Infinity;
    this.layers = 0xffffffff;
    this.threshold = 0.05;   // lines/points pick radius (world units)
  }
  /** Build the ray from canvas pixel (px,py — origin top-left) like the host `pick`. */
  setFromCameraPx(px, py) {
    const w = this.w, v = w.view, A = w.ABI;
    const W = w.canvas.width, H = w.canvas.height;
    const nx = (px / W) * 2 - 1, ny = 1 - (py / H) * 2;
    this.setFromNdc(nx, ny);
    return this;
  }
  setFromNdc(nx, ny) {
    const w = this.w, v = w.view, A = w.ABI;
    const e = [v[A.V_EYE], v[A.V_EYE + 1], v[A.V_EYE + 2]];
    const f = V.norm([v[A.V_TARGET] - e[0], v[A.V_TARGET + 1] - e[1], v[A.V_TARGET + 2] - e[2]]);
    const up = [v[A.V_UP], v[A.V_UP + 1], v[A.V_UP + 2]];
    const r = V.norm(V.cross(f, up));
    const u2 = V.cross(r, f);
    const tanH = Math.tan((v[A.V_FOV] || 0.8) * 0.5), asp = v[A.V_ASPECT] || (w.canvas.width / w.canvas.height);
    const d = V.norm([
      f[0] + r[0] * nx * tanH * asp + u2[0] * ny * tanH,
      f[1] + r[1] * nx * tanH * asp + u2[1] * ny * tanH,
      f[2] + r[2] * nx * tanH * asp + u2[2] * ny * tanH,
    ]);
    this.origin = e; this.dir = d;
    return this;
  }
  set(origin, dir) { this.origin = origin.slice(); this.dir = V.norm(dir); return this; }
  setLayers(mask) { this.layers = mask >>> 0; return this; }
  setNearFar(near, far) { this.near = near; this.far = far; return this; }

  _localRay(pos, quat, scale) {
    const q = quat || [0, 0, 0, 1], s = scale === undefined ? [1, 1, 1] : (Array.isArray(scale) ? scale : [scale, scale, scale]);
    const invS = [1 / (s[0] || 1), 1 / (s[1] || 1), 1 / (s[2] || 1)];
    let o = V.sub(this.origin, pos || [0, 0, 0]);
    o = V.qrotInv(q, o); o = [o[0] * invS[0], o[1] * invS[1], o[2] * invS[2]];
    let d = V.qrotInv(q, this.dir); d = V.norm([d[0] * invS[0], d[1] * invS[1], d[2] * invS[2]]);
    return { o, d };
  }
  /** Raycast one object: { mesh, pos?, quat?, scale?, visible?, layers?, kind?: 'mesh'|'lines'|'points'|'sprite', positions?, radius?, size? }. */
  intersectObject(obj, out = []) {
    if (!obj || obj.visible === false) return out;
    const l = obj.layers === undefined ? 0xffffffff : (obj.layers >>> 0);
    if ((l & this.layers) === 0) return out;
    const w = this.w;
    if (obj.kind === 'sprite') {
      const pos = obj.pos || [0, 0, 0], r = obj.size !== undefined ? obj.size / 2 : 0.5;
      const oc = V.sub(pos, this.origin);
      const tca = V.dot(oc, this.dir);
      const d2 = V.dot(oc, oc) - tca * tca;
      if (d2 <= r * r) {
        const th = Math.sqrt(r * r - d2);
        const t = tca - th;
        if (t >= this.near && t <= this.far) out.push(this._hit(obj, t, 'sprite'));
      }
      return out;
    }
    const pos = obj.pos || [0, 0, 0], quat = obj.quat || [0, 0, 0, 1], scale = obj.scale === undefined ? 1 : obj.scale;
    const sc = Array.isArray(scale) ? Math.max(scale[0], scale[1], scale[2]) : scale;
    if (obj.kind === 'points') {
      const pts = obj.positions || [];
      const thr = (obj.threshold !== undefined ? obj.threshold : this.threshold) * sc;
      for (let i = 0; i < pts.length; i += 3) {
        const local = [pts[i] * (Array.isArray(scale) ? scale[0] : scale), pts[i + 1] * (Array.isArray(scale) ? scale[1] : scale), pts[i + 2] * (Array.isArray(scale) ? scale[2] : scale)];
        const wp = V.qrot(quat, local).map((v, k) => v + pos[k]);
        const oc = V.sub(wp, this.origin); const t = V.dot(oc, this.dir);
        if (t < this.near || t > this.far) continue;
        const d2 = V.dot(oc, oc) - t * t;
        if (d2 <= thr * thr) out.push(this._hit(obj, t, 'point', i / 3));
      }
      return out;
    }
    if (obj.kind === 'lines') {
      const pts = obj.positions || [], thr = obj.threshold !== undefined ? obj.threshold : this.threshold;
      for (let i = 0; i + 5 < pts.length; i += 6) {
        const a = V.qrot(quat, [pts[i] * (Array.isArray(scale) ? scale[0] : scale), pts[i + 1] * (Array.isArray(scale) ? scale[1] : scale), pts[i + 2] * (Array.isArray(scale) ? scale[2] : scale)]).map((v, k) => v + pos[k]);
        const b = V.qrot(quat, [pts[i + 3] * (Array.isArray(scale) ? scale[0] : scale), pts[i + 4] * (Array.isArray(scale) ? scale[1] : scale), pts[i + 5] * (Array.isArray(scale) ? scale[2] : scale)]).map((v, k) => v + pos[k]);
        const t = raySegment(this.origin, this.dir, a, b, thr);
        if (t >= this.near && t <= this.far) out.push(this._hit(obj, t, 'line', i / 6));
      }
      return out;
    }
    // mesh: triangle-accurate in object space (per instance when `positions` given: xyz triples of instance translations)
    const tri = meshTriangles(w, obj.mesh | 0);
    const { o, d } = this._localRay(pos, quat, scale);
    const inst = obj.positions || null;
    const nInst = inst ? (inst.length / 3) | 0 : 1;
    const posA = tri.pos, idx = tri.idx;
    // local-space ray for each instance (subtract instance offset in world space first)
    for (let k = 0; k < nInst; k++) {
      let lo = o, ld = d;
      if (inst) {
        const off = [inst[k * 3], inst[k * 3 + 1], inst[k * 3 + 2]];
        const inv = V.qrotInv(quat, off); const s = Array.isArray(scale) ? scale : [scale, scale, scale];
        lo = [o[0] - inv[0] / (s[0] || 1), o[1] - inv[1] / (s[1] || 1), o[2] - inv[2] / (s[2] || 1)];
      }
      for (let i = 0; i + 2 < idx.length; i += 3) {
        const ia = idx[i] * 3, ib = idx[i + 1] * 3, ic = idx[i + 2] * 3;
        const t = rayTriangle(lo, ld, [posA[ia], posA[ia + 1], posA[ia + 2]], [posA[ib], posA[ib + 1], posA[ib + 2]], [posA[ic], posA[ic + 1], posA[ic + 2]]);
        if (t < 0) continue;
        const tt = t * sc;
        if (tt < this.near || tt > this.far) continue;
        out.push(this._hit(obj, tt, 'mesh', i / 3, inst ? k : -1));
      }
    }
    return out;
  }
  _hit(obj, t, kind, face = -1, instance = -1) {
    const p = [this.origin[0] + this.dir[0] * t, this.origin[1] + this.dir[1] * t, this.origin[2] + this.dir[2] * t];
    return { object: obj, kind, distance: t, point: p, faceIndex: face, instance, id: obj.id, mesh: obj.mesh };
  }
  intersectObjects(list, recursive = false, out = []) {
    for (const o of (list || [])) {
      if (!o) continue;
      this.intersectObject(o, out);
      if (recursive && o.children) this.intersectObjects(o.children, true, out);
    }
    out.sort((a, b) => a.distance - b.distance);
    return out;
  }
  /** Raycast all alive kernel entities (state entity records): triangle-accurate mesh hit per entity. */
  intersectEntities(opts = {}) {
    const w = this.w, st = w.state, A = w.ABI, geo = w.geo;
    const out = [];
    const maxDist = opts.maxDist !== undefined ? opts.maxDist : this.far;
    const lay = this.layers;
    for (let s = 0; s < A.ENT_CAP; s++) {
      if (st[A.ENT_FLAGS + s] < 0.5) continue;
      const b = A.ENT_DATA + s * A.ENT_STRIDE;
      const mesh = st[b + A.E_MESH] | 0;
      if (!(mesh >= 0)) continue;
      if (opts.layers !== undefined && ((opts.layers >>> 0) & lay) === 0) continue;
      const ho = A.G_MESH_TBL + mesh * A.MESH_HDR;
      const rad = geo[ho + A.MESH_RADIUS];
      const pos = [st[b], st[b + 1], st[b + 2]];
      const sb = A.STATIC_BASE + s * A.STATIC_STRIDE;   // static region: quat 0..3, scale 4..6
      const quat = [st[sb], st[sb + 1], st[sb + 2], st[sb + 3]];
      const scale = [st[sb + 4], st[sb + 5], st[sb + 6]];
      const sc = Math.max(scale[0], scale[1], scale[2]);
      // bounding sphere reject
      const oc = V.sub(pos, this.origin);
      const tca = V.dot(oc, this.dir);
      const r = rad * sc;
      if (tca < -r) continue;
      const d2 = V.dot(oc, oc) - tca * tca;
      if (rad > 0 && d2 > r * r) continue;
      const obj = { id: s + 1, mesh, pos, quat, scale };
      const hits = this.intersectObject(obj);
      for (const h of hits) if (h.distance <= maxDist) out.push(h);
    }
    out.sort((a, b2) => a.distance - b2.distance);
    return out;
  }
}

/** Closest distance between a ray and a segment [a,b] (within threshold); returns ray t or -1. */
export function raySegment(o, d, a, b, thr) {
  const u = V.sub(b, a), v = V.sub(o, a);
  const A = V.dot(u, u), B = V.dot(u, d), C = V.dot(d, d), D = V.dot(u, v), E = V.dot(d, v);
  const den = A * C - B * B;
  let s = den > 1e-12 ? (C * D - B * E) / den : 0;
  s = Math.max(0, Math.min(1, s));
  const p = [a[0] + u[0] * s, a[1] + u[1] * s, a[2] + u[2] * s];
  const t = V.dot(V.sub(p, o), d);
  if (t < 0) return -1;
  const c = [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
  const dist = V.len(V.sub(c, p));
  return dist <= thr ? t : -1;
}
