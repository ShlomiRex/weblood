// weblood G6 — asset format parsers (OBJ/MTL, STL, PLY) -> { positions, normals, uvs, indices }

const flatNormals = (positions, indices) => {
  const n = new Float32Array(positions.length);
  const tri = indices ? indices.length : positions.length / 3;
  const at = (i) => (indices ? indices[i] : i);
  for (let i = 0; i < tri; i += 3) {
    const a = at(i) * 3, b = at(i + 1) * 3, c = at(i + 2) * 3;
    const e1 = [positions[b] - positions[a], positions[b + 1] - positions[a + 1], positions[b + 2] - positions[a + 2]];
    const e2 = [positions[c] - positions[a], positions[c + 1] - positions[a + 1], positions[c + 2] - positions[a + 2]];
    const nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
    const l = Math.hypot(nx, ny, nz) || 1;
    for (const k of [a, b, c]) { n[k] += nx / l; n[k + 1] += ny / l; n[k + 2] += nz / l; }
  }
  for (let k = 0; k < n.length; k += 3) { const l = Math.hypot(n[k], n[k + 1], n[k + 2]) || 1; n[k] /= l; n[k + 1] /= l; n[k + 2] /= l; }
  return n;
};

/** Wavefront OBJ text -> single merged geometry + material info. */
export function parseOBJ(text) {
  const pos = [], uv = [], nrm = [];
  const p = [], n = [], u = [], idx = [];
  const vmap = new Map();
  const matNames = [];
  let mtllib = null, curMat = null;
  const getVert = (a, b, c) => {
    const key = a + '/' + b + '/' + c;
    let vi = vmap.get(key);
    if (vi !== undefined) return vi;
    vi = p.length / 3;
    const pi = (a > 0 ? a - 1 : pos.length / 3 + a) * 3;
    p.push(pos[pi], pos[pi + 1], pos[pi + 2]);
    const ni = (c > 0 ? c - 1 : nrm.length / 3 + c) * 3;
    if (c) { n.push(nrm[ni], nrm[ni + 1], nrm[ni + 2]); } else n.push(0, 0, 0);
    const ti = (b > 0 ? b - 1 : uv.length / 2 + b) * 2;
    if (b) { u.push(uv[ti], uv[ti + 1]); } else u.push(0, 0);
    vmap.set(key, vi);
    return vi;
  };
  const lines = text.split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line[0] === '#') continue;
    const t = line.split(/\s+/);
    if (t[0] === 'v') pos.push(+t[1], +t[2], +t[3]);
    else if (t[0] === 'vt') uv.push(+t[1], +t[2]);
    else if (t[0] === 'vn') nrm.push(+t[1], +t[2], +t[3]);
    else if (t[0] === 'mtllib') mtllib = t.slice(1).join(' ');
    else if (t[0] === 'usemtl') { curMat = t.slice(1).join(' '); if (curMat && !matNames.includes(curMat)) matNames.push(curMat); }
    else if (t[0] === 'f') {
      const vs = t.slice(1);
      const parsed = vs.map(s => { const q = s.split('/'); return [parseInt(q[0], 10), q[1] ? parseInt(q[1], 10) : 0, q[2] ? parseInt(q[2], 10) : 0]; });
      // fan triangulation
      for (let i = 1; i < parsed.length - 1; i++) {
        const A = getVert(...parsed[0]), B = getVert(...parsed[i]), C = getVert(...parsed[i + 1]);
        idx.push(A, B, C);
      }
    }
  }
  const positions = new Float32Array(p), uvs = new Float32Array(u);
  let normals = new Float32Array(n);
  if (!nrm.length) normals = flatNormals(positions, new Uint32Array(idx));
  return { geometry: { positions, normals, uvs, indices: new Uint32Array(idx) }, materials: matNames, mtllib };
}

