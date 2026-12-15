import json,re,sys
R=sys.argv[1]
items=json.load(open(R+'/ship-items.json'))
W={};byclass={}
for it in items:
  if it.get('type')!='WeaponGun':continue
  s=it.get('stdItem',{});w=s.get('Weapon')
  n=s.get('Name') or ''
  if not w or not w.get('Modes') or 'PLACEHOLDER' in n or n.startswith('@') or not n.strip():continue
  m=w['Modes'][0]
  for mm in w['Modes']:
    if mm.get('Dps',0)>m.get('Dps',0):m=mm
  if not m.get('Dps'):continue
  a=s.get('Ammunition') or {}
  base=re.sub(r'\s*"[^"]*"\s*',' ',n).strip(); base=re.sub(r'\s+',' ',base)
  dd=s.get('DescriptionData') or {}
  rec={'id':s['ClassName'],'n':base,'m':s['Manufacturer']['Name'],'s':s['Size'],'c':dd.get('Item Type') or w.get('WeaponClass',''),
   'aE':m.get('AlphaEnergy',0),'aP':m.get('AlphaPhysical',0),'aD':m.get('AlphaDistortion',0),'aT':m.get('AlphaThermal',0),
   'r':m.get('RoundsPerMinute'),'dps':m.get('Dps'),'sus':(w.get('Damage') or {}).get('Sustained'),
   'v':a.get('Speed'),'rng':a.get('Range'),'pel':m.get('PelletsPerShot',1)}
  lk=[t for t in (s.get('Tags') or []) if ('_' in t or t.startswith('$') or t=='PDC') and t!='BANU_TachyonCannon']
  rec['lk']=lk[0] if lk else None
  cap=w.get('Capacity')
  rec['am']=cap if rec['aP']>0 and cap else None
  byclass[s['ClassName'].lower()]=rec
  key=(base,s['Size'])
  if key not in W or len(W[key]['id'])>len(rec['id']):W[key]=rec
weps=sorted(W.values(),key=lambda x:(x['s'],x['n']))
keep={w['id'].lower():w['id'] for w in weps}
# map variant classnames to canonical id
canon={}
for k,r in byclass.items():
  canon[k]=W[(r['n'],r['s'])]['id']
ships=json.load(open(R+'/ships.json'))
out=[]
def guns(p,ctx,acc,mt=None,top=None,tn=None):
  t=p.get('Type') or ''
  if not top:tn=p.get('Name')
  top=top or p.get('HardpointName')
  if t.startswith('WeaponGun'):
    cn=(p.get('ClassName') or '').lower()
    mx=p.get('MaxSize') or p.get('InstalledSize') or 1
    h={'s':mx,'mn':p.get('MinSize') or mx,'w':canon.get(cn),'k':ctx,'hn':(top or '').lower().replace('hardpoint_','')}
    if p.get('RequiredTags'):h['rq']=p['RequiredTags']
    if mt:h['mt']=mt
    if ctx=='T' and tn:h['tn']=tn
    acc.append(h); return
  mt=p.get('MountType') or mt
  nctx=ctx
  if t.startswith('TurretBase') or 'Turret_' in (p.get('ClassName') or '') or 'remote' in (p.get('ClassName') or '').lower() or 'turret' in (p.get('HardpointName') or '').lower():
    nctx='T'
  if t.startswith('MissileLauncher') or t.startswith('BombLauncher'):return
  for c in p.get('Loadout') or []:guns(c,nctx,acc,mt,top,tn)
