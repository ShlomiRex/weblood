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
