// weblood cubes scene for webgl-engine-bench: one shared mesh + bulk instance API
// (spawnBatch/setBatchTransforms): transforms written as one packed Float32Array per frame.
import { Weblood } from '../../weblood/wl.js';
import * as G from '../../weblood/wl_geo.js';
const CAP = 524288;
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
    eng.setBatchEulerTint(bi, x, y, z, rx, ry, rz, 1, 1, 1, r, g, b, n);
    eng.render();
  },
};
