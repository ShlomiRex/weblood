// weblood native host — macOS Metal (ABI v7).
// Same kernel (native staticlib of the Blood package), same flat regions, same
// drawlist commands. Opens a window, runs the tunnel scene at 60 Hz, arrow keys
// / A D steer, R restarts, and self-checks with the golden image hash
// (seed 1, 60 frames, 256x256) at startup: prints "GOLDEN ... match=YES/NO".
// Limitations: material textures are not uploaded on this host yet (white 1x1
// fallback); no glTF images; window is fixed-size.
#import <Cocoa/Cocoa.h>
#import <Metal/Metal.h>
#import <QuartzCore/CAMetalLayer.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#include "build/weblood.h"

// ── ABI v7 constants (mirror host/web/wl.js) ────────────────────────────────
#define STATE_FLOATS 19400480
#define INPUT_FLOATS 16
#define VIEW_FLOATS 96
#define DRAWLIST_FLOATS 2129936
#define GEO_FLOATS 8388608
#define H_DIST 0
#define H_SPEED 1
#define H_TARGET_LANE 3
#define H_SPAWN_INDEX 4
#define H_ALIVE 5
#define H_FRAME 6
#define H_CAP 8
#define H_SEED 9
#define H_ACTIVE 11
#define H_VISIBLE 12
#define H_DIRTY_MIN 18
#define H_DIRTY_MAX 19
#define H_EV_COUNT 20
#define PALETTE_BASE 19398944
#define STATIC_BASE 13107232
#define STATIC_STRIDE 12
#define ENT_CAP 524288
#define D_CMD_COUNT 0
#define D_CMDS 16
#define CMD_STRIDE 8
#define D_INST 32784
#define INST_STRIDE 4
#define V_EYE 0
#define V_TARGET 3
#define V_UP 6
#define V_FOV 9
#define V_ASPECT 10
#define V_NEAR 11
#define V_FAR 12
#define V_VP 16
#define V_LIGHTS 32
#define LIGHTS_FLOATS 44
#define I_KEYS 0
#define KEY_LEFT 1
#define KEY_RIGHT 2
#define KEY_RESTART 4
#define G_MESH_COUNT 0
#define G_MAT_COUNT 1
#define G_MESH_TBL 8
#define MESH_HDR 8
#define G_MAT_TBL 32776
#define MAT_HDR 8
#define MESH_VOFF 0
#define MESH_VCOUNT 1
#define MESH_IOFF 2
#define MESH_ICOUNT 3
#define MESH_MAT 4
#define MAT_R 0
#define MAT_G 1
#define MAT_B 2
#define MAT_SPEC_POW 3
#define MAT_SPEC_INT 4

