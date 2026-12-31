// Backend facade: picks WebGPU when available (opts.backend: 'auto' | 'webgpu' | 'webgl2'),
// falling back to the WebGL2 host. Examples and benches can import either this
// or the concrete hosts directly.
import { Weblood, ABI } from './wl.js';
import { WeBloodWgpu } from './wl_wgpu.js';

export { Weblood, WeBloodWgpu, ABI };

export async function loadEngine(canvas, opts = {}) {
  const backend = opts.backend || 'auto';
  if (backend !== 'webgl2' && navigator.gpu) {
    try {
      const w = await WeBloodWgpu.load(canvas, opts);
      w.backend = 'webgpu';
      return w;
    } catch (e) {
      if (backend === 'webgpu') throw e;
      console.warn('[weblood] webgpu init failed, falling back to webgl2:', e);
    }
  }
  const w = await Weblood.load(canvas, opts);
  w.backend = 'webgl2';
  return w;
}
