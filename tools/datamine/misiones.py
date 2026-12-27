"""misiones.py: saca TODAS las misiones (contratos) del juego con tipo, faccion, rangos, dificultad,
tiempo, recompensas, planos, requisitos, enemigos y carga. Salida: misiones-5.0.json"""
import os, re, json, collections
import xml.etree.ElementTree as ET
B = 'D:\\proteodps-datamine\\'
R = B + r'scdata\Data\Libs\Foundry\Records'
NUL = '00000000-0000-0000-0000-000000000000'
LOC = {}
for line in open(B + r'scdata\Data\Localization\english\global.ini', encoding='utf-8-sig', errors='ignore'):
    k, s, v = line.rstrip('\n').partition('=')
    if s:
        LOC[k.split(',')[0].lower()] = v.strip()
def loc(k):
    if not k: return ''
    if k.startswith('@'):
        v = LOC.get(k[1:].lower(), '')
        return '' if 'PLACEHOLDER' in v or v.startswith('<=') else v
    return k
IDX = {}
def indexa(sub):
    for root, _, fs in os.walk(os.path.join(R, sub)):
        for f in fs:
            p = os.path.join(root, f)
            if os.path.getsize(p) > 50e6: continue
            t = open(p, encoding='utf-8', errors='ignore').read()
            rel = os.path.relpath(p, R).replace('\\', '/')
            for m in re.finditer(r'<([\w.]+)\s([^>]*?__ref="([0-9a-f-]{36})"[^>]*)>', t):
                dn = re.search(r'\b(?:displayName|name|Name|title|LocalisedTypeName)="(@[^"]+)"', m.group(2))
                IDX[m.group(3)] = (rel, m.group(1).split('.')[-1], loc(dn.group(1)) if dn else '')
for sub in ('reputation', 'factions', 'starmap', 'missiongiver', 'missiondata', 'missiontype', 'ssolarsystem', 'crafting\\blueprints', 'crafting\\blueprintrewards',
            'contracts\\contracttemplates', 'contracts\\contractdifficultyprofiles', 'contracts\\contractrewards', 'contracts\\contractscenarios'):
    indexa(sub)
print('indice', len(IDX))
def nm(u):
    x = IDX.get(u)
    return (x[2] or x[1]) if x else ''
def ty(x): return x.attrib.get('__polymorphicType') or x.tag
def clean(s): return s.replace('\\n', '\n').strip()

# importes de reputacion y etiquetas
AMT = {}
for u, v in IDX.items():
    if v[0].startswith('reputation/'):
        pass
for root, _, fs in os.walk(os.path.join(R, 'reputation')):
    for f in fs:
        t = open(os.path.join(root, f), encoding='utf-8', errors='ignore').read()
        m = re.search(r'<SReputationRewardAmount[^>]*?reputationAmount="(-?[\d.]+)"[^>]*?__ref="([0-9a-f-]{36})"', t)
        if m: AMT[m.group(2)] = float(m.group(1))
print('importes rep', len(AMT))
TAG = {}
for root, _, fs in os.walk(os.path.join(R, 'tagdatabase')):
    for f in fs:
        t = open(os.path.join(root, f), encoding='utf-8', errors='ignore').read()
        for m in re.finditer(r'tagName="([^"]*)"[^>]*?__ref="([0-9a-f-]{36})"', t): TAG[m.group(2)] = m.group(1)
print('tags', len(TAG))

BPF = {u: os.path.basename(v[0])[:-4] for u, v in IDX.items() if v[0].startswith('crafting/blueprints/crafting/')}
POOL = {}
for u, v in IDX.items():
    if v[0].startswith('crafting/blueprintrewards/'):
        POOL[u] = [[BPF.get(x.attrib.get('blueprintRecord'), ''), float(x.attrib.get('weight', 1))] for x in ET.parse(os.path.join(R, v[0])).getroot().iter('BlueprintReward')]

def nums(x):
    """barcos/NPC: suma de cantidades por grupo (min..max entre opciones)"""
    a = b = 0
    for g in x.iter():
        if g.tag == 'options' and len(g):
            c = [int(float(o.attrib.get('concurrentAmount', o.attrib.get('amount', 1)) or 1)) for o in g if 'SpawnDescription' in o.tag]
            if c: a += min(c); b += max(c)
    return a, b

def params(x):
    o = {}
    if x is None: return o
    for t in ('ContractStringParam', 'ContractBoolParam', 'ContractIntParam'):
        for p in x.iter(t): o.setdefault(p.attrib.get('param'), p.attrib.get('value'))
    return o

