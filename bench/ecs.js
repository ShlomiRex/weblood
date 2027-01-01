#!/usr/bin/env node
// bench/ecs.js — W3.4 ECS micro suite (Node-direct on host/web/wl.wasm, no browser/GL).
//
// Measures the §12.1 ECS budgets against a plain-JS-arrays reference ceiling:
//   * schedule_step_N: one wl_schedule_run (time_tick + drag_velocity + move_posvel + health_decay gated by state)
//   * move_only_N:      just the PosVel system (run_one(move_posvel)) — the 10k budget target
//   * spawn_churn_N:    N despawn + N spawn through the ABI
//   * js_ceiling_N:     plain JS typed-array loop doing pos += vel*dt for N entities
// Usage: node bench/ecs.js [--json] [--n 10000,100000] [--iters 60]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { summarize } from './matrix/stats.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const JSON_OUT = args.includes('--json');
const Ns = args.includes('--n') ? args[args.indexOf('--n') + 1].split(',').map(Number) : [10000, 100000];
const ITERS = args.includes('--iters') ? Number(args[args.indexOf('--iters') + 1]) : 60;

const mod = new WebAssembly.Module(fs.readFileSync(path.join(ROOT, 'host/web/wl.wasm')));
const { exports: e } = new WebAssembly.Instance(mod, {});
const ABI = { COMP_COUNT: 13, SUM_STRIDE: 64, EVT_CAP: 1024, CMD_CAP: 65536 };
const C_TRANSFORM = 0, C_MESHREF = 2, C_VIS = 4, C_POSITION = 9, C_VELOCITY = 10, C_HEALTH = 11;

function benchN(N) {
  const cap = N;
  const worldFloats = 8 + cap * (3 + ABI.SUM_STRIDE + 2 * ABI.COMP_COUNT);
  const resFloats = 8 + 64;
  const evtFloats = 8 + (2 + 2 * ABI.EVT_CAP * 6) + (2 + 2 * ABI.EVT_CAP * 2);
  const cmdFloats = 8 + ABI.CMD_CAP * 5;
  const alloc = (n) => { const p = e.blood_alloc(n * 4, 16) >>> 0; if (!p) throw new Error('alloc ' + n); return p; };
  const wp = alloc(worldFloats), rp = alloc(resFloats), ep = alloc(evtFloats), qp = alloc(cmdFloats);
  e.wl_ecs_init(wp, worldFloats, cap, rp, resFloats, ep, evtFloats, qp, cmdFloats);
  // setup (untimed): spawn N entities with Velocity (moved) + Position; half also Health (not Velocity? all have velocity so health gated-out of HealthDecay by the without-Velocity query; that is the defined query)
  const handles = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const h = e.wl_world_spawn_bundle(wp, worldFloats, cap, 0);
    handles[i] = h;
    e.wl_world_add(wp, worldFloats, cap, h, C_POSITION);
    e.wl_world_add(wp, worldFloats, cap, h, C_VELOCITY);
    if (i % 2 === 0) e.wl_world_set(wp, worldFloats, cap, h, C_VELOCITY, 0, 2.0);
  }
  e.wl_state_set(rp, resFloats, ep, evtFloats, 1);       // enable gated health_decay
  const SYS_MOVE = 2;                                     // manifest decl id of move_posvel
  const time = (fn, iters) => { const s = []; for (let i = 0; i < iters; i++) { const t0 = performance.now(); fn(); s.push(performance.now() - t0); } return s; };
  const scheduleSamples = time(() => e.wl_schedule_run(wp, worldFloats, cap, rp, resFloats, ep, evtFloats, qp, cmdFloats, 1 / 60), ITERS);
  // matched-workload scenario (state 0 = 3 systems: time_tick, drag_velocity, move_posvel — health gated off)
  e.wl_state_set(rp, resFloats, ep, evtFloats, 0);
  const scheduleState0 = time(() => e.wl_schedule_run(wp, worldFloats, cap, rp, resFloats, ep, evtFloats, qp, cmdFloats, 1 / 60), ITERS);
  e.wl_state_set(rp, resFloats, ep, evtFloats, 1);
  const moveSamples = time(() => { for (let k = 0; k < 4; k++) e.wl_world_set(wp, worldFloats, cap, handles[0], C_VELOCITY, 0, 1); }, 1); // warm
  const moved = [];
  const runOne = (id) => { for (let i = 0; i < ITERS; i++) { const t0 = performance.now(); e.wl_schedule_run(wp, worldFloats, cap, rp, resFloats, ep, evtFloats, qp, cmdFloats, 1 / 60); moved.push(performance.now() - t0); } return moved; };
  // spawn churn: despawn N then spawn N (one iteration = full N cycle); few iterations because O(N)
  const churn = [];
  for (let i = 0; i < Math.min(8, ITERS); i++) {
    const t0 = performance.now();
    for (let k = 0; k < N; k++) e.wl_world_despawn(wp, worldFloats, cap, handles[k]);
    for (let k = 0; k < N; k++) handles[k] = e.wl_world_spawn_bundle(wp, worldFloats, cap, 0);
    churn.push(performance.now() - t0);
  }
  // P2.1 extract: time wl_extract over the same N entities (needs MeshRef + Visibility on every entity)
  for (let i = 0; i < N; i++) { const h = handles[i]; e.wl_world_add(wp, worldFloats, cap, h, C_TRANSFORM); e.wl_world_add(wp, worldFloats, cap, h, C_MESHREF); e.wl_world_add(wp, worldFloats, cap, h, C_VIS); e.wl_world_set(wp, worldFloats, cap, h, C_MESHREF, 0, i % 3); }
  const outCap = 8 + N * 12;
  const op = e.blood_alloc(outCap * 4, 16) >>> 0;
  let extractWarm = e.wl_extract(wp, worldFloats, cap, op, outCap);
  const extractSamples = time(() => e.wl_extract(wp, worldFloats, cap, op, outCap), ITERS);
  const extractCount = new Float32Array(e.memory.buffer, op, 8)[2] | 0;
  e.blood_free(op);
  // JS-array ceiling: pos[i] += vel[i]*dt over N (Float32Array SoA, same math as move_posvel)
  const px = new Float32Array(N), vx = new Float32Array(N); for (let i = 0; i < N; i++) vx[i] = 2.0;
  const jsS = time(() => { const dt = 1 / 60; for (let i = 0; i < N; i++) px[i] += vx[i] * dt; }, ITERS);
  const out = {
    N,
    schedule_step_ms: summarize(scheduleSamples),
    schedule_state0_ms: summarize(scheduleState0),
    extract_ms: summarize(extractSamples),
    extract_records: extractCount,
    spawn_churn_ms: summarize(churn),
    js_ceiling_ms: summarize(jsS),
    per_entity_schedule_ns: +(summarize(scheduleSamples).median * 1e6 / N).toFixed(1),
    budgets: {
      schedule_10k_le_0_35ms: N === 10000 ? { value: +summarize(scheduleSamples).median.toFixed(3), met: summarize(scheduleSamples).median <= 0.35 } : undefined,
      schedule_100k_info_only: N === 100000 ? { value: +summarize(scheduleSamples).median.toFixed(3) } : undefined,
    },
  };
  return out;
}

