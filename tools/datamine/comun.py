"""Utilidades compartidas: abrir una versión extraída."""
import json
import os
import sys

from dataforge import DataForge, load_localization


def resolve_version(v, base='versions'):
    """Acepta el nombre de una versión (carpeta dentro de versions/) o una ruta."""
    for p in (v, os.path.join(base, v)):
        if os.path.isdir(p):
            return p
    sys.exit(f'No encuentro la versión «{v}» (ni como carpeta ni en {base}/).')


def open_version(v=None, dcb=None, base='versions', with_loc=False):
    if dcb:
        folder, path = os.path.dirname(dcb), dcb
    else:
        folder = resolve_version(v, base)
        name = 'Game2.dcb'
        info = os.path.join(folder, 'info.json')
        if os.path.isfile(info):
            with open(info, encoding='utf-8') as f:
                name = json.load(f).get('dcb', name)
        path = os.path.join(folder, name)
        if not os.path.isfile(path):
            path = os.path.join(folder, 'Game.dcb')
    with open(path, 'rb') as f:
        db = DataForge(f.read())
    loc = None
    if with_loc:
        ini = os.path.join(folder, 'Localization', 'english', 'global.ini')
        if os.path.isfile(ini):
            loc = load_localization(ini)
        else:
            print(f'Aviso: no encuentro {ini}; los textos @clave se quedan sin traducir.', file=sys.stderr)
    return db, loc, folder
