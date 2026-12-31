# AGENTS.md — conventions for anyone (human or agent) working in weblood

## What this project is

A Three.js-shaped game engine whose core is 100% Blood, compiled to zero-import wasm,
with a thin JS host. Docs: README.md (index) · docs/ARCHITECTURE.md · docs/ABI.md · docs/FEATURES.md ·
docs/GAPS.md · docs/GOAL.md. ABI: docs/ABI.md — changes require a version bump, never a silent reorder.

## Hard rules

1. **Kernel packages depend only on `std`.** No `ui`, no `http`, no host imports. Every
   kernel package must build for `wasm32-unknown-unknown` at all times. If you need the
   host, you design an ABI region, not an import.
2. **No allocation on hot paths.** Every post-init kernel hot path carries
   `@budget(max_heap_allocs: 0)` (the `pkg/gpu` pattern). Capacities are build-time
   constants; pools never grow.
3. **Determinism everywhere.** No wall-clock reads in the kernel (host supplies time via
   the `view` region), no RNG without a seed parameter, `@overflow(wrap)` only in helpers
   where wrap is the design (LCG). Same seed + same input ⇒ same state hash — and the
   checksum suite enforces it natively AND in wasm.
4. **Performance budgets are committed.** `bench/` fails CI if CPU ms/frame exceeds the
   budgets in ARCHITECTURE.md. Optimizing before measuring is banned; regressing after
   measuring is banned.
5. **Legacy shims are banned.** No compatibility layers for old ABI versions, no
   dual-path code. Bump the ABI version instead.

## Blood syntax traps (learned the hard way — read before writing any .blood)

- Pin the toolchain: Blood is pre-alpha; docs lag the release. Read the release's own
  `std.sig` and `share/skill/examples/` from the release tarball, not the dev branch.
- `let mut` for locals is REMOVED — `let` locals are mutable until borrowed.
- `mut` appears in fn params (`fn f(mut s: [f32])`) AND at the call site
  (`f(mut s, x)`) — never `s: mut`.
- Overflow traps by default: mark deliberate wrapping math `@overflow(wrap)`.
- `@export("name") pub fn` exports need `ffi: Ffi { symbols: [...] }` in the package
  manifest or the build refuses.
- Keep big arrays out of locals — the default wasm stack is 64 KB. Use fixed global-ish
  capacities in the state region or JS-provided scratch.
- Printing per-item is a performance bug: buffer output, write once.

## wasm/host lessons (from the PoC, don't relearn them)

- Build: `blood build <pkg>.<anchor> --cdylib --target wasm32-unknown-unknown`, with
  `BLOOD_WASM_LD` pointing at brew's wasm-ld.
- Slices cross the ABI as (ptr, len) i32 pairs — the JS side must pass both, every time.
- `WebAssembly.instantiateStreaming` fails on python http.server (bad MIME). Fetch
  arrayBuffer + instantiate.
- `goto_url` to the same URL doesn't reload a page; module functions aren't on `window`;
  readPixels after present reads a cleared buffer — sample in-frame. When debugging the
  browser, set `window.__x` markers from inside the module and read them from outside.
- macOS pauses presents for occluded windows — vendor "fps" from occluded windows is
  meaningless; measure CPU per frame.

## Workflow

- TDD: every kernel feature lands with `blood test` coverage written first.
- Every phase ends with a playable example; no merges without one.
- Commits: conventional prefixes (`feat:`, `fix:`, `bench:`, `docs:`), one task per commit.
