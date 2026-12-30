"""Añade a docs/data.json las naves de recompensa de Wikelo y corrige las armas exclusivas.

Uso: python3 tools/wikelo.py <carpeta scunpacked-data> [docs]
  <carpeta> con ships.json y ship-items.json de la misma versión del juego que data.json.
Va después de extraer_datos.py y modulos.py. Se puede repetir: no duplica nada.
"""
import json, os, re, subprocess, sys, tempfile

R, DOCS = sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else 'docs'
AQUI = os.path.dirname(os.path.abspath(__file__))
WK = r'(?i)wikelo|collector'
# No son naves que dé Wikelo o no llevan armas ni componentes
FUERA = {'DRAK_Command_Module_Collector_Industrial', 'RSI_Meteor_Collector_Military'}

# --- 1. Las fichas, con el mismo extractor que las demás naves (que se salta las «collector») ---
src = open(os.path.join(AQUI, 'extraer_datos.py'), encoding='utf-8').read()
a = src.replace('|showdown|collector|', '|showdown|')
b = a.replace("if not sh.get('IsSpaceship') or sh.get('IsVehicle'):continue",
              "if not sh.get('IsSpaceship') and not re.search(r'%s|^MRAI_PulseMirai Pulse$',sh['ClassName']+(sh.get('Name') or '')):continue" % WK)
assert a != src and b != a, 'extraer_datos.py ha cambiado'
with tempfile.TemporaryDirectory() as t:
    p, o = os.path.join(t, 'e.py'), os.path.join(t, 'o.json')
    open(p, 'w', encoding='utf-8').write(b)
    subprocess.run([sys.executable, p, R, 'x', o], check=True, stdout=subprocess.DEVNULL)
    N = json.load(open(o, encoding='utf-8'))
RAW = {s['ClassName']: s for s in json.load(open(R + '/ships.json', encoding='utf-8'))}
D = json.load(open(DOCS + '/data.json', encoding='utf-8'))
W, C = {w['id']: w for w in D['w']}, {c['id']: c for c in D['c']}
ids = {k: {x['id'] for x in D[k]} for k in 'wcmr'}

wik = [s for s in N['s'] if re.search(WK, s['id'] + s['n']) and s['id'] not in FUERA and (s['hp'] or s.get('cp'))]
# La Pulse de Wikelo está en el juego pero no en la fuente. Cambia solo el refrigerador (S0, que la app no trata)
pu = next((s for s in N['s'] if s['id'] == 'MRAI_Pulse'), None)
if pu and not any('Pulse' in s['id'] for s in wik):
    wik.append(dict(pu, id='MRAI_Pulse_Collector_Civ', n='Mirai Pulse Wikelo Special'))
    RAW['MRAI_Pulse_Collector_Civ'] = RAW['MRAI_Pulse']

vistas = {s['id'] for s in D['s']}
def base(i):
    p = i.split('_')
    while len(p) > 2:
        p = p[:-1]
        q = '_'.join(p)
        c = sorted((x for x in vistas if x == q or re.fullmatch(re.escape(q) + r'_BIS\d+', x)), key=len)
        if c: return c[0]
    return {'RSI_Meteor_Collector_Stealth': 'RSI_Meteor_TEMP_LaserRepeater'}.get(i)

premio = {}
for m in json.load(open(DOCS + '/misiones.json', encoding='utf-8'))['m']:
    if m.get('bo') == 'w':
        for x in m.get('it') or []: premio.setdefault(x[0].strip().lower(), m['t'])

nuevas = []
for s in wik:
    s['n'] = s['n'].strip()
    r = RAW[s['id']]
    s['rg'] = round(s['rg'])
    s['cg'], s['cr'] = r.get('Cargo') or 0, (r.get('Seating') or {}).get('CrewStations') or r.get('Crew') or 0
    s['wk'] = premio.get(s['n'].lower(), '')
    for h in s['hp']: assert not h['w'] or h['w'] in ids['w'], h
    for h in s.get('cp', []): assert not h['w'] or h['w'] in ids['c'], h
    for h in s.get('mp', []):
        assert not h['rk'] or h['rk'] in ids['r'], h
        assert all(not m or m in ids['m'] for m in h['ms']), h
    if s['id'] in vistas:
        next(x for x in D['s'] if x['id'] == s['id'])['wk'] = s['wk']
    else:
        nuevas.append(s)
