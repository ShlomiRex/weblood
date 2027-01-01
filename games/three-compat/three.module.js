// games/three-compat/three.module.js — weblood-backed THREE compatibility layer.
// Served by sw-three.js in place of https://unpkg.com/three@0.160.0/build/three.module.js so that
// unmodified three.js games (e.g. games/sunny-meadow/index.html) run on weblood.
// The game sources are never edited; anything the shim cannot emulate is an engine gap (docs/GAME_CHALLENGE.md).
import { Weblood, ABI } from 'http://127.0.0.1:8131/host/web/wl.js';
import * as G from 'http://127.0.0.1:8131/host/web/wl_geo.js';

export const REVISION = '160-weblood-compat';
// three r160 lights are physically based (BRDF divides by PI); weblood host lighting does not -> convert.
const INV_PI = 1 / Math.PI;
// harness diagnostics (also used by the benchmark/probe scripts)
globalThis.__threeCompat = globalThis.__threeCompat || { errors: [], gaps: [], frames: 0, renderer: null, engine: null, stats: { adds: 0, addMs: 0, ents: 0, geos: 0, mats: 0, syncMs: 0, renderMs: 0, lastN: 0 } };
addEventListener('error', (e) => globalThis.__threeCompat.errors.push(String(e.message || e.error)));
addEventListener('unhandledrejection', (e) => globalThis.__threeCompat.errors.push('rejection: ' + String(e.reason && (e.reason.stack || e.reason))));
export const FrontSide = 0, BackSide = 1, DoubleSide = 2;
export const NoBlending = 0, AdditiveBlending = 1, NormalBlending = 2;
export const PCFShadowMap = 1, PCFSoftShadowMap = 2, VSMShadowMap = 3;
export const NoToneMapping = 0, LinearToneMapping = 1, ReinhardToneMapping = 2, ACESFilmicToneMapping = 4;

// ── math ────────────────────────────────────────────────────────────────────
export class Vector3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; this.isVector3 = true; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  setX(x) { this.x = x; return this; } setY(y) { this.y = y; return this; } setZ(z) { this.z = z; return this; }
  setScalar(s) { this.x = this.y = this.z = s; return this; }
  copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
  clone() { return new Vector3(this.x, this.y, this.z); }
  add(v) { this.x += v.x; this.y += v.y; this.z += v.z; return this; }
  addScalar(s) { this.x += s; this.y += s; this.z += s; return this; }
  addVectors(a, b) { this.x = a.x + b.x; this.y = a.y + b.y; this.z = a.z + b.z; return this; }
  addScaledVector(v, s) { this.x += v.x * s; this.y += v.y * s; this.z += v.z * s; return this; }
  subScaledVector(v, s) { this.x -= v.x * s; this.y -= v.y * s; this.z -= v.z * s; return this; }
  setFromSpherical(s) { const r = Math.sin(s.phi) * s.radius; this.x = r * Math.sin(s.theta); this.y = Math.cos(s.phi) * s.radius; this.z = r * Math.cos(s.theta); return this; }
  applyAxisAngle(axis, a) { const q = { x: axis.x * Math.sin(a/2), y: axis.y * Math.sin(a/2), z: axis.z * Math.sin(a/2), w: Math.cos(a/2) }; return this.applyQuaternion(q); }
  clampLength(mn, mx) { const l = this.length() || 1; return this.multiplyScalar(Math.max(mn, Math.min(mx, l)) / l); }
  setFromMatrixColumn(m, i) { const o = i * 4; this.x = m[o]; this.y = m[o+1]; this.z = m[o+2]; return this; }
  project(cam) { return this; }
  unproject(cam) { return this; }
  min(v) { this.x = Math.min(this.x, v.x); this.y = Math.min(this.y, v.y); this.z = Math.min(this.z, v.z); return this; }
  max(v) { this.x = Math.max(this.x, v.x); this.y = Math.max(this.y, v.y); this.z = Math.max(this.z, v.z); return this; }
  sub(v) { this.x -= v.x; this.y -= v.y; this.z -= v.z; return this; }
  subVectors(a, b) { this.x = a.x - b.x; this.y = a.y - b.y; this.z = a.z - b.z; return this; }
  multiplyScalar(s) { this.x *= s; this.y *= s; this.z *= s; return this; }
  divideScalar(s) { s = s || 1; return this.multiplyScalar(1 / s); }
  negate() { return this.multiplyScalar(-1); }
  length() { return Math.hypot(this.x, this.y, this.z); }
  lengthSq() { return this.x * this.x + this.y * this.y + this.z * this.z; }
  normalize() { const l = this.length() || 1; return this.multiplyScalar(1 / l); }
  setLength(l) { return this.normalize().multiplyScalar(l); }
  distanceTo(v) { return Math.hypot(this.x - v.x, this.y - v.y, this.z - v.z); }
  distanceToSquared(v) { const dx = this.x - v.x, dy = this.y - v.y, dz = this.z - v.z; return dx * dx + dy * dy + dz * dz; }
  dot(v) { return this.x * v.x + this.y * v.y + this.z * v.z; }
  cross(v) { const ax = this.x, ay = this.y, az = this.z; this.x = ay * v.z - az * v.y; this.y = az * v.x - ax * v.z; this.z = ax * v.y - ay * v.x; return this; }
  crossVectors(a, b) { return this.set(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x); }
  lerp(v, t) { this.x += (v.x - this.x) * t; this.y += (v.y - this.y) * t; this.z += (v.z - this.z) * t; return this; }
  lerpVectors(a, b, t) { return this.set(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t); }
  applyQuaternion(q) { const x = this.x, y = this.y, z = this.z; const qx = q.x, qy = q.y, qz = q.z, qw = q.w;
    const ix = qw * x + qy * z - qz * y, iy = qw * y + qz * x - qx * z, iz = qw * z + qx * y - qy * x, iw = -qx * x - qy * y - qz * z;
    this.x = ix * qw + iw * -qx + iy * -qz - iz * -qy; this.y = iy * qw + iw * -qy + iz * -qx - ix * -qz; this.z = iz * qw + iw * -qz + ix * -qy - iy * -qx; return this; }
  fromBufferAttribute(a, i) { const n = a.itemSize || 3; this.x = a.getX ? a.getX(i) : a.array[i * n]; this.y = a.getY ? a.getY(i) : a.array[i * n + 1]; this.z = a.getZ ? a.getZ(i) : a.array[i * n + 2]; return this; }
  applyMatrix3(m) { const e = m; const x = this.x, y = this.y, z = this.z; this.x = e[0]*x + e[3]*y + e[6]*z; this.y = e[1]*x + e[4]*y + e[7]*z; this.z = e[2]*x + e[5]*y + e[8]*z; return this; }
  applyMatrix4(m) { const e = m; const x = this.x, y = this.y, z = this.z; const w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]);
    this.x = (e[0] * x + e[4] * y + e[8] * z + e[12]) * w; this.y = (e[1] * x + e[5] * y + e[9] * z + e[13]) * w; this.z = (e[2] * x + e[6] * y + e[10] * z + e[14]) * w; return this; }
  copyFromArray(a, o = 0) { this.x = a[o]; this.y = a[o + 1]; this.z = a[o + 2]; return this; }
  toArray(a = [], o = 0) { a[o] = this.x; a[o + 1] = this.y; a[o + 2] = this.z; return a; }
  equals(v) { return this.x === v.x && this.y === v.y && this.z === v.z; }
}
export class Vector2 {
  constructor(x = 0, y = 0) { this.x = x; this.y = y; this.isVector2 = true; }
  set(x, y) { this.x = x; this.y = y; return this; }
  copy(v) { this.x = v.x; this.y = v.y; return this; }
  clone() { return new Vector2(this.x, this.y); }
}
export class Quaternion {
  constructor(x = 0, y = 0, z = 0, w = 1) { this.x = x; this.y = y; this.z = z; this.w = w; this.isQuaternion = true; }
  set(x, y, z, w) { this.x = x; this.y = y; this.z = z; this.w = w; return this; }
  copy(q) { this.x = q.x; this.y = q.y; this.z = q.z; this.w = q.w; return this; }
  clone() { return new Quaternion(this.x, this.y, this.z, this.w); }
  identity() { this.x = this.y = this.z = 0; this.w = 1; return this; }
  setFromAxisAngle(axis, angle) { const h = angle / 2, s = Math.sin(h); this.x = axis.x * s; this.y = axis.y * s; this.z = axis.z * s; this.w = Math.cos(h); return this; }
  setFromEuler(e) { const q = eulerToQuat(e.x, e.y, e.z, e.order || e._order); return this.set(q[0], q[1], q[2], q[3]); }
  setFromRotationMatrix(m) {
    const e = m, m11 = e[0], m12 = e[4], m13 = e[8], m21 = e[1], m22 = e[5], m23 = e[9], m31 = e[2], m32 = e[6], m33 = e[10], tr = m11 + m22 + m33;
    if (tr > 0) { const s = 0.5 / Math.sqrt(tr + 1.0); this.w = 0.25 / s; this.x = (m32 - m23) * s; this.y = (m13 - m31) * s; this.z = (m21 - m12) * s; }
    else if (m11 > m22 && m11 > m33) { const s = 2.0 * Math.sqrt(1.0 + m11 - m22 - m33); this.w = (m32 - m23) / s; this.x = 0.25 * s; this.y = (m12 + m21) / s; this.z = (m13 + m31) / s; }
    else if (m22 > m33) { const s = 2.0 * Math.sqrt(1.0 + m22 - m11 - m33); this.w = (m13 - m31) / s; this.x = (m12 + m21) / s; this.y = 0.25 * s; this.z = (m23 + m32) / s; }
    else { const s = 2.0 * Math.sqrt(1.0 + m33 - m11 - m22); this.w = (m21 - m12) / s; this.x = (m13 + m31) / s; this.y = (m23 + m32) / s; this.z = 0.25 * s; }
    return this;
  }
  multiply(q) { return this.multiplyQuaternions(this, q); }
  premultiply(q) { return this.multiplyQuaternions(q, this); }
  multiplyQuaternions(a, b) { const r = quatMul(a, b); this.x = r.x; this.y = r.y; this.z = r.z; this.w = r.w; return this; }
  normalize() { const l = Math.hypot(this.x, this.y, this.z, this.w) || 1; this.x /= l; this.y /= l; this.z /= l; this.w /= l; return this; }
  conjugate() { this.x = -this.x; this.y = -this.y; this.z = -this.z; return this; }
  invert() { this.conjugate(); const l2 = this.x*this.x + this.y*this.y + this.z*this.z + this.w*this.w || 1; return this.set(this.x/l2, this.y/l2, this.z/l2, this.w/l2); }
  slerp(qb, t) {
    const a = this, b = qb; let cos = a.x*b.x + a.y*b.y + a.z*b.z + a.w*b.w;
    if (cos < 0) { cos = -cos; b = { x: -qb.x, y: -qb.y, z: -qb.z, w: -qb.w }; } else b = qb;
    if (cos > 0.9995) { this.x += (b.x - a.x) * t; this.y += (b.y - a.y) * t; this.z += (b.z - a.z) * t; this.w += (b.w - a.w) * t; return this.normalize(); }
    const th = Math.acos(cos), s = Math.sin(th), w1 = Math.sin((1 - t) * th) / s, w2 = Math.sin(t * th) / s;
    this.x = a.x*w1 + b.x*w2; this.y = a.y*w1 + b.y*w2; this.z = a.z*w1 + b.z*w2; this.w = a.w*w1 + b.w*w2; return this;
  }
  angleTo(q) { const d = Math.abs(this.x*q.x + this.y*q.y + this.z*q.z + this.w*q.w); return 2 * Math.acos(Math.min(1, d)); }
  rotateTowards(q, t) { return this.slerp(q, t); }
}
export class Vector4 {
  constructor(x = 0, y = 0, z = 0, w = 1) { this.x = x; this.y = y; this.z = z; this.w = w; this.isVector4 = true; }
  set(x, y, z, w) { this.x = x; this.y = y; this.z = z; this.w = w; return this; }
  copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; this.w = v.w; return this; }
  clone() { return new Vector4(this.x, this.y, this.z, this.w); }
  add(v) { this.x += v.x; this.y += v.y; this.z += v.z; this.w += v.w; return this; }
  sub(v) { this.x -= v.x; this.y -= v.y; this.z -= v.z; this.w -= v.w; return this; }
  addScaledVector(v, s) { this.x += v.x * s; this.y += v.y * s; this.z += v.z * s; this.w += v.w * s; return this; }
  subScaledVector(v, s) { this.x -= v.x * s; this.y -= v.y * s; this.z -= v.z * s; this.w -= v.w * s; return this; }
  multiplyScalar(s) { this.x *= s; this.y *= s; this.z *= s; this.w *= s; return this; }
  divideScalar(s) { return this.multiplyScalar(1 / s); }
  length() { return Math.hypot(this.x, this.y, this.z, this.w); }
  lengthSq() { return this.x*this.x + this.y*this.y + this.z*this.z + this.w*this.w; }
  normalize() { const l = this.length() || 1; return this.multiplyScalar(1 / l); }
  dot(v) { return this.x*v.x + this.y*v.y + this.z*v.z + this.w*v.w; }
  lerp(v, a) { this.x += (v.x - this.x) * a; this.y += (v.y - this.y) * a; this.z += (v.z - this.z) * a; this.w += (v.w - this.w) * a; return this; }
  applyMatrix4(m) { const e = m, x = this.x, y = this.y, z = this.z, w = this.w; const ww = 1 / (e[3]*x + e[7]*y + e[11]*z + e[15]) || 1; this.x = (e[0]*x + e[4]*y + e[8]*z + e[12]) * ww; this.y = (e[1]*x + e[5]*y + e[9]*z + e[13]) * ww; this.z = (e[2]*x + e[6]*y + e[10]*z + e[14]) * ww; this.w = ww; return this; }
  fromArray(a, off = 0) { this.x = a[off]; this.y = a[off+1]; this.z = a[off+2]; this.w = a[off+3]; return this; }
  toArray(a = [], off = 0) { a[off] = this.x; a[off+1] = this.y; a[off+2] = this.z; a[off+3] = this.w; return a; }
  setScalar(s) { this.x = this.y = this.z = this.w = s; return this; }
  equals(v) { return this.x === v.x && this.y === v.y && this.z === v.z && this.w === v.w; }
}
export class Color {
  constructor(r, g, b) { this.isColor = true; this.r = 1; this.g = 1; this.b = 1; if (r !== undefined) this.set(r, g, b); }
  set(r, g, b) {
    if (g !== undefined) { this.r = r; this.g = g; this.b = b; return this; }
    if (typeof r === 'number') { this.setHex(r); return this; }
    if (typeof r === 'string') return this.setStyle(r);
    if (r && r.isColor) { this.r = r.r; this.g = r.g; this.b = r.b; return this; }
    return this;
  }
  getRGB(t = {}) { t.r = this.r; t.g = this.g; t.b = this.b; return t; }
  setRGB(r, g, b, cs) { this.r = r; this.g = g; this.b = b; return this; }
  getHex() { return (Math.round(Math.min(1, Math.max(0, this.r)) * 255) << 16) ^ (Math.round(Math.min(1, Math.max(0, this.g)) * 255) << 8) ^ Math.round(Math.min(1, Math.max(0, this.b)) * 255); }
  getHexString() { return ('000000' + this.getHex().toString(16)).slice(-6); }
  setHex(h) { h = Math.floor(h); this.r = ((h >> 16) & 255) / 255; this.g = ((h >> 8) & 255) / 255; this.b = (h & 255) / 255; return this; }
  setHSL(h, s, l) {
    h = ((h % 1) + 1) % 1; s = Math.max(0, Math.min(1, s)); l = Math.max(0, Math.min(1, l));
    if (s === 0) { this.r = this.g = this.b = l; return this; }
    const q = l <= 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    const f = (t) => { t = ((t % 1) + 1) % 1; if (t < 1 / 6) return p + (q - p) * 6 * t; if (t < 0.5) return q; if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6; return p; };
    this.r = f(h + 1 / 3); this.g = f(h); this.b = f(h - 1 / 3);
    return this;
  }
  getHSL(t = { h: 0, s: 0, l: 0 }) {
    const r = this.r, g = this.g, b = this.b, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
    if (mx === mn) { t.h = 0; t.s = 0; t.l = l; return t; }
    const d = mx - mn; t.s = l <= 0.5 ? d / (mx + mn) : d / (2 - mx - mn);
    t.h = mx === r ? ((g - b) / d + (g < b ? 6 : 0)) / 6 : mx === g ? ((b - r) / d + 2) / 6 : ((r - g) / d + 4) / 6;
    t.l = l; return t;
  }
  offsetHSL(h, s, l) { const t = this.getHSL(); return this.setHSL(t.h + h, t.s + s, t.l + l); }
  lerp(c, a) { this.r += (c.r - this.r) * a; this.g += (c.g - this.g) * a; this.b += (c.b - this.b) * a; return this; }
  copy(c) { this.r = c.r; this.g = c.g; this.b = c.b; return this; }
  clone() { const c = new Color(); return c.copy(this); }
  setStyle(s) {
    s = String(s).trim();
    if (s[0] === '#') { let h = s.slice(1); if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2]; return this.setHex(parseInt(h, 16)); }
    const m = s.match(/rgba?\(([^)]+)\)/); if (m) { const p = m[1].split(',').map(Number); this.r = p[0] / 255; this.g = p[1] / 255; this.b = p[2] / 255; return this; }
    return this;
  }
  setRGB(r, g, b) { this.r = r; this.g = g; this.b = b; return this; }
  getHex() { return (Math.round(this.r * 255) << 16) ^ (Math.round(this.g * 255) << 8) ^ Math.round(this.b * 255); }
  getHexString() { return this.getHex().toString(16).padStart(6, '0'); }
  copy(c) { this.r = c.r; this.g = c.g; this.b = c.b; return this; }
  clone() { return new Color().copy(this); }
  multiplyScalar(s) { this.r *= s; this.g *= s; this.b *= s; return this; }
  add(c) { this.r += c.r; this.g += c.g; this.b += c.b; return this; }
  addScalar(s) { this.r += s; this.g += s; this.b += s; return this; }
  lerp(c, t) { this.r += (c.r - this.r) * t; this.g += (c.g - this.g) * t; this.b += (c.b - this.b) * t; return this; }
  toArray(a = [], o = 0) { a[o] = this.r; a[o + 1] = this.g; a[o + 2] = this.b; return a; }
  equals(c) { return this.r === c.r && this.g === c.g && this.b === c.b; }
  offsetHSL() { return this; }
}
export const MathUtils = {
  clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
  lerp: (a, b, t) => a + (b - a) * t,
  degToRad: (d) => d * Math.PI / 180, radToDeg: (r) => r * 180 / Math.PI,
  randFloat: (a, b) => a + Math.random() * (b - a),
  randFloatSpread: (r) => r * (0.5 - Math.random()),
  randInt: (a, b) => Math.floor(a + Math.random() * (b - a + 1)),
  euclideanModulo: (n, m) => ((n % m) + m) % m,
  damp: (x, y, l, dt) => MathUtils.lerp(x, y, 1 - Math.exp(-l * dt)),
  smoothstep: (x, a, b) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); },
  generateUUID: () => (Math.random().toString(16) + Date.now().toString(16)).padEnd(12, '0').slice(0, 12),
};
export class Clock {
  constructor(autoStart = true) { this.autoStart = autoStart; this.startTime = 0; this.oldTime = 0; this.elapsedTime = 0; this.running = false; if (autoStart) this.start(); }
  start() { this.startTime = performance.now(); this.oldTime = this.startTime; this.elapsedTime = 0; this.running = true; }
  getDelta() { let diff = 0; if (this.autoStart && !this.running) { this.start(); return 0; }
    if (this.running) { const n = performance.now(); diff = (n - this.oldTime) / 1000; this.oldTime = n; this.elapsedTime += diff; } return diff; }
  getElapsedTime() { this.getDelta(); return this.elapsedTime; }
}

