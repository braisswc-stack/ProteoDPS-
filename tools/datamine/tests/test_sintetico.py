"""Pruebas con archivos sintéticos (no hace falta el juego).

Construye un Game2.dcb v8 pequeño y dos Data.p4k (ZIP64 con campos de CIG y cifrado AES + zstd,
y el formato v2) siguiendo el formato documentado en StarBreaker, y comprueba que se leen bien.
Ojo: esto prueba que el código sigue el formato tal como lo entendemos; la prueba de verdad
es validar.py contra StarBreaker con un Game2.dcb real.

  python -m unittest discover -s tests -v      (desde tools/datamine)
"""
import io
import json
import os
import struct
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)

import dataforge as dfm  # noqa: E402
from dataforge import DataForge  # noqa: E402
from p4k import AES_KEY, P4k  # noqa: E402


class Strings:
    def __init__(self):
        self.buf, self.idx = bytearray(), {}

    def __call__(self, s):
        if s not in self.idx:
            self.idx[s] = len(self.buf)
            self.buf += s.encode() + b'\0'
        return self.idx[s]


def guid_bytes(text):
    """Inversa de dataforge.guid_str."""
    h = text.replace('-', '')
    x = bytes.fromhex(h)
    b = bytearray(16)
    b[7], b[6], b[5], b[4], b[3], b[2], b[1], b[0] = x[0:8]
    b[15], b[14], b[13], b[12], b[11], b[10], b[9], b[8] = x[8:16]
    return bytes(b)


G_W1 = '11111111-2222-3333-4444-555555555555'
G_AMMO = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
G_LOCAL = '99999999-8888-7777-6666-555555555555'


