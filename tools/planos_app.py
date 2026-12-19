"""Convierte el volcado compacto de planos (sacado del juego con el datamine)
en docs/planos.json para el apartado «Planos» de la app.

Uso: python3 tools/planos_app.py planos-compacto.json docs/planos.json
"""
import json, re, sys

src, dst = sys.argv[1], sys.argv[2]
d = json.load(open(src, encoding='utf-8'))
res = d['res']

# Recupera el indice de recurso de cada elemento de roca (en el volcado van por uuid)
from collections import Counter, defaultdict
vot = defaultdict(Counter)
for i, lst in d['mat'].items():
    for ri, mn, mx, p in lst:
        c = [el[0] for el in d['rock'][ri]['el'] if el[1] == mn and el[2] == mx]
        for u in set(c):
            vot[u][int(i)] += 1.0 / len(set(c))
u2i = {u: c.most_common(1)[0][0] for u, c in vot.items()}

def base(n):
    n = n.lower()
    n = re.sub(r'\((ore|raw|r)\)', '', n)
    n = re.sub(r'\b(ore|raw)\b', '', n)
    n = n.replace('pressurized', '').replace('quantainium', 'quantanium')
    n = n.strip()
    return 'stileron' if n == 'sileron' else n  # la roca "Sileron Ore" es el Stileron de las recetas

ZONA = {
    'stanton1': 'Hurston', 'stanton1a': 'Arial', 'stanton1b': 'Aberdeen', 'stanton1c': 'Magda', 'stanton1d': 'Ita',
    'stanton2a': 'Cellin', 'stanton2b': 'Daymar', 'stanton2c': 'Yela', 'stanton3a': 'Lyria', 'stanton3b': 'Wala',
    'stanton4': 'microTech', 'stanton4a': 'Calliope', 'stanton4b': 'Clio', 'stanton4c': 'Euterpe',
    'pyro1': 'Pyro I', 'pyro2': 'Monox (Pyro II)', 'pyro3': 'Bloom (Pyro III)', 'pyro4': 'Pyro IV',
    'pyro5a': 'Ignis (Pyro V)', 'pyro5b': 'Vatra (Pyro V)', 'pyro5c': 'Adir (Pyro V)', 'pyro5d': 'Fairo (Pyro V)',
    'pyro5e': 'Fuego (Pyro V)', 'pyro5f': 'Vuur (Pyro V)', 'pyro6': 'Terminus (Pyro VI)',
    'aaronhalo': 'Aaron Halo', 'stanton2c_belt': 'Cinturón de Yela',
    'pyro_akirocluster': 'Cúmulo Akiro', 'pyro_cool01': 'Campo frío 1', 'pyro_cool02': 'Campo frío 2',
    'pyro_warm01': 'Campo cálido 1', 'pyro_warm02': 'Campo cálido 2', 'pyro_deepspaceasteroids': 'Asteroides de espacio profundo',
    'nyx_glaciemring': 'Anillo Glaciem', 'nyx_keegerbelt': 'Cinturón Keeger',
    'asteroidcluster_low_yield': 'Cúmulos de asteroides (rendimiento bajo)',
    'asteroidcluster_medium_yield': 'Cúmulos de asteroides (rendimiento medio)',
    'lagrange_occupied': 'Puntos Lagrange (ocupados)',
}
def zona(z):
    parts = z.split('/')
    sistema = parts[1].capitalize() if len(parts) > 1 else ''
    k = re.sub(r'^hpp_', '', parts[-1])
    m = re.match(r'lagrange_([a-g])$', k)
    n = ZONA.get(k) or (f'Punto Lagrange {m.group(1).upper()}' if m else k.replace('_', ' '))
    return f'{sistema} · {n}' if sistema else n
GRUPO = {'FPS_Mineables': 'mano', 'GroundVehicle_Mineables': 'roc', 'SpaceShip_Mineables': 'nave'}

# rocas -> por material base
mine = {}
for r in d['rock']:
    zs = [[zona(z), GRUPO.get(g, g), p] for z, g, p, gp in r['z']]
    zs.sort(key=lambda x: -x[2])
    for el in r['el']:
        i = u2i.get(el[0])
        if i is None:
            continue
        mine.setdefault(base(res[i]), []).append([r['n'], el[1], el[2], round(el[3], 3), zs])
for k, v in list(mine.items()):
    agg = {}
    for rn, mn, mx, pr, zs in v:
        a = agg.setdefault((rn, mn, mx, pr), {})
        for z, g, p in zs:
            a[(z, g)] = max(a.get((z, g), 0), p)
    mine[k] = sorted([[rn, mn, mx, pr, sorted([[z, g, p] for (z, g), p in a.items()], key=lambda x: (-x[2], x[0]))]
                      for (rn, mn, mx, pr), a in agg.items()], key=lambda x: (-x[2], x[0]))

# Rocas de cueva (slotpreset Loot_Caves_Unoccupied_Sand_Stanton, peso total 201.3); el extractor
# general solo mira los provider presets de superficie/asteroides, así que se añaden a mano.
CUEVA = 'Stanton · Cuevas de arena'
def cueva(*pesos):
    return round(sum(pesos) / 201.3 * 100, 1)
mine.setdefault('carinite', []).extend([
    ['Depósito de Carinite (cueva)', 50, 100, 1, [[CUEVA, 'mano', cueva(7, 10, 5)]]],
    ['Depósito de Carinite (cueva, ROC)', 50, 100, 1, [[CUEVA, 'roc', cueva(3, 5, 2)]]]])