D['s'] += nuevas

# --- 2. Armas exclusivas: que el requisito del hueco y la etiqueta del arma se entiendan ---
tags = {(x.get('stdItem') or {}).get('ClassName'): (x['stdItem'].get('Tags') or []) for x in json.load(open(R + '/ship-items.json', encoding='utf-8')) if x.get('stdItem')}
pide = {t for s in D['s'] for h in s['hp'] for t in h.get('rq') or []}
for w in D['w']:
    if w.get('lk'): w['lk'] = w['lk'].lstrip('$')
    ok = [t.lstrip('$') for t in tags.get(w['id'], []) if t.lstrip('$') in pide]
    if ok and w.get('lk') not in ok: w['lk'] = ok[0]
def cabe(x, h):
    rq = h.get('rq') or []
    return (h.get('mn') or h['s']) <= x['s'] <= h['s'] and ((x.get('lk') in rq or any(t in rq for t in x.get('xl') or [])) if rq else not x.get('lk'))
for s in D['s']:
    for h in s['hp'] + (s.get('cp') or []):
        x = (C if 't' in h else W).get(h['w'])
        if not x or cabe(x, h): continue
        if x['s'] < h.get('mn', h['s']): h['mn'] = x['s']      # la pieza de serie es de un tamaño menor
        if not cabe(x, h) and h.get('rq'):                     # el juego la monta de serie aunque no lleve la etiqueta
            x.setdefault('xl', [])
            x['xl'] += [t for t in h['rq'] if t not in x['xl']]
        assert cabe(x, h), (s['id'], h, x)
json.dump(D, open(DOCS + '/data.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))

# --- 3. Holograma y foto: los de la nave base ---
idx = json.load(open(DOCS + '/modelos/index.json')); fot = json.load(open(DOCS + '/fotos.json', encoding='utf-8'))
for s in D['s']:
    if 'wk' not in s: continue
    i, b = s['id'], base(s['id'])
    if os.path.exists(f'{DOCS}/modelos/{i}.pnv'): idx[i] = i + '.pnv'
    elif b in idx: idx.setdefault(i, idx[b])
    if b in fot: fot.setdefault(i, fot[b])
    if i not in idx or i not in fot: print('sin', '3D' if i not in idx else '', 'foto' if i not in fot else '', i, b)
json.dump(idx, open(DOCS + '/modelos/index.json', 'w'), indent=0)
json.dump(fot, open(DOCS + '/fotos.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))

# --- 4. Las que minan ---
M = json.load(open(DOCS + '/minar.json', encoding='utf-8')); nv = {n['id']: n for n in M['nv']}
def laser(p, a):
    if (p.get('ClassName') or '').startswith('Mining_Laser'): a.append([p.get('MaxSize') or p.get('InstalledSize'), p['ClassName']])
    for x in p.get('Loadout') or []: laser(x, a)
for s in D['s']:
    if 'wk' in s and s['id'] not in nv and base(s['id']) in nv:
        a = []
        for p in RAW[s['id']]['Loadout']: laser(p, a)
        print('mina', s['id'], a, nv[base(s['id'])]['cab'])
        M['nv'].append(dict(nv[base(s['id'])], id=s['id'], n=s['n'], **({'cab': a} if a else {})))
json.dump(M, open(DOCS + '/minar.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(len(nuevas), 'nuevas;', sum('wk' in s for s in D['s']), 'de Wikelo;', len(D['s']), 'naves; sin misión:', [s['n'] for s in D['s'] if s.get('wk') == ''])
print('exclusivas', [(w['n'], w['lk'], w.get('xl')) for w in D['w'] if w.get('xl')])
