# Real three.js game challenge — run unmodified on weblood

Goal: take real three.js games, run their source **byte-identical** to upstream on weblood
(by intercepting the `three` module URL and serving a weblood-backed three-compat shim),
fix engine gaps until playable, and benchmark 1:1 vs three.js r160.

## Game 1 — Sunny Meadow (`games/sunny-meadow/`)

- Upstream: https://github.com/Johannett321/sunny-meadow @ `f254dd2b5d47a4663cb09cf3e910bb1f760feacd` (MIT)
- One `index.html` (~1,170 lines ES module), `import * as THREE from 'three'`, import map →
  `https://unpkg.com/three@0.160.0/build/three.module.js`.
- Unmodified check: `scripts/check-game-unmodified.sh` (sha256 `fceb0d2b149f97eddb121dbc194d0244b7c238797c6e58f6ea8dd03ca283e569`).
- Run mechanism: harness intercepts the unpkg URL (CDP Fetch.fulfillRequest) and returns
  `games/three-compat/three.module.js` (our shim on top of host/web/wl.js). Game bytes untouched.

### API surface the game touches (static inventory)

Renderer: `WebGLRenderer({antialias})` → `domElement`, `setSize`, `setPixelRatio`, `render`,
`toneMapping` (ACESFilmicToneMapping), `toneMappingExposure`, `shadowMap.enabled/type`
(PCFSoftShadowMap).
Scene graph: `Scene` (add/remove/background/fog), `Group`, `Mesh`, `Points`, `Object3D`
position/rotation/scale/lookAt/traverse/visible, `Clock` (getDelta/getElapsedTime),
`PerspectiveCamera` (fov/aspect/near/far, position, lookAt, updateProjectionMatrix).
Geometry: `BufferGeometry`, `BufferAttribute`, `Float32BufferAttribute`, and generators
`SphereGeometry`, `CylinderGeometry`, `ConeGeometry`, `TorusGeometry`, `PlaneGeometry`,
`CircleGeometry`, `OctahedronGeometry`, `DodecahedronGeometry`.
Materials: `MeshStandardMaterial` (color, emissive, roughness, flatShading, transparent, opacity,
side, vertexColors, metalness, emissiveIntensity, depthWrite), `MeshBasicMaterial`,
`PointsMaterial` (size, vertexColors, blending, transparent, depthWrite), `ShaderMaterial`
(vertexShader/fragmentShader/uniforms/transparent) — sparkle/trail effects.
Lights: `DirectionalLight` (castShadow, shadow.mapSize/camera/bias/radius), `HemisphereLight`.
Math: `Vector3`, `Color`, `MathUtils` (clamp/lerp/randFloat…), constants `DoubleSide`,
`BackSide`, `AdditiveBlending`.
Textures/assets: none (all procedural).

### First gap list expected (to confirm by running)

- compatibility shim itself (the challenge work): three API → weblood host (`setMaterial`,
  `spawn/setPos/setQuat/setScale`, `addGeometry`/`wl_geo`, `setSky/setShadows/setDirectionalLight`,
  `setToneMapping`, `setFogExp2`, `addTexture`…)
- scene-graph layer over flat kernel entities: parent/child transforms, `traverse`, `visible`,
  `scene.remove` (G20-rem item, now required)
- `Points` primitives + `PointsMaterial` (additive) — GL host has overlays; WGPU/GL parity TBD
- `ShaderMaterial` with custom vertex/fragment (GL host has `setMaterialShader`; needs
  attribute/uniform mapping)
- `MeshStandardMaterial` flags mapping (roughness/metalness/emissive/flatShading/side/opacity)
- shadows config mapping to `setShadows({mode:'pcfsoft', bias, radius})`
- fog (linear `Fog` vs our `FogExp2`)

### Benchmark protocol (1:1)

Same page, same browser churn: run upstream game with real three.js r160 (unpkg) vs with our
shim; measure (a) boot-to-first-frame time, (b) steady-state frame time via paired
order-balanced blocks with gl.finish()+1×1 readPixels drain, (c) RAM via `w.memBytes()` /
`threeGpuBytes` / heap proxy. Record honest numbers in bench/BENCHMARKS.md + this file.