/** Wavefront MTL text -> { name: { color:[r,g,b], spec:[r,g,b], ns, mapKd } }. */
export function parseMTL(text) {
  const mats = {};
  let cur = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line[0] === '#') continue;
    const t = line.split(/\s+/);
    if (t[0] === 'newmtl') { cur = mats[t.slice(1).join(' ')] = { color: [0.8, 0.8, 0.8], spec: [1, 1, 1], ns: 32, mapKd: null }; }
    else if (!cur) continue;
    else if (t[0] === 'Kd') cur.color = [+t[1], +t[2], +t[3]].map(v => (isNaN(v) ? 0.8 : v));
    else if (t[0] === 'Ks') cur.spec = [+t[1] || 0, +t[2] || 0, +t[3] || 0];
    else if (t[0] === 'Ns') cur.ns = +t[1] || 32;
    else if (t[0] === 'map_Kd') cur.mapKd = t.slice(1).join(' ');
  }
  return mats;
}

/** STL (binary or ASCII) ArrayBuffer -> non-indexed triangle soup geometry. */
export function parseSTL(buf, asBuf = true) {
  const u8 = asBuf ? new Uint8Array(buf) : buf;
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const isBinary = u8.byteLength >= 84 && u8.byteLength === 84 + dv.getUint32(80, true) * 50;
  let P = [], N = [], UV = [], IDX = [];
  if (isBinary) {
    const nTri = dv.getUint32(80, true);
    for (let i = 0; i < nTri; i++) {
      const o = 84 + i * 50;
      const nx = dv.getFloat32(o, true), ny = dv.getFloat32(o + 4, true), nz = dv.getFloat32(o + 8, true);
      for (let k = 0; k < 3; k++) {
        const vo = o + 12 + k * 12;
        P.push(dv.getFloat32(vo, true), dv.getFloat32(vo + 4, true), dv.getFloat32(vo + 8, true));
        N.push(nx, ny, nz); UV.push(k === 1 ? 1 : 0, k === 2 ? 1 : 0);
      }
    }
  } else {
    const text = new TextDecoder().decode(u8);
    const vs = [];
    for (const line of text.split(/\r?\n/)) {
      const t = line.trim().split(/\s+/);
      if (t[0] === 'vertex') vs.push([+t[1], +t[2], +t[3]]);
      if (t[0] === 'facet' && t[1] === 'normal') { /* normals optional; facets collected via vertices */ }
      if (t[0] === 'endfacet') {
        if (vs.length >= 3) {
          P.push(...vs[0], ...vs[1], ...vs[2]); UV.push(0, 0, 1, 0, 1, 1); N.push(0, 0, 0, 0, 0, 0, 0, 0, 0);
        }
        vs.length = 0;
      }
    }
  }
  const positions = new Float32Array(P);
  const indices = new Uint32Array(positions.length / 3);
  for (let i = 0; i < indices.length; i++) indices[i] = i;
  let normals = new Float32Array(N);
  if (normals.length !== positions.length || [...normals].every(v => v === 0)) normals = flatNormals(positions, indices);
  return { positions, normals, uvs: new Float32Array(UV), indices };
}

