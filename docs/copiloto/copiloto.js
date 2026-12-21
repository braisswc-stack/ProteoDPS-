/* ProteoDPS Copiloto: órdenes de voz para Star Citizen (app de PC).
   - Lee tus controles (actionmaps.xml) y los vigila mientras juegas; sin él usa los de serie del juego.
   - Reconoce la voz con Vosk (sin conexión; o el motor de Windows) y pulsa las teclas como un teclado (igual que VoiceAttack).
   - Al subir a una nave te saluda: el ayudante lee Game.log (solo el registro de texto del juego).
   - Aprende: correcciones, frases nuevas, teclas y órdenes propias se guardan en este PC.
   Nunca lee la memoria del juego ni modifica sus archivos. */
(() => {
'use strict';
const KEY = 'proteo-copiloto.v1';
const $c = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const NL = () => typeof window.Neutralino !== 'undefined' && window.NL_OS;
const ST = Object.assign({cmds:{}, custom:[], amPath:'', scDir:'', canal:'LIVE', conf:0.45, mic:'', filtro:1, wake:0, log:[], voz:1, motor:'vosk', saludo:1, ruta:{espera:2000}, holo:1, holoNave:1, resVoz:1, avPlanos:1, holoPos:'tr', holoTam:1}, JSON.parse(localStorage.getItem(KEY) || '{}'));
const save = () => localStorage.setItem(KEY, JSON.stringify(ST));

let MICS = [], DBG = [], dbgLvl = 0;
function dbg(t) { DBG.push(new Date().toLocaleTimeString('es-ES') + '  ' + t); DBG = DBG.slice(-60); const el = $c('#copDbg'); if (el) { el.textContent = DBG.join('\n'); el.scrollTop = 1e9; } }
let DEST = [], MIN = {min: []}, calWait = null;
let CAT = null, DEF = null, VOZ = {}, NAVES = {}, USER = {}, AMINFO = null, GAMEVER = '', GAMEDIR = '', voskOk = false;
const VOSK_URL = 'https://braisswc-stack.github.io/ProteoDPS-/copiloto/vosk';
let helper = null, hbuf = '', listening = false, paused = false, lastRun = null, PHR = [], amMtime = 0, watchT = 0;

/* ---------- teclas ---------- */
const MODS = ['lalt','ralt','lshift','rshift','lctrl','rctrl'];
const SC = {escape:'01',1:'02',2:'03',3:'04',4:'05',5:'06',6:'07',7:'08',8:'09',9:'0a',0:'0b',minus:'0c',equals:'0d',backspace:'0e',tab:'0f',
  q:'10',w:'11',e:'12',r:'13',t:'14',y:'15',u:'16',i:'17',o:'18',p:'19',lbracket:'1a',rbracket:'1b',enter:'1c',lctrl:'1d',
  a:'1e',s:'1f',d:'20',f:'21',g:'22',h:'23',j:'24',k:'25',l:'26',semicolon:'27',apostrophe:'28',grave:'29',lshift:'2a',backslash:'2b',
  z:'2c',x:'2d',c:'2e',v:'2f',b:'30',n:'31',m:'32',comma:'33',period:'34',slash:'35',rshift:'36',np_multiply:'37',lalt:'38',space:'39',capslock:'3a',
  f1:'3b',f2:'3c',f3:'3d',f4:'3e',f5:'3f',f6:'40',f7:'41',f8:'42',f9:'43',f10:'44',numlock:'45',scrolllock:'46',
  np_7:'47',np_8:'48',np_9:'49',np_subtract:'4a',np_4:'4b',np_5:'4c',np_6:'4d',np_add:'4e',np_1:'4f',np_2:'50',np_3:'51',np_0:'52',np_period:'53',f11:'57',f12:'58'};
const SCX = {rctrl:'1d',ralt:'38',np_enter:'1c',np_divide:'35',home:'47',up:'48',pgup:'49',left:'4b',right:'4d',end:'4f',down:'50',pgdn:'51',insert:'52',delete:'53'};
const XK = {lalt:'Alt_L',ralt:'Alt_R',lshift:'Shift_L',rshift:'Shift_R',lctrl:'Control_L',rctrl:'Control_R',escape:'Escape',minus:'minus',equals:'equal',
  backspace:'BackSpace',tab:'Tab',lbracket:'bracketleft',rbracket:'bracketright',enter:'Return',semicolon:'semicolon',apostrophe:'apostrophe',grave:'grave',
  backslash:'backslash',comma:'comma',period:'period',slash:'slash',space:'space',capslock:'Caps_Lock',numlock:'Num_Lock',scrolllock:'Scroll_Lock',
  np_multiply:'KP_Multiply',np_subtract:'KP_Subtract',np_add:'KP_Add',np_period:'KP_Decimal',np_enter:'KP_Enter',np_divide:'KP_Divide',
  home:'Home',up:'Up',pgup:'Prior',left:'Left',right:'Right',end:'End',down:'Down',pgdn:'Next',insert:'Insert',delete:'Delete'};
const xk = k => XK[k] || (/^f\d+$/.test(k) ? k.toUpperCase() : /^np_\d$/.test(k) ? 'KP_' + k[3] : k);
const CODE = {AltLeft:'lalt',AltRight:'ralt',ShiftLeft:'lshift',ShiftRight:'rshift',ControlLeft:'lctrl',ControlRight:'rctrl',Space:'space',Tab:'tab',
  Backspace:'backspace',Enter:'enter',Escape:'escape',ArrowUp:'up',ArrowDown:'down',ArrowLeft:'left',ArrowRight:'right',Insert:'insert',Delete:'delete',
  Home:'home',End:'end',PageUp:'pgup',PageDown:'pgdn',Minus:'minus',Equal:'equals',Comma:'comma',Period:'period',Slash:'slash',Semicolon:'semicolon',
  Quote:'apostrophe',Backquote:'grave',BracketLeft:'lbracket',BracketRight:'rbracket',Backslash:'backslash',ScrollLock:'scrolllock',CapsLock:'capslock',
  NumpadAdd:'np_add',NumpadSubtract:'np_subtract',NumpadMultiply:'np_multiply',NumpadDivide:'np_divide',NumpadDecimal:'np_period',NumpadEnter:'np_enter'};
const codeToKey = c => CODE[c] || (/^Key[A-Z]$/.test(c) ? c[3].toLowerCase() : /^Digit\d$/.test(c) ? c[5] : /^F\d+$/.test(c) ? c.toLowerCase() : /^Numpad\d$/.test(c) ? 'np_' + c[6] : '');
const NOMBRE = {lalt:'Alt izq.',ralt:'Alt der.',lshift:'Mayús izq.',rshift:'Mayús der.',lctrl:'Ctrl izq.',rctrl:'Ctrl der.',space:'Espacio',
  mouse1:'Clic izq.',mouse2:'Clic der.',mouse3:'Clic central',mwheel_up:'Rueda arriba',mwheel_down:'Rueda abajo',np_add:'Num +',np_subtract:'Num −',
  pgup:'RePág',pgdn:'AvPág',delete:'Supr',insert:'Insert',backspace:'Retroceso',enter:'Intro',up:'↑',down:'↓',left:'←',right:'→',minus:'−',scrolllock:'Bloq Despl'};
const bonito = k => k ? k.split('+').map(p => NOMBRE[p] || p.toUpperCase()).join(' + ') : 'sin tecla';

function parseKey(k) {
  const ps = String(k || '').toLowerCase().split('+').map(s => s.trim()).filter(Boolean);
  const mods = ps.filter(p => MODS.includes(p)), main = ps.filter(p => !MODS.includes(p));
  if (!main.length && mods.length) main.push(mods.pop());
  return {mods, main: main[0] || ''};
}
function validKey(k) {
  const {mods, main} = parseKey(k);
  return !!main && [main, ...mods].every(p => SC[p] || SCX[p] || /^mouse[123]$/.test(p) || /^mwheel_(up|down)$/.test(p));
}
function steps(k, how, ms) {
  const {mods, main} = parseKey(k), win = NL_OS_() !== 'Linux';
  const d = p => /^mouse/.test(p) ? 'md:' + p[5] : win ? `kd:${SC[p] || SCX[p]}:${SCX[p] ? 1 : 0}` : 'kd:' + xk(p);
  const u = p => /^mouse/.test(p) ? 'mu:' + p[5] : win ? `ku:${SC[p] || SCX[p]}:${SCX[p] ? 1 : 0}` : 'ku:' + xk(p);
  const pre = mods.map(d), post = mods.slice().reverse().map(u);
  let core;
  if (/^mwheel/.test(main)) core = ['wh:' + (main.endsWith('up') ? 120 : -120)];
  else if (how === 'hold') core = [d(main), 'w:' + (ms || 800), u(main)];
  else if (how === 'double') core = [d(main), 'w:50', u(main), 'w:80', d(main), 'w:50', u(main)];
  else core = [d(main), 'w:' + (ms || 110), u(main)]; // 110 ms: el juego no se la pierde aunque vaya a pocos FPS
  return [...pre, ...(pre.length ? ['w:30'] : []), ...core, ...post].join(' ');
}
const NL_OS_ = () => window.NL_OS || 'Windows';

/* ---------- datos ---------- */
async function load() {
  if (CAT) return;
  const [c, d, v, n] = await Promise.all(['comandos.json', 'controles.json', 'voz/indice.json', 'voz/naves/indice.json'].map(f => fetch('copiloto/' + f).then(r => r.json()).catch(() => ({}))));
  CAT = c; DEF = d; VOZ = v; NAVES = n;
  // 2.6.2: «Corregir» en una frase ignorada la guardaba en la primera orden (encender nave). Se quitan esas frases mal aprendidas.
  if (!ST.mig262 && c.comandos && c.comandos[0]) { const b0 = c.comandos[0], o = ST.cmds[b0.id]; if (o && o.f) o.f = o.f.filter(x => b0.f.includes(x)); ST.mig262 = 1; save(); }
  DEST = await fetch('copiloto/destinos.json').then(r => r.json()).catch(() => []);
  MIN = await fetch('copiloto/mineria.json').then(r => r.json()).catch(() => ({min: []}));
}
const allCmds = () => [...CAT.comandos.map(x => Object.assign({}, x, ST.cmds[x.id] || {}, {f: (ST.cmds[x.id] && ST.cmds[x.id].f) || x.f})), ...ST.custom];
const cmdById = id => allCmds().find(x => x.id === id);
function keyOf(cmd) {
  if (cmd.key) return {k: cmd.key, src: 'copiloto'};
  if (!cmd.a) return {k: '', src: ''};
  if (cmd.a in USER) return {k: USER[cmd.a], src: 'tuyo'};
  const d = DEF.a[cmd.a];
  return {k: d ? d.k : '', src: 'serie'};
}
function howOf(cmd) {
  if (cmd.how) return cmd.how;
  const m = (DEF.a[cmd.a] || {}).m || '';
  return /double_tap/.test(m) ? 'double' : /delayed|hold/.test(m) && !/smart/.test(m) ? 'hold' : 'tap';
}

/* ---------- controles del jugador (actionmaps.xml) ---------- */
function parseActionmaps(xml) {
  const doc = new DOMParser().parseFromString(xml, 'text/xml'), out = {};
  if (doc.querySelector('parsererror')) throw new Error('El archivo no es un actionmaps.xml válido');
  doc.querySelectorAll('actionmap > action').forEach(a => {
    a.querySelectorAll('rebind').forEach(r => {
      const i = r.getAttribute('input') || '';
      if (/^kb\d_/.test(i)) { const k = i.replace(/^kb\d_/, '').trim(); out[a.getAttribute('name')] = k; }
    });
  });
  const prof = doc.querySelector('ActionProfiles');
  return {map: out, perfil: prof ? prof.getAttribute('profileName') : ''};
}
/* El juego reescribe actionmaps.xml mientras juegas (multitool, asientos, perfiles…) aunque no cambies nada:
   solo cuenta como cambio si las teclas son otras. Devuelve si han cambiado. */
let USERSIG = '';
function setUser(xml, origen) {
  const r = parseActionmaps(xml), sig = JSON.stringify(Object.entries(r.map).sort());
  const changed = sig !== USERSIG; USERSIG = sig;
  USER = r.map; AMINFO = {n: Object.keys(r.map).length, origen, perfil: r.perfil, cuando: changed || !(AMINFO && AMINFO.cuando) ? new Date() : AMINFO.cuando};
  if (changed && listening) startListen();
  return changed;
}
const SEP = () => NL_OS_() === 'Windows' ? '\\' : '/';
async function candidates() {
  const s = SEP(), ch = ST.canal || 'LIVE', out = [];
  if (ST.scDir) out.push(ST.scDir);
  if (NL_OS_() === 'Windows') {
    for (const dr of 'CDEFGH') for (const p of ['Program Files\\Roberts Space Industries\\StarCitizen', 'Roberts Space Industries\\StarCitizen', 'Games\\Roberts Space Industries\\StarCitizen', 'StarCitizen'])
      out.push(dr + ':\\' + p);
  } else {
    const home = await Neutralino.os.getEnv('HOME');
    for (const p of ['Games/star-citizen', '.wine', 'Games/StarCitizen', '.local/share/lutris/prefixes/star-citizen'])
      out.push(`${home}/${p}/drive_c/Program Files/Roberts Space Industries/StarCitizen`);
  }
  return out.map(d => d.replace(/[\\/]+$/, '') + s + ch);
}
const exists = async p => { try { return await Neutralino.filesystem.getStats(p); } catch (e) { return null; } };
async function findGame() {
  const s = SEP();
  for (const d of await candidates()) {
    const am = d + s + ['user', 'client', '0', 'Profiles', 'default', 'actionmaps.xml'].join(s);
    if (await exists(d)) return {dir: d, am};
  }
  return null;
}
/* Lo que pasa en el juego: avisos del HUD que el juego escribe en Game.log (nunca la memoria del juego) */
const GS = {nave: '', contrato: '', zona: '', eventos: []};
const EVT = [
  [/contract (accepted|aceptado)|contrato aceptado/i, 'evt_acept', t => { GS.contrato = t.replace(/^[^:]*:\s*/, ''); }],
  [/contract (complete|completed|succeeded)|contrato completado/i, 'evt_compl', () => { GS.contrato = ''; }],
  [/contract (failed|fallido)|contrato fallido/i, 'evt_fallo', () => { GS.contrato = ''; }],
  [/contract (abandoned|withdrawn|cancel)/i, 'evt_aband', () => { GS.contrato = ''; }],
  [/(leav|left|exit)\w*.*armistice|armistice.*(leav|left|exit)/i, 'evt_noarm', () => { GS.zona = 'Fuera del armisticio'; }],
  [/armistice/i, 'evt_arm', () => { GS.zona = 'Zona de armisticio'; }],
  [/(leav|left|exit)\w*.*monitored|monitored.*(leav|left|exit)/i, 'evt_novig', () => { GS.zona = 'Sin vigilancia'; }],
  [/monitored/i, 'evt_vig', () => { GS.zona = 'Espacio vigilado'; }],
  [/new objective|objective (updated|complete)/i, 'evt_obj', () => {}]];
function gameEvent(t) {
  GS.eventos.unshift({t: Date.now(), f: t}); GS.eventos = GS.eventos.slice(0, 30);
  const e = EVT.find(([re]) => re.test(t));
  if (e) { e[2](t); const txt = CAT.respuestas[e[1]]; if (!paused && ST.avisos !== 0) { if (jsSound) play(txt); else if (sndPath(txt)) send('PLAY ' + sndPath(txt)); } holo([txt || 'Aviso del juego', t], 6); }
  else holo(['Aviso del juego', t], 4);
  logE({f: t, conf: 1, st: 'juego'});
}
function resumen() {
  const l = ['Situación', GS.nave ? 'Nave: ' + GS.nave : 'Nave: —', GS.contrato ? 'Contrato: ' + GS.contrato : 'Sin contrato activo', GS.zona ? 'Zona: ' + GS.zona : '', ...GS.eventos.slice(0, 2).map(e => '· ' + e.f)];
  holo(l, 10); setStatus(l.filter(Boolean).join(' · '), 'ok');
}
/* Teclas que faltan: muchas órdenes (pantallas, modos) no tienen tecla de serie. Se asignan combinaciones libres
   (Alt der./Ctrl der. + teclado numérico o F1–F12) en tu actionmaps.xml, con el juego cerrado y con copia de seguridad. */
const POOL = ['ralt', 'rctrl'].flatMap(m => [...'0123456789'].map(i => 'np_' + i).concat(['np_add', 'np_subtract', 'np_multiply', 'np_divide', 'np_period']).map(k => m + '+' + k))
  .concat(['ralt', 'rctrl'].flatMap(m => Array.from({length: 12}, (_, i) => m + '+f' + (i + 1))));
const normK = k => String(k || '').toLowerCase().split('+').map(x => x.trim()).filter(Boolean).sort().join('+');
function neededActions() {
  const out = new Set();
  allCmds().forEach(c => { if (c.off || c.key) return; if (c.a) out.add(c.a); if (c.set) out.add(c.set); if (c.sel) for (let i = 1; i <= 10; i++) out.add(c.sel.replace('{n}', i)); });
  return [...out].filter(a => DEF.a[a] && !keyOf({a}).k);
}
const AM_VACIO = '<ActionMaps version="1" optionsVersion="2" rebindVersion="2" profileName="default">\n <ActionProfiles version="1" optionsVersion="2" rebindVersion="2" profileName="default">\n  <options type="keyboard" instance="1" Product="Keyboard  {6F1D2B61-D5A0-11CF-BFC7-444553540000}"/>\n  <modifiers/>\n </ActionProfiles>\n</ActionMaps>\n';
async function asignarTeclas() {
  if (!NL() || NL_OS_() !== 'Windows') return;
  try { const r = await Neutralino.os.execCommand('tasklist /FI "IMAGENAME eq StarCitizen.exe" /NH'); if (/StarCitizen\.exe/i.test(r.stdOut || '')) { setStatus('Cierra Star Citizen primero: el juego reescribe sus controles al salir y borraría las teclas nuevas.', 'warn'); return; } } catch (e) {}
  let am = ST.amPath; if (!am) { const g = await findGame(); if (!g) { setStatus('No encuentro la carpeta de Star Citizen. Pulsa «Elegir carpeta del juego».', 'bad'); return; } am = g.am; }
  const miss = neededActions(); if (!miss.length) { setStatus('No falta ninguna tecla.', 'ok'); return; }
  const used = new Set([...Object.values(DEF.a).map(v => normK(v.k)), ...Object.values(USER).map(normK)]);
  const free = POOL.filter(k => !used.has(normK(k)));
  const old = await exists(am) ? await Neutralino.filesystem.readFile(am) : '';
  const doc = new DOMParser().parseFromString(old || AM_VACIO, 'text/xml');
  const prof = doc.querySelector('ActionProfiles[profileName="default"]') || doc.querySelector('ActionProfiles');
  if (doc.querySelector('parsererror') || !prof) { setStatus('Tu actionmaps.xml no se puede leer; no lo toco.', 'bad'); return; }
  const kids = (el, tag, name) => [...el.children].find(x => x.tagName === tag && x.getAttribute('name') === name);
  const hechas = [];
  for (const a of miss) {
    const k = free.shift(); if (!k) break;
    const g = DEF.a[a].g;
    let map = kids(prof, 'actionmap', g); if (!map) { map = doc.createElement('actionmap'); map.setAttribute('name', g); prof.appendChild(map); }
    let act = kids(map, 'action', a); if (!act) { act = doc.createElement('action'); act.setAttribute('name', a); map.appendChild(act); }
    let rb = [...act.children].find(x => x.tagName === 'rebind' && /^kb\d_/.test(x.getAttribute('input') || '')); if (!rb) { rb = doc.createElement('rebind'); act.appendChild(rb); }
    rb.setAttribute('input', 'kb1_' + k); hechas.push([a, k]);
  }
  if (old) await Neutralino.filesystem.writeFile(am + '.proteodps-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.bak', old);
  else { const dir = am.replace(/[\\/][^\\/]+$/, ''); try { await Neutralino.filesystem.createDirectory(dir); } catch (e) {} }
  await Neutralino.filesystem.writeFile(am, new XMLSerializer().serializeToString(doc));
  dbg('Teclas asignadas: ' + hechas.map(([a, k]) => a + '=' + k).join(', '));
  amMtime = 0; await readGame(true);
  setStatus('Asignadas ' + hechas.length + ' teclas (Alt der. o Ctrl der. + teclado numérico / F1–F12). Copia de seguridad guardada junto a actionmaps.xml. Ya puedes abrir el juego.', 'ok');
  render();
}
async function readGame(silent) {
  if (!NL()) return;
  let am = ST.amPath, dir = '';
  if (!am) { const g = await findGame(); if (g) { am = g.am; dir = g.dir; } }
  else dir = am.split(/[\\/]user[\\/]client/i)[0];
  if (dir && dir !== GAMEDIR) { GAMEDIR = dir; logWatch(); }
  if (dir) {
    try { const man = JSON.parse(await Neutralino.filesystem.readFile(dir + SEP() + 'build_manifest.id')); GAMEVER = (man.Data && (man.Data.Branch + ' · ' + man.Data.RequestedP4ChangeNum)) || ''; if (man.Data) checkParche(man.Data.RequestedP4ChangeNum, man.Data.Branch); } catch (e) {}
  }
  const st = am && await exists(am);
  if (!st) { USERSIG = ''; AMINFO = {n: 0, origen: dir ? 'Sin cambios tuyos: se usan los controles de serie' : '', falta: !dir}; amMtime = 0; return; }
  if (st.modifiedAt === amMtime) return;
  amMtime = st.modifiedAt;
  const changed = setUser(await Neutralino.filesystem.readFile(am), am);
  if (!changed) return;
  // Sin voz: con el juego abierto interrumpía en plena misión. Queda escrito en el estado.
  if (!silent) { dbg('Controles actualizados desde actionmaps.xml'); setStatus('Controles actualizados: he leído tus nuevas teclas del juego.', 'ok'); }
  render();
}
function watch() {
  clearInterval(watchT);
  if (NL()) watchT = setInterval(() => readGame(false).catch(() => {}), 4000);
}

/* ---------- voz de la copiloto ---------- */
let AC = null; const BUF = {};
['pointerdown', 'keydown'].forEach(ev => document.addEventListener(ev, () => { try { unlockAudio(); } catch (e) {} }, {once: false, passive: true}));
function unlockAudio() { if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume(); }
async function play(text) {
  if (!ST.voz || !text) return;
  const f = VOZ[text] || VOZ[CAT.respuestas.hecho];
  if (!f || !AC) return;
  try {
    if (!BUF[f]) BUF[f] = await AC.decodeAudioData(await (await fetch('copiloto/voz/' + f)).arrayBuffer());
    const s = AC.createBufferSource(); s.buffer = BUF[f]; s.connect(AC.destination); s.start();
  } catch (e) {}
}
const say = id => play(CAT.respuestas[id]);

/* ---------- ayudante (voz de Windows + teclas) ---------- */
async function startHelper() {
  if (helper || !NL()) return !!helper;
  const os = NL_OS_(), tmp = await Neutralino.os.getPath('temp');
  const name = os === 'Windows' ? 'proteodps-copiloto.ps1' : 'proteodps-copiloto.sh';
  const path = tmp.replace(/[\\/]+$/, '') + SEP() + name;
  if (os === 'Windows') { try { await writeVoices(); } catch (e) { dbg('No se pudieron copiar las voces: ' + (e.message || e)); jsSound = true; } }
  const src = await (await fetch('copiloto/' + (os === 'Windows' ? 'ayudante-windows.ps1' : 'ayudante-linux.sh'))).text();
  await Neutralino.filesystem.writeFile(path, (os === 'Windows' ? '\uFEFF' : '') + src);
  const cmd = os === 'Windows' ? `powershell.exe -NoLogo -NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File "${path}"` : `bash "${path}"`;
  dbg('Arrancando: ' + cmd);
  helper = await Neutralino.os.spawnProcess(cmd);
  dbg('Proceso ' + helper.pid + ' iniciado');
  clearTimeout(bootT);
  bootT = setTimeout(() => { if (!listening) setStatus('El ayudante de voz no responde. Puede que el antivirus haya bloqueado PowerShell: abre Seguridad de Windows → Protección contra virus → Historial de protección y permite ProteoDPS si aparece. Luego pulsa «Reiniciar copiloto».', 'bad'); }, 25000);
  return true;
}
function send(line) { dbg('→ ' + (line.startsWith('LISTEN') ? line.split(' ').slice(0, 3).join(' ') + ' (' + PHR.length + ' frases)' : line.slice(0, 80))); if (helper) Neutralino.os.updateSpawnedProcess(helper.id, 'stdIn', line + '\n'); else if (!NL()) logSim(line); }
function onHelper(e) {
  const d = e.detail; if (ocr && d.id === ocr.id) return onOcr(d);
  if (!helper || d.id !== helper.id) return;
  if (d.action === 'exit') dbg('✖ el ayudante terminó (código ' + d.data + ')');
  else if (d.action === 'stdErr') dbg('⚠ ' + String(d.data).trim().slice(0, 400));
  if (d.action === 'exit') { helper = null; listening = false; holaDicho = false; stopOcr(); setStatus('El ayudante se ha cerrado. Pulsa «Activar» para reiniciarlo.', 'bad'); render(); return; }
  if (d.action !== 'stdOut' && d.action !== 'stdErr') return;
  hbuf += d.data; const lines = hbuf.split(/\r?\n/); hbuf = lines.pop();
  lines.forEach(l => helperLine(l.trim()));
}
function helperLine(l) {
  if (!l) return;
  if (l.startsWith('LEVEL ')) { const n = +l.split(' ')[1]; if (n > dbgLvl) dbgLvl = n; } else dbg('← ' + l.slice(0, 200));
  const [t, a, b, c] = l.split(' ');
  if (t === 'READY') { clearTimeout(bootT); if (NL_OS_() === 'Windows') { send('DEVICES'); holoCfg(); holoMCfg(); startOcr(); sendShips(); logWatch(); sendDest(); sendMin(); if (ST.motor !== 'windows') send('VOSK ' + VOSK_URL); startListen(); } else setStatus('Linux: las teclas funcionan con xdotool. El reconocimiento de voz aún no está disponible en Linux; lanza las órdenes desde la lista.', 'warn'); }
  else if (t === 'LISTENING') { clearTimeout(bootT); listening = true; maxLvl = 0; setStatus('Escuchando (' + a + ', ' + (b || '?') + ' frases). Prueba a decir «luces». Mira la barra del micrófono: debe moverse al hablar.', 'ok'); if (!holaDicho) { holaDicho = true; say('hola'); } render(); lvlWatch(); }
  else if (t === 'LEVEL') level(+a);
  else if (t === 'INFO' || t === 'NOMIN') { const d64 = x => { try { return new TextDecoder().decode(Uint8Array.from(atob(x || ''), ch => ch.charCodeAt(0))); } catch (e) { return ''; } }; if (t === 'INFO') { const m = MIN.min.find(x => x.n === d64(a)); logE({f: m ? m.frase : d64(a), conf: 1, st: 'info', m}); minSel = d64(a); renderMin(); } else diag('No sé qué mineral es «' + d64(a) + '». Di por ejemplo «qué señal da el stileron».'); }
  else if (t === 'CURSOR') { if (calWait) calWait([+a, +b]); }
  else if (t === 'CLICK' && recApp) { ST.clics = Object.assign({}, ST.clics, {[recApp]: [+b, +c]}); }
  else if (t === 'CLICKSDONE' && recApp) { const n = APPS[recApp]; recApp = null; save(); say('aprendido'); setStatus('Aprendido: ' + n + '. Ya puedes pedírmelo por voz.', 'ok'); holo(['Aprendido', n], 4); render(); if (listening) startListen(); }
  else if (t === 'CLICKSFAIL' && recApp) { recApp = null; setStatus('No vi el clic dentro de Star Citizen. Vuelve a probar.', 'bad'); render(); }
  else if (t === 'CLICK') { const k = RPTS[+a - 1]; if (k && recPts) { recPts[k[0]] = [+b, +c]; setStatus('Clic ' + a + ' de 3 guardado: ' + k[1] + '.' + (+a < 3 ? ' Ahora ' + RPTS[+a][1] + '.' : ''), 'ok'); } }
  else if (t === 'CLICKSDONE') { ST.ruta = Object.assign({}, ST.ruta, recPts); recPts = null; save(); say('rutaok'); setStatus('Ruta aprendida. Ya puedes decir «créame una ruta hasta Pyro».', 'ok'); render(); if (listening) startListen(); }
  else if (t === 'CLICKSFAIL') { recPts = null; setStatus('No vi los 3 clics dentro de Star Citizen. Vuelve a pulsar «Enseñar la ruta».', 'bad'); render(); }
  else if (t === 'ROUTE' || t === 'NODEST') { const d64 = x => { try { return new TextDecoder().decode(Uint8Array.from(atob(x || ''), ch => ch.charCodeAt(0))); } catch (e) { return ''; } }; if (t === 'ROUTE') { dbg('Ruta a ' + d64(a)); logE({f: 'Ruta a ' + d64(a), conf: 1, st: 'ok', id: 'ruta'}); } else diag('No he reconocido el destino en «' + d64(a) + '». Di por ejemplo «créame una ruta hasta Levski».'); }
  else if (t === 'VOSK') {
    if (a === 'OK') { voskOk = true; dbg('Reconocimiento mejorado (Vosk) listo'); startListen(); }
    else if (a === 'DL') setStatus('Descargando el reconocimiento de voz mejorado (unos 55 MB, solo la primera vez)… Mientras tanto escucha el de Windows.', 'note');
    else if (a === 'FAIL') { voskOk = false; diag('No se pudo preparar el reconocimiento mejorado: ' + l.slice(10) + '. Sigo con el de Windows (menos preciso).'); }
  }
  else if (t === 'SIGQ') { const d64 = x => { try { return new TextDecoder().decode(Uint8Array.from(atob(x || ''), ch => ch.charCodeAt(0))); } catch (e) { return ''; } }; sigAsk(l.split(' ').slice(1).map(d64)); }
  else if (t === 'VTXT') { const d64 = x => { try { return new TextDecoder().decode(Uint8Array.from(atob(x || ''), ch => ch.charCodeAt(0))); } catch (e) { return ''; } }; dbg('oído: «' + d64(b) + '»' + (a === '1' ? ' (al momento)' : '') + (l.split(' ')[3] ? ' · gramática: «' + d64(l.split(' ')[3]) + '»' : '')); }
  else if (t === 'LOGMISSING') diag('No encuentro el Game.log del juego (' + l.slice(11) + '). Si Star Citizen está en otra carpeta, pulsa «Elegir carpeta del juego» en «Tus controles»: sin él no sé cuándo subes a una nave.');
  else if (t === 'EVENT') { let txt = ''; try { txt = new TextDecoder().decode(Uint8Array.from(atob(a || ''), ch => ch.charCodeAt(0))); } catch (e) {} if (txt) gameEvent(txt); }
  else if (t === 'SHIP') { const sh = shipName(a); GS.nave = sh; logE({f: 'Subes a ' + sh, conf: 1, st: 'nave'}); if (jsSound && ST.saludo && !paused) playShip(a); }
  else if (t === 'GLOG') { try { glog(new TextDecoder().decode(Uint8Array.from(atob(a), c => c.charCodeAt(0)))); } catch (e) { dbg('GLOG: ' + e.message); } }
  else if (t === 'SHIPN') subeNave(new TextDecoder().decode(Uint8Array.from(atob(a), c => c.charCodeAt(0))));
  else if (t === 'DEVICES') {
    try { MICS = new TextDecoder().decode(Uint8Array.from(atob(a || ''), c => c.charCodeAt(0))).split('\n').filter(Boolean).map(x => { const [id, ...n] = x.split('\t'); return {id: +id, name: n.join('\t')}; }); } catch (e) { MICS = []; }
    render();
  }
  else if (t === 'SIGNAL') { const M = {TooNoisy: 'hay demasiado ruido de fondo', NoSignal: 'no llega sonido del micrófono', TooLoud: 'el micrófono satura: baja su volumen', TooSoft: 'te oigo muy bajo: sube el volumen del micrófono o acércate', TooFast: 'hablas muy rápido', TooSlow: 'hablas muy despacio'}; if (M[a]) diag('Aviso de Windows: ' + M[a] + '.'); }
  else if (t === 'REJECTED') rejected(+a, +b);
  else if (t === 'FREE') { let txt = ''; try { txt = new TextDecoder().decode(Uint8Array.from(atob(b || ''), ch => ch.charCodeAt(0))); } catch (e) {} if (txt.trim()) logE({f: txt.trim().toLowerCase(), conf: +a, st: /\bcopiloto\b/i.test(txt) ? 'rechazada' : 'libre'}); }
  else if (t === 'ADDRESSED') { if (jsSound) say('noentiendo'); }
  else if (t === 'NODICT') { dbg('Sin dictado: ' + l.slice(7)); diag('El filtro de charla no está disponible en tu Windows (falta el dictado en español). Sube la «Seguridad al reconocer» o activa la palabra «copiloto».'); }
  else if (t === 'NORECOG') setStatus(a === 'linux' ? 'Linux: sin reconocimiento de voz por ahora.' : 'Windows no tiene instalado el reconocimiento de voz en español. Ve a Configuración → Hora e idioma → Idioma y región → Español (España) → Opciones → instala «Reconocimiento de voz». Tienes: ' + a, 'bad');
  else if (t === 'HEARD') { const res = l.split(' ')[3], num = +(l.split(' ')[4] || 0); if (res !== undefined) heardHelper(PHR[+b], +a, res, num); else heard(PHR[+b], +a); }
  else if (t === 'NOSOUND') { if (!jsSound) dbg('El ayudante no puede reproducir la voz (' + a + '); la reproduce la ventana.'); jsSound = true; }
  else if (t === 'SENT') {
    const [name, el, me, r] = l.split(' ').slice(1);
    const sc = /starcitizen/i.test(name || '');
    if (r && r.startsWith('fail')) diag('Windows ha bloqueado la pulsación (error ' + r.slice(5) + '). Abre ProteoDPS con clic derecho → «Ejecutar como administrador» y vuelve a probar.');
    else if (!sc) { dbg('⚠ La tecla fue a «' + name + '», no a Star Citizen'); const e = ST.log[0]; if (e && e.st === 'ok' && Date.now() - e.t < 5000) { e.st = 'fuera'; save(); renderLog(); } if (!probando) diag('La última orden se pulsó en la ventana «' + name + '», no en Star Citizen. Las teclas van siempre a la ventana activa: haz clic dentro del juego antes de hablar.'); }
    else if (el === '1' && me !== '1') diag('Star Citizen se ejecuta como administrador y ProteoDPS no: Windows ignora así las teclas sin avisar. Cierra ProteoDPS y ábrelo con clic derecho → «Ejecutar como administrador».');
    else { dbg('✔ tecla enviada a Star Citizen' + (el === '-1' && me !== '1' ? ' (si no reacciona, abre ProteoDPS como administrador)' : '')); if (el === '-1' && me !== '1' && probando === 0) diag('Tecla enviada a Star Citizen. Si el juego no ha reaccionado, casi seguro que es porque el juego o el RSI Launcher van como administrador: abre ProteoDPS con clic derecho → «Ejecutar como administrador».'); }
  }
  else if (t === 'FG') dbg('Ventana activa: ' + a + ' (administrador: ' + ({'1': 'sí', '0': 'no', '-1': '¿?'}[l.split(' ')[2]] || '?') + '; ProteoDPS: ' + (l.split(' ')[3] === '1' ? 'sí' : 'no') + ')');
  else if (t === 'ERR') setStatus(l.slice(4) === 'NOXDOTOOL' ? 'Falta xdotool. Instálalo (sudo apt install xdotool) para que el copiloto pueda pulsar teclas.' : 'Error del ayudante: ' + l.slice(4), 'bad');
}
/* Probar una orden desde la lista: cuenta atrás para que dé tiempo a volver al juego */
let probando = 0;
function probar(id) {
  const c = cmdById(id); if (!c) return;
  if (!helper) { run(id, null); return; }
  clearInterval(probando); let n = 5;
  setStatus('Probando «' + c.f[0] + '»: vuelve a Star Citizen; pulso en ' + n + '…', 'note');
  probando = setInterval(() => {
    n--;
    if (n > 0) { setStatus('Probando «' + c.f[0] + '»: vuelve a Star Citizen; pulso en ' + n + '…', 'note'); return; }
    clearInterval(probando); probando = 0;
    run(id, null);
    setStatus('Pulsada «' + c.f[0] + '» (' + bonito(keyOf(c).k) + '). Si el juego no ha reaccionado, mira el «Registro técnico».', 'note');
  }, 1000);
}
const META = {'eso no': 'undo', 'deshaz eso': 'undo', 'deja de escuchar': 'pause', 'silencio copiloto': 'pause', 'copiloto escucha': 'resume', 'vuelve copiloto': 'resume'};
let bootT = 0, maxLvl = 0, lvlT = 0;
function level(n) {
  const el = $c('#copLvl'); if (el) el.style.width = Math.min(100, n) + '%';
  if (n > maxLvl) maxLvl = n;
}
let lvlI = 0;
function lvlWatch() {
  clearInterval(lvlI); let ticks = 0;
  lvlI = setInterval(() => {
    if (!listening) { clearInterval(lvlI); return; }
    dbg('nivel del micrófono (máx. 5 s): ' + dbgLvl); dbgLvl = 0; ticks++;
    if (ticks === 3 && maxLvl < 3) diag('No llega sonido del micrófono. Revisa: 1) Configuración → Privacidad y seguridad → Micrófono → activa «Permitir que las aplicaciones de escritorio accedan al micrófono». 2) Elige arriba otro micrófono. 3) Que no esté silenciado.');
  }, 5000);
}
function diag(t) { const d = $c('#copDiag'); if (d) { d.textContent = t; d.hidden = false; } }
function rejected(conf, n) {
  const p = PHR[n];
  if (!p) return;
  ST.log.unshift({t: Date.now(), f: p.f, id: p.id, conf: +conf.toFixed(2), st: 'rechazada'});
  ST.log = ST.log.slice(0, 60); save(); renderLog();
}
function logE(e) { ST.log.unshift(Object.assign({t: Date.now()}, e, {conf: +(+e.conf).toFixed(2)})); ST.log = ST.log.slice(0, 60); save(); renderLog(); holoFor(e); }
/* Holograma encima del juego: lo dibuja el ayudante en una ventana transparente que no roba el foco */
const b64u = t => btoa(String.fromCharCode(...new TextEncoder().encode(t)));
function holo(lines, secs = 6) { if (!ST.holo || !helper || NL_OS_() !== 'Windows') return; send('HOLO ' + secs + ' ' + b64u(lines.filter(Boolean).map(x => String(x).replace(/\n/g, ' ').slice(0, 70)).join('\n'))); }
function holoCfg() { if (helper && NL_OS_() === 'Windows') send('HOLOCFG ' + (ST.holoPos || 'tr') + ' ' + (+ST.holoTam || 1)); }
const cap = t => t ? t[0].toUpperCase() + t.slice(1) : '';
function holoFor(e) {
  const c = e.id && cmdById(e.id);
  if (e.st === 'ok') holo([cap(c ? c.f[0] : e.f), '«' + e.f + '»', c && c.r]);
  else if (e.st === 'charla') holo(['«' + e.f + '»', e.r], 5);
  else if (e.st === 'nave') holo([e.f.replace(/^Subes a /, 'Bienvenido a la '), GAMEVER], 6);
  else if (e.st === 'rechazada') holo(['No te he entendido', '«' + e.f + '»'], 4);
  else if (e.st === 'sintecla') holo(['Sin tecla en el juego', '«' + e.f + '»', 'Copiloto › Asignar teclas que faltan'], 6);
  else if (e.st === 'fuera') holo(['El juego no estaba delante', '«' + e.f + '»'], 4);
  else if (e.st === 'info' && e.m) { const sig = e.m.voz.filter(x => x !== 4000).length ? e.m.voz.filter(x => x !== 4000) : e.m.voz; holo([e.m.n + ' · ' + sig.join(' / ') + ' por roca', ...sig.slice(0, 2).map(v => '2 → ' + 2 * v + '   3 → ' + 3 * v + '   4 → ' + 4 * v + '   5 → ' + 5 * v)], 10); }
}
/* Tabla para el ayudante: con ella decide y actúa solo, aunque esta ventana esté en segundo plano */
let VOZDIR = '';
const sndPath = text => { const f = text && (VOZ[text] || ''); return f && VOZDIR ? VOZDIR + SEP() + f : ''; };
/* Ruta en el mapa estelar: abre el mapa, pulsa en la búsqueda, escribe el destino, elige el primer resultado y fija la ruta.
   Las posiciones de la pantalla las calibra el jugador una vez (dependen de su resolución). */
const RPTS = [['busca', 'la caja de búsqueda del mapa'], ['resultado', 'el primer resultado de la búsqueda'], ['fijar', 'el botón «Fijar ruta»']];
function routeSteps() {
  const R = ST.ruta || {};
  if (!RPTS.every(([k]) => Array.isArray(R[k]))) return '';
  const {k} = keyOf({a: 'v_starmap'}); if (!k || !validKey(k)) return '';
  const clic = ([x, y]) => `mv:${x}:${y} w:120 md:1 w:70 mu:1`;
  return [steps(k, 'tap'), 'w:' + (+R.espera || 2000), clic(R.busca), 'w:400', '{DEST}', 'w:1300', clic(R.resultado), 'w:1300', clic(R.fijar)].join(' ');
}
function sendMin() {
  if (!helper || !MIN.min.length || !VOZDIR) return;
  const rows = MIN.min.map(m => m.n + '\t' + [...(m.a || []), ...(m.v || [])].join('|') + '\t' + VOZDIR + SEP() + 'mineria' + SEP() + m.clip);
  send('MIN ' + btoa(String.fromCharCode(...new TextEncoder().encode(rows.join('\n')))));
}
function sendDest() { if (helper && DEST.length) send('DEST ' + btoa(String.fromCharCode(...new TextEncoder().encode(DEST.map(d => d.n + '\t' + [...(d.a || []), ...(d.v || [])].join('|')).join('\n'))))); }
/* ---------- Firmas de minería: número del escáner → roca y mineral (datos del juego, mineria.json) ---------- */
const NUMES = {cero: 0, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veintiun: 21, veintiuno: 21, veintiuna: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90, cien: 100, ciento: 100, doscientos: 200, doscientas: 200, trescientos: 300, trescientas: 300, cuatrocientos: 400, cuatrocientas: 400, quinientos: 500, quinientas: 500, seiscientos: 600, seiscientas: 600, setecientos: 700, setecientas: 700, ochocientos: 800, ochocientas: 800, novecientos: 900, novecientas: 900};
/* «tres mil ciento ochenta y cinco» → 3185; también cifras («3185», «3.185»). Devuelve todos los números dichos */
function numsEs(t) {
  const out = []; let tot = 0, cur = 0, any = false;
  const end = () => { if (any) out.push(tot + cur); tot = 0; cur = 0; any = false; };
  for (const w of normTxt(t).replace(/(\d)[.,\s](?=\d{3}\b)/g, '$1').split(/[^a-z0-9]+/).filter(Boolean)) {
    if (/^\d+$/.test(w)) { end(); out.push(+w); }
    else if (w === 'mil') { tot += (cur || 1) * 1000; cur = 0; any = true; }
    else if (w in NUMES) { cur += NUMES[w]; any = true; }
    else if (w === 'y' && any) continue;
    else end();
  }
  end(); return out;
}
let SIGT = null;
function sigTable() {
  if (SIGT) return SIGT;
  SIGT = {};
  const add = (s, k, v) => { const o = SIGT[s] = SIGT[s] || {main: new Set(), also: new Set(), rocks: new Set()}; o[k].add(v); };
  for (const m of MIN.min) { for (const r of m.rocas || []) { add(r.s, 'main', m.n); add(r.s, 'rocks', r.r); } for (const r of m.otras || []) { add(r.s, 'also', m.n); add(r.s, 'rocks', r.r); } }
  for (const [s, o] of Object.entries(SIGT)) {
    const ast = [...o.rocks].map(r => (/Asteroid \((\w)-Type\)/.exec(r) || [])[1]).filter(Boolean);
    const main = [...o.main], also = [...o.also].filter(x => !o.main.has(x));
    const corta = L => L.length > 3 ? L.slice(0, 3).join(', ') + '…' : L.join(' / ');
    const nr = [...o.rocks].filter(r => / Deposit$/.test(r)).length, gem = main.length > 3 && !nr && !ast.length;
    if (gem) { o.name = 'Gemas (ROC o a mano)'; o.extra = corta(main); }
    else if (nr > 2) { o.name = 'Depósito mixto' + (ast.length ? ' / asteroide tipo ' + [...new Set(ast)].join('/') : ''); o.extra = corta([...main, ...also]); }
    else if (ast.length && !main.some(n => [...o.rocks].some(r => r.startsWith(n)))) { o.name = 'Asteroide tipo ' + [...new Set(ast)].join('/'); o.extra = corta([...main, ...also]); }
    else if (main.length) { o.name = corta(main); o.extra = corta(also); }
    else { o.name = corta([...o.rocks].map(r => r.replace(/ Deposit$/, '').replace(/ \(.*\)$/, ''))); o.extra = corta(also); }
    o.clip = main.length === 1 ? (MIN.min.find(m => m.n === main[0]) || {}).clip : '';
  }
  return SIGT;
}
/* Un grupo de k rocas iguales suma k veces su firma: 6370 = 2 × Stileron (3185) */
function sigLookup(N) {
  const T = sigTable(), R = [];
  if (!(N >= 1000)) return R;
  for (const s of Object.keys(T).map(Number)) if (N % s === 0 && N / s >= 1 && N / s <= 20) R.push(Object.assign({k: N / s, s}, T[s]));
  return R.sort((a, b) => a.k - b.k || a.s - b.s);
}
const sigTxt = (N, r) => N + ' · ' + (r.k > 1 ? r.k + ' × ' : '') + r.name + (r.k > 1 ? ' (' + r.s + ')' : '');
function sigLines(N) {
  const R = sigLookup(N); if (!R.length) return [];
  const L = [sigTxt(N, R[0])];
  if (R[0].extra && R.length === 1) L.push('también puede llevar: ' + R[0].extra);
  R.slice(1, 3).forEach(r => L.push('  o ' + (r.k > 1 ? r.k + ' × ' : '') + r.name + ' (' + r.s + ')'));
  return L;
}
function holoM(lines, secs = 8) { if (!ST.holo || !helper || NL_OS_() !== 'Windows' || !lines.length) return; send('HOLOM ' + secs + ' ' + b64u(lines.filter(Boolean).map(x => String(x).replace(/\n/g, ' ').slice(0, 70)).join('\n'))); }
function holoMCfg() { if (helper && NL_OS_() === 'Windows') send('HOLOMCFG ' + (ST.minPos || 'bl') + ' ' + (+ST.holoTam || 1)); }
function sigClip(N) { const r = sigLookup(N)[0], p = r && r.clip && VOZDIR ? VOZDIR + SEP() + 'mineria' + SEP() + r.clip : ''; if (p && !paused) send('PLAY ' + p); }
/* Pregunta por voz: «señal tres mil doscientos» */
function sigAsk(texts) {
  let N = 0;
  for (const t of texts) { const n = numsEs(t).find(x => x >= 1000); if (n) { N = n; break; } }
  if (!N) { diag('No he oído el número de la firma. Di por ejemplo «señal tres mil doscientos».'); say('nosig'); return; }
  const L = sigLines(N);
  if (!L.length) { holoM([N + ' · firma desconocida'], 5); logE({f: N + ' · firma desconocida', conf: 1, st: 'rechazada', id: 'firma'}); say('nosig'); return; }
  holoM(L); logE({f: L[0], conf: 1, st: 'info', id: 'firma'}); sigClip(N);
  minQ = String(N); minSel = ''; const q = $c('#copMinQ'); if (q) q.value = minQ; renderMin();
}
/* Lector de pantalla (OCR de Windows, como una captura de OBS; no toca el juego ni su memoria) */
let ocr = null, ocrBuf = '', ocrSeen = {};
async function startOcr() {
  if (ocr || !ST.ocr || !NL() || NL_OS_() !== 'Windows') return;
  const tmp = (await Neutralino.os.getPath('temp')).replace(/[\\/]+$/, ''), path = tmp + SEP() + 'proteodps-ocr.ps1';
  await Neutralino.filesystem.writeFile(path, '\uFEFF' + await (await fetch('copiloto/ocr-windows.ps1')).text());
  const Z = Object.assign({x: 20, y: 12, w: 60, h: 70}, ST.ocrZona), f = v => (Math.max(0, Math.min(100, +v || 0)) / 100).toFixed(3);
  ocr = await Neutralino.os.spawnProcess(`powershell.exe -NoLogo -NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File "${path}" -X ${f(Z.x)} -Y ${f(Z.y)} -W ${f(Z.w)} -H ${f(Z.h)} -Ms 700`);
  dbg('Lector de firmas iniciado (proceso ' + ocr.pid + ')');
}
function stopOcr() { if (ocr) { try { Neutralino.os.updateSpawnedProcess(ocr.id, 'exit'); } catch (e) {} ocr = null; } }
function onOcr(d) {
  if (d.action === 'exit') { ocr = null; dbg('El lector de firmas terminó'); return; }
  if (d.action === 'stdErr') { dbg('⚠ OCR ' + String(d.data).trim().slice(0, 300)); return; }
  if (d.action !== 'stdOut') return;
  ocrBuf += d.data; const lines = ocrBuf.split(/\r?\n/); ocrBuf = lines.pop();
  for (const l of lines.map(x => x.trim()).filter(Boolean)) {
    if (l === 'OCRREADY') dbg('Lector de firmas listo');
    else if (l.startsWith('OCRERR')) { dbg('OCR: ' + l.slice(7)); diag('Lector de firmas: ' + l.slice(7)); }
    else if (l.startsWith('OCR ')) ocrNums(l.slice(4).split(/\s+/).map(Number));
  }
}
function ocrNums(nums) {
  const now = Date.now(), L = [];
  for (const N of [...new Set(nums)]) {
    const R = sigLookup(N); if (!R.length) continue;
    const fresh = !ocrSeen[N] || now - ocrSeen[N] > 20000; ocrSeen[N] = now;
    L.push({N, R, fresh});
  }
  if (!L.length || !L.some(x => x.fresh)) return;
  const lines = L.slice(0, 4).map(({N, R}) => sigTxt(N, R[0]) + (R[1] ? '  · o ' + (R[1].k > 1 ? R[1].k + '×' : '') + R[1].name : ''));
  if (L.length === 1 && L[0].R.length === 1 && L[0].R[0].extra) lines.push('también puede llevar: ' + L[0].R[0].extra);
  holoM(lines, 8);
  const f = L.find(x => x.fresh); logE({f: lines[0], conf: 1, st: 'info', id: 'firma'});
  if (ST.ocrVoz) sigClip(f.N);
}
let recPts = null, recApp = null;
/* Apps del mobiGlas: el juego no tiene tecla para cada una, así que abro el mobiGlas y hago clic donde me enseñaste */
const APPS = {contratos: 'Contratos', naves: 'Naves (gestión y equipamiento)', personal: 'Equipamiento personal', diario: 'Diario', comercio: 'Comercio', finanzas: 'Cartera', contactos: 'Contactos', inicio: 'Inicio del mobiGlas'};
function ensenarClic(id) {
  if (!helper) { setStatus('Activa el copiloto primero.', 'warn'); return; }
  recApp = id; recPts = null; send('RECCLICKS 1');
  setStatus('Ve al juego, abre el mobiGlas y haz clic en «' + APPS[id] + '». Lo grabo.', 'note'); render();
}
function clicSteps(c) {
  const p = (ST.clics || {})[c.clic], {k} = keyOf({a: c.pre || 'mobiglas'});
  if (!p || !k || !validKey(k)) return '';
  return steps(k, 'tap') + ' w:' + (+ST.mobiEspera || 1600) + ` mv:${p[0]}:${p[1]} w:120 md:1 w:70 mu:1`;
}
function ensenarRuta() {
  if (!helper) { setStatus('Activa el copiloto primero.', 'warn'); return; }
  recPts = {}; send('RECCLICKS 3');
  setStatus('Ve al juego, abre el mapa estelar y haz una ruta a mano: 1) clic en la caja de búsqueda, escribe un destino; 2) clic en el primer resultado; 3) clic en «Fijar ruta». Grabo esos 3 clics.', 'note');
}
async function calibrar(key, btn) {
  if (!helper) { setStatus('Activa el copiloto para calibrar.', 'warn'); return; }
  const lab = RPTS.find(x => x[0] === key)[1];
  for (let n = 5; n > 0; n--) { setStatus('Abre el mapa estelar en el juego y deja el ratón sobre ' + lab + '. Guardo la posición en ' + n + '…', 'note'); await new Promise(r => setTimeout(r, 1000)); }
  const pos = await new Promise(res => { calWait = res; send('CURSOR'); setTimeout(() => res(null), 3000); });
  calWait = null;
  if (!pos) { setStatus('No pude leer la posición del ratón.', 'bad'); return; }
  ST.ruta = Object.assign({}, ST.ruta, {[key]: pos}); save();
  setStatus('Guardado: ' + lab + ' en ' + pos.join(', ') + '.', 'ok'); render(); if (listening) startListen();
}
function stepsOf(c, depth = 0) {
  if (!c || depth > 4) return '';
  if (c.dest) return routeSteps();
  if (c.info) return 'w:1';
  if (c.set) return '';
  if (c.clic) return clicSteps(c);
  if (c.resumen) return 'w:1';
  if (c.s) return c.s.map(id => stepsOf(cmdById(id), depth + 1)).filter(Boolean).join(' w:600 ');
  const {k} = keyOf(c); return k && validKey(k) ? steps(k, howOf(c), c.ms) : '';
}
/* Órdenes con número: «rep» la repite n veces (2 puntos de energía); «sel» elige antes la pantalla n */
function numOf(c) {
  if (!c) return '';
  if (c.n === 'rep') return 'rep';
  if (c.set) { // "pon las armas a 4": baja del todo y sube N
    const dn = keyOf({a: c.set}).k, up = keyOf(c).k; if (!dn || !up || !validKey(dn) || !validKey(up)) return '';
    const base = c.setRep ? Array(c.setRep).fill(steps(dn, 'tap')).join(' w:90 ') : steps(dn, howOf({a: c.set}));
    return 'sel:' + Array.from({length: 10}, (_, i) => base + ' w:300 ' + Array(i + 1).fill(steps(up, 'tap')).join(' w:120 ')).join('|');
  }
  if (c.dest) return 'dest';
  if (c.info) return c.info;
  if (c.sel) return 'sel:' + Array.from({length: 10}, (_, i) => { const a = c.sel.replace('{n}', i + 1); const k = keyOf({a}).k; return k && validKey(k) ? steps(k, 'tap') : ''; }).join('|');
  return '';
}
/* Bienvenida al subir a una nave: el ayudante lee Game.log y pone el saludo de esa nave */
function shipName(cls) {
  const S = (typeof D !== 'undefined' && D && D.s) || [];
  const c = String(cls || '').replace(/_\d+$/, '');
  const m = S.find(x => x.id.toLowerCase() === c.toLowerCase()) || S.filter(x => c.toLowerCase().startsWith(x.id.toLowerCase() + '_')).sort((a, b) => b.id.length - a.id.length)[0];
  return m ? m.n : c.replace(/_/g, ' ');
}
function sendShips() {
  if (!helper || !VOZDIR) return;
  const rows = ST.saludo ? Object.entries(NAVES).map(([id, f]) => id + '\t' + VOZDIR + SEP() + 'naves' + SEP() + f) : [];
  rows.push('*\t' + (ST.saludo ? sndPath(CAT.respuestas.bordo) : ''));
  send('SHIPS ' + btoa(String.fromCharCode(...new TextEncoder().encode(rows.join('\n')))));
}
function logWatch() { if (helper && GAMEDIR && NL_OS_() === 'Windows') send('LOGWATCH ' + GAMEDIR + SEP() + 'Game.log'); }
/* 3.1: el ayudante avisa con el nombre del canal de la nave («Drake Marauder») y aquí se busca qué nave es */
const normNave = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/\bmk\s*(i{1,3}|iv|v)\b/g, (_, r) => 'mk' + ({i: 1, ii: 2, iii: 3, iv: 4, v: 5})[r]).replace(/\bmk\s+(\d)/g, 'mk$1')
  .replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
function naveDeCanal(nombre) {
  const S = (typeof D !== 'undefined' && D && D.s) || [], q = normNave(nombre);
  let mejor = null, pm = 0;
  for (const s of S) {
    const t = normNave(s.n), comun = q.filter(x => t.includes(x)).length;
    const p = comun / (new Set([...q, ...t]).size) + (comun === q.length ? 0.25 : 0);
    if (p > pm) { pm = p; mejor = s; }
  }
  return pm >= 0.55 ? mejor : null;
}
function subeNave(nombre) {
  const s = naveDeCanal(nombre);
  if (!s) { dbg('Canal «' + nombre + '»: no es una nave que conozca, no saludo'); return; }
  GS.nave = s.n; sesNave(s.n); logE({f: 'Subes a ' + s.n, conf: 1, st: 'nave'});
  if (ST.saludo && !paused) {
    if (jsSound) playShip(s.id);
    else {
      const c = s.id.toLowerCase(), id = Object.keys(NAVES).filter(k => c === k.toLowerCase() || c.startsWith(k.toLowerCase() + '_')).sort((a, b) => b.length - a.length)[0];
      const f = id && VOZDIR ? VOZDIR + SEP() + 'naves' + SEP() + NAVES[id] : sndPath(CAT.respuestas.bordo);
      if (f) send('PLAY ' + f);
    }
  }
  holoNave(s);
}
// Holograma 3D de la nave abajo a la izquierda, encima del juego: aquí se pintan los fotogramas y el ayudante los enseña
const HN = {};
async function holoNave(s, secs = 12) {
  if (!ST.holo || !ST.holoNave || !helper || NL_OS_() !== 'Windows' || !window.Holo3D) return;
  try {
    if (!HN[s.id]) {
      const url = await Holo3D.modelo(s.id);
      if (!url) { dbg('Aún no hay modelo 3D de ' + s.n); return; }
      const k = Math.max(0.6, Math.min(2, +ST.holoTam || 1));
      const f = await Holo3D.fotogramas(url, {color: '#00e1ff', n: 36, w: Math.round(260 * k), h: Math.round(165 * k), cols: 6});
      const png = await new Promise(r => f.hoja.toBlob(r, 'image/png'));
      const tmp = (await Neutralino.os.getPath('temp')).replace(/[\\/]+$/, ''), path = tmp + SEP() + 'proteodps-nave-' + s.id + '.png';
      await Neutralino.filesystem.writeBinaryFile(path, await png.arrayBuffer());
      HN[s.id] = [path, f.n, f.w, f.h, f.cols].join('\n');
    }
    send('HOLONAVE ' + secs + ' ' + b64u(HN[s.id] + '\n' + s.n + '\n1'));
  } catch (e) { dbg('Holograma 3D de la nave: ' + (e.message || e)); }
}
async function playShip(cls) {
  const c = String(cls).replace(/_\d+$/, ''), id = Object.keys(NAVES).filter(k => c.toLowerCase() === k.toLowerCase() || c.toLowerCase().startsWith(k.toLowerCase() + '_')).sort((a, b) => b.length - a.length)[0];
  if (!id) { play(CAT.respuestas.bordo); return; }
  try { const b = await AC.decodeAudioData(await (await fetch('copiloto/voz/naves/' + NAVES[id])).arrayBuffer()); const s = AC.createBufferSource(); s.buffer = b; s.connect(AC.destination); s.start(); } catch (e) {}
}
/* Tarjeta de minería: busca un mineral y enseña sus señales, rocas y dónde sale */
let minQ = '', minSel = '';
const normTxt = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
function renderMin() {
  const el = $c('#copMin'); if (!el) return;
  const q = normTxt(minQ);
  const NQ = /^\d{4,6}$/.test(q.trim()) ? +q.trim() : 0;
  if (NQ) { const R = sigLookup(NQ); el.innerHTML = R.length ? `<div class="tbl" style="margin-top:8px">${R.slice(0, 5).map(r => `<div><span>${r.k > 1 ? r.k + ' rocas de ' + r.s : 'Una roca'}</span><span><b>${esc(r.name)}</b>${r.extra ? '<br><span class="note">puede llevar: ' + esc(r.extra) + '</span>' : ''}</span></div>`).join('')}</div>` : '<p class="note">Ninguna roca da esa firma (ni sumando hasta 20 rocas iguales).</p>'; return; }
  const L = MIN.min.filter(m => minSel ? m.n === minSel : q && (normTxt(m.n).includes(q) || (m.a || []).some(a => normTxt(a).includes(q))));
  if (!L.length) { el.innerHTML = q ? '<p class="note">No encuentro ese mineral.</p>' : ''; return; }
  el.innerHTML = L.slice(0, 4).map(m => {
    const sig = m.voz.filter(x => x !== 4000).length ? m.voz.filter(x => x !== 4000) : m.voz;
    return `<div style="margin-top:10px"><b>${esc(m.n)}</b>${m.a && m.a[0] ? ' <span class="note">(' + esc(m.a[0]) + ')</span>' : ''}
      <div class="tbl" style="margin-top:6px">${sig.map(s => `<div><span>Señal por roca</span><span><b>${s}</b></span></div><div><span>Grupos de 2 · 3 · 4 · 5 rocas</span><span>${[2, 3, 4, 5].map(k => k * s).join(' · ')}</span></div>`).join('')}
      ${m.rocas.filter((r, i, A) => A.findIndex(x => x.r === r.r && x.s === r.s && x.min === r.min && x.max === r.max) === i).slice(0, 6).map(r => `<div><span>${esc(r.r)}</span><span>${r.s} · ${r.min}–${r.max} % · prob. ${Math.round(r.p * 100)} %</span></div>`).join('')}</div>
      ${m.otras && m.otras.length ? `<p class="note">También sale en: ${m.otras.slice(0, 12).map(o => esc(o.r) + ' (' + o.s + ')').join(', ')}</p>` : ''}
      ${m.donde && m.donde.length ? `<p class="note">Dónde: ${m.donde.slice(0, 25).map(esc).join(', ')}${m.donde.length > 25 ? '…' : ''}</p>` : ''}</div>`;
  }).join('');
}
function table() {
  const MR = {pause: 'callo', resume: 'escucho', undo: 'deshecho'};
  const rows = PHR.map(p => {
    if (p.meta) return ['meta', 0, '', sndPath(CAT.respuestas[MR[p.meta]]), p.meta, 0, ''];
    if (p.chat) return ['chat', 0, '', sndPath(CAT.respuestas[p.chat]), '', 0, ''];
    const c = cmdById(p.id);
    if (c && c.dest && !routeSteps()) return ['cmd', 0, 'w:1', sndPath(CAT.respuestas.noruta), '', 0, '']; // sin enseñar: avisa en vez de callar
    if (c && c.clic && !clicSteps(c)) { const {k} = keyOf({a: c.pre || 'mobiglas'}); return ['cmd', 0, k && validKey(k) ? steps(k, 'tap') : 'w:1', sndPath(CAT.respuestas.noclic), '', 0, '']; } // abre el mobiGlas y aprende
    return ['cmd', (c && c.min) || 0, stepsOf(c), sndPath(c && (c.r || CAT.respuestas.hecho)), '', c && !c.s && howOf(c) === 'tap' ? 1 : 0, numOf(c)];
  });
  rows.push(['SND', 'sintecla', sndPath(CAT.respuestas.sintecla)], ['SND', 'noentiendo', sndPath(CAT.respuestas.noentiendo)]);
  const txt = rows.map(r => r.map(x => String(x).replace(/[\t\n]/g, ' ')).join('\t')).join('\n');
  return btoa(String.fromCharCode(...new TextEncoder().encode(txt)));
}
async function writeVoices() {
  const tmp = (await Neutralino.os.getPath('temp')).replace(/[\\/]+$/, '');
  const dir = tmp + SEP() + 'proteodps-voz';
  try { await Neutralino.filesystem.createDirectory(dir); } catch (e) {}
  let n = 0;
  for (const f of [...new Set(Object.values(VOZ))]) {
    if (await exists(dir + SEP() + f)) continue;
    await Neutralino.filesystem.writeBinaryFile(dir + SEP() + f, await (await fetch('copiloto/voz/' + f)).arrayBuffer()); n++;
  }
  try { await Neutralino.filesystem.createDirectory(dir + SEP() + 'naves'); } catch (e) {}
  for (const f of new Set(Object.values(NAVES))) {
    const dst = dir + SEP() + 'naves' + SEP() + f;
    if (await exists(dst)) continue;
    await Neutralino.filesystem.writeBinaryFile(dst, await (await fetch('copiloto/voz/naves/' + f)).arrayBuffer()); n++;
  }
  try { await Neutralino.filesystem.createDirectory(dir + SEP() + 'mineria'); } catch (e) {}
  for (const m of MIN.min) {
    const dst = dir + SEP() + 'mineria' + SEP() + m.clip;
    if (!m.clip || await exists(dst)) continue;
    await Neutralino.filesystem.writeBinaryFile(dst, await (await fetch('copiloto/voz/mineria/' + m.clip)).arrayBuffer()); n++;
  }
  VOZDIR = dir; dbg('Voces en ' + dir + (n ? ' (' + n + ' copiadas)' : ''));
}
let jsSound = false;
function heardHelper(p, conf, res, num) {
  if (!p) return;
  const c = p.id && cmdById(p.id);
  const ST_RES = {run: 'ok', chat: 'charla', nokey: 'sintecla', paused: 'pausa'};
  if (res === 'pause' || res === 'resume') { paused = res === 'pause'; setStatus(paused ? 'En pausa. Di «copiloto escucha» para volver.' : 'Escuchando.', paused ? 'warn' : 'ok'); render(); if (jsSound) say(paused ? 'callo' : 'escucho'); return; }
  if (res === 'undo') { const e = ST.log.find(x => x.st === 'ok'); if (e) e.st = 'mal'; save(); renderLog(); if (jsSound) say('deshecho'); return; }
  if (res === 'noundo' || p.meta) return;
  const need = Math.max(ST.conf, (c && c.min) || 0);
  const st = ST_RES[res] || (need > ST.conf && conf < need ? 'peligrosa' : 'baja');
  logE({f: p.f + (num ? ' (' + num + ')' : ''), id: p.id, conf, st, r: p.chat ? CAT.respuestas[p.chat] : ''});
  if (c && c.clic && !clicSteps(c) && res === 'run') { ensenarClic(c.clic); holo(['Enséñame dónde está', 'Haz clic en «' + APPS[c.clic] + '» en el mobiGlas'], 8); if (jsSound) play(CAT.respuestas.noclic); return; }
  if (c && c.resumen && res === 'run') { resumen(); return; }
  if (c && c.dest && !routeSteps()) { diag('Para crear rutas, primero enséñame tu mapa: en «Rutas en el mapa estelar» pulsa «Enseñar la ruta» y haz una ruta a mano en el juego.'); if (jsSound) play(CAT.respuestas.noruta); return; }
  if (jsSound && (res === 'run' || res === 'chat')) play(p.chat ? CAT.respuestas[p.chat] : c && c.r);
  if (res === 'run') lastRun = {id: p.id, how: c && howOf(c), t: Date.now()};
}
function startListen() {
  PHR = [];
  const seen = new Set();
  const pre = ST.wake ? 'copiloto ' : '';
  allCmds().forEach(c => { if (c.off) return; c.f.forEach(f => { const k = pre + f.toLowerCase().trim(); if (k.trim() && !seen.has(k)) { seen.add(k); PHR.push({f: k, id: c.id}); } }); });
  (CAT.charla || []).forEach(g => g.f.forEach(f => { if (!seen.has(f)) { seen.add(f); PHR.push({f, chat: g.r}); } }));
  Object.keys(META).forEach(f => { if (!seen.has(f)) PHR.push({f, meta: META[f]}); });
  const b64 = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(PHR.map(p => p.f)))));
  if (helper && NL_OS_() === 'Windows') { send('TABLE ' + table()); send('CONF ' + ST.conf); send('PAUSED ' + (paused ? 1 : 0)); }
  const m = MICS.find(x => x.name === ST.mic);
  send('LISTEN es-ES ' + (m ? m.id : -1) + (ST.filtro ? '' : 'n') + ' ' + b64);
}

