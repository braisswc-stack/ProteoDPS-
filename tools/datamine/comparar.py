#!/usr/bin/env python3
"""Paso 3: compara dos versiones extraídas y dice qué ha cambiado.

Compara:
  * textos (global.ini): claves nuevas, quitadas y cambiadas
  * esquema del DCB: structs nuevos o quitados y campos añadidos o quitados
  * records: nuevos, quitados y, para los que siguen, qué valores han cambiado (campo a campo)

Exportar y comparar todos los records lleva tiempo; acota con --tipo y --filtro.

Ejemplos:
  python comparar.py 4.4.0-LIVE 4.5.0-LIVE --tipo EntityClassDefinition --filtro "*scitem/ships/weapons*"
  python comparar.py 4.4.0-LIVE 4.5.0-PTU --solo-textos
  python comparar.py A B --salida informe.md
"""
import argparse
import json
import os
import sys

from comun import open_version, resolve_version
from dataforge import load_localization


def flatten(v, path='', out=None):
    """Convierte el JSON de un record en {ruta: valor}."""
    if out is None:
        out = {}
    if isinstance(v, dict):
        for k, x in v.items():
            if k in ('_Pointer_',):
                continue
            flatten(x, f'{path}.{k}' if path else k, out)
    elif isinstance(v, list):
        out[f'{path}.#'] = len(v)
        for i, x in enumerate(v):
            flatten(x, f'{path}[{i}]', out)
    else:
        out[path] = v
    return out


def same(a, b, tol):
    if isinstance(a, float) or isinstance(b, float):
        try:
            return abs(a - b) <= tol * max(1.0, abs(a), abs(b))
        except TypeError:
            return False
    return a == b


def diff_records(ra, rb, tol):
    fa, fb = flatten(ra), flatten(rb)
    ch = []
    for k in fa.keys() | fb.keys():
        if k not in fb:
            ch.append((k, fa[k], '(quitado)'))
        elif k not in fa:
            ch.append((k, '(nuevo)', fb[k]))
        elif not same(fa[k], fb[k], tol):
            ch.append((k, fa[k], fb[k]))
    return sorted(ch)


def schema(db):
    return {s[0]: [f'{name}:{dt:x}:{conv}' for name, dt, conv, _si, _o in db.layout(i)] for i, s in enumerate(db.structs)}


def short(v, n=80):
    s = json.dumps(v, ensure_ascii=False) if not isinstance(v, str) else v
    return s if len(s) <= n else s[:n - 1] + '…'