// ── scene graph ─────────────────────────────────────────────────────────────
let _oid = 0;
export class EventDispatcher {
  addEventListener(type, listener) {
    if (!listener) return; if (!this._listeners) this._listeners = {};
    const l = (this._listeners[type] || (this._listeners[type] = []));
    if (l.indexOf(listener) < 0) l.push(listener);
  }
  hasEventListener(type, listener) { const l = this._listeners && this._listeners[type]; return !!l && l.indexOf(listener) >= 0; }
  removeEventListener(type, listener) { const l = this._listeners && this._listeners[type]; if (!l) return; const i = l.indexOf(listener); if (i >= 0) l.splice(i, 1); }
  dispatchEvent(event) {
    const l = this._listeners && this._listeners[event.type]; if (!l || !l.length) return;
    event.target = this;
    for (const fn of l.slice()) { try { fn.call(this, event); } catch (e) { console.error('[three-compat] event listener error:', e); } }
  }
}
EventDispatcher.prototype.on = EventDispatcher.prototype.addEventListener;
EventDispatcher.prototype.off = EventDispatcher.prototype.removeEventListener;

export class Object3D extends EventDispatcher {
  constructor() {
    super();
    this.id = ++_oid; this.uuid = MathUtils.generateUUID(); this.name = ''; this.type = 'Object3D';
    this.position = new Vector3(); this.rotation = { x: 0, y: 0, z: 0, _order: 'XYZ', set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }, setFromQuaternion() {}, copy(r) { this.x = r.x; this.y = r.y; this.z = r.z; return this; } };
    this.scale = new Vector3(1, 1, 1); this.up = new Vector3(0, 1, 0);
    this.children = []; this.parent = null; this.visible = true; this.userData = {};
    this.castShadow = false; this.receiveShadow = false; this.frustumCulled = true; this.renderOrder = 0;
    this.matrix = new Matrix4(); this.matrixWorld = new Matrix4(); this.quaternion = { x: 0, y: 0, z: 0, w: 1 }; this.layers = new Layers(); this.frustumCulled = true;
    this._target = null; this._wp = new Vector3(); this._wq = [0, 0, 0, 1]; this._ws = new Vector3(1, 1, 1);
  }
  onBeforeRender() { } onAfterRender() { }
  add(...objs) { for (const o of objs.flat()) { if (!o) continue; if (o.parent) o.parent.remove(o); o.parent = this; this.children.push(o); if (o.dispatchEvent) o.dispatchEvent({ type: 'added', object: o, parent: this }); } return this; }
  remove(...objs) { for (const o of objs) { const i = this.children.indexOf(o); if (i >= 0) { this.children.splice(i, 1); o.parent = null; if (o.dispatchEvent) o.dispatchEvent({ type: 'removed', object: o, parent: this }); } } return this; }
  traverse(fn) { fn(this); for (const c of this.children) c.traverse(fn); }
  traverseVisible(fn) { if (!this.visible) return; fn(this); for (const c of this.children) c.traverseVisible(fn); }
  lookAt(x, y, z) {
    const t = (x && x.isVector3) ? x : new Vector3(x, y, z);
    // world position of this object is resolved on sync; store target and approximate rotation
    this._target = new Vector3().copy(t);
    const p = this._parentWorldPos ? this._parentWorldPos() : this.position;
    const dx = t.x - p.x, dy = t.y - p.y, dz = t.z - p.z;
    this.rotation.y = Math.atan2(dx, dz);
    this.rotation.x = -Math.atan2(dy, Math.hypot(dx, dz));
    return this;
  }
  rotateX(a) { this.rotation.x += a; return this; } rotateY(a) { this.rotation.y += a; return this; } rotateZ(a) { this.rotation.z += a; return this; }
  translateY(d) { this.position.y += d; return this; } translateZ(d) { this.position.z += d; return this; } translateX(d) { this.position.x += d; return this; }
  clone(recursive = true) {
    const C = this.constructor;
    let o;
    if (C === Mesh) o = new Mesh(this.geometry, this.material);
    else if (C === Points) o = new Points(this.geometry, this.material);
    else if (C === Line) o = new Line(this.geometry, this.material);
    else if (C === Group) o = new Group();
    else if (C === Scene) o = new Scene();
    else o = new Object3D();
    o.name = this.name;
    o.position.copy(this.position);
    o.rotation.x = this.rotation.x; o.rotation.y = this.rotation.y; o.rotation.z = this.rotation.z;
    o.scale.copy(this.scale);
    o.visible = this.visible; o.castShadow = this.castShadow; o.receiveShadow = this.receiveShadow;
    o.userData = Object.assign({}, this.userData);
    if (recursive) for (const c of this.children) o.add(c.clone(true));
    return o;
  }
  clear() { while (this.children.length) this.remove(this.children[this.children.length - 1]); return this; }
  removeFromParent() { if (this.parent) this.parent.remove(this); return this; }
  updateWorldMatrix(updateParents = false, updateChildren = false) {
    this._syncWorld();
    const q = this._wq;
    this.matrixWorld.compose({ x: this._wp.x, y: this._wp.y, z: this._wp.z }, { x: q[0], y: q[1], z: q[2], w: q[3] }, { x: this._ws.x, y: this._ws.y, z: this._ws.z });
    if (updateChildren) for (const c of this.children) c.updateWorldMatrix(false, true);
    return this;
  }
  updateMatrixWorld(force) {
    this._syncWorld();
    const q = eulerToQuat(this.rotation.x, this.rotation.y, this.rotation.z, false) || null;
    const qq = q ? { x: q[0], y: q[1], z: q[2], w: q[3] } : this.quaternion;
    this.quaternion.x = qq.x; this.quaternion.y = qq.y; this.quaternion.z = qq.z; this.quaternion.w = qq.w;
    this.matrix.compose(this.position, this.quaternion, this.scale);
    if (this.parent && this.parent.matrixWorld) this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix);
    else this.matrixWorld.copy(this.matrix);
    if (force !== false) for (const c of this.children) c.updateMatrixWorld(force);
    return this;
  }
  updateMatrix() { return this; }
  getWorldPosition(t = new Vector3()) { this._syncWorld(); return t.copy(this._wp); }
  getWorldDirection(t = new Vector3()) { return t.set(0, 0, -1); }
  localToWorld(v) { return v; } worldToLocal(v) { return v; }
  _syncWorld() {
    const p = this.parent;
    const lx = this.position.x, ly = this.position.y, lz = this.position.z;
    const sx = this.scale.x, sy = this.scale.y, sz = this.scale.z;
    const r = this.rotation, qp = this.quaternion || { x: 0, y: 0, z: 0, w: 1 };
    const ord = r.order || r._order || 'XYZ';
    const es = r.x + ',' + r.y + ',' + r.z + ',' + ord;
    const q0 = [qp.x, qp.y, qp.z, qp.w];
    const qs0 = q0.join(',');
    let qx, qy, qz, qw;
    const eulerZero = !r.x && !r.y && !r.z;
    const quatIdentity = q0[0] === 0 && q0[1] === 0 && q0[2] === 0 && q0[3] === 1;
    if ((this._lastEuler === undefined && !eulerZero && quatIdentity) || (this._lastEuler !== undefined && es === this._lastEuler && qs0 !== this._lastQuat)) {
      qx = q0[0]; qy = q0[1]; qz = q0[2]; qw = q0[3];      // quaternion edited externally (GLTF node quaternion)
    } else if (this._lastEuler === undefined && eulerZero && !quatIdentity) {
      qx = q0[0]; qy = q0[1]; qz = q0[2]; qw = q0[3];      // loader-set quaternion on an untouched euler
    } else {
      [qx, qy, qz, qw] = eulerToQuat(r.x, r.y, r.z, ord);
      qp.x = qx; qp.y = qy; qp.z = qz; qp.w = qw;
    }
    this._lastEuler = es; this._lastQuat = qx + ',' + qy + ',' + qz + ',' + qw;
    if (!p) { this._wp.set(lx, ly, lz); this._wq = [qx, qy, qz, qw]; this._ws.set(sx, sy, sz); return; }
    p._syncWorld();
    const pw = p._wp, pq = { x: p._wq[0], y: p._wq[1], z: p._wq[2], w: p._wq[3] };
    const v = new Vector3(lx, ly, lz).applyQuaternion(pq);   // own scale does NOT scale own translation (T*R*S, parent scale applies via _ws)
    this._wp.set(pw.x + v.x, pw.y + v.y, pw.z + v.z);
    const wq = quatMul(pq, { x: qx, y: qy, z: qz, w: qw });
    this._wq = [wq.x, wq.y, wq.z, wq.w];
    this._ws.set(p._ws.x * sx, p._ws.y * sy, p._ws.z * sz);
  }
}
function eulerToQuat(x, y, z, order) {
  const qx = [Math.sin(x / 2), 0, 0, Math.cos(x / 2)], qy = [0, Math.sin(y / 2), 0, Math.cos(y / 2)], qz = [0, 0, Math.sin(z / 2), Math.cos(z / 2)];
  const o = order || 'XYZ';
  let a, b, c;
  if (o === 'YXZ') { a = qy; b = qx; c = qz; }
  else if (o === 'ZXY') { a = qz; b = qx; c = qy; }
  else if (o === 'ZYX') { a = qz; b = qy; c = qx; }
  else if (o === 'YZX') { a = qy; b = qz; c = qx; }
  else if (o === 'XZY') { a = qx; b = qz; c = qy; }
  else { a = qx; b = qy; c = qz; }
  const qa = { x: a[0], y: a[1], z: a[2], w: a[3] }, qb = { x: b[0], y: b[1], z: b[2], w: b[3] }, qc = { x: c[0], y: c[1], z: c[2], w: c[3] };
  const r = quatMul(quatMul(qa, qb), qc);
  return [r.x, r.y, r.z, r.w];
}
function quatMul(a, b) {
  return { x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y, y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w, w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z };
}
export class LOD extends Object3D {
  constructor() { super(); this.type = 'LOD'; this.isLOD = true; this.levels = []; }
  addLevel(object, distance = 0, opts) { this.levels.push({ object, distance, hybrid: false }); if (this.levels.length === 1) this.add(object); return this; }
  removeLevel(i) { const l = this.levels.splice(i, 1)[0]; if (l) this.remove(l.object); return this; }
  getObjectForDistance() { return this.levels[0] ? this.levels[0].object : null; }
  getCurrentLevel() { return 0; }
  update() {}
  raycast() {}
}
export class Group extends Object3D { constructor() { super(); this.type = 'Group'; this.isGroup = true; } }
export class Scene extends Object3D {
  constructor() { super(); this.type = 'Scene'; this.isScene = true; this.background = null; this.fog = null; this.environment = null; }
}
export class Camera extends Object3D { constructor() { super(); this.type = 'Camera'; this.isCamera = true; this.matrixWorldInverse = new Matrix4(); this.projectionMatrix = new Matrix4(); this.layers = new Layers(); } }
export class PerspectiveCamera extends Object3D {
  constructor(fov = 50, aspect = 1, near = 0.1, far = 2000) { super(); this.type = 'PerspectiveCamera'; this.isCamera = true; this.fov = fov; this.aspect = aspect; this.near = near; this.far = far; this.zoom = 1; this._lookOrigin = null; }
  updateProjectionMatrix() { return this; }
  lookAt(x, y, z) { super.lookAt(x, y, z); const t = (x && x.isVector3) ? x : new Vector3(x, y, z); this._lookTarget = t.clone(); return this; }
}
export class OrthographicCamera extends Object3D {
  constructor(left = -1, right = 1, top = 1, bottom = -1, near = 0.1, far = 2000) { super(); this.isCamera = true; this.left = left; this.right = right; this.top = top; this.bottom = bottom; this.near = near; this.far = far; }
  updateProjectionMatrix() { return this; }
}

// ── geometry ────────────────────────────────────────────────────────────────
export class BufferAttribute {
  constructor(array, itemSize, normalized = false) { this.array = array; this.itemSize = itemSize; this.normalized = !!normalized; this.count = array ? array.length / itemSize : 0; this.updateRanges = []; this.needsUpdate = false; this.usage = 0; }
  setXYZ(i, x, y, z) { const o = i * this.itemSize; this.array[o] = x; this.array[o + 1] = y; this.array[o + 2] = z; return this; }
  set(i, x, y, z) { return arguments.length === 2 ? this.setX(i, x) : this.setXYZ(i, x, y, z); }
  addUpdateRange(start, count) { this.updateRanges.push({ start, count }); return this; }
  clearUpdateRanges() { this.updateRanges.length = 0; return this; }
  setUsage(u) { this.usage = u; return this; }
  setNeedsUpdate() { this.needsUpdate = true; }
  getX(i) { return this.array[i * this.itemSize]; }
  getY(i) { return this.array[i * this.itemSize + 1]; }
  getZ(i) { return this.array[i * this.itemSize + 2]; }
  getW(i) { return this.array[i * this.itemSize + 3]; }
  setW(i, w) { this.array[i * this.itemSize + 3] = w; return this; }
  setX(i, x) { this.array[i * this.itemSize] = x; return this; }
  setY(i, y) { this.array[i * this.itemSize + 1] = y; return this; }
  setZ(i, z) { this.array[i * this.itemSize + 2] = z; return this; }
  getX(i) { return this.array[i * this.itemSize]; } getY(i) { return this.array[i * this.itemSize + 1]; } getZ(i) { return this.array[i * this.itemSize + 2]; }
}
export class Float32BufferAttribute extends BufferAttribute { constructor(a, s) { super(a instanceof Float32Array ? a : new Float32Array(a), s); } }

