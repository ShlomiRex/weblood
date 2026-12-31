// weblood host shell — Phase 0: load the kernel wasm and print its ABI version.
// Pattern notes (learned in the PoC):
//  - fetch arrayBuffer + WebAssembly.instantiate (instantiateStreaming breaks on
//    python http.server's MIME for .wasm)
//  - always call __wasm_call_ctors() if exported before touching blood_alloc
//  - the kernel has zero imports; anything it needs, the host reads from memory
const res = await fetch('./wl.wasm?v=' + Date.now());
const { instance } = await WebAssembly.instantiate(await res.arrayBuffer());
const e = instance.exports;
if (e.__wasm_call_ctors) e.__wasm_call_ctors();
const abi = e.wl_version();
document.getElementById('out').textContent = `weblood ABI ${abi}`;
window.__weblood = { abi };