TPL = {}
for u, v in IDX.items():
    if not v[0].startswith('contracts/contracttemplates/'): continue
    r = ET.parse(os.path.join(R, v[0])).getroot()
    if r.attrib.get('__ref') != u: continue
    di = next(r.iter('ContractDisplayInfo'), None)
    ap = next(r.iter('additionalParams'), None)
    dl = next(r.iter('contractDeadline'), None)
    ls = [loc(x.attrib.get('value')) for x in di.iter('LocID')] if di is not None else []
    TPL[u] = {'n': os.path.basename(v[0])[:-4], 'type': di.attrib.get('type') if di is not None else '', 'ill': di.attrib.get('illegal') if di is not None else '',
              'loc': ls, 'ap': dict(ap.attrib) if ap is not None else {}, 'dl': dl.attrib.get('missionCompletionTime') if dl is not None else '',
              'nfr': r.attrib.get('notForRelease'), 'res': r}
print('plantillas', len(TPL))

OUT = []; C = collections.Counter(); items = set()
def lee_props(nodos):
    """propiedades de la mision: enemigos y carga. La del contrato manda sobre la del grupo."""
    vistos = {}
    for n in nodos:
        if n is None: continue
        for mp in n.iter('MissionProperty'):
            vistos.setdefault(mp.attrib.get('missionVariableName'), mp)
    en = {}; hau = []
    for k, mp in vistos.items():
        for x in mp.iter():
            t = ty(x)
            if t in ('MissionPropertyValue_ShipSpawnDescriptions', 'MissionPropertyValue_NPCSpawnDescriptions'):
                a, b = nums(x)
                if b: en[k] = ['nave' if 'Ship' in t else 'npc', a, b]
            elif t.startswith('HaulingOrderContent_') or t.startswith('HaulingOrder_'):
                hau.append([t.split('_', 1)[1], {a: v for a, v in x.attrib.items() if not a.startswith('__')}])
    return en, hau[:30]

