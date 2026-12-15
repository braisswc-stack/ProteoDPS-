"""Parser del DataForge / DataCore de Star Citizen (Data/Game2.dcb), versiones 6 y 8.

Estructura del archivo (todo little-endian):
  cabecera de 120 bytes con los contadores
  definiciones: structs (16 B), propiedades (12 B), enums (8 B), data mappings (8 B),
                records (36 B en v8, 32 B en v6)
  tablas de valores para arrays: int8, int16, int32, int64, uint8, uint16, uint32, uint64,
                bool, float, double, guid, string, locale, enum, strong ptr, weak ptr,
                reference, opciones de enum
  tabla de textos 1 (valores) y tabla de textos 2 (nombres de structs, propiedades y records)
  datos de instancias: por cada struct, sus instancias seguidas (orden de los data mappings)

La salida JSON imita la de StarBreaker («starbreaker dcb extract --format json») para
poder comparar record a record: _RecordName_, _RecordId_, _RecordValue_, _Type_, etc.
Formato tomado de StarBreaker (crates/starbreaker-datacore) y unp4k/unforge.
"""
import struct
import sys

sys.setrecursionlimit(20000)

# Tipos de dato
BOOL, I8, I16, I32, I64, U8, U16, U32, U64 = 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09
STRING, F32, F64, LOCALE, GUID, ENUM, CLASS = 0x0A, 0x0B, 0x0C, 0x0D, 0x0E, 0x0F, 0x10
STRONG, WEAK, REF = 0x0110, 0x0210, 0x0310
TYPE_NAMES = {BOOL: 'bool', I8: 'int8', I16: 'int16', I32: 'int32', I64: 'int64', U8: 'uint8', U16: 'uint16',
              U32: 'uint32', U64: 'uint64', STRING: 'string', F32: 'float', F64: 'double', LOCALE: 'locale',
              GUID: 'guid', ENUM: 'enum', CLASS: 'class', STRONG: 'strong_ptr', WEAK: 'weak_ptr', REF: 'reference'}
INLINE = {BOOL: (1, '<?'), I8: (1, '<b'), I16: (2, '<h'), I32: (4, '<i'), I64: (8, '<q'), U8: (1, '<B'),
          U16: (2, '<H'), U32: (4, '<I'), U64: (8, '<Q'), F32: (4, '<f'), F64: (8, '<d'),
          STRING: (4, '<i'), LOCALE: (4, '<i'), ENUM: (4, '<i'), GUID: (16, None),
          STRONG: (8, '<ii'), WEAK: (8, '<ii'), REF: (20, None)}
ATTRIBUTE = 0  # conversión 0 = valor único; 1, 2 y 3 = arrays (count + first_index)

HEADER = struct.Struct('<IIII' + 'i' * 24 + 'II')
COUNT_NAMES = ('structs', 'properties', 'enums', 'mappings', 'records', 'bool', 'int8', 'int16', 'int32', 'int64',
               'uint8', 'uint16', 'uint32', 'uint64', 'float', 'double', 'guid', 'string', 'locale', 'enum',
               'strong', 'weak', 'reference', 'enum_options')


class DcbError(Exception):
    pass


def guid_str(b, o=0):
    """GUID en el formato de CIG (el mismo que StarBreaker y unforge)."""
    x = b[o:o + 16]
    return '%02x%02x%02x%02x-%02x%02x-%02x%02x-%02x%02x-%02x%02x%02x%02x%02x%02x' % (
        x[7], x[6], x[5], x[4], x[3], x[2], x[1], x[0], x[15], x[14], x[13], x[12], x[11], x[10], x[9], x[8])


EMPTY_GUID = '00000000-0000-0000-0000-000000000000'


class Record:
    __slots__ = ('index', 'name', 'file', 'tag', 'struct', 'id', 'instance', 'size')

    def __init__(self, **kw):
        for k, v in kw.items():
            setattr(self, k, v)


