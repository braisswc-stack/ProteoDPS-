"""Lector del Data.p4k de Star Citizen.

Soporta los dos formatos que usa CIG:
  * ZIP64 con campos extra propios (0x5000, 0x5002 = cifrado, 0x5003), Zstandard (método 100).
  * «v2»: directorio propio al final del archivo (pie de 175 bytes que termina en 02 00 'Jiji').
Las entradas cifradas usan AES-128-CBC con la clave pública de CIG (la misma que unp4k y StarBreaker).

Formato tomado de StarBreaker (crates/starbreaker-p4k) y unp4k.
"""
import os
import struct
import zlib
from dataclasses import dataclass

try:
    import zstandard
except ImportError:  # se avisa al leer, no al importar
    zstandard = None

AES_KEY = bytes([0x5E, 0x7A, 0x20, 0x02, 0x30, 0x2E, 0xEB, 0x1A, 0x3B, 0xB6, 0x17, 0xC3, 0x0F, 0xDE, 0x1E, 0x47])

EOCD_SIG = 0x06054B50
ZIP64_LOC_SIG = 0x07064B50
EOCD64_SIG = 0x06064B50
CDIR_SIG = 0x02014B50
LOCAL_SIGS = (0x04034B50, 0x14034B50)
V2_FOOTER = 175
V2_ENTRY = 204
V2_MAGIC = bytes([2, 0, 0x4A, 0x69, 0x6A, 0x69])


class P4kError(Exception):
    pass


@dataclass
class Entry:
    name: str            # con '/' como separador
    compressed_size: int
    uncompressed_size: int
    method: int          # 0 sin comprimir, 8 deflate, 100 zstd
    encrypted: bool
    offset: int          # cabecera local (ZIP) o inicio de los datos (v2)
    local_header: bool
    crc32: int


def _aes_decrypt(data: bytes) -> bytes:
    try:
        from Crypto.Cipher import AES  # pycryptodome
        out = AES.new(AES_KEY, AES.MODE_CBC, bytes(16)).decrypt(data)
    except ImportError:
        try:
            from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
        except ImportError as e:
            raise P4kError('Para entradas cifradas instala pycryptodome: pip install pycryptodome') from e
        d = Cipher(algorithms.AES(AES_KEY), modes.CBC(bytes(16))).decryptor()
        out = d.update(data) + d.finalize()
    return out.rstrip(b'\0')  # CIG rellena con ceros, no PKCS7


