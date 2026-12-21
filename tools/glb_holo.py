"""Convierte el GLB de una nave (exportado de los archivos del juego con StarBreaker)
en el modelo compacto que pinta el holograma 3D del modo VS (docs/holo3d.js).

Uso: python glb_holo.py nave.glb salida.pnv [--tris 150000]

Formato .pnv (little endian, todo junto y comprimido con gzip):
  'PNV1', u32 vertices, u32 triangulos, f32 min[3], f32 max[3]
  int16 posicion[v*3] (cuantizada en la caja), relleno a 4 bytes
  int8 normal[v*4]
  indices uint16 (si v <= 65535) o uint32 [t*3]
Solo geometria: sin texturas ni materiales. El holograma es de un color.
"""
import gzip, json, struct, sys
import numpy as np

CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def leer_glb(path):
    b = open(path, 'rb').read()
    mag, ver, ln = struct.unpack_from('<III', b, 0)
    assert mag == 0x46546C67, 'no es un GLB'
    p, js, bin_ = 12, None, b''
    while p < ln:
        cl, ct = struct.unpack_from('<II', b, p)
        c = b[p + 8:p + 8 + cl]
        if ct == 0x4E4F534A:
            js = json.loads(c)
        elif ct == 0x004E4942:
            bin_ = c
        p += 8 + cl
    return js, bin_


def accesor(g, bin_, i):
    a = g['accessors'][i]
    t, n, cnt = CT[a['componentType']], NC[a['type']], a['count']
    if 'bufferView' not in a:
        return np.zeros((cnt, n), t)
    bv = g['bufferViews'][a['bufferView']]
    off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    sz = np.dtype(t).itemsize
    st = bv.get('byteStride') or sz * n
    raw = np.frombuffer(bin_, np.uint8, count=st * (cnt - 1) + sz * n, offset=off)
    out = np.lib.stride_tricks.as_strided(raw, shape=(cnt, n * sz), strides=(st, 1)).copy().view(t).reshape(cnt, n)
    if a.get('normalized'):
        out = out.astype(np.float32) / float(np.iinfo(t).max)
    return out


