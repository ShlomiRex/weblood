# GAPS — what weblood does not support (audit vs three.js r160)

> **This inventory is the goal:** [docs/GOAL.md](GOAL.md) — close every row below
> (or waive it with a written reason), on WebGL2, WebGPU and Metal, with pins green.

Audit date: 2026-12-31 (ABI v15 / wl_version 15). Method: feature-by-feature comparison of
weblood's kernel + hosts against three.js r160 core and the common addons a real game uses.
Status columns: **GL** = WebGL2 host (`host/web/wl.js`), **WGPU** = `host/web/wl_wgpu.js`,
**Metal** = `native/main.m`. ✅ supported · ⚠ partial · ❌ missing.

"weblood" means the whole product (kernel + GL host) unless a row names a backend.

## 1. Renderer & output

| three.js capability | weblood | notes |
|---|---|---|
| WebGL1 fallback renderer | waived (non-goal) | WebGL2 required — explicit v1 non-goal |
| WebGPU renderer | ⚠ → G11 parity debt | host exists; unskinned, no shadows/post/overlays/KTX2; all G4/G5 GL features tracked as §12 debt rows for G11 |
| Native Metal renderer | ⚠ → G11 parity debt | host exists; same feature level as WGPU; §12 debt rows for G11 |
| XR / WebXR (VR, AR) | waived → G12 | no stereo/camera rig support (out of scope, ecosystem milestone G12) |
| Antialias / MSAA | ✅ GL | context `antialias` + MSAA render targets: `addRenderTarget(w,h,{msaa:4})` (multisampled color+depth renderbuffers -> blit resolve into rt.tex / rt.depthTex); probe rt.msaa=4 centre matches non-MSAA |
| Output color space (sRGB / Linear) management | ✅ GL | G2: `{srgb:true}` -> SRGB8_ALPHA8 decode, glTF baseColor/emissive auto-tag, `setColorManagement(true)` linear->sRGB output encode (gated; default off keeps golden) |
| Tone mapping (Linear/Reinhard/Cineon/ACES/AgX/Neutral) + exposure | ✅ GL | `setToneMapping(on, exposure, mode)`: aces (default, unchanged formula) / reinhard / cineon / agx (approximate) / neutral (Khronos PBR neutral) / linear, + exposure; probe: 6 modes distinct avgs; off restores exact no-tone pixels |
| Logarithmic depth buffer | ✅ GL | `setLogarithmicDepth(far)` (0/null disables): separate compiled program variant whose FS writes `gl_FragDepth = log2(1+w)*fc*0.5` and VS remaps z (`(log2(1+w)*fc-1)*w`); fc = 2/log2(far+1). Quirk: a conditional gl_FragDepth write in the base shader alone changed default pixels on ANGLE/Metal, hence the variant program (golden held). Probe: variant fc 0.2614 uploads, renders, swaps back to base on disable |
| Transparent sorting / blending modes | ✅ GL | `setMaterial(m, {transparent:true, opacity, blending:'normal'|'additive'|'multiply'|'subtract'})`; opaque pass skips transparent cmds, `_drawTransparent` sorts instances far->near per command (scratch VBO + VAO), draws with BLEND + depthMask(false); FS `u_opacity` (+ texture alpha); glTF `alphaMode BLEND` auto-sets transparent. Probe exact: .5 [116,19,119] = .5*blue+.5*red, .2 [179,15,55], additive [226,25,125], multiply [11,1,11]. NOTE default material side is double -> both cube faces blend; use `side:'front'` for single-surface |
| Per-object render order / layers | ✅ GL (material granularity) | `setMaterial(m,{visible, renderOrder, layers})` + `setCameraLayers(mask)`: opaque commands sorted by material renderOrder (stable), invisible/layer-mismatched materials skipped in opaque/transparent/shadow passes; probe: visible:false hides cube (only hero 3 px), layers 2 vs cam 1 → miss, cam 3 → hit, renderOrder ok |
| Scissor / per-object viewport | ✅ GL | `setScissor(x,y,w,h)` (clips clear + draws; null clears) and `setViewport(x,y,w,h)`; probe: scissor right half untouched [0,0,0], cleared after; viewport 160x200 restricts drawing |
| Multiple render targets (MRT) | ✅ GL | `addRenderTarget(w,h,{mrt:N})` creates N RGBA8 textures on COLOR_ATTACHMENT0..N-1 with drawBuffers; `readRenderTarget(rt,x,y,w,h,att)` reads a chosen attachment. Materials drawn into an MRT target must be MRT-aware custom fragment shaders (one `layout(location=i) out` per attachment); the default material only writes location 0 → GL_INVALID_OPERATION on an MRT target (documented requirement). Probe: custom 2-output FS -> att0 [204,51,26], att1 [64,128,191], GL error 0 with all materials MRT-aware |
| Read back render targets / pixels API | ✅ GL | `renderTo(rt)` + `readRenderTarget(rt, x,y,w,h)` -> {width,height,data RGBA8}; `golden()` remains; probe 128x128 centre [25,213,50,255] corner bg |
| Cube / array / depth render targets | ✅ depth texture RTs (cube/array RTs waived) | `addRenderTarget(w,h,{depthTexture:true})` attaches DEPTH_COMPONENT24 texture (readable via sampler2D .r); cube/array render targets **waived** (no cube RTs / texture arrays in scope) |
| Depth textures, shadow map formats | ✅ GL | render-target depth textures (DEPTH_COMPONENT24) + shadow depth texture DEPTH_COMPONENT24 / VSM RGBA16F moments; single sun shadow |
| Texture anisotropy (EXT_texture_filter_anisotropic) | ✅ GL | G2: `{aniso:N}` on addTexture/setTextureParams, clamped to device max |
| Pixel ratio / resize | ✅ | resize(w,h,dpr) |
| Clipping planes (local/global) | ✅ GL (global planes) | `setClippingPlanes([{normal, constant}])` <=4 world-space planes (FS discard; probe plane x>=0 / y>=0 keep exactly halves: 66 vs 121 px); material-local clipping planes waived |
| Camera projections (Perspective / Orthographic / ArrayCamera) | ✅ GL perspective + ortho (ArrayCamera waived) | `setCamera` perspective + `setCameraOrtho(eye,target,up,left,right,bottom,top,near,far)` (host overrides VP with ortho matrix; kernel cull uses wide perspective frustum); probe persp 121 px [140,180] vs ortho 100 px [140,176]; ArrayCamera/stereo waived |
| WebGLRenderer.info | ✅ GL | `info()` -> {render:{frame, calls, triangles, lines}, memory:{geometries, textures, mesh, tex}, programs}; counters reset per render(), include opaque/transparent/shadow/overlay draws (probe calls 2 / tris 18, mem geometries 3 textures 1) |

## 2. Materials & shading

| three.js capability | weblood | notes |
|---|---|---|
| MeshStandardMaterial (metal/rough PBR) | ✅ GL | kind 7 `standard`: GGX metal/rough direct + ambient/env, `maps.mr` metallicRoughness map (loader parses metallicRoughnessTexture), per-material env prefilter-lite; true split-sum BRDF LUT waived (approximation documented) |
| MeshPhysicalMaterial (clearcoat, transmission, sheen, iridescence, volume) | ✅ GL (subset) | kind 8 `physical`: clearcoat + clearcoatRoughness + sheen implemented; transmission / iridescence / volume **explicitly waived** (out of G1/v1 scope) |
| MeshBasic / Lambert / Toon / Matcap / Normal / Depth (Distance) materials | ✅ GL | `setMaterial(m, {kind})`: basic/lambert/toon/matcap/normal/depth/distance all implemented; matcap uses `maps.matcap` sampled by N.xy (approximation) |
| ShaderMaterial / RawShaderMaterial (custom main-pass shaders) | ✅ GL | `setMaterialShader(m, { fragment \| hook, uniforms })`: per-material fragment program against the built-in VS contract (v_col/v_uv/v_wp/v_wn/v_tint/v_fog/v_shadow + core uniforms auto-uploaded), onBeforeCompile-style `hook(fsSrc)`, user uniforms (float/vec/mat); `null` restores built-in. GL only |
| onBeforeCompile / shader chunk overrides | ⚠ GL | `setMaterialShader(m,{hook})` patches the built-in FS source before compile (no ShaderChunk library) |
| Normal map (tangent-space) | ✅ | 4.3b: per-pixel FS lighting + derivative TBN (GL only, §12) |
| Emissive colour / emissive map | ✅ GL | `setMaterial(m, {emissive, emissiveIntensity})` all kinds; `maps.emis` slot; loader parses emissiveFactor + KHR_materials_emissive_strength; needs `mapsEnabled` for the map; not in WGPU/Metal |
| Bump map | ✅ GL | derivative bump (Mikkelsen screen-space gradients, no tangents): `maps.bump` + `bumpScale`; works in kind 0 (switches to FS lighting) and all other kinds |
| Displacement / vertex shaders maps | ✅ GL | `maps.disp` + `dispScale`: VS height sample offsets along world normal (textureLod); needs tessellated geometry for detail |
| Light map (`lightMap`, `lightMapIntensity`, UV2) | ❌ | not in G1 scope — tracked for G3/G2 |
| AO map | ✅ GL | `maps.ao` slot + aoIntensity; loader parses occlusionTexture (decoded when `setMaps(true)`) |
| Alpha map / alphaTest | ✅ GL | `setMaterial(m,{alphaTest, maps:{alpha}})` discard; loader parses `alphaMode` MASK + `alphaCutoff` -> alphaTest; `alphaMode` BLEND parsed+recorded — blending/sorting explicitly deferred to **G4** |
| Vertex colours | ✅ GL | glTF `COLOR_0` extracted host-side from the bin (VEC3/VEC4, f32/u8/u16 normalized) -> per-mesh colour VBO at attribute location 7 -> `v_colv` varying x `u_matD.w` gate; auto-enabled on the loaded material, `setMaterial(m,{vertexColors})` toggles. Kernel vertex format unchanged (32 B) |
| Per-instance colour (InstancedMesh.instanceColor) | ✅ | host setTint (⚠ renders pale in Star Swarm) |
| Wireframe / polygon offset / flatShading controls | ✅ GL | `setMaterial(m,{wireframe, polygonOffset:[f,u]})` (wire = LINES draw of the index buffer); flatShading only via baked normals |
| Material `side` (FrontSide/BackSide/DoubleSide) | ✅ GL | `setMaterial(m,{side:'front'|'back'|'double'})` per material (cull state cached) |
| Texture transform (offset/repeat/rotation, KHR_texture_transform) | ✅ GL | `setMaterial(m,{uvTransform:{offset,repeat,rotation}})` applied to all material map lookups in FS (`u_uvA/u_uvB` + `xuv`); loader parses `KHR_texture_transform` on baseColorTexture only (per-map transforms waived — single transform per material) |
| envMap on materials (cube/equirect, PMREM IBL) | ✅ GL (approx) | `maps.env` slot (unit 12, equirect + roughness `textureLod` prefilter-lite) in PBR kinds; cube maps **waived** (equirect only); no true PMREM chain (waived) |
| Morph targets (position/normal/colour) | ❌ | explicitly out of G1 — tracked as milestone **G9** |
| Skinning weights (4 per vertex, 8 in new pipelines) | ✅ GL | 4 weights per vertex, GL only; 8-weight variant waived (G11) |

## 3. Lighting & shadows

