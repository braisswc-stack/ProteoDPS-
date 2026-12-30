"""Convierte el volcado de misiones (misiones.py + misiones2.py + misiones4.py del datamine, sacado de los archivos
del juego) en docs/misiones.json para el apartado «Misiones» de la app.

Uso: python3 tools/misiones_app.py misiones.json misiones2.json planos-5.0b.json mercancias.json misiones4.json docs/misiones.json
"""
import json, math, re, sys, collections
A, B2, PL, MC, B4, dst = sys.argv[1:7]
F4 = json.load(open(B4, encoding='utf-8'))
D = json.load(open(A, encoding='utf-8')); E = json.load(open(B2, encoding='utf-8')); P = json.load(open(PL, encoding='utf-8'))
MERC = {c['uuid']: c['name'] for c in json.load(open(MC, encoding='utf-8'))['data']}
MERC.update(P['resn'])
for k, v in F4['n'].items(): E['n'].setdefault(k, v[:3])
BPN = {b['id'].lower(): b['n'] for b in P['bp']}

# --- pago calculado: aUEC por minuto = 1231,6 · e^(0,30308 · dificultad), redondeado a 250.
# La dificultad son las cuatro notas del contrato (1-7) por los pesos de su perfil, que están en el juego.
# Las dos constantes no están en los archivos: ajustadas con recompensas conocidas (cuadran 18 de 18).
PESO = {'General': (.34, .33, .22, .11), 'Logistics': (.172, .702, .515, .172), 'Discovery': (.153, .459, .306, .473),
        'Event_DifficultyProfile': (.47, .463, .295, .18), 'Event_LogisticsProfile': (.129, .532, .39, .12),
        'General_15pctBoost': (.39, .36, .25, .13), 'Logisitics_15pctBoost': (.14, .49, .36, .14)}
def pago(dif, tm):
    s = sum(a * b for a, b in zip(PESO[dif[0]], dif[1:]))
    return int(math.floor(1231.6 * math.exp(.30308 * s) * tm / 250 + .5) * 250)

TIPO = {'Mercenary': 'Mercenario', 'Delivery': 'Entrega', 'Bounty Hunter': 'Cazarrecompensas', 'Ship Mining': 'Minería con nave',
        'Hauling - Stellar': 'Transporte (sistema)', 'Hauling - Planetary': 'Transporte (planeta)', 'Hauling - Interstellar': 'Transporte (entre sistemas)',
        'Hauling - Local': 'Transporte (local)', 'Hauling': 'Transporte', 'Priority': 'Prioritaria', 'Salvage': 'Salvamento', 'Investigation': 'Investigación',
        'Refueling': 'Repostaje', 'Maintenance': 'Mantenimiento', 'Wikelo - Vehicles': 'Wikelo: vehículos', 'Wikelo - Other Items': 'Wikelo: objetos',
        'Collection': 'Recolección', 'RSI Discovery Event': 'Evento RSI', 'Battaglia': 'Battaglia', 'Courier': 'Mensajería',
        'Ground Vehicle Mining': 'Minería con ROC', 'Hand Mining': 'Minería a mano', 'PvP Missions': 'JcJ'}
RANGOS = [
    ['Applicant', 'Jr. Contractor', 'Contractor', 'Sr. Contractor', 'Veteran Contractor', 'Head Contractor', 'Elite Contractor'],
    ['Not Eligible', 'Trainee', 'Rookie', 'Junior', 'Member', 'Experienced', 'Senior', 'Master'],
    ['Not Eligible', 'Applicant', 'Probationary Guild Member', 'Junior Guild Member', 'Guild Member', 'Senior Guild Member', 'Veteran Guild Member', 'Guild Steward'],
    ['Not Eligible', 'Applicant', 'Security Trainee', 'Jr. Security Contractor', 'Security Contractor', 'Sr. Security Contractor', 'Lead Security Contractor', 'Elite Security Contractor'],
    ['New Customer', 'Very Good Customer', 'Very Best Customer'], ['Prospective Associate', 'Associate', 'Trusted Associate'],
    ['Prestige 1', 'Prestige 2', 'Prestige 3']]