for sh in ships:
  if not sh.get('IsSpaceship') or sh.get('IsVehicle'):continue
  n=sh.get('Name') or ''
  if 'PLACEHOLDER' in n or n.startswith('@'):continue
  cn=sh['ClassName']
  if re.search(r'(?i)_(display|pir|ai|npc|test|template|unmanned|wreck|derelict|boarding|showdown|collector|fleetweek|tutorial|exec|PU_)',cn):continue
  acc=[]
  for p in sh.get('Loadout') or []:guns(p,'P',acc)
  st=sh.get('ShieldsTotal') or {}
  ab=((st.get('Absorption') or {}).get('Physical') or {}).get('Maximum',1)
  res=st.get('Resistance') or {}
  ar=sh.get('Armor') or {}
  dm=ar.get('DamageMultipliers') or {}
  body=sum(x.get('HP',0) for x in sh.get('DamageBeforeDestruction') or [])
  out.append({'id':cn,'n':n,'m':sh['Manufacturer']['Name'],'role':sh.get('Role') or '','sz':sh.get('Size'),
    'sh':st.get('Hp',0),'rg':st.get('Regen',0),'abP':ab,
    'rP':(res.get('Physical') or {}).get('Maximum',0),'rE':(res.get('Energy') or {}).get('Maximum',0),'rD':(res.get('Distortion') or {}).get('Maximum',0),
    'ar':ar.get('Health',0),'mP':dm.get('Physical',1),'mE':dm.get('Energy',1),'mD':dm.get('Distortion',1),
    'hu':body,'hp':acc,'dim':[sh.get('Length'),sh.get('Width'),sh.get('Height')]})
# dedupe ships by name
seen={};S2=[]
for s in sorted(out,key=lambda x:x['n']):
  if s['n'] in seen:continue
  seen[s['n']]=1;S2.append(s)
for r in W.values():
  if 'MassDriver' in r['id'] and r['c']=='Laser Cannon':r['c']='Mass Driver Cannon';r['n']='Cañón espinal mass driver (Idris)'
json.dump({'ver':sys.argv[2],'w':weps,'s':S2},open(sys.argv[3],'w'),separators=(',',':'))
print(len(weps),'weapons',len(S2),'ships')
for s in S2:
  if s['n'] in('Aegis Gladius','Drake Cutlass Black','Anvil F7C Hornet Mk II','Aegis Sabre','RSI Constellation Andromeda'):print(s)
print([s['n'] for s in S2][:400])

# ---------- Componentes ----------
CT=('Shield','PowerPlant','Cooler','QuantumDrive','Radar')
GR={'1':'A','2':'B','3':'C','4':'D'}
def usage(s,k):return (((s.get('ResourceNetwork') or {}).get('Usage') or {}).get(k) or {}).get('Maximum',0)
C={};ccanon={}
for it in items:
  T=it.get('type')
  if T not in CT:continue
  s=it.get('stdItem',{});n=s.get('Name') or ''
  if 'PLACEHOLDER' in n or n.startswith('@') or not n.strip():continue
  dd=s.get('DescriptionData') or {}
  lk=[t for t in (s.get('Tags') or []) if ('_' in t or t.startswith('$'))]
  r={'id':s['ClassName'],'t':T,'n':n,'m':s['Manufacturer']['Name'],'s':s['Size'],'g':dd.get('Grade') or GR.get(str(s.get('Grade')),'?'),'cl':dd.get('Class') or '',
     'pw':usage(s,'Power'),'cw':usage(s,'Coolant'),'lk':lk[0] if lk else None}
  if T=='Shield':
    sh=s.get('Shield') or {};ab=sh.get('Absorption') or {};rs=sh.get('Resistance') or {}
    r.update(hp=sh.get('MaxShieldHealth',0),rg=sh.get('MaxShieldRegen',0),ab=(ab.get('Physical') or {}).get('Maximum',0),rP=(rs.get('Physical') or {}).get('Maximum',0),rD=(rs.get('Distortion') or {}).get('Maximum',0),dd=sh.get('DamagedDelay'),dn=sh.get('DownedDelay'))
  elif T=='PowerPlant':
    r.update(gen=((s.get('ResourceNetwork') or {}).get('Generation') or {}).get('Power',0))
  elif T=='Cooler':
    r.update(gen=((s.get('ResourceNetwork') or {}).get('Generation') or {}).get('Coolant',0))
  elif T=='QuantumDrive':
    q=s.get('QuantumDrive') or {};j=q.get('StandardJump') or {}
    r.update(spd=j.get('DriveSpeed'),sp=j.get('SpoolUpTime'),cd=j.get('CooldownTime'),fu=q.get('QuantumFuelRequirement'))
  key=(T,n,s['Size'])
  if key not in C or len(C[key]['id'])>len(r['id']):C[key]=r
  ccanon[s['ClassName'].lower()]=key
