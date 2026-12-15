#!/usr/bin/env python3
"""Paso 1: saca global.ini y Game2.dcb del Data.p4k a versions/<versión>/.

Ejemplos:
  python extraer.py                      # busca la instalación LIVE
  python extraer.py --canal PTU
  python extraer.py --p4k "D:/StarCitizen/LIVE/Data.p4k" --version 4.5.0-LIVE
"""
import argparse
import datetime
import hashlib
import json
import os
import sys

from p4k import CHANNELS, P4k, P4kError, find_p4k

GLOBAL_INI = 'Data/Localization/english/global.ini'
DCB_NAMES = ('Data/Game2.dcb', 'Data/Game.dcb')


def read_manifest(channel_dir):
    p = os.path.join(channel_dir, 'build_manifest.id')
    if not os.path.isfile(p):
        return None
    try:
        with open(p, encoding='utf-8-sig') as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def version_name(manifest, channel):
    d = (manifest or {}).get('Data') or {}
    branch = d.get('Branch') or ''
    change = d.get('RequestedP4ChangeNum') or d.get('BuildId') or ''
    num = branch.replace('sc-alpha-', '').replace('sc-', '') if branch else ''
    if not num:
        return None
    return f'{num}-{channel}.{change}' if change else f'{num}-{channel}'


def sha256(b):
    return hashlib.sha256(b).hexdigest()


def main():
    ap = argparse.ArgumentParser(description='Extrae global.ini y Game2.dcb del Data.p4k de Star Citizen.')
    ap.add_argument('--p4k', help='Ruta al Data.p4k o a la carpeta LIVE/PTU (si no, se busca sola)')
    ap.add_argument('--canal', default='LIVE', help='LIVE, PTU, EPTU, TECH-PREVIEW… (por defecto LIVE)')
    ap.add_argument('--version', help='Nombre de la carpeta de salida (por defecto, el del build_manifest.id)')
    ap.add_argument('--salida', default='versions', help='Carpeta base (por defecto versions/)')
    ap.add_argument('--extra', nargs='*', default=[], help='Otros archivos del p4k a sacar, por ruta exacta')
    ap.add_argument('--idiomas', action='store_true', help='Saca también el global.ini de los demás idiomas')
    a = ap.parse_args()

    try:
        path = find_p4k(a.canal, a.p4k)
    except P4kError as e:
        sys.exit(str(e))
    channel_dir = os.path.dirname(os.path.abspath(path))
    folder_name = os.path.basename(channel_dir).upper()
    channel = folder_name if folder_name in CHANNELS else a.canal.upper()
    manifest = read_manifest(channel_dir)
    ver = a.version or version_name(manifest, channel)
    if not ver:
        st = os.stat(path)
        ver = f'{channel}-{datetime.datetime.fromtimestamp(st.st_mtime):%Y%m%d-%H%M}'
        print(f'Aviso: no hay build_manifest.id junto al p4k; uso «{ver}». Ponle nombre con --version.')
    out = os.path.join(a.salida, ver)
    os.makedirs(out, exist_ok=True)
    print(f'P4K: {path}\nVersión: {ver}\nSalida: {out}')

    with P4k(path) as pk:
        fmt = 'v2' if not pk.entries or not pk.entries[0].local_header else 'ZIP64'
        print(f'{len(pk.entries):,} archivos en el p4k (formato {fmt})'.replace(',', '.'))
        wanted = [GLOBAL_INI]
        dcb = next((n for n in DCB_NAMES if pk.find(n)), None)
        if not dcb:
            sys.exit('No encuentro Data/Game2.dcb ni Data/Game.dcb dentro del p4k.')
        wanted.append(dcb)
        if a.idiomas:
            wanted += [e.name for e in pk.list('Data/Localization/') if e.name.lower().endswith('global.ini')
                       and e.name.lower() != GLOBAL_INI.lower()]
        wanted += a.extra
        files = {}
        for name in dict.fromkeys(wanted):
            e = pk.find(name)
            if not e:
                print(f'  no existe: {name}')
                continue
            data = pk.read(e)
            rel = name[len('Data/'):] if name.startswith('Data/') else name
            dest = os.path.join(out, *rel.split('/'))
            os.makedirs(os.path.dirname(dest), exist_ok=True)
            with open(dest, 'wb') as f:
                f.write(data)
            files[rel] = {'origen': e.name, 'bytes': len(data), 'sha256': sha256(data),
                          'cifrado': e.encrypted, 'compresion': e.method}
            print(f'  {name}  ->  {dest}  ({len(data) / 1048576:.1f} MB)')

    dcb_rel = dcb[len('Data/'):]
    with open(os.path.join(out, dcb_rel), 'rb') as f:
        head = f.read(8)
    info = {
        'version': ver, 'canal': channel, 'p4k': path,
        'p4k_bytes': os.path.getsize(path),
        'p4k_modificado': datetime.datetime.fromtimestamp(os.path.getmtime(path)).isoformat(timespec='seconds'),
        'extraido': datetime.datetime.now().isoformat(timespec='seconds'),
        'build_manifest': manifest, 'dcb': dcb_rel,
        'dcb_formato': int.from_bytes(head[4:8], 'little'), 'archivos': files,
    }
    with open(os.path.join(out, 'info.json'), 'w', encoding='utf-8') as f:
        json.dump(info, f, ensure_ascii=False, indent=2)
    print(f'Hecho. Datos del build en {os.path.join(out, "info.json")}')


if __name__ == '__main__':
    main()