PORSC = {'Hauling': 1, 'Bounty Hunting': 2, 'Security': 3}

QUE = [  # plantilla del juego -> qué hay que hacer
    ('thecollector_vehicle', 'Llévale a Wikelo los objetos que pide y te da el vehículo.'), ('thecollector', 'Llévale a Wikelo los objetos que pide a cambio de la recompensa.'),
    ('itemresourcegathering_recipe_thecollector', 'Llévale a Wikelo los objetos que pide a cambio de la recompensa.'),
    ('salvage', 'Desguaza la nave o los restos que te marcan (necesitas nave o herramienta de salvamento).'),
    ('itemresourcegathering', 'Consigue los materiales u objetos que piden y entrégalos.'), ('recovercargo', 'Recupera la carga robada o perdida y llévala al destino.'),
    ('bounty', 'Encuentra y elimina al objetivo (combate con nave).'), ('pvp', 'Encuentra y elimina a un jugador con delitos.'),
    ('supportattackedship', 'Ayuda a una nave aliada que está siendo atacada.'), ('shiprefuell?ingambush', 'Reposta a la nave: puede ser una emboscada.'), ('shiprefueling', 'Reposta a la nave que lo pide (necesitas nave cisterna, como la Starfarer).'),
    ('securitypatrol', 'Patrulla los puntos marcados y elimina a los hostiles.'), ('shipambush', 'Tiende una emboscada y destruye las naves enemigas.'),
    ('shipwaveattack', 'Aguanta y destruye varias oleadas de naves enemigas.'), ('shipheist', 'Asalta la nave y quédate con la carga.'),
    ('chaineliminateall', 'Limpia de enemigos varios lugares, uno tras otro (a pie).'), ('multieliminateallandboss', 'Limpia varios lugares y elimina al jefe (a pie).'),
    ('eliminateall', 'Elimina a todos los enemigos del lugar (a pie).'), ('eliminateboss', 'Elimina al jefe enemigo (a pie).'), ('eliminatespecific', 'Localiza y elimina a un objetivo concreto (a pie).'),
    ('multikillship', 'Destruye las naves enemigas en varios lugares.'), ('defendentit', 'Defiende el lugar y escolta las naves por fases.'), ('defendship', 'Defiende la nave y destruye los objetivos.'),
    ('defend', 'Defiende el lugar o las estructuras de los atacantes.'), ('escortship', 'Escolta la nave hasta su destino.'), ('bombingrun|destroyitems_bombing', 'Bombardea los objetivos marcados.'),
    ('destroyitems|attackdestructible|destroysatellite', 'Destruye los objetivos marcados.'), ('haulcargo_atob', 'Recoge la carga en un sitio y llévala a otro.'),
    ('haulcargo_singletomulti', 'Recoge la carga en un sitio y repártela en varios.'), ('haulcargo_multi', 'Recoge carga en varios sitios y llévala a uno.'),
    ('courier_.*shipcombat', 'Recoge y entrega paquetes; puede haber naves enemigas por el camino.'), ('courier_steal', 'Roba el objeto y entrégalo.'), ('courier|deliverypilot|deliver', 'Recoge los paquetes y entrégalos.'),
    ('missingperson', 'Busca a la persona desaparecida y confirma su estado.'), ('scanentities', 'Escanea los objetivos marcados.'), ('handyman|poweron|repair', 'Repara o pon en marcha los equipos averiados.'),
    ('recovercomponent', 'Recupera el componente o la caja negra.'), ('findanddeliverintel|recoverencrypted|datadownload', 'Consigue los datos y entrégalos.'), ('uploaddata|createuplink', 'Sube los datos en el terminal indicado.'),
    ('killanimals', 'Caza los animales que piden.'), ('boardship|hijackedship', 'Aborda la nave y acaba con los enemigos.'), ('tutorial', 'Tutorial para jugadores nuevos.'),
    ('battaglia_story', 'Misión de historia de Recco Battaglia.'), ('sandboxcriminal', 'Elimina a cualquier criminal con orden de busca.'), ('tsg_', 'Asalto a gran escala contra una estación.')]
