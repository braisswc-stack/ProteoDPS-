#!/usr/bin/env python3
"""Valida este parser contra StarBreaker: mismo record, mismos valores.

1. Exporta con StarBreaker (https://github.com/diogotr7/StarBreaker), por ejemplo:
     starbreaker dcb extract --dcb versions/4.5.0-LIVE/Game2.dcb --format json -o sb_out --filter "**/*gladius*"
2. Compara:
     python validar.py --version 4.5.0-LIVE sb_out
   Lee cada .json de StarBreaker, busca el mismo record por su GUID (_RecordId_) en el DCB,
   lo exporta con dataforge.py y compara campo a campo (decimales con tolerancia de float32).
"""
import argparse
import json
import os
import sys

from comparar import flatten, same
from comun import open_version


def main():
    ap = argparse.ArgumentParser(description='Compara la salida de dataforge.py con la de StarBreaker.')
    src = ap.add_mutually_exclusive_group(required=True)
    src.add_argument('--version'); src.add_argument('--dcb')
    ap.add_argument('--base', default='versions')
    ap.add_argument('starbreaker', help='Carpeta (o archivo) .json exportado por StarBreaker')
    ap.add_argument('--tolerancia', type=float, default=1e-6)
    ap.add_argument('--max', type=int, default=15, help='Diferencias que se muestran por record')
    a = ap.parse_args()
    db, _, _ = open_version(a.version, a.dcb, a.base)

    files = [a.starbreaker] if os.path.isfile(a.starbreaker) else [
        os.path.join(r, f) for r, _, fs in os.walk(a.starbreaker) for f in fs if f.endswith('.json')]
    ok = bad = missing = 0
    for path in sorted(files):
        with open(path, encoding='utf-8') as f:
            ref = json.load(f)
        gid = ref.get('_RecordId_')
        rec = db.by_id.get(gid)
        if rec is None:
            missing += 1
            print(f'?  {path}: no encuentro el record {gid} en el DCB')
            continue
        fa, fb = flatten(ref), flatten(db.export_record(rec))
        d = [k for k in sorted(fa.keys() | fb.keys()) if k not in fa or k not in fb or not same(fa[k], fb[k], a.tolerancia)]
        if d:
            bad += 1
            print(f'✗  {rec.name} ({len(d)} diferencias)  {path}')
            for k in d[:a.max]:
                print(f'     {k}: StarBreaker={fa.get(k, "(falta)")!r}  nuestro={fb.get(k, "(falta)")!r}')
        else:
            ok += 1
    print(f'\n{ok} iguales, {bad} con diferencias, {missing} no encontrados, de {len(files)} archivos.')
    sys.exit(1 if bad or missing else 0)


if __name__ == '__main__':
    main()