comps=sorted(C.values(),key=lambda x:(x['t'],x['s'],x['n']))
def cports(p,acc):
  t=(p.get('Type') or '').split('.')[0]
  ct=[c.get('Type') for c in p.get('CompatibleTypes') or []]
  tt=t if t in CT else next((x for x in ct if x in CT),None)
  if tt and (p.get('MaxSize') or 0)>0:
    k=ccanon.get((p.get('ClassName') or '').lower())
    h={'hn':(p.get('HardpointName') or '').lower().replace('hardpoint_',''),'t':tt,'s':p.get('MaxSize'),'mn':p.get('MinSize') or p.get('MaxSize'),'w':C[k]['id'] if k else None,'ed':bool(p.get('Editable'))}
    if p.get('RequiredTags'):h['rq']=p['RequiredTags']
    acc.append(h);return
  for c in p.get('Loadout') or []:cports(c,acc)
byn={s['n']:s for s in S2}
for sh in ships:
  s=byn.get(sh.get('Name'))
  if not s or s.get('_done') or s['id']!=sh['ClassName']:continue
  acc=[]
  for p in sh.get('Loadout') or []:cports(p,acc)
  s['cp']=acc
  pw=sh.get('Power') or {};g=pw.get('UsedSegmentsGrouped') or {}
  s['fx']={k:g.get(k,0) for k in ('WeaponGun','FlightController','LifeSupportGenerator')}
  s['fx']['sp']=(pw.get('MaxSegments') or {}).get('Shield',0)
  V=('Shield','Cooler','Radar','QuantumDrive','PowerPlant')
  s['fx']['o']=round(sum(v for k,v in g.items() if k not in V),2)
  cg=(sh.get('Cooling') or {}).get('UsedSegmentsShieldsGrouped') or {}
  s['fx']['co']=round(sum(v for k,v in cg.items() if k not in V),2)
  s['chk']=[pw.get('GenerationSegments'),pw.get('UsedSegmentsShields'),(sh.get('Cooling') or {}).get('GenerationSegments'),(sh.get('Cooling') or {}).get('UsedSegmentsShields')]
json.dump({'ver':sys.argv[2],'w':weps,'s':S2,'c':comps},open(sys.argv[3],'w'),separators=(',',':'))
from collections import Counter
print(len(comps),'componentes',Counter(c['t'] for c in comps))

# ---------- Misiles ----------
def bes(tags):return sorted({t.lstrip('$') for t in (tags or []) if t not in('flightReady',)})
KIND={'Missile.Missile':'M','Missile.Torpedo':'T','Bomb.Utility':'B'}
M={};mcanon={}
for it in items:
  T=it.get('type')
  if T not in('Missile','Bomb'):continue
  s=it['stdItem'];n=s.get('Name') or '';cn=s['ClassName']
  if not n.strip() or 'PLACEHOLDER' in n or n.startswith('@') or cn.startswith('G') or 'Template' in cn or 'CitCon' in cn:continue
  d=s.get('Missile') or s.get('Bomb') or {}
  dmg=d.get('DamageTotal') or sum((d.get('Damage') or {}).values())
  if not dmg:continue
  tg=s.get('Tags') or [];sig=next((x for x in tg if x in('IR','EM','CS')),'')
  if not sig:sig={'Infrared':'IR','Electromagnetic':'EM','CrossSection':'CS'}.get((d.get('Targeting') or {}).get('TrackingSignalType'),'')
  k=KIND.get(s.get('Type'),'B' if T=='Bomb' else 'M')
  r={'id':cn,'n':n,'m':s['Manufacturer']['Name'],'s':s['Size'],'k':k,'sig':sig,'dmg':round(dmg),
     'spd':(d.get('GCS') or {}).get('LinearSpeed'),'rng':(d.get('Targeting') or {}).get('LockRangeMax'),'lt':(d.get('Targeting') or {}).get('LockTime'),
     'lk':next((x for x in tg if '_' in x and x!='flightReady'),None)}
  key=(n,s['Size'])
  if key not in M or len(M[key]['id'])>len(cn):M[key]=r
  mcanon[cn.lower()]=key
