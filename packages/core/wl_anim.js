// weblood G8 — host-side animation control: AnimationMixer (2-clip A/B kernel animator) + property Tween.
// The kernel animator advances a single shared clock (state[H_ANIM_T]) by its clamped dt and blends clip A
// towards clip B with state[H_ANIM_W] (TRS: lerp pos/scale, nlerp quat). The mixer drives the clock
// ABSOLUTELY (writes wrap(phase - d) before wl_step so the kernel lands exactly on `phase`), independent of
// the simulation dt, and computes the blend weight from per-action weights + fades.

const wrap = (t, dur) => { if (!(dur > 0)) return t; t -= Math.floor(t / dur) * dur; return t; };
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

class MixerAction {
  constructor(mixer, clip) {
    this.mixer = mixer;
    this.clip = clip;          // 0 = kernel clip A, 1 = kernel clip B
    this.weight = clip === 1 ? 0 : 1;   // target weight
    this.cur = clip === 1 ? 0 : 1;      // current weight
    this.enabled = clip === 0;          // active in the mix
    this.fadeFrom = null; this.fadeTo = null; this.fadeDur = 0; this.fadeElapsed = 0;
  }
  play() { this.enabled = true; return this; }
  stop() { this.enabled = false; this.cur = 0; this.weight = 0; this.fadeDur = 0; return this; }
  setWeight(w) { this.weight = clamp01(w); this.cur = this.weight; this.fadeDur = 0; this.enabled = w > 0 || this.clip === 0; return this; }
  fadeIn(dur) { this.enabled = true; this.weight = this.clip === 1 ? 1 : 1; this.fadeFrom = this.cur; this.fadeTo = this.weight; this.fadeDur = Math.max(0, dur); this.fadeElapsed = 0; return this; }
  fadeOut(dur) { this.fadeFrom = this.cur; this.fadeTo = 0; this.fadeDur = Math.max(0, dur); this.fadeElapsed = 0; this.weight = 0; return this; }
  _advance(dt) {
    if (this.fadeDur > 0) {
      this.fadeElapsed += dt;
      const k = clamp01(this.fadeElapsed / this.fadeDur);
      this.cur = this.fadeFrom + (this.fadeTo - this.fadeFrom) * k;
      if (k >= 1) { this.fadeDur = 0; this.cur = this.fadeTo; if (this.cur === 0 && this.fadeTo === 0) this.enabled = false; }
    } else {
      this.cur = this.weight;
    }
  }
}