class P4k:
    def __init__(self, path):
        self.path = str(path)
        self.f = open(self.path, 'rb')
        self.size = os.fstat(self.f.fileno()).st_size
        self.entries = self._read_directory()
        self._by_name = {e.name.lower(): e for e in self.entries}

    def close(self):
        self.f.close()

    def __enter__(self):
        return self

    def __exit__(self, *a):
        self.close()

    # ---------- directorio ----------
    def _pread(self, off, n):
        self.f.seek(off)
        b = self.f.read(n)
        if len(b) != n:
            raise P4kError(f'Archivo truncado leyendo {n} bytes en {off}')
        return b

    def _read_directory(self):
        tail_n = min(self.size, 22 + 65535 + 56 + 20)
        tail_off = self.size - tail_n
        tail = self._pread(tail_off, tail_n)
        if len(tail) >= V2_FOOTER and tail.endswith(V2_MAGIC):
            return self._read_v2(tail)
        return self._read_zip(tail, tail_off)

    def _read_v2(self, tail):
        ft = tail[-V2_FOOTER:]
        count, = struct.unpack_from('<Q', ft, 0)
        dir_off, dir_size = struct.unpack_from('<QQ', ft, 16)
        names_off, names_size = struct.unpack_from('<QQ', ft, 40)
        if count * V2_ENTRY != dir_size:
            raise P4kError('p4k v2: el tamaño del directorio no cuadra con el número de entradas')
        end = self.size - V2_FOOTER
        if dir_off + dir_size > end or names_off + names_size > end:
            raise P4kError('p4k v2: directorio fuera del archivo')
        d = self._pread(dir_off, dir_size)
        names = self._pread(names_off, names_size)
        out = []
        for i in range(count):
            b = i * V2_ENTRY
            method, _t, _d, crc = struct.unpack_from('<HHHI', d, b)
            csize, usize, off, noff = struct.unpack_from('<QQQQ', d, b + 10)
            enc, = struct.unpack_from('<H', d, b + 10 + 32 + 128)
            z = names.index(b'\0', noff)
            name = names[noff:z].decode('utf-8').replace('\\', '/')
            out.append(Entry(name, csize, usize, method, enc == 1, off, False, crc))
        return out

    def _read_zip(self, tail, tail_off):
        i = tail.rfind(struct.pack('<I', EOCD_SIG))
        if i < 0:
            raise P4kError('No parece un Data.p4k: no hay fin de directorio ZIP ni pie v2')
        (_sig, disk, sdisk, n_disk, n_tot, cd_size, cd_off, _cl) = struct.unpack_from('<IHHHHIIH', tail, i)
        zip64 = 0xFFFF in (disk, sdisk, n_disk, n_tot) or 0xFFFFFFFF in (cd_size, cd_off)
        if zip64:
            j = tail.rfind(struct.pack('<I', ZIP64_LOC_SIG), 0, i)
            if j < 0:
                raise P4kError('ZIP64 sin localizador')
            _s, _d, e64_abs, _t = struct.unpack_from('<IIQI', tail, j)
            r = e64_abs - tail_off
            if not (0 <= r and tail[r:r + 4] == struct.pack('<I', EOCD64_SIG)):
                r = tail.rfind(struct.pack('<I', EOCD64_SIG), 0, j)
            (_s, _sz, _vm, _vn, _dn, _sd, _ed, n_tot, cd_size, cd_off) = struct.unpack_from('<IQHHIIQQQQ', tail, r)
        cd = self._pread(cd_off, cd_size)
        out, p = [], 0
        for _ in range(n_tot):
            (sig, _vm, _vn, flags, method, _lm, crc, csize, usize, nlen, xlen, clen,
             dstart, _ia, _ea, loff) = struct.unpack_from('<IHHHHIIIIHHHHHII', cd, p)
            if sig != CDIR_SIG:
                raise P4kError(f'Firma de directorio inesperada en {cd_off + p}')
            p += 46
            name = cd[p:p + nlen].decode('utf-8').replace('\\', '/')
            p += nlen
            extra = cd[p:p + xlen]
            p += xlen + clen
            enc = False
            if zip64 and len(extra) >= 4 and struct.unpack_from('<H', extra, 0)[0] == 0x0001:
                q = 4
                if usize == 0xFFFFFFFF:
                    usize, = struct.unpack_from('<Q', extra, q); q += 8
                if csize == 0xFFFFFFFF:
                    csize, = struct.unpack_from('<Q', extra, q); q += 8
                if loff == 0xFFFFFFFF:
                    loff, = struct.unpack_from('<Q', extra, q); q += 8
                if dstart == 0xFFFF:
                    q += 4
                tag, size = struct.unpack_from('<HH', extra, q); q += 4
                if tag != 0x5000:
                    raise P4kError(f'Campo extra 0x5000 esperado en «{name}», encontrado {tag:#06x}')
                q += max(size - 4, 0)
                tag, size = struct.unpack_from('<HH', extra, q); q += 4
                if tag != 0x5002 or size != 6:
                    raise P4kError(f'Campo extra 0x5002 inesperado en «{name}»')
                enc = struct.unpack_from('<H', extra, q)[0] == 1
            out.append(Entry(name, csize, usize, method, enc, loff, True, crc))
        return out

    # ---------- lectura ----------
    def find(self, name):
        return self._by_name.get(name.replace('\\', '/').lower())

    def list(self, prefix=''):
        pre = prefix.replace('\\', '/').lower()
        return [e for e in self.entries if e.name.lower().startswith(pre)]

    def read(self, entry):
        if isinstance(entry, str):
            e = self.find(entry)
            if e is None:
                raise P4kError(f'No existe «{entry}» en {self.path}')
            entry = e
        off = entry.offset
        if entry.local_header:
            h = self._pread(off, 30)
            sig, = struct.unpack_from('<I', h, 0)
            if sig not in LOCAL_SIGS:
                raise P4kError(f'Cabecera local inválida para «{entry.name}»')
            nlen, xlen = struct.unpack_from('<HH', h, 26)
            off += 30 + nlen + xlen
        raw = self._pread(off, entry.compressed_size)
        if entry.encrypted:
            if entry.method != 100:
                raise P4kError(f'«{entry.name}»: cifrado con método {entry.method} no soportado')
            raw = _aes_decrypt(raw)
        if entry.method == 0:
            return raw
        if entry.method == 8:
            return zlib.decompress(raw, -15)
        if entry.method == 100:
            if zstandard is None:
                raise P4kError('Falta la librería zstandard: pip install zstandard')
            return zstandard.ZstdDecompressor().decompress(raw, max_output_size=max(entry.uncompressed_size, 1))
        raise P4kError(f'«{entry.name}»: compresión {entry.method} no soportada')


# ---------- localizar la instalación ----------
CHANNELS = ('LIVE', 'PTU', 'EPTU', 'TECH-PREVIEW', 'HOTFIX')


def candidate_roots():
    roots = []
    for drive in 'CDEFGH':
        roots += [rf'{drive}:\Program Files\Roberts Space Industries\StarCitizen',
                  rf'{drive}:\Roberts Space Industries\StarCitizen',
                  rf'{drive}:\StarCitizen', rf'{drive}:\Games\StarCitizen',
                  rf'{drive}:\Games\Roberts Space Industries\StarCitizen']
    home = os.path.expanduser('~')
    roots += [os.path.join(home, 'Games/star-citizen/drive_c/Program Files/Roberts Space Industries/StarCitizen'),
              os.path.join(home, '.wine/drive_c/Program Files/Roberts Space Industries/StarCitizen')]
    return roots


def find_p4k(channel='LIVE', explicit=None):
    """Devuelve la ruta del Data.p4k: argumento, variable SC_DATA_P4K, o rutas por defecto."""
    if explicit:
        p = explicit
        if os.path.isdir(p):
            for c in (os.path.join(p, 'Data.p4k'), os.path.join(p, channel, 'Data.p4k')):
                if os.path.isfile(c):
                    return c
        if os.path.isfile(p):
            return p
        raise P4kError(f'No encuentro Data.p4k en «{explicit}»')
    env = os.environ.get('SC_DATA_P4K')
    if env and os.path.isfile(env):
        return env
    for r in candidate_roots():
        c = os.path.join(r, channel, 'Data.p4k')
        if os.path.isfile(c):
            return c
    raise P4kError(f'No encuentro Data.p4k del canal {channel}. Pásame la ruta (--p4k) o pon SC_DATA_P4K.')
