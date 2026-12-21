// ProteoDPS 3.2: pestañas «Minería» (calculadora de rocas) y «Ranking» (naves por DPS, vida y precio).
// Usa window.ProteoApp, que expone index.html cuando ha cargado los datos.
(() => {
  const $ = (q, el = document) => el.querySelector(q);
  const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const num = (n, d = 0) => (n == null || !isFinite(n) ? '–' : Number(n).toLocaleString('es-ES', { maximumFractionDigits: d }));
  const auec = (n) => (n == null ? '—' : n >= 1e6 ? num(n / 1e6, 2) + ' M' : n >= 1e3 ? num(n / 1e3, 0) + ' k' : num(n)) + ' aUEC';
  const pedir = (n) => (window.ProteoDatos ? window.ProteoDatos(n) : fetch(n)).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
  let MIN = null, PRE = null;
  const cargarMin = () => MIN || (MIN = pedir('minar.json'));
  const cargarPre = () => PRE || (PRE = pedir('precios.json').catch(() => ({ p: {} })));

  const css = document.createElement('style');
  css.textContent = `
.mn-g{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}
.mn-g label{font-size:13px;color:var(--mut);display:flex;flex-direction:column;gap:4px}
.mn-g select,.mn-g input{margin:0}
.mn-cab{border:1px solid var(--line);border-radius:12px;padding:10px;margin-top:10px}
.mn-cab h3{margin:0 0 8px;font:600 15px Oxanium,sans-serif;display:flex;gap:8px;align-items:center;justify-content:space-between}
.mn-res{font:700 22px Oxanium,sans-serif;margin:6px 0}.mn-ok{color:#7dffa8}.mn-no{color:#ff7a6a}
.mn-bar{height:14px;border-radius:7px;background:var(--pan2);overflow:hidden;position:relative;margin:8px 0}
.mn-bar i{position:absolute;left:0;top:0;bottom:0;border-radius:7px}
.mn-mods{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}.mn-mods span{background:var(--pan2);border-radius:8px;padding:3px 8px;font-size:12px}
.mn-mods .b{color:#7dffa8}.mn-mods .m{color:#ff9a8a}
.rk-f{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;align-items:end}
.rk-f label{font-size:13px;color:var(--mut);display:flex;flex-direction:column;gap:4px}
.rk{width:100%;border-collapse:collapse;font-size:14px;font-variant-numeric:tabular-nums}
.rk th{font-weight:500;color:var(--mut);font-size:12px;text-align:right;padding:6px 4px;cursor:pointer;white-space:nowrap}
.rk th:nth-child(-n+2){text-align:left}.rk td{padding:7px 4px;border-top:1px solid var(--line);text-align:right;vertical-align:top}
.rk td:nth-child(-n+2){text-align:left}.rk td small{display:block;color:var(--mut);font-size:11px}
.rk th[aria-sort]{color:var(--acc)}.rk .acc{display:flex;gap:4px;justify-content:flex-end;margin-top:4px}
.rk .acc button{height:30px;font-size:12px;padding:0 8px}
@media(max-width:620px){.rk .opt{display:none}}`;
  document.head.append(css);

  /* ===================== MINERÍA ===================== */
  // Fórmula de la comunidad (Regolith): potencia necesaria ≈ masa × 0,2 / (1 − resistencia efectiva).
  // La resistencia efectiva es la de la roca por los modificadores del láser, los módulos y el gadget.
  const MK = 'proteo-mineria';
  let M = (() => { try { return JSON.parse(localStorage.getItem(MK)) || {}; } catch (e) { return {}; } })();
  const guardarM = () => { try { localStorage.setItem(MK, JSON.stringify(M)); } catch (e) { /* lleno */ } };
  const NOMBRE_MOD = { resistance: 'Resistencia', laser_instability: 'Inestabilidad', optimal_charge_window_size: 'Ventana óptima', optimal_charge_rate: 'Carga óptima', all_charge_rates: 'Velocidad de carga', inert_materials: 'Material inerte', shatter_damage: 'Daño al reventar', cluster_factor: 'Agrupación', catastrophic_charge_rate: 'Carga catastrófica', extraction_throughput: 'Extracción' };
  // si subir el valor es bueno para el minero
  const BUENO = { resistance: -1, laser_instability: -1, optimal_charge_window_size: 1, optimal_charge_rate: 1, all_charge_rates: 1, inert_materials: -1, shatter_damage: -1, cluster_factor: 1, catastrophic_charge_rate: -1, extraction_throughput: 1 };

  function cabezales(d) {
    const nv = d.nv.find((n) => n.id === M.nave);
    if (nv) return nv.cab.map(([s, l]) => ({ s, stock: l, fijo: /Golem/i.test(nv.id) }));
    return [{ s: M.tam || 1, stock: null }];
  }
  function estadoCab(d, i, c) {
    M.cab ??= [];
    const e = (M.cab[i] ??= {});
    const L = d.l.filter((l) => l.s === c.s);
    if (!L.some((l) => l.id === e.l)) e.l = c.stock && L.some((l) => l.id === c.stock) ? c.stock : L[0]?.id;
    if (c.fijo) e.l = c.stock;
    const las = d.l.find((l) => l.id === e.l) || L[0];
    e.mo = (e.mo || []).slice(0, las?.ms || 0);
    e.on ??= true;
    return { e, las, L };
  }
  function calcula(d) {
    const cab = cabezales(d);
    let P = 0, rMul = 1, inst = {};
    const sumar = (mods) => { for (const [k, v] of Object.entries(mods || {})) { if (k === 'resistance') rMul *= 1 + v / 100; else inst[k] = (inst[k] || 0) + v; } };
    cab.forEach((c, i) => {
      const { e, las } = estadoCab(d, i, c);
      if (!las || !e.on) return;
      let p = las.p;
      sumar(las.mod);
      for (const id of e.mo) { const mo = d.mo.find((x) => x.id === id); if (!mo) continue; p *= 1 + (mo.pw || 0); sumar(mo.mod); }
      P += p;
    });
    const g = d.g.find((x) => x.id === M.g); if (g) sumar(g.mod);
    const R = Math.min(0.99, Math.max(0, (M.res ?? 25) / 100 * rMul));
    const need = (M.masa ?? 8000) * 0.2 / (1 - R);
    return { P, R, need, inst, max: P * 5 * (1 - R), rMul };
  }
  // el mejor láser y módulos de un tamaño para la resistencia dada (los activos cuentan como encendidos)
  function mejor(d, s, res) {
    let best = null;
    const L = d.l.filter((l) => l.s === s), MO = d.mo.filter((m) => !m.roc);
    for (const l of L) {
      const combos = [[]];
      for (let k = 0; k < l.ms; k++) { const n = []; for (const c of combos) for (let j = c.length ? MO.indexOf(c[c.length - 1]) : 0; j < MO.length; j++) n.push([...c, MO[j]]); combos.splice(0, combos.length, ...n); }
      for (const c of combos) {
        let p = l.p, r = 1 + (l.mod.resistance || 0) / 100;
        for (const m of c) { p *= 1 + (m.pw || 0); r *= 1 + (m.mod.resistance || 0) / 100; }
        const sc = p * 5 * (1 - Math.min(0.99, res / 100 * r));
        if (!best || sc > best.sc) best = { sc, l, c };
      }
    }
    return best;
  }

  async function renderMin() {
    const root = $('#minRoot'); if (!root) return;
    let d;
    try { d = await cargarMin(); } catch (e) { root.innerHTML = '<div class="card"><h2>Minería</h2><p class="note">No se han podido cargar los datos de minería.</p></div>'; return; }
    const cab = cabezales(d);
    const r = calcula(d);
    const ok = r.P >= r.need, pct = r.P ? r.need / r.P * 100 : Infinity;
    const opt = (arr, cur, f = (x) => x.n) => arr.map((x) => `<option value="${esc(x.id)}"${x.id === cur ? ' selected' : ''}>${esc(f(x))}</option>`).join('');
    const modTxt = (m) => `${m.n}${m.pw ? ` (${m.pw > 0 ? '+' : ''}${Math.round(m.pw * 100)} % potencia)` : ''}${m.act ? ` · activo, ${m.usos} usos` : ''}`;
    const best = mejor(d, cab[0].s, M.res ?? 25);
    const chips = (mods) => Object.entries(mods).filter(([, v]) => v).map(([k, v]) => `<span class="${Math.sign(v) === BUENO[k] ? 'b' : 'm'}">${esc(NOMBRE_MOD[k] || k)} ${v > 0 ? '+' : ''}${num(v, 1)} %</span>`).join('');
    root.innerHTML = `<div class="card"><h2 style="margin-top:0">Calculadora de minería</h2>
      <p class="note" style="margin-top:0">Elige tu nave, láser y módulos, y escribe los datos de la roca que ves en el escáner. Te digo si la rompes y con qué. Datos de la Star Citizen Wiki (${esc(d.ver)}); el cálculo es aproximado (fórmula de la comunidad).</p>
      <div class="mn-g">
        <label>Nave<select id="mnNave"><option value="">Solo un láser</option>${opt(d.nv, M.nave)}</select></label>
        ${M.nave ? '' : `<label>Tamaño del láser<select id="mnTam">${[1, 2].map((s) => `<option${(M.tam || 1) === s ? ' selected' : ''} value="${s}">S${s}${s === 1 ? ' (Prospector, Golem)' : ' (MOLE)'}</option>`).join('')}</select></label>`}
        <label>Gadget en la roca<select id="mnG"><option value="">Ninguno</option>${opt(d.g, M.g)}</select></label>
      </div>
      ${cab.map((c, i) => { const { e, las, L } = estadoCab(d, i, c); return `<div class="mn-cab"><h3><span>${cab.length > 1 ? `Cabezal ${i + 1}` : 'Láser'} · S${c.s}</span>${cab.length > 1 ? `<label class="note" style="display:flex;gap:6px;align-items:center;margin:0"><input type="checkbox" data-on="${i}" ${e.on ? 'checked' : ''} style="width:auto;height:auto"> disparando</label>` : ''}</h3>
        <div class="mn-g"><label>Láser<select data-las="${i}" ${c.fijo ? 'disabled' : ''}>${opt(L, e.l, (l) => `${l.n} · ${num(l.p)} potencia · ${l.ms} módulo${l.ms === 1 ? '' : 's'}`)}</select></label>
        ${Array.from({ length: las?.ms || 0 }, (_, k) => `<label>Módulo ${k + 1}<select data-mo="${i}.${k}"><option value="">Ninguno</option>${opt(d.mo.filter((m) => !m.roc), e.mo[k], modTxt)}</select></label>`).join('')}</div>
        ${las ? `<div class="mn-mods">${chips(las.mod)}</div>` : ''}</div>`; }).join('')}
    </div>
    <div class="card"><h2 style="margin-top:0">La roca</h2>
      <div class="mn-g">
        <label>Masa (kg)<input id="mnMasa" type="number" inputmode="numeric" min="0" step="100" value="${M.masa ?? 8000}"></label>
        <label>Resistencia (%)<input id="mnRes" type="number" inputmode="decimal" min="0" max="99" step="1" value="${M.res ?? 25}"></label>
      </div>
      <div class="mn-res ${ok ? 'mn-ok' : 'mn-no'}">${!r.P ? 'Enciende al menos un láser' : ok ? '✔ La rompes' : '✘ No la rompes'}</div>
      <div class="mn-bar"><i style="width:${Math.min(100, pct)}%;background:${ok ? (pct > 85 ? '#ffd75f' : '#7dffa8') : '#ff7a6a'}"></i></div>
      <div class="tinfo">
        <div>Potencia necesaria<b>${num(r.need)}</b>${r.P ? num(pct) + ' % de la tuya' : ''}</div>
        <div>Tu potencia<b>${num(r.P)}</b>${cab.length > 1 ? 'sumando los cabezales que disparan' : 'con módulos'}</div>
        <div>Resistencia real<b>${num(r.R * 100, 1)} %</b>${r.rMul !== 1 ? `×${num(r.rMul, 2)} por tu equipo` : 'sin cambios'}</div>
        <div>Roca más grande que rompes<b>${num(r.max)} kg</b>con esta resistencia</div>
      </div>
      ${ok && pct > 85 ? '<p class="note">Vas muy justo: entra despacio en la zona verde y vigila la inestabilidad.</p>' : ''}
      ${!ok && r.P ? `<p class="note">Prueba con un gadget que baje la resistencia (Sabir −50 %, OptiMax −25 %), un módulo activo de potencia (Surge, Forel, Stampede) o ${cab.length > 1 ? 'más cabezales disparando' : 'que te ayude otra nave'}.</p>` : ''}
      ${Object.keys(r.inst).length ? `<div class="lab" style="margin-top:10px">Otros efectos de tu equipo</div><div class="mn-mods">${chips(r.inst)}</div>` : ''}
      ${best && !cab[0].fijo ? `<p class="note" style="margin-bottom:0">🏆 Para S${cab[0].s} con ${num(M.res ?? 25)} % de resistencia, lo que más masa rompe es <b>${esc(best.l.n)}</b>${best.c.length ? ' con ' + best.c.map((m) => esc(m.n) + (m.act ? ' (activo)' : '')).join(' + ') : ''}: hasta ${num(best.sc)} kg por cabezal. <button class="btn" id="mnBest" style="height:32px;margin-left:4px">Usar</button></p>` : ''}
    </div>
    <div class="card"><h2 style="margin-top:0">¿Dónde mino…?</h2>
      <input id="mnQ" class="srch" type="search" placeholder="Mineral: quantainium, laranite, gold…" value="${esc(M.q || '')}">
      <div id="mnDonde" class="note"></div></div>`;
    donde();
  }
  async function donde() {
    const el = $('#mnDonde'), q = (M.q || '').trim().toLowerCase(); if (!el) return;
    if (!q) { el.textContent = 'Escribe un mineral y te digo en qué planetas, lunas y cinturones sale, y con qué (nave, ROC o a mano).'; return; }
    try {
      const PL = await window.ProteoPlanos.load();
      const k = Object.keys(PL.mine).filter((n) => n.includes(q) || q.includes(n)).slice(0, 3);
      if (!k.length) { el.textContent = 'No encuentro ese mineral.'; return; }
      const METODO = { nave: 'con nave', roc: 'con ROC', mano: 'a mano' };
      el.innerHTML = k.map((n) => PL.mine[n].slice(0, 2).map((r) => { const L = [...r[4]].sort((a, b) => b[2] - a[2]).slice(0, 10);
        return `<p style="margin:8px 0 2px;color:var(--ink)"><b>${esc(r[0])}</b> · ${num(r[1], 0)}–${num(r[2], 0)} % de la roca</p>${L.map((l) => `${esc(l[0])} <small>(${METODO[l[1]] || l[1]}, ${num(l[2], 1)} %)</small>`).join(' · ')}`; }).join('')).join('');
    } catch (e) { el.textContent = 'No se han podido cargar los datos de los minerales.'; }
  }
  document.addEventListener('change', (e) => {
    const t = e.target; if (!t.closest || !t.closest('#minRoot')) return;
    if (t.id === 'mnNave') { M.nave = t.value; M.cab = []; }
    else if (t.id === 'mnTam') { M.tam = +t.value; M.cab = []; }
    else if (t.id === 'mnG') M.g = t.value;
    else if (t.dataset.las) { M.cab[+t.dataset.las].l = t.value; M.cab[+t.dataset.las].mo = []; }
    else if (t.dataset.mo) { const [i, k] = t.dataset.mo.split('.').map(Number); M.cab[i].mo[k] = t.value || null; M.cab[i].mo = M.cab[i].mo.map((x) => x || null); }
    else if (t.dataset.on) M.cab[+t.dataset.on].on = t.checked;
    else return;
    guardarM(); renderMin();
  });
  let tmr;
  document.addEventListener('input', (e) => {
    const t = e.target; if (!t.closest || !t.closest('#minRoot')) return;
    if (t.id === 'mnMasa' || t.id === 'mnRes') {
      M[t.id === 'mnMasa' ? 'masa' : 'res'] = Math.max(0, +t.value || 0); guardarM();
      clearTimeout(tmr); tmr = setTimeout(() => { const a = document.activeElement?.id, pos = document.activeElement?.selectionStart; renderMin().then(() => { const el = a && document.getElementById(a); if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch (x) { /* number */ } } }); }, 350);
    } else if (t.id === 'mnQ') { M.q = t.value; guardarM(); clearTimeout(tmr); tmr = setTimeout(donde, 250); }
  });
  document.addEventListener('click', async (e) => {
    if (e.target.id !== 'mnBest') return;
    const d = await cargarMin(), cab = cabezales(d), b = mejor(d, cab[0].s, M.res ?? 25);
    if (!b) return;
    M.cab = cab.map(() => ({ l: b.l.id, mo: b.c.map((m) => m.id), on: true })); guardarM(); renderMin();
  });

  /* ===================== RANKING ===================== */
  const RK = 'proteo-ranking';
  let F = (() => { try { return JSON.parse(localStorage.getItem(RK)) || {}; } catch (e) { return {}; } })();
  F.orden ??= 'valor'; F.max ??= ''; F.soloJuego ??= true; F.q ??= '';
  const guardarF = () => { try { localStorage.setItem(RK, JSON.stringify(F)); } catch (e) { /* lleno */ } };
  const ORDEN = { valor: 'DPS por millón', dps: 'DPS', vida: 'Escudo + casco', precio: 'Precio', vidaValor: 'Vida por millón' };
  async function renderRk() {
    const root = $('#rkRoot'), A = window.ProteoApp; if (!root || !A) return;
    const pre = (await cargarPre()).p || {};
    const S = A.S, D = A.D;
    const filas = D.s.map((s) => {
      const hp = A.stockHps(s.id);
      let o = A.totals(hp, (h) => S.tur || h.k !== 'T');
      if (!o.dps) o = A.totals(hp, () => true);
      const p = pre[s.id] || {}, vida = (s.sh || 0) + (s.hu || 0);
      return { s, dps: o.dps, vida, p, valor: p.c ? o.dps / (p.c / 1e6) : null, vidaValor: p.c ? vida / (p.c / 1e6) : null };
    });
    const q = F.q.trim().toLowerCase(), max = +String(F.max).replace(/\D/g, '') || 0;
    let L = filas.filter((f) => (!F.soloJuego || f.p.c) && (!max || (f.p.c && f.p.c <= max)) && (!q || (f.s.n + ' ' + (f.s.role || '') + ' ' + (f.s.m || '')).toLowerCase().includes(q)));
    const k = F.orden;
    L.sort((a, b) => (k === 'precio' ? (a.p.c ?? Infinity) - (b.p.c ?? Infinity) : (b[k] ?? -1) - (a[k] ?? -1)));
    const tot = L.length; L = L.slice(0, 120);
    const th = (id, t, cls = '') => `<th data-o="${id}" class="${cls}"${k === id ? ' aria-sort="descending"' : ''}>${t}${k === id ? ' ▾' : ''}</th>`;
    root.innerHTML = `<div class="card"><h2 style="margin-top:0">Ranking de naves</h2>
      <p class="note" style="margin-top:0">Con su armamento de serie, en modo ${S.mode === 's' ? 'sostenido' : 'ráfaga'}${S.tur ? ' y con torretas' : ''}. Precios del juego en aUEC (UEX vía Star Citizen Wiki, ${esc((await cargarPre()).fecha || '')}). Toca una columna para ordenar.</p>
      <div class="rk-f">
        <label>Presupuesto máximo (aUEC)<input id="rkMax" inputmode="numeric" placeholder="Sin límite" value="${esc(F.max)}"></label>
        <label>Ordenar por<select id="rkOrden">${Object.entries(ORDEN).map(([v, t]) => `<option value="${v}"${v === k ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
        <label>Buscar<input id="rkQ" class="srch" type="search" placeholder="Nave, fabricante o rol" value="${esc(F.q)}"></label>
        <label style="flex-direction:row;align-items:center;gap:8px"><input id="rkJuego" type="checkbox" style="width:auto;height:auto" ${F.soloJuego ? 'checked' : ''}> Solo las que se compran en el juego</label>
      </div>
      <p class="note">${tot} naves${tot > 120 ? ' (se ven las 120 primeras)' : ''}.</p>
      <div style="overflow-x:auto"><table class="rk"><thead><tr><th>#</th><th>Nave</th>${th('dps', 'DPS')}${th('vida', 'Vida', 'opt')}${th('precio', 'Precio')}${th('valor', 'DPS/M')}</tr></thead>
      <tbody>${L.map((f, i) => `<tr><td>${i + 1}</td><td><b>${esc(f.s.n)}</b><small>${esc(f.s.role || '')}${f.p.cd ? ' · ' + esc(f.p.cd[0]) : ''}${f.p.a ? ` · alquiler ${auec(f.p.a)}/día` : ''}</small>
        <div class="acc" style="justify-content:flex-start"><button class="btn" data-eq="${esc(f.s.id)}">Equipar</button><button class="btn" data-tg="${esc(f.s.id)}">Objetivo</button></div></td>
        <td>${num(f.dps)}</td><td class="opt">${num(f.vida)}<small>${num(f.s.sh)} + ${num(f.s.hu)}</small></td><td>${f.p.c ? auec(f.p.c) : f.p.usd ? `<small>solo pledge</small>$${f.p.usd}` : '—'}</td><td>${f.valor ? num(f.valor) : '—'}</td></tr>`).join('')}</tbody></table></div></div>`;
  }
  document.addEventListener('change', (e) => {
    const t = e.target; if (!t.closest || !t.closest('#rkRoot')) return;
    if (t.id === 'rkOrden') F.orden = t.value; else if (t.id === 'rkJuego') F.soloJuego = t.checked; else return;
    guardarF(); renderRk();
  });
  document.addEventListener('input', (e) => {
    const t = e.target; if (!t.closest || !t.closest('#rkRoot')) return;
    if (t.id !== 'rkMax' && t.id !== 'rkQ') return;
    F[t.id === 'rkMax' ? 'max' : 'q'] = t.value; guardarF();
    clearTimeout(tmr); tmr = setTimeout(() => { const a = t.id, pos = t.selectionStart; renderRk().then(() => { const el = document.getElementById(a); if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch (x) { /* */ } } }); }, 350);
  });
  document.addEventListener('click', (e) => {
    const t = e.target.closest && e.target.closest('#rkRoot [data-o],#rkRoot [data-eq],#rkRoot [data-tg]'); if (!t) return;
    if (t.dataset.o) { F.orden = t.dataset.o; guardarF(); renderRk(); }
    else if (t.dataset.eq) window.ProteoApp.abrirNave(t.dataset.eq);
    else if (t.dataset.tg) { window.ProteoApp.contra(t.dataset.tg); t.textContent = '✔ Objetivo'; }
  });

  function ruta() {
    const v = location.hash.slice(1);
    if (v === 'mineria') renderMin();
    else if (v === 'ranking' && window.ProteoApp) renderRk();
  }
  addEventListener('hashchange', ruta);
  const espera = setInterval(() => { if (window.ProteoApp) { clearInterval(espera); ruta(); } }, 200);
})();
