// weblood G3 — runtime geometry builders (BufferGeometry-equivalent).
// Every builder returns { positions, normals, uvs, indices } as typed arrays.
// Host.addGeometry(geo, opts) registers it into the kernel geo arena and returns a mesh id.

function plain(n, fill = 0) { const a = new Float32Array(n); if (fill) a.fill(fill); return a; }

export function computeVertexNormals(g) {
  const p = g.positions, n = g.normals || (g.normals = plain(p.length));
  n.fill(0);
  const idx = g.indices;
  const tri = idx ? idx.length : p.length / 3;
  const at = (i) => idx ? idx[i] : i;
  for (let i = 0; i < tri; i += 3) {
    const a = at(i) * 3, b = at(i + 1) * 3, c = at(i + 2) * 3;
    const ax = p[a], ay = p[a + 1], az = p[a + 2];
    const bx = p[b], by = p[b + 1], bz = p[b + 2];
    const cx = p[c], cy = p[c + 1], cz = p[c + 2];
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
    n[a] += nx; n[a + 1] += ny; n[a + 2] += nz;
    n[b] += nx; n[b + 1] += ny; n[b + 2] += nz;
    n[c] += nx; n[c + 1] += ny; n[c + 2] += nz;
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
    n[i] /= l; n[i + 1] /= l; n[i + 2] /= l;
  }
  return g;
}

/** Non-indexed copy of a geometry (indices expanded to flat triangles). */
export function toNonIndexed(g) {
  if (!g.indices) return { positions: g.positions.slice(), normals: g.normals ? g.normals.slice() : undefined, uvs: g.uvs ? g.uvs.slice() : undefined, indices: null };
  const n = g.indices.length;
  const p = new Float32Array(n * 3), nr = g.normals ? new Float32Array(n * 3) : undefined, uv = g.uvs ? new Float32Array(n * 2) : undefined;
  for (let i = 0; i < n; i++) {
    const s = g.indices[i] * 3, d = i * 3;
    p[d] = g.positions[s]; p[d + 1] = g.positions[s + 1]; p[d + 2] = g.positions[s + 2];
    if (nr) { nr[d] = g.normals[s]; nr[d + 1] = g.normals[s + 1]; nr[d + 2] = g.normals[s + 2]; }
    if (uv) { uv[i * 2] = g.uvs[g.indices[i] * 2]; uv[i * 2 + 1] = g.uvs[g.indices[i] * 2 + 1]; }
  }
  return { positions: p, normals: nr, uvs: uv, indices: null };
}

/** Merge an array of geometries (same attribute set) into one indexed geometry. */
export function merge(geos) {
  let vc = 0, ic = 0;
  for (const g of geos) { vc += g.positions.length / 3; ic += (g.indices ? g.indices.length : g.positions.length / 3); }
  const p = new Float32Array(vc * 3), nr = new Float32Array(vc * 3), uv = new Float32Array(vc * 2), idx = new Uint32Array(ic);
  let vo = 0, io = 0;
  for (const g of geos) {
    const gv = g.positions.length / 3;
    p.set(g.positions, vo * 3);
    if (g.normals) nr.set(g.normals, vo * 3); else for (let i = 0; i < gv; i++) { nr[(vo + i) * 3 + 1] = 1; }
    if (g.uvs) uv.set(g.uvs, vo * 2);
    if (g.indices) for (let i = 0; i < g.indices.length; i++) idx[io++] = g.indices[i] + vo;
    else for (let i = 0; i < gv; i++) idx[io++] = vo + i;
    vo += gv;
  }
  return { positions: p, normals: nr, uvs: uv, indices: idx };
}