QTIPO = {'Transporte': 'Recoge la carga y llévala al destino.', 'Minería': 'Mina el material que piden y entrégalo.', 'Salvamento': 'Consigue el material de salvamento que piden.',
         'Mercenario': 'Combate: sigue los objetivos del contrato.', 'Mantenimiento': 'Repara o pon en marcha los equipos averiados.', 'Investigación': 'Investiga el lugar indicado.', 'Entrega': 'Recoge y entrega lo que piden.'}
NIV = {'intro': 'Intro', 'veryeasy': 'VE', 'easy': 'E', 'medium': 'M', 'hard': 'H', 'veryhard': 'VH', 'super': 'S'}
# Textos que el juego rellena según la facción (claves de global.ini)
def tabla(s): return dict(x.split('=', 1) for x in s.split('|'))
TF = {
 ('Vaughn', 'Bounty'): tabla("VE=A Simple Task|E=A Basic Task|M=A Complicated Task|H=A Difficult Task|VH=A Very Difficult Task|S=A Troublesome Task"),
 ('Vaughn', 'SearchBodySpace'): tabla("Intro=An Unprecedented Opportunity|VE=Putting a Mind at Ease|E=Checking For a Pulse|M=My Deepest Condolences|H=Down For the Count|VH=A Fond Farewell|S=No Honor Amongst Assassins"),
 ('Hockrow Agency', 'SearchBodySpace'): tabla("Intro=NEW HIRE: Locate Missing Person|VE=Locate Missing Person: [objetivo]|E=Potential Assassin Victim: [objetivo]|M=Locate Missing Friend: [objetivo]|H=Locate Missing Agent: [objetivo]|VH=Locate Missing Pilot: [objetivo]|S=Verify Deceased Criminal: [objetivo]"),
 ('Hockrow Agency', 'BlackBoxRecover'): tabla("Intro=NEW HIRE: Blackbox Recovery|VE=Blackbox Recovery Request: Probationary Level|E=Blackbox Recovery Request: Junior Level|M=Blackbox Recovery Request: Investigator Level|H=Blackbox Recovery Request: Senior Investigator Level|VH=Blackbox Recovery Request: Lead Investigator Level|S=Blackbox Recovery Request: Special Investigator Level"),
 ('Bit Zeros', 'BlackBoxRecover'): tabla("Intro=Data Transfer|VE=Pick Up, Put Down|E=Getting To the Bottom of It|M=Too Smart For Our Own Good|H=Legendary Info?|VH=Our Version of The Truth|S=Bad at Goodbyes"),
 ('Dead Saints', 'RecoverSpace'): tabla("Intro=Easy Creds for Easy Work|VE=Pick Up and Drop Off|E=Write Off|M=Get My Gear Back|H=Making the Most of a Bad Situation|VH=Getting What They Deserve"),
 ('Red Wind Linehaul', 'RecoverSpace'): tabla("Intro=Red Wind Seeking New Couriers|VE=Red Wind Package Recovery|E=Red Wind Easy Package Recovery|M=Red Wind Straightforward Package Recovery|H=Red Wind Challenging Package Recovery|VH=Red Wind Dangerous Package Recovery"),
 ('FTL Courier', 'RecoverSpace'): tabla("Intro=NEW RETRIEVAL RUN AVAILABLE|VE=COURIER NEEDED FOR RETRIEVAL - EXP: U|E=COURIER NEEDED FOR RETRIEVAL. EXP: E|M=COURIER NEEDED FOR RETRIEVAL. EXP: JR|H=COURIER NEEDED FOR RETRIEVAL. EXP: S|VH=COURIER NEEDED FOR RETRIEVAL. EXP: EX|S=COURIER NEEDED FOR RETRIEVAL. EXP: EL")}
TX = {('Bit Zeros', 'RecoverItemTitle'): 'Bleeding Edge Tech / Turning the Tables / Upgrade Grab', ('Dead Saints', 'RecoverItemTitle'): 'Getting Our Gear Back / Stash Retrieval / Cleaning Up a Mess',
      ('Civilian Defense Force', 'OpenBountyTitle'): 'A Call to Arms'}
