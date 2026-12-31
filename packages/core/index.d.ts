// @weblood/core — TypeScript definitions for the engine host (ABI v7).
// The kernel is a zero-import wasm module driven entirely through flat f32
// regions in linear memory; this host wraps the WebGL2 path.

/** ABI constant table (offsets/strides in f32 units). Keep in sync with docs/ABI.md. */
export const ABI: {
  readonly VERSION: number;
  readonly STATE_FLOATS: number;
  readonly INPUT_FLOATS: number;
  readonly VIEW_FLOATS: number;
  readonly DRAWLIST_FLOATS: number;
  readonly GEO_FLOATS: number;
  // state header
  readonly H_DIST: number; readonly H_SPEED: number; readonly H_PLAYER_X: number;
  readonly H_TARGET_LANE: number; readonly H_SPAWN_INDEX: number; readonly H_ALIVE: number;
  readonly H_FRAME: number; readonly H_ACC: number; readonly H_CAP: number; readonly H_SEED: number;
  readonly H_PREV_KEYS: number; readonly H_ACTIVE: number; readonly H_VISIBLE: number;
  readonly H_PLAYER_H: number; readonly H_DENSE_N: number; readonly H_DIRTY_MIN: number;
  readonly H_DIRTY_MAX: number; readonly H_EV_COUNT: number;
  readonly EVENTS_BASE: number; readonly EV_MAX: number; readonly EV_STRIDE: number;
  readonly STATIC_BASE: number; readonly STATIC_STRIDE: number; readonly ENT_CAP: number;
  // draw list
  readonly D_CMD_COUNT: number; readonly D_INST_COUNT: number; readonly D_CMDS: number;
  readonly CMD_STRIDE: number; readonly D_INST: number; readonly INST_STRIDE: number;
  readonly MAX_INST_FLOATS: number;
  // view
  readonly V_EYE: number; readonly V_TARGET: number; readonly V_UP: number; readonly V_FOV: number;
  readonly V_ASPECT: number; readonly V_NEAR: number; readonly V_FAR: number; readonly V_TIME: number;
  readonly V_FRAME: number; readonly V_VP: number; readonly V_LIGHTS: number; readonly LIGHTS_FLOATS: number;
  // input
  readonly I_KEYS: number; readonly I_PTR_X: number; readonly I_PTR_Y: number;
  readonly I_PAD_X: number; readonly I_PAD_Y: number;
  readonly KEY_LEFT: number; readonly KEY_RIGHT: number; readonly KEY_RESTART: number;
  readonly KEY_ESC: number; readonly KEY_UP: number; readonly KEY_DOWN: number;
  // geo registry
  readonly G_MESH_COUNT: number; readonly G_MAT_COUNT: number; readonly G_MESH_TBL: number;
  readonly MESH_HDR: number; readonly G_MAT_TBL: number; readonly MAT_HDR: number; readonly G_DATA: number;
  readonly MESH_VOFF: number; readonly MESH_VCOUNT: number; readonly MESH_IOFF: number;
  readonly MESH_ICOUNT: number; readonly MESH_MAT: number; readonly MESH_RADIUS: number;
  readonly MAT_R: number; readonly MAT_G: number; readonly MAT_B: number;
  readonly MAT_SPEC_POW: number; readonly MAT_SPEC_INT: number; readonly MAT_TEX: number;
};

export interface LoadOptions {
  /** URL of the kernel wasm. Defaults to the packaged wl.wasm next to the module. */
  wasmUrl?: string | URL;
  /** RNG seed stored in the state header (default 1). */
  seed?: number;
}

export interface KernelEvent {
  /** 1 = collision (a = player x, b = obstacle z) */
  type: number;
  a: number;
  b: number;
}

export class Weblood {
  static load(canvas: HTMLCanvasElement, opts?: LoadOptions): Promise<Weblood>;

  /** ABI version reported by the wasm kernel (wl_version). */
  readonly abi: number;
  /** Total meshes in the geo registry (built-in + glTF). */
  meshCount: number;
  /** Input key bitmask written into the input region every step(). */
  keys: number;

  // typed views over the wasm regions (re-created on memory growth)
  state: Float32Array;
  input: Float32Array;
  view: Float32Array;
  dl: Float32Array;
  geo: Float32Array;

  /** Fresh world (also reachable via the restart key bit). */
  reset(seed?: number): void;
  /** Advance the deterministic fixed-step simulation by `dtSeconds`. */
  step(dtSeconds: number): number;
  /** Cull + emit in the kernel, upload instances, issue instanced draws. */
  render(): number;
  /** Resize the canvas backing store: cssW x cssH at devicePixelRatio dpr. */
  resize(cssW: number, cssH: number, dpr?: number): void;
  setCamera(eye: [number, number, number], target: [number, number, number],
            up: [number, number, number], fov: number, near: number, far: number): void;
  setKey(bit: number, down: boolean): void;
  /** Click-to-lock pointer: mouse deltas land in the input region. */
  enablePointerLock(): void;
  /** Enable gamepad polling in step(): left stick -> lanes, A -> restart. */
  enableGamepad(): this;
  pollGamepad(): [number, number, boolean] | null;

  /** Demo hook: player entity uses `mesh` at uniform `scale` (white tint). */
  hero(mesh: number, scale: number): number;
  /** Spawn a static prop (sim never moves it); returns the handle. */
  spawn(mesh: number, x: number, y: number, z: number, scale: number): number;

  /** Load glTF 2.0 (JSON + external .bin) through the kernel loader. Returns mesh count. */
  loadGltf(jsonUrl: string, binUrl: string): Promise<number>;
  /** Upload an image (PNG/JPEG) as texture slot `1+n`; returns the slot. */
  addTexture(url: string): Promise<number>;
  /** Point a material at a texture slot (0 = no texture). */
  setMaterialTex(matId: number, texSlot: number): void;

  /** Drain kernel->host events since the last call. */
  drainEvents(): KernelEvent[];
  /** Create/resume the WebAudio context (call from a user gesture). */
  unlockAudio(): boolean;
  /** Play the synthesized sound for an event type (1 = collision blip). */
  beep(type?: number): boolean;

  /** Golden-image hash of the tunnel scene: seed 1, 60 steps, 256x256 FNV-1a RGBA. */
  golden(wpx?: number, hpx?: number): string;
}

export default Weblood;
