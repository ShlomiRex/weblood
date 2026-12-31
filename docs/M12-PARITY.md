# M12 — WebGPU + native Metal parity with own goldens

Status baseline (measured by grep audit of `host/web/wl_wgpu.js` and `native/main.m`):

| feature (WebGL2 host) | WebGL2 | WebGPU (WGSL) | Metal (native) |
|---|---|---|---|
| kernel wasm, 0 imports, ABI v15 | yes | yes | yes (staticlib) |
| 32-byte vertex (pos/nrm/uv), packed u16 indices | yes | yes | yes |
| instancing (drawlist, MAX_INST) | yes | yes | yes |
| fog | yes (colour+ambient shader) | yes (multiply fog) | yes (multiply fog) |
| material albedo / tint (u_matA) | yes | yes (matA) | yes (matA) |
| ambient + sun + point lights | yes | ambient+sun+points (P1) | ambient+sun+points (P1) |
| emissive / emissive map | yes | **no** | **no** |
| per-pixel FS lighting (4.3b) | yes | P3 (base, no normal map yet) | P3 (base, no normal map yet) |
| normal maps (derivative TBN) | yes | **no** | **no** |
| skinning (bones palette, GL only by design) | yes (GL) | no | no |
| animation blending (2 clips) | kernel-side | kernel-side | kernel-side |
| tone mapping + exposure | yes | P2 (ACES+gamma 2.2) | P2 (ACES+gamma 2.2) |
| shadows (depth pass) | yes | **no** | **no** |
| post pass + custom shader hook (setPostShader) | yes | **no** | **no** |
| lines/points overlays (addLines/addPoints) | yes | **no** | **no** |
| KTX2 (uncompressed) | yes | **no** | **no** |
| env lighting (setEnv) | yes | P6a | P6a |
| equirect env map (setEnvMap) | yes | **no** | **no** |
| morph targets | no | no | no |

Current goldens (`bench/goldens.tsv`):
- webgl2 `0xd6939835f4fba2af`
- webgpu `0x92cd3d0bb5ac71bd` (after P3 per-pixel lighting)
- metal  `0x92cd3d0bb5ac71bd` (identical to webgpu; native `--golden-only` → `match=YES`)

## Staged plan (each stage: WGSL + Metal implemented together, then re-pin both backends' own goldens in goldens.tsv)

- **P1 — base lighting**: ambient + sun (dir/colour) + ≤N point lights uniform block in both WGSL and Metal; reproduce the WebGL VS lighting formula (ambient + sun·N·L + point terms + emissive). Re-pin webgpu/metal goldens (webgl2 stays).
- **P2 — tone mapping + exposure** (u_tone, u_exposure), **emissive map**.
- **P3 — per-pixel FS lighting + normal maps** (derivative TBN parity with 4.3b), gated like u_nrmOn so the default golden stays.
- **P4 — shadows** (depth pass + shadow VP + PCF sample) in WGSL and Metal.
- **P5 — post pass + setPostShader hook**; overlays (lines/points) pass; KTX2 decode in the host (JS side; Metal via ImageIO/raw).
- **P6 — env lighting (setEnv) + equirect env map (setEnvMap)**; skinning parity (WGSL bone palette + Metal palette upload) or an explicit documented waiver.

Verification per stage: `./scripts/check-pins.sh` (blood test + kernel checksum + native rebuild/--golden-only + goldens.tsv dump), webgl2 golden unchanged, webgpu golden (in-browser `wl_wgpu` golden probe must equal the goldens.tsv webgpu pin), suite unchanged.


## Stage log

### P1 (partial) — ambient uniform in WGSL + Metal (DONE)
- WGSL: `Globals.amb: vec4<f32>` (struct 256 B), `lit = G.amb.rgb + sun*N.L + points`,
  globals buffer 240→256 B, `gf` Float32Array 60→64, `setAmbient(r,g,b)` (default [0,0,0]).
  Verified: WebGPU golden with ambient 0 = pin `0x57c67b4fd2a0fbf` (stable over 2 calls),
  setAmbient(0.3,0.3,0.3) -> `0xd7b14341e1d2b7a8`, back to 0 -> pin again (reversible).
