// weblood P6.5 — minimal inspector HUD (DOM overlay, no wasm changes, opt-in).
// Usage: import { InspectorHud } from './wl_hud.js'; const hud = new InspectorHud(w, ecs); ... hud.update(nowMs)
// Shows: frames/fps EMA, live entities, extract phase counts, render calls/triangles, heap (if available).
export class InspectorHud {
  constructor(w, ecs, opts = {}) {
    this.w = w; this.ecs = ecs; this.frames = 0; this._last = 0; this._ema = 0;
    const el = document.createElement('pre');
    el.style.cssText = 'position:fixed;right:8px;top:8px;margin:0;padding:6px 8px;background:rgba(8,12,16,.72);color:#b8e0c8;font:11px ui-monospace,monospace;border-radius:4px;pointer-events:none;z-index:9;line-height:1.35';
    el.id = opts.id || 'wl-hud';
    document.body.appendChild(el);
    this.el = el;
  }
  update(nowMs = performance.now()) {
    this.frames++;
    const dt = nowMs - this._last; this._last = nowMs;
    if (dt > 0) this._ema = this._ema ? this._ema * 0.9 + dt * 0.1 : dt;
    if (this.frames % 10 !== 0) return;
    const fps = this._ema ? 1000 / this._ema : 0;
    let exLine = '';
    try { const ex = this.ecs.extract(); exLine = `extract ${ex.count} (o${ex.phases.opaque} t${ex.phases.transparent} v${ex.phases.overlay})`; } catch (_) {}
    let rLine = '', heap = '';
    try { const r = this.w.info().render; rLine = `calls ${r.calls} tris ${r.triangles}`; } catch (_) {}
    try { if (performance.memory) heap = ` heap ${(performance.memory.usedJSHeapSize / 1048576).toFixed(1)}MB`; } catch (_) {}
    this.el.textContent = `frames ${this.frames}  fps ${fps.toFixed(1)}\nentities ${this.ecs.alive()}\n${exLine}\n${rLine}${heap}`;
  }
  destroy() { this.el.remove(); }
}
