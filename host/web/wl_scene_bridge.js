// weblood P1.6 building block — SceneBridge: three-like object list → ECS entities (diffing importer).
// The shim importer will feed this from `_syncMesh`; standalone it accepts plain descriptors:
//   { key, mesh, material, pos:[x,y,z], quat:[x,y,z,w], scale:[sx,sy,sz], visible, flags }
// Only changed fields are written through `ecs.set` (so change ticks mean "actually changed"),
// new keys are spawned from the Crate prefab (id 2), missing keys are despawned.
const C_TRANSFORM = 0, C_MESHREF = 2, C_VISIBILITY = 4, PREFAB_1B = 2;

export class SceneBridge {
  constructor(ecs) {
    this.ecs = ecs; this.ids = new Map(); this.last = new Map();
    this.stats = { spawned: 0, updated: 0, despawned: 0, fieldsWritten: 0 };
  }
  sync(objects) {
    const seen = new Set();
    for (const o of objects) {
      if (o.key === undefined) throw new Error('SceneBridge: object needs a key');
      seen.add(o.key);
      let h = this.ids.get(o.key);
      const fresh = h === undefined;
      if (fresh) {
        h = this.ecs.spawn(PREFAB_1B);
        this.ids.set(o.key, h);
        this.ecs.set(h, C_MESHREF, 0, o.mesh || 0);
        this.ecs.set(h, C_MESHREF, 1, o.material || 0);
        this.ecs.set(h, C_MESHREF, 2, o.visible === false ? 0 : 1);
        this.ecs.set(h, C_VISIBILITY, 0, o.flags === undefined ? 1 : o.flags);
        this.last.set(o.key, { mesh: o.mesh || 0, material: o.material || 0, visible: o.visible === false ? 0 : 1, flags: o.flags === undefined ? 1 : o.flags, pos: null, quat: null, scale: null });
        this.stats.spawned++;
      }
      const p = o.pos || [0, 0, 0], q = o.quat || [0, 0, 0, 1], s = o.scale === undefined ? 1 : o.scale;
      const sc = Array.isArray(s) ? s : [s, s, s];
      const st = this.last.get(o.key);
      const w = (comp, off, v) => { this.ecs.set(h, comp, off, v); this.stats.fieldsWritten++; };
      if (st.mesh !== (o.mesh || 0)) { w(C_MESHREF, 0, st.mesh = o.mesh || 0); }
      if (st.material !== (o.material || 0)) { w(C_MESHREF, 1, st.material = o.material || 0); }
      const vis = o.visible === false ? 0 : 1;
      if (st.visible !== vis) { w(C_MESHREF, 2, st.visible = vis); }
      const fl = o.flags === undefined ? 1 : o.flags;
      if (st.flags !== fl) { w(C_VISIBILITY, 0, st.flags = fl); }
      if (!fresh) {
        for (let i = 0; i < 3; i++) if (!st.pos || st.pos[i] !== p[i]) { w(C_TRANSFORM, i, p[i]); }
        for (let i = 0; i < 4; i++) if (!st.quat || st.quat[i] !== q[i]) { w(C_TRANSFORM, 3 + i, q[i]); }
        for (let i = 0; i < 3; i++) if (!st.scale || st.scale[i] !== sc[i]) { w(C_TRANSFORM, 7 + i, sc[i]); }
        if (st.pos || st.quat || st.scale) this.stats.updated++;
      } else {
        // fresh: prefab defaults already match pos 0 / quat identity / scale 1; write non-defaults only
        for (let i = 0; i < 3; i++) if (p[i] !== 0) w(C_TRANSFORM, i, p[i]);
        for (let i = 0; i < 4; i++) if (q[i] !== (i === 3 ? 1 : 0)) w(C_TRANSFORM, 3 + i, q[i]);
        for (let i = 0; i < 3; i++) if (sc[i] !== 1) w(C_TRANSFORM, 7 + i, sc[i]);
      }
      st.pos = p.slice(); st.quat = q.slice(); st.scale = sc.slice();
    }
    for (const [k, h] of this.ids) {
      if (!seen.has(k)) { this.ecs.despawn(h); this.ids.delete(k); this.last.delete(k); this.stats.despawned++; }
    }
    return this.ids.size;
  }
  count() { return this.ids.size; }
  handle(key) { return this.ids.get(key); }
}