static const char *kMSL =
"#include <metal_stdlib>\n"
"using namespace metal;\n"
"struct Vertex { packed_float3 pos; packed_float3 nrm; packed_float2 uv; };\n"
"struct Inst { packed_float3 ipos; float slot; };\n"
"struct StaticSlot { float4 q; float4 sc; float4 tn; };\n"
"struct Globals { float4x4 vp; float4 ld[11]; float4 amb; float4 tone; float4 env; float4 envBot; float4 cam; float4 fogC; float4 fogE; };\n"
"struct MatU { float4 matA; float4 matB; float4 matC; float4 emis; float4 matD; float4 matE; };\n"
"struct VOut { float4 pos [[position]]; float3 wpos; float3 wn; float2 uv; float3 tint; float fog; };\n"
"static float3 qrot(float4 q, float3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }\n"
"static float3 aces(float3 c) { return (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14); }\n"
"static float3 tmReinhard(float3 x) { return x / (x + float3(1.0)); }\n"
"static float3 tmCineon(float3 x0) { float3 x = max(x0 - float3(0.004), float3(0.0)); return clamp((x * (6.2 * x + 0.5)) / (x * (6.2 * x + 1.7) + 0.06), float3(0.0), float3(1.0)); }\n"
"static float3 tmAgX(float3 x0) { float3 x = max(x0, float3(1e-6)); float3 v = clamp((log2(x) + float3(12.47393)) / 16.0, float3(0.0), float3(1.0)); v = v * v * (3.0 - 2.0 * v); return pow(v, float3(2.2)); }\n"
"static float3 tmNeutral(float3 c) { float x = min(c.r, min(c.g, c.b)); float offset = x < 0.08 ? x - 6.25 * x * x : 0.04; float3 col = c - float3(offset); float peak = max(col.r, max(col.g, col.b)); float sc = 0.76; if (peak > sc) { float d = 1.0 - sc; float newPeak = 1.0 - d * d / (peak + d - sc); col = col * (newPeak / peak); } return col; }\n"
"vertex VOut vs(uint vid [[vertex_id]], uint iid [[instance_id]],\n"
"               constant Vertex *verts [[buffer(0)]], constant Inst *insts [[buffer(1)]],\n"
"               constant Globals &G [[buffer(2)]], constant MatU &M [[buffer(3)]],\n"
"               constant StaticSlot *S [[buffer(4)]]) {\n"
"  Vertex v = verts[vid];\n"
"  Inst in = insts[iid];\n"
"  int slot = int(in.slot + 0.5);\n"
"  StaticSlot s = S[slot];\n"
"  float3 lp = float3(v.pos);\n"
"  float3 ln = float3(v.nrm);\n"
"  float3 wp = qrot(s.q, lp * s.sc.xyz) + float3(in.ipos);\n"
"  float3 wn = normalize(qrot(s.q, ln));\n"
"  VOut o;\n"
"  o.pos = G.vp * float4(wp, 1.0);\n"
"  o.wpos = wp; o.wn = wn; o.uv = float2(v.uv); o.tint = s.tn.xyz;\n"
"  o.fog = clamp(1.0 - wp.z / 46.0, 0.12, 1.0);\n"
"  return o;\n"
"}\n"
"\n"
"struct FSOut { float4 col [[color(0)]]; };\n"
"// M12 P3: per-pixel lighting in the fragment shader (same formula as the GLSL host)\n"
"fragment FSOut fs(VOut in [[stage_in]], texture2d<float> tex [[texture(0)]], sampler smp [[sampler(0)]],\n"
"                  constant Globals &G [[buffer(0)]], constant MatU &M [[buffer(1)]]) {\n"
"  FSOut o;\n"
"  float3 lit = G.amb.rgb + G.env.w * mix(G.envBot.rgb, G.env.rgb, in.wn.y * 0.5 + 0.5) + G.ld[1].rgb * max(dot(in.wn, G.ld[0].xyz), 0.0);\n"
"  int cnt = int(G.ld[2].x);\n"
"  for (int i = 0; i < 4; i++) {\n"
"    if (i >= cnt) break;\n"
"    float4 lp = G.ld[3 + 2 * i];\n"
"    float4 lc = G.ld[4 + 2 * i];\n"
"    float3 d = lp.xyz - in.wpos;\n"
"    float dist = max(length(d), 0.0001);\n"
"    float att = clamp(1.0 - dist / lp.w, 0.0, 1.0);\n"
"    att *= att;\n"
"    lit += lc.rgb * lc.w * att * max(dot(in.wn, d / dist), 0.0);\n"
"  }\n"
"  float2 uv = in.uv;\n"
"  if (M.matD.x != 0.0 || M.matD.y != 0.0 || M.matD.z != 1.0 || M.matD.w != 1.0 || M.matE.y != 0.0) {\n"
"    float2 c = uv - float2(0.5, 0.5);\n"
"    uv = float2(c.x * M.matE.x - c.y * M.matE.y, c.x * M.matE.y + c.y * M.matE.x) * float2(M.matD.z, M.matD.w) + float2(0.5, 0.5) + float2(M.matD.x, M.matD.y);\n"
"  }\n"
"  if (M.matC.y > 0.0) { if (tex.sample(smp, uv).a < M.matC.y) { discard_fragment(); } }\n"
"  float3 texc = tex.sample(smp, uv).rgb;\n"
"  int kind = int(M.matC.x + 0.5);\n"
"  float3 col;\n"
"  if (kind == 0) {\n"
"    float3 L = normalize(G.ld[0].xyz);\n"
"    float3 H = normalize(L + float3(0.0, 0.0, -1.0));\n"
"    float spec = pow(max(dot(in.wn, H), 0.0), M.matA.w) * M.matB.x;\n"
"    col = in.tint * M.matA.rgb * lit + G.ld[1].rgb * float3(spec);\n"
"    col *= in.fog;\n"
"    col *= texc;\n"
"  } else if (kind == 1) {\n"
"    col = in.tint * M.matA.rgb * texc;\n"
"  } else if (kind == 2) {\n"
"    col = in.tint * M.matA.rgb * lit * texc * in.fog;\n"
"  } else if (kind == 6) {\n"
"    float d = clamp(in.pos.z * 0.5 + 0.5, 0.0, 1.0);\n"
"    col = float3(d);\n"
"  } else if (kind == 7 || kind == 8) {\n"
"    float3 N = in.wn;\n"
"    float3 L = normalize(G.ld[0].xyz);\n"
"    float3 V = normalize(G.cam.xyz - in.wpos);\n"
"    float ndv = max(dot(N, V), 1e-4);\n"
"    float ndl = max(dot(N, L), 0.0);\n"
"    float metal = clamp(M.matB.y, 0.0, 1.0);\n"
"    float rough = clamp(M.matB.z, 0.04, 1.0);\n"
"    float a = rough * rough; float a2 = a * a;\n"
"    float3 albedo = in.tint * M.matA.rgb * texc;\n"
"    float3 F0 = mix(float3(0.04), albedo, metal);\n"
"    float3 kD = (1.0 - F0) * (1.0 - metal);\n"
"    float3 H = normalize(L + V);\n"
"    float ndh = max(dot(N, H), 0.0);\n"
"    float dd = ndh * ndh * (a2 - 1.0) + 1.0;\n"
"    float D = a2 / (3.14159265 * dd * dd);\n"
"    float kk = (rough + 1.0) * (rough + 1.0) / 8.0;\n"
"    float G1 = (ndv / (ndv * (1.0 - kk) + kk)) * (ndl / (ndl * (1.0 - kk) + kk));\n"
"    float vdh = max(dot(V, H), 0.0);\n"
"    float3 F = F0 + (1.0 - F0) * pow(1.0 - vdh, 5.0);\n"
"    float3 specT = (D * G1 * F) / (4.0 * ndv * ndl + 1e-4);\n"
"    float3 amb = G.amb.rgb + G.env.w * mix(G.envBot.rgb, G.env.rgb, N.y * 0.5 + 0.5);\n"
"    col = ((kD * albedo * (1.0 / 3.14159265) + specT) * ndl * G.ld[1].rgb + kD * albedo * amb) * in.fog;\n"
"  } else if (kind == 3) {\n"
"    float ndl = max(dot(in.wn, normalize(G.ld[0].xyz)), 0.0);\n"
"    float band = ndl > 0.85 ? 1.0 : (ndl > 0.55 ? 0.75 : 0.35);\n"
"    col = in.tint * M.matA.rgb * (G.amb.rgb + G.ld[1].rgb * band) * texc * in.fog;\n"
"  } else if (kind == 4) {\n"
"    float2 uv2 = in.wn.xy * 0.5 + 0.5;\n"
"    col = in.tint * tex.sample(smp, uv2).rgb;\n"
"  } else if (kind == 5) {\n"
"    col = in.wn * 0.5 + 0.5;\n"
"  } else {\n"
"    col = in.tint * M.matA.rgb * lit * texc * in.fog;\n"
"  }\n"
"  if (M.emis.w != 0.0) { col = col + M.emis.rgb * M.emis.w; }\n"