export class Box3 {
  constructor(min = new Vector3(Infinity, Infinity, Infinity), max = new Vector3(-Infinity, -Infinity, -Infinity)) { this.isBox3 = true; this.min = min; this.max = max; }
  makeEmpty() { this.min.set(Infinity, Infinity, Infinity); this.max.set(-Infinity, -Infinity, -Infinity); return this; }
  expandByPoint(p) { this.min.min(p); this.max.max(p); return this; }
  set(min, max) { this.min.copy(min); this.max.copy(max); return this; }
    setFromBufferAttribute(a) { this.makeEmpty(); const n = a.itemSize || 3; for (let i = 0; i < a.count; i++) this.expandByPoint({ x: a.array[i*n], y: a.array[i*n+1], z: a.array[i*n+2] }); return this; }
  getCenter(t = new Vector3()) { return t.set((this.min.x + this.max.x) / 2, (this.min.y + this.max.y) / 2, (this.min.z + this.max.z) / 2); }
  getSize(t = new Vector3()) { return t.set(this.max.x - this.min.x, this.max.y - this.min.y, this.max.z - this.min.z); }
  copy(b) { this.min.copy(b.min); this.max.copy(b.max); return this; }
  clone() { return new Box3(this.min.clone(), this.max.clone()); }
  isEmpty() { return this.max.x < this.min.x || this.max.y < this.min.y || this.max.z < this.min.z; }
  intersectsBox(b) { return !(b.max.x < this.min.x || b.min.x > this.max.x || b.max.y < this.min.y || b.min.y > this.max.y || b.max.z < this.min.z || b.min.z > this.max.z); }
  containsPoint(p) { return p.x >= this.min.x && p.x <= this.max.x && p.y >= this.min.y && p.y <= this.max.y && p.z >= this.min.z && p.z <= this.max.z; }
  union(b) { this.min.min(b.min); this.max.max(b.max); return this; }
  applyMatrix4(m) { return this; }
  setFromPoints(pts) { this.makeEmpty(); for (const p of pts) this.expandByPoint(p); return this; }
}
export class Layers {
  constructor() { this.mask = 1; }
  set(c) { this.mask = (1 << c) >>> 0; return this; }
  enable(c) { this.mask |= (1 << c); return this; }
  enableAll() { this.mask = 0xffffffff; return this; }
  disable(c) { this.mask &= ~(1 << c); return this; }
  test(l) { return (this.mask & l.mask) !== 0; }
  toggle(c) { this.mask ^= (1 << c); return this; }
}
export class Matrix3 extends Float32Array {
  constructor() { super(9); this[0]=this[4]=this[8]=1; }
  identity() { const e=this; e[0]=1;e[1]=0;e[2]=0;e[3]=0;e[4]=1;e[5]=0;e[6]=0;e[7]=0;e[8]=1; return this; }
  copy(m) { for (let i=0;i<9;i++) this[i]=m[i]; return this; }
  clone() { return new Matrix3().copy(this); }
  getNormalMatrix(m4) {
    const n = this, m = m4;
    const a00=m[0],a01=m[1],a02=m[2],a03=m[3], a10=m[4],a11=m[5],a12=m[6],a13=m[7], a20=m[8],a21=m[9],a22=m[10],a23=m[11], a30=m[12],a31=m[13],a32=m[14],a33=m[15];
    const b00=a00*a11-a01*a10, b01=a00*a12-a02*a10, b02=a00*a13-a03*a10, b03=a01*a12-a02*a11,
          b04=a01*a13-a03*a11, b05=a02*a13-a03*a12, b06=a20*a31-a21*a30, b07=a20*a32-a22*a30,
          b08=a20*a33-a23*a30, b09=a21*a32-a22*a31, b10=a21*a33-a23*a31, b11=a22*a33-a23*a32;
    let det = b00*b11-b01*b10+b02*b09+b03*b08-b04*b07+b05*b06;
    if (!det) return this.identity();
    det = 1/det;
    n[0]=(a11*b11-a12*b10+a13*b09)*det; n[1]=(a12*b08-a10*b11-a13*b07)*det; n[2]=(a10*b10-a11*b08+a13*b06)*det;
    n[3]=(a02*b10-a01*b11-a03*b09)*det; n[4]=(a00*b11-a02*b08+a03*b07)*det; n[5]=(a01*b08-a00*b10-a03*b06)*det;
    n[6]=(a31*b05-a32*b04+a33*b03)*det; n[7]=(a32*b02-a30*b05-a33*b01)*det; n[8]=(a30*b04-a31*b02+a33*b00)*det;
    return this;
  }
}
export class Matrix4 extends Float32Array {
  constructor() { super(16); this[0]=this[5]=this[10]=this[15]=1; }
  get elements() { return this; }
  set(n11,n12,n13,n14,n21,n22,n23,n24,n31,n32,n33,n34,n41,n42,n43,n44) {
    const e = this;
    e[0]=n11;e[4]=n12;e[8]=n13;e[12]=n14; e[1]=n21;e[5]=n22;e[9]=n23;e[13]=n24;
    e[2]=n31;e[6]=n32;e[10]=n33;e[14]=n34; e[3]=n41;e[7]=n42;e[11]=n43;e[15]=n44; return this;
  }
  identity() { return this.set(1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1); }
  copy(m) { for (let i=0;i<16;i++) this[i]=m[i]; return this; }
  clone() { return new Matrix4().copy(this); }
  multiplyMatrices(a, b) {
    const ae=a, be=b, te=this;
    const a11=ae[0],a12=ae[4],a13=ae[8],a14=ae[12], a21=ae[1],a22=ae[5],a23=ae[9],a24=ae[13], a31=ae[2],a32=ae[6],a33=ae[10],a34=ae[14], a41=ae[3],a42=ae[7],a43=ae[11],a44=ae[15];
    const b11=be[0],b12=be[4],b13=be[8],b14=be[12], b21=be[1],b22=be[5],b23=be[9],b24=be[13], b31=be[2],b32=be[6],b33=be[10],b34=be[14], b41=be[3],b42=be[7],b43=be[11],b44=be[15];
    te[0]=a11*b11+a12*b21+a13*b31+a14*b41; te[4]=a11*b12+a12*b22+a13*b32+a14*b42; te[8]=a11*b13+a12*b23+a13*b33+a14*b43; te[12]=a11*b14+a12*b24+a13*b34+a14*b44;
    te[1]=a21*b11+a22*b21+a23*b31+a24*b41; te[5]=a21*b12+a22*b22+a23*b32+a24*b42; te[9]=a21*b13+a22*b23+a23*b33+a24*b43; te[13]=a21*b14+a22*b24+a23*b34+a24*b44;
    te[2]=a31*b11+a32*b21+a33*b31+a34*b41; te[6]=a31*b12+a32*b22+a33*b32+a34*b42; te[10]=a31*b13+a32*b23+a33*b33+a34*b43; te[14]=a31*b14+a32*b24+a33*b34+a34*b44;
    te[3]=a41*b11+a42*b21+a43*b31+a44*b41; te[7]=a41*b12+a42*b22+a43*b32+a44*b42; te[11]=a41*b13+a42*b23+a43*b33+a44*b43; te[15]=a41*b14+a42*b24+a43*b34+a44*b44;
    return this;
  }
  multiply(m) { return this.multiplyMatrices(this, m); }
  premultiply(m) { return this.multiplyMatrices(m, this); }
  determinant() {
    const e=this, a00=e[0],a01=e[1],a02=e[2],a03=e[3], a10=e[4],a11=e[5],a12=e[6],a13=e[7], a20=e[8],a21=e[9],a22=e[10],a23=e[11], a30=e[12],a31=e[13],a32=e[14],a33=e[15];
    const b00=a00*a11-a01*a10, b01=a00*a12-a02*a10, b02=a00*a13-a03*a10, b03=a01*a12-a02*a11,
          b04=a01*a13-a03*a11, b05=a02*a13-a03*a12, b06=a20*a31-a21*a30, b07=a20*a32-a22*a30,
          b08=a20*a33-a23*a30, b09=a21*a32-a22*a31, b10=a21*a33-a23*a31, b11=a22*a33-a23*a32;
    return b00*b11-b01*b10+b02*b09+b03*b08-b04*b07+b05*b06;
  }
  invert() {
    const te=this, e=te;
    const n11=e[0],n21=e[1],n31=e[2],n41=e[3], n12=e[4],n22=e[5],n32=e[6],n42=e[7], n13=e[8],n23=e[9],n33=e[10],n43=e[11], n14=e[12],n24=e[13],n34=e[14],n44=e[15];
    const t11=n23*n34*n42-n24*n33*n42+n24*n32*n43-n22*n34*n43-n23*n32*n44+n22*n33*n44,
          t12=n14*n33*n42-n13*n34*n42-n14*n32*n43+n12*n34*n43+n13*n32*n44-n12*n33*n44,
          t13=n13*n24*n42-n14*n23*n42+n14*n22*n43-n12*n24*n43-n13*n22*n44+n12*n23*n44,
          t14=n14*n23*n32-n13*n24*n32-n14*n22*n33+n12*n24*n33+n13*n22*n34-n12*n23*n34;
    let det = n11*t11+n21*t12+n31*t13+n41*t14;
    if (!det) return this.identity();
    det = 1/det;
    te[0]=t11*det; te[1]=(n24*n33*n41-n23*n34*n41-n24*n31*n43+n21*n34*n43+n23*n31*n44-n21*n33*n44)*det;
    te[2]=(n22*n34*n41-n24*n32*n41+n24*n31*n42-n21*n34*n42-n22*n31*n44+n21*n32*n44)*det;
    te[3]=(n23*n32*n41-n22*n33*n41-n23*n31*n42+n21*n33*n42+n22*n31*n43-n21*n32*n43)*det;
    te[4]=t12*det; te[5]=(n13*n34*n41-n14*n33*n41+n14*n31*n43-n11*n34*n43-n13*n31*n44+n11*n33*n44)*det;
    te[6]=(n14*n32*n41-n12*n34*n41-n14*n31*n42+n11*n34*n42+n12*n31*n44-n11*n32*n44)*det;
    te[7]=(n12*n33*n41-n13*n32*n41+n13*n31*n42-n11*n33*n42-n12*n31*n43+n11*n32*n43)*det;
    te[8]=t13*det; te[9]=(n14*n23*n41-n13*n24*n41-n14*n21*n43+n11*n24*n43+n13*n21*n44-n11*n23*n44)*det;
    te[10]=(n12*n24*n41-n14*n22*n41+n14*n21*n42-n11*n24*n42-n12*n21*n44+n11*n22*n44)*det;
    te[11]=(n13*n22*n41-n12*n23*n41-n13*n21*n42+n11*n23*n42+n12*n21*n43-n11*n22*n43)*det;
    te[12]=t14*det; te[13]=(n13*n24*n31-n14*n23*n31+n14*n21*n33-n11*n24*n33-n13*n21*n34+n11*n23*n34)*det;
    te[14]=(n14*n22*n31-n12*n24*n31-n14*n21*n32+n11*n24*n32+n12*n21*n34-n11*n22*n34)*det;
    te[15]=(n12*n23*n31-n13*n22*n31+n13*n21*n32-n11*n23*n32-n12*n21*n33+n11*n22*n33)*det;
    return this;
  }
  makeRotationFromQuaternion(q) {
    const te=this, x=q.x,y=q.y,z=q.z,w=q.w, x2=x+x,y2=y+y,z2=z+z, xx=x*x2,xy=x*y2,xz=x*z2, yy=y*y2,yz=y*z2,zz=z*z2, wx=w*x2,wy=w*y2,wz=w*z2;
    te[0]=1-(yy+zz); te[4]=xy-wz; te[8]=xz+wy; te[12]=0;
    te[1]=xy+wz; te[5]=1-(xx+zz); te[9]=yz-wx; te[13]=0;
    te[2]=xz-wy; te[6]=yz+wx; te[10]=1-(xx+yy); te[14]=0;
    te[3]=0; te[7]=0; te[11]=0; te[15]=1;
    return this;
  }
  makeTranslation(x, y, z) { return this.set(1,0,0,x, 0,1,0,y, 0,0,1,z, 0,0,0,1); }
  makeScale(x, y, z) { return this.set(x,0,0,0, 0,y,0,0, 0,0,z,0, 0,0,0,1); }
  makeRotationX(a) { const c = Math.cos(a), s = Math.sin(a); return this.set(1,0,0,0, 0,c,-s,0, 0,s,c,0, 0,0,0,1); }
  makeRotationY(a) { const c = Math.cos(a), s = Math.sin(a); return this.set(c,0,s,0, 0,1,0,0, -s,0,c,0, 0,0,0,1); }
  makeRotationZ(a) { const c = Math.cos(a), s = Math.sin(a); return this.set(c,-s,0,0, s,c,0,0, 0,0,1,0, 0,0,0,1); }
  makeRotationFromEuler(e) { const q = eulerToQuat(e.x, e.y, e.z); return this.makeRotationFromQuaternion({ x: q[0], y: q[1], z: q[2], w: q[3] }); }
  makeRotationFromAxisAngle(axis, a) { const h = a / 2, s = Math.sin(h); return this.makeRotationFromQuaternion({ x: axis.x * s, y: axis.y * s, z: axis.z * s, w: Math.cos(h) }); }
  makeBasis(xAxis, yAxis, zAxis) { return this.set(xAxis.x,yAxis.x,zAxis.x,0, xAxis.y,yAxis.y,zAxis.y,0, xAxis.z,yAxis.z,zAxis.z,0, 0,0,0,1); }
  setPosition(x, y, z) { const e = this; if (typeof x === 'object') { e[12] = x.x; e[13] = x.y; e[14] = x.z; } else { e[12] = x; e[13] = y; e[14] = z; } return this; }
  transpose() { let t; const m = this; t = m[1]; m[1] = m[4]; m[4] = t; t = m[2]; m[2] = m[8]; m[8] = t; t = m[6]; m[6] = m[9]; m[9] = t; t = m[3]; m[3] = m[12]; m[12] = t; t = m[7]; m[7] = m[13]; m[13] = t; t = m[11]; m[11] = m[14]; m[14] = t; return this; }
  scale(v) { const e = this, x = v.x, y = v.y, z = v.z; e[0]*=x; e[4]*=y; e[8]*=z; e[1]*=x; e[5]*=y; e[9]*=z; e[2]*=x; e[6]*=y; e[10]*=z; e[3]*=x; e[7]*=y; e[11]*=z; return this; }
  fromArray(a, off = 0) { for (let i = 0; i < 16; i++) this[i] = a[off + i]; return this; }
  toArray(a = [], off = 0) { for (let i = 0; i < 16; i++) a[off + i] = this[i]; return a; }
  lookAt(eye, target, up) { const z = new Vector3().copy(eye).sub(target); if (z.lengthSq() === 0) z.z = 1; z.normalize(); const x = new Vector3().crossVectors(up, z); if (x.lengthSq() === 0) { if (Math.abs(up.z) === 1) z.x += 0.0001; else z.z += 0.0001; z.normalize(); up.crossVectors(up, z); } x.normalize(); const y = new Vector3().crossVectors(z, x); return this.set(x.x, y.x, z.x, 0, x.y, y.y, z.y, 0, x.z, y.z, z.z, 0, 0, 0, 0, 1); }
  compose(position, quaternion, scale) {
    this.makeRotationFromQuaternion(quaternion);
    const te=this, sx=scale.x, sy=scale.y, sz=scale.z;
    te[0]*=sx; te[1]*=sx; te[2]*=sx; te[4]*=sy; te[5]*=sy; te[6]*=sy; te[8]*=sz; te[9]*=sz; te[10]*=sz;
    te[12]=position.x; te[13]=position.y; te[14]=position.z; te[15]=1;
    return this;
  }
}
export class BufferGeometry extends EventDispatcher {
  constructor() { super(); this.attributes = {}; this.morphAttributes = {}; this.morphTargetsRelative = false; this.boundingBox = null; this.boundingSphere = null; this.drawRange = { start: 0, count: Infinity }; this.groups = this.groups || []; this.index = null; this.groups = []; this.userData = {}; this._wl = null; this.drawRange = { start: 0, count: Infinity }; }
  dispose() {
    if (this._wl && this._wlEng && this._wlEng.freeGeometry) {
      const ids = Array.from(this._wl.values()).sort((a, b) => b - a);
      for (const id of ids) { try { this._wlEng.freeGeometry(id); } catch (e) {} }
      this._wl = null;
    }
    return this;
  }
  setDrawRange(start, count) { this.drawRange = { start, count }; return this; }
  setUsage() { return this; }
  toNonIndexed() {
    if (this.index === null) return this;
    const idx = this.index, n = idx.count, g = new BufferGeometry();
    for (const name in this.attributes) {
      const a = this.attributes[name], isz = a.itemSize, out = new Float32Array(n * isz);
      for (let i = 0; i < n; i++) { const v = idx.getX(i); for (let k = 0; k < isz; k++) out[i * isz + k] = a.array[v * isz + k]; }
      g.setAttribute(name, new BufferAttribute(out, isz));
    }
    g.groups = (this.groups || []).map((gr) => ({ start: 0, count: n, materialIndex: gr.materialIndex }));
    return g;
  }
  merge() { return this; }
  normalizeNormals() { return this; }
  setAttribute(name, attr) { this.attributes[name] = attr; this._wl = null; this._version = (this._version || 0) + 1; return this; }
  getAttribute(name) { return this.attributes[name]; }
  setIndex(idx) { const wrap = (a) => ({ array: a, itemSize: 1, count: a.length, getX(i) { return this.array[i]; } }); this.index = Array.isArray(idx) || ArrayBuffer.isView(idx) ? wrap(idx) : idx; this._wl = null; return this; }
  computeVertexNormals() {
    const p = this.attributes.position; if (!p) return this;
    const n = new Float32Array(p.count * 3); const idx = this.index ? this.index.array : null;
    const tri = (a, b, c) => {
      const ax=p.array[a*3],ay=p.array[a*3+1],az=p.array[a*3+2], bx=p.array[b*3],by=p.array[b*3+1],bz=p.array[b*3+2], cx=p.array[c*3],cy=p.array[c*3+1],cz=p.array[c*3+2];
      const abx=bx-ax,aby=by-ay,abz=bz-az, acx=cx-ax,acy=cy-ay,acz=cz-az;
      const nx=aby*acz-abz*acy, ny=abz*acx-abx*acz, nz=abx*acy-aby*acx;
      n[a*3]+=nx; n[a*3+1]+=ny; n[a*3+2]+=nz; n[b*3]+=nx; n[b*3+1]+=ny; n[b*3+2]+=nz; n[c*3]+=nx; n[c*3+1]+=ny; n[c*3+2]+=nz;
    };
    if (idx) for (let t = 0; t + 2 < idx.length; t += 3) tri(idx[t], idx[t+1], idx[t+2]);
    else for (let t = 0; t + 2 < p.count; t += 3) tri(t, t+1, t+2);
    for (let i = 0; i < p.count; i++) { const x=n[i*3], y=n[i*3+1], z=n[i*3+2]; const l = Math.hypot(x,y,z) || 1; n[i*3]=x/l; n[i*3+1]=y/l; n[i*3+2]=z/l; }
    this.attributes.normal = new BufferAttribute(n, 3);
    this._needNormals = false; this._wl = null; return this;
  }
  computeBoundingSphere() {
    this.computeBoundingBox();
    const bb = this.boundingBox, c = bb.getCenter(new Vector3());
    let r2 = 0; const p = this.attributes.position;
    if (p) for (let i = 0; i < p.count; i++) { const dx = p.array[i*3]-c.x, dy = p.array[i*3+1]-c.y, dz = p.array[i*3+2]-c.z; r2 = Math.max(r2, dx*dx+dy*dy+dz*dz); }
    if (!this.boundingSphere) this.boundingSphere = { center: c, radius: Math.sqrt(r2) };
    else { this.boundingSphere.center.copy(c); this.boundingSphere.radius = Math.sqrt(r2); }
    return this;
  }
  computeBoundingBox() {
    const p = this.attributes.position;
    if (!this.boundingBox) this.boundingBox = new Box3(); else this.boundingBox.makeEmpty();
    if (p) for (let i = 0; i < p.count; i++) this.boundingBox.expandByPoint({ x: p.array[i*3], y: p.array[i*3+1], z: p.array[i*3+2] });
    return this;
  }
  translate(x, y, z) { this._wl = null; const p = this.attributes.position; if (p) for (let i = 0; i < p.count; i++) { p.array[i * 3] += x; p.array[i * 3 + 1] += y; p.array[i * 3 + 2] += z; } return this; }
  rotateX(a) { this._needNormals = true; this._wl = null; const p = this.attributes.position; if (p) { const c = Math.cos(a), s = Math.sin(a); for (let i = 0; i < p.count; i++) { const o = i * 3, y = p.array[o + 1], z = p.array[o + 2]; p.array[o + 1] = y * c - z * s; p.array[o + 2] = y * s + z * c; } } return this; }
  rotateY(a) { this._needNormals = true; this._wl = null; const c = Math.cos(a), s = Math.sin(a), p = this.attributes.position; if (p) for (let i = 0; i < p.count; i++) { const x = p.array[i*3], z = p.array[i*3+2]; p.array[i*3] = x*c + z*s; p.array[i*3+2] = -x*s + z*c; } return this; }
  rotateZ(a) { this._needNormals = true; this._wl = null; const c = Math.cos(a), s = Math.sin(a), p = this.attributes.position; if (p) for (let i = 0; i < p.count; i++) { const x = p.array[i*3], y = p.array[i*3+1]; p.array[i*3] = x*c - y*s; p.array[i*3+1] = x*s + y*c; } return this; }
  scale(x, y, z) { this._needNormals = true; this._wl = null; const p = this.attributes.position; if (p) for (let i = 0; i < p.count; i++) { p.array[i*3] *= x; p.array[i*3+1] *= y; p.array[i*3+2] *= z; } return this; }
  applyMatrix4(m) {
    this._needNormals = true; this._wl = null;
    const e = m.elements || m, p = this.attributes.position;
    if (p) for (let i = 0; i < p.count; i++) {
      const x = p.array[i*3], y = p.array[i*3+1], z = p.array[i*3+2];
      p.array[i*3] = e[0]*x + e[4]*y + e[8]*z + e[12];
      p.array[i*3+1] = e[1]*x + e[5]*y + e[9]*z + e[13];
      p.array[i*3+2] = e[2]*x + e[6]*y + e[10]*z + e[14];
    }
    return this;
  }
  dispose() { return this; }
}
function geoOf(g) {
  // wl_geo output -> BufferGeometry-shaped object usable by both the game and the weblood host
  const bg = new BufferGeometry();
  bg.attributes.position = new BufferAttribute(new Float32Array(g.positions), 3);
  bg.attributes.normal = new BufferAttribute(new Float32Array(g.normals), 3);
  bg.attributes.uv = new BufferAttribute(new Float32Array(g.uvs || new Float32Array(g.positions.length / 3 * 2)), 2);
  bg.index = g.indices ? { array: g.indices, itemSize: 1, count: g.indices.length, getX(i) { return this.array[i]; } } : null;
  bg._wlGeo = g;
  return bg;
}
export class Path {
  constructor(points = []) { this.points = points.map((p) => (p && p.x !== undefined ? p : new Vector2(p[0] || 0, p[1] || 0))); }
  moveTo(x, y) { this._cur = new Vector2(x, y); return this; }
  lineTo(x, y) { this.points.push(new Vector2(x, y)); return this; }
  quadraticCurveTo(cx, cy, x, y) { const a = this.points[this.points.length - 1] || this._cur || new Vector2(0, 0); for (let i = 1; i <= 6; i++) { const t = i / 6, u = 1 - t; this.points.push(new Vector2(u*u*a.x + 2*u*t*cx + t*t*x, u*u*a.y + 2*u*t*cy + t*t*y)); } return this; }
  bezierCurveTo(c1x, c1y, c2x, c2y, x, y) { const a = this.points[this.points.length - 1] || new Vector2(0, 0); for (let i = 1; i <= 8; i++) { const t = i / 8, u = 1 - t; this.points.push(new Vector2(u*u*u*a.x + 3*u*u*t*c1x + 3*u*t*t*c2x + t*t*t*x, u*u*u*a.y + 3*u*u*t*c1y + 3*u*t*t*c2y + t*t*t*y)); } return this; }
  absarc(x, y, r, a0, a1, cw) { const n = 12; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; this.points.push(new Vector2(x + Math.cos(a) * r, y + Math.sin(a) * r)); } return this; }
  getPoints() { return this.points.map((p) => [p.x, p.y]); }
  getSpacedPoints(n = 5) { return this.getPoints(); }
}
export class Shape extends Path { constructor(points) { super(points || []); this.isShape = true; } }
export class ExtrudeGeometry extends BufferGeometry {
  constructor(shape, opts = {}) { super(); try { const g = G.extrude(Array.isArray(shape) ? shape.map((p) => [p.x !== undefined ? p.x : p[0], p.y !== undefined ? p.y : p[1]]) : shape, opts || {}); Object.assign(this, geoOf(g)); return this; } catch (e) { const pad = (window.__threeCompat && window.__threeCompat.renderer); if (pad) pad._gap('ExtrudeGeometry: ' + (e && e.message)); return this; } }
}
export class ShapeGeometry extends ExtrudeGeometry { constructor(shape, segs = 12) { super(shape, { depth: 0.0001 }); } }
export class CatmullRomCurve3 {
  constructor(points = [], closed = false, curveType = 'centripetal', tension = 0.5) { this.points = points; this.closed = closed; this.curveType = curveType; this.tension = tension; }
  _at(i) { const p = this.points, n = p.length; if (this.closed) i = ((i % n) + n) % n; else i = Math.max(0, Math.min(n - 1, i)); return p[i] || p[0]; }
  getPoint(t, tgt = new Vector3()) {
    const p = this.points, n = p.length; if (!n) return tgt; if (n === 1) return tgt.copy(p[0]);
    const f = t * (this.closed ? n : n - 1), i = Math.floor(f), u = f - i;
    const p0 = this._at(i - 1), p1 = this._at(i), p2 = this._at(i + 1), p3 = this._at(i + 2);
    const cr = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (-a + 3 * b - 3 * c + d) * u * u * u);
    return tgt.set(cr(p0.x, p1.x, p2.x, p3.x), cr(p0.y, p1.y, p2.y, p3.y), cr(p0.z, p1.z, p2.z, p3.z));
  }
  getPoints(n = 5) { const out = []; for (let i = 0; i <= n; i++) out.push(this.getPoint(i / n)); return out; }
  getTangent(t) { const a = this.getPoint(Math.max(0, t - 0.001)), b = this.getPoint(Math.min(1, t + 0.001)); return b.sub(a).normalize(); }
  getLength() { let l = 0, prev = this.getPoint(0); for (let i = 1; i <= 32; i++) { const c = this.getPoint(i / 32); l += c.distanceTo(prev); prev = c; } return l; }
}
export class TubeGeometry extends BufferGeometry {
  constructor(path, tubularSegments = 64, radius = 0.4, radialSegments = 8, closed = false) {
    super();
    try {
      const pts = (path && path.points) ? path.points.map((p) => [p.x, p.y, p.z]) : (Array.isArray(path) ? path.map((p) => [p.x, p.y, p.z]) : []);
      if (pts.length < 2) return this;
      Object.assign(this, geoOf(G.tube(pts, radius, tubularSegments, radialSegments, closed)));
    } catch (e) { const r = window.__threeCompat && window.__threeCompat.renderer; if (r) r._gap('TubeGeometry: ' + (e && e.message)); }
    return this;
  }
}
export class LatheGeometry extends BufferGeometry {
  constructor(points = [], segments = 12, phiStart = 0, phiLength = Math.PI * 2) {
    super();
    const n = points.length, pos = [], uv = [], idx = [];
    for (let i = 0; i <= segments; i++) {
      const phi = phiStart + (phiLength * i) / segments, sp = Math.sin(phi), cp = Math.cos(phi);
      for (let j = 0; j < n; j++) { const p = points[j]; pos.push(p.x * sp, p.y, p.x * cp); uv.push(i / segments, j / Math.max(1, n - 1)); }
    }
    for (let i = 0; i < segments; i++) {
      for (let j = 0; j < n - 1; j++) {
        const a = i * n + j, b = (i + 1) * n + j, c = (i + 1) * n + j + 1, d = i * n + j + 1;
        idx.push(a, d, b, b, d, c);
      }
    }
    this.attributes.position = new BufferAttribute(new Float32Array(pos), 3);
    this.attributes.uv = new BufferAttribute(new Float32Array(uv), 2);
    this.setIndex(new Uint32Array(idx));
    this.computeVertexNormals();
    return this;
  }
}
export class SphereGeometry extends BufferGeometry { constructor(r = 1, ws = 32, hs = 16 /* phiStart.. ignored */) { super(); return geoOf(G.sphere(r, ws, hs)); } }
export class BoxGeometry extends BufferGeometry { constructor(w = 1, h = 1, d = 1, ws = 1, hs = 1, ds = 1) { super(); return geoOf(G.box(w, h, d, ws, hs, ds)); } }
export class PlaneGeometry extends BufferGeometry { constructor(w = 1, h = 1, ws = 1, hs = 1) { super(); return geoOf(G.plane(w, h, ws, hs)); } }
export class CylinderGeometry extends BufferGeometry { constructor(rt = 1, rb = 1, h = 1, rs = 32, hs = 1, open = false) { super(); return geoOf(G.cylinder(rt, rb, h, rs, hs, open)); } }
export class ConeGeometry extends BufferGeometry { constructor(r = 1, h = 1, rs = 32, hs = 1, open = false) { super(); return geoOf(G.cone(r, h, rs, hs, open)); } }
export class TorusGeometry extends BufferGeometry { constructor(R = 1, r = 0.4, rs = 16, ts = 48) { super(); return geoOf(G.torus(R, r, rs, ts)); } }
export class CircleGeometry extends BufferGeometry { constructor(r = 1, seg = 32) { super(); return geoOf(G.circle(r, seg)); } }
export class CapsuleGeometry extends BufferGeometry { constructor(r = 1, len = 1, capSeg = 4, radial = 8) { super(); return geoOf(G.capsule(r, len, capSeg, radial)); } }
export class RingGeometry extends BufferGeometry { constructor(inner = 0.5, outer = 1, ts = 32) { super(); return geoOf(G.ring(inner, outer, ts)); } }
export class OctahedronGeometry extends BufferGeometry { constructor(r = 1) { super(); return geoOf(G.polyhedron('octa', r)); } }
export class DodecahedronGeometry extends BufferGeometry { constructor(r = 1) { super(); return geoOf(G.polyhedron('dodeca', r)); } }
export class IcosahedronGeometry extends BufferGeometry { constructor(r = 1) { super(); return geoOf(G.polyhedron('icosa', r)); } }
export class TetrahedronGeometry extends BufferGeometry { constructor(r = 1) { super(); return geoOf(G.polyhedron('tetra', r)); } }

