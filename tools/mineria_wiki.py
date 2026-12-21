"""Láseres, módulos y gadgets de minería de naves, y qué naves minan, desde la API de la Star Citizen Wiki.
Uso: python3 tools/mineria_wiki.py docs/minar.json docs/data.json
"""
import json, re, sys, time, urllib.request

B = 'https://api.star-citizen.wiki/api/v2/'


def bajar(url):
    for i in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'ProteoDPS'}), timeout=60) as r:
                return json.load(r)
        except Exception:
            time.sleep(2 + 3 * i)
    raise SystemExit('no se pudo bajar ' + url)


def lista(tipo):
    return bajar(B + 'items?limit=200&filter%5Btype%5D=' + tipo)['data']


def num(v):
    if isinstance(v, (int, float)):
        return float(v)
    m = re.search(r'-?\d+(\.\d+)?', str(v or ''))
    return float(m.group()) if m else 0.0


MODS = ('resistance', 'laser_instability', 'optimal_charge_window_size', 'optimal_charge_rate', 'all_charge_rates',
        'inert_materials', 'shatter_damage', 'cluster_factor', 'catastrophic_charge_rate', 'extraction_throughput')
ver = ''
laseres, modulos, gadgets = [], [], []
for x in lista('WeaponMining'):
    if re.search(r'test|_ai|placeholder', x['class_name'], re.I):
        continue
    d = bajar(B + 'items/' + x['slug'])['data']
    ver = ver or d.get('version', '')
    ml = d.get('mining_laser') or {}
    lp = ml.get('laser_power') or {}
    if not lp.get('max'):
        continue
    mm = ml.get('modifier_map') or {}
    nombre = re.sub(r'\s*Mining Laser$', '', d['name'])
    if nombre.lower().startswith('mining_laser'):
        nombre = 'Hyun S1 (Gatac)' if 'hyun' in nombre.lower() else nombre
    laseres.append({'id': d['class_name'], 'n': nombre, 'm': (d.get('manufacturer') or {}).get('name', ''),
                    's': d.get('size'), 'p': lp['max'], 'pmin': lp.get('min'), 'ex': ml.get('extraction_throughput'),
                    'ro': ml.get('optimal_range'), 'rm': ml.get('maximum_range'), 'ms': ml.get('module_slots') or 0,
                    'mod': {k: mm[k] for k in MODS if mm.get(k)}})
for x in lista('MiningModifier'):
    if x['class_name'] == 'Mining_Modules':
        continue
    d = bajar(B + 'items/' + x['slug'])['data']
    mm = d.get('mining_modifier') or {}
    mp = mm.get('modifier_map') or {}
    modulos.append({'id': d['class_name'], 'n': re.sub(r'\s*Module$', '', d['name']), 'act': mm.get('type') == 'Active',
                    'usos': mm.get('charges') if mm.get('type') == 'Active' else None, 'dur': mm.get('duration'),
                    'pw': mm.get('power_modifier'), 'mod': {k: mp[k] for k in MODS if mp.get(k)},
                    'roc': 'ROC' in d['name']})
for x in lista('Gadget'):
    if 'Mining_Gadget' not in x['class_name']:
        continue
    d = bajar(B + 'items/' + x['slug'])['data']
    mp = (d.get('mining_modifier') or {}).get('modifier_map') or {}
    gadgets.append({'id': d['class_name'], 'n': d['name'], 'mod': {k: mp[k] for k in MODS if mp.get(k)}})

# naves con láser de minería (las de ProteoDPS que minan): tamaño, cuántos cabezales y el láser de serie
data = json.load(open(sys.argv[2] if len(sys.argv) > 2 else 'docs/data.json', encoding='utf-8'))
naves = []
for sh in data['s']:
    if not re.search(r'Prospector|MOLE|Golem|Arrastra|ORIG_Orion|GAMA_Hyun', sh['id'], re.I):
        continue
    try:
        v = bajar(B + 'vehicles/' + sh['id'])['data']
    except SystemExit:
        continue
    heads = []
    def walk(ps):
        for p in ps or []:
            eq = p.get('equipped_item') or {}
            if p.get('type') == 'WeaponMining' or (eq.get('class_name') or '').startswith('Mining_Laser'):
                heads.append([(p.get('sizes') or {}).get('max') or eq.get('size'), eq.get('class_name')])
            walk(p.get('ports')); walk(eq.get('ports'))
    walk(v.get('ports'))
    if heads:
        naves.append({'id': sh['id'], 'n': sh['n'], 'cab': heads, 'ore': v.get('ore_capacity') or 0})
# fuera láseres de mano/ROC (S0) y repetidos sin datos
laseres = [l for l in laseres if l['s'] and l['s'] >= 1 and not l['n'].lower().startswith('mining_laser')]
vistos = {}
for l in sorted(laseres, key=lambda l: -len(l['mod'])):
    k = (l['n'], l['s'])
    if k not in vistos:
        vistos[k] = l
fijos = {c for n in naves for _, c in n['cab']}
laseres = [l for l in vistos.values() if l['mod'] or l['id'] in fijos]
laseres.sort(key=lambda l: (l['s'], -l['p'])); modulos.sort(key=lambda m: (m['act'], m['n'])); naves.sort(key=lambda n: n['n'])
json.dump({'ver': ver, 'fecha': time.strftime('%Y-%m-%d'), 'l': laseres, 'mo': modulos, 'g': gadgets, 'nv': naves},
          open(sys.argv[1], 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(len(laseres), 'láseres,', len(modulos), 'módulos,', len(gadgets), 'gadgets,', len(naves), 'naves mineras')