- Metal: `Globals { float4x4 vp; float4 ld[11]; float4 amb; }`, ambient 0 copied at
  globals+240, setVertexBytes length 256, `lit = G.amb.rgb + ...`.
  Verified: rebuild native/build/weblood_native (470 032 B) `--golden-only` ->
  `GOLDEN native=0x57c67b4fd2a0fbf web-pin=0x57c67b4fd2a0fbf match=YES`.
  Both backend pins unchanged (ambient 0 keeps the dark scene).
Sun/point lights were already implemented in both backends (this closes the
ambient gap in P1). Next: P2 tone mapping + exposure, emissive map.


### P2 — tone mapping + exposure in WGSL + Metal (DONE; emissive map still open)
Same formula as the WebGL FS (u_tone/u_exposure): c *= exposure; c = ACES approx
(2.51c+0.03)/(2.43c+0.59)+0.14; c = pow(c, 1/2.2). Off by default (tone.x = 0).
- WGSL: Globals.tone vec4 (x on, y exposure), 272 B globals, gf 68; tone applied in
  the fragment shader -> bgl0 group-0 bindings raised to VERTEX|FRAGMENT (first
  attempt rendered black because group 0 was VERTEX-only and the FS read G.tone).
  host setToneMapping(on, exposure). Verified: off = pin 0x57c67b4fd2a0fbf,
  on(1.0) = 0xea088c8916398d98, on(2.0) = 0x30374cd1770d6813, off = pin (reversible).
- Metal: Globals.tone float4 at +256, globals 272 B, FS takes constant Globals &G
  [[buffer(0)]] (setFragmentBytes 272 at index 0), same formula.
  Verified native rebuild (470 096 B) --golden-only -> match=YES 0x57c67b4fd2a0fbf.
Next: P2 emissive map, then P3 (FS per-pixel lighting + normal maps).


### P3 (base) — per-pixel fragment lighting in WGSL + Metal (DONE; normal-map term open)
VS now only transforms (world pos / world normal / tint / fog); the FS computes
ambient + sun + point lights + sun spec from interpolated world position/normal
(same formula as the WebGL 4.3b FS base path, no normal-map sampling yet).
- WGSL: VOut carries wpos/wn/uv/tint/fog; FS reads G (bgl0 VERTEX|FRAGMENT) and M
  (bgl1 binding 0 raised to VERTEX|FRAGMENT — first run rendered black 0x9c735bed0a722325).
- Metal: same VOut; FS takes Globals [[buffer(0)]] + MatU [[buffer(1)]] (setFragmentBytes 32 at 1).
- Re-pinned: webgpu 0x92cd3d0bb5ac71bd, metal 0x92cd3d0bb5ac71bd — discoverably
  identical across both backends; native --golden-only match=YES. webgl2 unchanged.
Next: normal-map sampling (derivative TBN) in the FS for both backends; shadows; post; env; skinning.


### P6a — hemisphere env lighting in WGSL + Metal (DONE)
Globals gains `env` (top rgb + on flag) and `envBot` (rgb): 272 -> 304 B.
FS lighting: `lit = amb + env.w * mix(envBot.rgb, env.rgb, wn.y*0.5+0.5) + sun*N.L + points`.
WGSL host `setEnv(top, bottom)`; Metal defaults all zero (off).
Verified: WGSL golden off = pin 0x92cd3d0bb5ac71bd, setEnv([0.2,0.45,1],[0.9,0.5,0.2])
-> 0x59b63771605e5b13, off -> pin (reversible); native rebuild --golden-only match=YES
(0x92cd3d0bb5ac71bd). Both backend pins unchanged. Next: equirect env map in the
backends, normal maps, shadows, post/overlays, skinning.
