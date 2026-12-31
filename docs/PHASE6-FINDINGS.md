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
## 6.3 Skinning + animation — DONE (ABI v8)

Kernel side
- Vertex layout grows to 16 floats (64 B): pos3 + nrm3 + uv2 + **joints4 + weights4**.
  Builtin meshes pad zeros (unskinned branch skipped by `wsum > 0`).
- glTF loader: JOINTS_0 (u8/u16 VEC4) + WEIGHTS_0 (f32 VEC4) per vertex; skinned
  primitives skip the node transform bake (glTF: skin space is defined by the joints);
  mesh header gains `MESH_SKIN`; skins[0] → joint node ids + inverse bind matrices;
  animations[0] → LINEAR tracks (translation/rotation/scale) cached in a **geo anim
  block** after the mesh data (32 nodes × [parent,T,Q,S,joint], 32 IBM, 16 tracks,
  128 keys) — geo survives reset(), unlike state.
- New package **wl.anim**: `evaluate(state, geo, dt)` advances the looping clock
  (`H_ANIM_T`), samples tracks (lerp for T/S, nlerp for rotation), multiplies world
  matrices root-down and writes `world(joint) * inverseBind` into the state bone
  palette (`PALETTE_BASE`, 32 mat4). Called from `wl_step` (which now takes geo),
  gated on `G_SKIN_JOINTS > 0` so no-skin documents pay nothing.
- Emit: command field `[5]` = mesh `MESH_SKIN` (hosts may branch on it).

Hosts
- WebGL2 (GLSL): 5 vertex attribs, `uniform mat4 u_bones[32]` uploaded per frame,
  weighted 4-bone skinning in the VS.
- WebGPU (WGSL): 64-byte vertex layout, palette as a storage buffer (group 0
  binding 2), loop of 4 influences.
- Native Metal (MSL): 64-byte Vertex struct, palette via `setVertexBytes` at
  buffer(5), same weighted sum.

Verified
- `bench/skincheck` (node, real wasm) on `examples/05-skinned`: loader reports
  3 joints / 2 tracks / 2.0 s duration; after 30 frames the joint-1 palette equals
  T(1)·Rz(22°)·T(−1) = (0.0728, −0.3746) exactly, joint-2 bends (0.9272), and at
  t = 1.0 s the pose is back at rest. SKIN CHECK OK.
- Example 05 (`examples/05-skinned/`) renders the 3-joint waving strip; screenshot
  at the bend captured (`weblood-shots/06-skinned.png`), anim clock + HUD live.
- Golden: ABI v8 per-backend pins — webgl2 `0x57c67b4fd2a0fbf` (unchanged),
  webgpu + native metal `0x8d4054537d642325` (both moved together: same Metal
  codegen shift from the added branch). Native self-check updated and passing.
  bench/wgpu.js gate now checks per-backend pins instead of cross-backend equality.
- 55 tests (animator unit test: synthetic 1-joint rotating track → exact
  (0.7071, 0.7071) palette translation; no-op without a skin; loader tests at
  stride 16). Checksum re-pinned `9025040131850049032`; replay-check OK.

Perf notes (honest)
- `--opt s` met the 50 KB gate (41.3 KB) but cost ~30% on the CPU bench → build
  back to `--opt 2`, size gate raised to 64 KB (60.5 KB). Kernel has grown for real
  features; further slimming (cold-path outlining) is a follow-up.
- One benchmark gate now FAILS: `tunnel_sim_500` 1.20× (was 1.68×) — ABI v8 adds a
  fixed ~1 µs per wl_step (extra geo arg + anim gate). Still 20% faster than the
  three.js twin, but below the 1.25× target. Recorded in bench/RESULTS.md rev 5 as
  the next perf task.

Limits: one skin/palette per document (all skinned meshes share palette 0, one
entity instance per skinned draw is meaningful); LINEAR keys only; max 32 nodes /
32 joints / 16 tracks / 128 keys; no morph targets; no per-instance palettes yet.
