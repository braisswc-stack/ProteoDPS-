# Añade a data.json la carga, la tripulación y los módulos de las naves modulares.
# Uso: python3 tools/modulos.py <carpeta scunpacked-data> docs/data.json
# Va después de extraer_datos.py: no cambia nada de lo que ya hay, solo añade campos.
import json, sys
from collections import Counter

R, OUT = sys.argv[1], sys.argv[2]
D = json.load(open(OUT))
SH = {s['ClassName']: s for s in json.load(open(R + '/ships.json'))}

def tier(s):
    c = Counter(b.get('MedicalTier') for b in (s.get('Seating') or {}).get('Beds') or [] if b.get('IsMedical'))
    return sum(c.values()), ', '.join(f'{n} {t}' for t, n in sorted(c.items(), reverse=True) if t)

def extra(base, var):
    """Lo que cambia una variante de la nave respecto a la de serie."""
    o = {'cg': var.get('Cargo') or 0, 'cr': (var.get('Seating') or {}).get('CrewStations') or var.get('Crew') or 0}
    pb, pv = (base.get('Power') or {}).get('UsedSegmentsGrouped') or {}, (var.get('Power') or {}).get('UsedSegmentsGrouped') or {}
    cb, cv = (base.get('Cooling') or {}).get('UsedSegmentsShields') or 0, (var.get('Cooling') or {}).get('UsedSegmentsShields') or 0
    po, pvo = (base.get('Power') or {}).get('UsedSegmentsShields') or 0, (var.get('Power') or {}).get('UsedSegmentsShields') or 0
    nuevos = [k for k in pv if k not in pb]
    dpw = sum(pv[k] for k in nuevos)
    if dpw: o['fx'] = {'o': dpw, 'co': max(0, (cv - cb) - (pvo - po))}  # la refrigeración extra del componente nuevo (la de la planta ya sale del consumo)
    ex = []
    if 'TractorBeam' in nuevos: ex.append('Rayo tractor')
    n, t = tier(var)
    if n: ex.append(f'{n} camas médicas ({t})')
    if o['cr'] != ((base.get('Seating') or {}).get('CrewStations') or 0): ex.append(f"{o['cr']} puestos de tripulación")
    if ex: o['ex'] = ex
    return o

def base_info(s):
    return {'cg': s.get('Cargo') or 0, 'cr': (s.get('Seating') or {}).get('CrewStations') or s.get('Crew') or 0}

ships = {s['id']: s for s in D['s']}
for s in D['s']:
    src = SH.get(s['id'])
    if src:
        b = base_info(src)
        s['cg'], s['cr'] = b['cg'], b['cr']

# RSI Galaxy: módulo central. En los archivos del juego el de serie, el de carga y el médico (refinería y fabricación aún vacíos)
g = ships.get('RSI_Galaxy')
if g:
    base = SH['RSI_Galaxy']
    ops = [{'id': 'base', 'n': 'De serie (Stock)', 'cg': base.get('Cargo') or 0}]
    for vid, nm in (('RSI_Galaxy_TEMP_Cargo', 'Carga'), ('RSI_Galaxy_TEMP_Medical', 'Médico (Med Bay)')):
        if vid in SH: ops.append(dict({'id': nm.split()[0].lower().replace('é', 'e'), 'n': nm}, **extra(base, SH[vid])))
    g['mods'] = [{'k': 'mod', 'n': 'Módulo', 'o': ops}]

# Aegis Retaliator: módulo delantero y trasero. El de ordenanza lleva lanzatorpedos (4 delante, 2 detrás)
def rack(cls, n_mis, tag):
    return {'id': cls, 'n': 'Aegis Retaliator Torpedo Rack', 'm': 'Aegis Dynamics', 's': 9, 'cnt': n_mis, 'mn': 9, 'mx': 9,
            'ty': 'MT', 'tg': [tag], 'fam': tag}
r = ships.get('AEGS_Retaliator')
if r:
    torp = 'MISL_S09_CS_TALN_Argos' if any(m['id'] == 'MISL_S09_CS_TALN_Argos' for m in D['m']) else None
    mods = []
    for pos, nm, cls, n, tag, hn in (('front', 'Módulo delantero', 'MRCK_S09_AEGS_Retaliator_Fore', 4, 'Retaliator_BombRack_Front', 'torpedo_launcher_fore'),
                                     ('rear', 'Módulo trasero', 'MRCK_S09_AEGS_Retaliator_Rear', 2, 'Retaliator_BombRack_Rear', 'torpedo_launcher_rear')):
        if not any(x['id'] == cls for x in D['r']): D['r'].append(rack(cls, n, tag))
        mp = {'hn': hn, 's': 9, 'mn': 9, 'rk': cls, 'ms': [torp] * n, 'ed': True, 'me': True, 'rq': [tag]}
        mods.append({'k': pos, 'n': nm, 'o': [
            {'id': 'base', 'n': 'De serie (vacío)'},
            {'id': 'carga', 'n': 'Carga', 'ex': ['Bodega de carga (el juego no da los SCU)']},
            {'id': 'ordenanza', 'n': 'Ordenanza (torpedos)', 'mp': [mp], 'ex': [f'{n} torpedos S9']}]})
    r['mods'] = mods

json.dump(D, open(OUT, 'w'), separators=(',', ':'))
print('módulos:', [(s['n'], [m['k'] for m in s['mods']]) for s in D['s'] if s.get('mods')])
