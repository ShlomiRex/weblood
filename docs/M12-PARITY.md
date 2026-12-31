# M12 — WebGPU + native Metal parity with own goldens

Status baseline (measured by grep audit of `host/web/wl_wgpu.js` and `native/main.m`):

| feature (WebGL2 host) | WebGL2 | WebGPU (WGSL) | Metal (native) |
|---|---|---|---|
| kernel wasm, 0 imports, ABI v15 | yes | yes | yes (staticlib) |
| 32-byte vertex (pos/nrm/uv), packed u16 indices | yes | yes | yes |
| instancing (drawlist, MAX_INST) | yes | yes | yes |
| fog | yes (colour+ambient shader) | yes (multiply fog) | yes (multiply fog) |
| material albedo / tint (u_matA) | yes | yes (matA) | yes (matA) |
| ambient + sun + point lights | yes | **no** | **no** |
| emissive / emissive map | yes | **no** | **no** |
| normal maps (4.3b FS lighting, derivative TBN) | yes | **no** | **no** |
| skinning (bones palette, GL only by design) | yes (GL) | no | no |
| animation blending (2 clips) | kernel-side | kernel-side | kernel-side |
| tone mapping + exposure | yes | **no** | **no** |
| shadows (depth pass) | yes | **no** | **no** |
| post pass + custom shader hook (setPostShader) | yes | **no** | **no** |
| lines/points overlays (addLines/addPoints) | yes | **no** | **no** |
| KTX2 (uncompressed) | yes | **no** | **no** |
| env lighting (setEnv) + equirect env map (setEnvMap) | yes | **no** | **no** |
| morph targets | no | no | no |

Current goldens (`bench/goldens.tsv`):
- webgl2 `0xd6939835f4fba2af`
- webgpu `0x57c67b4fd2a0fbf`
- metal  `0x57c67b4fd2a0fbf` (native `--golden-only` → `match=YES`, verified)

## Staged plan (each stage: WGSL + Metal implemented together, then re-pin both backends' own goldens in goldens.tsv)

- **P1 — base lighting**: ambient + sun (dir/colour) + ≤N point lights uniform block in both WGSL and Metal; reproduce the WebGL VS lighting formula (ambient + sun·N·L + point terms + emissive). Re-pin webgpu/metal goldens (webgl2 stays).
- **P2 — tone mapping + exposure** (u_tone, u_exposure), **emissive map**.
- **P3 — per-pixel FS lighting + normal maps** (derivative TBN parity with 4.3b), gated like u_nrmOn so the default golden stays.
- **P4 — shadows** (depth pass + shadow VP + PCF sample) in WGSL and Metal.
- **P5 — post pass + setPostShader hook**; overlays (lines/points) pass; KTX2 decode in the host (JS side; Metal via ImageIO/raw).
- **P6 — env lighting (setEnv) + equirect env map (setEnvMap)**; skinning parity (WGSL bone palette + Metal palette upload) or an explicit documented waiver.

Verification per stage: `blood test`, checksum pin, webgl2 golden unchanged, webgpu golden (headless bench or `wl_wgpu` golden probe), `./native/build/weblood_native --golden-only` = match=YES, suite unchanged.
