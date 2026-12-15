#!/usr/bin/env python3
"""Genera docs/copiloto/controles.json (teclas por defecto de Star Citizen) y comprueba el catálogo de órdenes.

  python3 -I generar_catalogo.py defaultProfile.xml labels.json VERSION docs/copiloto/controles.json

defaultProfile.xml está dentro de Data.p4k (Data/Libs/Config/defaultProfile.xml); se saca con
tools/datamine/p4k.py. labels.json es el de scunpacked-data (textos en inglés del juego).
"""
import re, json, sys

def cargar(perfil):
    s = open(perfil, encoding='utf-8', errors='replace').read()
    out, mapa = {}, None
    for m in re.finditer(r'<actionmap\s+name="([^"]+)"|<action\s([^>]*?)/?>', s):
        if m.group(1): mapa = m.group(1); continue
        a = dict(re.findall(r'(\w+)="([^"]*)"', m.group(2)))
        n = a.get('name')
        if not n or n in out: continue
        k = a.get('keyboard', '').strip()
        if k in ('', 'empty'): k = ''
        out[n] = {'k': k, 'm': a.get('activationMode', a.get('ActivationMode', '')), 'g': mapa,
                  'l': a.get('UILabel', '').lstrip('@')}
    return out

if __name__ == '__main__':
    perfil, labels, ver, salida = sys.argv[1:5]
    acc = cargar(perfil)
    lab = json.load(open(labels, encoding='utf-8'))
    for v in acc.values():
        v['l'] = (lab.get(v['l']) or lab.get(v['l'] + ',P') or v['l']).replace('\n', ' ')
    json.dump({'ver': ver, 'a': acc}, open(salida, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(len(acc), 'acciones,', sum(1 for v in acc.values() if v['k']), 'con tecla')