"  if (G.fogE.x > 0.0) {\n"
"    float fd = length(G.cam.xyz - in.wpos);\n"
"    float fogF = clamp(1.0 - exp(-G.fogE.x * G.fogE.x * fd * fd), 0.0, 1.0);\n"
"    col = mix(G.fogC.rgb, col, fogF);\n"
"  }\n"
"  if (G.tone.x > 0.5) {\n"
"    col = col * G.tone.y;\n"
"    int tm = int(G.tone.z + 0.5);\n"
"    if (tm == 2) { col = tmReinhard(col); }\n"
"    else if (tm == 3) { col = tmCineon(col); }\n"
"    else if (tm == 4) { col = tmAgX(col); }\n"
"    else if (tm == 5) { col = tmNeutral(col); }\n"
"    else if (tm == 6) { }\n"
"    else { col = aces(col); }\n"
"    col = pow(max(col, float3(0.0)), float3(1.0 / 2.2));\n"
"  }\n"
"  o.col = float4(col, 1.0);\n"
"  return o;\n"
"}\n";

// ── kernel regions (host-allocated; same layout as the wasm host) ───────────
static float *g_state, *g_input, *g_view, *g_dl, *g_geo;

@interface Renderer : NSObject {
@public
  id<MTLDevice> dev;
  id<MTLCommandQueue> queue;
  id<MTLRenderPipelineState> pipe;
  id<MTLSamplerState> smp;
  id<MTLDepthStencilState> dss;
  id<MTLTexture> whiteTex, depthTex;
  MTLPixelFormat fmt;
  id<MTLBuffer> staticBuf, instBuf, globalsBuf;
  // per-mesh
  int meshCount;
  id<MTLBuffer> meshVerts[16], meshIdx[16];
  int meshIcount[16];
}
- (void)setup;
- (void)renderTo:(id<MTLTexture>)target depth:(id<MTLTexture>)depth;
- (NSString *)golden;
@end

