// ProteoDPS 3.5: pestaña «Misiones». Datos sacados de los archivos del juego (tools/misiones_app.py → misiones.json).
(() => {
  const $ = (q, el = document) => el.querySelector(q);
  const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const num = (n, d = 0) => Number(n).toLocaleString('es-ES', { maximumFractionDigits: d, useGrouping: 'always' });
  const norm = (t) => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const leer = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
  const guardar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* sin espacio */ } };
  const SIS = ['Stanton', 'Pyro', 'Nyx'];
  const DIF = {
    0: ['Combate', ['', 'Ninguno', 'Sin riesgo de combate', 'Fácil (contra IA)', 'Normal (contra IA)', 'Difícil (contra IA) o JcJ fácil', 'Para grupo o JcJ experto', 'Zona de guerra, grupo grande']],
    1: ['Concentración', ['', 'Mínima', 'Poca', 'Rutina ligera', 'A ratos', 'Muchas cosas a la vez', 'Muy difícil tú solo', 'Imposible tú solo']],
    2: ['Riesgo', ['', 'Ninguno', 'Casi ninguno', 'Peligro mínimo', 'Puedes dañar la nave o perder carga', 'Puedes morir o perder la nave', 'Es probable que mueras', 'Sin ayuda, muerte segura']],
    3: ['Conocimientos', ['', 'Principiante', 'Andar, disparar y mobiGlas', 'Volar, atracar y viaje cuántico', 'Vuelo, combate y profesiones', 'Experto', 'Tácticas avanzadas', 'Maestro']],
  };
  const DONDE = {
    g: 'mobiGlas › Contratos, en la lista general', c: 'Terminal o tablón de carrera de la facción', n: 'Tablón de anuncios de Nyx',
    w: 'En persona con Wikelo, en su emporio', h: 'No sale en la lista: te la ofrecen o salta sola en el sitio',
  };
  const CAT = [
    ['bp', '🔧 Da planos', (m) => m.bp], ['it', '🎁 Da objetos', (m) => m.it], ['h', '📦 Con carga', (m) => m.h], ['ev', '⚡ Evento', (m) => m.ev],
    ['ca', '🏛 Tablón de carrera', (m) => m.bo === 'c'], ['no', '📌 Tablón de Nyx', (m) => m.bo === 'n'], ['wi', '🪶 Wikelo', (m) => m.bo === 'w'],
    ['ch', '🔗 Encadenada', (m) => m.pr], ['in', '🚪 De entrada', (m) => m.in || /intro/i.test(m.g[0])], ['il', '☠ Ilegal', (m) => m.il], ['sh', '👥 Para compartir', (m) => m.sh], ['on', '1️⃣ Una sola vez', (m) => m.on],
  ];
  const ORD = [['pay', 'Más dinero'], ['hora', 'Más aUEC por hora'], ['rep', 'Más reputación'], ['facil', 'Más fáciles primero'], ['dif', 'Más difíciles primero'], ['rango', 'Rango más bajo primero'], ['nom', 'Nombre']];
  const F0 = { q: '', chips: {}, sis: {}, ty: '', c: '', f: '', pmin: '', pmax: '', rmin: '', dmax: '', scu: '', caja: '', mios: false, hechas: false, ord: 'pay', vista: 'fichas' };
  let D = null, carga = null, root = null, tope = 60, L = [], abierta = -1;
  let F = { ...F0, ...leer('proteo-misiones', {}), q: '' };
  const TENGO = new Set(leer('proteo-mis-tengo', []));
  const HECHAS = new Set(leer('proteo-mis-hechas', []));
  let RANGO = leer('proteo-mis-rangos', {});

  const css = document.createElement('style');
  css.textContent = `
.ms{display:grid;gap:14px}
.ms-f summary{cursor:pointer;font:600 16px Oxanium,sans-serif;padding:4px 0}
.ms-f h3{margin:14px 0 6px;font:600 13px Oxanium,sans-serif;color:var(--mut)}
.ms-f .chips{margin:0;flex-wrap:wrap;overflow:visible;gap:6px}.ms-f .chip{height:auto;min-height:36px;padding:4px 11px;font-size:14px}.ms-f select,.ms-f input:not([type=checkbox]){width:100%;margin:0}
.ms-2{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.ms-f label.ck{display:flex;gap:8px;align-items:center;margin:8px 0;font-size:14px}.ms-f label.ck input{width:20px;height:20px;flex:none}
.chip[data-e="1"]{background:#0f3a30;border-color:#48d9a4;color:#aef5da}.chip[data-e="-1"]{background:#3a1717;border-color:#ff7a6a;color:#ffb3a8;text-decoration:line-through}
.ms-top{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:10px 0}.ms-top select{width:auto;flex:1 1 170px;margin:0}
.ms-g{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:10px}
.ms-c{display:flex;flex-direction:column;gap:8px;text-align:left;background:var(--pan2);border:1px solid var(--line);border-radius:14px;padding:12px;color:var(--ink);font:inherit;cursor:pointer}
.ms-c:hover,.ms-c:focus-visible{border-color:var(--acc)}.ms-c.ya{opacity:.55}
.ms-c b{font:600 16px/1.25 Oxanium,sans-serif;overflow-wrap:anywhere}.ms-c small{color:var(--mut);font-size:13px}
.ms-ll{font-size:13px;line-height:1.45;color:#c6d3d9}.ms-ll b{font:600 13px Oxanium,sans-serif;color:var(--acc)}
.ms-en label{display:flex;gap:10px;align-items:flex-start;cursor:pointer}.ms-en input{width:20px;height:20px;flex:none;margin:1px 0 0;accent-color:var(--acc)}.ms-en tr.ok label{opacity:.5;text-decoration:line-through}.ms-en label span{color:var(--ink);font-weight:600;font-size:15px}.ms-d .ms-en .alt{padding-left:30px;color:var(--mut);font-size:13px}.ms-en td:last-child{font-weight:600;color:#ffc36b}
.ms-t{display:flex;flex-wrap:wrap;gap:4px}.ms-t span{font-size:12px;border:1px solid var(--line);border-radius:6px;padding:1px 6px;color:#c6d3d9}
.ms-t .il{color:#ff9b8d;border-color:#7a3a33}.ms-t .bp{color:#8fd8ff;border-color:#2f5d75}.ms-t .ev{color:#ffd75f;border-color:#6d5a21}
.ms-n{margin-top:auto;display:grid;grid-template-columns:1fr auto;gap:2px 8px;font-size:13px;color:var(--mut);border-top:1px solid var(--line);padding-top:8px;font-variant-numeric:tabular-nums}
.ms-n i{font-style:normal;color:var(--ink);text-align:right}.ms-n .din{color:#ffc36b;font-weight:600}.ms-n .rp{color:#7dffa8}
.ms-tb{overflow-x:auto}.ms-tb table{width:100%;border-collapse:collapse;font-size:13px;font-variant-numeric:tabular-nums}
.ms-tb th,.ms-tb td{padding:7px 8px;border-bottom:1px solid var(--line);text-align:left;white-space:nowrap}.ms-tb td:first-child{white-space:normal;min-width:200px}
.ms-tb tbody tr{cursor:pointer}.ms-tb tbody tr:hover{background:var(--pan2)}.ms-tb .r{text-align:right}
.ms-tb button{background:none;border:0;color:inherit;font:inherit;text-align:left;padding:0;cursor:pointer}
.ms-d h3{margin:16px 0 6px;font:600 15px Oxanium,sans-serif}.ms-d table{width:100%;border-collapse:collapse;font-size:14px}.ms-d td{padding:5px 4px;border-top:1px solid var(--line);vertical-align:top}.ms-d td:last-child{text-align:right;white-space:nowrap}
.ms-d ul{margin:4px 0;padding-left:20px}.ms-pt{color:var(--acc);letter-spacing:2px}.ms-pt i{color:var(--line);font-style:normal}
.ms-or{white-space:pre-wrap;font-size:14px;color:#c6d3d9;overflow-wrap:anywhere}
.ms-lk{background:none;border:0;padding:0;color:var(--en);font:inherit;text-decoration:underline;cursor:pointer;text-align:left}
@media(min-width:1100px){.ms{grid-template-columns:320px minmax(0,1fr);align-items:start}.ms-f{position:sticky;top:80px;max-height:calc(100vh - 96px);overflow:auto;scrollbar-width:thin}}`;
  document.head.append(css);

  const pedir = (n) => (window.ProteoDatos ? window.ProteoDatos(n) : window.ProteoApp && window.ProteoApp.datos ? window.ProteoApp.datos(n) : fetch(n)).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
  const rango = (r) => (r ? D.rg[r[0]][r[1]] : '');
  const escala = (r) => { const e = D.rg[r[0]], b = e[0] === 'Not Eligible' ? 1 : 0; return `${r[1] + 1 - b}/${e.length - b}`; };
  const media = (m) => (m.df ? (m.df[1] + m.df[2] + m.df[3] + m.df[4]) / 4 : 0);
  const dinero = (m) => (m.p ? (m.pk === 'e' ? '≈ ' : '') + num(m.p) + (m.pk === 'MER' ? ' MER' : ' aUEC') : m.pk === '?' ? 'la calcula el juego' : '—');
  // Lo que hay que llevar: [nombre, cantidad, ¿en SCU?]
  const llevar = (m) => (m.bo === 'w' && m.h ? m.h.map((x) => [x[0], Math.max(x[1], x[2]), x.length > 3]) : []);
  const cant = ([, n, scu]) => (scu ? num(n) + ' SCU' : '×' + num(n));
  const sitios = (m) => (m.s.length ? m.s.map((i) => SIS[i]).join(' · ') : 'Varios sistemas');
  const repmax = (m) => (m.r ? Math.max(...m.r.map((x) => x[1])) : 0);
  function cargar() {
    return carga || (carga = pedir('misiones.json').then((j) => {
      j.m.forEach((m, i) => {
        m.i = i; m.id = m.g[0];
        m.bn = m.bp ? [...new Set(m.bp.flatMap((b) => j.pool[b[0]].map((x) => x[0])))] : [];
        m.hora = m.p && m.tm && m.pk === 'e' ? m.p / m.tm * 60 : 0;
        m.scu = m.h ? m.h.reduce((a, h) => a + (h.length > 3 ? h[2] : 0), 0) : 0;
        m.caja = m.h ? Math.max(0, ...m.h.map((h) => (h.length > 3 ? h[3] : 0))) : 0;
        m.txt = norm([m.t, m.c, m.f, m.ty, m.q, m.ev, (m.z || []).join(' '), m.s.map((s) => SIS[s]).join(' '), m.bn.join(' '), (m.it || []).map((x) => x[0]).join(' '), (m.h || []).map((x) => x[0]).join(' '), j.d[m.d]].join(' '));
      });
      D = j; return j;
    }).catch((e) => { carga = null; throw e; }));
  }
  // ¿Puedo cogerla con los rangos que he puesto?
  function puedo(m) {
    const ok = (f, r) => { const mio = RANGO[f]; return mio == null || !r || (D.rg[r[0]].length > mio && mio >= r[1]); };
    if (!ok(m.f, m.mn)) return false;
    if (m.mx && RANGO[m.f] != null && RANGO[m.f] > m.mx[1]) return false;
    const alt = {}; (m.rq || []).forEach(([f, e, n]) => { alt[f] = Math.min(alt[f] ?? 99, n); });
    return Object.entries(alt).every(([f, n]) => RANGO[f] == null || RANGO[f] >= n);
  }
  function filtrar() {
    const qs = norm(F.q).split(/\s+/).filter(Boolean), n = (v) => (v === '' || v == null ? null : +v);
    const inc = CAT.filter((c) => F.chips[c[0]] === 1), exc = CAT.filter((c) => F.chips[c[0]] === -1);
    const si = SIS.map((_, i) => i).filter((i) => F.sis[i] === 1), se = SIS.map((_, i) => i).filter((i) => F.sis[i] === -1);
    const a = n(F.pmin), b = n(F.pmax), r = n(F.rmin), d = n(F.dmax), s = n(F.scu), cj = n(F.caja);
    L = D.m.filter((m) => qs.every((w) => m.txt.includes(w)) && inc.every((c) => c[2](m)) && !exc.some((c) => c[2](m))
      && (!si.length || !m.s.length || si.some((i) => m.s.includes(i))) && !(m.s.length && se.length && m.s.every((i) => se.includes(i)))
      && (!F.ty || m.ty === F.ty) && (!F.c || m.c === F.c) && (!F.f || (m.r || []).some((x) => x[0] === F.f) || m.f === F.f)
      && (a == null || (m.p || 0) >= a) && (b == null || (m.p || 0) <= b) && (r == null || repmax(m) >= r) && (d == null || (m.df && media(m) <= d))
      && (s == null || (m.scu > 0 && m.scu <= s)) && (cj == null || (m.caja > 0 && m.caja <= cj)) && (!F.mios || puedo(m)) && (!F.hechas || !HECHAS.has(m.id)));
    const k = { pay: (m) => -(m.p || 0), hora: (m) => -m.hora, rep: (m) => -repmax(m), facil: (m) => media(m) || 99, dif: (m) => -media(m), rango: (m) => (m.mn ? m.mn[1] : 0) }[F.ord];
    if (k) L.sort((x, y) => k(x) - k(y) || x.i - y.i); else L.sort((x, y) => x.i - y.i);
  }
  const chips = (m) => {
    const o = [`<span>${esc(sitios(m))}</span>`, `<span>${esc(m.ty)}</span>`];
    if (m.ev) o.push(`<span class="ev">⚡ ${esc(m.ev)}</span>`);
    if (m.il) o.push('<span class="il">Ilegal</span>');
    if (m.pr) o.push('<span>Encadenada</span>');
    if (m.on) o.push('<span>Una vez</span>');
    if (m.en && m.en[1]) o.push(`<span>🚀 ${m.en[0] < m.en[1] ? m.en[0] + '–' : ''}${m.en[1]}</span>`);
    if (m.scu) o.push(`<span>📦 ${num(m.scu)} SCU</span>`);
    if (m.bp) o.push(`<span class="bp">🔧 ${m.bn.length} ${m.bn.length > 1 ? 'planos' : 'plano'}</span>`);
    if (m.it) o.push('<span class="bp">🎁 Objeto</span>');
    return o.join('');
  };
  const ficha = (m) => `<button type="button" class="ms-c${HECHAS.has(m.id) ? ' ya' : ''}" data-m="${m.i}"><b>${HECHAS.has(m.id) ? '✅ ' : ''}${esc(m.t)}</b><small>${esc(m.c)}</small><div class="ms-t">${chips(m)}</div>${m.bo === 'w' && m.h ? `<div class="ms-ll"><b>Hay que llevar:</b> ${llevar(m).map((x) => `${esc(x[0])}&nbsp;${cant(x)}`).join(' · ')}</div>` : ''}
    <div class="ms-n"><span>Recompensa</span><i class="din">${dinero(m)}</i>${m.r ? `<span>Reputación</span><i class="rp">+${num(repmax(m))}</i>` : ''}${m.hora ? `<span>Por hora</span><i>≈ ${num(m.hora / 1000)} k</i>` : ''}${m.df ? `<span>Dificultad</span><i>${num(media(m), 1)} / 7</i>` : ''}${m.mn ? `<span>Rango mínimo</span><i>${esc(rango(m.mn))}</i>` : ''}</div></button>`;
  const tabla = (l) => `<div class="ms-tb"><table><thead><tr><th>Misión</th><th class="r">Recompensa</th><th>Contratista</th><th>Tipo</th><th>Sistema</th><th>Rango mínimo</th><th class="r">Dificultad</th><th class="r">Reputación</th><th class="r">aUEC/h</th><th class="r">Planos</th></tr></thead><tbody>${l.map((m) => `<tr data-m="${m.i}"><td><button type="button">${HECHAS.has(m.id) ? '✅ ' : ''}${esc(m.t)}</button></td><td class="r">${dinero(m)}</td><td>${esc(m.c)}</td><td>${esc(m.ty)}${m.il ? ' ☠' : ''}</td><td>${esc(sitios(m))}</td><td>${esc(rango(m.mn)) || '—'}</td><td class="r">${m.df ? num(media(m), 1) : '—'}</td><td class="r">${m.r ? '+' + num(repmax(m)) : '—'}</td><td class="r">${m.hora ? num(m.hora) : '—'}</td><td class="r">${m.bn.length || '—'}</td></tr>`).join('')}</tbody></table></div>`;
  function lista() {
    filtrar();
    const { q, ...g } = F; guardar('proteo-misiones', g);
    $('#msN').textContent = `${num(L.length)} de ${num(D.m.length)} misiones`;
    const l = L.slice(0, tope);
    $('#msL').innerHTML = (l.length ? (F.vista === 'tabla' ? tabla(l) : `<div class="ms-g">${l.map(ficha).join('')}</div>`) : '<p class="note">Ninguna misión cumple esos filtros. Quita alguno o pulsa «Limpiar».</p>')
      + (L.length > tope ? `<p style="text-align:center"><button type="button" class="btn" id="msMas">Ver más (quedan ${num(L.length - tope)})</button></p>` : '');
    const n = Object.values(F.chips).filter(Boolean).length + Object.values(F.sis).filter(Boolean).length + ['ty', 'c', 'f', 'pmin', 'pmax', 'rmin', 'dmax', 'scu', 'caja'].filter((x) => F[x] !== '').length + (F.mios ? 1 : 0) + (F.hechas ? 1 : 0);
    $('#msNF').textContent = n ? ` (${n})` : '';
  }
  const opc = (v, cur, t0) => `<option value="">${t0}</option>` + v.map((x) => `<option${x === cur ? ' selected' : ''}>${esc(x)}</option>`).join('');
  const unicos = (f) => [...new Set(D.m.flatMap(f).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
  function escalas() { // facción -> escala de rangos que usa
    const o = {}; D.m.forEach((m) => { if (m.f && m.mn) o[m.f] = m.mn[0]; (m.rq || []).forEach(([f, e]) => { if (!(f in o)) o[f] = e; }); });
    return Object.entries(o).sort((a, b) => a[0].localeCompare(b[0], 'es'));
  }
  function montar() {
    const chip = (k, t, e, d) => `<button type="button" class="chip" data-${d}="${k}" data-e="${e || 0}" aria-label="${esc(t)}: ${e === 1 ? 'incluido' : e === -1 ? 'excluido' : 'sin filtrar'}">${t}</button>`;
    const abierto = matchMedia('(min-width:1100px)').matches || (root.firstChild && $('.ms-f details', root) && $('.ms-f details', root).open);
    const mios = $('#msR') && $('#msR').open;
    root.innerHTML = `<div class="ms"><div class="card ms-f"><details${abierto ? ' open' : ''}><summary>Filtros<span id="msNF"></span></summary>
      <p class="note" style="margin:4px 0">Toca una etiqueta para incluirla; tócala otra vez para excluirla.</p>
      <h3>Sistema</h3><div class="chips">${SIS.map((s, i) => chip(i, s, F.sis[i], 'sis')).join('')}</div>
      <h3>Categoría</h3><div class="chips">${CAT.map((c) => chip(c[0], c[1], F.chips[c[0]], 'cat')).join('')}</div>
      <h3>Tipo de misión</h3><select data-f="ty" aria-label="Tipo de misión">${opc(unicos((m) => [m.ty]), F.ty, 'Todos')}</select>
      <h3>Quién la da</h3><select data-f="c" aria-label="Quién la da">${opc(unicos((m) => [m.c]), F.c, 'Todos')}</select>
      <h3>Da reputación con</h3><select data-f="f" aria-label="Da reputación con">${opc(unicos((m) => [m.f, ...(m.r || []).map((x) => x[0])]), F.f, 'Cualquiera')}</select>
      <h3>Recompensa (aUEC)</h3><div class="ms-2"><input data-f="pmin" type="number" min="0" step="1000" inputmode="numeric" placeholder="Mínimo" aria-label="Recompensa mínima" value="${esc(F.pmin)}"><input data-f="pmax" type="number" min="0" step="1000" inputmode="numeric" placeholder="Máximo" aria-label="Recompensa máxima" value="${esc(F.pmax)}"></div>
      <div class="ms-2"><div><h3>Reputación mínima</h3><input data-f="rmin" type="number" min="0" inputmode="numeric" placeholder="Da igual" aria-label="Reputación mínima" value="${esc(F.rmin)}"></div>
      <div><h3>Dificultad máxima</h3><select data-f="dmax" aria-label="Dificultad máxima">${[['', 'Da igual'], [2, 'Hasta 2 / 7'], [3, 'Hasta 3 / 7'], [4, 'Hasta 4 / 7'], [5, 'Hasta 5 / 7'], [6, 'Hasta 6 / 7']].map(([v, t]) => `<option value="${v}"${String(F.dmax) === String(v) ? ' selected' : ''}>${t}</option>`).join('')}</select></div></div>
      <div class="ms-2"><div><h3>Carga máx. (SCU)</h3><input data-f="scu" type="number" min="0" inputmode="numeric" placeholder="La de tu nave" aria-label="Carga máxima en SCU" value="${esc(F.scu)}"></div>
      <div><h3>Caja más grande</h3><select data-f="caja" aria-label="Caja más grande">${[['', 'Da igual'], ...[1, 2, 4, 8, 16, 24, 32].map((x) => [x, 'Hasta ' + x + ' SCU'])].map(([v, t]) => `<option value="${v}"${String(F.caja) === String(v) ? ' selected' : ''}>${t}</option>`).join('')}</select></div></div>
      <label class="ck"><input type="checkbox" data-k="hechas"${F.hechas ? ' checked' : ''}> Ocultar las que ya he hecho</label>
      <label class="ck"><input type="checkbox" data-k="mios"${F.mios ? ' checked' : ''}> Solo las que puedo coger con mis rangos</label>
      <details id="msR"${mios ? ' open' : ''}><summary style="font-size:14px">🎖 Poner mis rangos</summary><p class="note">Los ves en el mobiGlas, en Reputación. Si dejas uno sin poner, no se filtra por esa facción.</p>${escalas().map(([f, e]) => `<h3>${esc(f)}</h3><select data-r="${esc(f)}" aria-label="Rango con ${esc(f)}"><option value="">Sin poner</option>${D.rg[e].map((r, i) => (r === 'Not Eligible' ? '' : `<option value="${i}"${RANGO[f] === i ? ' selected' : ''}>${esc(r)}</option>`)).join('')}</select>`).join('')}</details>
    </details></div>
    <div class="card"><h2 style="margin-top:0">Misiones</h2>
      <p class="note" style="margin-top:0">Sacadas de los archivos del juego (${esc(D.ver)}). El nombre sale en inglés, igual que en el juego. Las recompensas con ≈ son una estimación.</p>
      <input id="msQ" class="srch" type="search" placeholder="Buscar misión, plano, material o contratista" aria-label="Buscar misiones" value="${esc(F.q)}">
      <div class="ms-top"><select id="msO" aria-label="Ordenar por">${ORD.map(([k, t]) => `<option value="${k}"${F.ord === k ? ' selected' : ''}>${t}</option>`).join('')}</select>
      <div class="seg"><button type="button" data-v="fichas" aria-pressed="${F.vista !== 'tabla'}" class="${F.vista !== 'tabla' ? 'on' : ''}">Fichas</button><button type="button" data-v="tabla" aria-pressed="${F.vista === 'tabla'}" class="${F.vista === 'tabla' ? 'on' : ''}">Tabla</button></div>
      <button type="button" class="btn" id="msX">Limpiar</button><button type="button" class="btn" id="msCsv">Descargar CSV</button></div>
      <p class="note" id="msN" aria-live="polite"></p><div id="msL"></div></div></div>
    <div class="sheet" id="msS" hidden role="dialog" aria-modal="true" aria-labelledby="msST"><div><header class="row" style="justify-content:space-between"><h2 id="msST"></h2><button type="button" class="x" id="msSX" aria-label="Cerrar">×</button></header><div id="msSB" class="ms-d" style="overflow:auto"></div></div></div>`;
    lista();
  }
  // Lista de la compra de Wikelo, con casillas (se guardan en este dispositivo)
  function entrega(m) {
    const l = llevar(m); if (!l.length) return '';
    return `<h3>Qué tienes que llevar</h3><table class="ms-en">${l.map((x) => {
      const [txt, fab] = (D.ob && D.ob[x[0]]) || ['', 0], k = m.id + '|' + x[0], ok = TENGO.has(k);
      const da = D.m.filter((o) => o !== m && (o.it || []).some((y) => y[0] === x[0])), tit = [...new Set(da.map((o) => o.t))];
      const pistas = [esc(txt), fab ? `<button type="button" class="ms-lk" data-plano="${esc(x[0])}">Ver plano para fabricarlo</button>` : '',
        tit.length ? `Lo dan en: ${tit.slice(0, 5).map((t) => `<button type="button" class="ms-lk" data-ir="${esc(t)}">${esc(t)}</button>`).join(', ')}${tit.length > 5 ? ` y ${tit.length - 5} misiones más` : ''}` : ''].filter(Boolean);
      return `<tr class="${ok ? 'ok' : ''}"><td><label><input type="checkbox" data-tengo="${esc(k)}"${ok ? ' checked' : ''}><span>${esc(x[0])}</span></label>${pistas.length ? `<div class="alt">${pistas.join('<br>')}</div>` : ''}</td><td>${cant(x)}</td></tr>`;
    }).join('')}</table><p class="note">Marca lo que ya tengas: se queda guardado. Los nombres salen en inglés, igual que en el juego.</p>`;
  }
  function detalle(i) {
    const m = D.m[i]; abierta = i;
    const pt = (n) => `<span class="ms-pt" aria-hidden="true">${'●'.repeat(n)}<i>${'●'.repeat(7 - n)}</i></span>`;
    const hora = m.hora ? ` <span class="alt">· ≈ ${num(m.hora)} aUEC por hora si tardas ${num(m.tm, 1)} min</span>` : '';
    let h = `<div class="ms-t">${chips(m)}</div><p><b>${esc(m.c)}</b>${m.q ? '<br>' + esc(m.q) : ''}</p>
      <div class="row"><button type="button" class="btn${HECHAS.has(m.id) ? ' pri' : ''}" data-hecha="${i}">${HECHAS.has(m.id) ? '✅ Hecha' : 'Marcar como hecha'}</button></div>
      ${entrega(m)}<h3>Recompensa</h3>${m.bo === 'w' && !m.p ? '' : `<p style="margin:0">${dinero(m)}${hora}</p>`}`;
    if (m.pk === 'e') h += '<p class="note">Estimación: el juego la calcula con la dificultad y el tiempo previsto de la misión.</p>';
    if (m.r) h += `<table>${m.r.map(([f, n]) => `<tr><td>Reputación con ${esc(f)}</td><td class="rp">+${num(n)}</td></tr>`).join('')}</table>`;
    if (m.pn) h += `<table>${m.pn.map(([f, n]) => `<tr><td>Si no la completas, pierdes con ${esc(f)}</td><td>${num(n)}</td></tr>`).join('')}</table>`;
    if (m.it) h += `<table>${m.it.map(([n, c]) => `<tr><td>🎁 ${esc(n)}</td><td>×${num(c)}</td></tr>`).join('')}</table>`;
    if (m.bp) h += '<h3>Planos que puede dar</h3>' + m.bp.map(([p, ch]) => `<table>${D.pool[p].map(([n, pr]) => `<tr><td><button type="button" class="ms-lk" data-plano="${esc(n)}">${esc(n)}</button></td><td>${pr * ch >= 0.995 ? 'seguro' : num(pr * ch * 100, pr * ch < 0.1 ? 1 : 0) + ' %'}</td></tr>`).join('')}</table>`).join('<p class="note">Y además, uno de estos:</p>');
    h += `<h3>Dónde cogerla</h3><p style="margin:0">${esc(DONDE[m.bo] || DONDE.g)}</p><p style="margin:4px 0 0">${esc(sitios(m))}${m.z ? ' <span class="alt">· ' + esc(m.z.join(', ')) + '</span>' : ''}</p>`;
    if (m.ev) h += `<p class="note">⚡ Solo sale mientras está activo el evento${m.ev === 'Evento' ? '' : ': ' + esc(m.ev)}.</p>`;
    const rq = [];
    if (m.mn) rq.push(`Rango <b>${esc(rango(m.mn))}</b> (${escala(m.mn)}) con ${esc(m.f)}${m.mx && m.mx[1] > m.mn[1] ? `, hasta ${esc(rango(m.mx))}` : m.mx ? ' (solo en ese rango)' : ' o más'}`);
    const alt = {}; (m.rq || []).forEach(([f, e, n]) => { if (!alt[f] || n < alt[f][1]) alt[f] = [e, n]; });
    Object.entries(alt).forEach(([f, r]) => rq.push(`Rango <b>${esc(rango(r))}</b> (${escala(r)}) con ${esc(f)}`));
    (m.pr || []).forEach(([t, n]) => rq.push(`Haber completado${n > 1 ? ' ' + n + ' veces' : ''}: ${t.slice(0, 6).map((x) => `<button type="button" class="ms-lk" data-ir="${esc(x)}">${esc(x)}</button>`).join(' o ')}${t.length > 6 ? ` u otra de ${t.length - 6} más` : ''}`));
    if ((m.cs ?? 0) < 5 && m.bo !== 'w') rq.push(m.cs ? `CrimeStat ${m.cs} como máximo` : 'No tener CrimeStat');
    if (m.buy) rq.push(`Pagar ${num(m.buy)} aUEC al aceptarla`);
    if (rq.length) h += `<h3>Qué necesitas</h3><ul>${rq.map((x) => `<li>${x}</li>`).join('')}</ul>`;
    if (m.bl) h += `<p class="note">Deja de salir si ya has completado: ${esc(m.bl.slice(0, 6).join(', '))}${m.bl.length > 6 ? '…' : ''}.</p>`;
    if (m.df) h += `<h3>Dificultad · ${num(media(m), 1)} / 7</h3><table>${[0, 1, 2, 3].map((k) => `<tr><td>${DIF[k][0]}<div class="alt">${DIF[k][1][m.df[k + 1]]}</div></td><td>${pt(m.df[k + 1])} ${m.df[k + 1]}</td></tr>`).join('')}</table>`;
    if (m.en) h += `<h3>Enemigos</h3><p style="margin:0">${[m.en[1] ? `🚀 ${m.en[0] < m.en[1] ? m.en[0] + '–' : ''}${m.en[1]} ${m.en[1] > 1 ? 'naves' : 'nave'}` : '', m.en[2] ? `🪖 hasta ${m.en[2]} a pie` : ''].filter(Boolean).join(' · ')} <span class="alt">(aproximado)</span></p>`;
    if (m.h && m.bo !== 'w') {
      const u = {}; m.h.forEach((x) => { const k = JSON.stringify(x); u[k] = (u[k] || 0) + 1; });
      h += `<h3>${/Recolec|Miner|Salvam/.test(m.ty) ? 'Qué hay que entregar' : 'Carga'}</h3><table>${Object.entries(u).map(([k, n]) => { const x = JSON.parse(k), c = x[2] > x[1] ? `${num(x[1])}–${num(x[2])}` : num(Math.max(x[1], x[2])); return `<tr><td>${esc(x[0])}${x.length > 3 && x[3] > 0 ? `<div class="alt">cajas de hasta ${num(x[3])} SCU</div>` : ''}</td><td>${n > 1 ? n + ' × ' : ''}${x.length > 3 ? c + ' SCU' : '×' + c}</td></tr>`; }).join('')}</table>`;
    }
    const ex = [m.sh ? 'Se puede compartir con el grupo.' : 'No se puede compartir.', m.on ? 'Solo se puede hacer una vez.' : '', m.cd ? `Espera ${num(m.cd)} min para repetirla.` : ''].filter(Boolean);
    h += `<h3>Otros datos</h3><p style="margin:0">${ex.join(' ')}</p>`;
    if (m.x) h += '<p class="note">El juego no guarda el nombre de esta misión: el que ves está sacado de su nombre interno.</p>';
    if (D.d[m.d]) h += `<details style="margin-top:14px"><summary>Texto original del juego (en inglés)</summary><p class="ms-or">${esc(D.d[m.d])}</p></details>`;
    $('#msST').textContent = m.t; $('#msSB').innerHTML = h; $('#msSB').scrollTop = 0; $('#msS').hidden = false; document.body.style.overflow = 'hidden'; $('#msSX').focus();
  }
  function cerrar() { const s = $('#msS'); if (!s || s.hidden) return; s.hidden = true; document.body.style.overflow = ''; const b = $(`#msL [data-m="${abierta}"]`); if (b) (b.matches('tr') ? $('button', b) : b).focus({ preventScroll: true }); }
  function buscar(q, limpio = true) { if (limpio) F = { ...F0, chips: {}, sis: {}, vista: F.vista, ord: F.ord }; F.q = q; tope = 60; cerrar(); if (location.hash !== '#misiones') location.hash = 'misiones'; else { montar(); scrollTo(0, 0); } }
  function csv() {
    const c = (v) => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s) && !/^-?\d/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    const f = [['Misión', 'Contratista', 'Tipo', 'Sistema', 'Zonas', 'Legal', 'Rango mínimo', 'Dificultad', 'Reputación', 'Recompensa', 'Estimada', 'Minutos', 'SCU', 'Planos']]
      .concat(L.map((m) => [m.t, m.c, m.ty, sitios(m), (m.z || []).join(', '), m.il ? 'No' : 'Sí', rango(m.mn), m.df ? num(media(m), 2) : '', repmax(m) || '', m.p || '', m.pk === 'e' ? 'Sí' : 'No', m.tm || '', m.scu || '', m.bn.join(', ')]));
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + f.map((x) => x.map(c).join(';')).join('\r\n')], { type: 'text/csv' })); a.download = 'misiones-proteodps.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  function eventos() {
    let t = 0;
    root.addEventListener('input', (e) => {
      if (e.target.id === 'msQ') F.q = e.target.value; else if (e.target.dataset.f) F[e.target.dataset.f] = e.target.value; else return;
      clearTimeout(t); t = setTimeout(() => { tope = 60; lista(); }, 120);
    });
    root.addEventListener('change', (e) => {
      const x = e.target;
      if (x.dataset.tengo) { TENGO[x.checked ? 'add' : 'delete'](x.dataset.tengo); guardar('proteo-mis-tengo', [...TENGO]); x.closest('tr').classList.toggle('ok', x.checked); return; }
      if (x.id === 'msO') F.ord = x.value; else if (x.dataset.k) F[x.dataset.k] = x.checked;
      else if (x.dataset.r != null) { if (x.value === '') delete RANGO[x.dataset.r]; else RANGO[x.dataset.r] = +x.value; guardar('proteo-mis-rangos', RANGO); if (!F.mios && x.value !== '') { F.mios = true; $('[data-k="mios"]', root).checked = true; } } else return;
      tope = 60; lista();
    });
    root.addEventListener('click', (e) => {
      const b = e.target.closest('button,tr[data-m]'); if (e.target.id === 'msS') return cerrar(); if (!b) return;
      const d = b.dataset, gira = (o, k) => { o[k] = o[k] === 1 ? -1 : o[k] === -1 ? 0 : 1; b.dataset.e = o[k]; b.setAttribute('aria-label', b.textContent + ': ' + (o[k] === 1 ? 'incluido' : o[k] === -1 ? 'excluido' : 'sin filtrar')); tope = 60; lista(); };
      if (d.cat) gira(F.chips, d.cat); else if (d.sis) gira(F.sis, d.sis);
      else if (d.v) { F.vista = d.v; root.querySelectorAll('[data-v]').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }); lista(); }
      else if (b.id === 'msX') { F = { ...F0, chips: {}, sis: {}, vista: F.vista, ord: F.ord }; tope = 60; montar(); }
      else if (b.id === 'msCsv') csv(); else if (b.id === 'msMas') { tope += 120; lista(); } else if (b.id === 'msSX') cerrar();
      else if (d.hecha != null) { const id = D.m[+d.hecha].id; if (HECHAS.has(id)) HECHAS.delete(id); else HECHAS.add(id); guardar('proteo-mis-hechas', [...HECHAS]); lista(); detalle(+d.hecha); }
      else if (d.plano != null) { cerrar(); if (window.ProteoPlanos && window.ProteoPlanos.buscar) window.ProteoPlanos.buscar(d.plano); }
      else if (d.ir != null) { const j = D.m.findIndex((m) => m.t === d.ir); if (j >= 0) detalle(j); }
      else { const f = b.closest('[data-m]'); if (f) detalle(+f.dataset.m); }
    });
    addEventListener('keydown', (e) => { if (e.key === 'Escape') cerrar(); });
    addEventListener('hashchange', () => { if (location.hash !== '#misiones') cerrar(); });
  }
  window.ProteoMisiones = {
    mostrar() {
      root = root || $('#misRoot'); if (!root.dataset.ev) { root.dataset.ev = 1; eventos(); }
      if (D) { montar(); return; }
      root.innerHTML = '<div class="card"><p class="note">Cargando misiones…</p></div>';
      cargar().then(() => { if (location.hash === '#misiones') montar(); }).catch(() => { root.innerHTML = '<div class="card"><p class="note">No se han podido cargar las misiones. Comprueba la conexión y vuelve a entrar.</p></div>'; });
    },
    buscar,
  };
})();