/** Plane (XY, facing +Z). */
export function plane(w = 1, h = 1, ws = 1, hs = 1) {
  const p = [], n = [], uv = [], idx = [];
  for (let iy = 0; iy <= hs; iy++) for (let ix = 0; ix <= ws; ix++) {
    const u = ix / ws, v = iy / hs;
    p.push((u - 0.5) * w, (0.5 - v) * h, 0); n.push(0, 0, 1); uv.push(u, 1 - v);
  }
  for (let iy = 0; iy < hs; iy++) for (let ix = 0; ix < ws; ix++) {
    const a = iy * (ws + 1) + ix, b = a + 1, c = a + ws + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  return { positions: new Float32Array(p), normals: new Float32Array(n), uvs: new Float32Array(uv), indices: new Uint32Array(idx) };
}

/** Box with per-face normals/UVs. */
export function box(w = 1, h = 1, d = 1, ws = 1, hs = 1, ds = 1) {
  const hw = w / 2, hh = h / 2, hd = d / 2;
  const faces = [
    // normal, u axis, v axis, half extents, segments
    [[0, 0, 1], [1, 0, 0], [0, 1, 0], [hw, hh, hd], [ws, hs]],
    [[0, 0, -1], [-1, 0, 0], [0, 1, 0], [hw, hh, hd], [ws, hs]],
    [[1, 0, 0], [0, 0, -1], [0, 1, 0], [hw, hh, hd], [ds, hs]],
    [[-1, 0, 0], [0, 0, 1], [0, 1, 0], [hw, hh, hd], [ds, hs]],
    [[0, 1, 0], [1, 0, 0], [0, 0, -1], [hw, hh, hd], [ws, ds]],
    [[0, -1, 0], [1, 0, 0], [0, 0, 1], [hw, hh, hd], [ws, ds]],
  ];
  const p = [], n = [], uv = [], idx = [];
  for (const [nr, ua, va, ext, segs] of faces) {
    const base = p.length / 3;
    const [su, sv] = segs;
    const uExt = Math.abs(ua[0]) * ext[0] + Math.abs(ua[1]) * ext[1] + Math.abs(ua[2]) * ext[2];
    const vExt = Math.abs(va[0]) * ext[0] + Math.abs(va[1]) * ext[1] + Math.abs(va[2]) * ext[2];
    const nExt = Math.abs(nr[0]) * ext[0] + Math.abs(nr[1]) * ext[1] + Math.abs(nr[2]) * ext[2];
    for (let iy = 0; iy <= sv; iy++) for (let ix = 0; ix <= su; ix++) {
      const u = ix / su, v = iy / sv;
      const cu = (u * 2 - 1) * uExt, cv = (1 - v * 2) * vExt;
      p.push(nr[0] * nExt + ua[0] * cu + va[0] * cv, nr[1] * nExt + ua[1] * cu + va[1] * cv, nr[2] * nExt + ua[2] * cu + va[2] * cv);
      n.push(nr[0], nr[1], nr[2]);
      uv.push(u, 1 - v);
    }
    for (let iy = 0; iy < sv; iy++) for (let ix = 0; ix < su; ix++) {
      const a = base + iy * (su + 1) + ix, b = a + 1, c = a + su + 1, dd = c + 1;
      idx.push(a, c, b, b, c, dd);
    }
  }
  return { positions: new Float32Array(p), normals: new Float32Array(n), uvs: new Float32Array(uv), indices: new Uint32Array(idx) };
}

/** UV sphere (three.js SphereGeometry convention). */
export function sphere(radius = 1, ws = 32, hs = 16) {
  const p = [], n = [], uv = [], idx = [];
  for (let iy = 0; iy <= hs; iy++) {
    const v = iy / hs, theta = v * Math.PI;
    for (let ix = 0; ix <= ws; ix++) {
      const u = ix / ws, phi = u * Math.PI * 2;
      const x = -Math.cos(phi) * Math.sin(theta), y = Math.cos(theta), z = Math.sin(phi) * Math.sin(theta);
      p.push(radius * x, radius * y, radius * z); n.push(x, y, z); uv.push(u, 1 - v);
    }
  }
  for (let iy = 0; iy < hs; iy++) for (let ix = 0; ix < ws; ix++) {
    const a = iy * (ws + 1) + ix, b = a + ws + 1, c = b + 1, d = a + 1;
    if (iy !== 0) idx.push(a, b, d);
    if (iy !== hs - 1) idx.push(b, c, d);
  }
  return { positions: new Float32Array(p), normals: new Float32Array(n), uvs: new Float32Array(uv), indices: new Uint32Array(idx) };
}

/** Cylinder / cone (rTop 0 = cone). Caps when not openEnded. */
export function cylinder(rTop = 1, rBottom = 1, h = 1, radial = 32, hSeg = 1, openEnded = false) {
  const p = [], n = [], uv = [], idx = [];
  const half = h / 2;
  for (let y = 0; y <= hSeg; y++) {
    const v = y / hSeg;
    const r = rBottom + (rTop - rBottom) * v;
    for (let x = 0; x <= radial; x++) {
      const u = x / radial, th = u * Math.PI * 2;
      const cx = Math.cos(th), sz = Math.sin(th);
      p.push(r * cx, half - v * h, r * sz);
      // slope normal
      const slope = (rBottom - rTop) / h;
      const nl = Math.hypot(1, slope);
      n.push(cx / nl, slope / nl, sz / nl);
      uv.push(u, 1 - v);
    }
  }
  for (let y = 0; y < hSeg; y++) for (let x = 0; x < radial; x++) {
    const a = y * (radial + 1) + x, b = a + radial + 1, c = b + 1, d = a + 1;
    idx.push(a, b, d, b, c, d);
  }
  if (!openEnded) {
    for (const top of [true, false]) {
      const r = top ? rTop : rBottom;
      if (r <= 1e-6) continue;
      const base = p.length / 3;
      const yv = top ? half : -half, ny = top ? 1 : -1;
      p.push(0, yv, 0); n.push(0, ny, 0); uv.push(0.5, 0.5);
      for (let x = 0; x <= radial; x++) {
        const u = x / radial, th = u * Math.PI * 2;
        p.push(r * Math.cos(th), yv, r * Math.sin(th)); n.push(0, ny, 0);
        uv.push(0.5 + 0.5 * Math.cos(th), 0.5 + 0.5 * Math.sin(th));
      }
      for (let x = 0; x < radial; x++) {
        const a = base, b = base + 1 + x, c = base + 2 + x;
        if (top) idx.push(a, b, c); else idx.push(a, c, b);
      }
    }
  }
  return { positions: new Float32Array(p), normals: new Float32Array(n), uvs: new Float32Array(uv), indices: new Uint32Array(idx) };
}

export function cone(radius = 1, h = 1, radial = 32, hSeg = 1, openEnded = false) {
  return cylinder(0, radius, h, radial, hSeg, openEnded);
}

/** Torus around Y. */
export function torus(R = 1, r = 0.4, radial = 16, tubular = 48) {
  const p = [], n = [], uv = [], idx = [];
  for (let i = 0; i <= radial; i++) {
    const v = i / radial, phi = v * Math.PI * 2;
    for (let j = 0; j <= tubular; j++) {
      const u = j / tubular, th = u * Math.PI * 2;
      const cx = Math.cos(th) * R, cz = Math.sin(th) * R;
      const nx = Math.cos(th) * Math.cos(phi), ny = Math.sin(phi), nz = Math.sin(th) * Math.cos(phi);
      p.push(cx + r * nx, r * ny, cz + r * nz); n.push(nx, ny, nz); uv.push(u, 1 - v);
    }
  }
  for (let i = 0; i < radial; i++) for (let j = 0; j < tubular; j++) {
    const a = i * (tubular + 1) + j, b = a + tubular + 1, c = b + 1, d = a + 1;
    idx.push(a, b, d, b, c, d);
  }
  return { positions: new Float32Array(p), normals: new Float32Array(n), uvs: new Float32Array(uv), indices: new Uint32Array(idx) };
}

/** Circle disc in XY facing +Z. */
export function circle(radius = 1, seg = 32) {
  const p = [0, 0, 0], n = [0, 0, 1], uv = [0.5, 0.5], idx = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg * Math.PI * 2, x = Math.cos(t), y = Math.sin(t);
    p.push(radius * x, radius * y, 0); n.push(0, 0, 1); uv.push(0.5 + 0.5 * x, 0.5 + 0.5 * y);
  }
  for (let i = 1; i <= seg; i++) idx.push(0, i + 1, i);
  return { positions: new Float32Array(p), normals: new Float32Array(n), uvs: new Float32Array(uv), indices: new Uint32Array(idx) };
}