for cn,key in list(mcanon.items()):mcanon[cn]=M[key]['id']
mis=sorted(M.values(),key=lambda x:(x['s'],x['n']))
RK={}
for it in items:
  if it.get('type') not in('MissileLauncher','BombLauncher'):continue
  s=it['stdItem'];ps=s.get('Ports') or []
  if not ps:continue
  ty=sorted({KIND.get(t) for p in ps for t in (p.get('Types') or []) if KIND.get(t)})
  if not ty:continue
  n=s.get('Name') or ''
  mx=max(p.get('MaxSize') or 0 for p in ps);mn=min(p.get('MinSize') or mx for p in ps)
  msz=(s.get('MissileRack') or {}).get('MissileSize');omn,omx=mn,mx
  if msz and mn<=msz<=mx:mn=mx=msz
  if not n or 'PLACEHOLDER' in n:n='Lanzador'
  r={'id':s['ClassName'],'n':n,'m':s['Manufacturer']['Name'],'s':s['Size'],'cnt':len(ps),'mn':mn,'mx':mx,'ty':''.join(ty),
     'tg':bes(s.get('Tags')),'_o':(omn,omx),'fam':'|'.join(sorted(set(bes(s.get('Tags')))|set(s.get('RequiredTags') or [])))}
  rq=sorted({t for p in ps for t in (p.get('RequiredTags') or [])})
  if rq:r['rq']=rq
  RK[s['ClassName'].lower()]=r
RC={}
for k,r in RK.items():
  key=(r['n'],r['s'],r['cnt'],r['mx'],r['ty'],r['fam'],tuple(r.get('rq',[])))
  if key not in RC or len(RC[key]['id'])>len(r['id']):RC[key]=r
for k,r in list(RK.items()):RK[k]=RC[(r['n'],r['s'],r['cnt'],r['mx'],r['ty'],r['fam'],tuple(r.get('rq',[])))]
def mports(p,acc):
  t=p.get('Type') or ''
  if t.startswith('MissileLauncher') or t.startswith('BombLauncher'):
    r=RK.get((p.get('ClassName') or '').lower())
    ch=[c for c in p.get('Loadout') or [] if (c.get('Type') or '').split('.')[0] in('Missile','Bomb')]
    if not r and not ch:return
    h={'hn':(p.get('HardpointName') or '').lower().replace('hardpoint_',''),'s':p.get('MaxSize') or (r or {}).get('s') or 1,'mn':p.get('MinSize') or p.get('MaxSize') or 1,
       'rk':r['id'] if r else None,'ms':[mcanon.get((c.get('ClassName') or '').lower()) for c in ch] if ch else [None]*((r or {}).get('cnt') or 0),
       'ed':bool(p.get('Editable')),'me':any(c.get('Editable') for c in ch) if ch else True}
    if p.get('RequiredTags'):h['rq']=p['RequiredTags']
    if r and r['s']>h['s']:h['s']=r['s']
    if r and len(h['ms'])<r['cnt']:h['ms']+= [None]*(r['cnt']-len(h['ms']))
    acc.append(h);return
  for c in p.get('Loadout') or []:mports(c,acc)
used=set()
for sh in ships:
  s=byn.get(sh.get('Name'))
  if not s or s['id']!=sh['ClassName']:continue
  acc=[]
  for p in sh.get('Loadout') or []:mports(p,acc)
  s['mp']=acc
  for h in acc:
    if h['rk']:used.add(h['rk'].lower())
MS={m['id']:m for m in mis}
for sh in S2:
  for h in sh.get('mp',[]):
    r=RK.get((h['rk'] or '').lower())
    for mid in h['ms']:
      m=MS.get(mid)
      if r and m and r['_o'][0]<=m['s']<=r['_o'][1]:r['mn']=min(r['mn'],m['s']);r['mx']=max(r['mx'],m['s'])
for r in RK.values():r.pop('_o',None)
racks=sorted({r['id']:r for k,r in RK.items() if r['id'].lower() in used or not r['fam']}.values(),key=lambda x:(x['s'],x['n']))
json.dump({'ver':sys.argv[2],'w':weps,'s':S2,'c':comps,'m':mis,'r':racks},open(sys.argv[3],'w'),separators=(',',':'))
print(len(mis),'misiles',len(racks),'lanzadores',sum(len(s.get('mp',[])) for s in S2),'puertos')
for s in S2:
  if s['n'] in('Aegis Gladius','Anvil Hurricane','RSI Constellation Andromeda'):print(s['n'],s['mp'],[ (h['hn'],h.get('tn'),h['k']) for h in s['hp']])