class DataForge:
    def __init__(self, data):
        self.data = d = memoryview(data) if not isinstance(data, memoryview) else data
        if len(d) < HEADER.size:
            raise DcbError('Archivo demasiado pequeño para ser un DCB')
        h = HEADER.unpack_from(d, 0)
        self.magic, self.version = h[0], h[1]
        if self.version not in (6, 8):
            raise DcbError(f'Versión de DataForge {self.version} no soportada (solo 6 y 8). '
                           'CIG puede haber cambiado el formato: compara con StarBreaker.')
        self.counts = dict(zip(COUNT_NAMES, h[4:28]))
        c = self.counts
        text1, text2 = h[28], h[29]
        o = HEADER.size

        def take(n, size):
            nonlocal o
            start = o
            o += n * size
            if o > len(d):
                raise DcbError(f'DCB truncado en la sección que empieza en {start}')
            return start

        self._structs = take(c['structs'], 16)
        self._props = take(c['properties'], 12)
        self._enums = take(c['enums'], 8)
        self._maps = take(c['mappings'], 8)
        self.record_size = 36 if self.version >= 8 else 32
        self._records = take(c['records'], self.record_size)
        self.v = {}
        for k, size in (('int8', 1), ('int16', 2), ('int32', 4), ('int64', 8), ('uint8', 1), ('uint16', 2),
                        ('uint32', 4), ('uint64', 8), ('bool', 1), ('float', 4), ('double', 8), ('guid', 16),
                        ('string', 4), ('locale', 4), ('enum', 4), ('strong', 8), ('weak', 8), ('reference', 20),
                        ('enum_options', 4)):
            self.v[k] = take(c[k], size)
        self._t1 = take(text1, 1)
        self._t1_end = o
        self._t2 = take(text2, 1)
        self._t2_end = o
        self._inst = o
        self._str_cache1, self._str_cache2 = {}, {}

        # structs
        self.structs = []
        for i in range(c['structs']):
            name, parent, nattr, first, size = struct.unpack_from('<iiHHI', d, self._structs + i * 16)
            self.structs.append((self.s2(name), parent, nattr, first, size))
        self.struct_index = {s[0]: i for i, s in enumerate(self.structs)}
        # propiedades
        self.props = []
        for i in range(c['properties']):
            name, sidx, dtype, conv, _pad = struct.unpack_from('<iHHHH', d, self._props + i * 12)
            self.props.append((self.s2(name), sidx, dtype, conv))
        # enums
        self.enums = []
        for i in range(c['enums']):
            name, n, first = struct.unpack_from('<iHH', d, self._enums + i * 8)
            opts = [self.s2(struct.unpack_from('<i', d, self.v['enum_options'] + (first + k) * 4)[0])
                    for k in range(n)]
            self.enums.append((self.s2(name), opts))
        # posición de las instancias de cada struct
        self.inst_off = [0] * len(self.structs)
        run = 0
        for i in range(c['mappings']):
            n, si = struct.unpack_from('<Ii', d, self._maps + i * 8)
            self.inst_off[si] = run
            run += n * self.structs[si][4]
        # records
        self.records = []
        for i in range(c['records']):
            b = self._records + i * self.record_size
            if self.version >= 8:
                name, fname, tag, si = struct.unpack_from('<iiii', d, b)
                g = b + 16
            else:
                name, fname, si = struct.unpack_from('<iii', d, b)
                tag, g = -1, b + 12
            inst, size = struct.unpack_from('<HH', d, g + 16)
            self.records.append(Record(index=i, name=self.s2(name), file=self.s1(fname), tag=self.s2(tag) if tag != -1 else None,
                                       struct=si, id=guid_str(d, g), instance=inst, size=size))
        self.by_id = {r.id: r for r in self.records}
        last = {}
        for r in self.records:  # el «principal» es el último record de cada archivo
            last[r.file] = r.id
        self.main_ids = set(last.values())
        self._layout = {}

    # ---------- textos ----------
    def _str(self, start, end, off, cache):
        if off < 0:
            return ''
        s = cache.get(off)
        if s is None:
            b = bytes(self.data[start + off:min(end, start + off + 4096)])
            z = b.find(b'\0')
            if z < 0:  # texto largo
                b = bytes(self.data[start + off:end])
                z = b.find(b'\0')
            s = b[:z if z >= 0 else len(b)].decode('utf-8', 'replace')
            cache[off] = s
        return s

    def s1(self, off):
        return self._str(self._t1, self._t1_end, off, self._str_cache1)

    def s2(self, off):
        return self._str(self._t2, self._t2_end, off, self._str_cache2)

    # ---------- esquema ----------
    def struct_name(self, si):
        return self.structs[si][0]

    def layout(self, si):
        """Campos del struct con los heredados primero: (nombre, tipo, conversión, struct, offset)."""
        L = self._layout.get(si)
        if L is not None:
            return L
        chain, cur = [], si
        while cur != -1:
            chain.append(cur)
            cur = self.structs[cur][1]
        L, off = [], 0
        for s in reversed(chain):
            _n, _p, nattr, first, _size = self.structs[s]
            for k in range(first, first + nattr):
                name, sidx, dtype, conv = self.props[k]
                L.append((name, dtype, conv, sidx, off))
                if conv != ATTRIBUTE:
                    off += 8
                elif dtype == CLASS:
                    off += self.structs[sidx][4]
                else:
                    off += INLINE[dtype][0]
        self._layout[si] = L
        return L

    def parents(self, si):
        out, cur = [], self.structs[si][1]
        while cur != -1:
            out.append(self.struct_name(cur))
            cur = self.structs[cur][1]
        return out

    def instance_pos(self, si, idx):
        return self._inst + self.inst_off[si] + idx * self.structs[si][4]

    # ---------- exportar a JSON (como StarBreaker) ----------
    def export_record(self, rec, localize=None):
        """Devuelve el record como dict. localize: dict de global.ini para traducir textos '@clave'."""
        return _Walker(self, rec, localize).run()

    def find_records(self, pattern=None, struct_name=None):
        """Busca records por nombre o ruta (admite * y ?) y/o por tipo de struct."""
        import fnmatch
        pat = pattern.lower() if pattern else None
        si = None
        if struct_name:
            si = self.struct_index.get(struct_name)
            if si is None:
                raise DcbError(f'No existe el struct «{struct_name}»')
        out = []
        for r in self.records:
            if si is not None and r.struct != si:
                continue
            if pat and not (fnmatch.fnmatch(r.name.lower(), pat) or fnmatch.fnmatch(r.file.lower(), pat)
                            or pat == r.id):
                continue
            out.append(r)
        return out