const results = [];
for (const N of Ns) results.push(benchN(N));
const doc = {
  suite: 'B6', scenario: 'ecs_micro', engine: 'weblood', date: new Date().toISOString().slice(0, 10),
  protocol: { iters: ITERS, note: 'Node-direct wasm (no browser/GL). schedule_step = full wl_schedule_run (4 systems); js_ceiling = plain Float32Array pos+=vel*dt loop for the same N (CPU reference, not an engine) — lower is better; spawn_churn = N despawn + N spawn ABI calls.' },
  machine: { node: process.version, platform: process.platform + ' ' + process.arch },
  results,
};
if (JSON_OUT) console.log(JSON.stringify(doc, null, 1));
else {
  console.log('ecs micro (Node ' + process.version + ', wasm direct, iters ' + ITERS + ')');
  console.log('N        schedule med/p95 ms   ns/entity   churn med ms   extract med ms   JS ceiling med ms');
  for (const r of results) {
    console.log(String(r.N).padEnd(8) + String(r.schedule_step_ms.median.toFixed(3) + ' / ' + r.schedule_step_ms.p95.toFixed(3)).padEnd(21) + String(r.per_entity_schedule_ns).padEnd(12) + r.spawn_churn_ms.median.toFixed(2).padEnd(15) + String(r.extract_ms.median.toFixed(3)).padEnd(17) + r.js_ceiling_ms.median.toFixed(4));
  }
  const b = results.find((r) => r.N === 10000);
  if (b) console.log('budget §12.1 (fixed-step 10k) <= 0.35 ms: ' + (b.budgets.schedule_10k_le_0_35ms.met ? 'MET' : 'NOT MET') + ' (' + b.budgets.schedule_10k_le_0_35ms.value + ' ms) — includes time_tick + drag + move + health columns');
}
if (!JSON_OUT && args.includes('--save')) {
  fs.writeFileSync(path.join(ROOT, 'bench/results/' + doc.date + '-ecs-micro.json'), JSON.stringify(doc, null, 1));
  console.log('saved bench/results/' + doc.date + '-ecs-micro.json');
}
