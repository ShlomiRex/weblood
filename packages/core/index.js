// @weblood/core — public entry. Re-exports the host module (wl.js, synced from
// host/web/wl.js by scripts/pack-core.mjs) and the ABI constant table.
export * from './wl.js';
import { Weblood } from './wl.js';
export default Weblood;