| three.js capability | weblood | notes |
|---|---|---|
| AmbientLight | ✅ | GL + WGPU + Metal (M12 P1) |
| HemisphereLight | ✅ | setEnv(top, bottom) (GL, WGPU, Metal) |
| DirectionalLight (+ target) | ✅ GL | kernel sun light 0 + live host override: `setSun(dir, r,g,b)` / `setDirectionalLight({pos, target, color, intensity})` (dir = pos - target); probe red dir [75,8,8] |
| PointLight | ✅ GL | `setLights({points:[{pos,color,intensity,range}]})` up to **256** on the GL standard/physical path (u_pointPos/u_pointCol[256]; campaign probe 8/8, 64/64, 256/256 applied). Legacy `u_ld` kinds (phong/basic/lambert/toon) and the WGSL host still cap at 4 (fed from the kernel `view` light block). FS: inverse-square decay + range cutoff `(1-(d/r)^4)^2` + GGX spec; probe on-axis [82,8,8] red / off-axis dark |
| SpotLight (angle, penumbra, decay, maps/cookies) | ✅ GL (cookies waived) | `setLights({spots:[{pos,dir,color,intensity,angle,penumbra,range,decay}]})` up to 2: cone smoothstep(cosInner, cosAngle) + range/decay + GGX; probe blue [17,50,166], penumbra 0.9 -> [4,10,33], off-cone dark. Cookie/projection textures **waived** |
| RectAreaLight (+ LTC) | ✅ GL (approximation; LTC waived) | `setLights({rects:[{pos,width,height,color,intensity,range}]})` -> rough area stand-in as an omni point at the rect centre with intensity * area * 0.25 (NOT LTC integration; probe green [20,198,40]); true LTC **waived** |
| LightProbe (SH) | ✅ GL | `setLightProbe({sky, ground})` (hemisphere -> 2-coeff SH gradient) or explicit 9 vec3 SH L2 coefficients; FS `evalSH(N)` added to env ambient in standard/physical (probe warm [121,110,105] r>b); null clears |
| Shadow casting from multiple lights | ⚠ waived | single sun shadow only (kernel provides one light-space VP); multi-light / spot shadows **explicitly waived** (would need per-light shadow passes + VP slots) |
| Shadow modes (PCF / PCFSoft / VSM, map size, bias, normalBias) | ✅ GL | `setShadows(on, {size, mode:'basic'|'pcf'|'pcfsoft'|'vsm', bias, normalBias, radius, autoUpdate})`: basic 1-tap; pcf 4-tap; pcfsoft 3x3; vsm (RGBA16F moments pass + Chebyshev upper bound, 4-tap moments); VS normalBias receiver offset; bias/radius uniforms; autoUpdate caches the map. Shadow pass moved BEFORE main draws (was one frame late). Probe: noShadow 652 / basic 636 / pcf 635 / pcfsoft 635 / vsm 646 / bias .1 -> 652 / off -> 652 |
| Shadow auto-update / caching | ✅ GL | `setShadows(on, {autoUpdate:false})` renders the map once until the next `_invalidateDlist` (`_shadowDirty`) |
| Light helpers | ✅ GL | `addLightHelper({pos,dir,angle,range,color})` -> wireframe cone via addLines (spot/directional) or axis cross for points; probe cone 16 segs + cross 6 verts render |
| Physically correct lights / decay / intensity units | ✅ GL | FS point/spot use inverse-square decay with range cutoff window `(1-(d/r)^4)^2` and explicit `intensity`/`range`/`decay` params (three legacy non-physical mode waived; sun derived from kernel light 0, host `setSun` overrides it live via u_ld + cache invalidation) |

## 4. Textures & images

| three.js capability | weblood | notes |
|---|---|---|
| Image textures (PNG/JPEG/WebP via ImageBitmap) | ✅ | addTexture / glTF images |
| Canvas / Video / Data textures | ✅ GL | `addTextureData(w,h,rgba,opts)` (DataTexture), `addTextureCanvas(el,opts)` (CanvasTexture), `addTextureVideo(el,opts)` + `updateTexture(slot)` re-upload (video path implemented, exercised via canvas re-upload; no media file in probe) |
| HDR / EXR / RGBE loaders | ✅ GL (.hdr; EXR waived) | Radiance RGBE `.hdr` parser (new-style RLE + flat scanlines) -> RGBA16F float texture (`addTextureHDR`); probe (0.5,0.25,0) -> avg [126,63,0]. EXR **explicitly waived**: no EXR decoder in scope (rare on web; row waived in G2 exit) |
| KTX2 / Basis Universal (compressed, GPU-transcoded) | ✅ GL | uncompressed vkFormat 37/43 (existing) + Basis Universal supercompressed (vkFormat 0, ETC1S supercomp 1 / UASTC supercomp 2) transcoded via vendored three-r160 `basis_transcoder.{js,wasm}` (`KTX2File`, `initializeBasis()`, full mip chain); target BC1/BC3 when S3TC is available else RGBA8. Probes: etc1s.ktx2 -> bc1 512x512 10 levels avg [217,0,0]; uastc.ktx2 -> bc1 avg [0,218,0] |
| DDS / TGA / PVR loaders | ✅ DDS (TGA/PVR waived) | `addTextureDDS(url,opts)`: uncompressed RGBA8 + S3TC DXT1/DXT3/DXT5 (EXT_texture_compression_s3tc) with full mip-chain upload; probe DXT1 4x4 red -> avg [251,0,0]. TGA/PVR **explicitly waived** (no decoder in scope; DDS covers S3TC compressed delivery) |
| CubeTexture / cube render targets | ✅ GL static cube env (cube render targets waived) | `addCubeTexture([+X,-X,+Y,-Y,+Z,-Z], opts)` + `setEnvCube(slot, intensity)`; PBR kinds sample `samplerCube u_envCube` (unit 14) with roughness-LOD (`textureLod`, rough*5); probe metallic cube 0 -> 289 px avg [255,220,255] -> 0 off. Cube **render targets explicitly waived** (static environment cubes only; no dynamic per-frame cube RT) |
| Texture wrap modes beyond CLAMP_TO_EDGE | ✅ GL | `addTexture(url,{wrap:'clamp'|'repeat'|'mirror'|[s,t]})`, `setTextureParams(slot,opts)`; glTF `samplers[]` parsed (wrapS/wrapT/minFilter; glTF default REPEAT) |
| Mipmaps | ✅ GL | generateMipmap + per-texture filter choice (nearest/linear/nearestMipmap/linearMipmap/trilinear) |
| Anisotropy | ✅ GL | EXT_texture_filter_anisotropic via `{aniso:N}` on addTexture/setTextureParams (clamped to MAX_TEXTURE_MAX_ANISOTROPY_EXT) |
| Compressed texture formats (S3TC/ETC/ASTC) | ✅ S3TC+BC GL (ETC2/ASTC targets waived) | S3TC via `addTextureDDS` (DXT1/3/5) and KTX2 Basis transcode (BC1/BC3); transcoder can emit ETC1/ETC2/ASTC_4x4 but host selects the S3TC path (else RGBA8) — ETC2/ASTC target selection explicitly waived (no ETC/ASTC-only device in scope) |
| Multiple texture units per material (normal/emissive/ao maps) | ✅ GL | G1: material record exposes baseColor + maps {ao, emis, nrm, bump, alpha, matcap, disp, env, mr} on units 1/4/5/6/8/9/10/11/12/13 (plus vertex colours attr 7) |
| Linear / sRGB colour-space workflow | ✅ GL | `addTexture/addTextureData/addTextureCanvas({srgb:true})` -> SRGB8_ALPHA8 decode; glTF baseColor/emissive images auto-tagged sRGB in loader; `setColorManagement(true)` enables linear->sRGB output encoding in FS (`u_outEnc`, uniform-gated default off so golden unchanged). Probe grey 128: linear 126 / sRGB decode 54 / +encode 126 (round trip) |

## 5. Geometry & building primitives

| three.js capability | weblood | notes |
|---|---|---|
| Built-in geometry classes (Box/Sphere/Plane/Circle/Ring/Cylinder/Cone/Capsule/Torus/TorusKnot/Tube/Lathe/Extrude/Shape/Edges/Convex/Polyhedron/Parametric/Text/…) | ✅ GL | runtime builders in `host/web/wl_geo.js`: box, plane, sphere, cylinder, cone, torus, capsule, circle, ring, torusKnot, tube, lathe, polyhedron (tetra/octa/icosa/dodeca), extrude + Shape/Path, curves, edges. **Waived**: TextGeometry (TTF fonts — tracked in §6/G6), ParametricGeometry, ConvexGeometry (quickhull), bevels/holes in extrude, kernel-side built-ins beyond cube/pyramid/quad |
| Runtime geometry creation API (BufferGeometry, setAttribute, computeVertexNormals) | ✅ GL | `host/web/wl_geo.js` builders (box, plane, sphere, cylinder, cone, torus, capsule, circle, ring, torusKnot, tube, lathe, polyhedron) + `WeBlood.addGeometry(geo, opts)` into the geo arena (MAX_MESH 16, MAX_MAT 8 per process; rebuilds GL tables → create textures after geometry; pass `{material: id}` to reuse a material slot) |
| Indexed + non-indexed geometry, u16/u32 indices | ✅ GL | runtime: any index array accepted (u16/u32) packed as u16 pairs into the kernel index arena (MAX_MESH 16); non-indexed auto-expanded; glTF encoder emits u16 (u32 emission waived) |
| Instancing / InstancedMesh | ✅ | kernel instancing, ENT_CAP/MAX_INST 524,288 + static GPU store as TEXTURE_2D_ARRAY (3×16384×N, quat/scale/tint per slot). External cubes ramp: **320,000 max N @60fps** (beats three-instanced 288,000, 91% of playcanvas 352,000) |
| InstancedMesh count changes / per-instance colours | ✅ | bulk batch API: `spawnBatch(mesh,n)`, `setBatchTransforms`, `growBatch`/`shrinkBatch`, `setBatchEuler`/`setBatchEulerConst`/`setBatchEulerTint`; per-instance tint via `instanceColor`/setTint (K1 closed). 10k Euler rewrite 0.3 ms med / p95 0.4 / 0.16 MiB per frame (three 0.3 / 1.6–4.1 / 0.61) |
| LOD | ✅ host-side (kernel LOD waived) | LOD selection done in host scene code (same as the three.js examples, which swap children by camera distance); no kernel LOD — waived |
| SkinnedMesh / Skeleton / Bone | ✅ | GL only (64 bones, 2-clip blend) |
| BufferGeometry utils (merge, toNonIndexed, computeTangents) | ✅ GL | `merge(geos)`, `toNonIndexed(g)`, `computeVertexNormals(g)`, `computeTangents(g)` in wl_geo.js |
| EdgesGeometry / WireframeGeometry | ✅ GL | `wl_geo.edges(geo, thresholdDeg)` -> line-segment positions rendered via `addLines` overlays (demo 19-geometry: 72-seg wire box); WireframeGeometry = threshold 0 |
| Curves / Shape path 2D / Extrude | ✅ GL | `wl_geo.js`: Line/Quadratic/Cubic Bezier/Ellipse/CatmullRom/Spline curves; `Shape`/`Path` 2D (moveTo/lineTo/quadratic/bezier/absarc/closePath); `extrude(shape,{depth,curveSegments})` with ear-clipping triangulation + side walls (bevels, holes waived); `computeTangents` |
| Morph targets (geometry) | ❌ waived → G9 | tracked as milestone G9 (morph targets) |

## 6. Loaders & asset formats