export class AnimationMixer {
  constructor(w, opts = {}) {
    this.w = w;
    this.opts = opts;
    this.actions = [new MixerAction(this, 0), new MixerAction(this, 1)];
    this.paused = !(opts.autoplay !== false);
    this.timeScale = opts.timeScale !== undefined ? opts.timeScale : 1;
    this.dir = opts.reverse ? -1 : 1;
    this.loop = opts.loop || 'repeat';     // 'repeat' | 'once' | 'pingpong'
    this.phase = opts.time || 0;
    this.finished = false;
    this._dirtyDur = true;
    const dur = opts.duration;
    if (dur !== undefined) this.duration = dur;
  }
  get ABI() { return this.w.ABI; }
  get duration() {
    if (this._duration !== undefined) return this._duration;
    const d = this.w.geo ? this.w.geo[this.w.ABI.G_ANIM_DUR] : 0;
    return d > 0 ? d : 1;
  }
  set duration(v) { this._duration = v; }
  clipAction(clip) { return this.actions[clip === 1 || clip === 'B' ? 1 : 0]; }
  play(clip = 0) { this.actions[clip].play(); this.paused = false; this.finished = false; return this; }
  pause() { this.paused = true; return this; }
  resume() { this.paused = false; return this; }
  stop(clip) {
    if (clip === undefined) { this.actions[0].stop(); this.actions[1].stop(); this.paused = true; this.phase = 0; }
    else this.actions[clip].stop();
    return this;
  }
  reset() { this.phase = 0; this.finished = false; this.dir = this.opts.reverse ? -1 : 1; return this; }
  setTime(t) { this.phase = wrap(t, this.duration); this.finished = false; return this; }
  setTimeScale(s) { this.timeScale = s; return this; }
  setLoop(m) { this.loop = m; this.finished = false; return this; }
  setReverse(on) { this.dir = on ? -1 : 1; return this; }
  /** Crossfade from one clip action to the other over dur seconds. */
  crossFade(from, to, dur) {
    const a = this.clipAction(from), b = this.clipAction(to);
    a.fadeOut(dur);
    b.enabled = true; b.fadeFrom = b.cur; b.weight = 1; b.fadeTo = 1; b.fadeDur = Math.max(0, dur); b.fadeElapsed = 0;
    b.clip === 0 ? (b.weight = 1) : (b.weight = 1);
    return this;
  }
  weight() { return this._wb !== undefined ? this._wb : 0; }
  time() { return this.phase; }
  state() {
    return {
      time: this.phase, duration: this.duration, paused: this.paused, timeScale: this.timeScale,
      dir: this.dir, loop: this.loop, finished: this.finished,
      wA: this.actions[0].cur, wB: this.actions[1].cur, blend: this.weight(),
    };
  }
  /** Called by w.step(dt) before wl_step: computes weights + writes the kernel clock so it lands on `phase`. */
  _preStep(dt) {
    const w = this.w, A = w.ABI, dur = this.duration;
    for (const a of this.actions) a._advance(dt);
    const a = this.actions[0], b = this.actions[1];
    const wA = a.enabled ? a.cur : 0, wB = b.enabled ? b.cur : 0;
    const sum = wA + wB;
    const wb = sum > 1e-5 ? clamp01(wB / sum) : 0;
    this._wb = wb;
    w.state[A.H_ANIM_W] = wb;
    if (!this.paused && !(this.loop === 'once' && this.finished)) {
      const step = dt * this.timeScale * this.dir;
      if (this.loop === 'once') {
        this.phase += step;
        if (this.phase >= dur) { this.phase = dur; this.finished = true; }
        else if (this.phase <= 0) { this.phase = 0; this.finished = true; }
      } else if (this.loop === 'pingpong') {
        this.phase += step;
        if (this.phase > dur) { this.phase = dur - (this.phase - dur); this.dir = -this.dir; }
        else if (this.phase < 0) { this.phase = -this.phase; this.dir = -this.dir; }
        if (this.phase > dur) this.phase = dur; if (this.phase < 0) this.phase = 0;
      } else {
        this.phase = wrap(this.phase + step, dur);
      }
    }
    // mirror the kernel's own dt clamp: d = clamp(dt, 0, 0.1); kernel computes t = wrap(state[H_ANIM_T] + d, dur)
    const d = dt < 0 ? 0 : (dt > 0.1 ? 0.1 : dt);
    w.state[A.H_ANIM_T] = wrap(this.phase - d, dur);
  }
}

/** G8: animate an arbitrary numeric/array property of any object. keys = [{t, v}...] sorted by t.
 *  opts: { loop: 'repeat'|'once'|'pingpong' (default 'once'), ease: (k)=>k, delay }.
 *  Returns { update(dt), setTime(t), value(), time, done }. */
export function createTween(target, prop, keys, opts = {}) {
  const loop = opts.loop || 'once';
  const ease = opts.ease || ((k) => k);
  const dur = keys.length ? keys[keys.length - 1].t : 0;
  const t0 = keys.length ? keys[0].t : 0;
  let time = t0, dir = 1, done = false, cur;
  const evalAt = (t) => {
    if (!keys.length) return undefined;
    if (t <= keys[0].t) return keys[0].v;
    for (let i = 1; i < keys.length; i++) {
      if (t <= keys[i].t) {
        const a = keys[i - 1], b = keys[i];
        const f = ease(b.t > a.t ? (t - a.t) / (b.t - a.t) : 0);
        return Array.isArray(a.v) ? a.v.map((x, j) => x + (b.v[j] - x) * f) : a.v + (b.v - a.v) * f;
      }
    }
    return keys[keys.length - 1].v;
  };
  const apply = () => {
    cur = evalAt(time);
    target[prop] = cur;
    return cur;
  };
  apply();
  return {
    get time() { return time; }, get done() { return done; },
    value: () => cur,
    setTime(t) { time = t; done = false; return apply(); },
    update(dt) {
      if (done) return cur;
      time += dt * dir * (opts.timeScale !== undefined ? opts.timeScale : 1);
      if (loop === 'once') { if (time >= dur) { time = dur; done = true; } }
      else if (loop === 'pingpong') { if (time > dur) { time = dur - (time - dur); dir = -dir; } else if (time < t0) { time = t0 + (t0 - time); dir = -dir; } }
      else if (dur > t0) { time = t0 + ((time - t0) % (dur - t0) + (dur - t0)) % (dur - t0); }
      return apply();
    },
  };
}