def contrato(c, h, rel, padre=None):
    if h.attrib.get('notForRelease') == '1' or c.attrib.get('notForRelease') == '1' or (padre is not None and padre.attrib.get('notForRelease') == '1'):
        C['nfr'] += 1; return
    C['ok'] += 1; C[ty(h) + ' ' + c.tag] += 1
    tp = TPL.get(c.attrib.get('template')) or {}
    if tp.get('nfr') == '1': C['plantilla nfr'] += 1; return
    po = c.find('paramOverrides'); hp = h.find('contractParams')
    P = params(hp); P.update(params(po))
    tl = tp.get('loc') or []
    mt = (po.attrib.get('missionTypeOverride') if po is not None else '') or ''
    if mt in ('', NUL): mt = (hp.attrib.get('missionTypeOverride') if hp is not None else '') or ''
    if mt in ('', NUL): mt = tp.get('type') or ''
    av = h.find('defaultAvailability')
    AV = dict(av.attrib) if av is not None else {}
    req = []; locs = []; cs = None
    for sc in ([av] if av is not None else []) + ([c.find('additionalPrerequisites')] if c.find('additionalPrerequisites') is not None else []):
        for x in sc.iter():
            t = ty(x)
            if t == 'ContractPrerequisite_Reputation':
                req.append(['rep', x.attrib.get('exclude') == '1', nm(x.attrib.get('factionReputation')), nm(x.attrib.get('scope')), nm(x.attrib.get('minStanding')), nm(x.attrib.get('maxStanding'))])
            elif t == 'ContractPrerequisite_Location': locs.append(IDX.get(x.attrib.get('locationAvailable'), ('', '', ''))[:3])
            elif t == 'ContractPrerequisite_Locality': locs.append(IDX.get(x.attrib.get('localityAvailable'), ('', '', ''))[:3])
            elif t == 'ContractPrerequisite_CrimeStat': cs = [x.attrib.get('minCrimeStat'), x.attrib.get('maxCrimeStat')]
            elif t == 'ContractPrerequisite_CompletedContractTags':
                rq = [y.attrib['value'] for z in x.iter('requiredCompletedContractTags') for y in z.iter('Reference')]
                ex = [y.attrib['value'] for z in x.iter('excludedCompletedContractTags') for y in z.iter('Reference')]
                req.append(['tag', [TAG.get(y, y) for y in rq], [TAG.get(y, y) for y in ex], x.attrib.get('requiredCountValue'), x.attrib.get('excludedCountValue')])
    rs = c.find('contractResults')
    rr = rs if rs is not None else ET.Element('x')
    rep = []; bp = []; it = []; pay = None; tags = []; esc = []
    for x in rr.iter():
        t = ty(x)
        if t in ('ContractResult_LegacyReputation', 'ContractResult_CalculatedReputation'):
            mr = [b.attrib.get('value') for b in x.iter('Bool')]
            for y in ([x] if t.endswith('CalculatedReputation') else x.iter('contractResultReputationAmounts')):
                rep.append([mr, nm(y.attrib.get('factionReputation')), nm(y.attrib.get('reputationScope')), AMT.get(y.attrib.get('reward'), IDX.get(y.attrib.get('reward'), ('', None))[1] if t[15:16] == 'L' else 'calc')])
        elif t == 'BlueprintRewards': bp.append([float(x.attrib.get('chance', 1)), nm(x.attrib.get('blueprintPool')), x.attrib.get('blueprintPool')])
        elif t == 'ContractResult_CalculatedReward': pay = pay or 'calc'
        elif t == 'ContractResult_Reward':
            y = next(x.iter('contractReward'), None)
            if y is not None: pay = [y.attrib.get('reward'), y.attrib.get('max'), y.attrib.get('currencyType')]
        elif t == 'ContractResult_Item': it.append([x.attrib.get('entityClass'), x.attrib.get('amount')]); items.add(x.attrib.get('entityClass'))
        elif t == 'ContractResult_ItemsWeighting': it.append(['peso', [IDX.get(z, ('', z))[1] for z in x.attrib.values()], [IDX.get(y.attrib.get('value'), ('', ''))[1] for y in x.iter('Reference')]])
        elif t == 'ContractResult_CompletionTag': tags.append([TAG.get(x.attrib.get('tag'), x.attrib.get('tag')), x.attrib.get('count')])
        elif t == 'ContractResult_ScenarioProgress': esc.append(x.attrib.get('PointsToAward'))
    df = next(rr.iter('ContractDifficulty'), None)
    en, hau = lee_props([po, hp])
    gp = next(c.iter('ContractGenerationParams_Legacy'), None); lt = next(c.iter('ContractLifeTime'), None)
    sc = [y.attrib.get('value') for z in (h.find('required_active_scenarios'), c.find('required_active_scenarios')) if z is not None for y in z.iter('Reference')]
    OUT.append({'t': clean(loc(P.get('Title', '')) or (tl[0] if tl else '')), 'tk': P.get('Title', ''), 'd': clean(loc(P.get('Description', '')) or (tl[1] if len(tl) > 1 else '')),
        'c': clean(loc(P.get('Contractor', ''))), 'g': rel, 'dbg': c.attrib.get('debugName', ''), 'h': h.attrib.get('debugName', ''), 'intro': c in list(h.find('introContracts') if h.find('introContracts') is not None else []),
        'tpl': tp.get('n', ''), 'mt': nm(mt), 'ill': P.get('Illegal', tp.get('ill')), 'fac': nm(h.attrib.get('factionReputation')), 'sco': nm(h.attrib.get('reputationScope')),
        'mn': nm(c.attrib.get('minStanding')), 'mx': nm(c.attrib.get('maxStanding')), 'req': req, 'loc': locs, 'cs': cs, 'wip': c.attrib.get('workInProgress'),
        'dif': [nm(df.attrib.get('difficultyProfile'))] + [df.attrib.get(k) for k in ('mechanicalSkill', 'mentalLoad', 'riskOfLoss', 'gameKnowledge')] if df is not None else None,
        'tm': rr.attrib.get('timeToComplete'), 'buy': rr.attrib.get('contractBuyInAmount'), 'pay': pay, 'rep': rep, 'bp': bp, 'it': it, 'tags': tags, 'esc': esc, 'scn': [nm(x) or x for x in sc],
        'en': en, 'hau': hau, 'gp': dict(gp.attrib) if gp is not None else {}, 'lt': lt.attrib.get('instanceLifeTime') if lt is not None else '', 'av': AV, 'ap': tp.get('ap'), 'dl': tp.get('dl'),
        'P': {k: v for k, v in P.items() if k not in ('Title', 'Description', 'Contractor')}, 'mbe': c.attrib.get('missionBrokerEntry'), 'sub': len(c.find('subContracts')) if c.find('subContracts') is not None else 0})
    return

def esh(x): return ty(x).startswith('ContractGeneratorHandler')
def esc(x): return x.tag in ('CareerContract', 'Contract', 'ContractLegacy') and 'debugName' in x.attrib
def generador(r, rel):
    for h in (x for x in r.iter() if esh(x)):
        for c in (x for x in h.iter() if esc(x)): contrato(c, h, rel)