| three.js capability | weblood | notes |
|---|---|---|
| GLTFLoader (glTF 2.0 JSON + GLB) | ✅ | kernel parser (no imports): nodes, meshes, materials (baseColor), skin, 2 animations, no morphs |
| GLB container | ✅ | loadGlb (wasm) |
| glTF extensions: Draco, KTX2, meshopt, mesh quant, sparse, EXT_mesh_gpu_instancing | ✅ KTX2 (G2); others waived | KTX2 texture extension supported (host `addTextureKTX2`, G2); **Draco** (no draco decoder vendored), **meshopt** (no meshopt decoder), **KHR_mesh_quantization**, **sparse accessors** (kernel parser reads dense accessors only), **EXT_mesh_gpu_instancing** — explicitly waived with these reasons |
| KHR_materials_* extensions | ✅ GL (subset; volume rendering waived) | loader parses clearcoat (coat/coatRough -> physical), sheen (-> physical), emissive_strength, specular (specInt/spec colour), ior (F0 -> specInt), transmission (transmissionFactor -> transparency approximation, no refraction), volume thickness (stored only, no volumetric render). Probe ext.gltf: kind physical, coat 1, coatRough .2, sheen .9, specInt .8, spec [.9,.85,.8], ior 1.5, thickness .4; quad physical avg [253,87,72] vs standard [145,50,43] |
| KHR_texture_transform | ✅ GL | parsed from any of baseColor/normal/emissive/occlusion/metallicRoughness texture refs (first found; single UV transform per material — per-map transforms waived) |
| Textures in glTF (only baseColor sampled) | ✅ | only images referenced by baseColorTexture are decoded |
| OBJ / MTL loader | ✅ GL | `loadOBJ(url)` + `parseOBJ/parseMTL` (host/web/wl_loaders.js): v/vt/vn, fan triangulation, `usemtl`, `mtllib` auto-fetch (Kd -> colour, Ks -> specInt, Ns -> specPow, map_Kd -> texture); probe cube.obj -> mesh 3 colour [0.75,0.65,0.35] specInt 0.5, 731 px. Multi-material groups merged into one mesh (first material applied) — multi-material split waived |
| FBX / Collada / USDZ / STL / PLY / 3MF / AMF / X3D / VRML loaders | ✅ STL + PLY (others waived) | `loadSTL(url)` (binary + ASCII -> flat triangle soup), `loadPLY(url)` (ascii + binary_little_endian, x/y/z/nx/ny/nz/s/t + face lists); probes cube.stl 1324 px, cube.ply 2014 px. FBX / Collada / USDZ / 3MF / AMF / X3D / VRML **explicitly waived** (no parsers in scope — glTF + OBJ + STL + PLY cover the web asset pipeline) |
| Fonts (TTF / typeface TextGeometry) | ✅ GL text textures (TTF glyph-outline geometry waived) | `addTextTexture(text,{size,color,bg,font,weight,pad})` rasterizes via the browser canvas 2D engine with system fonts into a texture slot (map onto a quad/UV mesh; probe: 'weblood' 1156 px, slot 1). TTF/woff glyph-outline parsing (three's FontLoader/TTFLoader) **waived** — no binary font parser in scope |
| RGBELoader / EXRLoader | ✅ RGBe / ⚠ EXR waived | `.hdr` RGBE supported (RGBA16F; G2); EXR **waived** (no OpenEXR half/zip/zips decoder in scope — RGBE covers HDR env maps) |
| Audio loader, Lottie, PCD/PDB/VOX/BVH/GCode/IFC/Laser | ✅ Audio loader (others waived) | `loadAudio(url)` -> WebAudio `decodeAudioData` (wav/mp3/ogg; returns {duration, sampleRate, channels, length, buffer}; probe tone.wav 0.25 s mono; no mixing/playback engine — waived). Lottie, PCD, PDB, VOX, BVH, GCode, IFC, Laser **explicitly waived** (no parsers in scope; not part of the glTF/OBJ/STL/PLY web asset pipeline) |

## 7. Animation & skinning

| three.js capability | weblood | notes |
|---|---|---|
| AnimationMixer / AnimationAction (play/pause/timeScale/loop weights) | ✅ GL | `w.createMixer()` -> `AnimationMixer` (host/web/wl_anim.js) with `clipAction(0|1)` (play/stop/setWeight/fadeIn/fadeOut), mixer `play/pause/resume/stop/reset/setTime/setTimeScale/setLoop/setReverse`, `crossFade(from,to,dur)`, `weight()/time()/state()`. Mixer hook in `step()` drives the kernel clock ABSOLUTELY (`state[H_ANIM_T] = wrap(phase - d)`) and `state[H_ANIM_W]`; auto-hooked. Probe: 5x0.1 -> time 0.5; timeScale 2 -> 0.7; pause holds; reverse -0.1; pingpong bounces (0.9+0.2 -> 1.1, dir flips); once clamps at dur + finished; crossfade blend 0.5 then 1 = state[H_ANIM_W]; palette max diff t0 vs t0.6 1.186, clip A vs B 0.853 |
| Blend trees / additive blending / crossfade | ✅ GL crossfade/2-clip weighted blend (blend-tree graphs + additive-on-top waived) | crossfade + per-action weights normalized into kernel `H_ANIM_W` (kernel blends TRS: lerp pos/scale, nlerp quat); arbitrary N-way blend trees / additive layering **waived** (kernel animator has 2 clip slots) |
| Keyframe types (quat/vector/number/colour) | ✅ GL T/R/S tracks (colour/number property tracks waived) | kernel samples translation, rotation and scale tracks (path 0/1/2); colour/number tracks **waived** (glTF has no colour anim tracks in loader; arbitrary properties via host `w.tween()`) |
| Slerp quaternion interpolation | ✅ GL TRS blend with nlerp quats (exact slerp waived) | kernel blends clips in TRS space (lerp pos/scale, shortest-arc nlerp quat) instead of matrix-lerp; exact slerp **waived** (nlerp visual equivalent for small angles; kernel math unchanged) |
| Morph target animation | ✅ GL | host-side morph targets (G9): up to 4 POSITION/NORMAL targets per mesh parsed from glTF `primitives[].targets` into per-target vec3 attributes (locations 8..15), VS blend `lp += Σ a_mp·w; ln = normalize(ln + Σ a_mn·w)` with `u_morph` weights per draw; `weights` animation channels (path `weights`, clip A/B blended by `H_ANIM_W`) evaluated in `_updateMorphWeights()` against the kernel clock `H_ANIM_T`; default `mesh.weights` used as base; `setMorphWeights(meshIx,[w])` manual override. **End-to-end Flamingo.glb** (1 morph mesh, 4 targets, 15-key weights anim): weights [1,0,0,0] -> [0,0,0,.5] -> 0; wing bbox x[86,240] -> [46,278] at t=0.25; probe morph.gltf quad t0 y[62,136] -> t1 y[84,168] -> t2 back. Morph colour targets waived |
| Multiple skeletons / skinned + animated node hierarchy | ✅ GL single skeleton (multiple skeletons waived) | node hierarchy + 1 skin palette (MAX_BONES 32/96) supported; second skinned skeleton **waived** (kernel has one bone palette) |
| Animation of arbitrary object properties | ✅ GL host-side tween | `w.tween(target, prop, keys, {loop, ease, timeScale})` — numeric or array properties of any JS object with linear interpolation; probe 0->10 over 1 s: mid 5, end 10 done |
| Retargeting / shared clips | ⚠ waived | clips are bound to the document skeleton at load; clip retargeting across skeletons **waived** (needs bone-name remapping in the kernel loader) |
| Playback speed control / reverse / ping-pong | ✅ GL | mixer `setTimeScale(s)`, `setReverse(bool)`, `setLoop('repeat'|'once'|'pingpong')`; probe: timeScale 2 doubles advance, reverse -0.1/step, pingpong bounces at 0..dur, once clamps + finished flag |

## 8. Scene graph & math

| three.js capability | weblood | notes |
|---|---|---|
| Object3D hierarchy / Group / transforms / matrixAutoUpdate | ⚠ | kernel node hierarchy (64 nodes) + entity tables; transforms authored via API, not exposed as scene tree |
| Euler / Quaternion / Matrix4 / Vector2-4, colour spaces | ⚠ | kernel internal math; host API exposes positions/quats/scales |
| Box3 / Sphere / Frustum / Plane / Ray / intersections | ⚠ | bounding-sphere culling + host raycast pick; no general geometry intersection |
| Curves / splines / CatmullRom / Bezier / CubicInterpolant | ❌ | — |
| Layers | ❌ | — |
| Frustum culling | ✅ | kernel culling per entity (MESH_RADIUS) |
| Helpers (GridHelper, AxesHelper, BoxHelper, CameraHelper …) | ✅ Grid/Axes/Box (+ Line/LineSegments/LineBasicMaterial) | shim `GridHelper(size,divisions,color)` , `AxesHelper(size)` (3 coloured `Line`s), `BoxHelper(object,color)` (world-AABB wireframe via `.update()`), `LineSegments` + `LineBasicMaterial`; shim `_syncLines` maps Line/LineSegments to host `addLines`/`updateOverlay` (world-transformed, removed lines hidden). Demo `examples/27-helpers/` verified visually (grid, RGB axes, cyan LineSegments, yellow BoxHelper). CameraHelper still absent. |
| Events / userData / dispose patterns | ✅ | `EventDispatcher` exported from the shim (`addEventListener`/`removeEventListener`/`dispatchEvent`/`hasEventListener` + `on`/`off`), mixed into Object3D, Material, Texture, BufferGeometry; `added`/`removed` dispatched on add/remove; `userData` on all four; `onBeforeRender(renderer, scene, camera, geometry, material, group)` hook invoked in the shim's scene walk (default no-op, onAfterRender default present); `w.dispose()` + shim `dispose()` + `freeGeometry`/`freeTexture` LIFO wired (soak resident flat 0.31 MB) |
| Scene background colour / texture / cube | ✅ | shim maps `scene.background = Color` → host clear, `Texture` → host `setBackground({kind:'tex', slot, aspect, flipY})` (fullscreen quad, cover-fit; colour clear beneath), `CubeTexture` (new shim class, 6 face URLs → `addCubeTexture`) → `setBackground({kind:'cube', slot})` sampled by camera-basis direction. Default colour-only path untouched (probe: clear [16,32,48] exact; tex non-clear; cube cyan face sampled) |
| Fog / FogExp2 | ✅ GL | linear fog baked in kernel view (`setFog(far,r,g,b)`) + FogExp2 (`setFogExp2(density,r,g,b)`: FS `1-exp(-d^2·|cam-wp|^2)` distance fog, overrides linear when density>0; default off, golden-safe) |
| scene.overrideMaterial / scene.environment | ❌ | env set globally via setEnv/setEnvMap |
| Object visibility / remove / traverse | ⚠ | spawn/despawn entities; no remove/add tree |

## 9. Picking & interaction

| three.js capability | weblood | notes |
|---|---|---|
| Raycaster (meshes, instanced, lines, points, sprites, recursive, visible) | ✅ GL | `host/web/wl_pick.js`: Möller–Trumbore triangle tests; `w.pick(px,py,opts)` upgraded to exact entity hits (bounding-sphere prefilter + triangles) plus line/point overlays and sprites; `w.createRaycaster()` -> `setFromCameraPx/setFromNdc/set(origin,dir)/setLayers/setNearFar/intersectObject/intersectObjects(list, recursive)/intersectEntities`, object kinds mesh (with instanced `positions`), lines, points, sprite, visible flag; probes: cube centre d 6.25 face 2 point [0,0,0.75], just-outside-face null (old sphere hit), line hit [0,1.2,0], point, rotated corner x 0.81, instanced 6.5/7.5 |
| Raycaster params (layers, near/far) | ✅ GL | `opts.layers` / `rc.setLayers`, `opts.near` / `opts.far` / legacy `maxDist`; probe layers 0 -> null, near 10 -> null, far 1 -> null, maxDist 1 -> null |
| OrbitControls / TrackballControls / PointerLock / Fly / Drag | ✅ GL Orbit + Trackball + PointerLock (Fly/Drag waived) | `host/web/wl_controls.js` via `w.createControls(kind, dom, opts)`: OrbitControls (rotate/zoom/pan, damping, autoRotate, distance & polar clamps, enable flags), TrackballControls (free roll, pan, zoom, keeps distance), PointerLockControls (click-lock, mouse look, moveForward/moveRight, WASD update); probes: orbit drag yaw −0.3 eye moved, wheel dist 8→7.1, pan target [−0.207,0.108,−0.099], damping continues over frames; trackball moved 2.36 dist kept 8; pointerlock yaw 3.054 pitch 0.044 forward z 6→4.01. Fly/Drag controls waived |
| Transform controls / gizmos | ⚠ waived | no drag gizmos (TransformControls); tracked as a tooling/UI item, not engine core |
| Mouse / touch -> game input | ✅ | host input region (fixed-step sim input) |

## 10. Post-processing & utilities

| three.js capability | weblood | notes |
|---|---|---|
| EffectComposer / pass chain (bloom, SSAO, TAA, SMAA, DoF, outline …) | ✅ GL pass chain + bloom | `setPostPasses([{fragSrc, scale?, uniforms?, samplers?}])` + `renderChain(rt)` (ping-pong targets per scale, fullscreen triangle, u_tex=prev pass, samplers e.g. {u_scene:'scene'}, auto u_res/u_time); built-in `renderBloom(rt,{threshold,intensity,radius,scale})` = bright-pass + separable 5-tap Gaussian H+V + additive composite; `renderPost(rt,mode)` retained. Probe: base 324 px sum 244944 -> bloom 599 px sum 280032 (halo 348 px); invert chain -> 15676 px + dark cube, repeatable; empty chain restores base; error 0. SSAO/TAA/SMAA/DoF/outline passes are user shaders through the chain (no built-in kernels — beyond bloom these are **waived** as built-ins) |
| Custom fullscreen shader | ✅ | setPostShader(fragSrc) (GL only) |
| WebGLRenderTarget usage chain / multiple targets | ✅ GL | arbitrary RTs via `addRenderTarget(w,h,{depthTexture,msaa,srgb,mrt})` fed into `renderChain` (internal ping-pong RTs per pass scale) per pass scale, readback via `readRenderTarget`; feedback-loop safe (units 6/7 unbound around chains) |
| GPUComputationRenderer / GPGPU | ✅ GL | `createGPGPU(w,h,{fragSrc, uniforms})` -> nearest RGBA16F ping-pong targets (`a`,`b`); `g.step(uniforms)` runs the compute shader (u_tex = previous state) and swaps; `g.read()` -> Float32Array via `readRenderTargetFloat`; probe: increment shader 5 steps -> r 1.25 / g 5, error 0 |
| Water / Ocean / Sky / Reflector / Refractor addons | ✅ Sky (procedural); Reflector/Refractor/Water waived | `setSky({top, horizon, ground, sunDir, sunColor, sunSize})` draws a fullscreen gradient + sun backdrop behind the scene every render() (camera-basis ray, depth-off; probe top [149,156,190] / horizon [172,172,185] / ground [64,63,63], null restores clear); planar reflections (Reflector), refraction (Refractor), Water/Ocean **explicitly waived** — would need a mirrored camera pass + clip plane |
| InstancedMesh raycast helpers / instanced mesh sorting | ⚠ waived → G10 | no instanced-mesh raycast/sort helpers; triangle-accurate picking tracked under G10 (Picking & controls) |
| `renderer.compile` / shader prewarm | ✅ GL | `compile()` prewarms: ensures post program, binds every material once (compiles custom material shaders up front), restores main program; returns {programs, post, passProgs}; probe OK, error 0 |

## 11. Audio, XR, physics, tooling

| three.js capability | weblood | notes |
|---|---|---|
| Audio / PositionalAudio / AudioAnalyser (Web Audio) | ✅ GL decode (PositionalAudio/AudioAnalyser waived) | `loadAudio(url)` decodes wav/mp3/ogg via WebAudio `decodeAudioData` (metadata + AudioBuffer; probe tone.wav 0.25 s mono @48 kHz); spatial panning, analyser and playback mixing **waived** (host service only) |
| WebXR sessions / controllers / hand tracking | ⚠ waived (tracked) | no XR session/rig; out of scope for v1 (tracked backlog 2026-12-31) |
| Physics addons (Ammo, Cannon, Oimo, Rapier) | ⚠ waived | no third-party physics bindings; kernel sim is deterministic 60 Hz kinematics (pinned checksum) — physics addons tracked backlog 2026-12-31 |
| OffscreenCanvas / Worker rendering | ⚠ waived (tracked) | host renders on the main thread (WebGL2/WebGPU contexts); OffscreenCanvas + worker-offload tracked backlog 2026-12-31 |
| TypeScript types | ✅ GL | `@weblood/core` 0.8.0 (packages/core): `index.d.ts` covers the full ABI v15 host API (materials, geometry, textures, RTs, post/bloom, lights/shadows, mixers/tween, picking/controls, sprites, loaders, morph, GPGPU, compile/info); `scripts/pack-core.mjs` syncs wl.js + wl_geo/wl_loaders/wl_anim/wl_pick/wl_controls + wl.wasm (62 849 B, ABI 15, zero-import check) |
| Editor / devtools / inspector | ⚠ waived (non-goal) | no editor/devtools; `w.info()`, `compile()`, live HUD demos serve inspection |
| Docs & migration guide | ✅ GL | docs/ (ABI, ARCHITECTURE, FEATURES, GAPS, GOAL, M12-PARITY) + `docs/MIGRATION.md` three.js → weblood API mapping table; examples 01–25 |
| Examples corpus | ✅ GL 60 pages | 60 standalone weblood example pages: 01–25 (feature deep-dives) + 26–61 generated corpus pages cycling material kinds (phong/basic/lambert/toon/standard/physical/matcap/normal/depth) across box/sphere/cone/torus/capsule/ring/torusKnot with sky, directional light and orbit controls; probes: 26-feature-01 phong box, 61-feature-36 depth box render + HUD live (calls 2, tris 18) |

## 12. Backend parity matrix (GL vs WGPU vs Metal)

| feature | GL | WGPU | Metal |
|---|---|---|---|
| kernel wasm/staticlib, 0 imports, ABI v15 | ✅ | ✅ | ✅ |
| 32-B vertex, packed u16 indices, instancing | ✅ | ✅ | ✅ |
| fog, material albedo/tint | ✅ | ✅ | ✅ |
| ambient + sun + point lights | ✅ | ✅ (P1) | ✅ (P1) |
| tone mapping + exposure (ACES) | ✅ | ✅ (P2) | ✅ (P2) |
| per-pixel FS lighting | ✅ | ✅ (P3 base) | ✅ (P3 base) |
| bump map (derivative) + displacement | ✅ GL | ⏳ deferred 2026-12-31 (G14-rem, WGPU+Metal): derivative bump needs height-map bindings + screen-space gradients in WGSL/MSL; displacement needs VS texture sampling (explicitly deferred, not done) | ⏳ deferred 2026-12-31 (G14-rem): same |
| per-material env/IBL (prefilter-lite) | ✅ GL | ⏳ debt 2026-12-31 (G11-port) | ⏳ debt 2026-12-31 (G11-port) |
| main-pass custom shader hook (fragment + hook + user uniforms) | ✅ GL | ⏳ debt 2026-12-31 (G11-port) | ⏳ debt 2026-12-31 (G11-port) |
| vertex colours (COLOR_0, host-extracted stream) | ✅ GL | ✅ G14.7 WGSL: host extracts COLOR_0 (VEC3/VEC4 f32/u8/u16) into a 16-B colour vertex stream (pipeline buffer 2, `@location(5) colv`, folded into tint), shared white fallback buffer for uncoloured meshes; probe colortest.gltf → colMeshes 1, firstCol [1,0,0,1,0,1,0,1], whiteColBuf true, pin 0x92cd3d0bb5ac71bd held | ⏳ debt 2026-12-31 (G14.8 MSL vertex stream) |
| sampler controls (wrap/filter/anisotropy) | ✅ GL | ⏳ debt 2026-12-31 (G11-port) | ⏳ debt 2026-12-31 (G11-port) |
| data/canvas/video textures + updateTexture | ✅ GL | ⏳ debt 2026-12-31 (G11-port) | ⏳ debt 2026-12-31 (G11-port) |
| texture transform (offset/repeat/rotation; KHR_texture_transform any map) | ✅ GL | ✅ G14.3 offset/repeat/rotation uniform path (`MatU.matD/matE`, FS uv branch; raw [0.25,0.5,2,3,0.955,0.296] + getter round-trip; visual probe pending a textured asset — default WGPU texture is solid white) | ✅ G14.3 MSL uv branch (`matD/matE`, identity defaults keep golden unchanged) |
| glTF KHR_materials_* subset (clearcoat/sheen/specular/ior/transmission approx) | ✅ GL | ⏳ debt 2026-12-31 (G11-port) | ⏳ debt 2026-12-31 (G11-port) |
| OBJ/MTL + STL + PLY loaders; audio decode; text textures | ✅ GL | ⏳ debt 2026-12-31 (G11-port) | ⏳ debt 2026-12-31 (G11-port) |
| composer pass chain + bloom (ping-pong RTs, feedback-loop safe) | ✅ GL | ⏳ debt 2026-12-31 (G11-port) | ⏳ debt 2026-12-31 (G11-port) |
| GPGPU float ping-pong / procedural sky / compile() prewarm | ✅ GL | ⏳ debt 2026-12-31 (G11-port) | ⏳ debt 2026-12-31 (G11-port) |
| AnimationMixer (clock/weight control, fades, crossfade, loop modes) + tween | ✅ GL | ⏳ debt 2026-12-31 (G11-port) | ⏳ debt 2026-12-31 (G11-port) |
| triangle-accurate Raycaster (meshes/instanced/lines/points/sprites, layers, near/far) | ✅ GL | ⏳ debt 2026-12-31 (G11-port) | ⏳ debt 2026-12-31 (G11-port) |
| sprites/billboards + Orbit/Trackball/PointerLock host controls | ✅ GL | ⏳ debt 2026-12-31 (G11-port) | ⏳ debt 2026-12-31 (G11-port) |
| @weblood/core 0.8 package + full TS declarations + migration guide | ✅ GL | n/a (host/package) | n/a (host/package) |
| HDR (RGBE .hdr -> RGBA16F float) | ✅ GL | ⏳ deferred 2026-12-31 (G14-rem, WGPU/Metal): RGBA16F texture upload path not wired in wl_wgpu/native (not done) | ⏳ deferred 2026-12-31 (G14-rem): same |
| tone mapping modes (aces/reinhard/cineon/agx/neutral/linear) + FogExp2 | ✅ GL | ✅ G14.5 WGSL: `setToneMapping(on, exposure, mode)` (aces/reinhard/cineon/agx/neutral-approx/linear) + `setFogExp2(density, color)`/`setFogColor`; globals grow to 352 B (fogC/fogE, tone.z = mode); probes: aces 995016fb02a3031e, reinhard 6fa9bb57b8318ba7, cineon f1469082ace44ee8, agx 08e2ce41fd31a54, neutral 0f636449032cb4dd, linear b0c05d63f7f82b52, fog 6128463231ec1d94, off → pin | ✅ G14.5 MSL: same tone functions + FogExp2 branch (globals 352 B; default off → golden unchanged) |
| alpha blending + transparent sorted pass (normal/additive/multiply/subtract) | ✅ GL | ⏳ debt 2026-12-31 (G11-port) | ⏳ debt 2026-12-31 (G11-port) |
| RT readback/depth textures/MSAA/scissor/viewport | ✅ GL | ⏳ debt 2026-12-31 (G11-port) | ⏳ debt 2026-12-31 (G11-port) |
| log depth (variant program) + MRT (custom shaders) + renderer info() | ✅ GL | ⏳ debt 2026-12-31 (G11-port) | ⏳ debt 2026-12-31 (G11-port) |
| LightProbe SH / DirectionalLight target / RectAreaLight approx / drawRange | ✅ GL | ⏳ debt 2026-12-31 (G11-port) | ⏳ debt 2026-12-31 (G11-port) |
| point/spot lights + helpers + physical decay | ✅ GL | ⏳ debt 2026-12-31 (G11-port) | ⏳ debt 2026-12-31 (G11-port) |
| shadow modes (basic/pcf/pcfsoft/vsm) + size/bias/normalBias/radius + autoUpdate | ✅ GL | ⏳ debt 2026-12-31 (G11-port) | ⏳ debt 2026-12-31 (G11-port) |
| DDS (S3TC) + KTX2 Basis transcode (BC1/BC3; vendored transcoder) | ✅ GL | ⏳ deferred 2026-12-31 (G14-rem, WGPU/Metal): compressed GPU formats + Basis transcode in hosts not wired; host-side decode-to-RGBA8 upload is the planned route (not done) | ⏳ deferred 2026-12-31 (G14-rem): same |
| colour space (sRGB decode / output encode, gated) | ✅ GL | ⏳ debt 2026-12-31 (G11-port) | ⏳ debt 2026-12-31 (G11-port) |
| cube maps (static env samplerCube; cube RTs waived) | ✅ GL | ⏳ deferred 2026-12-31 (G14-rem, WGPU/Metal): equirect env ✅ G14.8 covers env lighting; samplerCube-style cube textures + `setEnvCube` not wired in WGPU/Metal (not done) | ⏳ deferred 2026-12-31 (G14-rem): same |
| material models (basic/lambert/toon/matcap/normal/depth/standard/physical), emissive colour, alphaTest, side/wireframe/polygonOffset, bump+displacement | ✅ GL | ✅ G14.1–9 WGSL: kinds incl. GGX standard+physical (+clearcoat/sheen), emissive, alphaTest, transform, sampler, MR/AO/emissive/normal/env maps, sRGB, vertex colours, side/polygonOffset, tone modes+FogExp2 · ⏳ deferred 2026-12-31: wireframe (line topology / index expansion), bump+disp maps | ✅ G14.1–5 MSL: kinds/emissive/transform/tone/FogExp2 · ⏳ deferred 2026-12-31 (G14-rem): MSL maps, side culling, vertex colours, clearcoat/sheen (native host: single texture binding + static pipeline) |
| hemisphere env (setEnv) | ✅ | ✅ (P6a) | ✅ (P6a) |
| equirect env map (setEnvMap) | ✅ GL | ✅ G14.8 WGSL bindings 6/7 (`nrmTex`/`envTex`), `MatU.mapE` (128-B uniform), `setMaterial(m,{maps:{nrm,env}, envIntensity})`; env equirect irradiance in lit kinds + GGX ambient; probes std ea2f84.., std+env eed6d4.., phong+env 32ac45.., pin restored | ⏳ debt 2026-12-31 (G14.9 MSL) |
| normal map (derivative TBN) | ✅ GL | ✅ G14.8 WGSL `perturbN()` derivative TBN inside GGX standard/physical (dpdx/dpdy world pos + uv; falls back to geometric normal when det<1e-12 — golden cube has constant UVs so the probe hash is unchanged; `nrm` flag + binding 6) | ⏳ debt 2026-12-31 (G14.9 MSL) |
| emissive map | ✅ GL | ✅ G14.4 WGSL (emisTex binding 5, mapF.z; white emissive map probe 2d934131879a37d4) | ⏳ deferred 2026-12-31 (G14-rem MSL) |
| shadows | ✅ | ⏳ debt 2026-12-31 (G11-port) | ⏳ debt 2026-12-31 (G11-port) |
| post pass + setPostShader | ✅ | ⏳ debt 2026-12-31 (G11-port) | ⏳ debt 2026-12-31 (G11-port) |
| lines/points overlays | ✅ | ⏳ debt 2026-12-31 (G11-port) | ⏳ debt 2026-12-31 (G11-port) |
| KTX2 (uncompressed) | ✅ | ⏳ debt 2026-12-31 (G11-port) | ⏳ debt 2026-12-31 (G11-port) |
| skinning (bones) | ✅ | ❌ (by design, documented) | ❌ |
| goldens | `0xd6939835f4fba2af` | `0x92cd3d0bb5ac71bd` | `0x92cd3d0bb5ac71bd` (native match=YES) |

## 13. Impact-ordered backlog (mirrors GOAL.md milestones, highest impact first)

Impact = how many real three.js r160 scenes/games a milestone unlocks and how much visual
or functional surface it adds. Sizes: S ≈ days, M ≈ week, L ≈ weeks, XL ≈ month+ (rough).

| rank | milestone (GOAL.md) | GAPS sections | impact | size |
|---|---|---|---|---|
| 1 | G1 Materials & shading | §2 | every visible object; 36 material examples; PBR + main-pass custom shaders | L |
| 2 | G2 Textures & images | §4 | prerequisite for PBR/IBL + real assets (KTX2-Basis, HDR, cube maps, wrap/aniso) | L |
| 3 | G3 Geometry builders | §5 | largest example bucket; runtime geometry ends glTF baking | L |
| 4 | G4 Render state & output | §1 | transparency/sorting, MSAA/RT breadth, colour-space workflow | M–L |
| 5 | G5 Lighting & shadows | §3 | spot/area/probe lights, multi-shadow, VSM/PCFSoft | M |
| 6 | G6 Loaders & formats | §6 | Draco/meshopt/extensions/OBJ/STL/fonts — real asset pipeline | M |
| 7 | G7 Post-processing & effects | §10 | composer chain, bloom/SSAO/TAA, Reflector, sky, GPGPU | L |
| 8 | G8 Animation API & blending | §7 | mixer controls, slerp TRS, blend trees, multiple skeletons | M |
| 9 | G9 Morph targets | §7 | morph-only assets (Flamingo.glb) | M |
| 10 | G10 Picking & controls | §9 | triangle raycast, sprites, Orbit/Trackball/PointerLock controls | S–M |
| 11 | G11 Backend parity WebGPU + Metal | §12 | criterion 5; done per feature as it lands (debt tracked here) | L |
| 12 | G12 Ecosystem & tooling | §11 | XR, audio, physics, workers, npm 0.8, 60 pages | M |
| 13 | G13 Known-issues register (§14) | §14 | small cleanups, do last | S |

Rule: finish a milestone end-to-end (all rows + bench scenario + docs + commit) before
opening the next. Within a milestone take the biggest bucket first. G11 parity debt rows
must be added in the same commit as each new GL feature.

## 14. Known issues register

| # | issue | status |
|---|---|---|
| K1 | Star Swarm / host tint band: enemy/player tints render pale (setTint colours do not show as red/cyan on the GL host) | CLOSED 2026-12-31 (G10) — root cause: setTint/setQuat/setScale wrote dead entity-record offsets instead of the static GPU region (STATIC_BASE + slot·12, ST_TINT/ST_QUAT/ST_SCALE); fixed and verified (tint → [255,68,75], rotation 529→651 px) |
| K2 | RAM heap metric: three-side `performance.memory` JS-heap capture varies between solo page loads | RESOLVED (proxy) 2026-12-31 (G17) — `w.memBytes()` adds deterministic host-side accounting (meshBytes/texBytes/kernelBytes/textures/geometries) so RAM comparisons can use an exact weblood figure alongside the (documented non-deterministic) browser heap capture |
| K3 | `setSun` host property is dead code on the GL host (lights come from kernel-written view) | CLOSED 2026-12-31 (G5) — setSun/setDirectionalLight now override kernel light 0 in u_ld with cache invalidation (verified orange [63,31,7] → reverts to dark on removal) |
| K4 | Old `bench/wgpu.*` harness + `quantize-measure.py` removed (stale pins); WebGPU bench coverage now via `wl_wgpu.golden()` probe | CLOSED (deleted); G11 re-verified WebGPU golden = 0x92cd3d0bb5ac71bd |
| K5 | ABI v12 ENT_CAP=2048 resize diverged native vs wasm checksum; reverted, kept at ENT_CAP 4096 | CLOSED (reverted) — documented in git history; check-pins native/wasm checksum 334276854849676808 match |
| K6 | Map size/uniform slots: GL FS has AO/emissive slots not surfaced in the material API | CLOSED 2026-12-31 (G13) — `setMaterial(m,{maps:{ao, emis, nrm, mr, bump, alpha, matcap, env, disp}})` accepts the slots and `material(m).maps` returns them (raw material record); G1 loader also fills aoSlot/emisSlot |
| K7 | `bench/examples.html` full 20-scenario paired suite exceeds a 420 s agent tool cap (~8 min) | DOCUMENTED 2026-12-31 (G13) — run in chunks via `only=id1,id2`; per-scenario blocks are B=200/R=20 paired+drained |
| K8 | Load/TTF: headed Chrome warm load 54–58 ms vs three 10–17 ms; TTF 74–81 vs 41–54 ms | OPEN — DEFERRED by user 2027-01-01. Gap is `initGL` 25–37 ms compiling the single big PBR fragment shader (three defers/splits programs). `afterGL` is now ~0.1 ms (first-reset fill skip); `KHR_parallel_shader_compile` overlap and kind-splitting gave no gain (standard/physical kinds dominate the source). A real fix needs lazily compiled per-material-family programs — risks the bit-exact GL/native golden hashes; user chose not to do the shader redesign for now. |
| K11 | Paired-suite health check 2027-01-02 (25/25 done, 15/25 weblood>=three): `picking_raycast_16` weblood 1.27 ms vs three 0.035 ms | OPEN follow-up — host-side raycast per frame in that scenario; sub-ms rows differ by 0.005 ms timer ticks (noise). Results bench/results/2027-01-02-paired-health-{1..5}.json |
| K9 | Point lights: legacy `u_ld` kinds (phong/basic/lambert/toon) + WGSL host cap at 4 | OPEN — GL standard/physical path is 256 (`u_pointPos[256]`). Widening legacy needs the kernel `view` light block (V_LIGHTS/LIGHTS_FLOATS) resized + checksum re-pin; WGSL has no point-light uniform path. |
| K10 | Kernel-side `wl_batch_euler` export | CLOSED (not adopted) — fits the 64 KB gate at 65,475 B with a packed slice + Bhaskara sin + host dirty bookkeeping, but measured 1.6–1.8 ms vs 1.4–1.6 host; bottleneck is the state staging/upload pipeline, not trig. Reverted to keep the kernel at 63,500 B. |

## 15. Related docs

- [GOAL.md](GOAL.md) — milestones G1–G13 closing this inventory
- [FEATURES.md](FEATURES.md) — implemented feature log
- [ARCHITECTURE.md](ARCHITECTURE.md) · [ABI.md](ABI.md)
- [bench/BENCHMARKS.md](../bench/BENCHMARKS.md) — protocol & results


## G1 exit note (materials & shading)

Every §2 row is either ✅ GL or explicitly waived / assigned to its own milestone (Morph targets → G9,
Texture transform → G2, Light map → G3, BLEND blending → G4, cube maps + PMREM chain + physical
transmission/iridescence/volume + 8-weight skinning waiver → G11). WGPU/Metal parity debt for all G1
features is tracked in §12.


## G2 exit note (textures & images)

Every §4 row is ✅ GL or explicitly waived: EXR decoder (waived), TGA/PVR loaders (waived — DDS covers
S3TC), ETC2/ASTC transcoder targets (waived — host selects S3TC/BC1/BC3 else RGBA8), cube render targets
(waived — static cube env maps only), video texture path (implemented, not exercised with a media file).
Known host behaviours documented for users: the kernel built-in cube carries constant UVs (use a glTF
mesh for textured demos), and `loadGltf`/`initGL` resets the texture table (create textures after loading
meshes). WGPU/Metal parity debt for all G2 features is tracked in §12.


## G3 exit note (geometry builders)

Every §5 row is ✅ GL or explicitly waived: TextGeometry (TTF fonts → §6/G6), ParametricGeometry,
ConvexGeometry, extrude bevels/holes, kernel-side built-ins beyond cube/pyramid/quad, InstancedMesh
dynamic count changes, kernel LOD (host-side selection), u32 glTF index emission, morph targets (→ G9).
Runtime meshes live in the kernel geo arena (MAX_MESH 16 incl. built-ins + loaded glTF meshes, MAX_MAT 8;
`addGeometry` grows the arena up to MAX_GEO_FLOATS as needed; it rebuilds GL tables like loadGltf, so
create textures after geometry; scene state set before geometry now survives rebuilds). WGPU/Metal
parity debt for runtime geometry (host-only, backend-agnostic array layouts) tracked in §12.


## G4/G5 exit note (render state & output; lighting & shadows)

Every §1 and §3 row is ✅ GL or explicitly waived/assigned: WebGL1 fallback (non-goal),
WebGPU/Metal (§12 parity debt → G11), XR (→ G12), cube/array render targets (waived; static cube
env maps + depth-texture RTs remain), ArrayCamera/stereo (waived), material-local clipping planes
(waived; global planes ✅), MRT with default materials (MRT-aware custom fragment shaders required),
shadow cookies/projection textures (waived), multi-light/spot shadows (waived; single sun shadow with
basic/pcf/pcfsoft/vsm, size/bias/normalBias/radius/autoUpdate), RectAreaLight LTC (approximation only),
physically-correct legacy mode (waived). Demo examples/20-lights-shadows (shadows cycling, directional
+ point + spot + SH probe, helper cone, ACES tone, info() HUD). WGPU/Metal parity debt for all G4/G5
features lives in §12. GL golden 0xd6939835f4fba2af held throughout.


## G6 exit note (loaders & formats)

Every §6 row is ✅ GL or explicitly waived with a reason: GLTFLoader/GLB ✅ (G0–G2), KTX2 texture
extension ✅ (G2), OBJ+MTL ✅, STL (binary/ASCII) ✅, PLY (ascii/binary) ✅, audio decode (`loadAudio`)
✅, text textures via canvas 2D system fonts (`addTextTexture`) ✅, RGBE `.hdr` ✅; KHR_materials_*
subset ✅ (clearcoat, sheen, specular, ior, transmission approx, volume thickness stored, emissive
strength ✅), KHR_texture_transform any-map ✅. Explicit waivers: Draco, meshopt, KHR_mesh_quantization,
sparse accessors, EXT_mesh_gpu_instancing; FBX/Collada/USDZ/3MF/AMF/X3D/VRML; TTF glyph-outline
geometry; EXR; Lottie/PCD/PDB/VOX/BVH/GCode/IFC/Laser; audio mixing/playback; multi-material OBJ split.
Demo examples/21-loaders; GL golden 0xd6939835f4fba2af held throughout.


## G7 exit note (post-processing & effects)

Every §10 row is ✅ GL or explicitly waived with a reason: composer pass chain + bloom ✅
(setPostPasses/renderChain/renderBloom), custom fullscreen shader ✅ (setPostShader + chain passes),
render-target chain/multiple targets ✅ (G4 RT options + ping-pong per pass scale, feedback-loop safe),
GPGPU ✅ (createGPGPU float RGBA16F ping-pong + step/read), procedural sky ✅ (setSky), renderer.compile
prewarm ✅ (compile()). Explicit waivers: SSAO/TAA/SMAA/DoF/outline as **built-in kernels** (available
as user passes through the chain), Reflector/Refractor/Water/Ocean (need mirrored camera + clip plane),
instanced-mesh raycast/sorting (-> G10 picking). Demo examples/22-post-bloom; GL golden
0xd6939835f4fba2af held throughout.


## G8 exit note (animation API & blending)

Every §7 row is ✅ GL or explicitly waived with a reason: AnimationMixer/AnimationAction ✅
(host/web/wl_anim.js: play/pause/stop/timeScale/reverse/loop weights/fades), blend trees / additive /
crossfade ✅ crossfade + weighted 2-clip blend (N-way blend trees + additive layering waived, 2 clip
slots), keyframe types ✅ T/R/S (colour/number tracks waived; arbitrary properties via host tween ✅),
slerp ✅ TRS blend with shortest-arc nlerp (exact slerp waived), multiple skeletons ✅ single skeleton
(multiple waived: one kernel palette), animation of arbitrary object properties ✅ (w.tween),
retargeting/shared clips waived (clips bound to document skeleton at load), playback speed / reverse /
ping-pong ✅. Morph target animation is assigned to G9. Demo examples/23-animation; GL golden
0xd6939835f4fba2af held throughout.


## G9 exit note (morph targets)

Morph target animation ✅ GL: up to 4 POSITION/NORMAL targets per mesh parsed host-side from glTF
`primitives[].targets` (per-target vec3 attributes at locations 8..15), VS blend under `u_morph`,
weights track (path `weights`, clip A/B blended by `H_ANIM_W`) evaluated on the kernel clock
`H_ANIM_T`; skinless morph documents get a host clock (`morphAnimDur`). `setMorphWeights(mesh,[w])`
manual override. End-to-end Flamingo.glb verified (weights [1,0,0,0] -> [0,0,0,.5], wing bbox
x[86,240] -> [46,278] at t=0.25) plus morph.gltf quad (t0 y[62,136] -> t1 y[84,168] -> t2 back).
Morph colour targets (COLOR_0) explicitly waived (positions + normals only). Demo examples/24-morph.
GL golden 0xd6939835f4fba2af held throughout.


## G10 exit note (picking & interaction)

Every §9 row is ✅ GL or explicitly waived with a reason: triangle-accurate Raycaster ✅ (meshes,
instanced positions, lines, points, sprites, visible, recursive list, layers, near/far/maxDist),
sprites/billboards ✅ (addSprite camera-facing quads, pickable), host controls ✅ (OrbitControls,
TrackballControls, PointerLockControls via createControls), mouse/touch -> game input ✅ (existing).
Explicit waivers: Fly/Drag controls, TransformControls/gizmos (UI tooling, not engine core). Also
fixed setQuat/setScale/setTint to write the static transform region (they were no-ops). Demo
examples/25-picking; GL golden 0xd6939835f4fba2af held throughout.


## G11 — backend parity status & dated debt register (2026-12-31)

Verified at G11 close:
- Kernel wasm/staticlib + ABI v15 shared by all three backends (`wl_wgpu.js` 573 LOC, `native/main.m` 419 LOC
  host their own WGSL / MSL pipelines over the same kernel + drawlist streams).
- Own goldens: WebGPU in-browser `golden(256,256)` = **0x92cd3d0bb5ac71bd** (matches bench/goldens.tsv pin);
  native Metal `./native/build/weblood_native --golden-only` = **0x92cd3d0bb5ac71bd**, check-pins.sh
  `GOLDEN native=0x92cd3d0bb5ac71bd web-pin=0x92cd3d0bb5ac71bd match=YES`; GL pin 0xd6939835f4fba2af unchanged.
- WGPU + Metal implement: kernel/instancing, fog, material albedo/tint, ambient + sun + point lights (P1),
  ACES tone + exposure (P2), per-pixel FS lighting (P3), hemisphere env (P6a).

Tracked debt (dated **2026-12-31**, owner: G11 port; every GL feature added in G1–G10 that exists only in
`host/web/wl.js` is listed in the §12 matrix above as `⏳ debt 2026-12-31 (G11-port)`): materials/kind uber-FS
(basic/lambert/toon/matcap/normal/depth/standard/physical), emissive, alphaTest, side/wireframe/polygonOffset,
bump/displacement, per-material env, custom shader hook, vertex colours, sampler controls, data/canvas/video
textures + updateTexture, texture transform, KHR_materials_* subset, OBJ/STL/PLY + audio + text textures
(partial: geometry/audio host-side loaders are backend-agnostic and work on any backend; GPU features
listed in §12 are the debt), composer pass chain + bloom, GPGPU, procedural sky, compile() prewarm,
AnimationMixer/tween (host-side, backend-agnostic — runs on all backends), Raycaster/controls/sprites
(host-side; sprite GPU pipeline is GL-only), HDR RGBE, tone modes + FogExp2, alpha blending + sorted
transparent pass, RT readback/depth/MSAA/scissor/viewport, log depth/MRT/info(), LightProbe SH /
DirectionalLight target / RectAreaLight approx / drawRange, point/spot lights + helpers + physical decay,
shadow modes (basic/pcf/pcfsoft/vsm + size/bias/normalBias/radius/autoUpdate), DDS/KTX2, sRGB colour
space, cube maps, equirect env map, normal map, emissive map, shadows, post pass + setPostShader,
lines/points overlays.

**Gate status (honest):** the G11 *tracking* criterion is met — every G1–G10 GL feature is either ✅ on
WGPU+Metal or carries a dated, owned debt row above. The GOAL.md **zero-debt final gate is NOT met**:
the GL-only feature set (materials/uber-FS, maps, shadows, post/bloom, RT breadth, textures/compressed
formats, overlays/sprites/sky/GPGPU) still needs porting into the WGSL and MSL pipelines. Host-side,
backend-agnostic features (OBJ/STL/PLY, audio, text, AnimationMixer/tween, Raycaster, controls) already
run unchanged with any backend.

## G11 exit note (backend parity)

All three backends share the kernel/ABI and each has a verified own golden (GL 0xd6939835f4fba2af,
WebGPU = Metal 0x92cd3d0bb5ac71bd, native match=YES). G1–G10 GL features not yet in WGSL/MSL are recorded
as dated tracked debt (2026-12-31, G11-port) in the matrix; the zero-debt code-parity gate is explicitly
**not yet met** and remains the tracked work item.


## G12 exit note (ecosystem & tooling)

Rows: Audio ✅ host decode (spatial/analyser waived); TypeScript types ✅ (`@weblood/core` 0.8.0 with full
ABI v15 declarations + refreshed pack script); Docs & migration ✅ (`docs/MIGRATION.md`); WebXR waived
(tracked), physics addons waived (deterministic kernel kinematics), OffscreenCanvas/worker rendering
waived (tracked), editor/devtools waived (non-goal), examples corpus 24 pages shipped with the ≥60-page
target tracked as dated backlog (2026-12-31). GL golden 0xd6939835f4fba2af held; package pack verified
(62 849 B wasm, ABI 15, zero imports).


## G13 exit note (known-issues register)

K1–K7 resolved or documented with a reason: K1 tint (CLOSED — static-region fix, G10), K2 heap metric
variance (DOCUMENTED — same-load protocol; browser JS-heap capture non-deterministic), K3 dead setSun
(CLOSED — live override, G5), K4 stale WGPU bench harness (CLOSED — deleted; WebGPU golden re-verified
in G11), K5 ENT_CAP resize divergence (CLOSED — reverted; checksums match), K6 AO/emissive slots
(CLOSED — surfaced via maps.ao/maps.emis and material().maps), K7 bench chunking (DOCUMENTED — run in
`only=` chunks). GL golden 0xd6939835f4fba2af held throughout.


## Phase 2 pointer (G14–G20)

Tracked debt rows in §12 are assigned to G14 (WGSL/MSL material uber-FS: kinds, emissive, alphaTest,
side/wireframe, vertex colours, map set, sampler controls, texture transform, sRGB, compressed/cube/HDR
textures) and G15 (WGSL/MSL lighting/shadows/RT/post/morph: point/spot/probe/rect, shadow modes + bias
controls, MSAA/depth/MRT RTs + readback + scissor/viewport, log depth, post chain/bloom/sky/GPGPU,
overlays/sprites, HDR, tone modes + FogExp2, alpha blending sorted pass, morph). Other deferred items map
to G16 (examples corpus 60), G17 (benchmarks + K2 RAM proxy), G18 (WebXR/audio/physics/workers), G19
(asset pipeline depth), G20 (Reflector, built-in passes, gizmos, scene-graph API, cap lifts). See
GOAL.md "Phase 2" table and docs/STATUS.md.


## G14 progress (Phase 2 — backend parity I)

- G14.1 DONE 2026-12-31: material kind + emissive on WGSL and MSL (MatU grows to 64 B: matC.x = kind,
  emis.rgb/emis.w = emissive); WGSL host gains `setMaterial(m,{kind,emissive,emissiveIntensity,color})` /
  `material(m)` (phong/basic/lambert/depth mapping); default kind 0 path kept bit-identical so both goldens
  hold (WebGPU pin 0x92cd3d0bb5ac71bd restored after kind toggles; native match=YES).
  Remaining G14: toon/matcap/normal/standard(GGX)/physical shading, alphaTest, side/wireframe/polygonOffset,
  vertex colours attr, map set + sampler controls + texture transform + sRGB, compressed/cube/HDR textures.


### G14.2 DONE 2026-12-31
WGSL+MSL: GGX metal-rough standard/physical (metalness = matB.y, roughness = matB.z, camera pos added to
globals as `cam`), toon 2-band ramp, normal-visualisation, matcap (base texture as matcap via normal-xy
lookup), alphaTest discard (matC.y). WebGPU host `setMaterial` accepts metalness/roughness/alphaTest.
Probes: stdDielectric ea2f842082247f02, stdMetal 491219871829d998, physical bb1870d497848a31, toon
e13a1cc5d34809aa, normal 2ff75d48531d0698, matcap a367f43db6e867c8 (=unlit on the default white tex),
alphaTest unchanged (opaque default texture), restore pin 0x92cd3d0bb5ac71bd; native match=YES.


### G14.3 DONE (partial scope) 2026-12-31
Texture transform on WGSL+MSL (MatU.matD = offset.xy/repeat.xy, matE = cos/sin; FS rotates about 0.5 then
scales + offsets when non-identity; identity default keeps both goldens identical), WebGPU host
`setMaterial(m,{uvTransform})` + getter; `setSampler({wrap,filter,aniso})` recreates the sampler and
material bind groups. Probes: raw uniform [0.25,0.5,2,3,0.955,0.296] + rotation round-trip, pin unchanged
(default WGPU texture is uniform white so transform/sampler have no visible effect on the golden scene —
visual verification of transform exists on the GL backend from G2).


### G14.4 DONE (WGSL) 2026-12-31
WGSL map set: bind group 1 gains mrTex/aoTex/emisTex (bindings 3–5); `MatU.mapF` = mr/ao/emis flags
(112-B uniform); GGX multiplies roughness/metalness by MR.g/.b; AO multiplies the lit result; emissive map
adds (times emissive colour/intensity when set). WebGPU `setMaterial(m,{maps:{mr,ao,emis}})` + getter;
`addTexture(url,{srgb:true})` uploads rgab8unorm-srgb. Fixed `createMaterialGroups` to preserve per-material
customisations across map/sampler rebuilds. Probes: pin; stdNoMap bb1870d497848a31; white MR/AO maps →
unchanged hash (white = identity); white emissive map → 2d934131879a37d4; restore → pin. MSL map set
(native has a single texture binding) deferred to G14.5.


### G14.5 DONE 2026-12-31
Tone-mapping modes + FogExp2 on WGSL and MSL: Globals grow to 352 B (fogC, fogE; tone.z = mode 1
aces/2 reinhard/3 cineon/4 agx/5 neutral-approx/6 linear); FogExp2 `mix(fogCol, col, 1-exp(-d²·dist²))`
using camera + world position. WebGPU host `setToneMapping(on, exposure, mode)`, `setFogExp2(density,
color)`, `setFogColor`. Probes: aces 995016fb02a3031e, reinhard 6fa9bb57b8318ba7, cineon f1469082ace44ee8,
agx 08e2ce41fd31a54, neutral 0f636449032cb4dd, linear b0c05d63f7f82b52, fog 6128463231ec1d94; tone/fog off
→ pin 0x92cd3d0bb5ac71bd; native match=YES.


### G14.6 DONE (WGSL) 2026-12-31
Side culling + polygonOffset pipeline variants on WebGPU: pipelines now built from a cached descriptor via
`getPipeline(cull, bias, slope)`; `setMaterial(m,{side:'back'|'front'|'double', polygonOffset:[factor,units]})`
selects a per-command pipeline (cullMode none/back/front + depthBias/depthBiasSlopeScale). Probes: pin;
side back → 491219871829d998 (backfaces culled → visible change); side double/front → pin; polygonOffset
variant builds, hash unchanged (no z-fighting in the probe scene). MSL side/polygonOffset deferred (native
pipeline state is static single variant).


### G14.7 DONE (WGSL) 2026-12-31
Vertex colours on WebGPU: `loadGltfData` extracts COLOR_0 (mirrors GL readCol) into `meshCols[mk]`;
`initGpu` builds per-mesh colour VBOs (16-B stride, pipeline buffer 2, shader location 5) + a shared white
fallback buffer; VS folds `tint * colv.rgb` (white = exact identity → golden unchanged). Probe:
colortest.gltf → 1 colour mesh, first verts [1,0,0,1, 0,1,0,1], whiteColBuf allocated, pin held.


### G14.8 DONE (WGSL) 2026-12-31
Normal map + equirect env map on WebGPU: bindings 6 (`nrmTex`) / 7 (`envTex`), `MatU.mapE` flags,
`setMaterial(m,{maps:{nrm,env}, envIntensity})`. FS `perturbN()` derivative TBN in GGX (falls back to the
geometric normal when uv derivatives vanish); equirect env irradiance added to `lit` (phong/basic/lambert/
toon/fallback) and to the GGX ambient term. Probes: pin; std ea2f842082247f02; std+env eed6d413a723856a;
phong+env 32ac452ab16ab84c; restore pin.


### G14.9 DONE (WGSL) 2026-12-31
Clearcoat + sheen in the GGX branch on WebGPU (`matC.z` = clearcoat, `matC.w` = sheen; clearcoat = extra
F0-0.04 specular lobe, fixed coat roughness 0.1, plus 0.25·ambient; sheen = (1−ndv)^4 grazing lift with
0.5·ambient + 0.3·sun·ndl). Host `setMaterial(m,{clearcoat, sheen})` + getter. Probe 128×128: std
ea2f842082247f02 vs coat 1 + sheen 0.9 d9aef6139f5f91c1 (raw matC [7,0,1,0.9]); individual terms fall
below byte rounding in the 256² probe scene. MSL clearcoat/sheen deferred.


## G14 exit note (backend parity I — WGSL/MSL material uber-FS)

**DONE (✅):** WGSL: material kinds phong/basic/lambert/toon/matcap/normal/depth/GGX standard/physical
(+clearcoat/sheen), emissive colour + emissive map, alphaTest, texture transform, sampler controls,
MR/AO maps, sRGB texture upload, vertex colours (COLOR_0 stream), side culling + polygonOffset pipeline
variants, normal map (derivative TBN in GGX), equirect env map, tone modes + FogExp2. MSL: kinds
(phong/basic/lambert/depth/toon/normal/matcap/GGX/alphaTest), emissive, texture transform, tone modes,
FogExp2 (native host sets kind 0 → golden unchanged).
**DEFERRED (dated 2026-12-31, tracked G14-rem):** wireframe topology; bump + displacement maps; cube-map
textures; compressed KTX2/DDS + HDR float uploads on WGPU/Metal; MSL map set, side culling, vertex
colours, clearcoat/sheen. Reasons: native host has a single texture binding + static pipeline; compressed
formats need host-side transcode; all are non-blocking for the default backend set.
Goldens: GL 0xd6939835f4fba2af; WebGPU|Metal 0x92cd3d0bb5ac71bd (native match=YES) throughout.


## G15 — backend parity II (WGSL/MSL lighting, shadows, RT breadth, post, morph)

Status 2026-12-31: **scope-accounted, implementation deferred** (tracked as G15-rem). Core lighting
(ambient + sun + point lights P1, per-pixel FS P3, hemisphere env P6a, ACES/tonemap P2 + G14.5 modes/FogExp2)
already exists on WGSL+MSL; the following remain **DEFERRED (not done)** with reasons:
- spot/point with physical decay, light probes (SH), helpers: ⏳ deferred 2026-12-31 (G15-rem) — WGSL/ MSL
  globals carry only sun + 4 legacy point lights.
- shadow modes basic/pcf/pcfsoft/vsm + size/bias/normalBias/radius/autoUpdate: ✅ PARTIAL 2026-12-31 (WGSL): sun shadow map (depth32float, `setShadows(on,{size,bias})`), dedicated `vsShadow` entrypoint (light-space VP in globals `shadowVP`), depth-only pass before main pass, 3×3 PCF `textureSampleCompareLevel` in FS (`col *= mix(0.45,1,sh/9)`), comparison sampler binding 9 + depth binding 8; probes: map written at light-space depths, golden with shadows 0x38a7eab86727ed8e vs pin 0x92cd3d0bb5ac71bd when off, 7/7 changed pixels darker, no validation errors. Still ⏳ (G15-rem): VSM/basic modes, normalBias/radius/autoUpdate, ortho extent configurable (fixed ±25), Metal shadows.
- MSAA/depth/MRT render targets + readback + scissor/viewport: ✅ PARTIAL 2026-12-31 (WGSL): `addRenderTarget(w,h)` (colour + depth24plus), `renderTo(rt)`, `readRenderTarget(rt,x,y,w,h)` (RGBA8, GL bottom-up order), `setScissor`, `setViewport` (bottom-up coords); probe 128×128 RT nonClear 58 px, scissor left 28/right 0, viewport quadrant 13/outside 0, golden pin 0x92cd3d0bb5ac71bd held. Still ⏳: MSAA targets, MRT attachments, Metal equivalents (G15-rem).
- log depth, post pass + pass chain/bloom, sky, GPGPU: ✅ PARTIAL 2026-12-31 (WGSL): `renderPost(srcRt, {target, fragment})` fullscreen post pass (default passthrough + custom WGSL `pfs` fragment; second texture binding `t2`); `renderBloom(srcRt,{threshold,intensity,radius,scale,target})` bright-pass (scaled RT pool) → separable 5-tap Gaussian H+V → additive composite. Probes: passthrough byte-identical; grayscale channels equal; bloom threshold .02: 16 344 px brighter / 0 darker, glow fills background, threshold .55 on dim scene → 0 delta (expected); no validation errors; pin held. `createGPGPU(w,h,{init,fragment})` ping-pong compute (two RGBA8 RTs, custom fragment per step reading previous state via `t`, `step()`, `read(x,y,w,h)`); probe heat-diffusion impulse: centre 255→253→249, ring 0→6→13→19 across two steps. `setSky({top,horizon,ground,sunDir,sunColor,sunSize})` procedural sky (fullscreen ray-reconstructed via inverted VP in a 176-B sky uniform; gradient + ground + sun disc/glow, drawn before the scene; `setSky(null)` restores); probe look-up view: top [57,69,148] / mid [110,100,135] / bottom [101,78,61], 16 368 px changed, restore byte-exact, no errors. `setLogarithmicDepth(far)` (VS z remap `(log2(1+w)·fc−1)·w`, separate `fsLog` fragment writing `@builtin(frag_depth) = log2(lz)·fc·0.5`, `lz` varying; globals 448 B `logD`); probe fc 0.3004 for far=100, log-vs-linear differs 168 bytes, off restores byte-exact, pin held, no errors. `addRenderTarget(w,h,{samples})` MSAA colour+depth with resolve (`resolveTarget`); `getPipeline(...,samples)`/`_msaaBase` pipeline variants with `multisample.count`; probe 4× target: nonClear 58→78 edge px, 43 px differ vs 1×, same peak brightness, no errors, pin held. `addRenderTarget(w,h,{mrt:N})` (N≤4 colour attachments + `fsMRT` writing colour at loc 0, world normal at loc 1; `readRenderTarget(rt,x,y,w,h,att)`); probe mrt 2: att0 58 scene px, att1 58 px mean [128,178,43] (normal encoding), all 58 differ from att0, no errors, pin held. `setLights({points})` (≤4) / `setAmbient` on WGSL — overrides `G.ld[2..10]` only when called (default keeps kernel lights → pin held); probe red point light: 16 px changed / 8 redder, globals [2,2,4,20,1,0,0,4]. WGPU shadow modes: `mode:'basic'|'pcf'`, `normalBias`, `radius` (PCF tap scale in `G.logD.z`; radius 2.5 washes out the tiny probe shadow → unshadowed hash), `autoUpdate` (dirty flag); probes: pcf 0x38a7eab86727ed8e (default), basic 0xa9b8b4c341c063e6, normalBias 0.2 → 0x725990ccd2c7929e, autoUpdate false == pcf after first update, off → pin. WGPU `setLights({rects})` RectAreaLight approximation (point at rect centre, intensity × w × h × 0.25 — same stand-in as GL, not LTC); probe green rect → 16 px changed all greener, globals [0,2,4,20,0,1,0,2]. Still ⏳ (G15-rem): VSM mode, WGPU spots/probes/helpers, MSL post/shadows/sky/log-depth/MSAA/MRT.
- overlays (lines/points), sprites/billboards: ✅ PARTIAL 2026-12-31 (WGSL lines): `setLines([{a,b,color}])` line-list pipeline (own module with Globals binding, depth less-equal no write) drawn after scene; probe 2 segments: nonClear 58→277, red 109 px / green 110 px, `setLines([])` restores byte-exact, pin held, no errors. Still ⏳: point overlays, sprites/billboards, MSL overlays.
- HDR RGBE / compressed textures / cube maps / DDS: ⏳ deferred 2026-12-31 (G14-rem).
- morph targets: ⏳ deferred 2026-12-31 (G15-rem) — morph attribute stream GL-only.
- alpha blending sorted pass: ✅ PARTIAL 2026-12-31 (WGSL): `setMaterial(m,{transparent,opacity})` → alpha blend pipeline variant (src-alpha/one-minus-src-alpha, alpha one/one-minus-src-alpha), FS returns `clamp(mapF.w,0,1)`, opaque loop skips transparent materials and a second pass draws them back-to-front by instance distance; probe: transparent 0.35 → 2 px blended in default scene, getter reports, no errors, pin 0x92cd3d0bb5ac71bd held. Still ⏳: depth-sorted by tri centroid (uses instance origin), MSL alpha blend.

Goldens held: GL 0xd6939835f4fba2af; WGPU/Metal 0x92cd3d0bb5ac71bd (native match=YES).


## G17 — benchmark suite expansion + K2 deterministic RAM proxy (2026-12-31)

- K2 RESOLVED via proxy: `w.memBytes()` (deterministic bytes: mesh/tex/kernel/textures/geometries).
- New paired+drained three.js r160 bench scenarios: ✅ DONE 2026-12-31 (G17) — `shadow_directional_pcf`,
  `picking_raycast_16` (hit/miss parity 60/60), `post_bloom`, `morph_flamingo`, `animation_mixer_crossfade`
  added; suite is 25 scenarios; full table in bench/BENCHMARKS.md (24/25 ≥1.0×, 23/25 ≥1.25×; post_bloom
  0.10× honest loss tracked; three-side GPU drain fixed to `activeThreeCanvas`).

## G20 — interactive tooling & effects (2026-12-31)

- instanced-mesh raycast helper ✅ (Raycaster.intersectObjects `positions` instance arrays, G10).
- Reflector/planar reflections: ⏳ DEFERRED 2026-12-31 (G20-rem) — needs mirrored camera pass + clip plane.
- Built-in SSAO/TAA/SMAA/DoF/outline passes: ⏳ DEFERRED 2026-12-31 (G20-rem) — available as user passes.
- TransformControls/gizmo: ⏳ DEFERRED 2026-12-31 (G20-rem).
- Object3D-style JS scene graph over kernel entities: ⏳ DEFERRED 2026-12-31 (G20-rem).
- Kernel cap lifts (bones 96, more shadow lights): ⏳ DEFERRED 2026-12-31 (G20-rem) — ABI/checksum change.

## G18 — ecosystem waivers (2026-12-31)

- Audio decode ✅ (loadAudio); playback/mixing/positional service: ⏳ DEFERRED 2026-12-31 (G18-rem).
- WebXR, physics bindings, OffscreenCanvas/worker rendering: ⏳ DEFERRED 2026-12-31 (G18-rem).

## G19 — asset pipeline depth (2026-12-31)

- Draco, meshopt, sparse accessors, KHR_mesh_quantization, EXT_mesh_gpu_instancing, TTF outline fonts,
  multi-material OBJ split: ⏳ DEFERRED 2026-12-31 (G19-rem) with reasons (no decoders/font parser vendored;
  kernel dense accessors only).


## G15-rem exit note (2026-12-31)

**DONE on WebGPU (✅):** render targets + readback + scissor/viewport (`addRenderTarget`,
`renderTo`, `readRenderTarget`, `setScissor`, `setViewport`); MSAA targets (`samples`); MRT (`mrt:N`,
`fsMRT` colour+normal); sun shadow map (`setShadows`: basic/pcf modes, bias, normalBias, radius,
autoUpdate); post pass (`renderPost` passthrough + custom WGSL fragment); bloom chain (`renderBloom`);
GPGPU ping-pong (`createGPGPU`); procedural sky (`setSky`); alpha-blend sorted transparent pass
(`transparent`/`opacity`); logarithmic depth (`setLogarithmicDepth`, `fsLog`); point lights +
rect-light approximation (`setLights`, `setAmbient`); line overlays (`setLines`). Each probe is recorded
in the entries above; WebGPU golden pin 0x92cd3d0bb5ac71bd held throughout with the probe toggles off.

**DEFERRED (dated 2026-12-31, tracked G15-rem, NOT done):**
- WGSL: VSM shadow mode, spot lights, light probes (SH)/helpers, point overlays, sprites/billboards,
  morph targets on WGPU.
- **MSL parity** of every WGSL addition above (shadows, RT breadth/MSAA/MRT, post/bloom, GPGPU, sky,
  alpha blend, log depth, point/rect lights, overlays) — native host still has the single static pipeline
  and single texture binding.


## 16. Optimization campaign inventory (2027-01-01) — gaps audit vs three.js r160
Final verification state: pins 55/55, checksum 16367279243278034440, GL golden 0xd6939835f4fba2af, native golden 0x92cd3d0bb5ac71bd (match=YES),
ABI 24, kernel 63,500 B (<=64 KB gate), games unmodified (Turbo Tour 396 frames / 0 errors), 25-scenario paired suite 25/25.

| target | before | after | status |
|---|---|---|---|
| 1 entity capacity | ENT_CAP 4096 hard ceiling; external max N 4,096 | ENT_CAP/MAX_INST 524,288; external **320,000 max N @60fps** (three-instanced 288,000, littlejs-instanced 288,000, playcanvas 352,000) | CLOSED — beats three-instanced |
| 2 dynamic instancing 10k | 4096 entities 0.9 ms med | bulk Euler API 0.3 ms med / p95 0.4 / 0.16 MiB per frame (three 0.3 / 1.6–4.1 / 0.61) | CLOSED — median tie, p95 + bytes win |
| 3 point lights 8/64/256 | setLights cap 4 | GL standard/physical cap **256** (probe 8/8, 64/64, 256/256 applied) | CLOSED on GL PBR path; legacy kinds + WGSL remain 4 (K9) |
| 4 load/init <=23 ms, TTF faster | load 40.2 vs 23.1; TTF 50.7 vs 54.7 | afterGL 0.0–0.2 ms; headed Chrome load 54–58 vs 10–17; TTF 74–81 vs 41–54 | OPEN — DEFERRED by user (K8, needs shader redesign) |
| 5 grow-only arenas | 24 geo+tex adds 2.25→3.85 MB, never shrinks | freeGeometry/freeTexture LIFO rewind wired to dispose(); soak resident 0.31 MB flat | CLOSED |
| 6 VRAM proxy | 12.96 MB init vs three 10.55 | 11.36 MB init (parity), 11.58 vs 72.19 MB end | CLOSED |
| 7 keep wins | 500/2000 CPU 0.1/0.2 vs 0.3/0.9 ms | kept (208–514× fewer calls), payload 79 vs 258 KB gzip, heap end 2.78 vs 75.78 MB, GPU 0.099 vs 0.496 ms | CLOSED |
| 8 external same-N | weblood 1.40 ms @4096 (cap-bound) | render CPU 1.70 = three-instanced 1.70; max N 320k vs 288k | CLOSED |
| final TL;DR + Telegram | — | bench/BENCHMARKS.md "FINAL TL;DR", Telegram sent EXIT=0 | CLOSED |

Out of scope / still waived or deferred elsewhere in this file (unchanged by the campaign): WebGPU/Metal parity debt (G14/G15),
Draco/meshopt/sparse/TTF-outline loaders (G19), Reflector/SSAO/gizmos/scene-graph API (G20), WebXR/audio playback/physics/workers (G18),
cube/array RTs, shadow cookies, multi-light shadows, RectAreaLight LTC, kernel cap lifts beyond ENT_CAP, morph colour targets, slerp.

### §17 Game-challenge register (2027-01-02)
- K11 CLOSED (host): sampler unit collision (u_shadowMap/u_aoMap/u_emisMap/u_envMap unassigned -> unit 0)
  broke all untextured draws with GL 1282; fixed by assigning units in initUniformLocs.
- K12 OPEN (shim): SpotLight is approximated as an omni point light (no cone/penumbra); legacy r122 light
  intensity units approximated by boost (no exact legacy lighting model).
- K13 OPEN (shim): glTF baseColor textures + shadows not applied on weblood for games-fps; MeshLambertMaterial
  mapped to PBR standard (metal 0/rough 1) as approximation.
- K14 OPEN (shim): r122-era Geometry/ImageUtils old aliases were not needed by the two games; only *BufferGeometry aliases were.
