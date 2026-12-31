#!/usr/bin/env python3
"""Quantization measurement (Phase 4.3) — upload bytes vs precision.

Reads examples/04-gltf-model/model.gltf + model.bin and for every mesh computes:
  - current f32 vertex size (pos3+nrm3+uv2 = 32 B/vertex)
  - u16-normalized packed vertex size (8 x u16 = 16 B/vertex)
  - worst-case position error: half a quantization step = extent / 65535 / 2
  - max relative normal error for i16 normals: 1/32767
  - f16 (IEEE half) worst relative error ~ 2^-11 per component
Run: python3 bench/quantize-measure.py
"""
import json, struct, math, os

HERE = os.path.dirname(os.path.abspath(__file__))
MODEL = os.path.join(HERE, '..', 'examples', '04-gltf-model')
gltf = json.load(open(os.path.join(MODEL, 'model.gltf')))
bin_ = open(os.path.join(MODEL, 'model.bin'), 'rb').read()

def read_vec3(acc_i):
    acc = gltf['accessors'][acc_i]
    bv = gltf['bufferViews'][acc['bufferView']]
    off = bv.get('byteOffset', 0) + acc.get('byteOffset', 0)
    n = acc['count']
    return [struct.unpack_from('<3f', bin_, off + i * 12) for i in range(n)]

tot_f32 = tot_q16 = 0
print(f"{'mesh':<8}{'verts':>6}{'f32 B':>8}{'u16 B':>8}{'save':>8}{'pos err(u16)':>14}{'nrm err(i16)':>14}")
for mesh in gltf['meshes']:
    for prim in mesh['primitives']:
        pos = read_vec3(prim['attributes']['POSITION'])
        n = len(pos)
        f32 = n * 32                      # pos3+nrm3+uv2 f32
        q16 = n * 16                      # same attrs as u16/i16
        ext = [max(p[i] for p in pos) - min(p[i] for p in pos) for i in range(3)]
        pos_err = max(e for e in ext) / 65535.0 / 2.0
        nrm_err = 1.0 / 32767.0
        tot_f32 += f32; tot_q16 += q16
        print(f"{mesh.get('name','?'):<8}{n:>6}{f32:>8}{q16:>8}{f32-q16:>8}{pos_err:>14.2e}{nrm_err:>14.2e}")
print(f"{'TOTAL':<8}{'':>6}{tot_f32:>8}{tot_q16:>8}{tot_f32-tot_q16:>8}")
print("\ninterpretation:")
print(f"  packed u16 vertex saves {(1 - tot_q16 / tot_f32) * 100:.0f}% of vertex upload bytes")
print("  real-world model (100k verts, 3.2 MB f32 -> 1.6 MB u16) saves ~1.6 MB one-time upload")
print("  PER-FRAME cost is unaffected: instancing re-sends 16 B/instance, meshes upload once.")
print("  comparable error: f16 position ~ magnitude * 2^-11 (~5e-4 relative) vs u16 ~ extent / 1.3e5 absolute")
print("  verdict: measurable win for large static meshes only; engine frame budgets are instance-bound,")
print("           so runtime u16 vertex path stays deferred (needs a second shader/program + header fields).")
