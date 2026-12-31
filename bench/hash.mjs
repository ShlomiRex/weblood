// Computes the pinned state checksum over the wasm kernel (same fold as the
// native test in kernel/sim/stepper.blood): FNV-1a over the f32 bit patterns
// of the whole state region after N fixed steps, seed 1, no input.
//   node bench/hash.mjs [wasm] [steps]
import fs from 'node:fs';

const wasmPath = process.argv[2] || 'host/web/wl.wasm';
const steps = Number(process.argv[3] || 600);
const { instance } = await WebAssembly.instantiate(fs.readFileSync(wasmPath));
const e = instance.exports;
if (e.__wasm_call_ctors) e.__wasm_call_ctors();

// Mirrors kernel/scene/caps.blood (ABI v1).
const STATE_FLOATS = 19400480, INPUT_FLOATS = 16, GEO_FLOATS = 2097152, STEP = 0.016666668;

const sp = e.blood_alloc(STATE_FLOATS * 4, 16) >>> 0;
const ip = e.blood_alloc(INPUT_FLOATS * 4, 16) >>> 0;
const gp = e.blood_alloc(GEO_FLOATS * 4, 16) >>> 0;
if (!sp || !ip || !gp) throw new Error('blood_alloc failed');
e.wl_geo_build(gp, GEO_FLOATS);
new Float32Array(e.memory.buffer, ip, INPUT_FLOATS).fill(0);
e.wl_reset(sp, STATE_FLOATS, 1.0);
for (let i = 0; i < steps; i++) e.wl_step(sp, STATE_FLOATS, ip, INPUT_FLOATS, STEP, gp, GEO_FLOATS);

const bits = new Uint32Array(e.memory.buffer, sp, STATE_FLOATS);
let h = 0xcbf29ce484222325n;
const P = 0x100000001b3n, M = (1n << 64n) - 1n;
for (let i = 0; i < STATE_FLOATS; i++) h = ((h ^ BigInt(bits[i])) * P) & M;
console.log(JSON.stringify({ steps, seed: 1, hash_dec: h.toString(), hash_hex: '0x' + h.toString(16) }));