VAR = {'targetname': 'objetivo', 'location': 'ubicación', 'destination': 'destino', 'objects': 'objetos', 'ship': 'nave', 'danger': 'peligro', 'system': 'sistema', 'item': 'objeto', 'reputationrank': 'rango',
       'cargogradetoken': 'tamaño', 'owner': 'cliente', 'contractor': 'contratista'}
def var(s):
    s = re.sub(r'~\w+\(([^)|]*)[^)]*\)', lambda m: '[' + VAR.get(m.group(1).lower(), m.group(1)) + ']', s)
    return re.sub(r'</?EM\d>', '', s).strip()
def espacios(s): return re.sub(r'(?<=[a-z])(?=[A-Z])', ' ', s).replace('_', ' ').strip()

ST = {'Stanton1': 'Hurston', 'Stanton2': 'Crusader', 'Stanton3': 'ArcCorp', 'Stanton4': 'microTech'}
PY = {'Pyro1': 'Pyro I', 'Pyro2': 'Monox', 'Pyro3': 'Bloom', 'Pyro4': 'Pyro IV', 'Pyro5': 'Pyro V', 'Pyro6': 'Terminus'}
def zona(l):
    rel, n, dn = l
    s = n + ' ' + rel
    if n in ('StantonAndPyro', 'StantonAndNyx', 'PyroAndNyx'): return n.split('And'), ''
    r = rel.lower()
    sis = ['Nyx'] if 'nyx' in r or n == 'Levski' or dn == 'Levski' else ['Pyro'] if 'pyro' in r or 'rr_p' in r else ['Stanton'] if 'stanton' in r or 'rr_' in r or 'klescher' in r else []
    m = re.fullmatch(r'Region([A-D])', n)
    if m: return ['Pyro'], 'Región ' + m.group(1)
    if n in ST: return ['Stanton'], ST[n]
    if n in PY: return ['Pyro'], PY[n]
    if n in ('Stanton', 'Pyro', 'Nyx', 'StantonStar', 'PyroStar', 'NyxStar') or n.endswith('SolarSystem'): return sis, ''
    return sis, dn or espacios(n)

def nivel(r):
    for i, e in enumerate(RANGOS):
        if r in e: return [i, e.index(r)]
    return None

pools, PIX = [], {}
def pool(u):
    if u in PIX: return PIX[u]
    L = [(BPN.get(n.lower()), w) for n, w in D['pool'].get(u, [])]
    t = sum(w for _, w in L) or 1; a = collections.defaultdict(float)
    for n, w in L:
        if n: a[n] += w / t
    PIX[u] = len(pools) if a else None
    if a: pools.append([[n, round(p, 4)] for n, p in sorted(a.items(), key=lambda x: (-x[1], x[0]))])
    return PIX[u]
def nombre(u):
    n = E['n'].get(u)
    if n:
        if n[1]: return n[1]
        k = re.sub(r'^haulingentityclass_', '', n[0])
        t = {'cooler': 'Refrigerador', 'mininglaser': 'Láser de minería', 'shieldgenerator': 'Generador de escudo', 'shipgun': 'Arma de nave', 'powerplant': 'Planta de energía', 'quantumdrive': 'Motor cuántico'}
        p = k.split('_')
        return (t.get(p[0], espacios(p[0]).capitalize()) + ' ' + ' '.join(x.upper() if re.match(r's\d', x) else x for x in p[1:])).replace('S0', 'S').strip()
    return MERC.get(u, '')
def carga(L):
    o = []
    for k, a in L:
        if 'Resource' in k: o.append([nombre(a['resource']) or 'Mercancía', float(a['minSCU']), float(a['maxSCU']), float(a['maxContainerSize'])])
        elif k in ('EntityClass', 'EntityClasses') or k.endswith('EntityClass') or k.endswith('EntityClasses'):
            n = nombre(a.get('entityClass') or a.get('haulingEntityClasses'))
            if n: o.append([n, int(a['minAmount']), int(a['maxAmount'])])
    return o