/** Flat ring in XY (inner..outer). */
export function ring(inner = 0.5, outer = 1, tSeg = 32) {
  const p = [], n = [], uv = [], idx = [];
  for (let j = 0; j < 2; j++) {
    const r = j === 0 ? inner : outer;
    for (let i = 0; i <= tSeg; i++) {
      const t = i / tSeg * Math.PI * 2, x = Math.cos(t), y = Math.sin(t);
      p.push(r * x, r * y, 0); n.push(0, 0, 1); uv.push(0.5 + 0.5 * x * r, 0.5 + 0.5 * y * r);
    }
  }
  for (let i = 0; i < tSeg; i++) {
    const a = i, b = i + 1, c = i + tSeg + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  return { positions: new Float32Array(p), normals: new Float32Array(n), uvs: new Float32Array(uv), indices: new Uint32Array(idx) };
}

/** Capsule along Y (radius r, middle length len, hemispheres). */
export function capsule(r = 0.5, len = 1, capSeg = 8, radial = 16) {
  const p = [], n = [], uv = [], idx = [];
  // top hemisphere (from +Y pole down to equator), bottom (equator to -Y pole)
  const rows = [];
  for (let i = 0; i <= capSeg; i++) rows.push({ phi: (i / capSeg) * Math.PI / 2, y: len / 2 + Math.cos((i / capSeg) * Math.PI / 2) * 0 });
  for (let i = 0; i <= capSeg; i++) { const th = (i / capSeg) * Math.PI / 2; rows.push({ x: Math.sin(th), y: Math.cos(th), yoff: len / 2 }); }
  // simpler: build explicit rings from top pole to bottom pole
  const rings = [];
  for (let i = 0; i <= capSeg; i++) { const th = (i / capSeg) * Math.PI / 2; rings.push({ rad: Math.sin(th) * r, y: Math.cos(th) * r + len / 2, ny: Math.cos(th), nr: Math.sin(th) }); }
  for (let i = 0; i <= capSeg; i++) { const th = Math.PI / 2 + (i / capSeg) * Math.PI / 2; rings.push({ rad: Math.sin(th) * r, y: Math.cos(th) * r - len / 2, ny: Math.cos(th), nr: Math.sin(th) }); }
  for (let iy = 0; iy < rings.length; iy++) {
    const rr = rings[iy];
    for (let ix = 0; ix <= radial; ix++) {
      const u = ix / radial, t = u * Math.PI * 2;
      const cx = Math.cos(t), sz = Math.sin(t);
      p.push(rr.rad * cx, rr.y, rr.rad * sz);
      n.push(rr.nr * cx, rr.ny, rr.nr * sz);
      uv.push(u, iy / (rings.length - 1));
    }
  }
  const W = radial + 1;
  for (let iy = 0; iy < rings.length - 1; iy++) for (let ix = 0; ix < radial; ix++) {
    const a = iy * W + ix, b = a + W, c = b + 1, d = a + 1;
    idx.push(a, b, d, b, c, d);
  }
  return { positions: new Float32Array(p), normals: new Float32Array(n), uvs: new Float32Array(uv), indices: new Uint32Array(idx) };
}

/** Torus knot (p, q) around Y (three.js TorusKnotGeometry convention). */
export function torusKnot(R = 1, tube = 0.4, tubularSeg = 64, radialSeg = 8, p = 2, q = 3) {
  const P = [], N = [], UV = [], idx = [];
  const curve = (u, out) => {
    const qq = q / p;
    const cu = Math.cos(u), su = Math.sin(u);
    const quOverP = qq * u, cs = Math.cos(quOverP);
    out.x = R * (2 + cs) * 0.5 * cu;
    out.y = R * (2 + cs) * su * 0.5;
    out.z = R * Math.sin(quOverP) * 0.5;
  };
  const pos = { x: 0, y: 0, z: 0 }, pos2 = { x: 0, y: 0, z: 0 };
  const T = { x: 0, y: 0, z: 0 }, Nn = { x: 0, y: 0, z: 0 }, B = { x: 0, y: 0, z: 0 };
  const P1 = { x: 0, y: 0, z: 0 }, P2 = { x: 0, y: 0, z: 0 };
  for (let i = 0; i <= tubularSeg; i++) {
    const u = i / tubularSeg * p * Math.PI * 2;
    const eps = 0.0001;
    curve(u, P1); curve(u + eps, P2);
    pos.x = P1.x; pos.y = P1.y; pos.z = P1.z;
    T.x = P2.x - P1.x; T.y = P2.y - P1.y; T.z = P2.z - P1.z;
    curve(u - eps, P1);
    // N = P(u+eps) + P(u-eps) - 2P(u)
    const nx = P2.x + P1.x - 2 * pos.x, ny = P2.y + P1.y - 2 * pos.y, nz = P2.z + P1.z - 2 * pos.z;
    // binormal = T x N
    B.x = T.y * nz - T.z * ny; B.y = T.z * nx - T.x * nz; B.z = T.x * ny - T.y * nx;
    Nn.x = B.y * T.z - B.z * T.y; Nn.y = B.z * T.x - B.x * T.z; Nn.z = B.x * T.y - B.y * T.x;
    const l1 = Math.hypot(Nn.x, Nn.y, Nn.z) || 1, l2 = Math.hypot(B.x, B.y, B.z) || 1;
    Nn.x /= l1; Nn.y /= l1; Nn.z /= l1; B.x /= l2; B.y /= l2; B.z /= l2;
    for (let j = 0; j <= radialSeg; j++) {
      const v = j / radialSeg * Math.PI * 2;
      const cx = -tube * Math.cos(v), cy = tube * Math.sin(v);
      const ox = pos.x + cx * Nn.x + cy * B.x, oy = pos.y + cx * Nn.y + cy * B.y, oz = pos.z + cx * Nn.z + cy * B.z;
      P.push(ox, oy, oz);
      const dl = Math.hypot(ox - pos.x, oy - pos.y, oz - pos.z) || 1;
      N.push((ox - pos.x) / dl, (oy - pos.y) / dl, (oz - pos.z) / dl);
      UV.push(i / tubularSeg, j / radialSeg);
    }
  }
  for (let i = 0; i < tubularSeg; i++) for (let j = 0; j < radialSeg; j++) {
    const a = i * (radialSeg + 1) + j, b = a + radialSeg + 1, c = b + 1, d = a + 1;
    idx.push(a, b, d, b, c, d);
  }
  return { positions: new Float32Array(P), normals: new Float32Array(N), uvs: new Float32Array(UV), indices: new Uint32Array(idx) };
}

/** Lathe: rotate a profile [[x,y],...] around Y. */
export function lathe(points, segments = 24, phiStart = 0, phiLength = Math.PI * 2) {
  const P = [], UV = [], idx = [];
  for (let i = 0; i <= segments; i++) {
    const phi = phiStart + (i / segments) * phiLength, sp = Math.sin(phi), cp = Math.cos(phi);
    for (let j = 0; j < points.length; j++) {
      const [x, y] = points[j];
      P.push(x * sp, y, x * cp);
      UV.push(i / segments, j / (points.length - 1));
    }
  }
  const n = points.length;
  for (let i = 0; i < segments; i++) for (let j = 0; j < n - 1; j++) {
    const a = i * n + j, b = a + n, c = b + 1, d = a + 1;
    idx.push(a, b, d, b, c, d);
  }
  const g = { positions: new Float32Array(P), normals: null, uvs: new Float32Array(UV), indices: new Uint32Array(idx) };
  return computeVertexNormals(g);
}

/** Tube along a 3D polyline (parallel-transport frames). */
export function tube(pts, radius = 0.2, tubularSeg = 64, radialSeg = 8, closed = false) {
  // resample polyline with Catmull-Rom to tubularSeg points
  const n = pts.length;
  const at = (i) => {
    if (closed) i = ((i % n) + n) % n;
    else i = Math.max(0, Math.min(n - 1, i));
    return pts[i];
  };
  const sample = (t) => {
    const f = t * (closed ? n : n - 1);
    const i = Math.floor(f), u = f - i;
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    const cr = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (-a + 3 * b - 3 * c + d) * u * u * u);
    return [cr(p0[0], p1[0], p2[0], p3[0]), cr(p0[1], p1[1], p2[1], p3[1]), cr(p0[2], p1[2], p2[2], p3[2])];
  };
  const centers = [];
  for (let i = 0; i <= tubularSeg; i++) centers.push(sample(i / tubularSeg));
  const P = [], N = [], UV = [], idx = [];
  let prevN = [0, 1, 0];
  for (let i = 0; i <= tubularSeg; i++) {
    const c = centers[i];
    const c2 = centers[Math.min(i + 1, tubularSeg)], c0 = centers[Math.max(i - 1, 0)];
    let T = [c2[0] - c0[0], c2[1] - c0[1], c2[2] - c0[2]];
    let l = Math.hypot(...T) || 1; T = T.map(v => v / l);
    // parallel transport: prevN -> orthogonal to T
    let dotv = prevN[0] * T[0] + prevN[1] * T[1] + prevN[2] * T[2];
    let Nn = [prevN[0] - T[0] * dotv, prevN[1] - T[1] * dotv, prevN[2] - T[2] * dotv];
    l = Math.hypot(...Nn);
    if (l < 1e-5) { Nn = Math.abs(T[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]; dotv = Nn[0] * T[0] + Nn[1] * T[1] + Nn[2] * T[2]; Nn = [Nn[0] - T[0] * dotv, Nn[1] - T[1] * dotv, Nn[2] - T[2] * dotv]; l = Math.hypot(...Nn); }
    Nn = Nn.map(v => v / l); prevN = Nn;
    const B = [T[1] * Nn[2] - T[2] * Nn[1], T[2] * Nn[0] - T[0] * Nn[2], T[0] * Nn[1] - T[1] * Nn[0]];
    for (let j = 0; j <= radialSeg; j++) {
      const v = j / radialSeg * Math.PI * 2;
      const cv = Math.cos(v), sv = Math.sin(v);
      const nx = cv * Nn[0] + sv * B[0], ny = cv * Nn[1] + sv * B[1], nz = cv * Nn[2] + sv * B[2];
      P.push(c[0] + radius * nx, c[1] + radius * ny, c[2] + radius * nz);
      N.push(nx, ny, nz);
      UV.push(i / tubularSeg, j / radialSeg);
    }
  }
  for (let i = 0; i < tubularSeg; i++) for (let j = 0; j < radialSeg; j++) {
    const a = i * (radialSeg + 1) + j, b = a + radialSeg + 1, c = b + 1, d = a + 1;
    idx.push(a, b, d, b, c, d);
  }
  return { positions: new Float32Array(P), normals: new Float32Array(N), uvs: new Float32Array(UV), indices: new Uint32Array(idx) };
}

/** Polyhedron (flat-shaded): 'tetra' | 'octa' | 'icosa' | 'dodeca'; radius scales the vertices. */
export function polyhedron(kind = 'icosa', radius = 1) {
  const V = [], F = [];
  const phi = (1 + Math.sqrt(5)) / 2;
  if (kind === 'tetra') {
    V.push([1, 1, 1], [-1, -1, 1], [-1, 1, -1], [1, -1, -1]);
    F.push([0, 1, 2], [0, 3, 1], [0, 2, 3], [1, 3, 2]);
  } else if (kind === 'octa') {
    V.push([1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]);
    F.push([0, 2, 4], [0, 4, 3], [0, 3, 5], [0, 5, 2], [1, 4, 2], [1, 3, 4], [1, 5, 3], [1, 2, 5]);
  } else if (kind === 'icosa') {
    V.push([-1, phi, 0], [1, phi, 0], [-1, -phi, 0], [1, -phi, 0], [0, -1, phi], [0, 1, phi], [0, -1, -phi], [0, 1, -phi], [phi, 0, -1], [phi, 0, 1], [-phi, 0, -1], [-phi, 0, 1]);
    F.push([0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]);
  } else { // dodecahedron = dual of icosahedron: 12 face-centre verts, 12 pentagon faces
    const iv = [[-1, phi, 0], [1, phi, 0], [-1, -phi, 0], [1, -phi, 0], [0, -1, phi], [0, 1, phi], [0, -1, -phi], [0, 1, -phi], [phi, 0, -1], [phi, 0, 1], [-phi, 0, -1], [-phi, 0, 1]];
    const ifc = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    const norm = (v) => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
    const dual = ifc.map(f => { const c = [0, 0, 0]; for (const k of f) { c[0] += iv[k][0]; c[1] += iv[k][1]; c[2] += iv[k][2]; } return norm(c); });
    const P = [], N = [], UV = [], idx = [];
    let k = 0;
    for (let vi = 0; vi < iv.length; vi++) {
      const axis = norm(iv[vi]);
      const ring = [];
      for (let fi = 0; fi < ifc.length; fi++) if (ifc[fi].includes(vi)) ring.push(dual[fi]);
      if (ring.length !== 5) continue;
      // order the 5 dual verts by angle around axis
      const ref = norm([axis[2], axis[0], axis[1]]);
      const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const ux = cross(axis, ref), uy = cross(axis, ux);
      const ang = (v) => Math.atan2(dot(v, uy), dot(v, ux));
      ring.sort((a, b) => ang(a) - ang(b));
      const cen = ring.reduce((a, v) => [a[0] + v[0] / 5, a[1] + v[1] / 5, a[2] + v[2] / 5], [0, 0, 0]);
      const fn = norm(cross([ring[1][0] - ring[0][0], ring[1][1] - ring[0][1], ring[1][2] - ring[0][2]], [ring[2][0] - ring[0][0], ring[2][1] - ring[0][1], ring[2][2] - ring[0][2]]));
      // fan around the pentagon centre
      const pts = [cen, ...ring];
      for (const v of pts) { P.push(v[0] * radius, v[1] * radius, v[2] * radius); N.push(fn[0], fn[1], fn[2]); UV.push(0.5 + v[0] * 0.5, 0.5 + v[2] * 0.5); }
      for (let t = 1; t < 6; t++) idx.push(k, k + t, k + ((t % 5) + 1));
      k += 6;
    }
    return { positions: new Float32Array(P), normals: new Float32Array(N), uvs: new Float32Array(UV), indices: new Uint32Array(idx) };
  }
  const P = [], N = [], UV = [], idx = [];
  let k = 0;
  for (const f of F) {
    const a = V[f[0]], b = V[f[1]], c = V[f[2]];
    const cr = [b[1] * c[2] - b[2] * c[1], b[2] * c[0] - b[0] * c[2], b[0] * c[1] - b[1] * c[0]];
    const l = Math.hypot(...cr) || 1;
    const n = cr.map(x => x / l);
    for (const v of [a, b, c]) {
      const lv = Math.hypot(...v) || 1;
      P.push(v[0] / lv * radius, v[1] / lv * radius, v[2] / lv * radius);
      N.push(n[0], n[1], n[2]);
      UV.push(0.5 + Math.atan2(v[2], v[0]) / (2 * Math.PI), 0.5 - Math.asin(v[1] / lv) / Math.PI);
    }
    idx.push(k, k + 1, k + 2); k += 3;
  }
  return { positions: new Float32Array(P), normals: new Float32Array(N), uvs: new Float32Array(UV), indices: new Uint32Array(idx) };
}

/** EdgesGeometry: line segment pairs for hard edges (face-angle > threshold) or open border edges. */
export function edges(g, thresholdDeg = 1) {
  if (!g.indices) throw new Error('edges(): geometry must be indexed');
  const p = g.positions, idx = g.indices;
  const nrm = g.normals || computeVertexNormals({ positions: p, indices: idx }).normals;
  const map = new Map();
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i], b = idx[i + 1], c = idx[i + 2];
    const fn = [nrm[a * 3] + nrm[b * 3] + nrm[c * 3], nrm[a * 3 + 1] + nrm[b * 3 + 1] + nrm[c * 3 + 1], nrm[a * 3 + 2] + nrm[b * 3 + 2] + nrm[c * 3 + 2]];
    const l = Math.hypot(...fn) || 1; const fnU = fn.map(v => v / l);
    if (Math.hypot(...fn) < 1e-4) continue; // skip degenerate
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      const key = u < v ? u + '_' + v : v + '_' + u;
      let e = map.get(key);
      if (!e) { e = { u, v, faces: [] }; map.set(key, e); }
      e.faces.push([fnU, fn]);
    }
  }
  const out = [];
  const cosT = Math.cos(thresholdDeg * Math.PI / 180);
  for (const e of map.values()) {
    let visible = false;
    if (e.faces.length === 1) visible = true;
    else if (e.faces.length >= 2) {
      for (let i = 0; i < e.faces.length && !visible; i++) for (let j = i + 1; j < e.faces.length; j++) {
        const d = e.faces[i][0][0] * e.faces[j][0][0] + e.faces[i][0][1] * e.faces[j][0][1] + e.faces[i][0][2] * e.faces[j][0][2];
        if (d < cosT) { visible = true; break; }
      }
    }
    if (visible) {
      out.push(p[e.u * 3], p[e.u * 3 + 1], p[e.u * 3 + 2], p[e.v * 3], p[e.v * 3 + 1], p[e.v * 3 + 2]);
    }
  }
  return new Float32Array(out);
}

