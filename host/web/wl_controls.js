// weblood G10 — host camera controls: OrbitControls, TrackballControls, PointerLockControls.
// Each exposes eye()/target and update(dt); feed them to w.setCamera(ctl.eye(), ctl.target, [0,1,0], fov, near, far).

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const rotAxis = (v, axis, ang) => {
  const c = Math.cos(ang), s = Math.sin(ang);
  const d = axis[0] * v[0] + axis[1] * v[1] + axis[2] * v[2];
  const cr = cross(axis, v);
  return [v[0] * c + cr[0] * s + axis[0] * d * (1 - c), v[1] * c + cr[1] * s + axis[1] * d * (1 - c), v[2] * c + cr[2] * s + axis[2] * d * (1 - c)];
};

export class OrbitControls {
  constructor(dom, opts = {}) {
    this.dom = dom;
    this.target = (opts.target || [0, 0, 0]).slice();
    this.dist = opts.dist !== undefined ? opts.dist : opts.distance !== undefined ? opts.distance : 8;
    this.yaw = opts.yaw !== undefined ? opts.yaw : 0;
    this.pitch = opts.pitch !== undefined ? opts.pitch : 0.3;
    this.minDistance = opts.minD !== undefined ? opts.minD : opts.minDistance !== undefined ? opts.minDistance : 0.5;
    this.maxDistance = opts.maxD !== undefined ? opts.maxD : opts.maxDistance !== undefined ? opts.maxDistance : 500;
    this.minPolarAngle = opts.minPolarAngle !== undefined ? opts.minPolarAngle : 1e-4;
    this.maxPolarAngle = opts.maxPolarAngle !== undefined ? opts.maxPolarAngle : Math.PI - 1e-4;
    this.rotateSpeed = opts.rotateSpeed !== undefined ? opts.rotateSpeed : 1;
    this.zoomSpeed = opts.zoomSpeed !== undefined ? opts.zoomSpeed : 1;
    this.panSpeed = opts.panSpeed !== undefined ? opts.panSpeed : 1;
    this.enableRotate = opts.enableRotate !== false;
    this.enableZoom = opts.enableZoom !== false;
    this.enablePan = opts.enablePan !== false;
    this.enableDamping = !!opts.enableDamping;
    this.dampingFactor = opts.dampingFactor !== undefined ? opts.dampingFactor : 0.12;
    this.autoRotate = !!opts.autoRotate;
    this.autoRotateSpeed = opts.autoRotateSpeed !== undefined ? opts.autoRotateSpeed : 0.5;
    this._drag = null; this._vx = 0; this._vy = 0; this._pan = [0, 0, 0];
    this._onDown = (e) => {
      if (e.button === 0 && this.enableRotate) this._drag = { mode: 'rotate', x: e.clientX, y: e.clientY };
      else if (e.button === 2 || e.button === 1) { if (this.enablePan) this._drag = { mode: 'pan', x: e.clientX, y: e.clientY }; }
      if (this._drag && dom.setPointerCapture && e.pointerId !== undefined) { try { dom.setPointerCapture(e.pointerId); } catch (_) {} }
    };
    this._onMove = (e) => {
      if (!this._drag) return;
      const dx = e.clientX - this._drag.x, dy = e.clientY - this._drag.y;
      this._drag.x = e.clientX; this._drag.y = e.clientY;
      if (this._drag.mode === 'rotate') {
        this._vy = -dx * 0.005 * this.rotateSpeed;
        this._vx = -dy * 0.005 * this.rotateSpeed;
        if (!this.enableDamping) { this.yaw += this._vy; this.pitch = clamp(this.pitch + this._vx, this.minPolarAngle, this.maxPolarAngle); this._vx = this._vy = 0; }
      } else if (this._drag.mode === 'pan') {
        const e2 = this.eye(), f = norm([this.target[0] - e2[0], this.target[1] - e2[1], this.target[2] - e2[2]]);
        const r = norm(cross(f, [0, 1, 0])), u = cross(r, f);
        const k = this.dist * 0.0016 * this.panSpeed;
        const px = -dx * k, py = dy * k;
        this._pan[0] += r[0] * px + u[0] * py; this._pan[1] += r[1] * px + u[1] * py; this._pan[2] += r[2] * px + u[2] * py;
        if (!this.enableDamping) { this._applyPan(); }
      }
    };
    this._onUp = () => { this._drag = null; };
    this._onWheel = (e) => {
      if (!this.enableZoom) return;
      e.preventDefault();
      const k = Math.exp((e.deltaY > 0 ? 1 : -1) * 0.12 * this.zoomSpeed);
      this.dist = clamp(this.dist * k, this.minDistance, this.maxDistance);
    };
    this._onCtx = (e) => e.preventDefault();
    dom.addEventListener('pointerdown', this._onDown);
    dom.addEventListener('pointermove', this._onMove);
    dom.addEventListener('pointerup', this._onUp);
    dom.addEventListener('pointercancel', this._onUp);
    dom.addEventListener('wheel', this._onWheel, { passive: false });
    dom.addEventListener('contextmenu', this._onCtx);
  }
  _applyPan() { this.target[0] += this._pan[0]; this.target[1] += this._pan[1]; this.target[2] += this._pan[2]; this._pan = [0, 0, 0]; }
  eye() {
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    return [this.target[0] + cp * Math.sin(this.yaw) * this.dist, this.target[1] + sp * this.dist, this.target[2] + cp * Math.cos(this.yaw) * this.dist];
  }
  update(dt = 1 / 60) {
    if (this.enableDamping) {
      const k = 1 - Math.pow(1 - this.dampingFactor, dt * 60);
      if (this._vy || this._vx) {
        this.yaw += this._vy * k; this.pitch = clamp(this.pitch + this._vx * k, this.minPolarAngle, this.maxPolarAngle);
        this._vx *= (1 - k); this._vy *= (1 - k);
        if (Math.abs(this._vx) < 1e-5) this._vx = 0; if (Math.abs(this._vy) < 1e-5) this._vy = 0;
      }
      if (this._pan[0] || this._pan[1] || this._pan[2]) { this.target[0] += this._pan[0] * k; this.target[1] += this._pan[1] * k; this.target[2] += this._pan[2] * k; this._pan = this._pan.map(v => v * (1 - k)); }
    }
    if (this.autoRotate && !this._drag) this.yaw += this.autoRotateSpeed * dt;
    return this;
  }
  state() { return { target: this.target.slice(), dist: this.dist, yaw: this.yaw, pitch: this.pitch, eye: this.eye() }; }
  dispose() {
    const d = this.dom;
    d.removeEventListener('pointerdown', this._onDown); d.removeEventListener('pointermove', this._onMove);
    d.removeEventListener('pointerup', this._onUp); d.removeEventListener('pointercancel', this._onUp);
    d.removeEventListener('wheel', this._onWheel); d.removeEventListener('contextmenu', this._onCtx);
  }
}