def une(L):
    """Quita lo repetido entre la plantilla y el contrato (misma cosa: vale la cantidad mayor)."""
    o = {}
    for x in L:
        if x[0] not in o or max(x[1:3]) > max(o[x[0]][1:3]): o[x[0]] = x
    return list(o.values())
# Qué es cada cosa que pide Wikelo (de la descripción o el tipo de objeto que trae el juego)
OBJ = [(r'^Wikelo Favor$', 'Ficha de favor de Wikelo. Se consigue cambiándole cosas en sus encargos de intercambio.'),
       (r'^Polaris Bit$', 'Ficha que da Wikelo por entregarle quantainium.'),
       (r'^MG Scrip$', 'Vale del Gremio de Mercenarios.'), (r'^Council Scrip$', 'Vale que se gana como recompensa de trabajos.'),
       (r'^(Carinite|Saldynium|Jaclium|Sadaryx)', 'Mineral raro.'), (r'^(Quantainium|Savrilium|Copper|Tungsten|Corundum)$', 'Mercancía: se mide en SCU.'),
       (r'Valakkar Fang', 'Colmillo de valakkar (el gusano de arena) irradiado. Juvenile = joven, Adult = adulto, Apex = el gigante.'),
       (r'Valakkar Pearl', 'Perla que se saca de la piel del valakkar (el gusano de arena). Fíjate en el grado: tiene que ser el que pone.'),
       (r'Kopion Horn', 'Cuerno de kopion (animal).'), (r'^Yormandi', 'Parte de un yormandi (criatura).'), (r'Fungus', 'Hongo.'),
       (r'^RCMBNT-', 'Muestra del Proyecto Hyperion, el experimento del doctor Jorrit.'), (r'^ASD Secure Drive', 'Unidad de datos de las instalaciones ASD Onyx.'),
       (r'^DCHS-05', 'Placa de ordenador de posicionamiento orbital.'), (r'Medal|Service Marker', 'Condecoración de coleccionista. Tiene que estar «Pristine» (impecable).'),
       (r'Artifact Fragment', 'Fragmento de artefacto. Tiene que estar «Pristine» (impecable).'), (r'^Vanduul (Plating|Metal)', 'Material vanduul.'),
       (r'^Argo ATLS$', 'El traje de carga ATLS: tienes que entregar uno tuyo.'), (r'^NN-13 Cannon', 'Arma de nave: cañón de neutrones de tamaño 1.'),
       (r'^Ace Interceptor Helmet', 'Casco.'), (r'Fuel Canister', 'Bidón de combustible caducado.'), (r'Water|Smoothie|Ice Cream', 'Comida o bebida.'),
       (r'Rifle|Shotgun|LMG|HMG|Pistol|Launcher', 'Arma de mano.'), (r'Backpack|Ammo Carrier', 'Mochila de armadura.'),
       (r'Helmet', 'Casco de armadura.'), (r'Core$|Armor$| Core |Armor Core', 'Peto de armadura.'), (r'Arms', 'Brazos de armadura.'), (r'Legs', 'Piernas de armadura.'), (r'Suit', 'Traje de vuelo.')]
def objeto(n): return next((x for p, x in OBJ if re.search(p, n)), '')
AMIGO = re.compile(r'Allied|AttackedShip|CargoShip|RecipientShip|Salvage|EscortShip_BP|HeistShip', re.I)
OPC = re.compile(r'^(InvisibleTimer|KillShip_|SearchAndDestroy|SupportAttackedShip_|EscortShip(From|To)|DefendEntities_)')

descs, DIX, sal = [], {}, {}
sin = collections.Counter(); dan = collections.defaultdict(set)
M = D['m']
for i, m in enumerate(M):
    for t, _ in m['tags']: dan[t].add(i)