class _Walker:
    def __init__(self, db, rec, loc):
        self.db, self.rec, self.loc = db, rec, loc
        self.d = db.data
        self.weak = {}
        self.pointed = set()

    def run(self):
        db, rec = self.db, self.rec
        self._prescan_struct(rec.struct, db.instance_pos(rec.struct, rec.instance))
        self.pointed = set(self.weak)
        out = {'_RecordName_': rec.name, '_RecordId_': rec.id}
        if rec.tag is not None:
            out['_RecordTag_'] = rec.tag
        out['_RecordValue_'] = self._instance(rec.struct, rec.instance)
        if self.pointed:
            ptrs = {}
            for key, pid in sorted(((k, self.weak[k]) for k in self.pointed), key=lambda x: x[1]):
                o = {'_Type_': db.struct_name(key[0])}
                self._fields(key[0], db.instance_pos(*key), o)
                ptrs[f'ptr:{pid}'] = o
            out['_Pointers_'] = ptrs
        return out

    # punteros débiles: se numeran antes de recorrer (igual que StarBreaker)
    def _prescan_struct(self, si, pos):
        db, d = self.db, self.d
        for name, dt, conv, sidx, off in db.layout(si):
            p = pos + off
            if conv == ATTRIBUTE:
                if dt == WEAK:
                    k = struct.unpack_from('<ii', d, p)
                    if k != (-1, -1) and k not in self.weak:
                        self.weak[k] = len(self.weak) + 1
                elif dt == STRONG:
                    k = struct.unpack_from('<ii', d, p)
                    if k != (-1, -1):
                        self._prescan_struct(k[0], db.instance_pos(*k))
                elif dt == REF:
                    t = self._same_file_target(p)
                    if t:
                        self._prescan_struct(t.struct, db.instance_pos(t.struct, t.instance))
                elif dt == CLASS:
                    self._prescan_struct(sidx, p)
            else:
                n, first = struct.unpack_from('<ii', d, p)
                for i in range(first, first + n):
                    if dt == WEAK:
                        k = struct.unpack_from('<ii', d, db.v['weak'] + i * 8)
                        if k != (-1, -1) and k not in self.weak:
                            self.weak[k] = len(self.weak) + 1
                    elif dt == STRONG:
                        k = struct.unpack_from('<ii', d, db.v['strong'] + i * 8)
                        if k != (-1, -1):
                            self._prescan_struct(k[0], db.instance_pos(*k))
                    elif dt == REF:
                        t = self._same_file_target(db.v['reference'] + i * 20)
                        if t:
                            self._prescan_struct(t.struct, db.instance_pos(t.struct, t.instance))
                    elif dt == CLASS:
                        self._prescan_struct(sidx, db.instance_pos(sidx, i))

    def _ref_target(self, p):
        inst, = struct.unpack_from('<i', self.d, p)
        g = guid_str(self.d, p + 4)
        if inst == 0 and g == EMPTY_GUID:
            return None, True
        return self.db.by_id.get(g), False

    def _same_file_target(self, p):
        t, null = self._ref_target(p)
        if null or t is None or t.id in self.db.main_ids or t.file != self.rec.file:
            return None
        return t

    def _instance(self, si, idx):
        o = {}
        pid = self.weak.get((si, idx))
        if pid is not None:
            o['_Pointer_'] = f'ptr:{pid}'
            self.pointed.discard((si, idx))
        o['_Type_'] = self.db.struct_name(si)
        self._fields(si, self.db.instance_pos(si, idx), o)
        return o

    def _fields(self, si, pos, o):
        for name, dt, conv, sidx, off in self.db.layout(si):
            p = pos + off
            if conv == ATTRIBUTE:
                o[name] = self._value(dt, sidx, p, inline=True)
            else:
                n, first = struct.unpack_from('<ii', self.d, p)
                o[name] = [self._array_item(dt, sidx, i) for i in range(first, first + n)]

    def _text(self, off):
        s = self.db.s1(off)
        if self.loc is not None and s.startswith('@'):
            t = self.loc.get(s[1:].lower())
            if t is not None:
                return {'clave': s, 'texto': t}
        return s

    def _value(self, dt, sidx, p, inline):
        d, db = self.d, self.db
        if dt in (STRING, LOCALE, ENUM):
            return self._text(struct.unpack_from('<i', d, p)[0])
        if dt == GUID:
            return guid_str(d, p)
        if dt == CLASS:
            o = {'_Type_': db.struct_name(sidx)}
            self._fields(sidx, p, o)
            return o
        if dt == STRONG:
            k = struct.unpack_from('<ii', d, p)
            return None if k == (-1, -1) else self._instance(*k)
        if dt == WEAK:
            k = struct.unpack_from('<ii', d, p)
            if k == (-1, -1) or k not in self.weak:
                return None
            return f'_PointsTo_:ptr:{self.weak[k]}'
        if dt == REF:
            return self._reference(p)
        v = struct.unpack_from(INLINE[dt][1], d, p)[0]
        if dt in (F32, F64) and (v != v or v in (float('inf'), float('-inf'))):
            return None
        return v

    def _array_item(self, dt, sidx, i):
        db, d = self.db, self.d
        if dt == CLASS:
            return self._instance(sidx, i)
        if dt == STRONG:
            k = struct.unpack_from('<ii', d, db.v['strong'] + i * 8)
            return None if k == (-1, -1) else self._instance(*k)
        if dt == WEAK:
            k = struct.unpack_from('<ii', d, db.v['weak'] + i * 8)
            if k == (-1, -1) or k not in self.weak:
                return None
            return f'_PointsTo_:ptr:{self.weak[k]}'
        if dt == REF:
            return self._reference(db.v['reference'] + i * 20)
        if dt == GUID:
            return guid_str(d, db.v['guid'] + i * 16)
        if dt in (STRING, LOCALE, ENUM):
            table = {STRING: 'string', LOCALE: 'locale', ENUM: 'enum'}[dt]
            return self._text(struct.unpack_from('<i', d, db.v[table] + i * 4)[0])
        table = {BOOL: 'bool', I8: 'int8', I16: 'int16', I32: 'int32', I64: 'int64', U8: 'uint8', U16: 'uint16',
                 U32: 'uint32', U64: 'uint64', F32: 'float', F64: 'double'}[dt]
        size, fmt = INLINE[dt]
        v = struct.unpack_from(fmt, d, db.v[table] + i * size)[0]
        if dt in (F32, F64) and (v != v or v in (float('inf'), float('-inf'))):
            return None
        return v

    def _reference(self, p):
        t, null = self._ref_target(p)
        if null or t is None:
            return None
        if t.id in self.db.main_ids:
            return _rel_path(t.file, self.rec.file)
        if t.file == self.rec.file:
            o = {'_RecordId_': t.id, '_RecordName_': t.name}
            o.update(self._instance(t.struct, t.instance))
            return o
        return {'_RecordPath_': _rel_path(t.file, self.rec.file), '_RecordName_': t.name, '_RecordId_': t.id}


def _rel_path(target_file, context_file):
    """Igual que StarBreaker: file://./ + ../ por cada carpeta del archivo actual + destino .json"""
    p = 'file://./' + '../' * context_file.count('/') + target_file
    slash = p.rfind('/') + 1
    dot = p.rfind('.', slash)
    if dot >= 0:
        p = p[:dot]
    return p + '.json'


def load_localization(path_or_bytes):
    """Lee global.ini (clave=texto) y devuelve dict con las claves en minúsculas."""
    if isinstance(path_or_bytes, (bytes, bytearray)):
        text = bytes(path_or_bytes).decode('utf-8-sig', 'replace')
    else:
        with open(path_or_bytes, 'rb') as f:
            text = f.read().decode('utf-8-sig', 'replace')
    out = {}
    for line in text.splitlines():
        if '=' in line and not line.startswith(';'):
            k, v = line.split('=', 1)
            k = k.strip()
            if k.endswith(',P'):  # algunas claves llevan un sufijo de plataforma
                k = k[:-2]
            out[k.lower()] = v
    return out
