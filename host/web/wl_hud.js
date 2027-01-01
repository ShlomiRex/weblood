// weblood P6.5 — minimal inspector HUD (DOM overlay, no wasm changes, opt-in).
// Usage: import { InspectorHud } from './wl_hud.js'; const hud = new InspectorHud(w, ecs); ... hud.update(nowMs)
// Shows: frames/fps EMA, live entities, extract phase counts, render calls/triangles, heap (if available).
export class InspectorHud {
  constructor(w, ecs, opts = {}) {
    this.w = w; this.ecs = ecs; this.frames = 0; this._last = 0; this._ema = 0;
    this.rows = opts.entities === undefined ? 8 : (opts.entities | 0);   // 0 = no entity table
    const el = document.createElement('pre');
    el.style.cssText = 'position:fixed;right:8px;top:8px;margin:0;padding:6px 8px;background:rgba(8,12,16,.72);color:#b8e0c8;font:11px ui-monospace,monospace;border-radius:4px;pointer-events:none;z-index:9;line-height:1.35';
    el.id = opts.id || 'wl-hud';
    document.body.appendChild(el);
    this.el = el;
    // optional toggle key (press to hide/show); pass toggleKey: null to disable
    this.toggleKey = opts.toggleKey === undefined ? 'h' : opts.toggleKey;
    this.select = opts.select === undefined ? -1 : (opts.select | 0);
    this.navKeys = opts.navKeys !== false;
    this.maxRows = this.rows;
    this._onKey = (e) => {
      if (this.toggleKey && e.key && e.key.toLowerCase() === String(this.toggleKey).toLowerCase()) { el.style.display = el.style.display === 'none' ? '' : 'none'; return; }
      if (this.navKeys && this.rows > 0 && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        const n = this.maxRows > 0 ? this.maxRows : this.rows;
        const d = e.key === 'ArrowDown' ? 1 : -1;
        this.select = Math.max(-1, Math.min(n - 1, this.select + d));
      }
    };
    if (this.toggleKey) addEventListener('keydown', this._onKey);
  }
  setSelect(i) { this.select = i | 0; }
  getSelect() { return this.select; }
  update(nowMs = performance.now()) {
    this.frames++;
    const dt = nowMs - this._last; this._last = nowMs;
    if (dt > 0) this._ema = this._ema ? this._ema * 0.9 + dt * 0.1 : dt;
    if (this.frames % 10 !== 0) return;
    const fps = this._ema ? 1000 / this._ema : 0;
    let exLine = '', table = '';
    try {
      const ex = this.ecs.extract();
      exLine = `extract ${ex.count} (o${ex.phases.opaque} t${ex.phases.transparent} v${ex.phases.overlay})`;
      if (this.rows > 0) {
        const p = ex.phases, n = Math.min(this.rows, ex.count), rec = ex.rec, lines = [];
        this.maxRows = n;
        for (let i = 0; i < n; i++) {
          const o = i * 12, ph = i < p.opaque ? 'opaque' : (i < p.opaque + p.transparent ? 'transp' : 'overlay');
          const sel = i === this.select ? ' *' : '';
          lines.push(`#${i} m${rec[o] | 0} (${rec[o + 2].toFixed(2)},${rec[o + 3].toFixed(2)},${rec[o + 4].toFixed(2)}) ${ph}${sel}`);
        }
        table = n ? '\n' + lines.join('\n') : '';
      }
    } catch (_) {}
    let rLine = '', heap = '';
    try { const r = this.w.info().render; rLine = `calls ${r.calls} tris ${r.triangles}`; } catch (_) {}
    try { if (performance.memory) heap = ` heap ${(performance.memory.usedJSHeapSize / 1048576).toFixed(1)}MB`; } catch (_) {}
    this.el.textContent = `frames ${this.frames}  fps ${fps.toFixed(1)}\nentities ${this.ecs.alive()}\n${exLine}\n${rLine}${heap}${table}`;
  }
  destroy() { if (this.toggleKey) removeEventListener('keydown', this._onKey); this.el.remove(); }
}