@implementation Renderer
- (void)setup {
  dev = MTLCreateSystemDefaultDevice();
  queue = [dev newCommandQueue];
  NSError *err = nil;
  id<MTLLibrary> lib = [dev newLibraryWithSource:[NSString stringWithUTF8String:kMSL] options:nil error:&err];
  if (!lib) { fprintf(stderr, "MSL compile failed: %s\n", [[err description] UTF8String]); exit(2); }
  MTLRenderPipelineDescriptor *pd = [MTLRenderPipelineDescriptor new];
  pd.vertexFunction = [lib newFunctionWithName:@"vs"];
  pd.fragmentFunction = [lib newFunctionWithName:@"fs"];
  pd.colorAttachments[0].pixelFormat = MTLPixelFormatBGRA8Unorm;
  pd.depthAttachmentPixelFormat = MTLPixelFormatDepth32Float;
  pipe = [dev newRenderPipelineStateWithDescriptor:pd error:&err];
  if (!pipe) { fprintf(stderr, "pipeline failed: %s\n", [[err description] UTF8String]); exit(2); }
  fmt = MTLPixelFormatBGRA8Unorm;
  MTLSamplerDescriptor *sd = [MTLSamplerDescriptor new];
  sd.minFilter = MTLSamplerMinMagFilterLinear; sd.magFilter = MTLSamplerMinMagFilterLinear;
  sd.sAddressMode = MTLSamplerAddressModeClampToEdge; sd.tAddressMode = MTLSamplerAddressModeClampToEdge;
  smp = [dev newSamplerStateWithDescriptor:sd];
  MTLDepthStencilDescriptor *dsd = [MTLDepthStencilDescriptor new];
  dsd.depthCompareFunction = MTLCompareFunctionLessEqual;   // matches GL LEQUAL
  dsd.depthWriteEnabled = YES;
  dss = [dev newDepthStencilStateWithDescriptor:dsd];
  // 1x1 white fallback texture
  MTLTextureDescriptor *td = [MTLTextureDescriptor texture2DDescriptorWithPixelFormat:MTLPixelFormatRGBA8Unorm width:1 height:1 mipmapped:NO];
  whiteTex = [dev newTextureWithDescriptor:td];
  uint8_t w[4] = {255, 255, 255, 255};
  [whiteTex replaceRegion:MTLRegionMake2D(0, 0, 1, 1) mipmapLevel:0 withBytes:w bytesPerRow:4];

  staticBuf = [dev newBufferWithLength:ENT_CAP * STATIC_STRIDE * 4 options:MTLResourceStorageModeShared];
  memcpy(staticBuf.contents, g_state + STATIC_BASE, ENT_CAP * STATIC_STRIDE * 4);
  instBuf = [dev newBufferWithLength:ENT_CAP * 4 * 4 options:MTLResourceStorageModeShared];
  globalsBuf = [dev newBufferWithLength:64 + LIGHTS_FLOATS * 4 + 112 options:MTLResourceStorageModeShared];

  meshCount = (int)g_geo[G_MESH_COUNT];
  for (int m = 0; m < meshCount && m < 16; m++) {
    int ho = G_MESH_TBL + m * MESH_HDR;
    int voff = (int)g_geo[ho + MESH_VOFF], vcount = (int)g_geo[ho + MESH_VCOUNT];
    int ioff = (int)g_geo[ho + MESH_IOFF], icount = (int)g_geo[ho + MESH_ICOUNT];
    meshVerts[m] = [dev newBufferWithBytes:g_geo + voff length:vcount * 32 options:MTLResourceStorageModeShared];
    uint16_t *idx = malloc(icount * 2);
    const uint32_t *iw = (const uint32_t *)g_geo + ioff;   // packed u16 lanes
    for (int k = 0; k < icount; k++) idx[k] = (k & 1) ? (uint16_t)(iw[k >> 1] >> 16) : (uint16_t)(iw[k >> 1] & 0xffff);
    meshIdx[m] = [dev newBufferWithBytes:idx length:icount * 2 options:MTLResourceStorageModeShared];
    free(idx);
    meshIcount[m] = icount;
  }
}

