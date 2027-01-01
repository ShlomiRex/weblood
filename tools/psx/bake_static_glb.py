#!/usr/bin/env python3
"""Bake a skinned/animated GLB into a static bind-pose GLB (no skins/animations/joint attrs).
glTF stores skinned mesh POSITION in the bind pose, so dropping JOINTS_0/WEIGHTS_0 + skins +
animations leaves a valid static mesh with identical geometry, UVs, materials and textures.
Usage: bake_static_glb.py <in.glb> <out.glb>"""
import json, struct, sys

def bake(src, dst):
    b = open(src, 'rb').read()
    magic, ver, total = struct.unpack_from('<4sII', b, 0)
    assert magic == b'glTF' and ver == 2, 'not GLB2'
    off = 12; jlen = 0; j = None; bin_chunk = b''
    while off + 8 <= total:
        ln, typ = struct.unpack_from('<II', b, off)
        data = b[off + 8: off + 8 + ln]
        if typ == 0x4E4F534A: j = json.loads(data)
        elif typ == 0x004E4942: bin_chunk = data
        off += 8 + ln
    assert j is not None
    for k in ('skins', 'animations'):
        j.pop(k, None)
    for n in j.get('nodes', []):
        n.pop('skin', None)
    for m in j.get('meshes', []):
        for p in m.get('primitives', []):
            a = p.get('attributes', {})
            for k in ('JOINTS_0', 'JOINTS_1', 'WEIGHTS_0', 'WEIGHTS_1'):
                a.pop(k, None)
    # keep the same buffers/accessors/bufferViews (unused data stays but stays valid)
    jb = json.dumps(j, separators=(',', ':')).encode('utf-8')
    jb += b' ' * ((4 - len(jb) % 4) % 4)
    bb = bin_chunk + b'\x00' * ((4 - len(bin_chunk) % 4) % 4)
    total = 12 + 8 + len(jb) + 8 + len(bb)
    with open(dst, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, total))
        f.write(struct.pack('<II', len(jb), 0x4E4F534A)); f.write(jb)
        f.write(struct.pack('<II', len(bb), 0x004E4942)); f.write(bb)
    print(f'{src} -> {dst}  {len(b)} -> {total} bytes  (skins removed, static bind pose)')

if __name__ == '__main__':
    bake(sys.argv[1], sys.argv[2])
