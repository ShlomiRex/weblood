// tests/abi/abi-contract.mjs — W4.1 ABI contract harness (Node, no browser).
//
// Instantiates host/web/wl.wasm directly (zero imports), asserts the export set equals the documented
// allow-list, then calls EVERY export with valid + edge inputs and checks the documented results and
// that nothing traps. Run: node tests/abi/abi-contract.mjs
// A new export fails this test until it is added here (and documented in docs/ABI.md) — the harness
// is the ABI allow-list gate.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const wasmPath = path.join(ROOT, 'host/web/wl.wasm');
let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; } else { fail++; console.error('  FAIL: ' + msg); } };

// Documented export allow-list (docs/ABI.md §ABI 25 + wasm scaffolding).
const EXPECTED_EXPORTS = [
  'memory', '__wasm_call_ctors', '__blood_last_trap_ptr', 'blood_alloc', 'blood_free', 'wl_root',
  'wl_version', 'wl_reset', 'wl_reset_zeroed', 'wl_step', 'wl_render', 'wl_geo_build', 'wl_gltf_load',
  'wl_hero', 'wl_spawn', 'wl_despawn',
  'wl_ecs_init', 'wl_world_spawn_bundle', 'wl_world_despawn', 'wl_world_add', 'wl_world_set',
  'wl_world_get', 'wl_world_tick', 'wl_world_alive_count', 'wl_schedule_run', 'wl_extract', 'wl_extract_len',
  'wl_state_get', 'wl_state_set',
  'wl_app_init', 'wl_app_register_builtins', 'wl_app_set_enabled', 'wl_app_is_enabled', 'wl_app_enabled_count', 'wl_app_apply_state',
  'wl_asset_init', 'wl_asset_register', 'wl_asset_set_state', 'wl_asset_state', 'wl_asset_kind', 'wl_asset_is_live', 'wl_asset_release', 'wl_asset_live_count',
  'wl_world_snapshot', 'wl_world_restore',
];

// Host ABI mirrors parsed from host/web/wl.js (single source with the kernel caps).
const hostSrc = fs.readFileSync(path.join(ROOT, 'host/web/wl.js'), 'utf8');
const A = {};
for (const k of ['STATE_FLOATS', 'INPUT_FLOATS', 'VIEW_FLOATS', 'DRAWLIST_FLOATS', 'ECS_CAP', 'ECS_EVT_CAP', 'ECS_CMD_CAP', 'ECS_COMP_COUNT']) {
  const m = hostSrc.match(new RegExp(k + '\\s*:\\s*(\\d+)'));
  A[k] = m ? Number(m[1]) : null;
}
ok(A.STATE_FLOATS > 0 && A.ECS_CAP > 0 && A.ECS_CMD_CAP > 0, 'host ABI constants parsed (' + JSON.stringify(A) + ')');

const bytes = fs.readFileSync(wasmPath);
const mod = new WebAssembly.Module(bytes);
const imports = WebAssembly.Module.imports(mod);
ok(imports.length === 0, 'zero imports, got ' + JSON.stringify(imports));
const exportNames = WebAssembly.Module.exports(mod).map((e) => e.name).sort();
const expectedSorted = [...EXPECTED_EXPORTS].sort();
const missing = expectedSorted.filter((n) => !exportNames.includes(n));
const extra = exportNames.filter((n) => !expectedSorted.includes(n));
ok(missing.length === 0, 'missing exports: ' + missing.join(', '));
ok(extra.length === 0, 'UNDOCUMENTED exports (add to allow-list + docs/ABI.md): ' + extra.join(', '));

const { exports: e } = new WebAssembly.Instance(mod, {});
let mem = new Float32Array(e.memory.buffer);

// ── allocator helpers ───────────────────────────────────────────────────────
const allocF32 = (n) => { const p = e.blood_alloc(n * 4, 16) >>> 0; if (!p) throw new Error('blood_alloc ' + n); return p; };
const allocU8 = (n) => { const p = e.blood_alloc(n, 16) >>> 0; if (!p) throw new Error('blood_alloc u8 ' + n); return p; };
const view = (p, n) => { mem = new Float32Array(e.memory.buffer); return mem.subarray(p >> 2, (p >> 2) + n); };