- (void)renderTo:(id<MTLTexture>)target depth:(id<MTLTexture>)depth {
  uint32_t n = wl_render(g_state, STATE_FLOATS, g_view, VIEW_FLOATS, g_dl, DRAWLIST_FLOATS, g_geo, GEO_FLOATS);
  // globals: vp + lights
  memcpy(globalsBuf.contents, g_view + V_VP, 16 * 4);
  memcpy((char *)globalsBuf.contents + 64, g_view + V_LIGHTS, LIGHTS_FLOATS * 4);
  { float amb[4] = {0, 0, 0, 0}; memcpy((char *)globalsBuf.contents + 64 + LIGHTS_FLOATS * 4, amb, 16);
    float tone[4] = {0, 1, 0, 0}; memcpy((char *)globalsBuf.contents + 64 + LIGHTS_FLOATS * 4 + 16, tone, 16);
    float env[8] = {0, 0, 0, 0, 0, 0, 0, 0}; memcpy((char *)globalsBuf.contents + 64 + LIGHTS_FLOATS * 4 + 32, env, 32);
    float cam[4] = { g_view[V_EYE], g_view[V_EYE + 1], g_view[V_EYE + 2], 1 }; memcpy((char *)globalsBuf.contents + 64 + LIGHTS_FLOATS * 4 + 64, cam, 16);
    float fogc[8] = { 0, 0, 0, 0, 0, 0, 0, 0 }; memcpy((char *)globalsBuf.contents + 64 + LIGHTS_FLOATS * 4 + 80, fogc, 32); }
  // static dirty band
  int dmin = (int)g_state[H_DIRTY_MIN], dmax = (int)g_state[H_DIRTY_MAX];
  if (dmax > dmin) {
    memcpy((char *)staticBuf.contents + dmin * STATIC_STRIDE * 4,
           g_state + STATIC_BASE + dmin * STATIC_STRIDE, (dmax - dmin) * STATIC_STRIDE * 4);
    g_state[H_DIRTY_MIN] = ENT_CAP;
    g_state[H_DIRTY_MAX] = 0;
  }
  if (n > 0) memcpy(instBuf.contents, g_dl + D_INST, n * INST_STRIDE * 4);

  MTLRenderPassDescriptor *rp = [MTLRenderPassDescriptor renderPassDescriptor];
  rp.colorAttachments[0].texture = target;
  rp.colorAttachments[0].loadAction = MTLLoadActionClear;
  rp.colorAttachments[0].storeAction = MTLStoreActionStore;
  rp.colorAttachments[0].clearColor = MTLClearColorMake(0.043, 0.047, 0.063, 1.0);
  rp.depthAttachment.texture = depth;
  rp.depthAttachment.loadAction = MTLLoadActionClear;
  rp.depthAttachment.storeAction = MTLStoreActionStore;
  rp.depthAttachment.clearDepth = 1.0;
  id<MTLCommandBuffer> cb = [queue commandBuffer];
  id<MTLRenderCommandEncoder> enc = [cb renderCommandEncoderWithDescriptor:rp];
  [enc setRenderPipelineState:pipe];
  [enc setDepthStencilState:dss];
  if (n > 0) {
    int cmds = (int)g_dl[D_CMD_COUNT];
    for (int c = 0; c < cmds; c++) {
      int o = D_CMDS + c * CMD_STRIDE;
      int meshIx = (int)g_dl[o + 1], first = (int)g_dl[o + 3], count = (int)g_dl[o + 4];
      if (meshIx < 0 || meshIx >= meshCount || count <= 0) continue;
      int matIx = (int)g_geo[G_MESH_TBL + meshIx * MESH_HDR + MESH_MAT];
      int mo = G_MAT_TBL + matIx * MAT_HDR;
      float matU[24] = { g_geo[mo + MAT_R], g_geo[mo + MAT_G], g_geo[mo + MAT_B],
                        g_geo[mo + MAT_SPEC_POW], g_geo[mo + MAT_SPEC_INT], 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
                        0, 0, 1, 1, 1, 0, 0, 0 };
      [enc setVertexBuffer:meshVerts[meshIx] offset:0 atIndex:0];
      [enc setVertexBuffer:instBuf offset:(NSUInteger)(first * 16) atIndex:1];
      [enc setVertexBytes:globalsBuf.contents length:352 atIndex:2];
      [enc setVertexBytes:matU length:96 atIndex:3];
      [enc setVertexBuffer:staticBuf offset:0 atIndex:4];
      [enc setFragmentBytes:globalsBuf.contents length:352 atIndex:0];
      [enc setFragmentBytes:matU length:96 atIndex:1];
      [enc setFragmentTexture:whiteTex atIndex:0];
      [enc setFragmentSamplerState:smp atIndex:0];
      [enc drawIndexedPrimitives:MTLPrimitiveTypeTriangle indexCount:meshIcount[meshIx]
                      indexType:MTLIndexTypeUInt16 indexBuffer:meshIdx[meshIx] indexBufferOffset:0
                     instanceCount:count];
    }
  }
  [enc endEncoding];
  [cb commit];
  [cb waitUntilCompleted];
}

