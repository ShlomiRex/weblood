#!/usr/bin/env node
// Replay determinism check — a run is (seed, [(keys, dt), ...]) and nothing else.
// Runs the wasm kernel in Node: records a scripted input stream, hashes the
// state, replays the stream from the same seed and asserts identical hashes;
// then flips one input frame and asserts the hash diverges.
// Run: node bench/replay-check.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const wasm = readFileSync(path.join(root, 'host/web/wl.wasm'));
const e = new WebAssembly.Instance(new WebAssembly.Module(wasm), {}).exports;
e.__wasm_call_ctors();

const STATE_FLOATS = 295712, INPUT_FLOATS = 16, GEO_FLOATS = 2097152;   // ABI v7
const KEY_LEFT = 1, KEY_RIGHT = 2, KEY_RESTART = 4;
const sp = e.blood_alloc(STATE_FLOATS * 4, 16) >>> 0;
const ip = e.blood_alloc(INPUT_FLOATS * 4, 16) >>> 0;
const gp = e.blood_alloc(GEO_FLOATS * 4, 16) >>> 0;
if (!sp || !ip || !gp) throw new Error('alloc failed');
e.wl_geo_build(gp, GEO_FLOATS);
const stateF = new Float32Array(e.memory.buffer, sp, STATE_FLOATS);
const stateB = new Uint8Array(e.memory.buffer, sp, STATE_FLOATS * 4);
const inputF = new Float32Array(e.memory.buffer, ip, INPUT_FLOATS);

function stateHash() {
  let h = 0xcbf29ce484222325n;
  const P = 0x100000001b3n, M = (1n << 64n) - 1n;
  for (let i = 0; i < stateB.length; i++) h = ((h ^ BigInt(stateB[i])) * P) & M;
  return '0x' + h.toString(16);
}

// scripted input: press keys in short windows while the sim runs
const FRAMES = 420, DT = 0.016666668;
const keysAt = (f) => {
  let k = 0;
  if (f >= 30 && f < 34) k |= KEY_LEFT;
  if (f >= 80 && f < 84) k |= KEY_RIGHT;
  if (f >= 150 && f < 154) k |= KEY_LEFT;
  if (f >= 260 && f < 262) k |= KEY_RESTART;     // restart mid-run
  if (f >= 300 && f < 304) k |= KEY_RIGHT;
  return k;
};

function runStream(flip = -1) {
  const rec = [];
  e.wl_reset(sp, STATE_FLOATS, 1.0);
  for (let f = 0; f < FRAMES; f++) {
    const k = flip === f ? (keysAt(f) ^ KEY_RIGHT) : keysAt(f);
    rec.push([k, DT]);
    inputF[0] = k;
    e.wl_step(sp, STATE_FLOATS, ip, INPUT_FLOATS, DT, gp, GEO_FLOATS);
  }
  return { hash: stateHash(), rec, frame: stateF[6], alive: stateF[5] };
}

function replay(rec) {
  e.wl_reset(sp, STATE_FLOATS, 1.0);
  for (const [k, dt] of rec) {
    inputF[0] = k;
    e.wl_step(sp, STATE_FLOATS, ip, INPUT_FLOATS, dt, gp, GEO_FLOATS);
  }
  return stateHash();
}

const a = runStream();
const hReplay = replay(a.rec);
// flip a frame in the alive window after the mid-run restart (frame 310)
const hFlip = replay(a.rec.map(([k, dt], i) => [i === 310 ? (k ^ KEY_LEFT) : k, dt]));

console.log(`recorded run: frame=${a.frame} alive=${a.alive} hash=${a.hash}`);
console.log(`replay       hash=${hReplay}`);
console.log(`flipped run  hash=${hFlip}`);
if (hReplay !== a.hash) { console.error('FAIL: replay diverged from the recording'); process.exit(1); }
if (hFlip === a.hash) { console.error('FAIL: flipped input produced the same state (sim ignores inputs?)'); process.exit(1); }
console.log('REPLAY OK: same inputs -> identical state; one flipped frame -> different state');