/** Free trackball: no polar clamp; drag rotates the offset vector around camera/world axes (roll allowed). */
export class TrackballControls extends OrbitControls {
  constructor(dom, opts = {}) {
    super(dom, Object.assign({ minPolarAngle: -Infinity, maxPolarAngle: Infinity, enableDamping: false }, opts));
    this.up = (opts.up || [0, 1, 0]).slice();
    this._offset = this._offsetFromAngles(this.yaw, this.pitch, this.dist);
    // replace the inherited rotate handler with free-rotation handling
    dom.removeEventListener('pointermove', this._onMove);
    this._onMove = (e) => {
      if (!this._drag) return;
      const dx = e.clientX - this._drag.x, dy = e.clientY - this._drag.y;
      this._drag.x = e.clientX; this._drag.y = e.clientY;
      if (this._drag.mode === 'rotate') {
        const o = this._offset;
        const f = norm(o), r = norm(cross(f, this.up));
        let nv = rotAxis(o, this.up, -dx * 0.005 * this.rotateSpeed);
        nv = rotAxis(nv, r, -dy * 0.005 * this.rotateSpeed);
        const l = Math.hypot(nv[0], nv[1], nv[2]) || 1, k = this.dist / l;
        this._offset = [nv[0] * k, nv[1] * k, nv[2] * k];
        // keep yaw/pitch in sync for state()
        this.pitch = Math.asin(clamp(this._offset[1] / this.dist, -1, 1));
        this.yaw = Math.atan2(this._offset[0], this._offset[2]);
      } else if (this._drag.mode === 'pan') {
        const e2 = this.eye(), fc = norm([this.target[0] - e2[0], this.target[1] - e2[1], this.target[2] - e2[2]]);
        const r = norm(cross(fc, this.up)), u = cross(r, fc);
        const k = this.dist * 0.0016 * this.panSpeed;
        this.target[0] += r[0] * -dx * k + u[0] * dy * k;
        this.target[1] += r[1] * -dx * k + u[1] * dy * k;
        this.target[2] += r[2] * -dx * k + u[2] * dy * k;
      }
    };
    dom.addEventListener('pointermove', this._onMove);
    this._onWheel = (e) => {
      if (!this.enableZoom) return;
      e.preventDefault();
      const k = Math.exp((e.deltaY > 0 ? 1 : -1) * 0.12 * this.zoomSpeed);
      this.dist = clamp(this.dist * k, this.minDistance, this.maxDistance);
      const l = Math.hypot(this._offset[0], this._offset[1], this._offset[2]) || 1;
      const s2 = this.dist / l;
      this._offset = [this._offset[0] * s2, this._offset[1] * s2, this._offset[2] * s2];
    };
  }
  _offsetFromAngles(yaw, pitch, dist) {
    return [Math.cos(pitch) * Math.sin(yaw) * dist, Math.sin(pitch) * dist, Math.cos(pitch) * Math.cos(yaw) * dist];
  }
  eye() { return [this.target[0] + this._offset[0], this.target[1] + this._offset[1], this.target[2] + this._offset[2]]; }
  update() { return this; }
}