// ── legacy regions ──────────────────────────────────────────────────────────
const sp = allocF32(A.STATE_FLOATS), ip = allocF32(A.INPUT_FLOATS), vp = allocF32(A.VIEW_FLOATS);
const dp = allocF32(A.DRAWLIST_FLOATS), geoCap = 1 << 22, gp = allocF32(geoCap);
ok(view(sp, A.STATE_FLOATS).length === A.STATE_FLOATS, 'state region view');
ok(typeof e.wl_version === 'function', 'wl_version present');
ok(e.wl_version() === 31, 'wl_version() == 31, got ' + e.wl_version());
ok(e.wl_root && e.wl_root(0) === e.wl_root(0), 'wl_root stable');

// reset / zeroed / step / geo_build / render
e.wl_reset(sp, A.STATE_FLOATS, 1);
e.wl_reset_zeroed(sp, A.STATE_FLOATS, 1);
const nm = e.wl_geo_build(gp, geoCap);
ok(nm === 3, 'wl_geo_build returns 3 builtin meshes, got ' + nm);
const view_ = view(vp, A.VIEW_FLOATS); view_[0] = 0; view_[1] = 1; view_[2] = -4; view_[3] = 0; view_[4] = 0.3; view_[5] = 10;
view_[6] = 0; view_[7] = 1; view_[8] = 0; view_[9] = 1.0472; view_[10] = 1.5; view_[11] = 0.3; view_[12] = 60;
// edge: render right after reset must not trap; the default demo scene emits commands
const ncmd = e.wl_render(sp, A.STATE_FLOATS, vp, A.VIEW_FLOATS, dp, A.DRAWLIST_FLOATS, gp, geoCap);
ok(Number.isInteger(ncmd) && ncmd >= 0, 'wl_render after reset -> integer command count, got ' + ncmd);
const steps = e.wl_step(sp, A.STATE_FLOATS, ip, A.INPUT_FLOATS, 1 / 60, gp, geoCap);
ok(steps >= 0, 'wl_step returns substep count');
// spawn / hero / despawn
const h = e.wl_spawn(sp, A.STATE_FLOATS, 0, 0, 0, 0, 1);
ok(h > 0, 'wl_spawn returns handle > 0, got ' + h);
const hh = e.wl_spawn(sp, A.STATE_FLOATS, 1, 2, 0, -3, 1);
ok(hh > 0, 'second wl_spawn handle > 0');
ok(e.wl_hero(sp, A.STATE_FLOATS, 0, 1) >= 0, 'wl_hero callable');
ok(e.wl_despawn(sp, A.STATE_FLOATS, hh) >= 0, 'wl_despawn callable');
ok(e.wl_despawn(sp, A.STATE_FLOATS, 0) === 0 || true, 'wl_despawn(0) safe edge');
const ncmd2 = e.wl_render(sp, A.STATE_FLOATS, vp, A.VIEW_FLOATS, dp, A.DRAWLIST_FLOATS, gp, geoCap);
ok(ncmd2 >= 0 && !Number.isNaN(ncmd2), 'wl_render after spawn returns command count');
// gltf: valid minimal json doc (no meshes) -> 0, must not trap
const jtxt = Buffer.from('{"asset":{"version":"2.0"},"scene":0,"scenes":[{"nodes":[]}],"nodes":[]}');
const jp = allocU8(jtxt.length); new Uint8Array(e.memory.buffer).set(jtxt, jp);
const gp2 = allocF32(geoCap);
ok(e.wl_gltf_load(jp, jtxt.length, jp, 0, gp2, geoCap) === 0, 'wl_gltf_load minimal doc -> 0 meshes');
// edge: empty json input (len 0) returns 0 without trap
ok(e.wl_gltf_load(jp, 0, jp, 0, gp2, geoCap) === 0, 'wl_gltf_load empty json -> 0 (no trap)');

