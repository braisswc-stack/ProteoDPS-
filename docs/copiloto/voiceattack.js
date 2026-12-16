/* Genera un perfil de VoiceAttack (.vap, XML) con las órdenes del copiloto y las teclas del jugador.
   Lo usan la app (botón «Exportar para VoiceAttack») y copiloto/exportar_voiceattack.js (Node). */
(function (root) {
'use strict';
const MODS = ['lalt', 'ralt', 'lshift', 'rshift', 'lctrl', 'rctrl'];
const VK = {lalt: 164, ralt: 165, lshift: 160, rshift: 161, lctrl: 162, rctrl: 163, space: 32, tab: 9, backspace: 8, enter: 13, escape: 27,
  up: 38, down: 40, left: 37, right: 39, insert: 45, delete: 46, home: 36, end: 35, pgup: 33, pgdn: 34, capslock: 20, numlock: 144, scrolllock: 145,
  np_multiply: 106, np_add: 107, np_subtract: 109, np_period: 110, np_divide: 111, np_enter: 13};
// Star Citizen nombra las teclas por su posición en un teclado de EE. UU.; VoiceAttack pulsa códigos virtuales,
// que dependen de la distribución. Estas son las teclas de símbolos según la posición física.
const OEM = {
  us: {minus: 189, equals: 187, lbracket: 219, rbracket: 221, semicolon: 186, apostrophe: 222, grave: 192, backslash: 220, comma: 188, period: 190, slash: 191},
  es: {minus: 219, equals: 221, lbracket: 186, rbracket: 187, semicolon: 192, apostrophe: 222, grave: 220, backslash: 191, comma: 188, period: 190, slash: 189}
};
function vk(k, lay) {
  if (/^[a-z]$/.test(k)) return k.toUpperCase().charCodeAt(0);
  if (/^[0-9]$/.test(k)) return 48 + +k;
  if (/^f([1-9]|1[0-9]|2[0-4])$/.test(k)) return 111 + +k.slice(1);
  if (/^np_[0-9]$/.test(k)) return 96 + +k[3];
  return VK[k] || (OEM[lay] || OEM.es)[k] || 0;
}
let n = 0;
const uuid = () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
const x = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ACT_TAIL = `<InputMode>0</InputMode><ConditionPairing>0</ConditionPairing><ConditionGroup>0</ConditionGroup><ConditionStartOperator>0</ConditionStartOperator><ConditionStartValue>0</ConditionStartValue><ConditionStartValueType>0</ConditionStartValueType><ConditionStartType>0</ConditionStartType><DecimalContext1>0</DecimalContext1><DecimalContext2>0</DecimalContext2><DateContext1>0001-01-01T00:00:00</DateContext1><DateContext2>0001-01-01T00:00:00</DateContext2><Disabled>false</Disabled><RandomSounds /><ConditionExpressions />`;
function action(ord, type, o = {}) {
  const keys = (o.keys || []).length ? `<KeyCodes>${o.keys.map(k => `<unsignedShort>${k}</unsignedShort>`).join('')}</KeyCodes>` : '<KeyCodes />';
  return `<CommandAction><PairingSet>false</PairingSet><PairingSetElse>false</PairingSetElse><Ordinal>${ord}</Ordinal><ConditionMet xsi:nil="true" /><IndentLevel>0</IndentLevel><ConditionSkip>false</ConditionSkip><IsSuffixAction>false</IsSuffixAction><DecimalTransient1>0</DecimalTransient1><Id>${uuid()}</Id><ActionType>${type}</ActionType><Duration>${o.dur || 0}</Duration><Delay>0</Delay>${keys}${o.ctx != null ? `<Context>${x(o.ctx)}</Context>` : '<Context />'}<X>${o.x || 0}</X><Y>0</Y><Z>0</Z>${ACT_TAIL}</CommandAction>`;
}
function command(phrases, category, actions, minConf) {
  const id = uuid();
  return `<Command><Referrer xsi:nil="true" /><ExecType>3</ExecType><Confidence>0</Confidence><PrefixActionCount>0</PrefixActionCount><IsDynamicallyCreated>false</IsDynamicallyCreated><TargetProcessSet>false</TargetProcessSet><TargetProcessType>0</TargetProcessType><TargetProcessLevel>0</TargetProcessLevel><CompareType>0</CompareType><ExecFromWildcard>false</ExecFromWildcard><IsSubCommand>false</IsSubCommand><IsOverride>false</IsOverride><BaseId>${id}</BaseId><OriginId>00000000-0000-0000-0000-000000000000</OriginId><SessionEnabled>true</SessionEnabled><Id>${uuid()}</Id><CommandString>${x(phrases.join(';'))}</CommandString><ActionSequence>${actions.map((a, i) => a(i)).join('')}</ActionSequence><Async>true</Async><Enabled>true</Enabled><Category>${x(category)}</Category><UseShortcut>false</UseShortcut><keyValue>0</keyValue><keyShift>0</keyShift><keyAlt>0</keyAlt><keyCtrl>0</keyCtrl><keyWin>0</keyWin><keyPassthru>true</keyPassthru><UseSpokenPhrase>true</UseSpokenPhrase><onlyKeyUp>false</onlyKeyUp><RepeatNumber>2</RepeatNumber><RepeatType>0</RepeatType><CommandType>0</CommandType><SourceProfile>00000000-0000-0000-0000-000000000000</SourceProfile><UseConfidence>${minConf ? 'true' : 'false'}</UseConfidence><minimumConfidenceLevel>${minConf ? Math.round(minConf * 100) : 0}</minimumConfidenceLevel><UseJoystick>false</UseJoystick><joystickNumber>0</joystickNumber><joystickButton>0</joystickButton><joystickNumber2>0</joystickNumber2><joystickButton2>0</joystickButton2><joystickUp>false</joystickUp><KeepRepeating>false</KeepRepeating><UseProcessOverride>false</UseProcessOverride><ProcessOverrideActiveWindow>true</ProcessOverrideActiveWindow><LostFocusStop>false</LostFocusStop><PauseLostFocus>false</PauseLostFocus><LostFocusBackCompat>true</LostFocusBackCompat><UseMouse>false</UseMouse><Mouse1>false</Mouse1><Mouse2>false</Mouse2><Mouse3>false</Mouse3><Mouse4>false</Mouse4><Mouse5>false</Mouse5><Mouse6>false</Mouse6><Mouse7>false</Mouse7><Mouse8>false</Mouse8><Mouse9>false</Mouse9><MouseUpOnly>false</MouseUpOnly><MousePassThru>true</MousePassThru><joystickExclusive>false</joystickExclusive><UseProfileProcessOverride>false</UseProfileProcessOverride><ProfileProcessOverrideActiveWindow>false</ProfileProcessOverrideActiveWindow><RepeatIfKeysDown>false</RepeatIfKeysDown><RepeatIfMouseDown>false</RepeatIfMouseDown><RepeatIfJoystickDown>false</RepeatIfJoystickDown><AH>0</AH><CL>0</CL><HasMB>false</HasMB><UseVariableHotkey>false</UseVariableHotkey><CLE>0</CLE><EX1>false</EX1><EX2>false</EX2><InternalId xsi:nil="true" /><HasInput>true</HasInput></Command>`;
}
const MOUSE = {mouse1: ['LD', 'LU', 'LC'], mouse2: ['RD', 'RU', 'RC'], mouse3: ['MD', 'MU', 'MC']};
/* Acciones para pulsar una tecla de Star Citizen («lalt+n», «mouse1»…) */
function keyActions(key, how, ms, lay) {
  const ps = String(key).toLowerCase().split('+').filter(Boolean);
  const mods = ps.filter(p => MODS.includes(p)); let main = ps.filter(p => !MODS.includes(p))[0];
  if (!main && mods.length) main = mods.pop();
  const hold = how === 'hold' ? (ms || 800) / 1000 : (ms || 100) / 1000;
  if (MOUSE[main]) {
    const [d, u, c] = MOUSE[main];
    const out = [];
    if (mods.length) out.push(i => action(i, 'KeyDown', {keys: mods.map(m => vk(m, lay))}));
    if (how === 'hold') { out.push(i => action(i, 'MouseAction', {ctx: d, dur: 0})); out.push(i => action(i, 'Pause', {dur: hold})); out.push(i => action(i, 'MouseAction', {ctx: u, dur: 0})); }
    else out.push(i => action(i, 'MouseAction', {ctx: how === 'double' ? (main === 'mouse1' ? 'LDC' : c) : c, dur: 0}));
    if (mods.length) out.push(i => action(i, 'KeyUp', {keys: mods.map(m => vk(m, lay))}));
    return out;
  }
  if (/^mwheel/.test(main)) return [i => action(i, 'MouseAction', {ctx: main.endsWith('up') ? 'SU' : 'SD', dur: 0})];
  const codes = [...mods, main].map(k => vk(k, lay));
  if (codes.some(c => !c)) return null;
  const press = i => action(i, 'PressKey', {keys: codes, dur: hold});
  return how === 'double' ? [press, i => action(i, 'Pause', {dur: 0.08}), press] : [press];
}
/* cmds: [{f:[frases], c:'Categoría', key:'lalt+n', how, ms, r:'texto respuesta', s:[ids]}]  voz: {texto: 'archivo.mp3'} */
function buildVap(cmds, voz, opts = {}) {
  const lay = opts.layout || 'es', sounds = opts.sounds !== false, dir = opts.soundDir || '{VA_SOUNDS}\\ProteoDPS';
  const byId = Object.fromEntries(cmds.map(c => [c.id, c]));
  const out = [], skipped = [];
  const snd = r => sounds && r && voz[r] ? [i => action(i, 'PlaySound', {ctx: dir + '\\' + voz[r], x: 100})] : [];
  for (const c of cmds) {
    if (c.off) continue;
    let acts = [];
    if (c.s) {
      for (const id of c.s) { const s = byId[id]; const a = s && s.key && keyActions(s.key, s.how, s.ms, lay); if (a) acts.push(...a, i => action(i, 'Pause', {dur: 0.6})); }
      if (!acts.length) { skipped.push(c.f[0]); continue; }
    } else {
      const a = c.key && keyActions(c.key, c.how, c.ms, lay);
      if (!a) { skipped.push(c.f[0]); continue; }
      acts = a;
    }
    out.push(command(c.f, 'ProteoDPS · ' + (c.c || 'Mías'), [...acts, ...snd(c.r)], c.min));
  }
  // Saludos y charla: frases conocidas que solo contestan, para que «hola» no se confunda con una orden
  for (const g of opts.charla || []) { const a = snd(g.r); if (a.length) out.push(command(g.f, 'ProteoDPS · Charla', a)); }
  const xml = `<?xml version="1.0"?>
<Profile xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema"><HasMB>false</HasMB><Id>${uuid()}</Id><Name>${x(opts.name || 'ProteoDPS Copiloto')}</Name><Commands>${out.join('')}</Commands><OverrideGlobal>false</OverrideGlobal><GlobalHotkeyIndex>0</GlobalHotkeyIndex><GlobalHotkeyEnabled>false</GlobalHotkeyEnabled><GlobalHotkeyValue>0</GlobalHotkeyValue><GlobalHotkeyShift>0</GlobalHotkeyShift><GlobalHotkeyAlt>0</GlobalHotkeyAlt><GlobalHotkeyCtrl>0</GlobalHotkeyCtrl><GlobalHotkeyWin>0</GlobalHotkeyWin><GlobalHotkeyPassThru>false</GlobalHotkeyPassThru><OverrideMouse>false</OverrideMouse><MouseIndex>0</MouseIndex><OverrideStop>false</OverrideStop><StopCommandHotkeyEnabled>false</StopCommandHotkeyEnabled><StopCommandHotkeyValue>0</StopCommandHotkeyValue><StopCommandHotkeyShift>0</StopCommandHotkeyShift><StopCommandHotkeyAlt>0</StopCommandHotkeyAlt><StopCommandHotkeyCtrl>0</StopCommandHotkeyCtrl><StopCommandHotkeyWin>0</StopCommandHotkeyWin><StopCommandHotkeyPassThru>false</StopCommandHotkeyPassThru><DisableShortcuts>false</DisableShortcuts><UseOverrideListening>false</UseOverrideListening><OverrideJoystickGlobal>false</OverrideJoystickGlobal><GlobalJoystickIndex>0</GlobalJoystickIndex><GlobalJoystickButton>0</GlobalJoystickButton><GlobalJoystickNumber>0</GlobalJoystickNumber><GlobalJoystickButton2>0</GlobalJoystickButton2><GlobalJoystickNumber2>0</GlobalJoystickNumber2><ReferencedProfile xsi:nil="true" /><ExportVAVersion>1.7.8</ExportVAVersion><ExportOSVersionMajor>10</ExportOSVersionMajor><ExportOSVersionMinor>0</ExportOSVersionMinor><OverrideConfidence>false</OverrideConfidence><Confidence>0</Confidence><CatchAllEnabled>false</CatchAllEnabled><CatchAllId xsi:nil="true" /><InitializeCommandEnabled>false</InitializeCommandEnabled><InitializeCommandId xsi:nil="true" /><UseProcessOverride>false</UseProcessOverride><ProcessOverrideAciveWindow>true</ProcessOverrideAciveWindow><DictationCommandEnabled>false</DictationCommandEnabled><DictationCommandId xsi:nil="true" /><EnableProfileSwitch>false</EnableProfileSwitch><CategoryGroups /><GroupCategory>false</GroupCategory><LastEditedCommand>00000000-0000-0000-0000-000000000000</LastEditedCommand><IS>0</IS><IO>0</IO><IP>0</IP><BE>0</BE><UnloadCommandEnabled>false</UnloadCommandEnabled><UnloadCommandId xsi:nil="true" /><BlockExternal>false</BlockExternal><AuthorID xsi:nil="true" /><ProductID xsi:nil="true" /><CR>0</CR><InternalID xsi:nil="true" /><PR>0</PR><CO>0</CO><OP>0</OP><CV>0</CV><PD>0</PD></Profile>`;
  return {xml, count: out.length, skipped};
}
const api = {buildVap, vk, keyActions};
if (typeof module !== 'undefined') module.exports = api; else root.ProteoVA = api;
})(this);