// ---------- Curve classes (three.js-style getPoint/getPoints) ----------
const V3 = (x, y, z) => [x || 0, y || 0, z || 0];
export class LineCurve {
  constructor(a, b) { this.a = a; this.b = b; }
  getPoint(t, o = [0, 0, 0]) { o[0] = this.a[0] + (this.b[0] - this.a[0]) * t; o[1] = this.a[1] + (this.b[1] - this.a[1]) * t; o[2] = (this.a[2] || 0) + ((this.b[2] || 0) - (this.a[2] || 0)) * t; return o; }
  getPoints(d = 5) { const pts = []; for (let i = 0; i <= d; i++) pts.push(this.getPoint(i / d)); return pts; }
}
export class QuadraticBezierCurve {
  constructor(v0, v1, v2) { this.v0 = v0; this.v1 = v1; this.v2 = v2; }
  getPoint(t, o = [0, 0, 0]) {
    const s = 1 - t, a = s * s, b = 2 * s * t, c = t * t;
    for (let k = 0; k < 3; k++) o[k] = a * (this.v0[k] || 0) + b * (this.v1[k] || 0) + c * (this.v2[k] || 0);
    return o;
  }
  getPoints(d = 10) { const pts = []; for (let i = 0; i <= d; i++) pts.push(this.getPoint(i / d)); return pts; }
}
export class CubicBezierCurve {
  constructor(v0, v1, v2, v3) { this.v0 = v0; this.v1 = v1; this.v2 = v2; this.v3 = v3; }
  getPoint(t, o = [0, 0, 0]) {
    const s = 1 - t, a = s * s * s, b = 3 * s * s * t, c = 3 * s * t * t, d = t * t * t;
    for (let k = 0; k < 3; k++) o[k] = a * (this.v0[k] || 0) + b * (this.v1[k] || 0) + c * (this.v2[k] || 0) + d * (this.v3[k] || 0);
    return o;
  }
  getPoints(d = 20) { const pts = []; for (let i = 0; i <= d; i++) pts.push(this.getPoint(i / d)); return pts; }
}
export class EllipseCurve {
  constructor(aX = 0, aY = 0, xR = 1, yR = 1, aStart = 0, aEnd = Math.PI * 2, clockwise = false, rotation = 0) {
    Object.assign(this, { aX, aY, xR, yR, aStart, aEnd, clockwise, rotation });
  }
  getPoint(t, o = [0, 0, 0]) {
    let delta = this.aEnd - this.aStart;
    const twoPi = Math.PI * 2;
    if (delta < 0) delta += twoPi * Math.ceil(-delta / twoPi);
    const ang = this.aStart + delta * t;
    let x = this.xR * Math.cos(ang), y = this.yR * Math.sin(ang);
    if (this.rotation) { const c = Math.cos(this.rotation), s = Math.sin(this.rotation); const rx = x * c - y * s; y = x * s + y * c; x = rx; }
    o[0] = x + this.aX; o[1] = y + this.aY; o[2] = 0;
    return o;
  }
  getPoints(d = 64) { const pts = []; for (let i = 0; i <= d; i++) pts.push(this.getPoint(i / d)); return pts; }
}
function crPoint(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  const out = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    const a = p0[k] || 0, b = p1[k] || 0, c = p2[k] || 0, d = p3[k] || 0;
    out[k] = 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  }
  return out;
}
export class CatmullRomCurve3 {
  constructor(points, closed = false, curveType = 'centripetal', tension = 0.5) { Object.assign(this, { points, closed, curveType, tension }); }
  getPoint(t, o = [0, 0, 0]) {
    const pts = this.points, n = pts.length;
    const get = (i) => this.closed ? pts[((i % n) + n) % n] : pts[Math.max(0, Math.min(n - 1, i))];
    const f = t * (this.closed ? n : n - 1);
    const i = Math.floor(f), u = f - i;
    const r = crPoint(get(i - 1), get(i), get(i + 1), get(i + 2), u);
    o[0] = r[0]; o[1] = r[1]; o[2] = r[2];
    return o;
  }
  getPoints(d = 64) { const pts = []; for (let i = 0; i <= d; i++) pts.push(this.getPoint(i / d)); return pts; }
}
export class SplineCurve {
  constructor(points) { this.points = points.map(p => [p[0], p[1], 0]); }
  getPoint(t, o = [0, 0, 0]) {
    const pts = this.points, n = pts.length;
    const get = (i) => pts[Math.max(0, Math.min(n - 1, i))];
    const f = t * (n - 1), i = Math.floor(f), u = f - i;
    const r = crPoint(get(i - 1), get(i), get(i + 1), get(i + 2), u);
    o[0] = r[0]; o[1] = r[1]; o[2] = 0;
    return o;
  }
  getPoints(d = 64) { const pts = []; for (let i = 0; i <= d; i++) pts.push(this.getPoint(i / d)); return pts; }
}