tit = {}; filas = []
for i, m in enumerate(M):
    mb = D['mb'].get(m['mbe']) if m['mbe'] else None; mx = E['mb'].get(m['mbe']) if m['mbe'] else None
    dbg = m['dbg']; pr = m['P']
    fac = m['fac'].replace('Citizens For', 'Citizens for'); con = var(m['c']) if '~' not in m['c'] else ''
    t = m['t']; d = m['d']
    if mb:
        t = mb['t']; d = d or mb['d']; con = mb['giver'] or con; ill = mb['law'] == '0'
        g = re.search(r'(Bulk|Supply|Small|ExtraSmall|Large|Medium)Grade', mb['n'])
        rk = next((r[3] for r in mx['req'] if isinstance(r, list) and r[3]), '')
        t = re.sub(r'~mission\(ReputationRank\)', rk or '[rango]', t); t = re.sub(r'~mission\(CargoGradeToken\)', g.group(1) if g else '[tamaño]', t)
        fac = next((r[0] for r in mx['req'] + [x[1:] for x in mx['rep']] if isinstance(r, list) and r[0]), 'Covalex'); sco = 'Hauling'; mn, mxr = rk, ''
    else:
        ill = m['ill'] == '1'; sco = m['sco']; mn, mxr = m['mn'], m['mx']
    q = re.fullmatch(r'\s*~mission\(Contractor\|(\w+)\)\s*', t); org = con or fac
    der = 0
    if q:
        k = q.group(1); r = re.fullmatch(r'(\w+?)Title(\w*)', k)
        t = TX.get((org, k)) or (r and TF.get((org, r.group(1)), {}).get(NIV.get(r.group(2).lower(), ''))) or ''
    if not t or re.fullmatch(r'\s*(~mission\([^)]*\)\s*)+', t):
        t = ''
    ty = TIPO.get((mb or m)['mt'] or '', '')
    if not ty:
        l = (m['g'] + ' ' + dbg).lower()
        ty = next((v for k, v in (('hauling', 'Transporte'), ('courier', 'Mensajería'), ('salvage', 'Salvamento'), ('groundmining', 'Minería con ROC'), ('fpsmining', 'Minería a mano'), ('mining|shubin', 'Minería con nave'), ('poweron|repair|maint', 'Mantenimiento'), ('missing|recover|invest', 'Investigación')) if re.search(k, l)), 'Mercenario')
    if not org:
        org = {'personalcontracts/noticeboard_nyx1': 'Tablón de anuncios de Nyx', 'yearspecificcontent/cleanair': 'Alliance Aid', 'thebackpocket/event_luminalia': 'Luminalia'}.get(m['g']) or {'tutorial': 'Tutorial'}.get(m['g'].split('/')[0]) or espacios(m['g'].split('/')[-1].split('_')[0]).title()
    org = {'Rayari Inc.': 'Rayari Incorporated', 'Covalex': 'Covalex Independent Contractors'}.get(org, org)
    if not t:
        der = 1; t = ty + ': ' + espacios(re.sub(r'^(CB_|NB_)?(ITG_|MG_|URW_|L_|G_|R_)*(Adaigo_|Local_)?', '', dbg))
    g = re.search(r'(ExtraSmall|Small|Supply|Medium|Large|Bulk)', dbg)
    if mn: t = re.sub(r'~mission\(ReputationRank\)', mn, t)
    if g: t = re.sub(r'~mission\(CargoGradeToken\)', espacios(g.group(1)), t)
    t = var(t.replace('\n', ' '))
    tl = m['tpl']; que = next((v for k, v in QUE if re.match(k, tl)), '') if tl else ''
    if not que: que = next((v for k, v in QTIPO.items() if ty.startswith(k)), ''); sin[tl or '(sin plantilla) ' + ty] += 0 if que else 1
    # dinero
    dif = [m['dif'][0]] + [int((x or '_0').rsplit('_', 1)[-1]) for x in m['dif'][1:]] if m['dif'] and m['dif'][0] in PESO and m['dif'][1] else None
    tm = float(m['tm'] or 0); pay, pk = 0, ''
    if mb: pay = int((mb['pay'] or ['0'])[0]); pk = 'f' if pay else ''
    elif isinstance(m['pay'], list): pay = int(m['pay'][0]); pk = 'f' if m['pay'][2] == 'UEC' else m['pay'][2]
    elif m['pay'] == 'calc':
        if dif and tm > 0: pay, pk = pago(dif, tm), 'e'
        else: pk = '?'
    # zonas
    sis, zon = set(), set()
    for l in (m['loc'] or ([x for x in (mb['loc'], mb['lcy']) if x[1]] if mb else [])):
        s, z = zona(l); sis |= set(s)
        if z: zon.add(z)
    if not sis:
        for s in ('Stanton', 'Pyro', 'Nyx'):
            if re.search(s, dbg + m['g'] + (mb['n'] if mb else ''), re.I): sis.add(s)
    # reputación que da y requisitos
    rep, pen = collections.OrderedDict(), []
    for r in ([[['1' if j == r[0] else '0' for j in range(5)], r[1], r[2], r[3]] for r in mx['rep']] if mx else m['rep']):
        if not isinstance(r[3], (int, float)): continue
        k = r[1].replace('Citizens For', 'Citizens for')
        if r[0][0] == '1' and r[3] > 0: rep[k] = max(rep.get(k, 0), int(r[3]))
        elif r[3] < 0: pen.append([k, int(r[3])])
    rq, pre, blo = [], [], []
    for r in m['req']:
        if r[0] == 'rep' and not r[1] and nivel(r[4]): rq.append([r[2].replace('Citizens For', 'Citizens for'), *nivel(r[4])])
        elif r[0] == 'tag':
            if r[1]: pre.append([sorted(set().union(*[dan.get(x, set()) for x in r[1]])), int(r[3] or 1)])
            if r[2]: blo.append(sorted(set().union(*[dan.get(x, set()) for x in r[2]])))
    # enemigos
    en = [0, 0, 0]
    for k, (cl, a, b) in m['en'].items():
        if AMIGO.search(k) or OPC.search(k): continue
        if cl == 'nave': en[0] += a; en[1] += b
        else: en[2] += b
    if tl.startswith('salvage'): en = [0, 0, 0]
    hau = carga(mx['hau'] if mx and mx['hau'] else m['hau'])
    if m['g'] == 'thecollector':  # Wikelo: la lista va en la plantilla, en el contrato o en los dos
        hau = une([[x[0], *x[1:]] for x in carga([y for y in F4['tpl'].get(m['tpl'], []) if y[0] != 'Property']) + hau])
        que = {'v': 'Consigue lo de la lista, llévaselo a Wikelo y te da el vehículo.', 'o': 'Consigue lo de la lista, llévaselo a Wikelo y te da la recompensa.'}['v' if 'ehicle' in dbg else 'o']
    bp = [[pool(x[2]), x[0]] for x in m['bp'] if pool(x[2]) is not None]
    it = []
    for x in m['it']:
        lotes = F4['pre'].get(m['g'] + '|' + dbg)
        if x[0] == 'peso' and lotes and len(lotes) == 1 and lotes[0][1]:
            it += [[nombre(e), c] for e, c in lotes[0][1] if nombre(e)]
        elif x[0] == 'peso': it.append(['Lote al azar: gorra y camiseta del IAE, comida o un arma «Red Alert» o «Ascension»' if m['g'] == 'thecollector' else 'Objetos al azar', 1])
        else:
            n = (D['it'].get(x[0]) or ['', ''])[1] or nombre(x[0])
            if n: it.append([n, int(float(x[1] or 1))])
    ev = 'XenoThreat' if m['g'].startswith('thebackpocket') and 'RoX' in dbg else 'Luminalia' if 'luminalia' in m['g'] else 'Alliance Aid' if 'cleanair' in m['g'] else 'Mes del Descubrimiento RSI' if 'visitingiasi' in m['g'] else 'Evento' if m['scn'] or m['esc'] else ''
    av = m['av']; bo = 'w' if m['g'] == 'thecollector' else {'Career': 'c', 'Notice': 'n'}.get(av.get('missionBoardAvailability'), 'h' if pr.get('HideInMobiGlas', av.get('hideInMobiGlas')) == '1' else 'g')
    bl = lambda k, a: pr.get(k, av.get(a)) == '1'
    cd = float(pr.get('PersonalCooldownTime') or av.get('personalCooldownTime') or 0) if (pr.get('HasPersonalCooldown') or av.get('hasPersonalCooldown')) == '1' or 'PersonalCooldownTime' in pr else 0
    sh = (mb['share'] if mb else pr.get('CanBeShared') or (m['ap'] or {}).get('canBeShared')) == '1'
    d = var(d) if not re.fullmatch(r'\s*~mission\([^)]*\)\s*', d or '') else ''
    if d not in DIX: DIX[d] = len(descs); descs.append(d)
    o = {'t': t, 'ty': ty, 'c': org, 'f': fac, 'q': que, 'd': DIX[d], 'il': int(ill), 'p': pay, 'pk': pk, 'tm': tm, 'df': dif, 'r': list(map(list, rep.items())), 'pn': pen, 'mn': nivel(mn), 'mx': nivel(mxr), 'rq': rq,
         'bp': bp, 'it': it, 'h': hau, 'en': en if any(en) else 0, 'ev': ev, 'bo': bo, 'on': int(mb['once'] == '1' if mb else bl('OnceOnly', 'onceOnly')), 'sh': int(sh), 'cd': cd, 'buy': int(float(m['buy'] or 0)), 'in': int(m['intro']),
         'cs': int((mx or {}).get('cs', [0, 0])[1] if mx else (m['cs'] or [0, 5])[1]), 'x': der, 'gt': [x for x, _ in m['tags']]}
    if '~' in t: sin['var ' + t] += 1
    filas.append((o, sis, zon, pre, blo, dbg))
    tit[i] = t
