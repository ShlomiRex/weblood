# three.js → weblood migration guide

| three.js | weblood |
|---|---|
| `new THREE.WebGLRenderer()` | `const w = await Weblood.load(canvas, { wasmUrl })` (`@weblood/core`) |
| `MeshStandardMaterial` + maps | `w.setMaterial(m, { kind: 'standard', maps: { nrm, mr, ao, emis, env, bump, disp } })` |
| `BufferGeometry` primitives | `import * as G from 'wl_geo.js'` → `w.addGeometry(G.box(...), { color, kind })` |
| `loadGLTF` / `GLTFLoader` | `w.loadGltf(jsonUrl, binUrl)` / `w.loadGlb(url)` (KTX2 via `addTextureKTX2`) |
| `OrbitControls` | `w.createControls('orbit', canvas, { dist, yaw, pitch, enableDamping: true })` |
| `Raycaster` | `w.pick(px, py, { layers, near, far })` or `w.createRaycaster()` (meshes/instanced/lines/points/sprites) |
| `AnimationMixer` / `AnimationAction` | `w.createMixer()` → `clipAction(0|1).fadeIn()`, `crossFade()`, `setLoop('once'|'pingpong')`, `setReverse()` |
| `EffectComposer` + bloom | `w.setPostPasses([{ fragSrc, uniforms }])` + `w.renderChain(rt)`; `w.renderBloom(rt, { threshold, intensity, radius })` |
| `DirectionalLight/PointLight/SpotLight` | `w.setDirectionalLight`, `w.setLights({ points, spots, rects })`, `w.setLightProbe({ sky, ground })` |
| `SpotLight.castShadow`, PCFSoftShadowMap | `w.setShadows(true, { size: 1024, mode: 'pcfsoft', bias, normalBias, radius, autoUpdate })` |
| `WebGLRenderTarget` + readback | `w.addRenderTarget(w, h, { depthTexture, msaa, mrt })`, `w.renderTo(rt)`, `w.readRenderTarget(rt, x, y, w, h, att)` |
| `Sprite` | `w.addSprite({ pos, size, color, texture })` (camera-facing, pickable) |
| `SkinnedMesh` morph targets | glTF `targets` + `path: 'weights'` tracks parsed automatically; `w.setMorphWeights(mesh, [w])` |
| `renderer.compile(scene, camera)` | `w.compile()` |
| `renderer.info` | `w.info()` |
| `scene.fog = new FogExp2()` / tone mapping | `w.setFogExp2(density)`, `w.setToneMapping(true, exposure, 'aces'|'reinhard'|'cineon'|'agx'|'neutral'|'linear')` |
| `clippingPlanes` | `w.setClippingPlanes([{ normal, constant }])` (≤4 world planes) |
| `logarithmicDepthBuffer` | `w.setLogarithmicDepth(far)` |

Determinism: simulation runs in the zero-import Blood wasm kernel at a fixed 60 Hz step (`w.step(dt)`),
pinned by checksum `334276854849676808`; goldens live in `bench/goldens.tsv`.