for root, _, fs in os.walk(os.path.join(R, r'contracts\contractgenerator')):
    for f in fs:
        p = os.path.join(root, f); rel = os.path.relpath(p, R).replace('\\', '/')[len('contracts/contractgenerator/'):-4]
        if os.path.getsize(p) > 200e6:
            d = json.load(open(B + 'ftl.json')); offs = [o for o, _ in d['con']] + [os.path.getsize(p)]
            for i, (o, _) in enumerate(d['con']):
                h_o, h_tag = max((x for x in d['han'] if x[0] < o), key=lambda x: x[0])
                with open(p, 'rb') as fh:
                    n = offs[i + 1] - o; fh.seek(o)
                    t = fh.read(min(n, 30 << 20)).decode('utf-8', 'ignore')
                    fin = t.find('</CareerContract>')
                    if fin < 0:  # gigante: cabeza + cola (la cola lleva los resultados)
                        fh.seek(offs[i + 1] - (4 << 20)); cola = fh.read(4 << 20).decode('utf-8', 'ignore')
                        cab = t[:t.find('<propertyOverrides>')]
                        q = cola.rfind('</propertyOverrides>'); e = cola.rfind('</CareerContract>')
                        t = cab + '<propertyOverrides>' + cola[q:e]; fin = len(t); C['gigante'] += 1
                try:
                    han = ET.fromstring(h_tag[:-1].rstrip('/') + '/>'); c = ET.fromstring(t[:fin] + '</CareerContract>'); han.append(c)
                    contrato(c, han, rel)
                except ET.ParseError as e: print('ERR ftl', i, e)
            continue
        generador(ET.parse(p).getroot(), rel)

# misiones antiguas (missionbroker) enlazadas y sueltas
mb = {}
for root, _, fs in os.walk(os.path.join(R, 'missionbroker')):
    for f in fs:
        p = os.path.join(root, f)
        with open(p, encoding='utf-8', errors='ignore') as fh: cab = fh.read(6000)
        m = re.match(r'\s*<MissionBrokerEntry\.(\w+)\s([^>]*)>', cab)
        if not m: continue
        a = dict(re.findall(r'(\w+)="([^"]*)"', m.group(2)))
        C['mb nfr' + a.get('notForRelease', '?')] += 1
        rw = re.search(r'<missionReward reward="(\d+)" max="(\d+)"[^>]*currencyType="(\w+)"', open(p, encoding='utf-8', errors='ignore').read())
        mb[a.get('__ref')] = {'n': m.group(1), 'nfr': a.get('notForRelease'), 't': loc(a.get('title')), 'd': clean(loc(a.get('description'))), 'giver': loc(a.get('missionGiver')), 'mt': nm(a.get('type')),
            'pay': rw.groups() if rw else None, 'law': a.get('lawfulMission'), 'loc': IDX.get(a.get('locationMissionAvailable'), ('', '', '')), 'lcy': IDX.get(a.get('localityAvailable'), ('', '', '')),
            'req': a.get('requestOnly'), 'act': a.get('initiallyActive'), 'once': a.get('onceOnly'), 'share': a.get('canBeShared'), 'dir': os.path.relpath(root, R).replace('\\', '/')}
usa = {o['mbe'] for o in OUT if o['mbe']}
print('mb', len(mb), 'enlazadas', len(usa & set(mb)))
suel = [v for k, v in mb.items() if v['nfr'] == '0' and k not in usa]
print('sueltas publicables', len(suel), collections.Counter((v['dir'], v['act'], v['req']) for v in suel).most_common(25))

# nombres de objetos de recompensa
IT = {}
falt = {x for x in items if x}
for root, _, fs in os.walk(os.path.join(R, 'entities')):
    if not falt: break
    for f in fs:
        p = os.path.join(root, f)
        if os.path.getsize(p) > 5e6: continue
        t = open(p, encoding='utf-8', errors='ignore').read()
        m = re.search(r'__ref="([0-9a-f-]{36})"', t)
        if m and m.group(1) in falt:
            n = re.search(r'<Localization[^>]*\bName="(@[^"]+)"', t)
            IT[m.group(1)] = [f[:-4], loc(n.group(1)) if n else '']; falt.discard(m.group(1))
print('objetos', len(IT), 'faltan', len(falt))
json.dump({'m': OUT, 'mb': {k: v for k, v in mb.items() if k in usa}, 'suel': suel, 'pool': POOL, 'it': IT}, open(B + 'misiones-5.0.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(C)
print('tam', os.path.getsize(B + 'misiones-5.0.json'), 'sin titulo', sum(not o['t'] for o in OUT), 'sin dif', sum(not o['dif'] for o in OUT))
for k in ('mt', 'fac', 'c', 'wip', 'ill'): print(k, collections.Counter(str(o[k]) for o in OUT).most_common(45))
print('pay', collections.Counter(str(o['pay'])[:40] for o in OUT).most_common(12)); print('loc', collections.Counter(str(x) for o in OUT for x in o['loc']).most_common(30))
for i in (0, 700, 1500): print(json.dumps(OUT[i], ensure_ascii=False)[:2500])
pr = next(p for p in IDX.values() if p[0].startswith('contracts/contractdifficultyprofiles'))
print(open(os.path.join(R, pr[0]), encoding='utf-8').read()[:2500])
x = json.load(open(B + 'planos-5.0b.json', encoding='utf-8')); print({k: type(v).__name__ for k, v in x.items()}); print(str(x.get('bp', x))[:400])