def build_dcb():
    t1, t2 = Strings(), Strings()
    # structs: 0 Base, 1 Weapon(Base), 2 Barrel, 3 Mag
    props = []  # (name, struct_index, dtype, conv)

    def P(name, dt, conv=0, si=0):
        props.append((name, si, dt, conv))
    P('name', dfm.STRING)                                   # 0  Base
    P('damage', dfm.F32); P('rpm', dfm.I32)                 # 1,2 Weapon
    P('tags', dfm.STRING, 2)                                # 3  array simple
    P('barrel', dfm.CLASS, 0, 2)                            # 4  clase en línea
    P('mag', dfm.STRONG, 0, 3)                              # 5  puntero fuerte
    P('parts', dfm.CLASS, 3, 2)                             # 6  array de clases
    P('ammo', dfm.REF)                                      # 7  referencia a otro archivo
    P('local', dfm.REF)                                     # 8  referencia al mismo archivo
    P('owner', dfm.WEAK, 0, 3)                              # 9  puntero débil
    P('kind', dfm.ENUM, 0)                                  # 10 enum
    P('flags', dfm.BOOL, 2)                                 # 11 array de bool
    P('length', dfm.F32)                                    # 12 Barrel
    P('cap', dfm.U16)                                       # 13 Mag
    structs = [('Base', -1, 1, 0, 4),
               ('Weapon', 0, 11, 1, 4 + 4 + 4 + 8 + 4 + 8 + 8 + 20 + 20 + 8 + 4 + 8),
               ('Barrel', -1, 1, 12, 4),
               ('Mag', -1, 1, 13, 2)]
    # instancias: Weapon 1, Barrel 2 (para el array parts), Mag 3 (fuerte, record ammo, record local)
    mags = struct.pack('<H', 30) + struct.pack('<H', 500) + struct.pack('<H', 7)
    barrels = struct.pack('<f', 1.5) + struct.pack('<f', 2.5)
    w = bytearray()
    w += struct.pack('<i', t1('Laser S3'))
    w += struct.pack('<f', 125.5) + struct.pack('<i', 550)
    w += struct.pack('<ii', 2, 0)                    # tags: 2 strings desde el índice 0
    w += struct.pack('<f', 0.75)                     # barrel en línea
    w += struct.pack('<ii', 3, 0)                    # mag -> Mag instancia 0
    w += struct.pack('<ii', 2, 0)                    # parts: 2 Barrel desde la instancia 0
    w += struct.pack('<i', 0) + guid_bytes(G_AMMO)   # ammo
    w += struct.pack('<i', 0) + guid_bytes(G_LOCAL)  # local
    w += struct.pack('<ii', 3, 0)                    # owner -> la misma Mag (puntero débil)
    w += struct.pack('<i', t1('Repeater'))           # kind
    w += struct.pack('<ii', 3, 0)                    # flags: 3 bool
    assert len(w) == structs[1][4], len(w)
    string_vals = struct.pack('<ii', t1('@item_NameLaser'), t1('energy'))
    bool_vals = bytes([1, 0, 1])
    records = [  # (name, file, tag, struct, guid, instance)
        ('Ammo.Battery', 'libs/ammo/battery.xml', -1, 3, G_AMMO, 1),
        ('Weapon.LocalMag', 'libs/weapons/laser.xml', -1, 3, G_LOCAL, 2),
        ('Weapon.Laser', 'libs/weapons/laser.xml', t2('weapon'), 1, G_W1, 0),
    ]
    st_b = b''.join(struct.pack('<iiHHI', t2(n), p, na, fa, sz) for n, p, na, fa, sz in structs)
    pr_b = b''.join(struct.pack('<iHHHH', t2(n), si, dt, cv, 0) for n, si, dt, cv in props)
    en_b = struct.pack('<iHH', t2('WeaponKind'), 1, 0)
    opt_b = struct.pack('<i', t2('Repeater'))
    maps = [(1, 1), (2, 2), (3, 3)]  # (count, struct) — orden de los datos de instancia
    mp_b = b''.join(struct.pack('<Ii', n, si) for n, si in maps)
    rec_b = b''.join(struct.pack('<iiii', t2(n), t1(f), tg, si) + guid_bytes(g) + struct.pack('<HH', inst, 0)
                     for n, f, tg, si, g, inst in records)
    inst = bytes(w) + barrels + mags
    counts = [len(structs), len(props), 1, len(maps), len(records),
              3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 1]
    #  bool, int8..uint64 (8), float, double, guid, string(2), locale, enum, strong, weak, ref, enum_options
    head = struct.pack('<IIII', 0xDEADBEEF, 8, 0, 0) + struct.pack('<24i', *counts) + struct.pack('<II', len(t1.buf), len(t2.buf))
    values = bool_vals + string_vals + opt_b  # ints vacíos, luego bool; float…ref vacíos; strings; opciones de enum
    return head + st_b + pr_b + en_b + mp_b + rec_b + values + bytes(t1.buf) + bytes(t2.buf) + inst


def aes_encrypt(data):
    from Crypto.Cipher import AES
    pad = (-len(data)) % 16
    return AES.new(AES_KEY, AES.MODE_CBC, bytes(16)).encrypt(data + b'\0' * pad)


def build_p4k_zip(files):
    import zstandard
    body, cd = bytearray(), bytearray()
    for i, (name, data) in enumerate(files.items()):
        comp = zstandard.ZstdCompressor().compress(data)
        enc = i % 2 == 0
        payload = aes_encrypt(comp) if enc else comp
        off = len(body)
        nb = name.encode()
        body += struct.pack('<IHHHHHIIIHH', 0x14034B50, 45, 0, 100, 0, 0, 0, len(payload), len(data), len(nb), 0) + nb + payload
        extra = struct.pack('<HHQQQ', 1, 24, len(data), len(payload), off)
        extra += struct.pack('<HH', 0x5000, 8) + b'\0' * 4
        extra += struct.pack('<HHH', 0x5002, 6, 1 if enc else 0)
        extra += struct.pack('<HH', 0x5003, 4)
        cd += struct.pack('<IHHHHIIIIHHHHHII', 0x02014B50, 45, 45, 0, 100, 0, 0, 0xFFFFFFFF, 0xFFFFFFFF,
                          len(nb), len(extra), 0, 0, 0, 0, 0xFFFFFFFF) + nb + extra
    cd_off = len(body)
    e64 = len(body) + len(cd)
    tail = struct.pack('<IQHHIIQQQQ', 0x06064B50, 44, 45, 45, 0, 0, len(files), len(files), len(cd), cd_off)
    tail += struct.pack('<IIQI', 0x07064B50, 0, e64, 1)
    tail += struct.pack('<IHHHHIIH', 0x06054B50, 0xFFFF, 0xFFFF, 0xFFFF, 0xFFFF, 0xFFFFFFFF, 0xFFFFFFFF, 0)
    return bytes(body + cd + tail)