// ---------- 2D Shape / Path ----------
export class Shape {
  constructor() { this.ops = []; this.cur = [0, 0]; this.start = [0, 0]; }
  moveTo(x, y) { this.ops.push({ t: 'M', x, y }); this.cur = [x, y]; this.start = [x, y]; return this; }
  lineTo(x, y) { this.ops.push({ t: 'L', x, y }); this.cur = [x, y]; return this; }
  quadraticCurveTo(qx, qy, x, y) { this.ops.push({ t: 'Q', qx, qy, x, y }); this.cur = [x, y]; return this; }
  bezierCurveTo(a, b, c, d, x, y) { this.ops.push({ t: 'C', a, b, c, d, x, y }); this.cur = [x, y]; return this; }
  absarc(x, y, r, aStart = 0, aEnd = Math.PI * 2, clockwise = false) { this.ops.push({ t: 'A', x, y, r, aStart, aEnd, clockwise }); this.cur = [x + Math.cos(aStart) * r, y + Math.sin(aStart) * r]; return this; }
  closePath() { this.ops.push({ t: 'Z' }); this.cur = this.start.slice(); return this; }
  /** Tessellate into a 2D polygon [[x,y],...]. */
  getPoints(divisions = 12) {
    const out = [];
    let cur = [0, 0];
    for (const op of this.ops) {
      if (op.t === 'M') { cur = [op.x, op.y]; out.push(cur.slice()); }
      else if (op.t === 'L') { cur = [op.x, op.y]; out.push(cur.slice()); }
      else if (op.t === 'Q') {
        const c = new QuadraticBezierCurve([cur[0], cur[1], 0], [op.qx, op.qy, 0], [op.x, op.y, 0]);
        const pts = c.getPoints(divisions); pts.shift();
        for (const q of pts) { out.push([q[0], q[1]]); cur = [q[0], q[1]]; }
      } else if (op.t === 'C') {
        const c = new CubicBezierCurve([cur[0], cur[1], 0], [op.a, op.b, 0], [op.c, op.d, 0], [op.x, op.y, 0]);
        const pts = c.getPoints(divisions); pts.shift();
        for (const q of pts) { out.push([q[0], q[1]]); cur = [q[0], q[1]]; }
      } else if (op.t === 'A') {
        const e = new EllipseCurve(op.x, op.y, op.r, op.r, op.aStart, op.aEnd, op.clockwise);
        const pts = e.getPoints(divisions); pts.shift();
        for (const q of pts) { out.push([q[0], q[1]]); cur = [q[0], q[1]]; }
      } else if (op.t === 'Z') { out.push(this.start.slice()); cur = this.start.slice(); }
    }
    // drop closing duplicate
    if (out.length > 1) {
      const a = out[0], b = out[out.length - 1];
      if (Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9) out.pop();
    }
    return out;
  }
}
export { Shape as Path };