- (NSString *)golden {
  int W = 256, H = 256;
  MTLTextureDescriptor *td = [MTLTextureDescriptor texture2DDescriptorWithPixelFormat:MTLPixelFormatBGRA8Unorm width:W height:H mipmapped:NO];
  td.usage = MTLTextureUsageRenderTarget;
  td.storageMode = MTLStorageModePrivate;
  td.resourceOptions = MTLResourceStorageModePrivate;
  id<MTLTexture> tex = [dev newTextureWithDescriptor:td];
  MTLTextureDescriptor *dd = [MTLTextureDescriptor texture2DDescriptorWithPixelFormat:MTLPixelFormatDepth32Float width:W height:H mipmapped:NO];
  dd.usage = MTLTextureUsageRenderTarget;
  dd.storageMode = MTLStorageModePrivate;
  id<MTLTexture> depth = [dev newTextureWithDescriptor:dd];
  float saveAspect = g_view[V_ASPECT];
  g_view[V_ASPECT] = (float)W / (float)H;
  wl_reset(g_state, STATE_FLOATS, 1.0f);
  for (int i = 0; i < 60; i++) {
    wl_step(g_state, STATE_FLOATS, g_input, INPUT_FLOATS, 0.0167f, g_geo, GEO_FLOATS);
    [self renderTo:tex depth:depth];
  }
  int bpr = W * 4;
  id<MTLBuffer> rb = [dev newBufferWithLength:bpr * H options:MTLResourceStorageModeShared];
  id<MTLCommandBuffer> cb = [queue commandBuffer];
  id<MTLBlitCommandEncoder> bl = [cb blitCommandEncoder];
  [bl copyFromTexture:tex sourceSlice:0 sourceLevel:0 sourceOrigin:MTLOriginMake(0, 0, 0)
             sourceSize:MTLSizeMake(W, H, 1) toBuffer:rb destinationOffset:0
      destinationBytesPerRow:bpr destinationBytesPerImage:bpr * H];
  [bl endEncoding];
  [cb commit];
  [cb waitUntilCompleted];
  const uint8_t *px = (const uint8_t *)rb.contents;
  uint64_t h = 0xcbf29ce484222325ULL;
  for (int y = H - 1; y >= 0; y--) {          // bottom-up like gl.readPixels
    const uint8_t *row = px + y * bpr;
    for (int x = 0; x < W * 4; x += 4) {
      h = (h ^ row[x + 2]) * 0x100000001b3ULL;
      h = (h ^ row[x + 1]) * 0x100000001b3ULL;
      h = (h ^ row[x + 0]) * 0x100000001b3ULL;
      h = (h ^ row[x + 3]) * 0x100000001b3ULL;
    }
  }
  g_view[V_ASPECT] = saveAspect;
  wl_reset(g_state, STATE_FLOATS, 1.0f);
  char buf[64];
  snprintf(buf, sizeof buf, "0x%llx", (unsigned long long)h);
  return [NSString stringWithUTF8String:buf];
}
@end