def main():
    ap = argparse.ArgumentParser(description='Compara dos versiones extraídas de Star Citizen.')
    ap.add_argument('antes'); ap.add_argument('despues')
    ap.add_argument('--base', default='versions')
    ap.add_argument('--tipo', help='Solo records de este struct (p. ej. EntityClassDefinition)')
    ap.add_argument('--filtro', help='Solo records cuyo nombre o ruta coincida (admite *)')
    ap.add_argument('--solo-textos', action='store_true', help='Compara solo global.ini')
    ap.add_argument('--sin-valores', action='store_true', help='No compara valores, solo records nuevos y quitados')
    ap.add_argument('--tolerancia', type=float, default=1e-6, help='Diferencia relativa ignorada en decimales')
    ap.add_argument('--max', type=int, default=40, help='Cambios por record que se muestran (por defecto 40)')
    ap.add_argument('--salida', help='Guarda el informe en Markdown (y un .json con todo al lado)')
    a = ap.parse_args()

    A, B = resolve_version(a.antes, a.base), resolve_version(a.despues, a.base)
    lines, report = [], {'antes': a.antes, 'despues': a.despues}

    def out(s=''):
        lines.append(s)
        print(s)

    out(f'# Cambios de {a.antes} a {a.despues}\n')

    # ---------- textos ----------
    ia, ib = (os.path.join(x, 'Localization', 'english', 'global.ini') for x in (A, B))
    if os.path.isfile(ia) and os.path.isfile(ib):
        la, lb = load_localization(ia), load_localization(ib)
        nuevas = sorted(lb.keys() - la.keys())
        quitadas = sorted(la.keys() - lb.keys())
        cambiadas = sorted(k for k in la.keys() & lb.keys() if la[k] != lb[k])
        report['textos'] = {'nuevos': {k: lb[k] for k in nuevas}, 'quitados': {k: la[k] for k in quitadas},
                            'cambiados': {k: [la[k], lb[k]] for k in cambiadas}}
        out(f'## Textos (global.ini)\n\n{len(nuevas)} nuevos, {len(quitadas)} quitados, {len(cambiadas)} cambiados.\n')
        for k in cambiadas[:a.max]:
            out(f'- `{k}`: «{short(la[k])}» → «{short(lb[k])}»')
        for k in nuevas[:a.max]:
            out(f'- nuevo `{k}`: «{short(lb[k])}»')
        out()
    else:
        out('(No hay global.ini en las dos versiones; me salto los textos.)\n')
    if a.solo_textos:
        return finish(a, lines, report)

    # ---------- esquema ----------
    print('Leyendo los dos DCB…', file=sys.stderr)
    dba, _, _ = open_version(dcb=None, v=A, base=a.base)
    dbb, _, _ = open_version(dcb=None, v=B, base=a.base)
    sa, sb = schema(dba), schema(dbb)
    ns, qs = sorted(sb.keys() - sa.keys()), sorted(sa.keys() - sb.keys())
    cs = {}
    for k in sa.keys() & sb.keys():
        if sa[k] != sb[k]:
            fa, fb = set(sa[k]), set(sb[k])
            cs[k] = {'nuevos': sorted(fb - fa), 'quitados': sorted(fa - fb)}
    report['esquema'] = {'structs_nuevos': ns, 'structs_quitados': qs, 'structs_cambiados': cs}
    out(f'## Esquema del DCB (v{dba.version} → v{dbb.version})\n\n'
        f'{len(ns)} structs nuevos, {len(qs)} quitados, {len(cs)} con campos cambiados.\n')
    for k in sorted(cs)[:a.max]:
        out(f'- `{k}`: + {", ".join(x.split(":")[0] for x in cs[k]["nuevos"]) or "—"}; '
            f'− {", ".join(x.split(":")[0] for x in cs[k]["quitados"]) or "—"}')
    out()

    # ---------- records ----------
    if a.tipo and a.tipo not in dba.struct_index and a.tipo not in dbb.struct_index:
        sys.exit(f'No existe el struct «{a.tipo}» en ninguna de las dos versiones.')

    def pick(db):
        if a.tipo and a.tipo not in db.struct_index:
            return {}
        return {r.id: r for r in db.find_records(a.filtro, a.tipo)}
    ra, rb = pick(dba), pick(dbb)
    nuevos = sorted((rb[i] for i in rb.keys() - ra.keys()), key=lambda r: r.file)
    quitados = sorted((ra[i] for i in ra.keys() - rb.keys()), key=lambda r: r.file)
    out(f'## Records{" de tipo " + a.tipo if a.tipo else ""}{" que coinciden con " + a.filtro if a.filtro else ""}\n\n'
        f'{len(nuevos)} nuevos, {len(quitados)} quitados, {len(ra.keys() & rb.keys())} en las dos versiones.\n')
    report['records'] = {'nuevos': [[r.id, r.name, r.file] for r in nuevos],
                         'quitados': [[r.id, r.name, r.file] for r in quitados], 'cambiados': {}}
    for r in nuevos[:a.max * 5]:
        out(f'- nuevo: {r.name}  ({r.file})')
    for r in quitados[:a.max * 5]:
        out(f'- quitado: {r.name}  ({r.file})')
    out()
    if a.sin_valores:
        return finish(a, lines, report)

    comunes = sorted(ra.keys() & rb.keys(), key=lambda i: ra[i].file)
    out('## Valores cambiados\n')
    n_ch = 0
    for k, gid in enumerate(comunes, 1):
        if k % 500 == 0:
            print(f'  {k} / {len(comunes)}', file=sys.stderr)
        ch = diff_records(dba.export_record(ra[gid]), dbb.export_record(rb[gid]), a.tolerancia)
        if not ch:
            continue
        n_ch += 1
        report['records']['cambiados'][gid] = {'nombre': rb[gid].name, 'archivo': rb[gid].file,
                                               'cambios': [[p, x, y] for p, x, y in ch]}
        out(f'### {rb[gid].name}\n`{rb[gid].file}`\n')
        for p, x, y in ch[:a.max]:
            out(f'- `{p}`: {short(x)} → {short(y)}')
        if len(ch) > a.max:
            out(f'- … y {len(ch) - a.max} cambios más')
        out()
    out(f'{n_ch} de {len(comunes)} records con cambios.')
    return finish(a, lines, report)


def finish(a, lines, report):
    if a.salida:
        with open(a.salida, 'w', encoding='utf-8') as f:
            f.write('\n'.join(lines) + '\n')
        js = os.path.splitext(a.salida)[0] + '.json'
        with open(js, 'w', encoding='utf-8') as f:
            json.dump(report, f, ensure_ascii=False, indent=1)
        print(f'\nInforme: {a.salida} (y todo el detalle en {js})', file=sys.stderr)


if __name__ == '__main__':
    main()