# agrupa las variantes iguales (misma misión en distintas zonas)
out, IX, de = [], {}, {}
for i, (o, sis, zon, pre, blo, dbg) in enumerate(filas):
    nt = lambda L: sorted({tit[j] for j in L})
    o['pr'] = [[nt(L) or ['otra misión previa'], n] for L, n in pre]; o['bl'] = sorted({x for L in blo for x in nt(L)})
    gt = o.pop('gt'); k = json.dumps(o, ensure_ascii=False)
    if k not in IX: IX[k] = len(out); out.append([o, set(), set(), []])
    r = out[IX[k]]; r[1] |= sis; r[2] |= zon; r[3].append(dbg)
ORD = ['Stanton', 'Pyro', 'Nyx']
L = []
for o, s, z, db in out:
    o = {k: v for k, v in o.items() if v not in (0, '', None, [], 0.0) or k in ('t', 'd')}
    if o.get('tm') == int(o.get('tm', 0)) and 'tm' in o: o['tm'] = int(o['tm'])
    o['s'] = [ORD.index(x) for x in sorted(s, key=ORD.index)]
    if z: o['z'] = sorted(z)
    o['g'] = db; L.append(o)
L.sort(key=lambda o: (o.get('x', 0), o['t'].lower(), o.get('p', 0)))
fab = set(BPN.values()); ob = {}
for o in L:
    if o.get('bo') == 'w':
        assert o.get('h'), o['t']
        for x in o['h']: ob[x[0]] = [objeto(x[0]) or ('Se fabrica con su plano.' if x[0] in fab else ''), int(x[0] in fab)]
print('sin ficha de objeto', [k for k, v in ob.items() if not v[0]], '· fabricables', [k for k, v in ob.items() if v[1]])
json.dump({'ver': P['ver'], 'n': len(M), 'rg': RANGOS, 'd': descs, 'pool': pools, 'ob': ob, 'm': L}, open(dst, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
C = collections.Counter
print('contratos', len(M), 'fichas', len(L), 'descripciones', len(descs), 'grupos de planos', len(pools))
print('sin explicación', [x for x in sin.items() if x[1]][:40]); print('título derivado', sum(o.get('x', 0) for o in L))
print('pago', C(o.get('pk') for o in L), 'sin sistema', sum(not o['s'] for o in L)); print(C(o.get('ty') for o in L)); print(C(o.get('c') for o in L)); print(C(o.get('bo') for o in L), C(o.get('ev') for o in L))
