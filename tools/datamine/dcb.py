#!/usr/bin/env python3
"""Paso 2: explorar el Game2.dcb y exportar records a JSON.

Ejemplos:
  python dcb.py --version 4.5.0-LIVE resumen
  python dcb.py --version 4.5.0-LIVE structs --filtro Weapon
  python dcb.py --version 4.5.0-LIVE struct SCItemWeaponComponentParams
  python dcb.py --version 4.5.0-LIVE records --tipo EntityClassDefinition --filtro "*gladius*"
  python dcb.py --version 4.5.0-LIVE exportar "*KLWE_LaserRepeater_S3*" --traducir
  python dcb.py --version 4.5.0-LIVE exportar "*ships*" --tipo EntityClassDefinition --salida json/
"""
import argparse
import json
import os
import sys

from comun import open_version
from dataforge import ATTRIBUTE, CLASS, TYPE_NAMES


def fmt_n(n):
    return f'{n:,}'.replace(',', '.')


def cmd_resumen(db, a):
    print(f'DataForge versión {db.version}')
    for k in ('structs', 'properties', 'enums', 'records'):
        print(f'  {k:<11} {fmt_n(db.counts[k])}')
    print(f'  archivos    {fmt_n(len({r.file for r in db.records}))}')


def cmd_structs(db, a):
    per = {}
    for r in db.records:
        per[r.struct] = per.get(r.struct, 0) + 1
    rows = [(s[0], per.get(i, 0), db.parents(i)) for i, s in enumerate(db.structs)
            if not a.filtro or a.filtro.lower() in s[0].lower()]
    rows.sort(key=lambda x: (-x[1], x[0]))
    if a.con_records:
        rows = [r for r in rows if r[1]]
    for name, n, par in rows[:a.limite or None]:
        print(f'{name:<60} {fmt_n(n):>8} records' + (f'   ← {" ← ".join(par)}' if par else ''))
    print(f'{len(rows)} structs')


def cmd_struct(db, a):
    si = db.struct_index.get(a.nombre)
    if si is None:
        cand = [s[0] for s in db.structs if a.nombre.lower() in s[0].lower()][:20]
        sys.exit(f'No existe «{a.nombre}». Parecidos: {", ".join(cand) or "ninguno"}')
    print(f'{a.nombre}  ({db.structs[si][4]} bytes)' + (f'  hereda de {" ← ".join(db.parents(si))}' if db.parents(si) else ''))
    for name, dt, conv, sidx, off in db.layout(si):
        t = TYPE_NAMES.get(dt, hex(dt))
        if dt in (CLASS, 0x0110, 0x0210):
            t += f'<{db.struct_name(sidx)}>'
        print(f'  +{off:<5} {name:<45} {t}{"[]" if conv != ATTRIBUTE else ""}')


def cmd_records(db, a):
    rs = db.find_records(a.filtro, a.tipo)
    for r in rs[:a.limite or None]:
        print(f'{r.id}  {db.struct_name(r.struct):<32} {r.name:<50} {r.file}')
    print(f'{fmt_n(len(rs))} records')


def cmd_exportar(db, a, loc):
    rs = db.find_records(a.patron, a.tipo)
    if not rs:
        sys.exit('Ningún record coincide.')
    if a.solo_principales:
        rs = [r for r in rs if r.id in db.main_ids]
    if not a.salida:
        if len(rs) > 1 and not a.todos:
            sys.exit(f'{len(rs)} records coinciden. Usa --salida carpeta/ para exportarlos todos, '
                     'o --todos para sacarlos por pantalla.')
        for r in rs:
            print(json.dumps(db.export_record(r, loc), ensure_ascii=False, indent=2))
        return
    n = 0
    for r in rs:
        rel = os.path.splitext(r.file)[0] if r.id in db.main_ids else os.path.splitext(r.file)[0] + '.' + r.name
        dest = os.path.join(a.salida, *rel.split('/')) + '.json'
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        with open(dest, 'w', encoding='utf-8') as f:
            json.dump(db.export_record(r, loc), f, ensure_ascii=False, indent=2)
        n += 1
        if n % 500 == 0:
            print(f'  {fmt_n(n)} / {fmt_n(len(rs))}', file=sys.stderr)
    print(f'{fmt_n(n)} records exportados en {a.salida}')


def main():
    ap = argparse.ArgumentParser(description='Explora el DataForge (Game2.dcb) de Star Citizen.')
    src = ap.add_mutually_exclusive_group(required=True)
    src.add_argument('--version', help='Versión extraída (carpeta de versions/)')
    src.add_argument('--dcb', help='Ruta directa a un Game2.dcb')
    ap.add_argument('--base', default='versions')
    sub = ap.add_subparsers(dest='cmd', required=True)
    sub.add_parser('resumen', help='Cuántos structs, records… tiene')
    p = sub.add_parser('structs', help='Lista los tipos (structs)')
    p.add_argument('--filtro'); p.add_argument('--limite', type=int); p.add_argument('--con-records', action='store_true')
    p = sub.add_parser('struct', help='Campos de un struct')
    p.add_argument('nombre')
    p = sub.add_parser('records', help='Lista records')
    p.add_argument('--tipo', help='Struct, p. ej. EntityClassDefinition'); p.add_argument('--filtro', help='Nombre o ruta, admite * y ?')
    p.add_argument('--limite', type=int)
    p = sub.add_parser('exportar', help='Exporta records a JSON (formato de StarBreaker)')
    p.add_argument('patron', help='Nombre, ruta (admite *) o GUID del record')
    p.add_argument('--tipo'); p.add_argument('--salida', help='Carpeta donde escribir un .json por record')
    p.add_argument('--traducir', action='store_true', help='Resuelve los textos @clave con global.ini')
    p.add_argument('--todos', action='store_true', help='Permite sacar varios por pantalla')
    p.add_argument('--solo-principales', action='store_true', help='Solo el record principal de cada archivo')
    a = ap.parse_args()
    db, loc, _ = open_version(a.version, a.dcb, a.base, with_loc=getattr(a, 'traducir', False))
    if a.cmd == 'exportar':
        cmd_exportar(db, a, loc)
    else:
        globals()['cmd_' + a.cmd](db, a)


if __name__ == '__main__':
    main()