/** Pointer-lock first-person controls: click to lock, mouse look (yaw/pitch), moveForward/moveRight, unlock Escape. */
export class PointerLockControls {
  constructor(dom, opts = {}) {
    this.dom = dom;
    this.pos = (opts.pos || [0, 1.6, 6]).slice();
    this.yaw = opts.yaw !== undefined ? opts.yaw : Math.PI;   // look towards -Z when yaw = PI
    this.pitch = opts.pitch !== undefined ? opts.pitch : 0;
    this.sensitivity = opts.sensitivity !== undefined ? opts.sensitivity : 0.0022;
    this.speed = opts.speed !== undefined ? opts.speed : 4;
    this.locked = false;
    this._onClick = () => { if (!this.locked && dom.requestPointerLock) { try { dom.requestPointerLock(); } catch (_) {} } };
    this._onLock = () => { this.locked = document.pointerLockElement === dom; };
    this._onMove = (e) => {
      if (!this.locked) return;
      this.yaw -= e.movementX * this.sensitivity;
      this.pitch = clamp(this.pitch - e.movementY * this.sensitivity, -Math.PI / 2 + 0.01, Math.PI / 2 - 0.01);
    };
    dom.addEventListener('click', this._onClick);
    document.addEventListener('pointerlockchange', this._onLock);
    document.addEventListener('mousemove', this._onMove);
  }
  lock() { if (this.dom.requestPointerLock) { try { this.dom.requestPointerLock(); } catch (_) {} } }
  unlock() { if (document.exitPointerLock) document.exitPointerLock(); }
  _dir() { const cp = Math.cos(this.pitch); return [cp * Math.sin(this.yaw), Math.sin(this.pitch), cp * Math.cos(this.yaw)]; }
  _right() { return [-Math.cos(this.yaw), 0, Math.sin(this.yaw)]; }
  moveForward(d) { const f = this._dir(); this.pos[0] += f[0] * d; this.pos[1] += 0; this.pos[2] += f[2] * d; }
  moveRight(d) { const r = this._right(); this.pos[0] += r[0] * d; this.pos[2] += r[2] * d; }
  setPos(x, y, z) { this.pos = [x, y, z]; return this; }
  eye() { return this.pos.slice(); }
  target() { const f = this._dir(); return [this.pos[0] + f[0], this.pos[1] + f[1], this.pos[2] + f[2]]; }
  update(dt = 1 / 60, keys = {}) {
    let f = 0, r = 0;
    if (keys.w || keys.forward) f += 1; if (keys.s || keys.back) f -= 1;
    if (keys.d || keys.right) r += 1; if (keys.a || keys.left) r -= 1;
    if (f) this.moveForward(f * this.speed * dt);
    if (r) this.moveRight(r * this.speed * dt);
    return this;
  }
  state() { return { pos: this.pos.slice(), yaw: this.yaw, pitch: this.pitch, locked: this.locked }; }
  dispose() {
    this.dom.removeEventListener('click', this._onClick);
    document.removeEventListener('pointerlockchange', this._onLock);
    document.removeEventListener('mousemove', this._onMove);
  }
}