/** PLY (ascii + binary_little_endian) -> geometry. Supports x/y/z, nx/ny/nz, s/t/u/v, face vertex_indices. */
export function parsePLY(buf) {
  const u8 = new Uint8Array(buf);
  let p = 0;
  const nl = () => { let e = p; while (e < u8.length && u8[e] !== 10) e++; const s = new TextDecoder('latin1').decode(u8.subarray(p, Math.max(p, e))).trim(); p = e + 1; return s; };
  if (nl() !== 'ply') throw new Error('PLY: bad magic');
  let format = 'ascii', nV = 0, nF = 0;
  const props = [];
  let elem = null;
  for (let guard = 0; guard < 200; guard++) {
    const line = nl();
    const t = line.split(/\s+/);
    if (t[0] === 'format') format = t[1];
    else if (t[0] === 'element') { elem = t[1]; if (elem === 'vertex') nV = +t[2]; else if (elem === 'face') nF = +t[2]; }
    else if (t[0] === 'property' && elem === 'vertex') props.push({ type: t[1], name: t[2] });
    else if (t[0] === 'end_header') break;
  }
  const readVerts = (readVal, listLen) => {
    const P = [], N = [], U = [];
    for (let i = 0; i < nV; i++) {
      let x = 0, y = 0, z = 0, nx = 0, ny = 0, nz = 0, u = 0, v = 0;
      for (const pr of props) {
        const val = readVal(pr.type);
        if (pr.name === 'x') x = val; else if (pr.name === 'y') y = val; else if (pr.name === 'z') z = val;
        else if (pr.name === 'nx') nx = val; else if (pr.name === 'ny') ny = val; else if (pr.name === 'nz') nz = val;
        else if (pr.name === 's' || pr.name === 'u') u = val; else if (pr.name === 't' || pr.name === 'v') v = val;
      }
      P.push(x, y, z); N.push(nx, ny, nz); U.push(u, v);
    }
    return { P, N, U };
  };
  const readFaces = (readVal, readCount) => {
    const idx = [];
    for (let i = 0; i < nF; i++) {
      const cnt = readCount();
      const vs = [];
      for (let k = 0; k < cnt; k++) vs.push(readVal('int'));
      for (let k = 1; k < cnt - 1; k++) idx.push(vs[0], vs[k], vs[k + 1]);
    }
    return idx;
  };
  let P, N, U, idx;
  if (format === 'ascii') {
    let bufTxt = new TextDecoder().decode(u8.subarray(p));
    const rows = bufTxt.trim().split(/\r?\n/).map(r => r.trim().split(/\s+/));
    let r = 0;
    P = []; N = []; U = [];
    for (let i = 0; i < nV && r < rows.length; i++, r++) {
      let x = 0, y = 0, z = 0, nx = 0, ny = 0, nz = 0, u = 0, v = 0;
      let c = 0;
      for (const pr of props) {
        const val = +rows[r][c++];
        if (pr.name === 'x') x = val; else if (pr.name === 'y') y = val; else if (pr.name === 'z') z = val;
        else if (pr.name === 'nx') nx = val; else if (pr.name === 'ny') ny = val; else if (pr.name === 'nz') nz = val;
        else if (pr.name === 's' || pr.name === 'u') u = val; else if (pr.name === 't' || pr.name === 'v') v = val;
      }
      P.push(x, y, z); N.push(nx, ny, nz); U.push(u, v);
    }
    idx = [];
    for (let i = 0; i < nF && r < rows.length; i++, r++) {
      const cnt = +rows[r][0];
      const vs = rows[r].slice(1, 1 + cnt).map(Number);
      for (let k = 1; k < cnt - 1; k++) idx.push(vs[0], vs[k], vs[k + 1]);
    }
  } else {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const sizes = { char: 1, int8: 1, uchar: 1, uint8: 1, short: 2, int16: 2, ushort: 2, uint16: 2, int: 4, int32: 4, uint: 4, uint32: 4, float: 4, float32: 4, double: 8 };
    const rv = (type) => {
      const sz = sizes[type] || 4;
      let v;
      if (type === 'char' || type === 'int8') v = dv.getInt8(p);
      else if (type === 'uchar' || type === 'uint8') v = dv.getUint8(p);
      else if (type === 'short' || type === 'int16') v = dv.getInt16(p, true);
      else if (type === 'ushort' || type === 'uint16') v = dv.getUint16(p, true);
      else if (type === 'int' || type === 'int32') v = dv.getInt32(p, true);
      else if (type === 'uint' || type === 'uint32') v = dv.getUint32(p, true);
      else if (type === 'double') v = dv.getFloat64(p, true);
      else v = dv.getFloat32(p, true);
      p += sz;
      return v;
    };
    const vv = readVerts(rv);
    P = vv.P; N = vv.N; U = vv.U;
    const rc = () => { const cnt = dv.getUint8(p); p += 1; return cnt; };
    idx = [];
    for (let i = 0; i < nF; i++) {
      const cnt = rc();
      const vs = [];
      for (let k = 0; k < cnt; k++) vs.push(rv('int'));
      for (let k = 1; k < cnt - 1; k++) idx.push(vs[0], vs[k], vs[k + 1]);
    }
  }
  const positions = new Float32Array(P), indices = new Uint32Array(idx);
  let normals = new Float32Array(N);
  if (normals.length !== positions.length || [...normals].every(v => v === 0)) normals = flatNormals(positions, indices);
  return { positions, normals, uvs: new Float32Array(U), indices };
}
