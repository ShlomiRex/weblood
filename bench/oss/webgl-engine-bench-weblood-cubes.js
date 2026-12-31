// weblood cubes scene for webgl-engine-bench: every cube is an entity sharing one mesh (kernel instanced draw),
// same shared sim as the other scenes (x,y,z,rx,ry,rz,r,g,b), YXZ Euler (LittleJS convention), per-entity tint.
// Limitation: weblood kernel entity cap is 4096 per scene (ENT_CAP); setCount above that throws.
import { Weblood } from '../../weblood/wl.js';
import * as G from '../../weblood/wl_geo.js';

const CAP = 4096;
let eng, meshId, ents = [], tinted = 0;
const q = [0, 0, 0, 1];

export default {
  engine: 'weblood', variant: 'entities',
  async init(root, simulation) {
    this.sim = simulation;
    const c = document.createElement('canvas'); c.width = 1280; c.height = 720;
    root.appendChild(c);
    eng = await Weblood.load(c, { wasmUrl: '../../weblood/wl.wasm' });
    eng.resize(1280, 720, 1);
    eng.setClear(0, 0, 0);
    eng.setCamera([0, 0, 40], [0, 0, -1], [0, 1, 0], 60 * Math.PI / 180, 0.1, 1000);
    eng.setEnv([0.3, 0.3, 0.3], [0.3, 0.3, 0.3]);
    eng.setSun(-0.3, 1, 0.5, 1.9, 1.9, 1.9);
    meshId = eng.addGeometry(G.box(1, 1, 1), { color: [1, 1, 1], kind: 'standard', metalness: 0, roughness: 1 });
  },
  setCount(n) {
    if (n > CAP) throw new Error('weblood entity cap ' + CAP + ' (requested ' + n + ')');
    const sim = this.sim;
    while (ents.length < n) ents.push(eng.spawn(meshId, 0, 0, 0, 1));
    while (ents.length > n) { const e = ents.pop(); eng.setScale(e, 0); }
    if (n < tinted) tinted = n;
  },
  frame() {
    const { x, y, z, rx, ry, rz, r, g, b } = this.sim, n = ents.length;
    for (let i = 0; i < n; i++) {
      eng.setPos(ents[i], x[i], y[i], z[i]);
      const cx = Math.cos(rx[i] / 2), sx = Math.sin(rx[i] / 2), cy = Math.cos(ry[i] / 2), sy = Math.sin(ry[i] / 2), cz = Math.cos(rz[i] / 2), sz = Math.sin(rz[i] / 2);
      q[0] = cy * sx * cz + cx * sy * sz; q[1] = cx * sy * cz - cy * sx * sz; q[2] = cy * cx * sz - sy * sx * cz; q[3] = cy * cx * cz + sy * sx * sz;
      eng.setQuat(ents[i], q[0], q[1], q[2], q[3]);
    }
    if (tinted < n) { for (let i = tinted; i < n; i++) eng.setTint(ents[i], r[i], g[i], b[i]); tinted = n; }
    eng.render();
  },
};