// ── materials ───────────────────────────────────────────────────────────────
export class Material extends EventDispatcher {
  constructor(o = {}) {
    super();
    this.isMaterial = true; this.id = ++_oid; this.uuid = MathUtils.generateUUID();
    this.userData = o.userData ? Object.assign({}, o.userData) : {};
    this.color = new Color(o.color !== undefined ? o.color : 0xffffff);
    this.emissive = new Color(o.emissive !== undefined ? o.emissive : 0x000000);
    this.emissiveIntensity = o.emissiveIntensity !== undefined ? o.emissiveIntensity : 1;
    this.roughness = o.roughness !== undefined ? o.roughness : 1; this.metalness = o.metalness !== undefined ? o.metalness : 0;
    this.flatShading = !!o.flatShading; this.transparent = !!o.transparent; this.opacity = o.opacity !== undefined ? o.opacity : 1;
    this.side = o.side !== undefined ? o.side : FrontSide; this.vertexColors = !!o.vertexColors; this.blending = o.blending !== undefined ? o.blending : NormalBlending;
    this.depthWrite = o.depthWrite !== undefined ? o.depthWrite : true; this.depthTest = o.depthTest !== undefined ? o.depthTest : true;
    this.size = o.size !== undefined ? o.size : 1; this.visible = true; this.wireframe = !!o.wireframe; this.fog = o.fog !== undefined ? o.fog : true;
    this.map = o.map || null; this.alphaTest = o.alphaTest || 0;
    Object.assign(this, o);
    // Object.assign overwrote normalized fields when the caller passed raw values (e.g. {color: 0x4f7a3c}): re-normalize
    if (!this.color || !this.color.isColor) this.color = new Color(this.color !== undefined ? this.color : 0xffffff);
    if (!this.emissive || !this.emissive.isColor) this.emissive = new Color(this.emissive !== undefined ? this.emissive : 0x000000);
  }
  dispose() { return this; }
  clone() { return new this.constructor(this); }
}
export class MeshStandardMaterial extends Material { constructor(o = {}) { super(o); this.type = 'MeshStandardMaterial'; this.isMeshStandardMaterial = true; } }
export class MeshPhysicalMaterial extends MeshStandardMaterial { constructor(o = {}) { super(o); this.type = 'MeshPhysicalMaterial'; this.isMeshPhysicalMaterial = true; this.isMeshPhysicalMaterial = true; this.clearcoat = o.clearcoat ?? 0; this.clearcoatRoughness = o.clearcoatRoughness ?? 0; this.sheen = o.sheen ?? 0; this.sheenColor = new Color(o.sheenColor ?? 0xffffff); this.sheenRoughness = o.sheenRoughness ?? 1; this.transmission = o.transmission ?? 0; this.ior = o.ior ?? 1.5; this.thickness = o.thickness ?? 0; this.specularIntensity = o.specularIntensity ?? 1; this.specularColor = new Color(o.specularColor ?? 0xffffff); this.iridescence = o.iridescence ?? 0; this.reflectivity = o.reflectivity ?? 0.5; this.clearcoatNormalScale = new Vector2(1, 1); } }
export class MeshPhongMaterial extends Material { constructor(o = {}) { super(o); this.type = 'MeshPhongMaterial'; this.isMeshPhongMaterial = true; } }
export class MeshLambertMaterial extends Material { constructor(o = {}) { super(o); this.type = 'MeshLambertMaterial'; this.isMeshLambertMaterial = true; } }
export class MeshBasicMaterial extends Material { constructor(o = {}) { super(o); this.type = 'MeshBasicMaterial'; this.isMeshBasicMaterial = true; } }
export class PointsMaterial extends Material { constructor(o = {}) { super(o); this.type = 'PointsMaterial'; this.isPointsMaterial = true; } }
export class ShaderMaterial extends Material {
  constructor(o = {}) { super(o); this.type = 'ShaderMaterial'; this.isShaderMaterial = true; this.uniforms = o.uniforms || {}; this.vertexShader = o.vertexShader || ''; this.fragmentShader = o.fragmentShader || ''; this.defines = o.defines || {}; }
}

export class LineBasicMaterial extends Material { constructor(o = {}) { super(o); this.type = 'LineBasicMaterial'; this.isLineBasicMaterial = true; } }
export class LineDashedMaterial extends LineBasicMaterial { constructor(o = {}) { super(o); this.type = 'LineDashedMaterial'; } }
export class Mesh extends Object3D {
  constructor(geometry, material) { super(); this.type = 'Mesh'; this.isMesh = true; this.geometry = geometry || new BufferGeometry(); this.material = material || new MeshBasicMaterial(); }
}
export class InstancedMesh extends Mesh {
  constructor(geometry, material, count = 1) {
    super(geometry, material); this.type = 'InstancedMesh'; this.isInstancedMesh = true; this.count = count; this.instanceMatrix = { array: new Float32Array(count * 16), count, itemSize: 16 };
    this.instanceColor = null; this.boundingBox = null; this.boundingSphere = null;
    for (let i = 0; i < count; i++) { const o = i * 16; this.instanceMatrix.array[o] = 1; this.instanceMatrix.array[o + 5] = 1; this.instanceMatrix.array[o + 10] = 1; this.instanceMatrix.array[o + 15] = 1; }
  }
  setMatrixAt(i, m) { const o = i * 16, a = this.instanceMatrix.array, e = m.elements || m; for (let k = 0; k < 16; k++) a[o + k] = e[k]; return this; }
  getMatrixAt(i, m) { const o = i * 16, a = this.instanceMatrix.array, e = m.elements || m; for (let k = 0; k < 16; k++) e[k] = a[o + k]; return this; }
  setColorAt(i, c) { if (!this.instanceColor) this.instanceColor = { array: new Float32Array(this.count * 3), count: this.count, itemSize: 3 }; const o = i * 3; this.instanceColor.array[o] = c.r; this.instanceColor.array[o + 1] = c.g; this.instanceColor.array[o + 2] = c.b; return this; }
  getColorAt(i, c) { const o = i * 3, a = this.instanceColor ? this.instanceColor.array : []; return c.setRGB(a[o] || 1, a[o + 1] || 1, a[o + 2] || 1); }
  computeBoundingSphere() { const s = new Vector3(); const first = new Vector3(this.instanceMatrix.array[12], this.instanceMatrix.array[13], this.instanceMatrix.array[14]); let r = 0; for (let i = 0; i < this.count; i++) { const o = i * 16; s.set(this.instanceMatrix.array[o + 12], this.instanceMatrix.array[o + 13], this.instanceMatrix.array[o + 14]); r = Math.max(r, s.distanceTo(first)); } if (!this.boundingSphere) this.boundingSphere = { center: first.clone(), radius: r + 1 }; return this; }
  computeBoundingBox() { this.computeBoundingSphere(); return this; }
  setInstanceMatrixAt() {}
}
export class Points extends Object3D {
  constructor(geometry, material) { super(); this.type = 'Points'; this.isPoints = true; this.geometry = geometry || new BufferGeometry(); this.material = material || new PointsMaterial(); }
}
export class Line extends Object3D {
  constructor(geometry, material) { super(); this.type = 'Line'; this.isLine = true; this.geometry = geometry; this.material = material; }
}
export class LineSegments extends Line {
  constructor(geometry, material) { super(geometry, material); this.type = 'LineSegments'; this.isLineSegments = true; }
}

