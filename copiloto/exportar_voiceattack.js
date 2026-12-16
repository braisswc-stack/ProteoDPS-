#!/usr/bin/env node
// Genera el perfil de VoiceAttack fuera de la app:
//   node copiloto/exportar_voiceattack.js [actionmaps.xml] [salida.vap] [--sin-voz] [--us]
const fs = require('fs'), path = require('path');
const D = path.join(__dirname, '..', 'docs', 'copiloto');
const VA = require(path.join(D, 'voiceattack.js'));
const args = process.argv.slice(2), flags = args.filter(a => a.startsWith('--')), pos = args.filter(a => !a.startsWith('--'));
const CAT = JSON.parse(fs.readFileSync(path.join(D, 'comandos.json'))), DEF = JSON.parse(fs.readFileSync(path.join(D, 'controles.json')));
const VOZ = JSON.parse(fs.readFileSync(path.join(D, 'voz', 'indice.json')));
const user = {};
if (pos[0]) {
  const s = fs.readFileSync(pos[0], 'utf8');
  for (const m of s.matchAll(/<action name="([^"]+)">([\s\S]*?)<\/action>/g))
    for (const r of m[2].matchAll(/<rebind input="kb\d_([^"]*)"/g)) user[m[1]] = r[1].trim();
}
const how = c => c.how || (/double_tap/.test((DEF.a[c.a] || {}).m) ? 'double' : /delayed|hold/.test((DEF.a[c.a] || {}).m || '') && !/smart/.test((DEF.a[c.a] || {}).m) ? 'hold' : 'tap');
const cmds = CAT.comandos.map(c => Object.assign({}, c, {key: c.a in user ? user[c.a] : (DEF.a[c.a] || {}).k, how: how(c)}));
const charla = (CAT.charla || []).map(g => ({f: g.f, r: CAT.respuestas[g.r]}));
const {xml, count, skipped} = VA.buildVap(cmds, VOZ, {sounds: !flags.includes('--sin-voz'), layout: flags.includes('--us') ? 'us' : 'es', charla});
fs.writeFileSync(pos[1] || 'ProteoDPS Copiloto.vap', xml);
console.log(count, 'órdenes;', Object.keys(user).length, 'teclas tuyas; sin tecla:', skipped.join(', ') || 'ninguna');
