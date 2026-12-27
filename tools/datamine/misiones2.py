"""misiones2.py: complemento de misiones.py: nombres de carga, textos por organizacion, reputacion y carga
de las misiones antiguas y nombres de escenarios. Salida: misiones2-5.0.json"""
import os, re, json, collections
B = 'D:\\proteodps-datamine\\'
R = B + r'scdata\Data\Libs\Foundry\Records'
src = open(B + 'misiones.py', encoding='utf-8').read()
exec(src[:src.index('# importes de reputacion')])  # LOC, loc, IDX, nm, ty, clean
AMT = {}
for root, _, fs in os.walk(os.path.join(R, 'reputation')):
    for f in fs:
        t = open(os.path.join(root, f), encoding='utf-8', errors='ignore').read()
        m = re.search(r'<SReputationRewardAmount[^>]*?reputationAmount="(-?[\d.]+)"[^>]*?__ref="([0-9a-f-]{36})"', t)
        if m: AMT[m.group(2)] = float(m.group(1))
D = json.load(open(B + 'misiones-5.0.json', encoding='utf-8'))
U = re.compile(r'[0-9a-f]{8}-[0-9a-f-]{27}')
need = set()
for m in D['m']:
    for k, a in m['hau']: need |= {v for v in a.values() if U.fullmatch(v or '')}
    need |= {x for x in m['scn']}
    for i in m['it']:
        if U.fullmatch(str(i[0])) and i[0] not in D['it']: need.add(i[0])
# misiones antiguas
MB = {}; muestra = ''
for root, _, fs in os.walk(os.path.join(R, 'missionbroker')):
    for f in fs:
        t = open(os.path.join(root, f), encoding='utf-8', errors='ignore').read()
        r = re.search(r'__ref="([0-9a-f-]{36})"', t)
        if not r or r.group(1) not in D['mb']: continue
        x = ET.fromstring(t); muestra = muestra or t
        o = {'rep': [], 'req': [], 'hau': []}
        rr = x.find('missionResultReputationRewards')
        for i, l in enumerate(rr if rr is not None else []):
            for y in l.iter():
                if 'factionReputation' in y.attrib: o['rep'].append([i, nm(y.attrib['factionReputation']), nm(y.attrib.get('reputationScope')), AMT.get(y.attrib.get('reward'))])
        pr = x.find('reputationPrerequisites')
        for y in (pr.iter() if pr is not None else []):
            if 'factionReputation' in y.attrib or 'minStanding' in y.attrib: o['req'].append({k: nm(v) or v for k, v in y.attrib.items() if not k.startswith('__')})
            if y.tag == 'wantedLevel': o['cs'] = [y.attrib.get('minValue'), y.attrib.get('maxValue')]
        for y in x.iter('SReputationMissionRequirementsParams'):
            for z in y.iter():
                if 'standing' in z.attrib: o['req'].append([nm(z.attrib.get('factionReputation')), nm(z.attrib.get('reputationScope')), z.attrib.get('comparison'), nm(z.attrib['standing'])])
        for y in x.iter():
            if ty(y).startswith('HaulingOrder'):
                a = {k: v for k, v in y.attrib.items() if not k.startswith('__')}
                if a: o['hau'].append([ty(y), a]); need |= {v for v in a.values() if U.fullmatch(v or '')}
        o['a'] = {k: x.attrib.get(k) for k in ('instanceLifeTime', 'canReacceptAfterAbandoning', 'hasPersonalCooldown', 'personalCooldownTime', 'maxPlayersPerInstance')}
        dl = x.find('missionDeadline'); o['dl'] = dl.attrib.get('missionCompletionTime') if dl is not None else ''
        MB[r.group(1)] = o
print('mb', len(MB)); i = muestra.find('missionResultReputationRewards'); print(muestra[i:i + 900]); i = muestra.find('<reputationPrerequisites'); print(muestra[i:i + 1200]); i = muestra.find('HaulingOrder'); print(muestra[i - 200:i + 900])
need.discard(NUL); print('nombres que buscar', len(need))
N = {}; ORG = {}; eje = ''
tok = re.compile(r'BountyTitleVeryEasy|SalvageContractorTitle|RecoverSpaceTitleEasy|OpenBountyTitle')
for root, ds, fs in os.walk(R):
    rel = os.path.relpath(root, R).replace('\\', '/')
    if rel.startswith(('contracts', 'missionbroker')): continue
    for f in fs:
        p = os.path.join(root, f)
        if os.path.getsize(p) > 3e6: continue
        t = open(p, encoding='utf-8', errors='ignore').read()
        for m in re.finditer(r'__ref="([0-9a-f-]{36})"', t):
            if m.group(1) in need:
                q = re.search(r'<Localization[^>]*\bName="(@[^"]+)"', t) or re.search(r'\b(?:displayName|name|Name)="(@[^"]+)"', t[max(0, m.start() - 1500):m.end() + 400])
                N[m.group(1)] = [f[:-4], loc(q.group(1)) if q else '', rel]
        if not rel.startswith('entities') and tok.search(t):
            if not eje: i = tok.search(t).start(); eje = p + '\n' + t[:700] + '\n....\n' + t[max(0, i - 500):i + 700]
            ps = dict(re.findall(r'(?:tag|name|key|id|stringId|variableName|token)="(\w+)"[^>]*?(?:value|string|text|localizedString)="(@[^"]+)"', t))
            ORG[rel + '/' + f[:-4]] = {k: loc(v) for k, v in ps.items()}
print('nombres', len(N), 'faltan', len(need - set(N)), list(N.items())[:12]); print('ORG', {k: len(v) for k, v in ORG.items()}); print(eje)
json.dump({'n': N, 'org': ORG, 'mb': MB}, open(B + 'misiones2-5.0.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
