#!/usr/bin/env node
// Syncs the built kernel + host module into packages/core for `npm publish`,
// then sanity-checks that the wasm is zero-import and exports wl_version.
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const core = path.join(root, 'packages', 'core');

copyFileSync(path.join(root, 'host/web/wl.js'), path.join(core, 'wl.js'));
copyFileSync(path.join(root, 'host/web/wl.wasm'), path.join(core, 'wl.wasm'));
for (const f of ['wl_geo.js', 'wl_loaders.js', 'wl_anim.js', 'wl_pick.js', 'wl_controls.js']) {
  copyFileSync(path.join(root, 'host/web', f), path.join(core, f));
}

const pkg = JSON.parse(readFileSync(path.join(core, 'package.json'), 'utf8'));
const wasm = readFileSync(path.join(core, 'wl.wasm'));
const mod = new WebAssembly.Module(wasm);
if (WebAssembly.Module.imports(mod).length) throw new Error('kernel has host imports');
const inst = new WebAssembly.Instance(mod, {});
const abi = inst.exports.wl_version();
if (pkg.version.split('.')[1] !== String(abi)) {
  console.warn(`warn: package minor ${pkg.version} != ABI ${abi}`);
}
console.log(`pack-core: wl.js + wl.wasm (${wasm.length} bytes, ABI ${abi}) synced -> packages/core`);