// ── window ──────────────────────────────────────────────────────────────────
@interface MetalView : NSView
@property (nonatomic, strong) Renderer *renderer;
@end
@implementation MetalView
- (CALayer *)makeBackingLayer { return [CAMetalLayer layer]; }
- (BOOL)acceptsFirstResponder { return YES; }
- (void)flagsChanged:(NSEvent *)e {}
- (void)setKey:(uint32_t)bit down:(BOOL)down {
  if (down) g_input[I_KEYS] = (float)((uint32_t)g_input[I_KEYS] | bit);
  else g_input[I_KEYS] = (float)((uint32_t)g_input[I_KEYS] & ~bit);
}
- (void)keyDown:(NSEvent *)e {
  switch ([e keyCode]) {
    case 123: case 0:  [self setKey:KEY_LEFT down:YES]; break;    // left arrow / A
    case 124: case 2:  [self setKey:KEY_RIGHT down:YES]; break;   // right arrow / D
    case 15:           [self setKey:KEY_RESTART down:YES]; break; // R
    default: break;
  }
}
- (void)keyUp:(NSEvent *)e {
  switch ([e keyCode]) {
    case 123: case 0:  [self setKey:KEY_LEFT down:NO]; break;
    case 124: case 2:  [self setKey:KEY_RIGHT down:NO]; break;
    case 15:           [self setKey:KEY_RESTART down:NO]; break;
    default: break;
  }
}
@end

