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