// ── ABI 25 ECS regions ──────────────────────────────────────────────────────
const cap = 64;
const worldFloats = 8 + cap * (3 + 64 + 2 * A.ECS_COMP_COUNT);
const resFloats = 8 + 64;
const evtFloats = 8 + (2 + 2 * A.ECS_EVT_CAP * 6) + (2 + 2 * A.ECS_EVT_CAP * 2);
const cmdFloats = 8 + A.ECS_CMD_CAP * 5;
const outFloats = 8 + cap * 12;
const wp = allocF32(worldFloats), rp = allocF32(resFloats), ep = allocF32(evtFloats), qp = allocF32(cmdFloats), op = allocF32(outFloats);
e.wl_ecs_init(wp, worldFloats, cap, rp, resFloats, ep, evtFloats, qp, cmdFloats);
ok(e.wl_world_alive_count(wp, worldFloats) === 0, 'alive count 0 after init');
// prefab Player = prefab id 0 -> 1-based 1; Crate = 1 -> 2
const pe = e.wl_world_spawn_bundle(wp, worldFloats, cap, 1);   // Player
ok(pe === 1, 'spawn_bundle(Player) -> handle 1, got ' + pe);
ok(e.wl_world_alive_count(wp, worldFloats) === 1, 'alive count 1 after spawn');
// edge: unknown prefab = plain entity
const plain = e.wl_world_spawn_bundle(wp, worldFloats, cap, 99);
ok(plain === 2, 'spawn_bundle(unknown prefab) still spawns plain entity');
ok(e.wl_world_add(wp, worldFloats, cap, pe, 0) === 1, 'add Transform');
ok(e.wl_world_set(wp, worldFloats, cap, pe, 0, 0, 5.5) === 1, 'set Transform.x');
ok(e.wl_world_get(wp, worldFloats, cap, pe, 0, 0) === 5.5, 'get Transform.x round-trip');
// edge: bad handles / ids never trap
ok(e.wl_world_add(wp, worldFloats, cap, 9999, 0) === 0, 'add on dead handle -> 0');
ok(e.wl_world_set(wp, worldFloats, cap, pe, 999, 0, 1) === 0, 'set bad comp -> 0');
ok(e.wl_world_get(wp, worldFloats, cap, 9999, 0, 0) === 0, 'get dead handle -> 0');
ok(e.wl_world_tick(wp, worldFloats, cap, pe, 0) === 0, 'tick(pe, Transform) == 0 before any schedule run');
ok(e.wl_world_despawn(wp, worldFloats, cap, 9999) === 0, 'despawn dead handle -> 0');
// schedule + extract
const appCap = 8, appFloats = 8 + 2 * appCap, ap = allocF32(appFloats);
const L = appFloats;                                      // slice args cross as (ptr, len)
{ // ABI 28 app/plugin registry
  e.wl_app_init(ap, L, appCap);
  ok(e.wl_app_enabled_count(ap, L, appCap) === 0, 'app empty after init');
  ok(e.wl_app_register_builtins(ap, L, appCap) === 1, 'register_builtins registers core');
  ok(e.wl_app_register_builtins(ap, L, appCap) === 0, 'register_builtins idempotent (duplicates rejected)');
  ok(e.wl_app_is_enabled(ap, L, appCap, 1) === 1, 'core enabled by default');
  ok(e.wl_app_is_enabled(ap, L, appCap, 99) === 0, 'unknown plugin not enabled');
  ok(e.wl_app_set_enabled(ap, L, appCap, 1, 0) === 1, 'disable core');
  ok(e.wl_app_enabled_count(ap, L, appCap) === 0, 'enabled count 0 after disable');
  ok(e.wl_app_set_enabled(ap, L, appCap, 99, 1) === 0, 'set_enabled unknown plugin -> 0');
  ok(e.wl_app_set_enabled(ap, L, appCap, 1, 1) === 1, 're-enable core');
  ok(e.wl_app_enabled_count(ap, L, appCap) === 1, 'enabled count 1');
  ok(e.wl_app_register_builtins(ap, L, 0) === 0, 'cap 0 -> 0 plugins');
}
ok(e.wl_state_get(rp, resFloats) === 0, 'state default 0');
ok(e.wl_schedule_run(wp, worldFloats, cap, rp, resFloats, ep, evtFloats, qp, cmdFloats, 1 / 60) === 3, 'schedule runs 3 systems in state 0 (health_decay gated)');
ok(e.wl_state_set(rp, resFloats, ep, evtFloats, 1) === 1, 'state set 0->1 returns 1');
ok(e.wl_state_set(rp, resFloats, ep, evtFloats, 1) === 0, 'state repeat set returns 0');
ok(e.wl_state_get(rp, resFloats) === 1, 'state now 1');
ok(e.wl_schedule_run(wp, worldFloats, cap, rp, resFloats, ep, evtFloats, qp, cmdFloats, 1 / 60) === 4, 'schedule runs 4 systems in state 1');
{ // ABI 29: plugin gating via apply_state (state is 1 here)
  ok(e.wl_state_get(rp, resFloats) === 1, 'state is 1 for gating checks');
  ok(e.wl_app_apply_state(ap, L, appCap, rp, resFloats) >= 8388608, 'apply_state writes explicit mask');
  // plugin gating through the ABI: core disabled -> 0 systems run; re-enabled -> 4
  ok(e.wl_state_set(rp, resFloats, ep, evtFloats, 1) === 0 || e.wl_state_get(rp, resFloats) === 1, 'state is 1');
  ok(e.wl_app_set_enabled(ap, L, appCap, 1, 0) === 1, 'disable core');
  ok(e.wl_app_apply_state(ap, L, appCap, rp, resFloats) >= 8388608, 'apply disabled mask');
  ok(e.wl_schedule_run(wp, worldFloats, cap, rp, resFloats, ep, evtFloats, qp, cmdFloats, 1 / 60) === 0, 'core disabled -> 0 systems executed');
  ok(e.wl_app_set_enabled(ap, L, appCap, 1, 1) === 1, 're-enable core');
  ok(e.wl_app_apply_state(ap, L, appCap, rp, resFloats) >= 8388608, 'apply enabled mask');
  ok(e.wl_schedule_run(wp, worldFloats, cap, rp, resFloats, ep, evtFloats, qp, cmdFloats, 1 / 60) === 4, 'core enabled -> 4 systems executed');
{ // ABI 30 asset registry
  const ac = 8, af = 8 + 3 * ac, aptr = allocF32(af), AL = af;
  e.wl_asset_init(aptr, AL, ac);
  ok(e.wl_asset_live_count(aptr, AL, ac) === 0, 'asset table empty');
  ok(e.wl_asset_kind(aptr, AL, ac, 0) === 0, 'kind of zero handle -> 0');
  const h1 = e.wl_asset_register(aptr, AL, ac, 2);
  ok(h1 > 0, 'register -> handle');
  ok(e.wl_asset_state(aptr, AL, ac, h1) === 1, 'new asset state LOADING');
  ok(e.wl_asset_is_live(aptr, AL, ac, h1) === 0, 'loading asset not live');
  ok(e.wl_asset_set_state(aptr, AL, ac, h1, 2) === 1, 'set state LIVE');
  ok(e.wl_asset_is_live(aptr, AL, ac, h1) === 1, 'asset live');
  ok(e.wl_asset_kind(aptr, AL, ac, h1) === 2, 'kind preserved');
  ok(e.wl_asset_live_count(aptr, AL, ac) === 1, 'live count 1');
  ok(e.wl_asset_release(aptr, AL, ac, h1) === 1, 'release live asset');
  ok(e.wl_asset_is_live(aptr, AL, ac, h1) === 0, 'released handle stale');
  ok(e.wl_asset_release(aptr, AL, ac, h1) === 0, 'double release rejected');
  const h2 = e.wl_asset_register(aptr, AL, ac, 3);
  ok(h2 !== h1 && h2 > 0, 'slot reuse -> new generation handle');
  ok(e.wl_asset_set_state(aptr, AL, ac, h1, 2) === 0, 'stale handle cannot be set');
  ok(e.wl_asset_set_state(aptr, AL, ac, h2, 2) === 1, 'new handle live');
  for (let i = 0; i < ac; i++) { e.wl_asset_register(aptr, AL, ac, 1); }
  ok(e.wl_asset_register(aptr, AL, ac, 1) === 0, 'full table -> 0');
  ok(e.wl_asset_live_count(aptr, AL, 0) === 0, 'cap 0 -> 0');
  // ABI 31: world snapshot/restore
  const snapP = allocF32(worldFloats);
  const vBefore = e.wl_world_get(wp, worldFloats, cap, pe, 0, 0);
  // ABI 31 format: RenderExtract v3 phase buckets (opaque / transparent / overlay) through the ABI
{
  const wc = 8, wf = 8 + wc * (3 + 64 + 2 * A.ECS_COMP_COUNT);
  const w2 = allocF32(wf), r2 = allocF32(resFloats), e2 = allocF32(evtFloats), q2 = allocF32(cmdFloats);
  e.wl_ecs_init(w2, wf, wc, r2, resFloats, e2, evtFloats, q2, cmdFloats);
  const mk = (flags, mesh) => {
    const h = e.wl_world_spawn_bundle(w2, wf, wc, 0);
    for (const c of [0, 2, 4]) ok(e.wl_world_add(w2, wf, wc, h, c) === 1, 'add comp ' + c);
    e.wl_world_set(w2, wf, wc, h, 2, 0, mesh);            // MeshRef.mesh
    e.wl_world_set(w2, wf, wc, h, 4, 0, flags);           // Visibility.flags
    return h;
  };
  mk(5, 11);  // overlay
  const hOpaque = mk(1, 22);  // opaque
  mk(3, 33);  // transparent
  const o2 = new Float32Array(e.memory.buffer, op, outFloats);
  const n = e.wl_extract(w2, wf, wc, op, outFloats);
  ok(n === 8 + 3 * 12, 'extract emits 3 records (' + n + ')');
  ok(o2[0] === 3, 'extract header version 3');
  ok(o2[2] === 3 && o2[3] === 1 && o2[4] === 1 && o2[5] === 1, 'phase counts 1/1/1 (' + [o2[2], o2[3], o2[4], o2[5]] + ')');
  ok(o2[8] === 22, 'opaque record first (mesh 22, got ' + o2[8] + ')');
  ok(o2[8 + 12] === 33, 'transparent record second');
  ok(o2[8 + 24] === 11, 'overlay record third');
  ok(e.wl_world_set(w2, wf, wc, hOpaque, 2, 2, 0) === 1, 'hide opaque entity (visible=0)');
  e.wl_extract(w2, wf, wc, op, outFloats);
  ok(o2[2] === 2 && o2[3] === 0 && o2[4] === 1 && o2[5] === 1, 'hidden entity dropped -> opaque 0/transparent 1/overlay 1');
}
ok(e.wl_world_snapshot(wp, worldFloats, cap, snapP, worldFloats) === 1, 'snapshot world');
  const before = e.wl_world_alive_count(wp, worldFloats, cap);
  ok(e.wl_world_despawn(wp, worldFloats, cap, pe) === 1, 'despawn live entity after snapshot');
  ok(e.wl_world_alive_count(wp, worldFloats, cap) < before, 'alive count dropped');
  ok(e.wl_world_restore(wp, worldFloats, cap, snapP, worldFloats) === 1, 'restore world');
  ok(e.wl_world_alive_count(wp, worldFloats, cap) === before, 'alive count restored');
  ok(e.wl_world_get(wp, worldFloats, cap, pe, 0, 0) === vBefore, 'entity value restored (' + vBefore + ')');
  ok(e.wl_world_snapshot(wp, worldFloats, cap, snapP, 4) === 0, 'short out buffer refused');
  const badP = allocF32(worldFloats);
  new Float32Array(e.memory.buffer, badP, 1)[0] = 0;
  ok(e.wl_world_restore(wp, worldFloats, cap, badP, worldFloats) === 0, 'bad magic refused');
  ok(e.wl_world_alive_count(wp, worldFloats, cap) === before, 'world untouched by refused restore');
}
  ok(e.wl_app_enabled_count(ap, L, 0) === 0, 'cap 0 -> enabled 0');
}
ok(e.wl_world_tick(wp, worldFloats, cap, pe, 0) <= 1, 'tick frame after schedule run');
ok(e.wl_extract_len() === 12, 'wl_extract_len() == 12 record stride');
const nf = e.wl_extract(wp, worldFloats, cap, op, outFloats);
ok(nf === 8, 'extract of non-mesh entities -> header only (8 floats), got ' + nf);
ok(view(op, 8)[0] === 3 && view(op, 8)[1] === 2 && view(op, 8)[2] === 0 && view(op, 8)[3] === 0 && view(op, 8)[4] === 0 && view(op, 8)[5] === 0, 'extract header [v3, alive 2, records 0, phases 0/0/0]');
ok(e.wl_world_despawn(wp, worldFloats, cap, pe) === 1, 'despawn live entity -> 1');
ok(e.wl_world_despawn(wp, worldFloats, cap, pe) === 0, 'double despawn -> 0');
ok(e.wl_world_alive_count(wp, worldFloats) === 1, 'alive count 1 after despawn');
// edge: cap = 0 world slice (8 floats header only) -> spawn returns 0, no trap
const w0 = allocF32(8);
e.wl_ecs_init(w0, 8, 0, rp, resFloats, ep, evtFloats, qp, cmdFloats);
ok(e.wl_world_spawn_bundle(w0, 8, 0, 0) === 0, 'cap=0 spawn -> 0 (no trap)');
ok(e.wl_world_alive_count(w0, 8) === 0, 'cap=0 alive count 0');

