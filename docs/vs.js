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
    return rq.length ? (!!w.lk && rq.includes(w.lk)) || !!(w.xl && w.xl.some((t) => rq.includes(t))) : !w.lk;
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
    const op = (l) => l.map((s) => `<option value="${esc(s.id)}">${esc(s.n)}</option>`).join('');
    const opts = op(NAVES.filter((s) => s.wk == null)) + `<optgroup label="Wikelo">${op(NAVES.filter((s) => s.wk != null))}</optgroup>`;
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

const CSS3=".ig-bar,.ig-track,.ig-report header,.ig-opts{display:flex;align-items:center;gap:10px;flex-wrap:wrap}\n.ig-bar,.ig-report,.ig-track{background:#0b1821;color:#deebf0;padding:14px;border:1px solid #29434f;border-radius:14px;margin:10px 0;font-size:14px}\n.ig-bar strong,.ig-report header b{color:#ffb764;letter-spacing:.09em;margin-right:auto}\n.ig-bar strong span,.ig-phase,.ig-report strong{color:#7ee6ef}\n.ig-bar button,.ig-report button,.ig-bar select,.ig-bar summary{color:#e1f1f5;background:#142832;border:1px solid #345462;border-radius:9px;font-size:14px;padding:10px;cursor:pointer}\n.ig-bar label,.ig-opts label{display:flex;align-items:center;gap:6px}\n.ig-bar input,.ig-track input,.ig-acc input{accent-color:#59d6eb}\n.ig-track input,.ig-acc input{min-width:40px;flex:1}\n.ig-track{font-variant-numeric:tabular-nums;flex-wrap:nowrap}\n.ig-bar .ig-vol{width:82px}\n.ig-bar details[open]{width:100%}.ig-opts{padding:12px 0 0;gap:14px}\n.ig-phase,.ig-credit{font-size:12px;text-align:center}\n.ig-report>div{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}\n.ig-report article{background:#11232f;border-radius:12px;padding:14px;overflow-wrap:anywhere}\n.ig-report h2,.ig-report h3{margin:12px 0;font-size:20px}\n.ig-report p,.ig-report small,.ig-report li{line-height:1.5;color:#c3d4df}\n.ig-report small{display:block;margin-top:12px}\n.ig-report ul{padding-left:16px}\n.vs .vs-rayo[data-type=P]{height:5px;background:repeating-linear-gradient(90deg,#ffbb60 0 12px,transparent 12px 29px)!important;box-shadow:none!important}\n.vs .vs-rayo[data-type=D]{height:18px;background:#d495ff!important;clip-path:polygon(0 39%,24% 10%,39% 60%,60% 20%,84% 74%,100% 40%,83% 98%,61% 40%,40% 88%,25% 29%,0 65%);animation:igfade .34s ease-out forwards}\n.ig-particle{position:absolute;top:50%;left:50%;pointer-events:none;z-index:5;width:12px;height:5px;background:#ffb13a;box-shadow:0 0 12px #ff5520}\n.ig-particle.arc{width:15%;height:9%;background:#a9ffff;clip-path:polygon(0 40%,40% 10%,35% 58%,100% 25%,25% 80%,30% 27%)}\n.ig-particle.ig-wave{inset:15%;width:70%;height:70%;border-radius:50%;background:radial-gradient(ellipse,#ffffda,#ff741e90 34%,transparent 70%)}\n.ig-burning .hn-nave:after,.ig-burning .hn-nave:before{content:'';position:absolute;left:38%;top:35%;width:20%;height:44%;border-radius:50%;pointer-events:none;background:radial-gradient(ellipse at bottom,#ffe48e,#ff5d1999 34%,#5f585588 54%,transparent 71%);animation:igsmoke 1s infinite ease-out}\n.ig-burning .hn-nave:after{left:62%;animation-delay:-.5s}\n@keyframes igsmoke{to{opacity:0;transform:translate(18%,-90%) scale(1.35)}}\n@keyframes igfade{to{opacity:0}from{opacity:1}}\n@media(max-width:760px){.ig-report>div{grid-template-columns:1fr}.ig-bar{gap:6px}.ig-track{position:sticky;bottom:0;z-index:8}.vs-lado{min-width:0}.vs .vs-arena{grid-template-columns:minmax(0,1fr)}.vs-armas .an{min-width:0}.vs-armas select{min-width:0}}\r\n.ig-report[hidden],.ig-credit[hidden]{display:none!important}.ig-report header{position:static;background:none;padding:0;height:auto}.ig-report .ig-png,.ig-report .ig-copy{font-size:13px}\r\n";
  // Ignis Battle Engine · V3. Se ejecuta en el ámbito de ProteoVS.
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
  const opt=window.IgnisPrefs={hex:true,escudo:true,impactos:!reduced,dano:true,arco:!reduced,humo:!reduced,explosion:!reduced,tiros:!reduced,lenta:!reduced,ligero:matchMedia('(max-width:760px)').matches,bucle:false,sonido:false,credito:false}
  const one=s=>raiz.querySelector(s)
  const round=n=>Number(n.toFixed(2))
  const time=n=>Number.isFinite(n)?round(n)+' s':'sin destrucción'
  let run=false,frame=0,clock=0,prev=0,shot=-1,loop=0,ctx,vol,duel,ready=false
  const pa={a:60,b:60}
  function sound(kind){
    if(!opt.sonido||!ctx||ctx.state!=='running')return
    const [freq,end,dur,type,gain]={
      E:[1080,165,.13,'sine',.14],P:[160,36,.075,'triangle',.25],D:[440,920,.16,'sine',.11],
      esc:[290,95,.09,'sine',.12],alarma:[630,610,.29,'triangle',.2],boom:[112,22,.85,'sawtooth',.21],fin:[480,960,.4,'sine',.17]
    }[kind]
    const t=ctx.currentTime,o=ctx.createOscillator(),g=ctx.createGain()
    o.type=type;o.frequency.setValueAtTime(freq,t);o.frequency.exponentialRampToValueAtTime(end,t+dur)
    g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(gain,t+.01);g.gain.exponentialRampToValueAtTime(.0001,t+dur)
    o.connect(g).connect(vol);o.start();o.stop(t+dur+.01)
  }
  function setup(){
    ready=true
    const style=document.createElement('style')
    style.textContent=CSS3;document.head.append(style)
    const options={escudo:'Escudo 3D',hex:'Hexágonos',impactos:'Ondas y chispas',dano:'Casco rojo',arco:'Descarga eléctrica',humo:'Humo y fuego',explosion:'Explosión',tiros:'Proyectiles',lenta:'Final a cámara lenta',bucle:'Repetición automática',ligero:'Modo ligero',credito:'Crédito a Caballeros Ignis'}
    one('.vs-mini').remove()
    for(const k of ['a','b']){
      const node=q(V[k],'.vs-nave')
      pa[k]=Math.max(0,Math.min(100,Math.round(V.acc)))
      node.insertAdjacentHTML('afterend',`<label class="ig-acc">Precisión ${k.toUpperCase()} <input aria-label="Precisión ${k.toUpperCase()}" class="ig-${k}" type="range" min="0" max="100" value="${pa[k]}"><b>${pa[k]} %</b></label>`)
      one('.ig-'+k).oninput=e=>{pa[k]=+e.target.value;e.target.nextElementSibling.textContent=pa[k]+' %';calcular()}
    }
    one('.vs-arena').insertAdjacentHTML('beforebegin',`<div class="ig-bar"><strong>IGNIS <span> / VS</span></strong>
    <button class="ig-swap">⇄ Intercambiar</button><button class="ig-zero">Reiniciar</button>
    <select aria-label="Velocidad" class="ig-speed">${[.25,.5,1,2,4].map(v=>'<option '+(v===1?'selected':'')+' value="'+v+'">×'+v+'</option>').join('')}</select>
    <label><input type="checkbox" class="ig-audio"> Sonido</label><input aria-label="Volumen" class="ig-vol" type="range" min="0" max="100" value="25">
    <details><summary>Efectos y colores</summary><div class="ig-opts">${Object.entries(options).map(([k,l])=>'<label><input type="checkbox" data-opt="'+k+'" '+(opt[k]?'checked':'')+'>'+l+'</label>').join('')}
    <label>Equipo A <input type="color" value="${COLOR.a}" data-color="a"></label>
    <label>Equipo B <input type="color" value="${COLOR.b}" data-color="b"></label></div></details></div>`)
    one('.vs-btn').insertAdjacentHTML('afterend','<span class="ig-phase"></span>')
    one('.vs-arena').insertAdjacentHTML('afterend',`<div class="ig-track"><span>0 s</span><input class="ig-time" type="range" min="0" max="10000" step="1" value="0" aria-label="Tiempo de combate"><span></span></div><div class="ig-credit" hidden>Caballeros Ignis · Efectos de combate para ProteoDPS</div><div class="ig-report" hidden></div>`)
    one('.ig-time').oninput=e=>{pause();clean();clock=duel.limit*e.target.value/10000;paint(true);labels();if(clock>=duel.limit)report()}
    one('.ig-zero').onclick=calcular
    one('.ig-swap').onclick=()=>{
      const A=snapshot(V.a),B=snapshot(V.b)
      restore('a',B);restore('b',A);calcular()
    }
    one('.ig-audio').onchange=e=>{
      opt.sonido=e.target.checked
      if(opt.sonido&&!ctx){
        try{ctx=new AudioContext();vol=ctx.createGain();vol.connect(ctx.destination)}
        catch{opt.sonido=e.target.checked=false;e.target.disabled=true;return}
      }
      if(opt.sonido)ctx.resume()
      volume()
    }
    function volume(){if(vol)vol.gain.value=opt.sonido?one('.ig-vol').value/100:0}
    one('.ig-vol').oninput=volume
    one('.ig-opts').onchange=e=>{
      const k=e.target.dataset.opt,col=e.target.dataset.color
      if(col){COLOR[col]=e.target.value;restore(col,snapshot(V[col]));calcular();return}
      if(!k)return
      opt[k]=e.target.checked
      one('.ig-credit').hidden=!opt.credito
      if(!opt.bucle)clearTimeout(loop)
      clean();paint(true);if(clock>=duel.limit)report()
    }
    document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()})
    window.addEventListener('hashchange',()=>{if(location.hash!=='#vs')pause()})
  }
  function snapshot(l){return {id:l.nave.id,hps:l.hps.map(h=>({...h})),tor:l.tor,acc:pa[l.id]}}
  function restore(k,s){
    const l=V[k];ponerNave(l,s.id);l.hps=s.hps;l.tor=s.tor
    q(l,'.vs-tor').checked=s.tor;pa[k]=s.acc
    const a=one('.ig-'+k);a.value=s.acc;a.nextElementSibling.textContent=s.acc+' %';pintarArmas(l)
  }
  function calcular(){
    if(!ready)return
    pause();clean();clock=0
    const pair=['a','b'].map(k=>{
      const side=V[k],target=V[k==='a'?'b':'a'],o=totales(side),t=objetivo(target.nave),acc=pa[k]/100
      const kill=ttk(o,t,acc),rates=ritmos(o,t,acc)
      tarjeta(k,side,target,o,t,kill,acc)
      return {side,target,o,t,acc,kill,rates}
    })
    const [a,b]=pair,fin=Math.min(a.kill.t,b.kill.t)
    const limit=Number.isFinite(fin)?Math.max(fin,.00001):30
    duel={pair,limit,fin,rate:limit/Math.min(9,Math.max(4,limit/4)),winner:ganador(a.kill.t,b.kill.t)}
    one('.ig-time').nextElementSibling.textContent=time(limit)
    one('.vs-ganador').innerHTML=duel.winner
    paint(true);labels()
    return duel
  }
  function labels(){
    one('.vs-btn').textContent=run?'Ⅱ Pausar':clock>=duel.limit?'↻ Repetir':clock>0?'▶ Continuar':'▶ Simular'
    one('.ig-phase').textContent=!Number.isFinite(duel.fin)?'Vista de 30 s':run&&slow()?'Cámara lenta':run?'En combate':clock>=duel.limit?'Finalizado':clock?'Pausa':''
  }
  function clean(){
    one('.ig-report').hidden=true;shot=-1
    raiz.querySelectorAll('.ig-particle,.vs-rayo').forEach(x=>x.remove())
    for(const l of [V.a,V.b]){l.holo.el.classList.remove('ig-burning');l.holo.el.querySelectorAll('.golpe').forEach(n=>n.classList.remove('golpe'))}
  }
  function pause(){clearTimeout(loop);cancelAnimationFrame(frame);run=false;if(duel)labels()}
  function simular(){
    if(run){pause();return}
    if(clock>=duel.limit){clean();clock=0;paint(true)}
    clearTimeout(loop);run=true;prev=performance.now();labels();frame=requestAnimationFrame(advance)
  }
  function slow(){return opt.lenta&&Number.isFinite(duel.fin)&&clock>=duel.limit-Math.min(1,duel.limit*.23)}
  function advance(now){
    if(!run)return
    if(!raiz.isConnected||!raiz.getClientRects().length){pause();return}
    const dt=Math.min(.25,Math.max(0,(now-prev)/1000));prev=now
    clock=Math.min(duel.limit,clock+dt*duel.rate*Number(one('.ig-speed').value)*(slow()?.34:1))
    paint(false,now)
    if(clock>=duel.limit){
      pause();report();if(Number.isFinite(duel.fin))sound('fin')
      if(opt.bucle)loop=setTimeout(simular,2800)
    }else{labels();frame=requestAnimationFrame(advance)}
  }
  function state(d,t){
    const r=estadoEn(d.o,d.t,d.acc,t)
    if(t>=d.kill.t)r.hu=0
    return r
  }
  function paint(jump,now=0){
    const fire=!jump&&(shot<0||now-shot>(opt.ligero?255:155))
    opt.salto=jump
    for(const d of duel.pair){
      const h=d.target.holo,st=state(d,clock),hp=d.t.hu?st.hu/d.t.hu:0,sh=d.t.sh?st.sh/d.t.sh:0
      h.estado({escudo:sh,casco:hp,escudoHp:st.sh,cascoHp:st.hu})
      h.el.classList.toggle('ig-burning',opt.humo&&hp>0&&hp<=.32)
      if(!jump){
        if(d.sh>0&&sh<=0){if(opt.arco)burst(h,'arc');sound('esc')}
        if(d.hp>.25&&hp<=.25&&hp>0)sound('alarma')
        if(d.hp>0&&hp<=0){if(opt.explosion)burst(h,'boom');sound('boom')}
        if(fire&&hp>0&&d.o.dps&&d.acc>0){
          const type=disparo(one('.vs-rayos'),d.side,d.target,d.o,sh>0)
          if(type)sound(type)
        }
      }
      d.sh=sh;d.hp=hp
    }
    opt.salto=false
    if(fire)shot=now
    one('.vs-reloj').textContent=tfmt(clock)
    one('.ig-time').value=Math.round(10000*clock/duel.limit)
  }
  function burst(h,kind){
    const stage=h.el.querySelector('.hn-escena'),arc=kind==='arc',n=opt.ligero?7:20
    for(let i=0;i<n;i++){
      const p=document.createElement('i'),angle=2*Math.PI*i/n
      p.className='ig-particle '+kind
      stage.append(p)
      const dist=stage.clientWidth*(.2+Math.random()*.25)
      const delta='translate('+Math.cos(angle)*dist+'px,'+Math.sin(angle)*dist*.62+'px)'
      p.animate(arc?[{transform:delta+' rotate('+angle+'rad)',opacity:1},{transform:delta+' rotate('+(angle+.4)+'rad)',opacity:0}]:[{transform:'scale(1.5)',opacity:1},{transform:delta+' rotate(250deg) scale(.2)',opacity:0}],{duration:arc?420:850,easing:'ease-out'}).onfinish=()=>p.remove()
    }
    if(!arc){
      const wave=document.createElement('i');wave.className='ig-particle ig-wave';stage.append(wave)
      wave.animate([{opacity:.9,transform:'scale(.1)'},{opacity:0,transform:'scale(1.5)'}],650).onfinish=()=>wave.remove()
    }
  }


  function analysis(d,rival){
    let minimum='No alcanza con esta configuración'
    for(let i=1;i<=100;i++){
      const t=ttk(d.o,d.t,i/100).t
      if(Number.isFinite(t)&&t<rival.kill.t&&rival.kill.t-t>=.05){minimum=i+' %';break}
    }
    const aim=state(d,duel.limit),left=state(rival,duel.limit)
    const shieldTime=d.rates.sr>0?Math.min(duel.limit,d.t.sh/d.rates.sr):d.t.sh?duel.limit:0
    const groups=new Map()
    for(const {w,p} of d.o.armas){
      const r=ritmos(p,d.t,d.acc)
      const g=groups.get(w.id)||{name:w.n,n:0,damage:0,spent:0}
      g.n++;g.damage+=(r.sr+r.leak)*shieldTime+r.hr*(duel.limit-shieldTime)
      g.spent+=p.dps*d.acc*duel.limit;groups.set(w.id,g)
    }
    let best=d.kill.t,suggestion='Ningún cambio individual compatible reduce el tiempo.'
    for(const [idx,h] of d.side.hps.entries()){
      if(!activo(d.side,h))continue
      for(const w of ARMAS.values()){
        if(!fits(w,h)||w.id===h.w)continue
        const copy={...d.side,hps:d.side.hps.map((item,i)=>i===idx?{...item,w:w.id}:item)}
        const t=ttk(totales(copy),d.t,d.acc).t
        if(t<best-.001){best=t;suggestion='Anclaje '+(idx+1)+' · '+w.n+(w.n.includes('(S'+w.s+')')?'':' (S'+w.s+')')+' → '+time(t)+(Number.isFinite(d.kill.t)?' · ahorra '+time(d.kill.t-t):'')}
      }
    }
    const bullets=Array.from(groups.values()).sort((a,b)=>a.damage/a.n-b.damage/b.n).map(g=>
      '<li>'+g.n+' × '+esc(g.name)+' · '+fmt(g.damage)+' puntos efectivos · '+fmt(Math.max(0,g.spent-g.damage))+' sin aplicar</li>').join('')
    const hp=rival.t.hu?left.hu/rival.t.hu:0,shield=rival.t.sh?left.sh/rival.t.sh:0
    const issue=!d.o.dps?'No hay armas activas.':!d.acc?'Precisión nula.':!d.rates.hr?'No hay daño directo al casco.':
      aim.sh>0&&aim.hu===0?'La penetración destruyó el casco antes de agotar el escudo.':
      aim.sh>0?'El escudo rival resistió el intercambio.':shieldTime>duel.limit*.5?'Más de la mitad del duelo se empleó en agotar el escudo rival.':'El fuego alcanzó el casco sin escudo durante '+time(duel.limit-shieldTime)+'.'
    const lines=[d.side.nave.n,fmt(d.o.dps)+' DPS · '+pct(d.acc)+' de precisión','Escudo '+pct(shield)+' · Casco '+pct(hp),'Tiempo para destruir al rival: '+time(d.kill.t),'Mínimo para ganar: '+minimum]
    return {lines,html:'<article><h3>'+esc(lines[0])+'</h3><strong>'+lines[2]+'</strong><p>'+lines.slice(1).filter((_,i)=>i!==1).join('<br>')+'</p><p>'+issue+'</p><p><b>Alternativa</b> · '+esc(suggestion)+'</p><ul>'+bullets+'</ul></article>'}
  }
  function report(){
    const panel=one('.ig-report'),[a,b]=duel.pair
    const scores=[analysis(a,b),analysis(b,a)]
    const gap=Math.abs(a.kill.t-b.kill.t),winner=one('.vs-ganador').textContent
    const w=a.kill.t<b.kill.t?a:b,l=w===a?b:a
    const lead=!Number.isFinite(duel.fin)?'Sin destrucción posible. Se muestran 30 s de exposición.':gap<.05?'Empate según el margen de 0,05 s de ProteoDPS.':
      (Number.isFinite(gap)?'Ventaja de '+time(gap)+' entre los tiempos de destrucción. ':'El rival no puede destruir el objetivo. ')+
      (w.rates.leak>0&&w.kill.s===Infinity?'La penetración fue suficiente para destruir el casco con escudo activo.':
      'Daño por segundo al casco sin escudo, ajustado por precisión y defensas: '+fmt(w.rates.hr)+' frente a '+fmt(l.rates.hr)+'.')
    panel.hidden=false
    panel.innerHTML='<header><b>INFORME DE COMBATE · '+(V.modo==='s'?'SOSTENIDO':'RÁFAGA')+'</b><button class="ig-copy">Copiar para Discord</button><button class="ig-png">Tarjeta PNG</button></header><h2>'+esc(winner)+'</h2><p>'+lead+'</p><div>'+scores.map(x=>x.html).join('')+'</div><small>Los puntos efectivos suman escudo y casco. Sin aplicar estima la diferencia con el daño que acierta, antes de las resistencias. Las alternativas cambian un anclaje y usan las compatibilidades del VS. La precisión mínima se busca en pasos de 1 % con el rival fijo.</small>'
    const lines=['IGNIS VS · ProteoDPS · '+(V.modo==='s'?'Sostenido':'Ráfaga'),winner,...scores.flatMap(x=>x.lines)]
    one('.ig-copy').onclick=async e=>{
      const text=lines.join('\n')
      try{await navigator.clipboard.writeText(text);e.target.textContent='Copiado'}
      catch{const box=document.createElement('textarea');box.value=text;panel.append(box);box.select()}
    }
    one('.ig-png').onclick=()=>{

      const cv=document.createElement('canvas');cv.width=1200;cv.height=670
      const g=cv.getContext('2d')
      const gradient=g.createLinearGradient(0,0,1200,650)
      gradient.addColorStop(0,'#122c3a');gradient.addColorStop(.52,'#081018');gradient.addColorStop(1,'#271812')
      g.fillStyle=gradient;g.fillRect(0,0,1200,670)
      function textAt(text,x,y,size,color,max=1090,bold=false){
        g.font=(bold?'700 ':'500 ')+size+'px system-ui';g.fillStyle=color;g.fillText(text,x,y,max)
      }
      textAt('IGNIS   /   PROTEO DPS      +      '+(V.modo==='s'?'SOSTENIDO':'RÁFAGA'),52,66,23,'#ffb15e',1080,true)
      textAt(winner.replace('🏆 ',''),52,145,50,'#f0f9fd',1096,true)
      scores.forEach(({lines},i)=>{
        const x=52+i*558,accent=i?COLOR.b:COLOR.a
        g.fillStyle='#101e29';g.fillRect(x,192,536,360)
        g.fillStyle=accent;g.fillRect(x,192,536,5)
        textAt(lines[0],x+24,252,33,accent,488,true)
        textAt(lines[1],x+24,298,24,'#c7d9e1',488)
        textAt(lines[2],x+24,362,26,'#ffffff',488,true)
        textAt(lines[3],x+24,435,21,'#d1dbe5',488)
        textAt(lines[4],x+24,485,21,'#d1dbe5',488)
      })
      textAt('Simulación de combate    /    '+(D.ver||'ProteoDPS')+'    /    '+time(duel.limit),52,620,22,'#b5c7d6')
      const link=document.createElement('a');link.download='Ignis-VS.png';link.href=cv.toDataURL();link.click()
    }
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
    rayo.dataset.type=tipo; if(opt.tiros)capa.append(rayo);
    setTimeout(() => rayo.remove(), 400);
    if(opt.impactos)a.holo.impacto(tipo, conEscudo && tipo !== 'P' ? 'escudo' : conEscudo && Math.random() < 0.5 ? 'escudo' : 'casco');
    return tipo;
  }

  // ---------- Montaje ----------
  async function montar(el, op = {}) {
    if (!window.HoloNave) throw new Error('Falta holo-nave.js');
    if(ready){pause();V.a.holo.quitar();V.b.holo.quitar();duel=null;ready=false}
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
    setup();
    el.querySelector('.vs-modo').onchange = (e) => { V.modo = e.target.value; pintarArmas(V.a); pintarArmas(V.b); calcular(); };
    el.querySelector('.vs-btn').onclick = simular;
    for (const L of [V.a, V.b]) {
      q(L, '.vs-nave').onchange = (e) => { pause(); el.querySelector('.vs-btn').disabled = false; ponerNave(L, e.target.value); calcular(); };
      q(L, '.vs-tor').onchange = (e) => { L.tor = e.target.checked; pintarArmas(L); calcular(); };
      q(L, '.vs-armas').onchange = (e) => { const s = e.target.closest('select'); if (!s) return; L.hps[+s.dataset.i].w = s.value || null; pintarArmas(L); calcular(); };
    }
    calcular();
  }
  function mostrar() { if (raiz && V.a) calcular(); }

  window.ProteoVS = { montar, mostrar, ttk, estadoEn, ritmos };
})();