/* ---------- ejecutar órdenes ---------- */
function heard(p, conf) {
  if (!p) return;
  const c0 = p.id && cmdById(p.id), need = Math.max(ST.conf, (c0 && c0.min) || 0);
  const ok = conf >= need;
  if (p.chat) { if (conf >= ST.conf && !paused) { say(p.chat); logE({f: p.f, conf, st: 'charla'}); } return; }
  if (p.meta) {
    if (!ok) return;
    if (p.meta === 'pause') { paused = true; say('callo'); setStatus('En pausa. Di «copiloto escucha» para volver.', 'warn'); }
    else if (p.meta === 'resume') { paused = false; say('escucho'); setStatus('Escuchando.', 'ok'); }
    else if (p.meta === 'undo' && !paused) undo();
    return;
  }
  const entry = {t: Date.now(), f: p.f, id: p.id, conf: +conf.toFixed(2), st: !ok ? (need > ST.conf ? 'peligrosa' : 'baja') : paused ? 'pausa' : 'ok'};
  ST.log.unshift(entry); ST.log = ST.log.slice(0, 60); save();
  if (ok && !paused) run(p.id, entry);
  renderLog();
}
function run(id, entry, depth = 0) {
  const c = cmdById(id); if (!c || depth > 4) return false;
  if (c.s) { c.s.forEach((x, i) => setTimeout(() => run(x, null, depth + 1), i * 700)); if (!depth) play(c.r); return true; }
  const {k} = keyOf(c);
  if (!k || !validKey(k)) { if (!depth) say('sintecla'); if (entry) entry.st = 'sintecla'; return false; }
  const how = howOf(c);
  send('KEY ' + steps(k, how, c.ms));
  if (!depth) { play(c.r); lastRun = {id, how, t: Date.now()}; }
  return true;
}
function undo() {
  const e = ST.log.find(x => x.st === 'ok');
  if (!lastRun || !e || Date.now() - lastRun.t > 30000) { say('noentiendo'); return; }
  const c = cmdById(lastRun.id);
  if (c && !c.s && lastRun.how === 'tap') send('KEY ' + steps(keyOf(c).k, 'tap'));
  e.st = 'mal'; save(); lastRun = null; say('deshecho'); renderLog();
}

