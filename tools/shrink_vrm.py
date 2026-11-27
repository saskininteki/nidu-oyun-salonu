"""VRM (GLB) içindeki büyük dokuları küçültür; model, kemikler, ifadeler, saç fiziği aynen kalır.

Kullanım:  python tools/shrink_vrm.py <girdi.vrm> <çıktı.vrm> [en_büyük_kenar=1024]
Yalnız PNG/JPEG dokuların boyutu değişir; tüm bufferView'lar yeniden sıralanıp hizalanır.
Küçültme Windows'un System.Drawing'i ile yapılır (tools/resize_png.ps1), ek paket gerekmez.
"""
import json
import struct
import subprocess
import sys
import tempfile
from pathlib import Path

src, dst = Path(sys.argv[1]), Path(sys.argv[2])
MAX = int(sys.argv[3]) if len(sys.argv) > 3 else 1024
PS1 = Path(__file__).with_name('resize_png.ps1')

b = src.read_bytes()
magic, version, _ = struct.unpack_from('<4sII', b, 0)
assert magic == b'glTF' and version == 2, 'GLB 2.0 bekleniyor'
jlen, jtype = struct.unpack_from('<I4s', b, 12)
assert jtype == b'JSON'
gltf = json.loads(b[20:20 + jlen])
blen, btype = struct.unpack_from('<I4s', b, 20 + jlen)
assert btype == b'BIN\x00'
binbuf = b[28 + jlen:28 + jlen + blen]
assert len(gltf['buffers']) == 1


def png_size(data):
    if data[:8] == b'\x89PNG\r\n\x1a\n':
        return struct.unpack('>II', data[16:24])
    return None


views = gltf['bufferViews']

# --- Kullanılmayan yüz şekillerini (morph target) çıkar ---------------------------------
# Oyun yalnız bu ifadeleri kullanır (characters.js: EXPR ve göz kırpma). Diğer ifadelerin
# (kızgın, ağız harfleri…) şekilleri silinir; o ifadeler boş kalır ama dosya geçerli olur.
KEEP_EXPR = {'happy', 'sad', 'relaxed', 'surprised', 'blink', 'blinkLeft', 'blinkRight'}
if '--keep-all-morphs' not in sys.argv:
    vrm = gltf.get('extensions', {}).get('VRMC_vrm', {})
    exprs = {**vrm.get('expressions', {}).get('preset', {}), **vrm.get('expressions', {}).get('custom', {})}
    node_mesh = {i: n['mesh'] for i, n in enumerate(gltf['nodes']) if 'mesh' in n}
    keep = {}  # mesh -> set(target index)
    for name, e in exprs.items():
        for bnd in e.get('morphTargetBinds', []):
            if name in KEEP_EXPR:
                keep.setdefault(node_mesh[bnd['node']], set()).add(bnd['index'])
    remap = {}
    for mi, mesh in enumerate(gltf['meshes']):
        n = len(mesh['primitives'][0].get('targets', []))
        if not n:
            continue
        kept = sorted(keep.get(mi, set()))
        remap[mi] = {old: new for new, old in enumerate(kept)}
        for p in mesh['primitives']:
            if 'targets' in p:
                p['targets'] = [p['targets'][i] for i in kept]
                if not p['targets']:
                    del p['targets']
            if 'targetNames' in p.get('extras', {}):
                p['extras']['targetNames'] = [p['extras']['targetNames'][i] for i in kept]
        if 'weights' in mesh:
            mesh['weights'] = [mesh['weights'][i] for i in kept]
            if not mesh['weights']:
                del mesh['weights']
        if 'targetNames' in mesh.get('extras', {}):
            mesh['extras']['targetNames'] = [mesh['extras']['targetNames'][i] for i in kept]
        print(f'  {mesh.get("name")}: {n} yüz şekli -> {len(kept)}')
    for name, e in exprs.items():
        binds = []
        for bnd in e.get('morphTargetBinds', []):
            m = node_mesh[bnd['node']]
            if bnd['index'] in remap.get(m, {}):
                binds.append({**bnd, 'index': remap[m][bnd['index']]})
        if 'morphTargetBinds' in e:
            e['morphTargetBinds'] = binds

    # artık kimsenin kullanmadığı accessor'ları ve bufferView'ları at, numaraları yenile
    used_acc = set()
    for mesh in gltf['meshes']:
        for p in mesh['primitives']:
            used_acc.update(p['attributes'].values())
            if 'indices' in p:
                used_acc.add(p['indices'])
            for t in p.get('targets', []):
                used_acc.update(t.values())
    for s in gltf.get('skins', []):
        if 'inverseBindMatrices' in s:
            used_acc.add(s['inverseBindMatrices'])
    for an in gltf.get('animations', []):
        for smp in an['samplers']:
            used_acc.update([smp['input'], smp['output']])
    acc_map = {old: new for new, old in enumerate(sorted(used_acc))}
    gltf['accessors'] = [gltf['accessors'][i] for i in sorted(used_acc)]
    for mesh in gltf['meshes']:
        for p in mesh['primitives']:
            p['attributes'] = {k: acc_map[v] for k, v in p['attributes'].items()}
            if 'indices' in p:
                p['indices'] = acc_map[p['indices']]
            for t in p.get('targets', []):
                for k in t:
                    t[k] = acc_map[t[k]]
    for s in gltf.get('skins', []):
        if 'inverseBindMatrices' in s:
            s['inverseBindMatrices'] = acc_map[s['inverseBindMatrices']]
    for an in gltf.get('animations', []):
        for smp in an['samplers']:
            smp['input'], smp['output'] = acc_map[smp['input']], acc_map[smp['output']]
    used_bv = {a['bufferView'] for a in gltf['accessors'] if 'bufferView' in a}
    for a in gltf['accessors']:
        sp = a.get('sparse')
        if sp:
            used_bv.update([sp['indices']['bufferView'], sp['values']['bufferView']])
    used_bv.update(im['bufferView'] for im in gltf.get('images', []) if 'bufferView' in im)
    bv_map = {old: new for new, old in enumerate(sorted(used_bv))}
    old_views = views
    gltf['bufferViews'] = views = [old_views[i] for i in sorted(used_bv)]
    for a in gltf['accessors']:
        if 'bufferView' in a:
            a['bufferView'] = bv_map[a['bufferView']]
        sp = a.get('sparse')
        if sp:
            sp['indices']['bufferView'] = bv_map[sp['indices']['bufferView']]
            sp['values']['bufferView'] = bv_map[sp['values']['bufferView']]
    for im in gltf.get('images', []):
        if 'bufferView' in im:
            im['bufferView'] = bv_map[im['bufferView']]