def build_p4k_v2(files):
    import zstandard
    body, names, d = bytearray(), bytearray(), bytearray()
    for i, (name, data) in enumerate(files.items()):
        comp = zstandard.ZstdCompressor().compress(data)
        enc = i % 2 == 1
        payload = aes_encrypt(comp) if enc else comp
        off = len(body); body += payload
        noff = len(names); names += name.encode() + b'\0'
        d += struct.pack('<HHHI', 100, 0, 0, 0) + struct.pack('<QQQQ', len(payload), len(data), off, noff) + b'\0' * 128 + struct.pack('<H', 1 if enc else 0)
        d += b'\0' * (204 - 172)
    dir_off = len(body); body += d
    names_off = len(body); body += names
    footer = struct.pack('<QQQQQQQ', len(files), 0, dir_off, len(d), 0, names_off, len(names))
    footer += b'\0' * (175 - len(footer) - 6) + bytes([2, 0, 0x4A, 0x69, 0x6A, 0x69])
    return bytes(body + footer)


INI = '﻿item_NameLaser=Laser Repeater\nitem_DescLaser=Un laser\n'.encode('utf-8')


class TestDataForge(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.db = DataForge(build_dcb())

    def test_schema(self):
        db = self.db
        self.assertEqual(db.version, 8)
        self.assertEqual([s[0] for s in db.structs], ['Base', 'Weapon', 'Barrel', 'Mag'])
        self.assertEqual(db.parents(1), ['Base'])
        self.assertEqual([f[0] for f in db.layout(1)][:3], ['name', 'damage', 'rpm'])
        self.assertEqual(db.enums[0], ('WeaponKind', ['Repeater']))

    def test_records(self):
        db = self.db
        self.assertEqual(len(db.records), 3)
        r = db.by_id[G_W1]
        self.assertEqual((r.name, r.file, r.tag), ('Weapon.Laser', 'libs/weapons/laser.xml', 'weapon'))
        self.assertIn(G_W1, db.main_ids)
        self.assertNotIn(G_LOCAL, db.main_ids)   # mismo archivo, no es el último
        self.assertEqual([x.id for x in db.find_records('*laser*', 'Weapon')], [G_W1])

    def test_export(self):
        db = self.db
        j = db.export_record(db.by_id[G_W1])
        v = j['_RecordValue_']
        self.assertEqual(j['_RecordTag_'], 'weapon')
        self.assertEqual(v['_Type_'], 'Weapon')
        self.assertEqual(v['name'], 'Laser S3')
        self.assertAlmostEqual(v['damage'], 125.5)
        self.assertEqual(v['rpm'], 550)
        self.assertEqual(v['tags'], ['@item_NameLaser', 'energy'])
        self.assertEqual(v['barrel'], {'_Type_': 'Barrel', 'length': 0.75})
        self.assertEqual(v['mag'], {'_Pointer_': 'ptr:1', '_Type_': 'Mag', 'cap': 30})
        self.assertEqual([p['length'] for p in v['parts']], [1.5, 2.5])
        self.assertEqual(v['ammo'], 'file://./../../libs/ammo/battery.json')
        self.assertEqual(v['local']['_RecordName_'], 'Weapon.LocalMag')
        self.assertEqual(v['local']['cap'], 7)
        self.assertEqual(v['owner'], '_PointsTo_:ptr:1')
        self.assertEqual(v['kind'], 'Repeater')
        self.assertEqual(v['flags'], [True, False, True])
        self.assertNotIn('_Pointers_', j)

    def test_localize(self):
        loc = dfm.load_localization(INI)
        v = self.db.export_record(self.db.by_id[G_W1], loc)['_RecordValue_']
        self.assertEqual(v['tags'][0], {'clave': '@item_NameLaser', 'texto': 'Laser Repeater'})

    def test_bad_version(self):
        b = bytearray(build_dcb())
        b[4] = 9
        with self.assertRaises(dfm.DcbError):
            DataForge(bytes(b))


class TestP4k(unittest.TestCase):
    def _check(self, blob):
        files = {'Data/Game2.dcb': build_dcb(), 'Data/Localization/english/global.ini': INI}
        with tempfile.TemporaryDirectory() as t:
            p = os.path.join(t, 'Data.p4k')
            with open(p, 'wb') as f:
                f.write(blob(files))
            with P4k(p) as pk:
                self.assertEqual(len(pk.entries), 2)
                for name, data in files.items():
                    self.assertEqual(pk.read(name), data)
                self.assertEqual(pk.read('data\\game2.DCB'), files['Data/Game2.dcb'])

    def test_zip64(self):
        self._check(build_p4k_zip)

    def test_v2(self):
        self._check(build_p4k_v2)


class TestScripts(unittest.TestCase):
    """Recorre los scripts de principio a fin: extraer, dcb y comparar."""

    def run_py(self, *args, cwd):
        r = subprocess.run([sys.executable, os.path.join(ROOT, args[0]), *args[1:]], cwd=cwd,
                           capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr + r.stdout)
        return r.stdout

    def test_end_to_end(self):
        with tempfile.TemporaryDirectory() as t:
            for ch, rpm in (('LIVE', 550), ('PTU', 600)):
                dcb = bytearray(build_dcb())
                i = dcb.find(struct.pack('<f', 125.5) + struct.pack('<i', 550))
                dcb[i + 4:i + 8] = struct.pack('<i', rpm)
                ini = INI if ch == 'LIVE' else INI.replace(b'Un laser', b'Un laser nuevo')
                d = os.path.join(t, 'SC', ch)
                os.makedirs(d)
                with open(os.path.join(d, 'Data.p4k'), 'wb') as f:
                    f.write(build_p4k_zip({'Data/Game2.dcb': bytes(dcb), 'Data/Localization/english/global.ini': ini}))
                with open(os.path.join(d, 'build_manifest.id'), 'w') as f:
                    json.dump({'Data': {'Branch': 'sc-alpha-4.5.0', 'RequestedP4ChangeNum': '123'}}, f)
                self.run_py('extraer.py', '--p4k', d, cwd=t)
            self.assertTrue(os.path.isfile(os.path.join(t, 'versions', '4.5.0-LIVE.123', 'Game2.dcb')))
            with open(os.path.join(t, 'versions', '4.5.0-PTU.123', 'info.json'), encoding='utf-8') as f:
                info = json.load(f)
            self.assertEqual(info['dcb_formato'], 8)
            out = self.run_py('dcb.py', '--version', '4.5.0-LIVE.123', 'exportar', '*laser*', '--tipo', 'Weapon', '--traducir', cwd=t)
            self.assertEqual(json.loads(out)['_RecordValue_']['tags'][0]['texto'], 'Laser Repeater')
            out = self.run_py('dcb.py', '--version', '4.5.0-LIVE.123', 'struct', 'Weapon', cwd=t)
            self.assertIn('owner', out)
            out = self.run_py('comparar.py', '4.5.0-LIVE.123', '4.5.0-PTU.123', '--salida', 'informe.md', cwd=t)
            self.assertIn('_RecordValue_.rpm`: 550 → 600', out)
            self.assertIn('item_desclaser', out)
            self.assertIn('1 de 3 records con cambios', out)
            # validar contra una «exportación de StarBreaker» (aquí, la nuestra guardada en disco)
            sb = os.path.join(t, 'sb'); os.makedirs(sb)
            with open(os.path.join(t, 'versions', '4.5.0-LIVE.123', 'Game2.dcb'), 'rb') as f:
                db = DataForge(f.read())
            with open(os.path.join(sb, 'laser.json'), 'w', encoding='utf-8') as f:
                json.dump(db.export_record(db.by_id[G_W1]), f)
            out = self.run_py('validar.py', '--version', '4.5.0-LIVE.123', 'sb', cwd=t)
            self.assertIn('1 iguales, 0 con diferencias', out)


if __name__ == '__main__':
    unittest.main()