int main(int argc, char **argv) {
  @autoreleasepool {
    g_state = calloc(STATE_FLOATS, 4);
    g_input = calloc(INPUT_FLOATS, 4);
    g_view  = calloc(VIEW_FLOATS, 4);
    g_dl    = calloc(DRAWLIST_FLOATS, 4);
    g_geo   = calloc(GEO_FLOATS, 4);
    if (!g_state || !g_input || !g_view || !g_dl || !g_geo) { fprintf(stderr, "oom\n"); return 1; }
    setbuf(stdout, NULL);
    printf("weblood native — wl_version=%u\n", wl_version());
    wl_geo_build(g_geo, GEO_FLOATS);
    // camera (eye, target, up, fov, aspect, near, far)
    float eye[3] = {0, 1.0f, -4.0f}, tgt[3] = {0, 0.3f, 10.0f}, up[3] = {0, 1, 0};
    memcpy(g_view + V_EYE, eye, 12); memcpy(g_view + V_TARGET, tgt, 12); memcpy(g_view + V_UP, up, 12);
    g_view[V_FOV] = 1.0472f; g_view[V_ASPECT] = 900.0f / 600.0f; g_view[V_NEAR] = 0.3f; g_view[V_FAR] = 60.0f;
    g_state[H_SEED] = 1.0f;

    Renderer *r = [Renderer new];
    [r setup];
    wl_reset(g_state, STATE_FLOATS, 1.0f);

    // self-check: golden image hash must match the web pins (0x92cd3d0bb5ac71bd)
    NSString *g = [r golden];
    BOOL match = [g isEqualToString:@"0x92cd3d0bb5ac71bd"];
    printf("GOLDEN native=%s web-pin=0x92cd3d0bb5ac71bd match=%s\n", [g UTF8String], match ? "YES" : "NO");
    fflush(stdout);

    if (argc > 1 && strcmp(argv[1], "--golden-only") == 0) return match ? 0 : 3;

    [NSApplication sharedApplication];
    [NSApp setActivationPolicy:NSApplicationActivationPolicyRegular];
    NSWindow *win = [[NSWindow alloc] initWithContentRect:NSMakeRect(200, 200, 900, 600)
                                                styleMask:(NSWindowStyleMaskTitled | NSWindowStyleMaskClosable)
                                                  backing:NSBackingStoreBuffered defer:NO];
    [win setTitle:@"weblood native — Metal (ABI 7) — arrows/A-D steer, R restart"];
    MetalView *v = [[MetalView alloc] initWithFrame:NSMakeRect(0, 0, 900, 600)];
    v.renderer = r;
    [v setWantsLayer:YES];
    CAMetalLayer *layer = (CAMetalLayer *)v.layer;
    layer.device = r->dev;
    layer.pixelFormat = MTLPixelFormatBGRA8Unorm;
    layer.opaque = YES;
    layer.frame = v.bounds;
    layer.contentsScale = 1.0;
    layer.drawableSize = CGSizeMake(900, 600);
    [win setContentView:v];
    [win makeKeyAndOrderFront:nil];
    [NSApp activateIgnoringOtherApps:YES];
    [win makeFirstResponder:v];

    MTLTextureDescriptor *dd = [MTLTextureDescriptor texture2DDescriptorWithPixelFormat:MTLPixelFormatDepth32Float width:900 height:600 mipmapped:NO];
    dd.usage = MTLTextureUsageRenderTarget;
    dd.storageMode = MTLStorageModePrivate;
    id<MTLTexture> depth = [r->dev newTextureWithDescriptor:dd];

    __block long frames = 0;
    NSTimer *timer = [NSTimer scheduledTimerWithTimeInterval:1.0 / 60.0 repeats:YES block:^(NSTimer *t) {
      wl_step(g_state, STATE_FLOATS, g_input, INPUT_FLOATS, 0.0167f, g_geo, GEO_FLOATS);
      id<CAMetalDrawable> drawable = [layer nextDrawable];
      if (!drawable) { if (frames % 60 == 0) printf("no drawable (frame %ld)\n", frames); return; }
      if (frames % 60 == 0) printf("frame %ld\n", frames);
      [r renderTo:drawable.texture depth:depth];
      [drawable present];
      frames++;
      if (frames % 15 == 0) {
        [win setTitle:[NSString stringWithFormat:@"weblood native — dist %.0f  speed %.1f  visible %.0f  frame %ld  (arrows/A-D, R)",
                       g_state[H_DIST], g_state[H_SPEED], g_state[H_VISIBLE], frames]];
      }
    }];
    (void)timer;
    [NSApp run];
  }
  return 0;
}