chunks = []
for v in views:
    off = v.get('byteOffset', 0)
    chunks.append(bytes(binbuf[off:off + v['byteLength']]))

img_views = {im['bufferView']: im for im in gltf.get('images', []) if 'bufferView' in im}
saved = 0
with tempfile.TemporaryDirectory() as td:
    for vi, im in img_views.items():
        data = chunks[vi]
        size = png_size(data)
        if not size or max(size) <= MAX or im.get('mimeType') != 'image/png':
            continue
        a, o = Path(td) / f'{vi}.png', Path(td) / f'{vi}-k.png'
        a.write_bytes(data)
        subprocess.run(['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', str(PS1),
                        '-In', str(a), '-Out', str(o), '-Max', str(MAX)], check=True)
        new = o.read_bytes()
        if len(new) < len(data):
            saved += len(data) - len(new)
            chunks[vi] = new
            print(f'  doku {vi}: {size[0]}x{size[1]} -> {png_size(new)[0]}x{png_size(new)[1]}  {len(data)//1024} KB -> {len(new)//1024} KB')

# BIN'i yeniden kur (her bufferView 4 bayta hizalı; vertex verisi için gerekli)
out = bytearray()
for v, data in zip(views, chunks):
    while len(out) % 4:
        out.append(0)
    v['byteOffset'] = len(out)
    v['byteLength'] = len(data)
    out += data
while len(out) % 4:
    out.append(0)
gltf['buffers'][0]['byteLength'] = len(out)

js = json.dumps(gltf, separators=(',', ':'), ensure_ascii=False).encode('utf-8')
while len(js) % 4:
    js += b' '
total = 12 + 8 + len(js) + 8 + len(out)
glb = struct.pack('<4sII', b'glTF', 2, total) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(out), b'BIN\x00') + bytes(out)
dst.write_bytes(glb)
print(f'{src.name}: {len(b)/1e6:.1f} MB -> {len(glb)/1e6:.1f} MB (dokularda {saved/1e6:.1f} MB kazanç)')
