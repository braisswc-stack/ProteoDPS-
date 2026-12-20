// ⚔️ ProteoVS: modo «VS» con hologramas para ProteoDPS.
// Dos naves frente a frente: con las armas que elijas se ve cuánto baja el escudo y el casco,
// qué armas solo bajan el escudo y cuáles se quedan cortas contra esa nave.
// Usa las mismas reglas de daño que ProteoDPS (ttk y totals) y su data.json / fotos.json.
// Necesita holo-nave.js (el holograma). Hecho por Caballeros Ignis para ProteoDPS de Braisro28.
//
// Uso dentro de ProteoDPS (ver LEEME.md):
//   ProteoVS.montar(document.querySelector('#v-vs'), { datos: D, fotos: FOTOS, foto: pic, a: S.ship, b: S.tgt, precision: S.acc });
//   ProteoVS.mostrar();   // al entrar en la pestaña (recalcula)
// Sin opciones, carga data.json y fotos.json de la misma carpeta.
(() => {
  const TN = { E: 'Energía', P: 'Balístico', D: 'Distorsión' };
  const TC = { E: '#5cc8f2', P: '#d9a066', D: '#b892ff' };
  const COLOR = { a: '#5ff5ff', b: '#ff8a5c' };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n) => (n == null || Number.isNaN(n) ? '–' : !Number.isFinite(n) ? '∞' : Math.round(n).toLocaleString('es-ES'));
  const tfmt = (s) => (!Number.isFinite(s) ? 'nunca' : s < 60 ? `${s.toFixed(1)} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`);
  const pct = (x) => `${Math.round(x * 100)} %`;

  // ---------- Las reglas de ProteoDPS (copiadas de su index.html para dar los mismos números) ----------
  function norm(r) {
    const a = (r.aE || 0) + (r.aP || 0) + (r.aD || 0) + (r.aT || 0);
    const t = r.aD >= Math.max(r.aE || 0, r.aP || 0) && r.aD > 0 ? 'D' : (r.aP || 0) > (r.aE || 0) ? 'P' : 'E';
    return { ...r, a, t };
  }
  const fits = (w, h) => {
    if (!w) return false;
    const mn = h.mn ?? h.s, rq = h.rq || [];
    if (w.s < mn || w.s > h.s) return false;
    return rq.length ? !!w.lk && rq.includes(w.lk) : !w.lk;
  };
  const dps = (w, modo) => (!w ? 0 : modo === 's' ? (w.sus ?? w.dps) : w.dps);
  // Reparte el DPS de un arma en energía, balístico y distorsión, como totals()
  function partes(w, modo) {
    const d = dps(w, modo), a = w.a || 1, o = { dps: d, E: 0, P: 0, D: 0 };
    if (!w.a) { o[w.t] = d; return o; }
    o.E = d * (w.aE ?? (w.t === 'E' ? a : 0)) / a;
    o.P = d * ((w.aP ?? (w.t === 'P' ? a : 0)) + (w.aT || 0)) / a;
    o.D = d * (w.aD ?? (w.t === 'D' ? a : 0)) / a;
    return o;
  }
  // Ritmos de daño contra un objetivo: al escudo, lo que atraviesa al casco y al casco sin escudo
  function ritmos(o, t, acc) {
    const E = o.E * acc, P = o.P * acc, D = o.D * acc, ab = t.abP;
    return {
      sr: E * (1 - t.rE) + P * ab * (1 - t.rP) + D * (1 - t.rD),
      leak: P * (1 - ab) * t.mP,
      hr: E * t.mE + P * t.mP,
    };
  }
  // Igual que ttk() de ProteoDPS, con el objetivo y la precisión como parámetros
  function ttk(o, t, acc) {
    const { sr, leak, hr } = ritmos(o, t, acc);
    if (hr <= 0) return { t: Infinity, s: Infinity };
    if (t.sh <= 0) return { t: t.hu / hr, s: 0 };
    if (sr <= 0) return { t: leak > 0 ? t.hu / leak : Infinity, s: Infinity };
    const t1 = t.sh / sr;
    if (leak * t1 >= t.hu) return { t: t.hu / leak, s: Infinity };
    return { t: t1 + (t.hu - leak * t1) / hr, s: t1 };
  }
  // Escudo y casco que le quedan al objetivo tras «seg» segundos de fuego (mismo modelo que ttk)
  function estadoEn(o, t, acc, seg) {
    const { sr, leak, hr } = ritmos(o, t, acc);
    if (t.sh <= 0) return { sh: 0, hu: Math.max(0, t.hu - hr * seg) };
    const t1 = sr > 0 ? t.sh / sr : Infinity;
    if (seg <= t1) return { sh: Math.max(0, t.sh - sr * seg), hu: Math.max(0, t.hu - leak * seg) };
    return { sh: 0, hu: Math.max(0, t.hu - leak * t1 - hr * (seg - t1)) };
  }

  // ---------- Estado ----------
  let D = null, ARMAS = new Map(), NAVES = [], FOTO = () => null, raiz = null;
  const V = { modo: 'b', acc: 60, a: null, b: null };
  const lado = (id) => ({ id, nave: null, hps: [], tor: false, holo: null });

  const nave = (id) => NAVES.find((s) => s.id === id);
  const objetivo = (s) => ({ n: s.n, sh: s.sh, hu: s.hu, abP: s.abP, rE: s.rE, rP: s.rP, rD: s.rD, mE: s.mE, mP: s.mP, ar: s.ar, rg: s.rg });
  const sinPiloto = (L) => !L.hps.some((h) => h.k !== 'T' && fits(ARMAS.get(h.w), h));
  const activo = (L, h) => L.tor || h.k !== 'T' || sinPiloto(L);

  function totales(L) {
    const o = { dps: 0, E: 0, P: 0, D: 0, armas: [] };
    for (const h of L.hps) {
      if (!activo(L, h)) continue;
      const w = ARMAS.get(h.w);
      if (!fits(w, h)) continue;
      const p = partes(w, V.modo);
      o.dps += p.dps; o.E += p.E; o.P += p.P; o.D += p.D;
      o.armas.push({ h, w, p });
    }
    return o;
  }

  // ---------- Qué le pasa a cada arma contra el objetivo ----------
  function veredicto({ w, h, p }, t, acc) {
    const r = ritmos(p, t, acc), solo = ttk(p, t, acc);
    const notas = [];
    let clase = 'bien';
    if (w.t === 'D') {
      notas.push(`Solo baja el escudo: la distorsión no daña el casco${t.rD >= 0.5 ? ` y este escudo le resiste el ${pct(t.rD)}` : ''}.`);
      clase = 'solo-escudo';
    } else if (w.t === 'E') {
      notas.push(`Primero el escudo; en el casco hace el ${pct(t.mE)}.`);
    } else {
      notas.push(`El ${pct(1 - t.abP)} pasa el escudo directo al casco (allí hace el ${pct(t.mP)}).`);
    }
    if (w.t !== 'D' && solo.t > 300) {
      clase = 'corta';
      notas.push(`⚠️ Se queda corta contra esta nave: sola tardaría ${tfmt(solo.t)}. ${w.s < h.s ? `Este anclaje admite tamaño ${h.s}: pon una más grande.` : 'Hace falta un arma más grande u otra nave.'}`);
    }
    return { r, solo, notas, clase };
  }

  // ---------- Pantalla ----------
  const CSS = `
.vs{--vs-pan:var(--pan,#172126);--vs-pan2:var(--pan2,#1e2a30);--vs-line:var(--line,#2a3940);--vs-ink:var(--ink,#e9eef0);--vs-mut:var(--mut,#93a5ad);color:var(--vs-ink)}
.vs-arena{position:relative;display:grid;grid-template-columns:1fr auto 1fr;gap:1rem;align-items:start;padding:1rem;border-radius:16px;
  background:radial-gradient(ellipse at 25% 30%,#06283a,transparent 60%),radial-gradient(ellipse at 75% 30%,#2e1408,transparent 60%),#05090c;border:1px solid var(--vs-line);overflow:hidden}
.vs-medio{display:grid;gap:.6rem;justify-items:center;align-self:center;min-width:7rem}
.vs-sello{font:800 2.2rem/1 Oxanium,system-ui,sans-serif;letter-spacing:.08em;background:linear-gradient(90deg,${COLOR.a},${COLOR.b});-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 0 10px #fff3)}
.vs-reloj{font:700 1.1rem Oxanium,system-ui,sans-serif;font-variant-numeric:tabular-nums;color:#eaffff;min-height:1.4em}
.vs-lado select,.vs-medio select{width:100%;background:var(--vs-pan2);color:var(--vs-ink);border:1px solid var(--vs-line);border-radius:10px;padding:.45rem .5rem;font:inherit;font-size:.9rem}
.vs-lado label{display:flex;gap:.4rem;align-items:center;font-size:.85rem;color:var(--vs-mut);margin:.4rem 0}
.vs-armas{display:grid;gap:.3rem;max-height:15rem;overflow:auto;padding-right:.2rem}
.vs-armas .an{display:grid;grid-template-columns:auto 1fr;gap:.4rem;align-items:center;font-size:.8rem;color:var(--vs-mut)}
.vs-armas .an.off{opacity:.45}
.vs-btn{border:0;border-radius:12px;padding:.6rem 1rem;font:700 .95rem Oxanium,system-ui,sans-serif;color:#061015;background:linear-gradient(90deg,${COLOR.a},${COLOR.b});cursor:pointer}
.vs-btn:disabled{opacity:.6}
.vs-medio .vs-mini{font-size:.78rem;color:var(--vs-mut);text-align:center}
.vs-rayos{position:absolute;inset:0;pointer-events:none;z-index:4}
.vs-rayo{position:absolute;height:4px;margin-top:-2px;border-radius:4px;transform-origin:0 50%;opacity:0;animation:vs-rayo .32s ease-out forwards}
@keyframes vs-rayo{0%{opacity:0;clip-path:inset(0 100% 0 0)}30%{opacity:1}100%{opacity:0;clip-path:inset(0 0 0 0)}}
.vs-ganador{grid-column:1/-1;text-align:center;font:800 1.15rem Oxanium,system-ui,sans-serif;letter-spacing:.06em;min-height:1.5em}
.vs-res{display:grid;grid-template-columns:1fr 1fr;gap:1rem;margin-top:1rem}
.vs-card{background:var(--vs-pan);border:1px solid var(--vs-line);border-radius:14px;padding:.9rem 1rem}
.vs-card h3{margin:0 0 .5rem;font:700 1rem Oxanium,system-ui,sans-serif}
.vs-kpi{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:.5rem;margin-bottom:.6rem}
.vs-kpi div{background:var(--vs-pan2);border-radius:10px;padding:.4rem .6rem;font-size:.78rem;color:var(--vs-mut)}
.vs-kpi b{display:block;color:var(--vs-ink);font:600 1.05rem Oxanium,system-ui,sans-serif}
.vs-arma{border-top:1px solid var(--vs-line);padding:.5rem 0;font-size:.85rem}
.vs-arma .t{display:flex;justify-content:space-between;gap:.5rem}
.vs-arma .t b{color:var(--vs-ink)}
.vs-arma p{margin:.2rem 0 0;color:var(--vs-mut)}
.vs-arma.corta p:last-child{color:#ffb4a8}
.vs-arma.solo-escudo .t b{color:${TC.D}}
.vs-pasta{display:inline-block;width:.6rem;height:.6rem;border-radius:50%;margin-right:.35rem;vertical-align:middle}
.vs-nota{font-size:.8rem;color:var(--vs-mut);margin-top:.8rem}
@media (max-width:760px){.vs-arena{grid-template-columns:1fr;padding:.75rem}.vs .hn{max-width:300px}.vs-medio{order:-1;display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:.5rem .8rem;min-width:0;width:100%}.vs-sello{font-size:1.8rem}.vs-reloj{min-width:4.5rem}.vs-medio select{width:auto}.vs-medio .vs-mini{flex-basis:100%}.vs-medio .vs-mini input{width:70%}.vs-res{grid-template-columns:1fr}}
@media (prefers-reduced-motion:reduce){.vs-rayo{animation:none}}`;

  function plantilla() {
    const opts = NAVES.map((s) => `<option value="${esc(s.id)}">${esc(s.n)}</option>`).join('');
    const ladoHtml = (k) => `<div class="vs-lado" data-lado="${k}">
      <select class="vs-nave" aria-label="Nave ${k.toUpperCase()}">${opts}</select>
      <div class="vs-holo"></div>
      <label><input type="checkbox" class="vs-tor"> Con torretas</label>
      <div class="vs-armas"></div></div>`;
    return `<div class="vs"><div class="vs-arena">${ladoHtml('a')}
      <div class="vs-medio"><div class="vs-sello">VS</div><div class="vs-reloj"></div>
        <button class="vs-btn" type="button">▶ Simular</button>
        <select class="vs-modo" aria-label="Modo de fuego"><option value="b">Ráfaga</option><option value="s">Sostenido</option></select>
        <div class="vs-mini">Precisión <b class="vs-acc-t"></b><input type="range" class="vs-acc" min="10" max="100" step="5" aria-label="Precisión"></div></div>
      ${ladoHtml('b')}<div class="vs-ganador"></div><div class="vs-rayos"></div></div>
      <div class="vs-res"><div class="vs-card" data-res="a"></div><div class="vs-card" data-res="b"></div></div>
      <p class="vs-nota">Mismas reglas que ProteoDPS: el escudo frena la energía y parte del balístico; lo que atraviesa va al casco; la distorsión no daña el casco. No cuenta misiles, recarga del escudo ni maniobras: es el tiempo con todo el fuego acertando según la precisión.</p></div>`;
  }

  const q = (L, sel) => raiz.querySelector(`[data-lado="${L.id}"] ${sel}`);
  function ponerNave(L, id) {
    const s = nave(id) || NAVES[0];
    L.nave = s;
    L.hps = (s.hp || []).map((h) => ({ ...h }));
    L.tor = false;
    q(L, '.vs-nave').value = s.id;
    q(L, '.vs-tor').checked = false;
    q(L, '.vs-tor').closest('label').hidden = !L.hps.some((h) => h.k === 'T');
    const foto = FOTO(s.id);
    if (L.holo && L.holo.quitar) L.holo.quitar();
    const modelo = window.Holo3D ? Holo3D.modelo(s.id) : null;
    L.holo = HoloNave.crear({ nombre: s.n, foto, color: COLOR[L.id], modelo });
    q(L, '.vs-holo').replaceChildren(L.holo.el);
    pintarArmas(L);
  }
  const nombreAnclaje = (h, i) => (h.k === 'T' ? `🎯 T${h.s}` : `🔫 S${h.s}`) + (h.hn ? '' : ` #${i + 1}`);
  function pintarArmas(L) {
    const caja = q(L, '.vs-armas');
    caja.innerHTML = L.hps.map((h, i) => {
      const lista = [...ARMAS.values()].filter((w) => fits(w, h)).sort((x, y) => y.s - x.s || dps(y, V.modo) - dps(x, V.modo));
      const op = lista.map((w) => `<option value="${esc(w.id)}"${w.id === h.w ? ' selected' : ''}>S${w.s} · ${esc(w.n)} · ${fmt(dps(w, V.modo))} (${w.t})</option>`).join('');
      return `<div class="an${activo(L, h) ? '' : ' off'}" title="${esc(h.hn || '')}">${nombreAnclaje(h, i)}<select data-i="${i}"><option value="">— vacío —</option>${op}</select></div>`;
    }).join('') || '<p class="vs-mini">Esta nave no lleva armas.</p>';
  }

  function calcular() {
    cancelAnimationFrame(anim);
    raiz.querySelector('.vs-btn').disabled = false;
    const A = V.a, B = V.b, acc = V.acc / 100;
    const oA = totales(A), oB = totales(B);
    const tB = objetivo(B.nave), tA = objetivo(A.nave);
    const kA = ttk(oA, tB, acc), kB = ttk(oB, tA, acc);
    tarjeta('a', A, B, oA, tB, kA, acc);
    tarjeta('b', B, A, oB, tA, kB, acc);
    A.holo.estado({ escudo: 1, casco: 1, escudoHp: tA.sh, cascoHp: tA.hu });
    B.holo.estado({ escudo: 1, casco: 1, escudoHp: tB.sh, cascoHp: tB.hu });
    raiz.querySelector('.vs-ganador').innerHTML = ganador(kA.t, kB.t);
    raiz.querySelector('.vs-reloj').textContent = '';
    return { oA, oB, tA, tB, kA, kB, acc };
  }
  function ganador(ta, tb) {
    if (!Number.isFinite(ta) && !Number.isFinite(tb)) return '<span style="color:#93a5ad">Ninguna puede destruir a la otra con estas armas.</span>';
    if (Math.abs(ta - tb) < 0.05) return '🤝 Empate: se destruyen a la vez.';
    const gana = ta < tb ? V.a : V.b, k = ta < tb ? 'a' : 'b';
    return `<span style="color:${COLOR[k]}">🏆 Gana ${esc(gana.nave.n)}</span> en ${tfmt(Math.min(ta, tb))}`;
  }
  function tarjeta(k, yo, el, o, t, kt, acc) {
    const caja = raiz.querySelector(`[data-res="${k}"]`);
    const r = ritmos(o, t, acc);
    const grupos = new Map();
    for (const a of o.armas) {
      const g = grupos.get(a.w.id) ?? { ...a, n: 0, p: { dps: 0, E: 0, P: 0, D: 0 } };
      g.n += 1; for (const c of ['dps', 'E', 'P', 'D']) g.p[c] += a.p[c];
      grupos.set(a.w.id, g);
    }
    const filas = [...grupos.values()].sort((x, y) => y.p.dps - x.p.dps).map((g) => {
      const v = veredicto(g, t, acc);
      return `<div class="vs-arma ${v.clase}"><div class="t"><span><i class="vs-pasta" style="background:${TC[g.w.t]}"></i><b>${g.n > 1 ? `${g.n} × ` : ''}${esc(g.w.n)}</b> <small>S${g.w.s} · ${TN[g.w.t]}</small></span><span>${fmt(g.p.dps)} DPS</span></div>
        <p>Al escudo ${fmt(v.r.sr)}/s · atraviesa ${fmt(v.r.leak)}/s · al casco ${fmt(v.r.hr)}/s</p>${v.notas.map((n) => `<p>${n}</p>`).join('')}</div>`;
    }).join('');
    caja.innerHTML = `<h3 style="color:${COLOR[k]}">${esc(yo.nave.n)} ➜ ${esc(el.nave.n)}</h3>
      <div class="vs-kpi"><div>DPS total<b>${fmt(o.dps)}</b></div><div>Escudo abajo en<b>${t.sh <= 0 ? '—' : Number.isFinite(kt.t) && !Number.isFinite(kt.s) ? 'no hace falta' : tfmt(kt.s)}</b></div><div>Destruida en<b>${tfmt(kt.t)}</b></div>
      <div>Al escudo<b>${fmt(r.sr)}/s</b></div><div>Al casco<b>${fmt(r.hr)}/s</b></div></div>
      ${filas || '<p class="vs-mini">Sin armas activas.</p>'}`;
  }

  // ---------- Simulación con rayos ----------
  let anim = 0;
  function simular() {
    cancelAnimationFrame(anim);
    const c = calcular();
    const fin = Math.min(c.kA.t, c.kB.t);
    if (!Number.isFinite(fin)) return;
    const real = Math.min(9, Math.max(4, fin / 4)); // dura de 4 a 9 s en pantalla
    const vel = fin / real;
    const rayos = raiz.querySelector('.vs-rayos'), reloj = raiz.querySelector('.vs-reloj');
    const boton = raiz.querySelector('.vs-btn');
    boton.disabled = true;
    const t0 = performance.now();
    let ultimo = 0;
    const paso = (ahora) => {
      const seg = Math.min(fin, ((ahora - t0) / 1000) * vel);
      const eB = estadoEn(c.oA, c.tB, c.acc, seg), eA = estadoEn(c.oB, c.tA, c.acc, seg);
      V.b.holo.estado({ escudo: c.tB.sh ? eB.sh / c.tB.sh : 0, casco: eB.hu / c.tB.hu, escudoHp: eB.sh, cascoHp: eB.hu });
      V.a.holo.estado({ escudo: c.tA.sh ? eA.sh / c.tA.sh : 0, casco: eA.hu / c.tA.hu, escudoHp: eA.sh, cascoHp: eA.hu });
      reloj.textContent = tfmt(seg);
      if (ahora - ultimo > 140) {
        ultimo = ahora;
        disparo(rayos, V.a, V.b, c.oA, eB.sh > 0);
        disparo(rayos, V.b, V.a, c.oB, eA.sh > 0);
      }
      if (seg < fin) anim = requestAnimationFrame(paso);
      else boton.disabled = false;
    };
    anim = requestAnimationFrame(paso);
  }
  function disparo(capa, de, a, o, conEscudo) {
    if (!o.dps || a.holo.el.classList.contains('muerta') || de.holo.el.classList.contains('muerta')) return;
    let x = Math.random() * o.dps, tipo = 'E';
    for (const k of ['E', 'P', 'D']) { if ((x -= o[k]) <= 0) { tipo = k; break; } }
    const caja = capa.getBoundingClientRect();
    const r1 = de.holo.el.querySelector('.hn-nave').getBoundingClientRect(), r2 = a.holo.el.querySelector('.hn-nave').getBoundingClientRect();
    const x1 = r1.left + r1.width / 2 - caja.left, y1 = r1.top + r1.height / 2 - caja.top;
    const x2 = r2.left + r2.width / 2 - caja.left + (Math.random() - 0.5) * r2.width * 0.5, y2 = r2.top + r2.height / 2 - caja.top + (Math.random() - 0.5) * r2.height * 0.4;
    const largo = Math.hypot(x2 - x1, y2 - y1), ang = Math.atan2(y2 - y1, x2 - x1);
    const rayo = document.createElement('i');
    rayo.className = 'vs-rayo';
    rayo.style.cssText = `left:${x1}px;top:${y1}px;width:${largo}px;transform:rotate(${ang}rad);background:linear-gradient(90deg,transparent,${TC[tipo]});box-shadow:0 0 8px ${TC[tipo]}`;
    capa.append(rayo);
    setTimeout(() => rayo.remove(), 400);
    a.holo.impacto(tipo, conEscudo && tipo !== 'P' ? 'escudo' : conEscudo && Math.random() < 0.5 ? 'escudo' : 'casco');
  }

  // ---------- Montaje ----------
  async function montar(el, op = {}) {
    if (!window.HoloNave) throw new Error('Falta holo-nave.js');
    raiz = el;
    D = op.datos || await fetch('data.json').then((r) => r.json());
    const fotos = op.fotos || await fetch('fotos.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
    FOTO = op.foto ? ((id) => op.foto(id) || fotos[id] || null) : ((id) => fotos[id] || null);
    ARMAS = new Map(D.w.map((w) => [w.id, norm(w)]));
    NAVES = [...D.s].sort((x, y) => x.n.localeCompare(y.n, 'es'));
    V.acc = op.precision ?? 60;
    if (!document.getElementById('vs-css')) { const s = document.createElement('style'); s.id = 'vs-css'; s.textContent = CSS; document.head.append(s); }
    el.innerHTML = plantilla();
    V.a = lado('a'); V.b = lado('b');
    ponerNave(V.a, op.a || 'AEGS_Gladius');
    ponerNave(V.b, op.b || 'AEGS_Sabre');
    const acc = el.querySelector('.vs-acc');
    acc.value = V.acc;
    el.querySelector('.vs-acc-t').textContent = `${V.acc} %`;
    acc.oninput = () => { V.acc = +acc.value; el.querySelector('.vs-acc-t').textContent = `${V.acc} %`; calcular(); };
    el.querySelector('.vs-modo').onchange = (e) => { V.modo = e.target.value; pintarArmas(V.a); pintarArmas(V.b); calcular(); };
    el.querySelector('.vs-btn').onclick = simular;
    for (const L of [V.a, V.b]) {
      q(L, '.vs-nave').onchange = (e) => { cancelAnimationFrame(anim); el.querySelector('.vs-btn').disabled = false; ponerNave(L, e.target.value); calcular(); };
      q(L, '.vs-tor').onchange = (e) => { L.tor = e.target.checked; pintarArmas(L); calcular(); };
      q(L, '.vs-armas').onchange = (e) => { const s = e.target.closest('select'); if (!s) return; L.hps[+s.dataset.i].w = s.value || null; pintarArmas(L); calcular(); };
    }
    calcular();
  }
  function mostrar() { if (raiz && V.a) calcular(); }

  window.ProteoVS = { montar, mostrar, ttk, estadoEn, ritmos };
})();