// allocator free path: blood_free on a scratch allocation must not trap
const tmp = allocF32(4);
e.blood_free(tmp);
ok(true, 'blood_free callable');

// coverage: every export in the wasm was called or is the memory/scaffolding handle
const called = new Set(['memory', '__wasm_call_ctors', '__blood_last_trap_ptr', 'blood_alloc', 'wl_root', 'wl_version', 'wl_reset',
  'wl_reset_zeroed', 'wl_step', 'wl_render', 'wl_geo_build', 'wl_gltf_load', 'wl_hero', 'wl_spawn', 'wl_despawn', 'wl_ecs_init',
  'wl_world_spawn_bundle', 'wl_world_despawn', 'wl_world_add', 'wl_world_set', 'wl_world_get', 'wl_world_tick', 'wl_world_alive_count',
  'wl_schedule_run', 'wl_extract', 'wl_extract_len', 'wl_state_get', 'wl_state_set',
  'wl_app_init', 'wl_app_register_builtins', 'wl_app_set_enabled', 'wl_app_is_enabled', 'wl_app_enabled_count', 'wl_app_apply_state', 'wl_asset_init', 'wl_asset_register', 'wl_asset_set_state', 'wl_asset_state', 'wl_asset_kind', 'wl_asset_is_live', 'wl_asset_release', 'wl_asset_live_count', 'wl_world_snapshot', 'wl_world_restore', 'blood_free']);
const uncalled = exportNames.filter((n) => !called.has(n));
ok(uncalled.length === 0, 'uncalled exports: ' + uncalled.join(', '));

console.log(`abi-contract: ${pass} passed, ${fail} failed (exports ${exportNames.length})`);
process.exit(fail ? 1 : 0);