/** Ear-clipping triangulation of a simple 2D polygon -> index triples. */
function triangulate(poly) {
  const n = poly.length;
  if (n < 3) return [];
  // ensure CCW (signed area > 0)
  let area = 0;
  for (let i = 0; i < n; i++) { const a = poly[i], b = poly[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
  let idx = [...Array(n).keys()];
  if (area < 0) idx.reverse();
  const tris = [];
  const EPS = 1e-10;
  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  // strictly inside (and not on an edge) triangle test
  const inside = (p, a, b, c) => {
    const d1 = cross(a, b, p), d2 = cross(b, c, p), d3 = cross(c, a, p);
    return d1 > EPS && d2 > EPS && d3 > EPS;
  };
  let guard = 0;
  while (idx.length > 3 && guard++ < 10000) {
    let clipped = false;
    for (let i = 0; i < idx.length; i++) {
      const n0 = idx.length;
      const ia = idx[(i + n0 - 1) % n0], ib = idx[i], ic = idx[(i + 1) % n0];
      const a = poly[ia], b = poly[ib], c = poly[ic];
      if (cross(a, b, c) <= EPS) continue;      // reflex or degenerate
      let ok = true;
      for (const j of idx) {
        if (j === ia || j === ib || j === ic) continue;
        if (inside(poly[j], a, b, c)) { ok = false; break; }
      }
      if (!ok) continue;
      tris.push(ia, ib, ic);
      idx.splice(i, 1);
      clipped = true;
      break;
    }
    if (!clipped) break;
  }
  if (idx.length === 3) tris.push(idx[0], idx[1], idx[2]);
  return tris;
}

/** Extrude a 2D Shape (or polygon point list) along +Z: depth, cap fan triangulation via ear clipping. */
export function extrude(shapeOrPts, opts = {}) {
  const depth = opts.depth !== undefined ? opts.depth : 1;
  const poly = Array.isArray(shapeOrPts) ? shapeOrPts : shapeOrPts.getPoints(opts.curveSegments || 12);
  const n = poly.length;
  const tris = triangulate(poly);
  if (!tris.length) throw new Error('extrude: polygon triangulation failed (self-intersecting or degenerate?)');
  const P = [], N = [], UV = [], idx = [];
  const v = (x, y, z, nx, ny, nz) => { P.push(x, y, z); N.push(nx, ny, nz); UV.push((x + 1) * 0.5, (y + 1) * 0.5); return P.length / 3 - 1; };
  // front cap (z = depth, normal +Z)
  const fBase = P.length / 3;
  for (const [x, y] of poly) v(x, y, depth, 0, 0, 1);
  for (let i = 0; i < tris.length; i += 3) idx.push(fBase + tris[i], fBase + tris[i + 1], fBase + tris[i + 2]);
  // back cap (z = 0, normal -Z, reversed winding)
  const bBase = P.length / 3;
  for (const [x, y] of poly) v(x, y, 0, 0, 0, -1);
  for (let i = 0; i < tris.length; i += 3) idx.push(bBase + tris[i], bBase + tris[i + 2], bBase + tris[i + 1]);
  // side walls: per-edge quad with flat normal (duplicate verts)
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    const nx = dy / l, ny = -dx / l;   // outward normal for CCW polygon
    const s = P.length / 3;
    v(a[0], a[1], 0, nx, ny, 0); v(b[0], b[1], 0, nx, ny, 0); v(b[0], b[1], depth, nx, ny, 0); v(a[0], a[1], depth, nx, ny, 0);
    idx.push(s, s + 1, s + 2, s, s + 2, s + 3);
  }
  return { positions: new Float32Array(P), normals: new Float32Array(N), uvs: new Float32Array(UV), indices: new Uint32Array(idx) };
}

/** computeTangents: per-vertex vec4 tangent (xyz + handedness w) from positions/uvs/indices. */
export function computeTangents(g) {
  const p = g.positions, uv = g.uvs, idx = g.indices;
  const vc = p.length / 3;
  const tan = new Float32Array(vc * 4), bit = new Float32Array(vc * 3);
  const tri = idx ? idx.length : vc;
  const at = (i) => idx ? idx[i] : i;
  for (let i = 0; i < tri; i += 3) {
    const a = at(i), b = at(i + 1), c = at(i + 2);
    const e1 = [p[b * 3] - p[a * 3], p[b * 3 + 1] - p[a * 3 + 1], p[b * 3 + 2] - p[a * 3 + 2]];
    const e2 = [p[c * 3] - p[a * 3], p[c * 3 + 1] - p[a * 3 + 1], p[c * 3 + 2] - p[a * 3 + 2]];
    const du1 = (uv ? uv[b * 2] - uv[a * 2] : 1), dv1 = (uv ? uv[b * 2 + 1] - uv[a * 2 + 1] : 0);
    const du2 = (uv ? uv[c * 2] - uv[a * 2] : 0), dv2 = (uv ? uv[c * 2 + 1] - uv[a * 2 + 1] : 1);
    const det = du1 * dv2 - du2 * dv1;
    if (Math.abs(det) < 1e-12) continue;
    const r = 1 / det;
    const tx = (e1[0] * dv2 - e2[0] * dv1) * r, ty = (e1[1] * dv2 - e2[1] * dv1) * r, tz = (e1[2] * dv2 - e2[2] * dv1) * r;
    const bx = (e2[0] * du1 - e1[0] * du2) * r, by = (e2[1] * du1 - e1[1] * du2) * r, bz = (e2[2] * du1 - e1[2] * du2) * r;
    for (const k of [a, b, c]) {
      tan[k * 4] += tx; tan[k * 4 + 1] += ty; tan[k * 4 + 2] += tz;
      bit[k * 3] += bx; bit[k * 3 + 1] += by; bit[k * 3 + 2] += bz;
    }
  }
  for (let i = 0; i < vc; i++) {
    const tx = tan[i * 4], ty = tan[i * 4 + 1], tz = tan[i * 4 + 2];
    const l = Math.hypot(tx, ty, tz);
    if (l > 1e-12) { tan[i * 4] = tx / l; tan[i * 4 + 1] = ty / l; tan[i * 4 + 2] = tz / l; } else { tan[i * 4] = 1; tan[i * 4 + 1] = 0; tan[i * 4 + 2] = 0; }
    // handedness: sign of dot(cross(N, T), B)
    const n = g.normals ? [g.normals[i * 3], g.normals[i * 3 + 1], g.normals[i * 3 + 2]] : [0, 0, 1];
    const cx = n[1] * tan[i * 4 + 2] - n[2] * tan[i * 4 + 1];
    const cy = n[2] * tan[i * 4] - n[0] * tan[i * 4 + 2];
    const cz = n[0] * tan[i * 4 + 1] - n[1] * tan[i * 4];
    const d = cx * bit[i * 3] + cy * bit[i * 3 + 1] + cz * bit[i * 3 + 2];
    tan[i * 4 + 3] = d < 0 ? -1 : 1;
  }
  return tan;
}
