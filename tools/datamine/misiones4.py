"""misiones4.py: lo que hay que entregar cuando la lista va en la plantilla del contrato (casi todos los
encargos de Wikelo) y los objetos reales de las recompensas por lotes. Salida: misiones4-5.0.json"""
import os, re, json
B = 'D:\\proteodps-datamine\\'
R = B + r'scdata\Data\Libs\Foundry\Records'
LOC = {}
for line in open(B + r'scdata\Data\Localization\english\global.ini', encoding='utf-8-sig', errors='ignore'):
    k, s, v = line.rstrip('\n').partition('=')
    if s: LOC[k.split(',')[0].lower()] = v.strip()
def loc(k): return LOC.get((k or '')[1:].lower(), '')
U = re.compile(r'[0-9a-f]{8}-[0-9a-f-]{27}')
need = set(); TPL = {}
T = os.path.join(R, r'contracts\contracttemplates')
for root, _, fs in os.walk(T):
    for f in fs:
        t = open(os.path.join(root, f), encoding='utf-8', errors='ignore').read()
        h = []
        for m in re.finditer(r'<HaulingOrder(?:Content)?_(\w+) ([^>]*?)/?>', t):
            a = {k: v for k, v in re.findall(r'(\w+)="([^"]*)"', m.group(2)) if not k.startswith('__')}
            if a:
                h.append([m.group(1), a]); need |= {v for v in a.values() if U.fullmatch(v)}
        if h: TPL[f[:-4]] = h
print('plantillas con lista', len(TPL), [k for k in TPL if 'collector' not in k][:60])
PRE = {}
for root, _, fs in os.walk(os.path.join(R, r'contracts\contractgenerator')):
    for f in fs:
        p = os.path.join(root, f)
        if os.path.getsize(p) > 200e6: print('salto', f); continue
        t = open(p, encoding='utf-8', errors='ignore').read()
        if 'ItemsWeighting' not in t: continue
        rel = os.path.relpath(p, R).replace('\\', '/')[len('contracts/contractgenerator/'):-4]
        cs = [(m.start(), m.group(1)) for m in re.finditer(r'<(?:CareerContract|Contract|ContractLegacy) [^>]*?debugName="([^"]*)"', t)]
        for i, (o, n) in enumerate(cs):
            x = t[o:cs[i + 1][0] if i + 1 < len(cs) else len(t)]
            lotes = []
            for m in re.finditer(r'<ItemAwardWeightings weighting="([\d.]+)".*?</ItemAwardWeightings>', x, re.S):
                aw = [[e, int(float(a))] for a, e in re.findall(r'<ItemAwardEntityClass amountToAward="([\d.]+)" entityClass="([^"]+)"', m.group(0))]
                otros = re.findall(r'__polymorphicType="(ItemAward(?!Weightings|EntityClass)\w+)"', m.group(0))
                lotes.append([float(m.group(1)), aw, otros]); need |= {e for e, _ in aw}
            if lotes: PRE[rel + '|' + n] = lotes
print('premios por lotes', len(PRE))
N = {}
for sub in ('entities', 'haulingentityclass', 'resourcetypedatabase', ''):
    for root, _, fs in os.walk(os.path.join(R, sub)):
        if len(N) >= len(need): break
        rel = os.path.relpath(root, R).replace('\\', '/')
        if rel.startswith(('contracts', 'missionbroker')) or (not sub and rel.startswith('entities')): continue
        for f in fs:
            p = os.path.join(root, f)
            if os.path.getsize(p) > 3e6: continue
            t = open(p, encoding='utf-8', errors='ignore').read()
            for m in re.finditer(r'__ref="([0-9a-f-]{36})"', t):
                if m.group(1) in need and m.group(1) not in N:
                    q = re.search(r'<Localization[^>]*\bName="(@[^"]+)"', t) or re.search(r'\b(?:displayName|name|Name)="(@[^"]+)"', t[max(0, m.start() - 1500):m.end() + 400])
                    d = re.search(r'<Localization[^>]*\bDescription="(@[^"]+)"', t)
                    N[m.group(1)] = [f[:-4], loc(q.group(1)) if q else '', rel, loc(d.group(1)) if d else '']
print('nombres', len(N), 'faltan', need - set(N))
json.dump({'tpl': TPL, 'pre': PRE, 'n': N}, open(B + 'misiones4-5.0.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
