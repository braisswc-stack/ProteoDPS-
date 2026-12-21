"""Precios de compra y alquiler de las naves en el juego (aUEC), de la API de la Star Citizen Wiki
(que los toma de UEX). Uso: python3 tools/precios_wiki.py docs/data.json docs/precios.json
"""
import json, sys, time, urllib.request

API = 'https://api.star-citizen.wiki/api/v2/vehicles?limit=100&page='
data = json.load(open(sys.argv[1], encoding='utf-8'))
ids = {s['id'].lower(): s['id'] for s in data['s']}


def bajar(url):
    for i in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'ProteoDPS'}), timeout=60) as r:
                return json.load(r)
        except Exception:
            time.sleep(2 + 3 * i)
    raise SystemExit('no se pudo bajar ' + url)


def sitio(p):
    loc = p.get('starmap_location') or {}
    sis = loc.get('star_system_name') or ''
    return (p.get('terminal_name') or '') + (' · ' + sis if sis else '')


out, ver, pag = {}, '', 1
while True:
    d = bajar(API + str(pag))
    for v in d['data']:
        cid = ids.get((v.get('class_name') or '').lower())
        if not cid:
            continue
        ux = v.get('uex_prices') or {}
        comp = sorted((p for p in ux.get('purchase') or [] if p.get('price_buy')), key=lambda p: p['price_buy'])
        alq = sorted((p for p in ux.get('rental') or [] if p.get('price_rent')), key=lambda p: p['price_rent'])
        if not comp and not alq and not v.get('msrp'):
            continue
        e = {}
        if comp:
            e['c'] = comp[0]['price_buy']; e['cd'] = sorted({sitio(p) for p in comp if p['price_buy'] == comp[0]['price_buy']})[:4]
            e['cn'] = len(comp)
        if alq:
            e['a'] = alq[0]['price_rent']; e['ad'] = sorted({sitio(p) for p in alq if p['price_rent'] == alq[0]['price_rent']})[:3]
        if v.get('msrp'):
            e['usd'] = v['msrp']
        out[cid] = e
        ver = ver or v.get('version') or ''
    if pag >= d['meta']['last_page']:
        break
    pag += 1
json.dump({'ver': ver, 'fecha': time.strftime('%Y-%m-%d'), 'p': out}, open(sys.argv[2], 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(len(out), 'naves con precio;', sum('c' in e for e in out.values()), 'se compran en el juego')