// lights
class Light extends Object3D {
  constructor(color = 0xffffff, intensity = 1) { super(); this.isLight = true; this.color = new Color(color); this.intensity = intensity; this.target = new Object3D(); }
  dispose() {}
}
export class DirectionalLight extends Light {
  constructor(color, intensity) { super(color, intensity); this.type = 'DirectionalLight'; this.isDirectionalLight = true; this.shadow = { mapSize: new Vector2(512, 512), camera: { left: -5, right: 5, top: 5, bottom: -5, near: 0.5, far: 500, updateProjectionMatrix() {}, updateMatrixWorld() {} }, bias: 0, normalBias: 0, radius: 1 }; }
}
export class HemisphereLight extends Light {
  constructor(sky = 0xffffff, ground = 0x444444, intensity = 1) { super(sky, intensity); this.type = 'HemisphereLight'; this.isHemisphereLight = true; this.groundColor = new Color(ground); }
}
export class AmbientLight extends Light { constructor(color, intensity) { super(color, intensity); this.type = 'AmbientLight'; this.isAmbientLight = true; } }
export class PointLight extends Light { constructor(color, intensity, distance = 0, decay = 2) { super(color, intensity); this.type = 'PointLight'; this.isPointLight = true; this.distance = distance; this.decay = decay; } }
export class SpotLight extends Light {
  constructor(color = 0xffffff, intensity = 1, distance = 0, angle = Math.PI / 3, penumbra = 0, decay = 2) {
    super(color, intensity); this.type = 'SpotLight'; this.isSpotLight = true;
    this.distance = distance; this.angle = angle; this.penumbra = penumbra; this.decay = decay;
    this.target = new Object3D();
    this.shadow = { mapSize: new Vector2(512, 512), camera: { left: -5, right: 5, top: 5, bottom: -5, near: 0.5, far: 500, updateProjectionMatrix() {}, updateMatrixWorld() {} }, bias: 0, normalBias: 0, radius: 1, autoUpdate: true };
  }
}
export class WebGLRenderTarget {
  constructor(w = 1, h = 1, opts = {}) { this.isRenderTarget = true; this.width = w; this.height = h; this.opts = opts; this.texture = new Texture(null); this.texture.__rt = this; this.__wlRT = undefined; }
  setSize(w, h) { this.width = w; this.height = h; } dispose() {}
}
export class PMREMGenerator {
  constructor(renderer) { this._r = renderer; }
  fromScene() { const t = new WebGLRenderTarget(1, 1); t.texture.__pmrem = true; return t; }
  fromEquirectangular(tex) { const t = new WebGLRenderTarget(1, 1); t.texture.__pmrem = true; return t; }
  fromCubemap(tex) { const t = new WebGLRenderTarget(1, 1); t.texture.__pmrem = true; return t; }
  compileEquirectangularShader() {}
  dispose() {}
}
export class Fog {
  constructor(color = 0xffffff, near = 1, far = 1000) { this.isFog = true; this.color = new Color(color); this.near = near; this.far = far; }
}
export class FogExp2 {
  constructor(color = 0xffffff, density = 0.00025) { this.isFogExp2 = true; this.color = new Color(color); this.density = density; }
}
export class Texture extends EventDispatcher {
  constructor(image) { super(); this.isTexture = true; this.image = image; this.needsUpdate = false; this.colorSpace = ''; this.userData = {}; this.wrapS = ClampToEdgeWrapping; this.wrapT = ClampToEdgeWrapping; this.anisotropy = 1; this.flipY = true; this.repeat = new Vector2(1, 1); this.offset = new Vector2(0, 0); this.__slot = undefined; }
  dispose() {
    const r = window.__threeCompat && window.__threeCompat.renderer;
    const w = r && r._engine;
    if (this.__slot && w && w.freeTexture) { try { w.freeTexture(this.__slot | 0); } catch (e) {} this.__slot = 0; }
    return this;
  }
  get __slot_unused() { return 0; }
}
export class CubeTexture extends Texture {
  constructor(images = [], mapping = 0) {
    super(null);
    this.isCubeTexture = true; this.images = images; this.mapping = mapping;
    this.flipY = true; this.__cubeSlot = -1; this.__cubePending = false; this.__cubeRefs = images.join('|');
  }
  get urls() { return this.images.every((x) => typeof x === 'string') ? this.images : null; }
  dispose() { return this; }
}
export class CanvasTexture extends Texture {
  constructor(canvas) {
    super(canvas); this.isCanvasTexture = true; this.needsUpdate = true;
    const r = window.__threeCompat && window.__threeCompat.renderer;
    const w = r && r._engine;
    const upload = (ww) => { try { this.__slot = ww.addTextureCanvas(canvas) | 0; if (ww.setMaps) ww.setMaps(true); if (this.wrapS === RepeatWrapping) { try { ww.setTextureParams && ww.setTextureParams(this.__slot, { wrap: 'repeat' }); } catch (e) {} } } catch (e) { if (r) r._gap('CanvasTexture: ' + (e && e.message)); } };
    if (w) upload(w); else if (r) { r._texQueue = r._texQueue || []; r._texQueue.push(this); }
    else { const q = (window.__texEarly = window.__texEarly || []); q.push(this); }
  }
}
export class DataTexture extends Texture {
  constructor(data, width, height, format) {
    super(null); this.isDataTexture = true; this.__data = { w: width, h: height, d: data }; this.image = { data, width, height }; this.needsUpdate = true;
    const r = window.__threeCompat && window.__threeCompat.renderer; const w = r && r._engine;
    const up = (ww) => { try { this.__slot = ww.addTextureData(width, height, data) | 0; if (ww.setMaps) ww.setMaps(true); } catch (e) { if (r) r._gap('DataTexture: ' + (e && e.message)); } };
    if (w) up(w); else if (r) { r._texQueue = r._texQueue || []; r._texQueue.push(this); } else { (window.__texEarly = window.__texEarly || []).push(this); }
  }
}
export class TextureLoader {
  load(src, onLoad, onProgress, onError) {
    const tex = new Texture(null);
    const img = new Image();
    img.onload = () => {
      tex.image = img;
      const r = window.__threeCompat && window.__threeCompat.renderer;
      const w = r && r._engine;
      if (!w && r) { r._texQueue = r._texQueue || []; r._texQueue.push(tex); }
      if (w && (w.addTextureCanvas || w.addTextureData)) {
        try { tex.__slot = (w.addTextureCanvas ? w.addTextureCanvas(img) : 0) | 0; } catch (e) { r._gap('TextureLoader addTexture: ' + (e && e.message)); }
        try { if (w.setTextureParams && tex.__slot !== undefined && (tex.wrapS === RepeatWrapping || tex.repeat.x !== 1 || tex.repeat.y !== 1)) { w.setTextureParams(tex.__slot, { wrap: tex.wrapS === RepeatWrapping ? 'repeat' : 'clamp' }); } } catch (e) {}
        if (tex.__slot !== undefined && r) r._bindTextureToMats(tex);
      }
      if (onLoad) try { onLoad(tex); } catch (e) {}
    };
    img.onerror = (e) => { if (onError) try { onError(e); } catch (x) {} else console.warn('[three-compat] texture load failed', src && src.slice(0, 40)); };
    img.src = src;
    return tex;
  }
  loadAsync(src) { return new Promise((res, rej) => this.load(src, res, undefined, rej)); }
}
export class ColorManagement { static enabled = false; }
const _cloneU = (v) => {
  if (v === null || typeof v !== 'object') return v;
  if (v.isColor) return v.clone ? v.clone() : new Color(v.r, v.g, v.b);
  if (Array.isArray(v)) return v.slice();
  if (ArrayBuffer.isView(v)) return new v.constructor(v);
  if (v.isVector2 || v.isVector3 || v.isVector4 || v.isMatrix3 || v.isMatrix4 || v.isQuaternion) return v.clone();
  if ('value' in v) return { value: _cloneU(v.value) };
  const o = {}; for (const k in v) o[k] = _cloneU(v[k]); return o;
};
export const UniformsUtils = {
  clone(u) { const o = {}; for (const k in u) o[k] = _cloneU(u[k]); return o; },
  merge(list) { const o = {}; for (const src of list) { if (!src) continue; for (const k in src) o[k] = _cloneU(src[k]); } return o; },
};
export const UniformsLib = {
  fog: { fogDensity: { value: 0.00025 }, fogNear: { value: 1 }, fogFar: { value: 2000 }, fogColor: { value: new Color(0xffffff) } },
  lights: { ambientLightColor: { value: [] }, directionalLights: { value: [] }, pointLights: { value: [] } },
  common: { diffuse: { value: new Color(0xeeeeee) }, opacity: { value: 1 }, map: { value: null }, alphaMap: { value: null } },
};
export const ShaderChunk = new Proxy({}, { get: (t, k) => (typeof k === 'string' ? '' : undefined) });
export const SRGBColorSpace = 'srgb', LinearSRGBColorSpace = 'srgb-linear';
export const RepeatWrapping = 1000, ClampToEdgeWrapping = 1001, MirroredRepeatWrapping = 1002;
export const NearestFilter = 1003, LinearFilter = 1006, LinearMipmapNearestFilter = 1007, LinearMipmapLinearFilter = 1008, NearestMipmapNearestFilter = 1010, NearestMipmapLinearFilter = 1009;
export const StaticDrawUsage = 35044, DynamicDrawUsage = 35048, StreamDrawUsage = 35040;
export const RGBAFormat = 1023, RGBFormat = 1022, UnsignedByteType = 1009, FloatType = 1015;
export class WebGLRenderer {
  constructor(opts = {}) {
    this.domElement = opts.canvas || document.createElement('canvas');
    this.shadowMap = { enabled: false, type: PCFShadowMap, autoUpdate: true };
    this.toneMapping = NoToneMapping; this.toneMappingExposure = 1; this.outputColorSpace = SRGBColorSpace;
    this._size = { w: 300, h: 150 }; this._pr = 1; this._ready = false; this._engine = null; this._ecsBridge = null; this._ecsIds = new WeakMap(); this._ecsNext = 0; this._ecsErr = 0;
    this._scene = null; this._camera = null; this._frames = 0; this._objects = new Map(); this._overlays = new Map();
    this._gaps = new Set();
    this.debug = { checkShaderErrors: true };
    this.extensions = { has: () => false, get: () => null, init: () => {} };
    this.properties = { get: () => ({ programs: null }) };
    window.__threeCompat.renderer = this;
    this.info = { render: { calls: 0, triangles: 0, frame: 0 }, memory: { geometries: 0, textures: 0 }, programs: [] };
    this._init();
  }
  getContext() { return (this._engine && this._engine.gl) || null; }
  setScissorTest(on) { this._scissorTest = !!on; return this; }
  getScissorTest() { return !!this._scissorTest; }
  getViewport(t) { return t || this._vp || { x: 0, y: 0, w: this._size.w, h: this._size.h }; }
  getPixelRatio() { return this._pr; }
  setViewport(x, y, w, h) { this._vp = { x, y, w, h }; return this; }
  setScissor(x, y, w, h) { this._sc = { x, y, w, h }; return this; }
  clearDepth() { return this; }
  clear() { return this; }
  compile() { return this; }
  setRenderTarget(rt) { this._curRT = rt || null; return this; }
  getRenderTarget() { return this._curRT || null; }
  readRenderTargetPixels() {}
  compileAsync() { return Promise.resolve(this); }
  compileScript() {}
    static _local(file) {
    // local dev harness: host modules live on the same origin as the game
    return new URL(file, location.origin).href;
  }
  async _init() {
    try {
      const wlmod = await import('http://127.0.0.1:8131/host/web/wl.js');
      const { Weblood } = wlmod;
      const w = await Weblood.load(this.domElement, { wasmUrl: this.constructor._local('/host/web/wl.wasm') });
      this._engine = w; this._ready = true;
      if (w.setMaps) w.setMaps(true);
      w.resize(this._size.w, this._size.h, this._pr);
      for (const tex of (this._texQueue || [])) { try { tex.__slot = (tex.__data ? w.addTextureData(tex.__data.w, tex.__data.h, tex.__data.d) : w.addTextureCanvas(tex.image)) | 0; try { if (w.setTextureParams && (tex.wrapS === RepeatWrapping || tex.repeat.x !== 1 || tex.repeat.y !== 1)) w.setTextureParams(tex.__slot, { wrap: tex.wrapS === RepeatWrapping ? 'repeat' : 'clamp' }); } catch (e) {} this._bindTextureToMats(tex); } catch (e) { this._gap('queued addTexture: ' + (e && e.message)); } }
      this._texQueue = [];
      if (window.__threeCompat) window.__threeCompat.engine = w;
      // P1.6 shadow ECS import (opt-in via ?ecs=1): mirrors synced meshes into ECS entities through
      // SceneBridge; the legacy draw path is unchanged (default off => bit-identical behaviour).
      if (/[?&]ecs=1\b/.test(location.search)) {
        try {
          const sm = await import('http://127.0.0.1:8131/host/web/wl_scene_bridge.js');
          this._ecs = wlmod.ecsInit(w, 4096);
          this._ecsBridge = new sm.SceneBridge(this._ecs);
        } catch (e) { this._gap('ecs shadow init: ' + (e && e.message)); }
      }
    } catch (e) { console.error('[three-compat] engine init failed:', e); window.__threeCompatError = String(e && (e.stack || e)); }
  }
  getPixelRatio() { return this._pr; }
  setPixelRatio(p) { this._pr = p || 1; if (this._engine) this._engine.resize(this._size.w, this._size.h, this._pr); }
  setSize(w, h, updateStyle = true) {
    this._size = { w, h };
    if (updateStyle) { this.domElement.style.width = w + 'px'; this.domElement.style.height = h + 'px'; }
    this.domElement.width = Math.floor(w * this._pr); this.domElement.height = Math.floor(h * this._pr);
    if (this._engine) this._engine.resize(w, h, this._pr);
  }
  setAnimationLoop(fn) { if (!fn) return; if (this._raf) cancelAnimationFrame(this._raf); const loop = () => { this._raf = requestAnimationFrame(loop); fn(); }; this._raf = requestAnimationFrame(loop); }
  clear() { return this; }
  dispose() { if (this._raf) cancelAnimationFrame(this._raf); if (this._engine && this._engine.dispose) this._engine.dispose(); }
  render(scene, camera) {
    this._scene = scene; this._camera = camera;
    const w = this._engine;
    if (!this._ready || !w) return;
    window.__threeCompat.frames = this._frames; window.__threeCompat.gaps = Array.from(this._gaps); window.__threeCompat.error = window.__threeCompatError || null;
    const st = __threeCompat.stats;
    try { const s0 = performance.now(); this._sync(scene, camera); st.syncMs = (st.syncMs * 0.9) + (performance.now() - s0) * 0.1; this._frames++; st.lastN = this._objects.size; this.info.render.frame = this._frames;
      const r0 = performance.now(); w.render(); st.renderMs = (st.renderMs * 0.9) + (performance.now() - r0) * 0.1;
      const ri = w.info ? w.info().render : null;
      if (ri) { this.info.render.calls = ri.calls; this.info.render.triangles = ri.triangles; }
    } catch (e) { window.__threeCompatError = String(e && (e.stack || e)); console.error('[three-compat] render error:', e); }
  }
  _gap(msg) { if (!this._gaps.has(msg)) { this._gaps.add(msg); console.warn('[three-compat GAP] ' + msg); window.__threeCompat.gaps = Array.from(this._gaps); } }
  _matOpts(mat) {
    const o = { color: [mat.color.r, mat.color.g, mat.color.b] };
    if (mat.type === 'MeshBasicMaterial') o.kind = 'basic';
    else if (mat.type === 'MeshLambertMaterial') { o.kind = 'standard'; o.metalness = 0; o.roughness = 1; }
    else { o.kind = 'standard'; o.metalness = mat.metalness; o.roughness = mat.roughness; }
    const em = mat.emissive; if (mat.emissiveIntensity > 0 && (em.r || em.g || em.b)) { o.emissive = [em.r, em.g, em.b]; o.emissiveIntensity = mat.emissiveIntensity; }
    if (mat.transparent) { o.transparent = true; o.opacity = mat.opacity; }
    if (mat.side === DoubleSide) o.side = 'double'; else if (mat.side === BackSide) o.side = 'front'; else o.side = 'back';
    if (mat.vertexColors) { o.vertexColors = true; }
    if (mat.blending === AdditiveBlending) o.blending = 'additive';
    if (mat.transparent || o.transparent) o.mat = Object.assign({}, o.mat, { transparent: true, opacity: mat.opacity !== undefined ? mat.opacity : 1 });
    if (mat.blending === AdditiveBlending) o.mat = Object.assign({}, o.mat, { blending: 'additive' });
    if (mat.alphaTest) o.alphaTest = mat.alphaTest;
    if (mat.map && mat.map.__slot !== undefined) { o.texSlot = mat.map.__slot; const rp = mat.map.repeat; if (rp && (rp.x !== 1 || rp.y !== 1)) { o.uvTransform = { offset: [mat.map.offset ? mat.map.offset.x : 0, mat.map.offset ? mat.map.offset.y : 0], repeat: [rp.x, rp.y], rot: 0 }; o.mat = Object.assign({}, o.mat, { uvTransform: o.uvTransform }); } }
    else if (mat.map) { this._pendingTex = this._pendingTex || new Map(); if (!this._pendingTex.has(mat.map)) this._pendingTex.set(mat.map, []); this._pendingTex.get(mat.map).push(mat); }
    return o;
  }
  _normFloat(attr) {
    if (!attr || !attr.array) return null;
    const a = attr.array, n = attr.count, isz = attr.itemSize;
    if (a instanceof Float32Array && !attr.normalized) return a;
    const div = attr.normalized ? (a instanceof Uint8Array ? 255 : a instanceof Uint16Array ? 65535 : a instanceof Int8Array ? 127 : a instanceof Int16Array ? 32767 : 1) : 1;
    const out = new Float32Array(n * isz);
    for (let i = 0; i < n * isz; i++) out[i] = a[i] / div;
    return out;
  }
  _meshIdFor(geo, mat) {
    const key = mat.id;
    if (geo._wl) { const hit = geo._wl.get(key); if (hit !== undefined) return hit; }
    const w = this._engine;
    const pArr = typeof this._normFloat === 'function' ? this._normFloat(geo.attributes.position) : null;
    let nArr = (!geo._needNormals && geo.attributes.normal) ? this._normFloat(geo.attributes.normal) : null;
    if (nArr && geo.attributes.normal.itemSize === 4) { const c = nArr.length / 4, src = nArr, packed = new Float32Array(c * 3); for (let i = 0; i < c; i++) { packed[i*3] = src[i*4]; packed[i*3+1] = src[i*4+1]; packed[i*3+2] = src[i*4+2]; } nArr = packed; }
    const g = {
      positions: pArr || new Float32Array(0),
      normals: nArr,
      uvs: geo.attributes.uv ? this._normFloat(geo.attributes.uv) : null,
      indices: geo.index ? geo.index.array : null,
    };
    let id; const st = __threeCompat.stats; const t0 = performance.now();
    if (mat.flatShading && g.indices && g.indices.length) {
      const ic = g.indices.length, P = g.positions, N = g.normals, U = g.uvs;
      const fp = new Float32Array(ic * 3), fn = new Float32Array(ic * 3), fu = new Float32Array(ic * 2);
      for (let t = 0; t < ic; t += 3) {
        const a = g.indices[t] * 3, b = g.indices[t + 1] * 3, c = g.indices[t + 2] * 3;
        const abx = P[b] - P[a], aby = P[b + 1] - P[a + 1], abz = P[b + 2] - P[a + 2];
        const acx = P[c] - P[a], acy = P[c + 1] - P[a + 1], acz = P[c + 2] - P[a + 2];
        let nx = aby * acz - abz * acy, ny = abz * acx - abx * acz, nz = abx * acy - aby * acx;
        const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
        for (let k = 0; k < 3; k++) {
          const vi = g.indices[t + k], o = (t + k) * 3, o2 = (t + k) * 2;
          fp[o] = P[vi * 3]; fp[o + 1] = P[vi * 3 + 1]; fp[o + 2] = P[vi * 3 + 2];
          fn[o] = nx; fn[o + 1] = ny; fn[o + 2] = nz;
          fu[o2] = U ? U[vi * 2] : 0; fu[o2 + 1] = U ? U[vi * 2 + 1] : 0;
        }
      }
      const cA = geo.attributes.color;
      let fc = null;
      if (cA && cA.array) {
        const isz = cA.itemSize, ca = cA.array;
        fc = new Float32Array(ic * isz);
        for (let t = 0; t < ic; t++) {
          const vi = g.indices[t];
          for (let q = 0; q < isz; q++) fc[t * isz + q] = ca[vi * isz + q];
        }
        geo.attributes.color = { array: fc, itemSize: isz, count: ic, needsUpdate: false };
      }
      g.positions = fp; g.normals = fn; g.uvs = fu; g.indices = null;
    }
    const opts = this._matOpts(mat);
    const colA = geo.attributes.color;
    const vcount = g.positions ? g.positions.length / 3 : 0;
    let rgba = null;
    if (colA && (mat.vertexColors || mat.isShaderMaterial) && colA.array && colA.array.length === vcount * colA.itemSize) {
      rgba = new Float32Array(vcount * 4);
      const isz = colA.itemSize, a = colA.array;
      const cdiv = colA.normalized ? (a instanceof Uint8Array ? 255 : a instanceof Uint16Array ? 65535 : 1) : 1;
      for (let i = 0; i < vcount; i++) { rgba[i*4] = a[i*isz] / cdiv; rgba[i*4+1] = a[i*isz+1] / cdiv; rgba[i*4+2] = a[i*isz+2] / cdiv; rgba[i*4+3] = (isz === 4 ? a[i*isz+3] : cdiv) / cdiv; }
    }
    try {
      if (rgba) opts.mat = Object.assign({}, opts.mat, { vertexColors: true });
      id = w.addGeometry(g, opts); st.adds++; st.geos++; st.mats++; st.addMs += performance.now() - t0;
    } catch (e) {
      this._gap('addGeometry failed: ' + (e && e.message));
      return -1;
    }
    if (id >= 0) { mat.__wlId = id; try { const mid = w.meshes[id] ? w.meshes[id].matId : (w.geo[ABI.G_MESH_TBL + id * ABI.MESH_HDR + ABI.MESH_MAT] | 0); this._matByMat = this._matByMat || new Map(); this._matByMat.set(mat, mid); } catch (e) {} }
    if (id >= 0 && rgba) {
      w.meshColors = w.meshColors || {};
      w.meshColors[id] = rgba;
      if (w.meshes && w.meshes.length === id + 1) { w.meshes.pop(); w._pushMeshVao(id); }
    }
    if (mat.type === 'ShaderMaterial') this._applyShaderMat(id, mat);
    if (!geo._wl) geo._wl = new Map();
    geo._wl.set(key, id);
    geo._wlEng = w;
    return id;
  }
  _bindTextureToMats(tex) {
    const w = this._engine; if (!w || !this._matByMat) return;
    for (const mat of ((this._pendingTex && this._pendingTex.get(tex)) || [])) {
      const matId = this._matByMat.get(mat);
      if (matId === undefined) continue;
      try { if (w.setMaterialTex) w.setMaterialTex(matId, tex.__slot); if (w._mat) { const d = w._mat(matId); if (tex.repeat && (tex.repeat.x !== 1 || tex.repeat.y !== 1)) d.uvX = { offset: [tex.offset ? tex.offset.x : 0, tex.offset ? tex.offset.y : 0], repeat: [tex.repeat.x, tex.repeat.y], rot: 0 }; } if (this._matCache) this._matCache[matId] = null; } catch (e) {}
    }
  }
  _applyShaderMat(id, mat) {
    const w = this._engine;
    const matId = w.geo[ABI.G_MESH_TBL + id * ABI.MESH_HDR + ABI.MESH_MAT] | 0;
    // light GLSL->host adapter: supports the common "world-position procedural" pattern (sky dome etc.)
    const fs = mat.fragmentShader || '';
    if (!/gl_FragColor/.test(fs)) { this._gap('ShaderMaterial without gl_FragColor not translated'); return; }
    if (!/modelMatrix|vWorldPos|varying/.test(fs + (mat.vertexShader || ''))) { this._gap('ShaderMaterial pattern not translated'); return; }
    let body = fs.replace(/\bvarying\b/g, 'in').replace(/\bgl_FragColor\b/g, 'o')
      .replace(/\bvWorldPos\b/g, 'v_wp').replace(/\bvWorldPosS?\b/g, 'v_wp')
      .replace(/\bvUv\b/g, 'v_uv').replace(/\bvNormal\b/g, 'v_wn');
    // strip original `varying` declarations (now `in v_wp` etc.) that duplicate the host's varyings
    body = body.replace(/\btexture2D\s*\(/g, 'texture(').replace(/\btextureCube\s*\(/g, 'texture(');
    body = body.replace(/^\s*#include\s+<[^>]*>\s*$/gm, '');
    body = body.replace(/\bvCol\b/g, 'v_col');
    const _keepV = new Set(['v_wp','v_wn','v_uv','v_tint','v_col','v_fog','vShadowCoord','v_sha']);
    const _vfall = [];
    body = body.replace(/^\s*(?:in|varying)\s+(?:(?:flat|smooth|centroid)\s+)?(?:(?:lowp|mediump|highp)\s+)?(vec[234]|float)\s+([A-Za-z_][A-Za-z0-9_, \t]*);[^\n]*$/gm, (m, ty, names) => {
      for (const raw of names.split(',')) { const nm = raw.trim(); if (nm && !_keepV.has(nm)) _vfall.push([nm, ty]); }
      return '';
    });
    for (const [nm, ty] of _vfall) {
      const fb = nm === 'vAlpha' ? '1.0' : ty === 'float' ? '0.0' : ty === 'vec2' ? 'vec2(0.0)' : ty === 'vec3' ? 'vec3(0.0,1.0,0.0)' : 'vec4(0.0,0.0,0.0,1.0)';
      body = body.replace(new RegExp('\\b' + nm + '\\b', 'g'), fb);
    }
    body = body.replace(/^\s*in\s+vec[234]\s+(v_wp|v_uv|v_wn|v_col|v_tint|vShadowCoord)\s*;\s*$/gm, '');
    // drop the user's own uniform declarations (we declare them from material.uniforms above)
    body = body.replace(/\buniform\s+(?:float|vec[234]|mat[234]|int|sampler2D|samplerCube)\s+[^;]+;/g, '');
    const uniforms = {}; const decls = []; let _custUnit = 14;
    for (const k of Object.keys(mat.uniforms || {})) {
      const u = mat.uniforms[k]; const v = u && u.value;
      if (v && v.isColor) { uniforms[k] = [v.r, v.g, v.b]; decls.push('uniform vec3 ' + k + ';'); }
      else if (v && v.isVector3) { uniforms[k] = [v.x, v.y, v.z]; decls.push('uniform vec3 ' + k + ';'); }
      else if (v && v.isVector2) { uniforms[k] = [v.x, v.y]; decls.push('uniform vec2 ' + k + ';'); }
      else if (v && v.isVector4) { uniforms[k] = [v.x, v.y, v.z, v.w]; decls.push('uniform vec4 ' + k + ';'); }
      else if (v && v.isTexture) {
        let slot = v.__slot;
        if (slot === undefined && w) {
          if (this._skyFallbackSlot === undefined) {
            const cv = document.createElement('canvas'); cv.width = 8; cv.height = 64; const cx = cv.getContext('2d');
            const gr = cx.createLinearGradient(0, 0, 0, 64);
            gr.addColorStop(0, '#6fa8e0'); gr.addColorStop(0.55, '#bcd6ee'); gr.addColorStop(1, '#e6ecf2');
            cx.fillStyle = gr; cx.fillRect(0, 0, 8, 64);
            try { this._skyFallbackSlot = w.addTextureCanvas(cv) | 0; } catch (e) { this._skyFallbackSlot = 0; }
          }
          slot = this._skyFallbackSlot;
          this._gap('ShaderMaterial texture uniform ' + k + ' bound to fallback sky gradient');
        }
        if (slot !== undefined && _custUnit < 16) { uniforms[k] = { texSlot: slot, unit: _custUnit++ }; decls.push('uniform sampler2D ' + k + ';'); }
        else this._gap('ShaderMaterial texture uniform ' + k + ' not bound');
      }
      else if (typeof v === 'number') { uniforms[k] = v; decls.push('uniform float ' + k + ';'); }
      else this._gap('ShaderMaterial uniform type for ' + k + ' not translated');
    }
    const frag = '#version 300 es\nprecision highp float;\nuniform float u_time;\nin vec3 v_wp;\nin vec3 v_wn;\nin vec2 v_uv;\nin vec3 v_tint;\nin vec3 v_col;\nin float v_fog;\nin vec4 v_shadow;\nout vec4 o;\n' + decls.join('\n') + '\n' + body;
    try { w.setMaterialShader(matId, { fragment: frag, uniforms }); } catch (e) { this._gap('setMaterialShader failed: ' + (e && e.message)); }
  }
  _sync(scene, camera) {
    const w = this._engine;
    // diagnostic bisect flags: localStorage is synchronous IPC in Chrome — read them ONCE per frame, not per object
    const ls = this._ls || (this._ls = {});
    ls.nobasic = localStorage.getItem('wl_nobasic'); ls.noterrain = localStorage.getItem('wl_noterrain');
    ls.onlyterrain = localStorage.getItem('wl_onlyterrain'); ls.nosky = localStorage.getItem('wl_nosky');
    ls.maxmesh = +(localStorage.getItem('wl_maxmesh') || 0);
    // scene background / fog
    if (scene.background && scene.background.isColor) {
      const c = scene.background;
      if (!this._bg || this._bg[0] !== c.r || this._bg[1] !== c.g || this._bg[2] !== c.b) { this._bg = [c.r, c.g, c.b]; w.setClear(c.r, c.g, c.b); }
    }
    // scene.background = Texture | CubeTexture -> host fullscreen background (default colour-clear path untouched)
    const bgO = scene.background;
    let bgKey = null;
    if (bgO && bgO.isTexture) {
      if (bgO.isCubeTexture) {
        if (bgO.__cubeSlot < 0 && !bgO.__cubePending && bgO.urls && w.addCubeTexture) {
          bgO.__cubePending = true;
          Promise.resolve(w.addCubeTexture(bgO.urls)).then((sl) => { bgO.__cubeSlot = sl | 0; bgO.__cubePending = false; }).catch(() => { bgO.__cubePending = false; this._gap('scene.background CubeTexture upload'); });
        }
        if (bgO.__cubeSlot >= 0) bgKey = 'cube:' + bgO.__cubeSlot;
      } else {
        const slot = bgO.__slot | 0;
        const img = bgO.image || {};
        const W = img.width || img.videoWidth || img.naturalWidth || 1, H = img.height || img.videoHeight || img.naturalHeight || 1;
        bgKey = 'tex:' + slot + ':' + (W / H).toFixed(3) + ':' + (bgO.flipY === false ? 0 : 1);
        if (slot && this._bgKey !== bgKey) {
          try { w.setBackground({ kind: 'tex', slot, aspect: W / H, flipY: bgO.flipY !== false }); } catch (e) { this._gap('scene.background tex: ' + (e && e.message)); }
        }
      }
      if (bgO.isCubeTexture && bgKey && this._bgKey !== bgKey) {
        try { w.setBackground({ kind: 'cube', slot: bgO.__cubeSlot | 0, flipY: bgO.flipY !== false }); } catch (e) { this._gap('scene.background cube: ' + (e && e.message)); }
      }
    }
    if (bgKey !== this._bgKey) {
      this._bgKey = bgKey;
      if (!bgKey && w.setBackground) { try { w.setBackground(null); } catch (e) {} }
    }
    if (scene.fog) {
      const f = scene.fog;
      if (f.isFogExp2) w.setFogExp2(f.density, f.color.r, f.color.g, f.color.b);
      else if (f.isFog) { w.setFogLinear(f.near, f.far, f.color.r, f.color.g, f.color.b); }
    }
    // tone mapping
    const tm = this.toneMapping, exp = this.toneMappingExposure;
    if (this._tm !== tm || this._tmExp !== exp) {
      this._tm = tm; this._tmExp = exp;
      const TMM = { 1: 'linear', 2: 'reinhard', 3: 'cineon', 4: 'aces', 6: 'agx', 7: 'neutral' };
      if (tm === ACESFilmicToneMapping) w.setToneMapping(true, exp, 'aces');
      else if (TMM[tm]) w.setToneMapping(true, exp, TMM[tm]);
      else w.setToneMapping(false);
    }
    // lights + shadow config
    let sun = null, hemi = null, amb = null;
    const pts = [];
    scene.traverse((o) => {
      if (o.isDirectionalLight && !sun) sun = o;
      else if (o.isHemisphereLight && !hemi) hemi = o;
      else if (o.isAmbientLight && !amb) amb = o;
      else if (o.isPointLight || o.isSpotLight) pts.push(o);
    });
    if (sun) {
      sun._syncWorld();
      const d = sun._wp, col = sun.color;
      const key = [d.x, d.y, d.z, col.r, col.g, col.b, sun.intensity].join(',');
      if (key !== this._lightKey) {
        this._lightKey = key;
        w.setDirectionalLight({ pos: [d.x, d.y, d.z], target: [0, 0, 0], color: [col.r, col.g, col.b], intensity: sun.intensity * INV_PI });
      }
      if (sun.castShadow && this.shadowMap && this.shadowMap.enabled) {
        const sz = Math.min(2048, Math.round(sun.shadow.mapSize.x || 1024));
        const mode = this.shadowMap.type === PCFSoftShadowMap ? 'pcfsoft' : 'pcf';
        const bias = Math.abs(sun.shadow.bias || 0) || 0.004;
        const sk = sz + ':' + mode + ':' + bias + ':' + (sun.shadow.radius || 1);
        const sc = sun.shadow.camera; const half = Math.max(Math.abs(sc.right || 5), Math.abs(sc.left || 5));
        const sk2 = sk + ':' + half + ':' + sc.far;
        if (sk2 !== this._shKey) { this._shKey = sk2; w.setShadows(true, { size: sz, mode, bias, radius: sun.shadow.radius || 1, extent: half > 0 ? half : undefined, depth: sc.far > 0 ? sc.far : undefined }); }
        const ext = sun.shadow.camera.right - sun.shadow.camera.left;
      } else if (this._shOn) { this._shOn = false; w.setShadows(false); }
      this._shOn = sun.castShadow && this.shadowMap && this.shadowMap.enabled;
    }
    const envOn = !!(scene.environment && scene.environment.isTexture);
    if (hemi) { const k = hemi.color.r + ',' + hemi.color.g + ',' + hemi.color.b + ',' + hemi.groundColor.r + ',' + hemi.intensity + ':' + (envOn ? 1 : 0); if (k !== this._hemiKey) { this._hemiKey = k;
      const i = hemi.intensity * INV_PI; const e = envOn ? 1 : 0;
      w.setEnv([hemi.color.r * i + 0.55 * e, hemi.color.g * i + 0.58 * e, hemi.color.b * i + 0.62 * e], [hemi.groundColor.r * i + 0.28 * e, hemi.groundColor.g * i + 0.27 * e, hemi.groundColor.b * i + 0.26 * e]);
      w.setAmbient(0, 0, 0); } }
    else if (amb) { const ai = amb.intensity * INV_PI; w.setAmbient(amb.color.r * ai, amb.color.g * ai, amb.color.b * ai); }
    else if (envOn) { w.setEnv([0.55, 0.58, 0.62], [0.28, 0.27, 0.26]); w.setAmbient(0, 0, 0); }
    if (pts.length) {
      const pl = pts.slice(0, 4).map((p) => { p._syncWorld(); const leg = p.distance === 0; return { pos: [p._wp.x, p._wp.y, p._wp.z], color: [p.color.r, p.color.g, p.color.b], intensity: p.intensity * INV_PI * (leg ? 24000 : 1), range: p.distance || 600 }; });
      const pk = JSON.stringify(pl); if (pk !== this._ptsKey) { this._ptsKey = pk; w.setLights({ points: pl }); }
    }
    // camera
    {
      camera._syncWorld();
      const e = camera._wp;
      let tgt = camera._lookTarget;
      if (!tgt) { const q = camera._wq; const fw = new Vector3(0, 0, -1).applyQuaternion({ x: q[0], y: q[1], z: q[2], w: q[3] }); tgt = new Vector3(e.x + fw.x, e.y + fw.y, e.z + fw.z); }
      const k = [e.x, e.y, e.z, tgt.x, tgt.y, tgt.z, camera.fov, camera.near, camera.far, this._size.w / this._size.h].join(',');
      if (k !== this._camKey) { this._camKey = k; w.setCamera([e.x, e.y, e.z], [tgt.x, tgt.y, tgt.z], [0, 1, 0], camera.fov * Math.PI / 180, camera.near, camera.far); }
      this._camPos = [e.x, e.y, e.z];
      window.__threeCompat.cam = { eye: [e.x, e.y, e.z], tgt: [tgt.x, tgt.y, tgt.z], fov: camera.fov, near: camera.near, far: camera.far };
    }
    // sky backdrop: a ShaderMaterial dome (name 'sky' / renderOrder <= -999) maps to the host setSky()
    let skyCfg = null;
    scene.traverse((o) => {
      if (skyCfg || !o.isMesh || !o.material || !o.material.isShaderMaterial) return;
      if (!(o.name === 'sky' || o.renderOrder <= -999)) return;
      const U = o.material.uniforms || {};
      const col = (u, d) => (u && u.value && u.value.isColor) ? [u.value.r, u.value.g, u.value.b] : d;
      const v3u = (u, d) => (u && u.value && u.value.isVector3) ? [u.value.x, u.value.y, u.value.z] : d;
      const num = (u, d) => (u && typeof u.value === 'number') ? u.value : d;
      skyCfg = {
        top: col(U.uTop, [0.435, 0.659, 0.878]),
        horizon: col(U.uHorizon, [0.902, 0.925, 0.949]),
        ground: col(U.uHorizon, [0.35, 0.35, 0.36]),
        sunDir: v3u(U.uSunDir, [0.3, 0.6, 0.3]),
        sunColor: col(U.uSunColor, [1.0, 0.95, 0.85]),
        sunSize: Math.min(0.9999, Math.max(0.5, num(U.uSunSize, 0.998))),
      };
    });
    const skyKey = skyCfg ? JSON.stringify(skyCfg) : 'null';
    if (skyKey !== this._skyKey) { this._skyKey = skyKey; try { w.setSky(skyCfg); } catch (e) { this._gap('setSky: ' + (e && e.message)); } }
    // objects
    const seen = new Set();
    scene.traverse((o) => {
      if (o === scene || o.isLight || o.isCamera) return;
      if (o.isMesh && (o.name === 'sky' || o.renderOrder <= -999)) return;
      if (o.isMesh || o.isPoints || o.isInstancedMesh) {
        if (o.onBeforeRender && o.onBeforeRender !== Object3D.prototype.onBeforeRender) {
          try { o.onBeforeRender(this, scene, this._camera, o.geometry, o.material, null); } catch (e) { this._gap('onBeforeRender: ' + (e && e.message)); }
        }
      }
      if (o.isInstancedMesh) this._syncInstances(o, seen);
      else if (o.isMesh) this._syncMesh(o, seen);
      else if (o.isPoints) this._syncPoints(o, seen);
      else if (o.isLine) this._syncLines(o, seen);
    });
    // hide removed entities
    for (const [o, ent] of this._objects) {
      if (!seen.has(o) && !o.isPoints) { w.setScale(ent, 0); }
    }
    for (const [o, ov] of this._overlays) {
      if (!seen.has(o) && o.isLine && ov.count !== 0) { ov.count = 0; try { w._invalidateDlist && w._invalidateDlist(); } catch (e) {} }
    }
    if (this._ecsBridge) this._syncEcsShadow();
  }
  _syncEcsShadow() {
    try {
      const objs = [];
      for (const [o] of this._objects) {
        if (o.isPoints) continue;
        let key = this._ecsIds.get(o);
        if (key === undefined) { key = 'o' + (this._ecsNext++); this._ecsIds.set(o, key); }
        objs.push({ key, mesh: (o._ecsMesh|0), pos: [o._wp.x, o._wp.y, o._wp.z], quat: [o._wq[0], o._wq[1], o._wq[2], o._wq[3]], scale: [o._ws.x, o._ws.y, o._ws.z], visible: o.visible !== false, flags: 1 });
      }
      const n = this._ecsBridge.sync(objs);
      const st = window.__threeCompat.stats;
      const ex = this._ecs.extract();
      st.ecs = { entities: n, spawned: this._ecsBridge.stats.spawned, despawned: this._ecsBridge.stats.despawned, fieldsWritten: this._ecsBridge.stats.fieldsWritten, alive: this._ecs.alive(), extract: { count: ex.count, opaque: ex.phases.opaque, transparent: ex.phases.transparent, overlay: ex.phases.overlay } };
    } catch (e) { if (!this._ecsErr) { this._ecsErr = 1; this._gap('ecs shadow: ' + (e && e.message)); } }
  }
  _syncInstances(o, seen) {
    const w = this._engine;
    o._syncWorld();
    const id = this._meshIdFor(o.geometry, o.material);
    if (id < 0) return;
    const cnt = Math.min(o.count | 0, 1500);
    if (!o._instEnts) o._instEnts = [];
    const im = o.instanceMatrix.array, ic = o.instanceColor ? o.instanceColor.array : null;
    const pm = new Matrix4().compose({ x: o._wp.x, y: o._wp.y, z: o._wp.z }, { x: o._wq[0], y: o._wq[1], z: o._wq[2], w: o._wq[3] }, { x: o._ws.x, y: o._ws.y, z: o._ws.z });
    const tmp = new Matrix4(), q = new Quaternion();
    let spawned = 0;
    for (let i = 0; i < cnt; i++) {
      tmp.fromArray(im, i * 16);
      const m4 = new Matrix4().multiplyMatrices(pm, tmp);
      let sx = Math.hypot(m4[0], m4[1], m4[2]) || 1, sy = Math.hypot(m4[4], m4[5], m4[6]) || 1, sz = Math.hypot(m4[8], m4[9], m4[10]) || 1;
      if (sx * sy * sz === 0) { if (o._instEnts[i]) w.setScale(o._instEnts[i], 0); continue; }
      const r = m4.clone(); r[0] /= sx; r[1] /= sx; r[2] /= sx; r[4] /= sy; r[5] /= sy; r[6] /= sy; r[8] /= sz; r[9] /= sz; r[10] /= sz;
      q.setFromRotationMatrix(r);
      const px = m4[12], py = m4[13], pz = m4[14];
      let ent = o._instEnts[i];
      if (!ent) { try { ent = w.spawn(id, px, py, pz, 1); o._instEnts[i] = ent; spawned++; } catch (e) { this._gap('instanced entity cap reached (' + o.count + ')'); break; } }
      w.setPos(ent, px, py, pz); w.setQuat(ent, q.x, q.y, q.z, q.w); w.setScale(ent, sx, sy, sz);
      if (ic) { try { w.setTint(ent, ic[i * 3], ic[i * 3 + 1], ic[i * 3 + 2]); } catch (e) {} }
    }
    for (let i = cnt; i < o._instEnts.length; i++) if (o._instEnts[i]) w.setScale(o._instEnts[i], 0);
    seen.add(o);
  }
  _syncMesh(o, seen) {
    const w = this._engine;
    if (o.name === 'sky' || o.renderOrder <= -999) return;
    o._syncWorld();
    let ent = this._objects.get(o);
    if (o.visible === false) { if (ent !== undefined) w.setScale(ent, 0); return; }
    const ls = this._ls;
    const mt = o.material && o.material.type;
    if (ls.nobasic && mt === 'MeshBasicMaterial') { if (ent !== undefined) w.setScale(ent, 0); return; }
    if (ls.noterrain && o.geometry && o.geometry.attributes && o.geometry.attributes.position && o.geometry.attributes.position.count > 10000) { if (ent !== undefined) w.setScale(ent, 0); return; }
    if (ls.onlyterrain && !(o.geometry && o.geometry.attributes && o.geometry.attributes.position && o.geometry.attributes.position.count > 10000)) { if (ent !== undefined) w.setScale(ent, 0); return; }
    if (mt === 'ShaderMaterial' && ls.nosky) { if (ent !== undefined) w.setScale(ent, 0); return; }
    if (ent === undefined) {
      const cap = ls.maxmesh;
      if (cap && this._objects.size >= cap) { this._gap('bisect object cap ' + cap); return; }
      const id = this._meshIdFor(o.geometry, o.material);
      if (id < 0) return;
      if (this._ecsBridge) o._ecsMesh = id;
      try { ent = w.spawn(id, o._wp.x, o._wp.y, o._wp.z, 1); } catch (e) { this._gap('spawn failed: ' + (e && e.message)); return; }
      this._objects.set(o, ent);
    }
    const wp = o._wp, wq = o._wq, ws = o._ws;
    let sf = o._sf;
    if (sf === undefined) { const m = o.material; sf = o._sf = !!(m && m.isShaderMaterial && /cameraPosition/.test(m.vertexShader || '')); }
    let px = wp.x, py = wp.y, pz = wp.z, q0 = wq[0], q1 = wq[1], q2 = wq[2], q3 = wq[3], sx = ws.x, sy = ws.y, sz = ws.z;
    if (sf) { const c = this._camPos || [0, 0, 0]; px = c[0]; py = c[1]; pz = c[2]; q0 = 0; q1 = 0; q2 = 0; q3 = 1; sx = sy = sz = 1; }
    if (o._lpx !== px || o._lpy !== py || o._lpz !== pz) { w.setPos(ent, px, py, pz); o._lpx = px; o._lpy = py; o._lpz = pz; }
    if (o._lq0 !== q0 || o._lq1 !== q1 || o._lq2 !== q2 || o._lq3 !== q3) { w.setQuat(ent, q0, q1, q2, q3); o._lq0 = q0; o._lq1 = q1; o._lq2 = q2; o._lq3 = q3; }
    if (o._lsx !== sx || o._lsy !== sy || o._lsz !== sz) { w.setScale(ent, sx, sy, sz); o._lsx = sx; o._lsy = sy; o._lsz = sz; }
    seen.add(o);
  }
  _syncLines(o, seen) {
    const w = this._engine;
    if (o.visible === false) return;
    o._syncWorld();
    const posAttr = o.geometry && o.geometry.attributes && o.geometry.attributes.position;
    if (!posAttr) return;
    const arr = posAttr.array, n = Math.floor(arr.length / 3);
    const tx = o._wp.x, ty = o._wp.y, tz = o._wp.z, sx = o._ws.x, sy = o._ws.y, sz = o._ws.z;
    const q = { x: o._wq[0], y: o._wq[1], z: o._wq[2], w: o._wq[3] };
    const outCount = o.isLineSegments ? n : Math.max(0, n - 1) * 2;
    const out = new Float32Array(outCount * 3);
    const v = new Vector3();
    const put = (dst, src) => {
      v.set(arr[src * 3] * sx, arr[src * 3 + 1] * sy, arr[src * 3 + 2] * sz).applyQuaternion(q);
      out[dst * 3] = v.x + tx; out[dst * 3 + 1] = v.y + ty; out[dst * 3 + 2] = v.z + tz;
    };
    if (o.isLineSegments) { for (let i = 0; i < n; i++) put(i, i); }
    else { let k = 0; for (let i = 0; i < n - 1; i++) { put(k++, i); put(k++, i + 1); } }
    const col = o.material && o.material.color ? [o.material.color.r, o.material.color.g, o.material.color.b] : [1, 1, 1];
    let ov = this._overlays.get(o);
    try {
      if (ov === undefined) { ov = w.addLines(out, col); this._overlays.set(o, ov); }
      else { w.updateOverlay(ov, out); if (ov.color) { ov.color[0] = col[0]; ov.color[1] = col[1]; ov.color[2] = col[2]; } }
    } catch (e) { this._gap('lines: ' + (e && e.message)); return; }
    seen.add(o);
  }
  _syncPoints(o, seen) {
    const w = this._engine;
    o._syncWorld();
    const posAttr = o.geometry.attributes.position;
    if (!posAttr) return;
    if (o.material && o.material.isShaderMaterial) { this._gap('ShaderMaterial Points (particle FX) skipped'); return; }
    let ov = this._overlays.get(o);
    let arr = posAttr.array;
    // apply object world transform (points are in local space)
    const tx = o._wp.x, ty = o._wp.y, tz = o._wp.z, s = o._ws.x;
    const transformed = new Float32Array(arr.length);
    const q = { x: o._wq[0], y: o._wq[1], z: o._wq[2], w: o._wq[3] };
    const v = new Vector3();
    for (let i = 0; i < arr.length; i += 3) { v.set(arr[i] * s, arr[i + 1] * s, arr[i + 2] * s).applyQuaternion(q); transformed[i] = v.x + tx; transformed[i + 1] = v.y + ty; transformed[i + 2] = v.z + tz; }
    const col = o.material.color;
    const count = transformed.length / 3;
    if (ov === undefined) {
      const _add = o.material.blending === AdditiveBlending;
      if (o.material.transparent && o.material.opacity !== 1) this._gap('PointsMaterial.opacity mapped as point alpha');
      if (_add) this._gap('PointsMaterial AdditiveBlending mapped');
      const cA = o.geometry.attributes.color;
      const pcols = (o.material.vertexColors && cA && cA.array && cA.array.length === transformed.length) ? (cA.itemSize === 4 ? (() => { const a = new Float32Array(transformed.length); for (let i = 0; i < transformed.length / 3; i++) { a[i*3] = cA.array[i*4]; a[i*3+1] = cA.array[i*4+1]; a[i*3+2] = cA.array[i*4+2]; } return a; })() : cA.array) : null;
      try { ov = w.addPoints(transformed, [col.r, col.g, col.b], o.material.size !== undefined ? Math.max(1, o.material.size) : 5.0, { alpha: o.material.transparent ? o.material.opacity : 1, additive: _add, colors: pcols }); this._overlays.set(o, ov); } catch (e) { this._gap('addPoints failed: ' + (e && e.message)); return; }
      // NOTE: three's PointsMaterial.size is in world units (distance attenuated); host size is pixels -> approximation
      if (o.material.size !== undefined && o.material.size !== 5) this._gap('PointsMaterial.size mapped as pixels (three size is world units, attenuated)');
    } else {
      w.updateOverlay(ov, transformed);
      ov.color[0] = col.r; ov.color[1] = col.g; ov.color[2] = col.b;
      // host overlay stores static colour at creation; per-vertex colours are a gap
    }
    // visible count: keep as-is
    seen.add(o);
  }
}
export class GridHelper extends LineSegments {
  constructor(size = 10, divisions = 10, color1 = 0x444444, color2 = 0x888888) {
    super(new BufferGeometry(), new LineBasicMaterial({ color: color1 }));
    this.type = 'GridHelper';
    divisions = Math.max(1, divisions | 0);
    const half = size / 2, step = size / divisions, pts = [];
    for (let i = 0, k = -half; i <= divisions; i++, k += step) {
      pts.push(-half, 0, k, half, 0, k);
      pts.push(k, 0, -half, k, 0, half);
    }
    this.geometry.setAttribute('position', new Float32BufferAttribute(new Float32Array(pts), 3));
  }
}
export class AxesHelper extends Group {
  constructor(size = 1) {
    super(); this.type = 'AxesHelper';
    const mk = (x, y, z, c) => {
      const g = new BufferGeometry();
      g.setAttribute('position', new Float32BufferAttribute(new Float32Array([0, 0, 0, x, y, z]), 3));
      return new Line(g, new LineBasicMaterial({ color: c }));
    };
    this.add(mk(size, 0, 0, 0xff0000), mk(0, size, 0, 0x00ff00), mk(0, 0, size, 0x0000ff));
  }
}
export class BoxHelper extends LineSegments {
  constructor(object, color = 0xffff00) {
    super(new BufferGeometry(), new LineBasicMaterial({ color }));
    this.type = 'BoxHelper';
    const p = [];
    const e = [-0.5, 0.5];
    for (let i = 0; i < 4; i++) {
      const a = e[i & 1], b = e[(i >> 1) & 1];
      p.push(a, b, -0.5, a, b, 0.5);
      p.push(a, -0.5, b, a, 0.5, b);
      p.push(-0.5, a, b, 0.5, a, b);
    }
    this.geometry.setAttribute('position', new Float32BufferAttribute(new Float32Array(p), 3));
    this.object = object || null;
    if (object) this.update();
  }
  update(object) {
    if (object) this.object = object;
    const obj = this.object; if (!obj) return this;
    const box = new Box3(), v = new Vector3();
    obj.traverse((m) => {
      const pa = m.geometry && m.geometry.attributes && m.geometry.attributes.position;
      if (!pa) return;
      if (m._syncWorld) m._syncWorld();
      m.geometry.computeBoundingBox();
      const bb = m.geometry.boundingBox; if (!bb || bb.isEmpty()) return;
      const q = { x: m._wq[0], y: m._wq[1], z: m._wq[2], w: m._wq[3] };
      const wx = m._wp.x, wy = m._wp.y, wz = m._wp.z, sx = m._ws.x, sy = m._ws.y, sz = m._ws.z;
      for (let i = 0; i < 8; i++) {
        v.set((i & 1 ? bb.max.x : bb.min.x) * sx, (i & 2 ? bb.max.y : bb.min.y) * sy, (i & 4 ? bb.max.z : bb.min.z) * sz).applyQuaternion(q);
        box.expandByPoint(v.set(v.x + wx, v.y + wy, v.z + wz));
      }
    });
    if (box.isEmpty()) return this;
    const c = box.getCenter(new Vector3()), sz = box.getSize(new Vector3());
    this.position.set(c.x, c.y, c.z);
    this.scale.set(Math.max(sz.x, 1e-4), Math.max(sz.y, 1e-4), Math.max(sz.z, 1e-4));
    return this;
  }
}

// ---- r160 compatibility exports needed by three addons (GLTFLoader, Octree, helpers) ----
export const TrianglesDrawMode = 0, TriangleStripDrawMode = 1, TriangleFanDrawMode = 2;
export const InterpolateDiscrete = 2300, InterpolateLinear = 2301;

const _e1 = new Vector3(), _e2 = new Vector3(), _e3 = new Vector3();
function _vsub(a, b, t) { t.x = a.x - b.x; t.y = a.y - b.y; t.z = a.z - b.z; return t; }
function _vadd(a, b, t) { t.x = a.x + b.x; t.y = a.y + b.y; t.z = a.z + b.z; return t; }
function _vcross(a, b, t) { const ax = a.x, ay = a.y, az = a.z, bx = b.x, by = b.y, bz = b.z; t.x = ay * bz - az * by; t.y = az * bx - ax * bz; t.z = ax * by - ay * bx; return t; }
function _vdot(a, b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
function _vlen(a) { return Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z); }
function _vnorm(a) { const l = _vlen(a) || 1; a.x /= l; a.y /= l; a.z /= l; return a; }

export class Line3 {
  constructor(start = new Vector3(), end = new Vector3()) { this.start = start; this.end = end; this.isLine3 = true; }
  set(start, end) { this.start.copy(start); this.end.copy(end); return this; }
  copy(l) { this.start.copy(l.start); this.end.copy(l.end); return this; }
  clone() { return new Line3(this.start.clone(), this.end.clone()); }
  delta(target) { return _vsub(this.end, this.start, target); }
  at(t, target) { target.x = this.start.x + (this.end.x - this.start.x) * t; target.y = this.start.y + (this.end.y - this.start.y) * t; target.z = this.start.z + (this.end.z - this.start.z) * t; return target; }
  closestPointToPointParameter(point, clampToLine) {
    const d = _vsub(this.end, this.start, _e1);
    const l2 = _vdot(d, d);
    if (l2 === 0) return 0;
    let t = _vdot(_vsub(point, this.start, _e2), d) / l2;
    if (clampToLine) t = Math.max(0, Math.min(1, t));
    return t;
  }
  closestPointToPoint(point, clampToLine, target) { return this.at(this.closestPointToPointParameter(point, clampToLine), target); }
  distanceSqToPoint(point) { const t = this.closestPointToPointParameter(point, true), p = this.at(t, _e3); return (p.x - point.x) ** 2 + (p.y - point.y) ** 2 + (p.z - point.z) ** 2; }
  distanceToPoint(point) { return Math.sqrt(this.distanceSqToPoint(point)); }
  distanceSqToLine3(line) {
    // closest distance between two segments (used by Octree's lineToLineClosestPoints via its own helper)
    return 0;
  }
}

export class Plane {
  constructor(normal = new Vector3(1, 0, 0), constant = 0) { this.normal = normal; this.constant = constant; this.isPlane = true; }
  set(nx, ny, nz, c) { this.normal.set(nx, ny, nz); this.constant = c; return this; }
  setFromNormalAndCoplanarPoint(normal, point) { this.normal.copy(normal); this.constant = -_vdot(point, this.normal); return this; }
  copy(p) { this.normal.copy(p.normal); this.constant = p.constant; return this; }
  clone() { return new Plane(this.normal.clone(), this.constant); }
  normalize() { const l = _vlen(this.normal) || 1; this.normal.x /= l; this.normal.y /= l; this.normal.z /= l; this.constant /= l; return this; }
  distanceToPoint(point) { return _vdot(this.normal, point) + this.constant; }
  distanceToSphere(sphere) { return this.distanceToPoint(sphere.center) - sphere.radius; }
  projectPoint(point, target) { const d = this.distanceToPoint(point); target.x = point.x - this.normal.x * d; target.y = point.y - this.normal.y * d; target.z = point.z - this.normal.z * d; return target; }
  coplanarPoint(target = new Vector3()) { target.x = -this.normal.x * this.constant; target.y = -this.normal.y * this.constant; target.z = -this.normal.z * this.constant; return target; }
  intersectLine(line, target) {
    const d = _vsub(line.end, line.start, _e1);
    const denom = _vdot(this.normal, d);
    if (Math.abs(denom) < 1e-10) return null;
    const t = -(line.start.x * this.normal.x + line.start.y * this.normal.y + line.start.z * this.normal.z + this.constant) / denom;
    if (t < 0 || t > 1) return null;
    target.copy(line.start); target.x += d.x * t; target.y += d.y * t; target.z += d.z * t; return target;
  }
}

export class Sphere {
  constructor(center = new Vector3(), radius = -1) { this.center = center; this.radius = radius; this.isSphere = true; }
  set(center, radius) { this.center.copy(center); this.radius = radius; return this; }
  copy(s) { this.center.copy(s.center); this.radius = s.radius; return this; }
  clone() { return new Sphere(this.center.clone(), this.radius); }
  containsPoint(p) { const dx = p.x - this.center.x, dy = p.y - this.center.y, dz = p.z - this.center.z; return dx * dx + dy * dy + dz * dz <= this.radius * this.radius; }
  distanceToPoint(p) { const dx = p.x - this.center.x, dy = p.y - this.center.y, dz = p.z - this.center.z; return Math.sqrt(dx * dx + dy * dy + dz * dz) - this.radius; }
  intersectsSphere(s) { const r = this.radius + s.radius; const dx = this.center.x - s.center.x, dy = this.center.y - s.center.y, dz = this.center.z - s.center.z; return dx * dx + dy * dy + dz * dz <= r * r; }
  intersectsPlane(plane) { return Math.abs(plane.distanceToPoint(this.center)) <= this.radius; }
  intersectsBox(box) {
    const c = this.center, dx = Math.max(box.min.x - c.x, 0, c.x - box.max.x), dy = Math.max(box.min.y - c.y, 0, c.y - box.max.y), dz = Math.max(box.min.z - c.z, 0, c.z - box.max.z);
    return dx * dx + dy * dy + dz * dz <= this.radius * this.radius;
  }
  applyMatrix4(m) { this.center.applyMatrix4(m); const e = m; const sx = _vlen({ x: e[0], y: e[1], z: e[2] }), sy = _vlen({ x: e[4], y: e[5], z: e[6] }), sz = _vlen({ x: e[8], y: e[9], z: e[10] }); this.radius *= Math.max(sx, sy, sz); return this; }
  translate(o) { this.center.add(o); return this; }
}

export class Triangle {
  constructor(a = new Vector3(), b = new Vector3(), c = new Vector3()) { this.a = a; this.b = b; this.c = c; this.isTriangle = true; }
  set(a, b, c) { this.a.copy(a); this.b.copy(b); this.c.copy(c); return this; }
  copy(t) { this.a.copy(t.a); this.b.copy(t.b); this.c.copy(t.c); return this; }
  clone() { return new Triangle(this.a.clone(), this.b.clone(), this.c.clone()); }
  getNormal(target = new Vector3()) { const e = _vsub(this.c, this.b, _e1), f = _vsub(this.a, this.b, _e2); return _vnorm(_vcross(e, f, target)); }
  getBarycoord(point, target) {
    const v0 = _vsub(this.c, this.a, _e1), v1 = _vsub(this.b, this.a, _e2), v2 = _vsub(point, this.a, _e3);
    const d00 = _vdot(v0, v0), d01 = _vdot(v0, v1), d11 = _vdot(v1, v1), d20 = _vdot(v2, v0), d21 = _vdot(v2, v1);
    const denom = d00 * d11 - d01 * d01 || 1e-12;
    target.set((d11 * d20 - d01 * d21) / denom, (d00 * d21 - d01 * d20) / denom, 1 - (d11 * d20 - d01 * d21) / denom - (d00 * d21 - d01 * d20) / denom);
    return target;
  }
  containsPoint(point) { const b = this.getBarycoord(point, new Vector3()); return b.x >= 0 && b.y >= 0 && b.x + b.y <= 1; }
  getPlane(target = new Plane()) { return target.setFromNormalAndCoplanarPoint(this.getNormal(_e1), this.a); }
  distanceToPoint(point) { const p = new Plane(this.getNormal(_e1), this.a); return p.distanceToPoint(point); }
  getArea() { const e = _vsub(this.c, this.b, _e1), f = _vsub(this.a, this.b, _e2); return _vlen(_vcross(e, f, _e3)) * 0.5; }
}

export class Ray {
  constructor(origin = new Vector3(), direction = new Vector3(0, 0, -1)) { this.origin = origin; this.direction = direction; this.isRay = true; }
  set(origin, direction) { this.origin.copy(origin); this.direction.copy(direction); return this; }
  copy(r) { this.origin.copy(r.origin); this.direction.copy(r.direction); return this; }
  at(t, target) { target.x = this.origin.x + this.direction.x * t; target.y = this.origin.y + this.direction.y * t; target.z = this.origin.z + this.direction.z * t; return target; }
  intersectsBox(box) {
    // slab test
    let tmin = -Infinity, tmax = Infinity;
    for (const ax of ['x', 'y', 'z']) {
      const o = this.origin[ax], d = this.direction[ax], mn = box.min[ax], mx = box.max[ax];
      if (Math.abs(d) < 1e-12) { if (o < mn || o > mx) return false; }
      else { let t1 = (mn - o) / d, t2 = (mx - o) / d; if (t1 > t2) { const s = t1; t1 = t2; t2 = s; } if (t1 > tmin) tmin = t1; if (t2 < tmax) tmax = t2; if (tmin > tmax) return false; }
    }
    return tmax >= Math.max(tmin, 0);
  }
  intersectTriangle(a, b, c, backfaceCulling, target) {
    const edge1 = _vsub(b, a, _e1), edge2 = _vsub(c, a, _e2);
    const pvec = _vcross(this.direction, edge2, new Vector3());
    const det = _vdot(edge1, pvec);
    if (backfaceCulling ? det < 1e-9 : Math.abs(det) < 1e-9) return null;
    const inv = 1 / det;
    const tvec = _vsub(this.origin, a, new Vector3());
    const u = _vdot(tvec, pvec) * inv; if (u < 0 || u > 1) return null;
    const qvec = _vcross(tvec, edge1, new Vector3());
    const v = _vdot(this.direction, qvec) * inv; if (v < 0 || u + v > 1) return null;
    const t = _vdot(edge2, qvec) * inv;
    return target ? this.at(t, target) : this.at(t, new Vector3());
  }
}

// Box3 extensions used by Octree
if (!Box3.prototype.intersectsTriangle) {
  Box3.prototype.intersectsTriangle = function (triangle) {
    // conservative: sphere test via triangle vertices/edges against box
    const b = this;
    const vt = (p) => p.x >= b.min.x && p.x <= b.max.x && p.y >= b.min.y && p.y <= b.max.y && p.z >= b.min.z && p.z <= b.max.z;
    if (vt(triangle.a) || vt(triangle.b) || vt(triangle.c)) return true;
    const ray = new Ray(), tmp = new Vector3(), end = new Vector3();
    // segment-box intersections for the three edges
    for (const [p, q] of [[triangle.a, triangle.b], [triangle.b, triangle.c], [triangle.c, triangle.a]]) {
      ray.origin.copy(p); _vsub(q, p, ray.direction); end.copy(ray.direction);
      // treat as ray from p to q: param t in [0,1]
      let tmin = 0, tmax = 1, ok = true;
      for (const ax of ['x', 'y', 'z']) {
        const o = p[ax], d = end[ax], mn = b.min[ax], mx = b.max[ax];
        if (Math.abs(d) < 1e-12) { if (o < mn || o > mx) { ok = false; break; } }
        else { let t1 = (mn - o) / d, t2 = (mx - o) / d; if (t1 > t2) { const s = t1; t1 = t2; t2 = s; } if (t1 > tmin) tmin = t1; if (t2 < tmax) tmax = t2; if (tmin > tmax) { ok = false; break; } }
      }
      if (ok) return true;
    }
    // triangle plane vs box overlap fallback
    const c = new Vector3((triangle.a.x + triangle.b.x + triangle.c.x) / 3, (triangle.a.y + triangle.b.y + triangle.c.y) / 3, (triangle.a.z + triangle.b.z + triangle.c.z) / 3);
    return vt(c);
  };
  Box3.prototype.intersectsSphere = function (sphere) { return sphere.intersectsBox(this); };
  Box3.prototype.intersectsPlane = function (plane) {
    const b = this; let mn = Infinity, mx = -Infinity;
    for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) { const d = x * plane.normal.x + y * plane.normal.y + z * plane.normal.z + plane.constant; if (d < mn) mn = d; if (d > mx) mx = d; }
    return mn <= 0 && mx >= 0;
  };
}

export class LineLoop extends Line {
  constructor(geometry, material) { super(geometry, material); this.type = 'LineLoop'; this.isLineLoop = true; }
}

export class InterleavedBuffer {
  constructor(array, stride) { this.array = array; this.stride = stride; this.count = array.length / stride; this.usage = 35048; this.version = 0; this.uuid = MathUtils.generateUUID(); this.isInterleavedBuffer = true; }
  setUsage(u) { this.usage = u; return this; }
  needsUpdate() { this.version++; }
}
export class InterleavedBufferAttribute {
  constructor(interleavedBuffer, itemSize, offset, normalized = false) { this.data = interleavedBuffer; this.itemSize = itemSize; this.offset = offset; this.normalized = normalized; this.isInterleavedBufferAttribute = true; }
  get count() { return this.data.count; }
  get array() { return this.data.array; }
  getX(i) { return this.data.array[i * this.data.stride + this.offset]; }
  getY(i) { return this.data.array[i * this.data.stride + this.offset + 1]; }
  getZ(i) { return this.data.array[i * this.data.stride + this.offset + 2]; }
  getW(i) { return this.data.array[i * this.data.stride + this.offset + 3]; }
  setX(i, v) { this.data.array[i * this.data.stride + this.offset] = v; return this; }
  setY(i, v) { this.data.array[i * this.data.stride + this.offset + 1] = v; return this; }
  setZ(i, v) { this.data.array[i * this.data.stride + this.offset + 2] = v; return this; }
  setW(i, v) { this.data.array[i * this.data.stride + this.offset + 3] = v; return this; }
  setXY(i, x, y) { this.setX(i, x); this.setY(i, y); return this; }
  setXYZ(i, x, y, z) { this.setX(i, x); this.setY(i, y); this.setZ(i, z); return this; }
  setXYZW(i, x, y, z, w) { this.setX(i, x); this.setY(i, y); this.setZ(i, z); this.setW(i, w); return this; }
}
export class InstancedBufferAttribute extends BufferAttribute {
  constructor(array, itemSize, normalized = false, meshPerAttribute = 1) { super(array, itemSize, normalized); this.isInstancedBufferAttribute = true; this.meshPerAttribute = meshPerAttribute; }
}
export class InstancedBufferGeometry extends BufferGeometry {
  constructor() { super(); this.isInstancedBufferGeometry = true; this.instanceCount = Infinity; }
}

export class LoadingManager {
  constructor(onLoad, onProgress, onError) { this.onLoad = onLoad; this.onProgress = onProgress; this.onError = onError; this.itemsLoaded = 0; this.itemsTotal = 0; this.isLoading = false; this.urlModifier = undefined; this.isLoadingManager = true; }
  itemStart() { this.itemsTotal++; this.isLoading = true; }
  itemEnd() { this.itemsLoaded++; if (this.itemsLoaded === this.itemsTotal) { this.isLoading = false; if (this.onLoad) this.onLoad(); } }
  itemError() { this.isLoading = false; }
  resolveURL(url) { return this.urlModifier ? this.urlModifier(url) : url; }
  setURLModifier(cb) { this.urlModifier = cb; return this; }
  addHandler() { return this; }
  removeHandler() { return this; }
}
export const DefaultLoadingManager = new LoadingManager();
export class Loader {
  constructor(manager) { this.manager = manager !== undefined ? manager : DefaultLoadingManager; this.path = ''; this.resourcePath = ''; this.requestHeader = {}; }
  setPath(p) { this.path = p; return this; }
  setResourcePath(p) { this.resourcePath = p; return this; }
  setRequestHeader(h) { this.requestHeader = h; return this; }
  setCrossOrigin() { return this; }
  setWithCredentials() { return this; }
  loadAsync(url, onProgress) { return new Promise((res, rej) => this.load(url, res, onProgress, rej)); }
}
export const LoaderUtils = {
  decodeText(array) { if (typeof array === 'string') return array; return new TextDecoder().decode(new Uint8Array(array.buffer || array, array.byteOffset || 0, array.byteLength || array.length)); },
  extractUrlBase(url) { const i = url.lastIndexOf('/'); return i < 0 ? './' : url.slice(0, i + 1); },
  resolveURL(url, path) { if (url.startsWith('/') || /^[a-z]+:/i.test(url) || url.startsWith('data:') || url.startsWith('blob:')) return url; return path ? path + url : url; },
};
export class FileLoader extends Loader {
  constructor(manager) { super(manager); this.responseType = ''; this.mimeType = ''; this.withCredentials = false; }
  setResponseType(t) { this.responseType = t; return this; }
  setMimeType(t) { this.mimeType = t; return this; }
  load(url, onLoad, onProgress, onError) {
    url = LoaderUtils.resolveURL(url, this.path);
    if (this.manager && this.manager.resolveURL) url = this.manager.resolveURL(url);
    if (this.manager && this.manager.itemStart) this.manager.itemStart(url);
    fetch(url, { cache: 'no-store' }).then((r) => {
      if (!r.ok) throw new Error('FileLoader: HTTP ' + r.status + ' ' + url);
      if (this.responseType === 'arraybuffer') return r.arrayBuffer();
      if (this.responseType === 'blob') return r.blob();
      if (this.responseType === 'json') return r.json();
      return r.text();
    }).then((data) => { if (this.manager && this.manager.itemEnd) this.manager.itemEnd(url); if (onLoad) onLoad(data); }).catch((e) => { if (this.manager && this.manager.itemError) this.manager.itemError(url); if (onError) onError(e); else console.error('[three-compat] FileLoader', e); });
  }
}
export class ImageBitmapLoader extends Loader {
  constructor(manager) { super(manager); this.isImageBitmapLoader = true; this.options = { premultiplyAlpha: 'none' }; }
  setOptions(o) { this.options = o; return this; }
  setPath(p) { this.path = p; return this; }
  load(url, onLoad, onProgress, onError) {
    url = LoaderUtils.resolveURL(url, this.path);
    fetch(url).then((r) => r.blob()).then((b) => createImageBitmap(b, this.options)).then((bm) => { if (onLoad) onLoad(bm); }).catch((e) => { if (onError) onError(e); else console.error('[three-compat] ImageBitmapLoader', e); });
  }
}

export class Bone extends Object3D {
  constructor() { super(); this.isBone = true; this.type = 'Bone'; }
}
export class Skeleton {
  constructor(bones = [], boneInverses = []) { this.uuid = MathUtils.generateUUID(); this.bones = bones.slice(); this.boneInverses = boneInverses; this.boneMatrices = new Float32Array(bones.length * 16); this.boneTexture = null; this.isSkeleton = true; }
  init() { }
  calculateInverses() { this.boneInverses = this.bones.map(() => new Matrix4()); }
  getBoneByName(name) { return this.bones.find((b) => b.name === name); }
  update() { }
  pose() { }
}
export class SkinnedMesh extends Mesh {
  constructor(geometry, material) {
    super(geometry, material); this.isSkinnedMesh = true; this.type = 'SkinnedMesh';
    this.bindMode = 'attached'; this.bindMatrix = new Matrix4(); this.bindMatrixInverse = new Matrix4(); this.skeleton = null;
  }
  bind(skeleton, bindMatrix) { this.skeleton = skeleton; if (bindMatrix === undefined) { this.updateMatrixWorld(true); this.skeleton.calculateInverses(); bindMatrix = this.matrixWorld; } this.bindMatrix.copy(bindMatrix); return this; }
  normalizeSkinWeights() { return this; }
  pose() { }
  getVertexPosition(i, target) { return target.fromBufferAttribute(this.geometry.attributes.position, i); }
  applyBoneTransform(i, vector) { return vector; }
}
export class AnimationClip {
  constructor(name = '', duration = -1, tracks = [], blendMode = 2500) { this.name = name; this.tracks = tracks; this.duration = duration; this.blendMode = blendMode; this.uuid = MathUtils.generateUUID(); this.isAnimationClip = true; }
  resetDuration() { return this; }
  trim() {}
  optimize() {}
}
export class KeyframeTrack {
  constructor(name, times, values, interpolation) { this.name = name; this.times = times; this.values = values; this.interpolation = interpolation; this.isKeyframeTrack = true; }
  clone() { return new this.constructor(this.name, this.times, this.values); }
}
export class VectorKeyframeTrack extends KeyframeTrack { }
export class QuaternionKeyframeTrack extends KeyframeTrack { }
export class NumberKeyframeTrack extends KeyframeTrack { }
export class Interpolant { constructor() { } evaluate() { return null; } }
export const PropertyBinding = {
  sanitizeNodeName(name) { return name.replace(/\s/g, '_').replace(/[^\w-]/g, ''); },
  findNode(root, nodeName) { let found = null; root.traverse((o) => { if (o.name === nodeName || o.uuid === nodeName) found = o; }); return found; },
  parseTrackName(name) { return { nodeName: name.split('.')[0], propertyName: name.split('.').slice(1).join('.') }; },
};


// Vector2/3/Quaternion array + attribute helpers used by GLTFLoader (prototype fallbacks)
const _v3aug = {
  multiplyScalar(sc) { this.x *= sc; this.y *= sc; this.z *= sc; return this; },
  addScaledVector(v, sc) { this.x += v.x * sc; this.y += v.y * sc; this.z += v.z * sc; return this; },
  addVectors(a, b) { this.x = a.x + b.x; this.y = a.y + b.y; this.z = a.z + b.z; return this; },
  subVectors(a, b) { this.x = a.x - b.x; this.y = a.y - b.y; this.z = a.z - b.z; return this; },
  crossVectors(a, b) { const ax = a.x, ay = a.y, az = a.z, bx = b.x, by = b.y, bz = b.z; this.x = ay * bz - az * by; this.y = az * bx - ax * bz; this.z = ax * by - ay * bx; return this; },
  multiply(v) { this.x *= v.x; this.y *= v.y; this.z *= v.z; return this; },
  multiplyVectors(a, b) { this.x = a.x * b.x; this.y = a.y * b.y; this.z = a.z * b.z; return this; },
  divide(v) { this.x /= v.x; this.y /= v.y; this.z /= v.z; return this; },
  divideScalar(s) { return this.multiplyScalar(1 / s); },
  negate() { this.x = -this.x; this.y = -this.y; this.z = -this.z; return this; },
  abs() { this.x = Math.abs(this.x); this.y = Math.abs(this.y); this.z = Math.abs(this.z); return this; },
  floor() { this.x = Math.floor(this.x); this.y = Math.floor(this.y); this.z = Math.floor(this.z); return this; },
  ceil() { this.x = Math.ceil(this.x); this.y = Math.ceil(this.y); this.z = Math.ceil(this.z); return this; },
  round() { this.x = Math.round(this.x); this.y = Math.round(this.y); this.z = Math.round(this.z); return this; },
  clamp(min, max) { this.x = Math.max(min.x, Math.min(max.x, this.x)); this.y = Math.max(min.y, Math.min(max.y, this.y)); this.z = Math.max(min.z, Math.min(max.z, this.z)); return this; },
  clampScalar(min, max) { this.x = Math.max(min, Math.min(max, this.x)); this.y = Math.max(min, Math.min(max, this.y)); this.z = Math.max(min, Math.min(max, this.z)); return this; },
  lerp(v, a) { this.x += (v.x - this.x) * a; this.y += (v.y - this.y) * a; this.z += (v.z - this.z) * a; return this; },
  lerpVectors(a, b, t) { this.x = a.x + (b.x - a.x) * t; this.y = a.y + (b.y - a.y) * t; this.z = a.z + (b.z - a.z) * t; return this; },
  equals(v) { return v.x === this.x && v.y === this.y && v.z === this.z; },
  distanceToSquared2(v) { const dx = this.x - v.x, dy = this.y - v.y, dz = this.z - v.z; return dx * dx + dy * dy + dz * dz; },
  setFromMatrixColumn(m, i) { const o = i * 4; this.x = m[o]; this.y = m[o + 1]; this.z = m[o + 2]; return this; },
  setFromMatrixPosition(m) { this.x = m[12]; this.y = m[13]; this.z = m[14]; return this; },
  setFromMatrixScale(m) { const sx = Math.hypot(m[0], m[1], m[2]), sy = Math.hypot(m[4], m[5], m[6]), sz = Math.hypot(m[8], m[9], m[10]); this.x = sx; this.y = sy; this.z = sz; return this; },
};
for (const k in _v3aug) if (!Vector3.prototype[k]) Vector3.prototype[k] = _v3aug[k];
if (!Vector3.prototype.fromArray) Vector3.prototype.fromArray = function (a, o = 0) { this.x = a[o]; this.y = a[o + 1]; this.z = a[o + 2]; return this; };
if (!Vector3.prototype.toArray) Vector3.prototype.toArray = function (a = [], o = 0) { a[o] = this.x; a[o + 1] = this.y; a[o + 2] = this.z; return a; };
if (!Vector3.prototype.fromBufferAttribute) Vector3.prototype.fromBufferAttribute = function (attr, i) { this.x = attr.getX ? attr.getX(i) : attr.array[i * attr.itemSize]; this.y = attr.getY ? attr.getY(i) : attr.array[i * attr.itemSize + 1]; this.z = attr.getZ ? attr.getZ(i) : attr.array[i * attr.itemSize + 2]; return this; };
if (!Vector3.prototype.setScalar) Vector3.prototype.setScalar = function (s) { this.x = s; this.y = s; this.z = s; return this; };
if (typeof Vector2 !== 'undefined') {
  if (!Vector2.prototype.fromArray) Vector2.prototype.fromArray = function (a, o = 0) { this.x = a[o]; this.y = a[o + 1]; return this; };
  if (!Vector2.prototype.toArray) Vector2.prototype.toArray = function (a = [], o = 0) { a[o] = this.x; a[o + 1] = this.y; return a; };
}
if (typeof Quaternion !== 'undefined') {
  if (!Quaternion.prototype.fromArray) Quaternion.prototype.fromArray = function (a, o = 0) { this.x = a[o]; this.y = a[o + 1]; this.z = a[o + 2]; this.w = a[o + 3]; return this; };
  if (!Quaternion.prototype.toArray) Quaternion.prototype.toArray = function (a = [], o = 0) { a[o] = this.x; a[o + 1] = this.y; a[o + 2] = this.z; a[o + 3] = this.w; return a; };
}


// WebGLRenderer API fallbacks used by older demos / addons
if (!WebGLRenderer.prototype.setClearColor) WebGLRenderer.prototype.setClearColor = function (color, alpha = 1) {
  const c = color && color.isColor ? color : new Color(color);
  try { this._engine.setClear(c.r, c.g, c.b); } catch (e) {}
  this._clearColor = [c.r, c.g, c.b, alpha]; return this;
};
if (!WebGLRenderer.prototype.setPixelRatio) WebGLRenderer.prototype.setPixelRatio = function (r) { this._pixelRatio = r; return this; };
if (!WebGLRenderer.prototype.getPixelRatio) WebGLRenderer.prototype.getPixelRatio = function () { return this._pixelRatio || 1; };
if (!WebGLRenderer.prototype.getSize) WebGLRenderer.prototype.getSize = function (t = new Vector2()) { t.x = this._size ? this._size.w : 0; t.y = this._size ? this._size.h : 0; return t; };
if (!WebGLRenderer.prototype.getClearColor) WebGLRenderer.prototype.getClearColor = function (t = new Color()) { const c = this._clearColor || [0, 0, 0, 1]; t.setRGB ? t.setRGB(c[0], c[1], c[2]) : null; return t; };
// old-API geometry aliases (r122 era)
export class BoxBufferGeometry extends BoxGeometry { }
export class SphereBufferGeometry extends SphereGeometry { }
export class PlaneBufferGeometry extends PlaneGeometry { }
export class CylinderBufferGeometry extends CylinderGeometry { }
export class ConeBufferGeometry extends ConeGeometry { }
export class CircleBufferGeometry extends CircleGeometry { }
export class TorusBufferGeometry extends TorusGeometry { }
export class CapsuleBufferGeometry extends CapsuleGeometry { }

export class Euler {
  constructor(x = 0, y = 0, z = 0, order = 'XYZ') { this.x = x; this.y = y; this.z = z; this.order = order; this._order = order; this.isEuler = true; }
  set(x, y, z, order) { this.x = x; this.y = y; this.z = z; if (order) { this.order = order; this._order = order; } return this; }
  copy(e) { this.x = e.x; this.y = e.y; this.z = e.z; this.order = e.order || e._order || 'XYZ'; this._order = this.order; return this; }
  clone() { return new Euler(this.x, this.y, this.z, this.order); }
  reorder(o) { this.order = o; this._order = o; return this; }
  setFromQuaternion(q, order) {
    const x = q.x, y = q.y, z = q.z, w = q.w, o = order || this.order || 'XYZ';
    if (o === 'YXZ') {
      const ty = 2 * (w * y + x * z);
      this.y = Math.asin(Math.max(-1, Math.min(1, ty)));
      if (Math.abs(ty) < 0.9999999) { this.x = Math.atan2(-2 * (w * x - y * z), 1 - 2 * (x * x + y * y)); this.z = Math.atan2(-2 * (w * z - x * y), 1 - 2 * (y * y + z * z)); }
      else { this.x = Math.atan2(2 * (w * x + y * z), 1 - 2 * (x * x + z * z)); this.z = 0; }
    } else {
      const ty = 2 * (w * y - z * x);
      this.y = Math.asin(Math.max(-1, Math.min(1, ty)));
      if (Math.abs(ty) < 0.9999999) { this.x = Math.atan2(2 * (w * x + y * z), 1 - 2 * (x * x + y * y)); this.z = Math.atan2(2 * (w * z + y * x), 1 - 2 * (y * y + z * z)); }
      else { this.x = Math.atan2(-2 * (w * z - y * x), 1 - 2 * (x * x + z * z)); this.z = 0; }
    }
    this.order = o; this._order = o;
    return this;
  }
  setFromRotationMatrix() { return this; }
}

export const WebGL1Renderer = WebGLRenderer;
