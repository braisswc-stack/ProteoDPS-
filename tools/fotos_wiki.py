#!/usr/bin/env python3
"""Fotos de las naves desde la API de la Star Citizen Wiki (api.star-citizen.wiki).

Guarda en docs/fotos.json solo los enlaces a las fotos (miniatura de 640 px de media.starcitizen.tools),
no las imágenes: la app las carga desde la wiki y, si una nave nueva no está aquí, la pide a la API ella sola.
Las variantes sin foto propia (…_Teach, …_BTALA, …_Military…) usan la de la nave base.

Uso:  python3 tools/fotos_wiki.py
"""
import json, subprocess, time, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
API = 'https://api.star-citizen.wiki/api/v2/vehicles/'

def foto(cls):
    # curl: la API (detrás de Cloudflare) rechaza el User-Agent de urllib
    r = subprocess.run(['curl', '-s', '-m', '30', '-H', 'User-Agent: ProteoDPS-fotos', API + cls], capture_output=True)
    try:
        d = json.loads(r.stdout).get('data') or {}
    except ValueError:
        return None
    im = d.get('images') or []
    return (im[0].get('thumbnail_url') or im[0].get('original_url')) if im else ''

def main():
    ids = [s['id'] for s in json.loads((ROOT / 'docs/data.json').read_text())['s']]
    out, sin = {}, []
    for i in ids:
        cands = [i]
        p = i.split('_')
        while len(p) > 2:
            p = p[:-1]; cands.append('_'.join(p))
        u = ''
        for c in cands:
            u = foto(c); time.sleep(0.2)
            if u: break
        if u: out[i] = u
        else: sin.append(i)
    (ROOT / 'docs/fotos.json').write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')))
    print(f'{len(out)}/{len(ids)} naves con foto. Sin foto: {", ".join(sin) or "ninguna"}')

if __name__ == '__main__':
    main()