def matriz(nd):
    if 'matrix' in nd:
        return np.array(nd['matrix'], np.float64).reshape(4, 4).T
    t = nd.get('translation', [0, 0, 0]); r = nd.get('rotation', [0, 0, 0, 1]); s = nd.get('scale', [1, 1, 1])
    x, y, z, w = r
    R = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                  [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                  [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
    M = np.eye(4); M[:3, :3] = R * np.array(s); M[:3, 3] = t
    return M


def juntar(g, bin_):
    """Aplana la escena: todas las mallas con su transformacion, en un solo monton de triangulos."""
    P, F, nv = [], [], 0
    cache = {}
    def acc(i):
        if i not in cache:
            cache[i] = accesor(g, bin_, i)
        return cache[i]
    escena = g['scenes'][g.get('scene', 0)]
    pila = [(n, np.eye(4)) for n in escena['nodes']]
    while pila:
        ni, M0 = pila.pop()
        nd = g['nodes'][ni]
        M = M0 @ matriz(nd)
        mats = [M]
        ins = nd.get('extensions', {}).get('EXT_mesh_gpu_instancing')
        if ins:
            at = ins['attributes']
            k = None
            for nom in ('TRANSLATION', 'ROTATION', 'SCALE'):
                if nom in at:
                    k = len(accesor(g, bin_, at[nom])); break
            T = accesor(g, bin_, at['TRANSLATION']) if 'TRANSLATION' in at else np.zeros((k, 3))
            Rq = accesor(g, bin_, at['ROTATION']) if 'ROTATION' in at else np.tile([0, 0, 0, 1.0], (k, 1))
            S = accesor(g, bin_, at['SCALE']) if 'SCALE' in at else np.ones((k, 3))
            mats = [M @ matriz({'translation': list(T[i]), 'rotation': list(Rq[i]), 'scale': list(S[i])}) for i in range(k)]
        if 'mesh' in nd:
            for pr in g['meshes'][nd['mesh']]['primitives']:
                if pr.get('mode', 4) != 4 or 'POSITION' not in pr['attributes']:
                    continue
                pos = acc(pr['attributes']['POSITION'])
                f = (acc(pr['indices']).reshape(-1) if 'indices' in pr else np.arange(len(pos))).astype(np.int64)
                f = f[:len(f) // 3 * 3]
                # muchas piezas comparten una lista de vertices enorme: solo se cogen los que usa esta pieza
                u, inv = np.unique(f, return_inverse=True)
                v = pos[u].astype(np.float64)
                f = inv.reshape(-1, 3)
                for Mi in mats:
                    w = v @ Mi[:3, :3].T + Mi[:3, 3]
                    P.append(w.astype(np.float32)); F.append((f + nv).astype(np.int64)); nv += len(w)
        for c in nd.get('children', []):
            pila.append((c, M))
    if not P:
        raise SystemExit('el GLB no tiene mallas')
    return np.concatenate(P), np.concatenate(F)


def soldar(P, F, paso):
    # une vertices repetidos (misma posicion redondeada); clave de 21 bits por eje en un solo int64
    q = np.floor((P - P.min(0)) / paso + 0.5).astype(np.int64)
    q = np.minimum(q, (1 << 21) - 1)
    clave = (q[:, 0] << 42) | (q[:, 1] << 21) | q[:, 2]
    _, idx, inv = np.unique(clave, return_index=True, return_inverse=True)
    F = inv.reshape(-1)[F]
    F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]
    return P[idx], F


def normales(P, F):
    n = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    N = np.zeros_like(P)
    for k in range(3):
        np.add.at(N, F[:, k], n)
    l = np.linalg.norm(N, axis=1, keepdims=True); l[l == 0] = 1
    return N / l


def main():
    src, dst = sys.argv[1], sys.argv[2]
    tris = int(sys.argv[sys.argv.index('--tris') + 1]) if '--tris' in sys.argv else 150000
    g, bin_ = leer_glb(src)
    P, F = juntar(g, bin_)
    lo, hi = P.min(0), P.max(0)
    P, F = soldar(P, F, max(hi - lo) / 20000)
    t0 = len(F)
    if len(F) > tris:
        import fast_simplification
        P, F = fast_simplification.simplify(P.astype(np.float32), F.astype(np.int32), 1 - tris / len(F))
        P = P.astype(np.float64); F = F.astype(np.int64)
        for agg in (9, 12):  # naves con muchas piezas sueltas: otra pasada mas agresiva
            if len(F) <= tris * 1.2:
                break
            P, F = fast_simplification.simplify(P.astype(np.float32), F.astype(np.int32), 1 - tris / len(F), agg=agg)
            P = P.astype(np.float64); F = F.astype(np.int64)
    N = normales(P, F)
    lo, hi = P.min(0), P.max(0)
    q = np.round((P - lo) / np.maximum(hi - lo, 1e-9) * 65535 - 32768).clip(-32768, 32767).astype('<i2')
    n8 = np.zeros((len(N), 4), np.int8); n8[:, :3] = np.round(N * 127)
    pos = q.tobytes(); pos += b'\0' * (-len(pos) % 4)
    ind = F.astype('<u2' if len(P) <= 65535 else '<u4').tobytes()
    out = b'PNV1' + struct.pack('<II6f', len(P), len(F), *lo, *hi) + pos + n8.tobytes() + ind
    open(dst, 'wb').write(gzip.compress(out, 9, mtime=0))
    print(f'{src}: {t0} triangulos -> {len(F)}, {len(P)} vertices, {len(out) // 1024} KB -> '
          f'{len(gzip.compress(out, 9, mtime=0)) // 1024} KB comprimido, tamaño {np.round(hi - lo, 1).tolist()} m')


if __name__ == '__main__':
    main()