/* ---------- interfaz ---------- */
let statusTxt = '', statusCls = 'note', filtro = '', verTodo = false, editId = null;
function setStatus(t, cls) { statusTxt = t; statusCls = cls; const s = $c('#copSt'); if (s) { s.textContent = t; s.className = cls; } }
function logSim(line) { setStatus('Simulación (en la web no se pulsan teclas): ' + line, 'note'); }
const CSS = `
#v-copiloto .cop-head{display:flex;justify-content:space-between;gap:12px;align-items:flex-start;flex-wrap:wrap}
#v-copiloto .pill{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 10px;border-radius:14px;background:var(--pan2);font-size:13px;color:var(--mut)}
#v-copiloto .pill i{width:8px;height:8px;border-radius:4px;background:var(--mut)}#v-copiloto .pill.on i{background:#7fd6a4;box-shadow:0 0 8px #7fd6a4}
#v-copiloto .cmd{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 12px;padding:10px 0;border-top:1px solid var(--line);align-items:center}
#v-copiloto .cmd b{font-weight:600}#v-copiloto .cmd .k{font:600 13px Oxanium,sans-serif;padding:4px 8px;border:1px solid var(--line);border-radius:8px;white-space:nowrap}
#v-copiloto .cmd .k.no{color:#ffb36b;border-color:#ffb36b66}
#v-copiloto .cmd .f{grid-column:1/-1;font-size:13px;color:var(--mut)}
#v-copiloto .cmd .ed{grid-column:1/-1}
#v-copiloto .src{font-size:11px;color:var(--mut);margin-left:6px}
#v-copiloto .lg{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:8px;align-items:center;padding:8px 0;border-top:1px solid var(--line);font-size:14px}
#v-copiloto .lg small{color:var(--mut)}
#v-copiloto .mic{height:8px;border-radius:4px;background:var(--pan2);overflow:hidden;margin:0 0 12px}#v-copiloto .mic i{display:block;height:100%;width:0;background:linear-gradient(90deg,#7fd6a4,#ffb36b);transition:width .12s}
#v-copiloto .cat{margin:14px 0 2px;font:600 13px Oxanium,sans-serif;color:var(--acc);text-transform:uppercase;letter-spacing:.06em}
#v-copiloto textarea,#v-copiloto input[type=text],#v-copiloto select{width:100%;min-height:40px;border-radius:10px;border:1px solid var(--line);background:var(--pan2);color:var(--ink);padding:8px 10px;font:inherit}
#v-copiloto .tbl{max-height:420px;overflow:auto;font-size:13px}#v-copiloto .tbl div{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;padding:5px 0;border-top:1px solid var(--line)}
@media(min-width:1100px){#v-copiloto.on{display:grid;grid-template-columns:minmax(380px,5fr) minmax(0,7fr);gap:18px;align-items:start}}
`;
/* ---------- Tu sesión, avisos de planos y parches (todo sale de Game.log; nunca de la memoria del juego) ---------- */
const SES_KEY = 'proteo-sesiones';
let SES = null, YO = '', MUERTE_T = 0;
const HIST = () => { try { return JSON.parse(localStorage.getItem(SES_KEY) || '[]'); } catch (e) { return []; } };
const hablar = t => { if (helper && NL_OS_() === 'Windows' && ST.voz && !paused) send('TTS ' + b64u(t)); };
const claseNave = c => { const id = String(c || '').replace(/_\d+$/, ''); const D = window.ProteoApp && window.ProteoApp.D; const s = D && (D.s.find(x => x.id.toLowerCase() === id.toLowerCase()) || D.s.filter(x => id.toLowerCase().startsWith(x.id.toLowerCase() + '_')).sort((a, b) => b.id.length - a.id.length)[0]); return s ? s.n : id.replace(/_/g, ' '); };
function sesNueva() { SES = {ini: Date.now(), muertes: 0, perdidas: [], bajas: [], naves: {}, nave: null, naveT: 0, contratos: [], planos: []}; }
function sesNave(n) {
  if (!SES) sesNueva();
  const now = Date.now();
  if (SES.nave) SES.naves[SES.nave] = (SES.naves[SES.nave] || 0) + (now - SES.naveT);
  SES.nave = n; SES.naveT = now; renderSes();
}
const durTxt = ms => { const m = Math.round(ms / 60000); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; };
function sesResumen(x = SES) {
  if (!x) return null;
  const naves = Object.assign({}, x.naves); if (x.nave) naves[x.nave] = (naves[x.nave] || 0) + (Date.now() - x.naveT);
  const top = Object.entries(naves).sort((a, b) => b[1] - a[1])[0];
  return {dur: (x.fin || Date.now()) - x.ini, bajas: x.bajas.length, perdidas: x.perdidas.length, muertes: x.muertes, contratos: x.contratos.length, top: top ? top[0] : '', topT: top ? top[1] : 0, planos: x.planos.length};
}
function sesTexto(r) {
  const pl = (n, a, b) => n + ' ' + (n === 1 ? a : b);
  const p = ['Resumen de la sesión: ' + durTxt(r.dur).replace('h', 'horas y').replace('min', 'minutos') + ' de juego.'];
  p.push(r.bajas ? 'Derribaste ' + pl(r.bajas, 'nave', 'naves') + '.' : 'No derribaste ninguna nave.');
  if (r.perdidas) p.push('Perdiste ' + pl(r.perdidas, 'nave', 'naves') + '.');
  p.push(r.muertes ? 'Moriste ' + pl(r.muertes, 'vez', 'veces') + '.' : 'No moriste ni una vez. ¡Bien hecho!');
  if (r.contratos) p.push('Aceptaste ' + pl(r.contratos, 'misión', 'misiones') + '.');
  if (r.top) p.push('Donde más volaste: ' + r.top + '.');
  return p.join(' ');
}
function finSesion(motivo) {
  if (!SES) return;
  const r = sesResumen(); SES.fin = Date.now();
  if (r.dur > 3 * 60000 || r.bajas || r.muertes || r.perdidas) {
    const h = HIST(); h.unshift(Object.assign({ini: SES.ini}, r)); try { localStorage.setItem(SES_KEY, JSON.stringify(h.slice(0, 20))); } catch (e) {}
    const t = sesTexto(r);
    logE({f: t, conf: 1, st: 'juego'});
    holo(['Resumen de la sesión', durTxt(r.dur) + ' · ' + r.bajas + ' derribos · ' + r.muertes + ' muertes', r.perdidas ? r.perdidas + ' naves perdidas' : '', r.top ? 'Más usada: ' + r.top : ''], 12);
    if (ST.resVoz) hablar(t);
  }
  dbg('Fin de sesión (' + motivo + ')'); SES = null; renderSes();
}
// Aviso de parche: el juego es más nuevo que los datos de ProteoDPS
function checkParche(cl, rama) {
  const D = window.ProteoApp && window.ProteoApp.D; if (!D || !cl) return;
  const mio = (String(D.ver).match(/(\d{6,})/) || [])[1]; if (!mio || String(cl) === mio || +cl < +mio) return;
  const k = 'proteo-parche-avisado'; if (localStorage.getItem(k) === String(cl)) return;
  try { localStorage.setItem(k, String(cl)); } catch (e) {}
  const v = String(rama || '').replace(/^sc-alpha-/, '');
  const t = 'Ha salido un parche nuevo de Star Citizen' + (v ? ' (' + v + ')' : '') + '. Los datos de ProteoDPS son de la ' + D.ver.split('-')[0] + ': algunas armas o naves pueden haber cambiado. La app coge los datos nuevos sola en cuanto se publiquen.';
  logE({f: t, conf: 1, st: 'juego'}); holo(['Parche nuevo detectado', v || ('build ' + cl), 'Los datos se actualizan solos al publicarse'], 10); diag(t);
}
// Planos: al aceptar una misión, dice qué planos puede dar (y avisa fuerte si es uno de los que buscas)
async function avisoPlanos(contrato) {
  if (!ST.avPlanos || !window.ProteoPlanos) return;
  let PL; try { PL = await window.ProteoPlanos.load(); } catch (e) { return; }
  const mi = PL.dbg && PL.dbg[contrato]; if (mi == null) return;
  const bps = PL.bp.map(b => [b, (b[5].find(x => x[0] === mi) || [])[1]]).filter(x => x[1] != null).sort((a, b) => b[1] - a[1]);
  if (!bps.length) return;
  const q = window.ProteoPlanos.quiero(), mios = bps.filter(([b]) => q.has(b[0]));
  const pct = p => p >= 0.995 ? 'seguro' : Math.round(p * 100) + ' %';
  if (SES) SES.planos.push(contrato);
  if (mios.length) {
    const t = '¡Atención! Esta misión puede darte ' + (mios.length === 1 ? 'el plano ' + mios[0][0][0] : mios.length + ' planos que buscas, como ' + mios[0][0][0]) + '.';
    logE({f: '⭐ ' + t + ' (' + mios.map(([b, p]) => b[0] + ' ' + pct(p)).join(', ') + ')', conf: 1, st: 'juego'});
    holo(['⭐ ¡Plano que buscas!', ...mios.slice(0, 3).map(([b, p]) => b[0] + ' · ' + pct(p)), PL.mis[mi][0]], 12);
    hablar(t);
  } else {
    logE({f: 'Esta misión (' + PL.mis[mi][0] + ') puede dar ' + bps.length + (bps.length === 1 ? ' plano: ' : ' planos: ') + bps.slice(0, 4).map(([b, p]) => b[0] + ' ' + pct(p)).join(', '), conf: 1, st: 'juego'});
    holo(['Esta misión da planos', ...bps.slice(0, 3).map(([b, p]) => b[0] + ' · ' + pct(p))], 8);
  }
}
function glog(l) {
  let m;
  if ((m = /playerGEID=(\d+)/.exec(l)) && (/Expect Incoming Connection/.test(l) || !YO)) { YO = m[1]; const nk = /nickname="([^"]{2,40})"/.exec(l); if (nk) dispatchEvent(new CustomEvent('proteo-rsi-handle', {detail: nk[1]})); return; }
  if (/<Join PU>/.test(l)) { if (SES && Date.now() - SES.ini > 60000) finSesion('nueva partida'); if (!SES) sesNueva(); logE({f: 'Entras en el universo', conf: 1, st: 'juego'}); renderSes(); return; }
  if ((m = /Changelist:\s*(\d+)/.exec(l))) { checkParche(m[1], (GAMEVER.split(' · ')[0] || '')); return; }
  if (/<SystemQuit>/.test(l)) { finSesion('cierras el juego'); return; }
  if (!SES) sesNueva();
  if ((m = /<Vehicle Destroyed> Vehicle '[^']*' \[\d+\] class '([^']+)' \(owner player \[(\d+)\][^)]*\) destroyed: reason \[(\w+)\] level \[\d+\] -> \[(\d+)\][^']*killer '[^']*' \[(\d+)\]/.exec(l))) {
    const [, cls, dueño, motivo, nivel, asesino] = m;
    if (nivel !== '2') return;
    const n = claseNave(cls);
    if (YO && dueño === YO) { SES.perdidas.push(n); logE({f: 'Has perdido tu ' + n + ' (' + ({Combat: 'combate', Collision: 'choque', SelfDestruct: 'autodestrucción', BoundaryViolation: 'fuera de los límites'}[motivo] || motivo) + ')', conf: 1, st: 'juego'}); }
    else if (YO && asesino === YO && motivo === 'Combat') { SES.bajas.push(n); logE({f: '¡Derribada! ' + n + ' (' + SES.bajas.length + ' en esta sesión)', conf: 1, st: 'juego'}); holo(['¡Derribada!', n, SES.bajas.length + ' en esta sesión'], 4); }
    renderSes(); return;
  }
  if (/CSCActorCorpseUtils/.test(l)) { if (Date.now() - MUERTE_T > 60000) { MUERTE_T = Date.now(); SES.muertes++; logE({f: 'Has muerto (' + SES.muertes + ' en esta sesión)', conf: 1, st: 'juego'}); renderSes(); } return; }
  if ((m = /contract \[([^\]\s]+)\]/.exec(l))) {
    if (SES.contratos.includes(m[1])) return;
    SES.contratos.push(m[1]); renderSes(); avisoPlanos(m[1]);
  }
}
function sesHTML() {
  const r = sesResumen(), h = HIST();
  return `<div class="card" id="copSes"><h2>Tu sesión</h2>
    <p class="note" style="margin-top:0">Lo saco del Game.log mientras juegas. Al cerrar el juego te leo el resumen.</p>
    ${r ? `<div class="tinfo"><div>Tiempo<b>${durTxt(r.dur)}</b></div><div>Derribos<b>${r.bajas}</b></div><div>Muertes<b>${r.muertes}</b></div><div>Naves perdidas<b>${r.perdidas}</b></div><div>Misiones<b>${r.contratos}</b></div><div>Más usada<b style="font-size:14px">${esc(r.top || '—')}</b></div></div>` : '<p class="note">Aún no has entrado al universo en esta sesión.</p>'}
    <div class="row" style="margin-top:10px"><button class="btn" id="copSesR">Resumen ahora</button>${r ? '<button class="btn" id="copSesF">Terminar sesión</button>' : ''}</div>
    <label class="ck"><input type="checkbox" id="copResVoz" ${ST.resVoz ? 'checked' : ''}> Leerme el resumen en voz alta al cerrar el juego (voz de Windows)</label>
    <label class="ck"><input type="checkbox" id="copAvPl" ${ST.avPlanos ? 'checked' : ''}> Al aceptar una misión, decirme qué planos puede dar (los ⭐ de «Planos», con aviso fuerte)</label>
    ${h.length ? `<details style="margin-top:8px"><summary class="note">Sesiones anteriores (${h.length})</summary><div class="tbl">${h.map(x => `<div><span>${new Date(x.ini).toLocaleString('es-ES', {dateStyle: 'short', timeStyle: 'short'})} · ${durTxt(x.dur)}</span><span>${x.bajas} derribos · ${x.muertes} muertes${x.top ? ' · ' + esc(x.top) : ''}</span></div>`).join('')}</div></details>` : ''}
  </div>`;
}
function renderSes() { const el = $c('#copSes'); if (el) el.outerHTML = sesHTML(); }
setInterval(() => { if (SES) renderSes(); }, 60000);
function render() {
  const root = $c('#copRoot'); if (!root || !CAT) return;
  const app = !!NL(), os = NL_OS_();
  const ams = AMINFO ? (AMINFO.falta ? '<span class="warn">No encuentro Star Citizen. Elige su carpeta.</span>' : AMINFO.n ? `<span class="ok">${AMINFO.n} teclas tuyas leídas</span> de ${esc(AMINFO.origen)}` : esc(AMINFO.origen)) : 'Aún no se han leído tus controles.';
  const cmds = allCmds(), cats = [...new Set(cmds.map(c => c.c || 'Mías'))];
  const q = filtro.toLowerCase();
  root.innerHTML = `<div class="colA">
  <div class="card"><div class="cop-head"><div><h2 style="margin:0">Copiloto</h2><p class="note" style="margin:4px 0 0">Órdenes de voz para Star Citizen. Funciona con el juego en primer plano.</p></div>
    <span class="pill ${listening && !paused ? 'on' : ''}"><i></i>${listening ? paused ? 'En pausa' : 'Escuchando' : 'Apagada'}</span></div>
    <p id="copSt" class="${statusCls}">${esc(statusTxt || (app ? '' : 'Vista previa: en la web se puede configurar todo, pero solo la app de PC escucha y pulsa teclas.'))}</p>
    ${app ? `<label style="margin-bottom:8px">Micrófono <select id="copMic"><option value="">Predeterminado de Windows</option>${MICS.map(m => `<option ${m.name === ST.mic ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}${ST.mic && !MICS.some(m => m.name === ST.mic) ? `<option selected>${esc(ST.mic)}</option>` : ''}</select></label>` : ''}
    <div class="mic" title="Nivel del micrófono"><i id="copLvl"></i></div><p id="copDiag" class="warn" hidden></p>
    <div class="row"><button class="btn pri" id="copOn">${listening || helper ? 'Reiniciar copiloto' : 'Activar copiloto'}</button>
      ${helper ? '<button class="btn" id="copOff">Apagar</button>' : ''}
      <button class="btn" id="copVA" title="Crea un perfil de VoiceAttack con tus órdenes y tus teclas">Exportar para VoiceAttack</button>
      <button class="btn" id="copVoz" aria-pressed="${!!ST.voz}">${ST.voz ? 'Voz: sí' : 'Voz: no'}</button></div>
    <label style="margin-top:12px">Seguridad al reconocer: <b id="copConfV">${Math.round(ST.conf * 100)} %</b>
      <input type="range" id="copConf" min="0.3" max="0.9" step="0.05" value="${ST.conf}" style="width:100%"></label>
    ${app ? `<label style="margin-bottom:8px">Reconocimiento de voz <select id="copMotor"><option value="vosk" ${ST.motor !== 'windows' ? 'selected' : ''}>Mejorado, sin conexión (Vosk) ${voskOk ? '· activo' : ''}</option><option value="windows" ${ST.motor === 'windows' ? 'selected' : ''}>El de Windows (menos preciso)</option></select></label>` : ''}
    <label class="ck"><input type="checkbox" id="copSaludo" ${ST.saludo ? 'checked' : ''}> Saludarme al subir a una nave («Bienvenido a la Constellation»)</label>
    ${app ? `<label class="ck"><input type="checkbox" id="copHolo" ${ST.holo ? 'checked' : ''}> Holograma encima del juego (pon el juego en «ventana sin bordes»)</label>
    <div class="row" style="gap:8px;flex-wrap:wrap"><label>Dónde <select id="copHoloPos">${[['tr', 'Arriba a la derecha'], ['tl', 'Arriba a la izquierda'], ['tc', 'Arriba en el centro'], ['br', 'Abajo a la derecha'], ['bl', 'Abajo a la izquierda']].map(([v, l]) => `<option value="${v}" ${ST.holoPos === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <label>Tamaño <select id="copHoloTam">${[[0.8, 'Pequeño'], [1, 'Normal'], [1.3, 'Grande'], [1.6, 'Muy grande']].map(([v, l]) => `<option value="${v}" ${+ST.holoTam === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <button class="btn" id="copHoloT">Probar holograma</button></div>
    <label class="ck"><input type="checkbox" id="copHoloNave" ${ST.holoNave ? 'checked' : ''}> Al subir a una nave, enseñar su holograma 3D abajo a la izquierda</label>` : ''}
    <label class="ck"><input type="checkbox" id="copFiltro" ${ST.filtro ? 'checked' : ''}> Filtro de charla: ignora lo que no suene a orden</label>
    <label class="ck"><input type="checkbox" id="copWake" ${ST.wake ? 'checked' : ''}> Solo obedecer si empiezo por «copiloto» («copiloto, tren de aterrizaje»)</label>
    <p class="note">Más alto: se equivoca menos pero a veces no te hace caso. Di «eso no» para deshacer la última orden y «deja de escuchar» o «copiloto escucha» para pausar.</p>
  </div>
  <div class="card"><h2>Tus controles</h2>
    <p class="note" style="margin-top:0">${ams}${GAMEVER ? ' · Juego: ' + esc(GAMEVER) : ''}<br>Teclas de serie de Star Citizen ${esc(DEF.ver)}. Las que cambies en el juego se leen solas cada pocos segundos.</p>
    <div class="row">${app ? `<button class="btn" id="copDir">Elegir carpeta del juego</button><button class="btn" id="copRe">Volver a leer</button>
      <label class="note" style="display:flex;gap:6px;align-items:center">Versión <select id="copCanal" style="width:auto">${['LIVE', 'PTU', 'EPTU', 'TECH-PREVIEW', 'HOTFIX'].map(c => `<option ${c === ST.canal ? 'selected' : ''}>${c}</option>`).join('')}</select></label>`
      : '<label class="btn" style="display:inline-flex;align-items:center">Cargar actionmaps.xml<input type="file" id="copFile" accept=".xml" hidden></label>'}
      <button class="btn" id="copAll">${verTodo ? 'Ocultar' : 'Ver'} todas las teclas</button></div>
    ${app && os === 'Windows' && neededActions().length ? `<div class="row" style="margin-top:10px;align-items:center;gap:10px"><button class="btn pri" id="copAsig">Asignar teclas que faltan (${neededActions().length})</button>
      <span class="note">Pantallas, modos y otras órdenes no tienen tecla de serie en Star Citizen y sin tecla el copiloto no puede hacerlas. Con el juego cerrado, les pongo combinaciones libres en tu actionmaps.xml (guardo copia).</span></div>` : ''}
    ${verTodo ? `<div class="tbl" style="margin-top:10px">${Object.entries(DEF.a).filter(([n, v]) => v.k || n in USER).map(([n, v]) => {
      const k = n in USER ? USER[n] : v.k; return `<div><span>${esc(v.l)}<small class="src">${esc(n)}</small></span><span>${esc(bonito(k))}${n in USER ? '<span class="src ok">tuya</span>' : ''}</span></div>`; }).join('')}</div>` : ''}
  </div>
  ${app ? `<div class="card"><h2>Apps del mobiGlas</h2>
    <p class="note">Di «contratos», «naves», «diario»… El copiloto abre el mobiGlas (${esc(bonito(keyOf({a: 'mobiglas'}).k))}) y hace clic en la app. La primera vez que la pidas te dirá que le enseñes: haz clic en esa app dentro del juego y se la aprende. También puedes enseñárselas aquí.</p>
    <div class="row" style="flex-wrap:wrap;gap:8px">${Object.entries(APPS).map(([k, n]) => `<button class="btn" data-app="${k}">${recApp === k ? 'Haz clic en el juego…' : ((ST.clics || {})[k] ? '✔ ' : '') + esc(n)}</button>`).join('')}</div>
    <label style="margin-top:8px">Espera a que abra el mobiGlas (ms) <input id="copMobiEsp" type="number" min="500" max="6000" step="100" value="${+ST.mobiEspera || 1600}" style="width:90px"></label>
    <label class="ck"><input type="checkbox" id="copAvisos" ${ST.avisos !== 0 ? 'checked' : ''}> Avisarme por voz de lo que pasa (contrato aceptado, armisticio, espacio vigilado…)</label></div>` : ''}
  ${app ? sesHTML() : ''}
  <div class="card"><h2>Minería: señales de las rocas</h2>
    <p class="note">Datos del juego (${esc(MIN.ver || '')}). Pregunta por voz «¿qué señal da el stileron?» o búscalo aquí. En el escáner, un grupo de rocas suma su señal: 2 rocas = el doble, 3 = el triple…</p>
    <input id="copMinQ" placeholder="Mineral o firma (stileron, oro, 3200, 6370…)" value="${esc(minQ)}" style="width:100%">
    <div id="copMin"></div>
    ${app ? `<h3 style="margin-top:14px">Aviso de firmas encima del juego</h3>
    <p class="note">Cuando escaneas, el copiloto te dice qué roca es cada firma (3200 → Savrilium, 6370 → 2 × Stileron). Por voz: «señal tres mil doscientos». Y si activas la lectura de pantalla, lee los números del escáner solo, con el OCR de Windows (como una captura de OBS: no toca el juego ni su memoria). El juego debe ir en «ventana sin bordes».</p>
    <label class="ck"><input type="checkbox" id="copOcr" ${ST.ocr ? 'checked' : ''}> Leer las firmas de la pantalla automáticamente${ocr ? ' <span class="ok">(leyendo)</span>' : ''}</label>
    <label class="ck"><input type="checkbox" id="copOcrVoz" ${ST.ocrVoz ? 'checked' : ''}> Decir también el mineral en voz</label>
    <div class="row" style="gap:8px;flex-wrap:wrap"><label>Dónde sale el aviso <select id="copMinPos">${[['bl', 'Abajo a la izquierda'], ['br', 'Abajo a la derecha'], ['tl', 'Arriba a la izquierda'], ['tr', 'Arriba a la derecha'], ['tc', 'Arriba en el centro']].map(([v, l]) => `<option value="${v}" ${(ST.minPos || 'bl') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <button class="btn" id="copSigT">Probar aviso</button></div>
    <p class="note" style="margin-top:8px">Zona de la pantalla donde mirar (en %; por defecto el centro, donde salen las firmas de las rocas):</p>
    <div class="row" style="gap:8px;flex-wrap:wrap">${[['x', 'Desde la izquierda'], ['y', 'Desde arriba'], ['w', 'Ancho'], ['h', 'Alto']].map(([k, l]) => `<label>${l} <input type="number" data-zona="${k}" min="0" max="100" step="1" value="${Object.assign({x: 20, y: 12, w: 60, h: 70}, ST.ocrZona)[k]}" style="width:64px"></label>`).join('')}</div>` : ''}</div>
  ${app ? `<div class="card"><h2>Rutas en el mapa estelar</h2>
    <p class="note">Para «créame una ruta hasta Levski» el copiloto abre el mapa (${esc(bonito(keyOf({a: 'v_starmap'}).k))}), busca el destino y fija la ruta con el ratón. Como depende de tu pantalla, enséñaselo una vez: pulsa «Enseñar la ruta», ve al juego y crea una ruta a mano (clic en buscar, en el resultado y en «Fijar ruta»). Graba esos 3 clics. Si prefieres, puedes calibrar cada punto con los otros botones (deja el ratón encima 5 segundos).</p>
    <div class="row" style="flex-wrap:wrap;gap:8px"><button class="btn pri" id="copRutaRec">${recPts ? 'Grabando clics…' : 'Enseñar la ruta'}</button>${RPTS.map(([k, l]) => `<button class="btn" data-cal="${k}">${(ST.ruta || {})[k] ? '✔ ' : ''}${esc(l[0].toUpperCase() + l.slice(1))}</button>`).join('')}</div>
    <label style="margin-top:8px">Espera a que abra el mapa (ms) <input id="copRutaEsp" type="number" min="500" max="8000" step="100" value="${+(ST.ruta || {}).espera || 2000}" style="width:90px"></label>
    <p class="note">${routeSteps() ? 'Listo. Destinos: ' + DEST.length + ' (sistemas, planetas, lunas, ciudades y estaciones).' : 'Falta calibrar.'}</p></div>` : ''}
  ${app ? `<div class="card"><div class="row" style="justify-content:space-between"><h2 style="margin:0">Registro técnico</h2><button class="btn" id="copDbgCp">Copiar</button></div>
    <pre id="copDbg" style="max-height:220px;overflow:auto;font-size:12px;white-space:pre-wrap;background:var(--pan2);border-radius:10px;padding:10px;margin:10px 0 0">${esc(DBG.join('\n')) || 'Pulsa «Activar copiloto».'}</pre>
    <p class="note">Si algo no funciona, mándame una captura de este cuadro.</p></div>` : ''}
  <div class="card"><h2>Lo último que ha oído</h2><div id="copLog"></div>
    <p class="note">Si hizo otra cosa, pulsa «Corregir» y escribe lo que dijiste: lo aprende para la próxima.</p></div>
  </div>
  <div class="colB"><div class="card"><div class="row" style="justify-content:space-between"><h2 style="margin:0">Órdenes</h2><button class="btn" id="copNew">+ Nueva orden</button></div>
    <input type="text" class="srch" id="copQ" placeholder="Buscar orden, frase o tecla" value="${esc(filtro)}" style="margin-top:10px">
    ${editId === '__new' ? editor(null) : ''}
    ${cats.map(cat => {
      const L = cmds.filter(c => (c.c || 'Mías') === cat && (!q || (c.f.join(' ') + ' ' + (c.a || '') + ' ' + keyOf(c).k).toLowerCase().includes(q)));
      if (!L.length) return '';
      return `<div class="cat">${esc(cat)}</div>` + L.map(c => {
        const {k, src} = c.s ? {k: '', src: ''} : keyOf(c);
        const lab = c.dest ? 'Ruta en el mapa estelar (calibra abajo)' : c.sel && !c.a ? 'Elegir pantalla N' : c.s ? 'Rutina: ' + c.s.map(x => (cmdById(x) || {f: [x]}).f[0]).join(' → ') : c.a ? (DEF.a[c.a] || {}).l || c.a : 'Tecla directa';
        return `<div class="cmd" data-id="${esc(c.id)}"><div><b>«${esc(c.f[0])}»</b>${c.off ? ' <span class="warn">(desactivada)</span>' : ''}<div class="meta">${esc(lab)}${src ? `<span class="src">${src === 'tuyo' ? 'tu tecla del juego' : src === 'copiloto' ? 'tecla del copiloto' : 'de serie'}</span>` : ''}</div></div>
          <div class="row" style="flex-wrap:nowrap">${c.s ? '' : `<span class="k ${k ? '' : 'no'}">${esc(bonito(k))}</span>`}<button class="btn" data-run="${esc(c.id)}" title="Probar">▶</button><button class="btn" data-ed="${esc(c.id)}">Editar</button></div>
          ${c.f.length > 1 ? `<div class="f">También: ${c.f.slice(1).map(x => '«' + esc(x) + '»').join(', ')}</div>` : ''}
          ${editId === c.id ? editor(c) : ''}</div>`;
      }).join('');
    }).join('')}</div></div>`;
  renderLog(); renderMin();
}
function editor(c) {
  const nuevo = !c; c = c || {f: [''], c: 'Mías', how: 'tap', r: ''};
  const how = c.s ? '' : howOf(c);
  return `<div class="ed on card" style="background:var(--pan2);margin:10px 0;gap:10px" id="copEd">
    <label>Frases (una por línea)<textarea id="edF" rows="3">${esc(c.f.join('\n'))}</textarea></label>
    ${c.s ? '' : `<label>Acción del juego <select id="edA"><option value="">— Solo tecla directa —</option>${Object.entries(DEF.a).sort((a, b) => a[1].l.localeCompare(b[1].l)).map(([n, v]) => `<option value="${esc(n)}" ${n === c.a ? 'selected' : ''}>${esc(v.l)} (${esc(n)})</option>`).join('')}</select></label>
    <div class="row"><label style="flex:1">Tecla del copiloto (vacía = la del juego)<input type="text" id="edK" value="${esc(c.key || '')}" placeholder="por ejemplo lalt+n"></label><button class="btn" id="edCap" style="align-self:flex-end">Capturar tecla</button></div>
    <div class="row"><label>Cómo pulsar <select id="edH"><option value="tap" ${how === 'tap' ? 'selected' : ''}>Pulsar</option><option value="hold" ${how === 'hold' ? 'selected' : ''}>Mantener</option><option value="double" ${how === 'double' ? 'selected' : ''}>Doble pulsación</option></select></label>
      <label>Milisegundos <input type="text" id="edMs" value="${esc(c.ms || '')}" placeholder="auto" style="width:7em"></label></div>`}
    ${nuevo ? '<label>Respuesta<input type="text" id="edR" placeholder="Hecho." disabled value="La copiloto contestará «Hecho.»"></label>' : ''}
    <div class="row"><button class="btn pri" id="edOk">Guardar</button><button class="btn" id="edNo">Cancelar</button>
      ${nuevo ? '' : `<button class="btn" id="edOff">${c.off ? 'Activar' : 'Desactivar'}</button>${c.id.startsWith('mia_') ? '<button class="btn" id="edDel">Borrar</button>' : ST.cmds[c.id] ? '<button class="btn" id="edRst">Restablecer</button>' : ''}`}</div></div>`;
}
function renderLog() {
  const el = $c('#copLog'); if (!el) return;
  const ST_TXT = {info: '<span class="ok">respuesta</span>', fuera: '<span class="warn">pulsada fuera del juego</span>', nave: '<span class="ok">bienvenida</span>', libre: '<span class="note">charla, ignorada</span>', charla: '<span class="ok">charla</span>', peligrosa: '<span class="warn">no segura (orden delicada)</span>', rechazada: '<span class="warn">no entendida</span>', ok: '<span class="ok">hecho</span>', baja: '<span class="warn">no segura</span>', pausa: 'en pausa', mal: '<span class="bad">deshecha</span>', sintecla: '<span class="warn">sin tecla</span>', juego: '<span class="ok">aviso del juego</span>', corregida: '<span class="ok">corregida</span>'};
  el.innerHTML = ST.log.length ? ST.log.slice(0, 12).map((e, i) => `<div class="lg"><small>${new Date(e.t).toLocaleTimeString('es-ES', {hour: '2-digit', minute: '2-digit'})}</small>
    <div>«${esc(e.f)}» <small>${Math.round(e.conf * 100)} % · ${ST_TXT[e.st] || ''}</small></div><button class="btn" data-fix="${i}">Corregir</button></div>`).join('') : '<p class="empty">Todavía nada.</p>';
}
function fixDialog(i) {
  const e = ST.log[i]; if (!e) return;
  const dudosa = ['libre', 'rechazada', 'baja', 'charla'].includes(e.st); // si no la hizo, no damos por buena la que creyó oír
  const opts = (dudosa ? '<option value="" selected>— Elige la orden —</option>' : '') + allCmds().map(c => `<option value="${esc(c.id)}" ${!dudosa && c.id === e.id ? 'selected' : ''}>${esc(c.f[0])}</option>`).join('');
  const el = $c('#copLog');
  el.insertAdjacentHTML('afterbegin', `<div class="card" id="copFix" style="background:var(--pan2);display:grid;gap:10px">
    <div>Oyó «${esc(e.f)}». ¿Qué querías?</div>
    <label>Lo que dijiste<input type="text" id="fxF" placeholder="por ejemplo: baja el tren" value="${dudosa ? esc(e.f) : ''}"></label>
    <label>La orden que querías<select id="fxC">${opts}<option value="__none">Ninguna: no hacer nada con esa frase</option></select></label>
    <div class="row"><button class="btn pri" id="fxOk">Aprender</button><button class="btn" id="fxNo">Cancelar</button></div></div>`);
  $c('#fxNo').onclick = renderLog;
  $c('#fxOk').onclick = () => {
    const said = $c('#fxF').value.trim().toLowerCase(), id = $c('#fxC').value;
    if (!id) { alert('Elige qué orden querías.'); return; }
    if (id === '__none') { const c = cmdById(e.id); if (c) patch(c, {f: c.f.filter(x => x !== e.f)}); }
    else if (said) { const c = cmdById(id); if (c && !c.f.includes(said)) patch(c, {f: [...c.f, said]}); }
    else if (id !== e.id) { const from = cmdById(e.id), to = cmdById(id); if (from && to) { patch(from, {f: from.f.filter(x => x !== e.f)}); patch(to, {f: [...to.f, e.f]}); } }
    e.st = 'corregida'; save(); say('corregido'); if (listening) startListen(); render();
  };
}
function patch(c, o) {
  if (c.id.startsWith('mia_')) { Object.assign(ST.custom.find(x => x.id === c.id), o); }
  else ST.cmds[c.id] = Object.assign(ST.cmds[c.id] || {}, o);
  save();
}
function saveEditor(id) {
  const f = $c('#edF').value.split('\n').map(s => s.trim().toLowerCase()).filter(Boolean);
  if (!f.length) { alert('Escribe al menos una frase.'); return; }
  const o = {f};
  if ($c('#edA')) {
    o.a = $c('#edA').value || undefined; o.key = $c('#edK').value.trim().toLowerCase() || undefined;
    o.how = $c('#edH').value; o.ms = parseInt($c('#edMs').value) || undefined;
    if (o.key && !validKey(o.key)) { alert('No reconozco esa tecla. Usa «Capturar tecla» o escribe algo como lalt+n, f5, mouse1.'); return; }
    if (!o.a && !o.key) { alert('Elige una acción del juego o una tecla.'); return; }
  }
  if (id === '__new') ST.custom.push(Object.assign({id: 'mia_' + Date.now().toString(36), c: 'Mías', r: CAT.respuestas.hecho}, o));
  else patch(cmdById(id), o);
  save(); editId = null; if (listening) startListen(); render();
}
function capture(btn) {
  btn.textContent = 'Pulsa la tecla, un botón del ratón o mueve la rueda…';
  const mods = new Set();
  const kd = e => {
    e.preventDefault(); const k = codeToKey(e.code); if (!k) return;
    if (MODS.includes(k)) { mods.add(k); return; }
    $c('#edK').value = [...mods, k].join('+'); end();
  };
  // Botones como los llama Star Citizen: mouse1 izquierdo, mouse2 derecho, mouse3 rueda (clic central)
  const md = e => { if (e.target === btn && e.button === 0) return; e.preventDefault(); e.stopPropagation(); const m = {0: 'mouse1', 1: 'mouse3', 2: 'mouse2'}[e.button]; if (!m) return; $c('#edK').value = [...mods, m].join('+'); end(); };
  const wh = e => { e.preventDefault(); $c('#edK').value = [...mods, e.deltaY < 0 ? 'mwheel_up' : 'mwheel_down'].join('+'); end(); };
  const no = e => { if (e.button !== 0) e.preventDefault(); }; // sin el desplazamiento automático del clic central ni el menú del derecho
  const ku = e => { const k = codeToKey(e.code); if (MODS.includes(k) && mods.size === 1 && mods.has(k)) { $c('#edK').value = k; end(); } };
  const end = () => { removeEventListener('keydown', kd, true); removeEventListener('keyup', ku, true); removeEventListener('mousedown', md, true); removeEventListener('wheel', wh, {capture: true}); setTimeout(() => { removeEventListener('auxclick', no, true); removeEventListener('contextmenu', no, true); }, 300); btn.textContent = 'Capturar tecla'; };
  addEventListener('keydown', kd, true); addEventListener('keyup', ku, true); addEventListener('auxclick', no, true); addEventListener('contextmenu', no, true);
  setTimeout(() => { addEventListener('mousedown', md, true); addEventListener('wheel', wh, {capture: true, passive: false}); }, 50);
}
async function activate() {
  unlockAudio();
  if (!NL()) { setStatus('Vista previa: la escucha y las teclas solo funcionan en la app de PC (ProteoDPS-Windows.exe).', 'warn'); say('hola'); return; }
  if (helper) { try { send('QUIT'); } catch (e) {} helper = null; }
  listening = false; paused = false;
  setStatus('Arrancando… (la primera vez tarda unos segundos)', 'note');
  try { await readGame(true); await startHelper(); } catch (e) { setStatus('No se pudo arrancar el copiloto: ' + (e.message || e), 'bad'); }
  render(); watch();
}
async function exportVA(btn) {
  if (!window.ProteoVA) await new Promise((ok, ko) => { const s = document.createElement('script'); s.src = 'copiloto/voiceattack.js'; s.onload = ok; s.onerror = ko; document.head.appendChild(s); });
  const cmds = allCmds().map(c => Object.assign({}, c, {key: c.s ? undefined : keyOf(c).k, how: c.s ? undefined : howOf(c)}));
  const {xml, count, skipped} = ProteoVA.buildVap(cmds, VOZ, {layout: 'es', charla: (CAT.charla || []).map(g => ({f: g.f, r: CAT.respuestas[g.r]}))});
  const nota = skipped.length ? ' Sin tecla (no incluidas): ' + skipped.join(', ') + '.' : '';
  if (!NL()) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([xml], {type: 'application/xml'})); a.download = 'ProteoDPS Copiloto.vap'; a.click();
    setStatus(count + ' órdenes exportadas. Descarga también los sonidos (ProteoDPS-VoiceAttack.zip) y copia su carpeta ProteoDPS en la carpeta Sounds de VoiceAttack.' + nota, 'ok'); return;
  }
  const d = await Neutralino.os.showFolderDialog('¿Dónde guardo el perfil de VoiceAttack?');
  if (!d) return;
  btn.disabled = true; btn.textContent = 'Exportando…';
  try {
    const s = SEP(), snd = d + s + 'ProteoDPS';
    await Neutralino.filesystem.writeFile(d + s + 'ProteoDPS Copiloto.vap', xml);
    try { await Neutralino.filesystem.createDirectory(snd); } catch (e) {}
    for (const f of [...new Set(Object.values(VOZ))]) await Neutralino.filesystem.writeBinaryFile(snd + s + f, await (await fetch('copiloto/voz/' + f)).arrayBuffer());
    setStatus(count + ' órdenes exportadas a ' + d + '. En VoiceAttack: importa «ProteoDPS Copiloto.vap» y copia la carpeta «ProteoDPS» dentro de la carpeta Sounds de VoiceAttack.' + nota, 'ok');
  } catch (e) { setStatus('No se pudo exportar: ' + (e.message || e), 'bad'); }
  btn.disabled = false; btn.textContent = 'Exportar para VoiceAttack';
}
function bindUI() {
  const root = $c('#copRoot');
  root.addEventListener('click', async e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.id === 'copOn') activate();
    else if (t.id === 'copSesR') { const r = sesResumen(); if (!r) { setStatus('Aún no hay sesión: entra al universo con el copiloto activado.', 'warn'); return; } const x = sesTexto(r); setStatus(x, 'ok'); holo(['Resumen de la sesión', durTxt(r.dur) + ' · ' + r.bajas + ' derribos · ' + r.muertes + ' muertes', r.top ? 'Más usada: ' + r.top : ''], 10); hablar(x); }
    else if (t.id === 'copSesF') finSesion('a mano');
    else if (t.id === 'copOff') { send('QUIT'); helper = null; listening = false; holaDicho = false; setStatus('Copiloto apagada.', 'note'); render(); }
    else if (t.id === 'copDbgCp') { try { await navigator.clipboard.writeText(DBG.join('\n')); t.textContent = 'Copiado'; } catch (err) {} }
    else if (t.id === 'copVA') exportVA(t);
    else if (t.dataset.cal) calibrar(t.dataset.cal, t);
    else if (t.id === 'copRutaRec') ensenarRuta();
    else if (t.dataset.app) ensenarClic(t.dataset.app);
    else if (t.id === 'copSigT') { if (!helper) setStatus('Activa el copiloto primero.', 'warn'); else { holoMCfg(); holoM([...sigLines(3200), ...sigLines(6370).slice(0, 1)], 8); } }
    else if (t.id === 'copAsig') { t.disabled = true; await asignarTeclas(); t.disabled = false; }
    else if (t.id === 'copHoloT') { if (!helper) setStatus('Activa el copiloto primero.', 'warn'); else { holoCfg(); holo(['Copiloto en línea', 'Así verás las órdenes encima del juego', 'Juego en «ventana sin bordes»'], 6); const L = (typeof D !== 'undefined' && D && D.s) || [], s = L.find(x => x.n === GS.nave) || L.find(x => x.id === 'AEGS_Gladius'); if (s) holoNave(s, 8); } }
    else if (t.id === 'copVoz') { ST.voz = ST.voz ? 0 : 1; save(); render(); }
    else if (t.id === 'copAll') { verTodo = !verTodo; render(); }
    else if (t.id === 'copRe') { amMtime = 0; await readGame(false); render(); }
    else if (t.id === 'copDir') {
      const d = await Neutralino.os.showFolderDialog('Carpeta de Star Citizen (la que contiene LIVE)');
      if (d) { ST.scDir = d.replace(/[\\/](LIVE|PTU|EPTU|TECH-PREVIEW|HOTFIX)[\\/]?$/i, ''); ST.amPath = ''; save(); amMtime = 0; await readGame(false); render(); }
    }
    else if (t.id === 'copNew') { editId = '__new'; render(); }
    else if (t.dataset.run) { unlockAudio(); probar(t.dataset.run); }
    else if (t.dataset.ed) { editId = editId === t.dataset.ed ? null : t.dataset.ed; render(); }
    else if (t.dataset.fix) fixDialog(+t.dataset.fix);
    else if (t.id === 'edOk') saveEditor(editId);
    else if (t.id === 'edNo') { editId = null; render(); }
    else if (t.id === 'edCap') capture(t);
    else if (t.id === 'edOff') { const c = cmdById(editId); patch(c, {off: !c.off}); editId = null; if (listening) startListen(); render(); }
    else if (t.id === 'edDel') { ST.custom = ST.custom.filter(x => x.id !== editId); save(); editId = null; render(); }
    else if (t.id === 'edRst') { delete ST.cmds[editId]; save(); editId = null; render(); }
  });
  root.addEventListener('input', e => {
    if (e.target.id === 'copMinQ') { minQ = e.target.value; minSel = ''; renderMin(); return; }
    if (e.target.id === 'copQ') { filtro = e.target.value; const p = e.target.selectionStart; render(); const q = $c('#copQ'); q.focus(); q.setSelectionRange(p, p); }
    else if (e.target.id === 'copConf') { ST.conf = +e.target.value; save(); if (helper) send('CONF ' + ST.conf); $c('#copConfV').textContent = Math.round(ST.conf * 100) + ' %'; }
  });
  root.addEventListener('change', async e => {
    if (e.target.id === 'copFiltro' || e.target.id === 'copWake') { ST[e.target.id === 'copFiltro' ? 'filtro' : 'wake'] = e.target.checked ? 1 : 0; save(); if (helper) startListen(); render(); return; }
    if (e.target.id === 'copMotor') { ST.motor = e.target.value; save(); if (helper) { send('VOSK ' + (ST.motor === 'windows' ? 'off' : VOSK_URL)); if (ST.motor === 'windows') voskOk = false; startListen(); } render(); return; }
    if (e.target.id === 'copRutaEsp') { ST.ruta = Object.assign({}, ST.ruta, {espera: Math.max(500, Math.min(8000, +e.target.value || 2000))}); save(); if (listening) startListen(); return; }
    if (e.target.id === 'copMobiEsp') { ST.mobiEspera = Math.max(500, Math.min(6000, +e.target.value || 1600)); save(); if (listening) startListen(); return; }
    if (e.target.id === 'copOcr') { ST.ocr = e.target.checked ? 1 : 0; save(); if (ST.ocr) { if (!helper) setStatus('Activa el copiloto para que lea las firmas.', 'warn'); else await startOcr(); } else stopOcr(); render(); return; }
    if (e.target.id === 'copOcrVoz') { ST.ocrVoz = e.target.checked ? 1 : 0; save(); return; }
    if (e.target.id === 'copMinPos') { ST.minPos = e.target.value; save(); holoMCfg(); holoM(['3200 · Savrilium', 'Aquí saldrán las firmas'], 5); return; }
    if (e.target.dataset && e.target.dataset.zona) { ST.ocrZona = Object.assign({x: 20, y: 12, w: 60, h: 70}, ST.ocrZona, {[e.target.dataset.zona]: Math.max(0, Math.min(100, +e.target.value || 0))}); save(); if (ocr) { stopOcr(); await startOcr(); } return; }
    if (e.target.id === 'copAvisos') { ST.avisos = e.target.checked ? 1 : 0; save(); return; }
    if (e.target.id === 'copResVoz') { ST.resVoz = e.target.checked ? 1 : 0; save(); return; }
    if (e.target.id === 'copAvPl') { ST.avPlanos = e.target.checked ? 1 : 0; save(); return; }
    if (e.target.id === 'copHoloNave') { ST.holoNave = e.target.checked ? 1 : 0; save(); return; }
    if (e.target.id === 'copHolo') { ST.holo = e.target.checked ? 1 : 0; save(); if (!ST.holo) send('HOLOOFF'); return; }
    if (e.target.id === 'copHoloPos' || e.target.id === 'copHoloTam') { ST[e.target.id === 'copHoloPos' ? 'holoPos' : 'holoTam'] = e.target.id === 'copHoloPos' ? e.target.value : +e.target.value; save(); holoCfg(); holo(['Holograma aquí', 'Así lo verás encima del juego'], 4); return; }
    if (e.target.id === 'copSaludo') { ST.saludo = e.target.checked ? 1 : 0; save(); sendShips(); render(); return; }
    if (e.target.id === 'copMic') { ST.mic = e.target.value; save(); maxLvl = 0; if (helper) { listening = false; startListen(); setStatus('Cambiando de micrófono…', 'note'); } return; }
    if (e.target.id === 'copCanal') { ST.canal = e.target.value; ST.amPath = ''; save(); amMtime = 0; await readGame(false); render(); }
    else if (e.target.id === 'copFile' && e.target.files[0]) {
      try { setUser(await e.target.files[0].text(), e.target.files[0].name); render(); } catch (err) { setStatus(err.message, 'bad'); render(); }
    }
  });
}

/* Dos copias de ProteoDPS abiertas se pisan el puerto 47821 (el copiloto acaba hablando con la otra). Aviso si las hay. */
async function otrasCopias() {
  if (NL_OS_() !== 'Windows') return;
  try {
    const exe = String((window.NL_ARGS || [])[0] || '').split(/[\\/]/).pop().replace(/"/g, '');
    if (!exe) return;
    const r = await Neutralino.os.execCommand('tasklist /FO CSV /NH /FI "IMAGENAME eq ' + exe + '"');
    const pids = (r.stdOut || '').split(/\r?\n/).map(l => (l.match(/^"[^"]*","(\d+)"/) || [])[1]).filter(Boolean).map(Number).filter(p => p !== +window.NL_PID);
    if (pids.length) diag('Hay ' + (pids.length === 1 ? 'otra copia' : pids.length + ' copias más') + ' de ProteoDPS abierta' + (pids.length === 1 ? '' : 's') + '. Ciérralas (o finalízalas en el Administrador de tareas): si no, el copiloto puede fallar con «NE_CL_IVCTOKN».');
  } catch (e) {}
}
let holaDicho = false; // «Copiloto en línea» solo al activarlo, no cada vez que se reinicia la escucha
let inited = false;
window.Copiloto = {
  // para probar sin juego: Copiloto._log(línea de Game.log)
  _log: l => glog(l), _nave: n => sesNave(n), _ses: () => { const r = sesResumen(); return r && {r, t: sesTexto(r), log: ST.log.slice(0, 8).map(x => x.f)}; },
  async render() {
    if (!inited) {
      inited = true;
      const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
      $c('#copRoot').innerHTML = '<p class="empty">Cargando copiloto…</p>';
      await load(); bindUI();
      if (NL()) { Neutralino.events.on('spawnedProcess', onHelper); readGame(true).then(render).catch(() => {}); watch(); otrasCopias(); }
    }
    render();
  },
  _test: {table: () => atob(table()), helperLine, numsEs, sigLines, sigLookup: n => sigLookup(n).map(r => r.k + 'x' + r.s + ' ' + r.name), startListen, parseKey, steps, validKey, parseActionmaps, keyOf: id => keyOf(cmdById(id)), setUser, heard: (f, conf) => heard(PHR.find(p => p.f === f) || {f, id: (allCmds().find(c => c.f.includes(f)) || {}).id}, conf)}
};
})();
