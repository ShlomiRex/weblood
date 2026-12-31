# Phase 6 — differentiators (in progress)

## 6.0 Tunnel spawner stagger — DONE

`spawn_obstacle` placed every obstacle at z = SPAWN_Z (46), so the 500-entity
budget spawned in two frames formed a single wall at one z (~250 contacts at the
crash step, flooding the event ring before it was gated). Now z = SPAWN_Z + idx *
SPAWN_GAP (gap 4.0) — a stream: one obstacle arrives every gap/speed seconds and
the difficulty ramps with speed. The three.js twin mirrors the rule (z: FAR + i*4).

Re-pinned: state checksum `14764265917262124552` (0xcce535a097d0d608), golden hash
`0x57c67b4fd2a0fbf`; suite rev 4 (bench/RESULTS.md) gate PASS — frame 11.1×/5.35×/3.54×,
sim 1.68×/1.71×/2.59×, emit 2.69×/2.78×, static 17.36×/6.04×/2.80×. The visible set
halved (far tail is frustum-culled), which improved emit/frame numbers.

## 6.1 Replay — DONE

A run is `(seed, [(keys, dt), ...])` — nothing else. Host API (both wl.js and
wl_wgpu.js): `startRecording()` (resets to the seed), `stopRecording()` →
`{abi, seed, frames, endHash}`, `startReplay(rec)`, `replaying`, `replayVerified()`,
`stopReplay()`, `stateHash()` (FNV-1a over the whole state region). In replay mode
`step()` feeds the recorded key mask + dt into the input region and ignores live input.

Checks
- `bench/replay-check.mjs` (Node, real wasm): scripted 420-frame run with lane
  changes and a mid-run restart → replay reproduces the same state hash
  (`0x25262b1eb5349cf6`); flipping one input frame in an alive window diverges
  (`0xa6902ef4e08019ef`). REPLAY OK.
- Example 02: press **V** to replay the last run as a ghost (input stream), HUD shows
  REPLAY and "verified ✓" when the final state hash matches the recording; then
  resumes live play. Verified in the browser: mode live→replay→live, replayOk=true.
- Trap: a flipped input on a dead frame (before restart) proves nothing — the sim
  ignores input while dead and restart clears state; pick an alive window for
  negative tests. A flip to the lane you are already in is also a no-op.

## 6.2 Native macOS Metal host — DONE

The SAME Blood kernel, compiled natively: `blood build wl.root.root --emit staticlib
--release --opt 2 -o native/build/libweblood.a --emit-header native/build/weblood.h`
gives `libweblood.a` (633 KB) with plain C signatures (`wl_step(float*, size_t,
const float*, size_t, float)` — native pointers, no wasm memory indirection).
`native/main.m` is a ~400-line Objective-C host: Cocoa window + CAMetalLayer,
MSL compiled at runtime (`newLibraryWithSource:`), same drawlist commands, same
regions (malloc'd), same ABI v7 constants (mirrored as #defines). The GPU side
mirrors the WebGPU host: actual MSL functions read vertex/instance/static/globals/
material buffers directly (`packed_float3` structs avoid vertex descriptors),
`texture2d` + sampler for the albedo; no per-command pipeline state — one pipeline.

Verified:
- `native/build/weblood_native --golden-only` → `GOLDEN native=0x57c67b4fd2a0fbf
  web-pin=0x57c67b4fd2a0fbf match=YES` — **triple-backend pixel parity**
  (WebGL2 == WebGPU == native Metal).
- Windowed run: plays the tunnel (arrows/A-D, R), title bar is the HUD
  (`dist 49 speed 12.9 visible 15 frame 315`), screenshot confirms the scene.
- Build: `./scripts/build-native.sh` (~442 KB host binary + 633 KB kernel lib).

Traps hit and fixed
- `-[NSViewBackingLayer setDevice:] unrecognized selector`: overriding `+layerClass`
  is not enough on a plain NSView — override `-makeBackingLayer` to return
  `[CAMetalLayer layer]` and set `wantsLayer = YES`.
- Metal's default depth compare is `Less`; the GL/WGSL hosts use `less-equal`.
  Without an explicit `MTLDepthStencilState` (LessEqual, write on) the golden
  hash differed (0x9458a6b45043607e); with it, the hash matched the web pin
  exactly. Small state mismatches show up as hash changes, which is why the
  golden self-check is in the binary.
- printf to a redirected file is block-buffered: the frame counter looked dead
  until `setbuf(stdout, NULL)`.
- `native/build/weblood_native` must run from the repo root path (or anywhere —
  it takes no assets) — the golden check needs no window.

Limits of the native host v1: fixed 900x600 window; no image decoding (white 1x1
albedo fallback — textures untested here); no gamepad/audio; one pass, one
pipeline; present is synchronous `waitUntilCompleted` (fine for a demo, not for
low-latency pacing).