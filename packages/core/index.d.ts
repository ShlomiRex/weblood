// @weblood/core 0.8 — TypeScript declarations (ABI v15)
export declare const ABI: Record<string, number>;
export interface Glyph { positions: Float32Array; normals: Float32Array; uvs: Float32Array; indices: Uint32Array; }
export interface MaterialOpts {
  color?: [number, number, number]; spec?: [number, number, number]; specInt?: number; specPow?: number;
  kind?: 'phong' | 'basic' | 'lambert' | 'toon' | 'matcap' | 'normal' | 'depth' | 'standard' | 'physical' | 'distance';
  metalness?: number; roughness?: number; emissive?: [number, number, number]; emissiveIntensity?: number;
  clearcoat?: number; clearcoatRoughness?: number; sheen?: number; transmission?: number; ior?: number; thickness?: number;
  alphaTest?: number; side?: 'front' | 'back' | 'double'; wireframe?: boolean; polygonOffset?: [number, number];
  vertexColors?: boolean; uvTransform?: { offset?: [number, number]; repeat?: [number, number]; rotation?: number };
  bumpScale?: number; dispScale?: number; transparent?: boolean; opacity?: number; blending?: 'normal' | 'additive' | 'multiply' | 'subtract';
  visible?: boolean; renderOrder?: number; layers?: number; drawRange?: [number, number] | { start: number; count: number } | null;
  maps?: Record<string, number>; envIntensity?: number; matcapIntensity?: number;
}
export interface RayHit { id: number; mesh: number; dist: number; point: [number, number, number]; faceIndex: number; kind: 'mesh' | 'line' | 'point' | 'sprite'; hits: any[]; }
export interface MixerState { time: number; duration: number; paused: boolean; timeScale: number; dir: number; loop: string; finished: boolean; wA: number; wB: number; blend: number; }
export declare class AnimationMixer {
  clipAction(clip: 0 | 1 | 'A' | 'B'): { play(): any; stop(): any; setWeight(w: number): any; fadeIn(dur: number): any; fadeOut(dur: number): any };
  play(clip?: number): this; pause(): this; resume(): this; stop(clip?: number): this; reset(): this;
  setTime(t: number): this; setTimeScale(s: number): this; setLoop(m: 'repeat' | 'once' | 'pingpong'): this; setReverse(on: boolean): this;
  crossFade(from: number, to: number, dur: number): this; weight(): number; time(): number; state(): MixerState;
}
export declare class Raycaster {
  origin: number[]; dir: number[]; near: number; far: number; layers: number; threshold: number;
  setFromCameraPx(px: number, py: number): this; setFromNdc(nx: number, ny: number): this; set(origin: number[], dir: number[]): this;
  setLayers(mask: number): this; setNearFar(near: number, far: number): this;
  intersectObject(obj: any, out?: any[]): any[]; intersectObjects(list: any[], recursive?: boolean, out?: any[]): any[];
  intersectEntities(opts?: any): any[];
}
export declare class Weblood {
  static load(canvas: HTMLCanvasElement | OffscreenCanvas, opts?: { wasmUrl?: string }): Promise<Webblood>;
  readonly abi: number; readonly gl: WebGL2RenderingContext; readonly state: Float32Array; readonly geo: Float32Array;
  resize(w: number, h: number, dpr?: number): void; setClear(r: number, g: number, b: number): this;
  setAmbient(r: number, g: number, b: number): this; setEnv(top: number[], bottom: number[]): this; setEnvMap(slot: number, i?: number): this;
  setCamera(eye: number[], target: number[], up: number[], fov: number, near: number, far: number): this;
  setCameraOrtho(eye: number[], target: number[], up: number[], l: number, r: number, b: number, t: number, near: number, far: number): this;
  setCameraLayers(mask: number): this; setClippingPlanes(planes: any[] | null): this; setLogarithmicDepth(far: number | null): this;
  setScissor(x: number | null, y?: number, w?: number, h?: number): this; setViewport(x: number | null, y?: number, w?: number, h?: number): this;
  spawn(mesh: number, x: number, y: number, z: number, scale: number): number; hero(mesh: number, scale?: number): number;
  setPos(id: number, x: number, y: number, z: number): void; setQuat(id: number, x: number, y: number, z: number, w: number): void;
  setScale(id: number, sx: number, sy?: number, sz?: number): void; setTint(id: number, r: number, g: number, b: number): void; setMesh(id: number, mesh: number): void;
  step(dt: number): number; render(): number; golden(w?: number, h?: number): number | Promise<number>;
  setMaterial(m: number, opts: MaterialOpts): this; material(m: number): any; setMaterialTex(m: number, slot: number): this;
  setMaterialShader(m: number, shader: { fragment?: string; hook?: (src: string) => string; uniforms?: Record<string, number[]> } | null): this;
  setToneMapping(on: boolean, exposure?: number, mode?: string): this; setFog(far: number, r: number, g: number, b: number): this; setFogExp2(density: number): this;
  setDirectionalLight(l: { pos: number[]; target: number[]; color?: number[]; intensity?: number }): this;
  setSun(dx: number, dy: number, dz: number, r: number, g: number, b: number): this;
  setLights(cfg: { points?: any[]; spots?: any[]; rects?: any[] }): this; setLightProbe(p: { sky: number[]; ground: number[] } | any[] | null): this;
  addLightHelper(l: any): number; setSky(cfg: any | null): this; setShadows(on: boolean, opts?: any): this;
  addGeometry(geo: Glyph, opts?: MaterialOpts & { material?: number }): number; addLines(positions: Float32Array, color?: number[]): any;
  addPoints(positions: Float32Array, color?: number[]): any; updateOverlay(o: any, positions: Float32Array): any;
  addSprite(o?: { pos?: number[]; size?: number; color?: number[]; texture?: number; layers?: number }): any; removeSprite(sp: any): void;
  addTexture(url: string, opts?: any): Promise<number>; addTextureCanvas(el: any, opts?: any): number; addTextureKTX2(url: string, opts?: any): Promise<number>;
  addCubeTexture(urls: string[]): Promise<number>; setEnvCube(slot: number, i?: number): this; addTextTexture(text: string, opts?: any): number;
  addRenderTarget(w: number, h: number, opts?: { depthTexture?: boolean; msaa?: number; srgb?: boolean; mrt?: number; float?: boolean; nearest?: boolean }): any;
  renderTo(rt: any): number; renderPost(rt: any, mode?: number): number; readRenderTarget(rt: any, x?: number, y?: number, w?: number, h?: number, att?: number): { width: number; height: number; data: Uint8Array };
  readRenderTargetFloat(rt: any, x?: number, y?: number, w?: number, h?: number): { width: number; height: number; data: Float32Array };
  setPostShader(src: string | null): this; setPostPasses(passes: any[]): this; clearPostPasses(): this; renderChain(rt: any): void; renderBloom(rt: any, opts?: { threshold?: number; intensity?: number; radius?: number; scale?: number }): this;
  createGPGPU(w: number, h: number, opts: { fragSrc: string; uniforms?: Record<string, number> }): { step(u?: any): any; read(x?: number, y?: number, w?: number, h?: number): any };
  memBytes(): { meshBytes: number; texBytes: number; kernelBytes: number; total: number; textures: number; geometries: number }; compile(): { programs: number; post: boolean; passProgs: number }; info(): { render: { frame: number; calls: number; triangles: number; lines: number }; memory: any; programs: number };
  loadGltf(jsonUrl: string, binUrl?: string): Promise<number>; loadGlb(url: string): Promise<number>; loadOBJ(url: string, opts?: any): Promise<number>;
  loadSTL(url: string, opts?: any): Promise<number>; loadPLY(url: string, opts?: any): Promise<number>;
  loadAudio(url: string): Promise<{ duration: number; sampleRate: number; channels: number; length: number; buffer: AudioBuffer }>;
  createMixer(opts?: { loop?: 'repeat' | 'once' | 'pingpong'; timeScale?: number; reverse?: boolean; duration?: number; autoplay?: boolean }): AnimationMixer;
  tween(target: any, prop: string, keys: { t: number; v: number | number[] }[], opts?: { loop?: string; ease?: (k: number) => number; timeScale?: number }): { update(dt: number): any; setTime(t: number): any; value(): any; readonly time: number; readonly done: boolean };
  pick(px: number, py: number, opts?: any): RayHit | null; createRaycaster(): Raycaster;
  createControls(kind: 'orbit' | 'trackball' | 'pointerlock', dom: HTMLElement, opts?: any): any;
  setMorphWeights(meshIx: number, weights: number[]): this; state(): any;
}
export default Weblood;
