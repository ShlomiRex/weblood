// weblood cubes scene for webgl-engine-bench: one shared mesh + bulk instance API
// (spawnBatch/setBatchTransforms): transforms written as one packed Float32Array per frame.
import { Weblood } from '../../weblood/wl.js';
import * as G from '../../weblood/wl_geo.js';
const CAP = 262144;
let eng, meshId, bi, data, cap = 0, n = 0, tinted = 0;
export default {
  engine: 'weblood', variant: 'instances',
  async init(root, simulation) {
    this.sim = simulation;
    const c = document.createElement('canvas'); c.width = 1280; c.height = 720; root.appendChild(c);
    eng = await Weblood.load(c, { wasmUrl: '../../weblood/wl.wasm' });
    eng.resize(1280, 720, 1); eng.setClear(0, 0, 0);
    eng.setCamera([0, 0, 40], [0, 0, -1], [0, 1, 0], 60 * Math.PI / 180, 0.1, 1000);
    eng.setEnv([0.3, 0.3, 0.3], [0.3, 0.3, 0.3]); eng.setSun(-0.3, 1, 0.5, 1.9, 1.9, 1.9);
    meshId = eng.addGeometry(G.box(1, 1, 1), { color: [1, 1, 1], kind: 'standard', metalness: 0, roughness: 1 });
    bi = eng.spawnBatch(meshId, 1024); cap = CAP;
    data = new Float32Array(cap * 13);
  },
  setCount(k) {
    if (k > cap) throw new Error('weblood cap ' + cap + ' (requested ' + k + ')');
    const have = eng.batchCount(bi);
    if (k > have) eng.growBatch(bi, k); else if (k < have) eng.shrinkBatch(bi, k);
    n = k;
  },
  frame() {
    const { x, y, z, rx, ry, rz, r, g, b } = this.sim;
    for (let i = 0; i < n; i++) {
      const o = i * 13;
      const cx = Math.cos(rx[i] / 2), sx = Math.sin(rx[i] / 2), cy = Math.cos(ry[i] / 2), sy = Math.sin(ry[i] / 2), cz = Math.cos(rz[i] / 2), sz = Math.sin(rz[i] / 2);
      data[o] = x[i]; data[o + 1] = y[i]; data[o + 2] = z[i];
      data[o + 3] = cy * sx * cz + cx * sy * sz; data[o + 4] = cx * sy * cz - cy * sx * sz; data[o + 5] = cy * cx * sz - sy * sx * cz; data[o + 6] = cy * cx * cz + sy * sx * sz;
      data[o + 7] = 1; data[o + 8] = 1; data[o + 9] = 1; data[o + 10] = r[i]; data[o + 11] = g[i]; data[o + 12] = b[i];
    }
    eng.setBatchTransforms(bi, data, n);
    eng.render();
  },
};
