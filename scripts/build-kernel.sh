#!/bin/sh
# Builds the weblood kernel as one zero-import wasm cdylib and enforces Phase-0 gates:
#   - size < 200 KB (raised at ABI v4: std.json DOM links the glTF loader's
#     cold path; per-frame hot path unchanged. Follow-up: hand-rolled JSON
#     scanner to drop back toward ~30 KB — see docs/PHASE4-FINDINGS.md)
#   - zero host imports
#   - required exports present (wl_version, wl_root)
set -e
cd "$(dirname "$0")/.."
export PATH="$HOME/.local/blood:$PATH"
export BLOOD_WASM_LD="${BLOOD_WASM_LD:-$(find /opt/homebrew /usr/local -name wasm-ld 2>/dev/null | head -1)}"
[ -n "$BLOOD_WASM_LD" ] || { echo "ERROR: wasm-ld not found (brew install lld)"; exit 1; }
blood build wl.root.root --cdylib --target wasm32-unknown-unknown -o host/web/wl.wasm
SZ=$(wc -c < host/web/wl.wasm | tr -d ' ')
echo "kernel bytes: $SZ"
test "$SZ" -lt 204800 || { echo "BUDGET FAIL: kernel > 200KB ($SZ bytes)"; exit 1; }
node -e '
const fs = require("fs");
const m = new WebAssembly.Module(fs.readFileSync("host/web/wl.wasm"));
const im = WebAssembly.Module.imports(m);
if (im.length) { console.error("BUDGET FAIL: host imports present:", im); process.exit(1); }
const ex = WebAssembly.Module.exports(m).map(e => e.name);
for (const req of ["wl_version", "wl_root", "memory"]) {
  if (!ex.includes(req)) { console.error("MISSING EXPORT:", req, "have:", ex); process.exit(1); }
}
console.log("wasm gates ok: 0 imports, exports:", ex.join(", "));
'