mine.setdefault('carinite (pure)', []).append(['Depósito de Carinite pura (cueva)', 50, 100, 1, [[CUEVA, 'mano', cueva(1)]]])
mine.setdefault('saldynium', []).append(['Depósito de Saldynium (cueva)', 50, 100, 1, [[CUEVA, 'mano', cueva(10, 13, 7)]]])

# Materiales que no salen de rocas: cómo se consiguen.
NOTA = {
    'sadaryx': 'Mineral de cueva (depósito de Sadaryx, 50–100 %) que se extrae a mano con multiherramienta. '
               'En la 5.0 no aparece en ninguna tabla de generación del juego: puede que salga solo en eventos o en sitios concretos.',
    'degnous root': 'Planta: se recolecta a mano. Crece en Hurston y microTech (Stanton), en las zonas en disputa y en los búnkeres de asteroides.',
    'pouchweed': 'Planta: se recolecta a mano en superficie. No aparece en las tablas de generación; búscala en la vegetación de los planetas.',
    'yormandi eye': 'Parte de criatura: se saca del gusano Yormandi (misiones ASD Delving).',
    'valakkar fang (apex)': 'Parte de criatura: colmillo del Valakkar ápex (gusano de arena gigante), al matarlo.',
    'widow': 'Droga ilegal (mercancía): se compra en puestos de contrabando o se consigue en misiones de transporte. No se mina.',
    'elespo': 'Mercancía fabricada: se compra en terminales de comercio. No se mina.',
    'recycled material composite': 'Se obtiene con salvamento: raspando cascos (Vulture, Reclaimer, multiherramienta) y procesando la chatarra. No se mina.',
}

TIPO = {'careerboard': 'Tablón de carrera', 'defendship': 'Defender nave', 'destroyitems': 'Destruir objetos',
        'killship': 'Eliminar nave', 'killnpc': 'Eliminar objetivo', 'fps': 'Mercenario a pie', 'mercenary_fps': 'Mercenario a pie',
        'mercenary_ship': 'Mercenario con nave', 'recovercargo': 'Recuperar carga', 'recoveritem': 'Recuperar objeto',
        'retrieveitem': 'Recuperar objeto', 'shipambush': 'Emboscada', 'ambush': 'Emboscada', 'escortships': 'Escolta',
        'shipwaveattack': 'Oleadas de naves', 'patrol': 'Patrulla', 'hauling': 'Transporte de carga', 'courier': 'Mensajería',
        'killanimals': 'Caza de animales', 'resourcegathering': 'Recolección de recursos', 'resourcegathering_shipsalvage': 'Salvamento',
        'generator': 'Misiones generales', 'defenddestructibleentities': 'Defender estructuras',
        'defendentitiesandescort': 'Defender y escoltar', 'recoverdata': 'Recuperar datos', 'fpskill': 'Eliminar a pie',
        'killfps': 'Eliminar a pie', 'eliminatespecific': 'Eliminar objetivo concreto'}
AGN = {'thecollector': 'The Collector', 'bountyhunterguild': 'Bounty Hunters Guild', 'hockrowagency': 'Hockrow Agency',
       'foxwellenforcement': 'Foxwell Enforcement', 'eckhartsecurity': 'Eckhart Security', 'citizensforprosperity': 'Citizens for Prosperity',
       'redwind': 'Red Wind', 'lingfamilyhauling': 'Ling Family Hauling', 'intersecdefensesolutions': 'InterSec Defense Solutions',
       'bitzeros': 'BitZeros', 'deadsaints': 'Dead Saints', 'ftl': 'FTL Courier', 'battaglia': 'Battaglia', 'vaughn': 'Vaughn',
       'headhunters': 'Headhunters'}
def mision(t, gen, dbg):
    parts = gen.split('/')
    if 'contractgenerator' in parts:
        parts = parts[parts.index('contractgenerator') + 1:]
    dirs = [x for x in parts[:-1] if not x.endswith('_guild') and x not in ('missionproviders', 'shipbattles')]
    ag = dirs[0] if dirs else re.sub(r'_generator$', '', parts[-1])
    an = AGN.get(ag.replace(' ', '')) or ag.title()
    if not t:
        k = dbg.split('_', 1)[1].lower() if '_' in dbg else dbg.lower()
        t = TIPO.get(k) or re.sub(r'(?<=[a-z])(?=[A-Z])', ' ', dbg.split('_', 1)[-1]).replace('_', ' ')
    t = t.replace('TargetName', 'objetivo').replace('at Location', 'en una ubicación')
    return [t, an]

# misiones: une las repetidas y deja una entrada por mision en cada plano (la mejor probabilidad)
mis = [mision(*m) for m in d['mis']]
key = {}
mtab = []
remap = []
for m in mis:
    k = tuple(m)
    if k not in key:
        key[k] = len(mtab); mtab.append(m)
    remap.append(key[k])
for b in d['bp']:
    best = {}
    for mi, p in b[5]:
        k = remap[mi]
        best[k] = max(best.get(k, 0), p)
    b[5] = [[k, round(p, 4)] for k, p in best.items()]

out = {
    'ver': d['ver'], 'res': res, 'rb': [base(n) for n in res], 'cat': d['cat'], 'rec': d['rec'],
    'bp': d['bp'], 'mis': mtab, 'mine': mine, 'nota': NOTA,
}
json.dump(out, open(dst, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('planos', len(out['bp']), 'materiales con mineria', len(mine), sorted(mine))
print('materiales de crafteo sin mineria', sorted({res[i] for r in d['rec'] for i in []}))
