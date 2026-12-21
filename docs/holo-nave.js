// 🛸 HoloNave: holograma de una nave (foto convertida en luz + burbuja de escudo + barras).
// Diseño propio de Caballeros Ignis. Sin dependencias. Uso:
//   const h = HoloNave.crear({ nombre, foto, color: '#5ff5ff' });
//   contenedor.append(h.el);
//   h.estado({ escudo: 0.5, casco: 1, escudoHp: 3700, cascoHp: 2350 });
//   h.impacto('E' | 'P' | 'D', 'escudo' | 'casco');
(() => {
  if (window.HoloNave) return;
  const CSS = `
.hn{--hn:#5ff5ff;position:relative;width:100%;max-width:440px;margin:0 auto;padding:.5rem 0 0;user-select:none}
.hn-escena{position:relative;aspect-ratio:16/11;display:grid;place-items:center;overflow:visible}
.hn-escena::before{content:"";position:absolute;inset:6% 4% 10%;pointer-events:none;border-radius:50%;
  background:repeating-linear-gradient(0deg,color-mix(in srgb,var(--hn) 9%,transparent) 0 2px,transparent 2px 5px);
  -webkit-mask:radial-gradient(ellipse at 50% 50%,#000 30%,transparent 70%);mask:radial-gradient(ellipse at 50% 50%,#000 30%,transparent 70%);
  animation:hn-barrido 5s linear infinite}
.hn-base{position:absolute;left:50%;bottom:2%;width:78%;aspect-ratio:1;transform:translate(-50%,50%) rotateX(74deg);pointer-events:none}
.hn-base svg{width:100%;height:100%;overflow:visible;animation:hn-gira 24s linear infinite}
.hn-base::after{content:"";position:absolute;inset:30%;border-radius:50%;background:radial-gradient(circle,color-mix(in srgb,var(--hn) 70%,transparent),transparent 70%);filter:blur(6px)}
.hn-haz{position:absolute;left:50%;bottom:2%;width:56%;height:72%;transform:translateX(-50%);pointer-events:none;
  background:linear-gradient(to top,color-mix(in srgb,var(--hn) 22%,transparent),transparent 85%);clip-path:polygon(38% 100%,62% 100%,100% 0,0 0);opacity:.55}
.hn-nave{position:relative;width:82%;animation:hn-flota 6s ease-in-out infinite;z-index:1}
.hn-nave img,.hn-nave svg.hn-silueta{display:block;width:100%;height:auto;
  -webkit-mask:radial-gradient(ellipse 50% 50% at 50% 50%,#000 62%,transparent 100%);mask:radial-gradient(ellipse 50% 50% at 50% 50%,#000 62%,transparent 100%);
  filter:var(--hn-filtro) drop-shadow(0 0 6px var(--hn));animation:hn-parpadeo 7s infinite}
.hn-nave svg.hn-silueta{filter:drop-shadow(0 0 6px var(--hn))}
.hn-escudo{position:absolute;inset:8% 2% 14%;border-radius:50%;pointer-events:none;z-index:2;
  border:2px solid color-mix(in srgb,var(--hn) calc(var(--hn-esc,1)*90%),transparent);
  background:radial-gradient(ellipse at 50% 50%,transparent 55%,color-mix(in srgb,var(--hn) calc(var(--hn-esc,1)*35%),transparent) 100%);
  box-shadow:0 0 calc(var(--hn-esc,1)*22px) color-mix(in srgb,var(--hn) calc(var(--hn-esc,1)*60%),transparent);
  transition:border-color .3s,background .3s,box-shadow .3s}
.hn-escudo.caido{border-style:dashed;border-color:color-mix(in srgb,#ff4d5e 45%,transparent);background:none;box-shadow:none}
.hn-escudo.golpe{animation:hn-golpe .35s ease-out}
.hn-escudo.golpe-D{--hn:#b892ff}
.hn-nave.golpe{animation:hn-sacude .3s ease-out}
.hn.muerta .hn-nave{filter:grayscale(1) brightness(.5);opacity:.45;animation:none}
.hn.muerta .hn-escena::after{content:"DESTRUIDA";position:absolute;inset:0;display:grid;place-items:center;z-index:3;font:800 clamp(1rem,4vw,1.5rem)/1 Oxanium,system-ui,sans-serif;letter-spacing:.3em;color:#ff4d5e;text-shadow:0 0 12px #ff4d5e}
.hn-nombre{text-align:center;font:700 1.05rem/1.2 Oxanium,system-ui,sans-serif;letter-spacing:.06em;color:color-mix(in srgb,var(--hn) 55%,white);text-shadow:0 0 10px var(--hn);margin:.6rem 0 .4rem}
.hn-barras{display:grid;gap:.35rem;font-size:.85rem}
.hn-barra{display:grid;grid-template-columns:4.6rem 1fr 4.8rem;align-items:center;gap:.5rem;color:color-mix(in srgb,var(--hn) 40%,#cfe)}
.hn-barra i{display:block;height:.55rem;border-radius:99px;background:rgba(255,255,255,.08);overflow:hidden;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--hn) 35%,transparent)}
.hn-barra i b{display:block;height:100%;width:100%;border-radius:inherit;transition:width .15s linear}
.hn-barra.esc i b{background:linear-gradient(90deg,var(--hn),color-mix(in srgb,var(--hn) 50%,white));box-shadow:0 0 8px var(--hn)}
.hn-barra.cas i b{background:linear-gradient(90deg,#ffb347,#ffe0a3);box-shadow:0 0 8px #ffb347}
.hn-barra.cas.baja i b{background:linear-gradient(90deg,#ff4d5e,#ff9aa4);box-shadow:0 0 8px #ff4d5e}
.hn-barra span{text-align:right;font-variant-numeric:tabular-nums;color:#eaffff}
/* Vista de foto normal */
.hn.normal .hn-haz,.hn.normal .hn-base,.hn.normal .hn-escudo,.hn.normal .hn-escena::before{display:none}
.hn.normal .hn-nave{width:100%;animation:none}
.hn-nave canvas.hn-3d{display:block;width:100%;aspect-ratio:16/10;cursor:grab}
.hn.con3d:not(.normal) .hn-nave img{display:none}
.hn.con3d:not(.normal) .hn-nave{width:100%;animation:none}
.hn.normal .hn-nave canvas.hn-3d{display:none}
.hn-3dnota{position:absolute;right:.3rem;bottom:.2rem;font-size:.65rem;opacity:.6;pointer-events:none;z-index:3}
.hn.normal .hn-3dnota{display:none}
.hn.normal .hn-nave img{filter:none;-webkit-mask:none;mask:none;border-radius:12px;animation:none}
.hn.normal.muerta .hn-nave img{filter:grayscale(1) brightness(.5)}
.hn-cambiar{position:absolute;top:.4rem;right:.4rem;z-index:4;border:1px solid var(--hn);background:#03121bee;color:#eaffff;border-radius:99px;padding:.35rem .8rem;font:700 .8rem system-ui,sans-serif;cursor:pointer;box-shadow:0 0 10px color-mix(in srgb,var(--hn) 45%,transparent)}
.hn-cambiar:hover{background:color-mix(in srgb,var(--hn) 25%,#03121b)}
.hn-escena{margin-top:1.6rem}
@keyframes hn-gira{to{transform:rotate(360deg)}}
@keyframes hn-flota{0%,100%{transform:translateY(0)}50%{transform:translateY(-5px)}}
@keyframes hn-barrido{to{background-position:0 40px}}
@keyframes hn-parpadeo{0%,95%,100%{opacity:1}96%{opacity:.55}97%{opacity:.95}98%{opacity:.6}}
@keyframes hn-golpe{0%{box-shadow:0 0 40px var(--hn),inset 0 0 40px var(--hn);border-color:#fff}100%{}}
@keyframes hn-sacude{0%{transform:translate(0)}25%{transform:translate(-3px,1px)}50%{transform:translate(3px,-1px)}100%{transform:translate(0)}}
@media (prefers-reduced-motion:reduce){.hn-base svg,.hn-nave,.hn-nave img,.hn-escena::before{animation:none}}`;
  const estilo = document.createElement('style');
  estilo.textContent = CSS;
  document.head.append(estilo);

  // Un filtro SVG por color: lo oscuro de la foto se vuelve transparente y lo claro, luz del color del holograma
  const filtros = new Map();
  let defs = null;
  function filtro(color) {
    if (filtros.has(color)) return filtros.get(color);
    const c = color.replace('#', '');
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(c.length === 3 ? c[i / 2].repeat(2) : c.slice(i, i + 2), 16) / 255);
    if (!defs) {
      defs = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      defs.setAttribute('width', '0'); defs.setAttribute('height', '0');
      defs.style.position = 'absolute';
      document.body.append(defs);
    }
    const id = `hn-f${filtros.size}`;
    defs.insertAdjacentHTML('beforeend', `<filter id="${id}" color-interpolation-filters="sRGB">
      <feColorMatrix type="matrix" values="0 0 0 0 ${r}  0 0 0 0 ${g}  0 0 0 0 ${b}  .45 .9 .2 0 -.12"/>
      <feComponentTransfer><feFuncA type="gamma" amplitude="1.5" exponent="1.25"/></feComponentTransfer>
      <feMerge><feMergeNode/><feMergeNode/></feMerge></filter>`);
    filtros.set(color, `url(#${id})`);
    return filtros.get(color);
  }

  const SILUETA = `<svg class="hn-silueta" viewBox="0 0 200 110" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round">
    <path d="M100 8 L118 44 L188 62 L188 72 L120 70 L112 96 L100 102 L88 96 L80 70 L12 72 L12 62 L82 44 Z"/>
    <path d="M100 8 L100 102 M82 44 L118 44 M80 70 L120 70 M92 30 L108 30" opacity=".55"/>
    <circle cx="100" cy="56" r="7" opacity=".7"/></svg>`;
  const ANILLOS = `<svg viewBox="-100 -100 200 200"><g fill="none" stroke="currentColor">
    <circle r="96" stroke-opacity=".5" stroke-dasharray="2 6"/><circle r="80" stroke-opacity=".8" stroke-width="1.5" stroke-dasharray="40 14 6 14"/>
    <circle r="58" stroke-opacity=".45"/><circle r="40" stroke-opacity=".7" stroke-dasharray="1 4" stroke-width="3"/></g></svg>`;
  const num = (n) => (Number.isFinite(n) ? Math.round(n).toLocaleString('es-MX') : '∞');

  function crear({ nombre = '', foto = null, fotos = [], color = '#5ff5ff', modelo = null } = {}) {
    const el = document.createElement('div');
    el.className = 'hn';
    el.style.setProperty('--hn', color);
    el.style.color = color;
    el.style.setProperty('--hn-filtro', filtro(color));
    el.innerHTML = `<button type="button" class="hn-cambiar"></button><div class="hn-escena"><div class="hn-haz"></div><div class="hn-base">${ANILLOS}</div>
      <div class="hn-nave">${SILUETA}</div><div class="hn-escudo"></div></div>
      <div class="hn-nombre"></div>
      <div class="hn-barras"><div class="hn-barra esc">Escudo<i><b></b></i><span>—</span></div><div class="hn-barra cas">Casco<i><b></b></i><span>—</span></div></div>`;
    el.querySelector('.hn-nombre').textContent = nombre;
    const nave = el.querySelector('.hn-nave');
    const escudo = el.querySelector('.hn-escudo');
    // Prueba las fotos en orden; si ninguna carga, se queda la silueta
    // foto puede ser una URL o una promesa de URL (si la foto aún se está buscando)
    let lista = [];
    const probar = (i) => {
      if (i >= lista.length) return;
      const img = new Image();
      img.alt = nombre;
      img.referrerPolicy = 'no-referrer';
      img.onload = () => { nave.querySelector('svg.hn-silueta,img')?.remove(); nave.prepend(img); };
      img.onerror = () => probar(i + 1);
      img.src = lista[i];
    };
    Promise.resolve(foto).then((f) => { lista = [f, ...fotos].filter(Boolean); probar(0); }, () => { lista = fotos.filter(Boolean); probar(0); });

    // Modelo 3D de la nave (sacado de los archivos del juego): si carga, sustituye a la foto en modo holograma
    let v3d = null, quitado = false, intentos = 0;
    const escena = el.querySelector('.hn-escena');
    const nota = document.createElement('div');
    nota.className = 'hn-3dnota';
    const cargar3d = (url) => {
      if (!url || quitado) return;
      intentos++;
      nota.textContent = 'Cargando modelo 3D…'; nota.onclick = null; nota.style.pointerEvents = ''; escena.append(nota);
      const cv = document.createElement('canvas');
      cv.className = 'hn-3d';
      cv.setAttribute('aria-label', `Modelo 3D de ${nombre}`);
      Holo3D.crear(cv, url, { color }).then((v) => {
        if (quitado) { v.parar(); return; }
        v3d = v;
        nave.querySelector('svg.hn-silueta')?.remove();
        nave.append(cv);
        el.classList.add('con3d');
        nota.textContent = 'Modelo 3D · arrastra para girar'; nota.style.opacity = '';
        v3d.destruida(el.classList.contains('muerta'));
        // si el navegador le quita el WebGL (pasa en móviles con muchos 3D abiertos), vuelve a la foto y reintenta
        v.perdido(() => {
          if (v3d === v) v3d = null;
          cv.remove(); el.classList.remove('con3d');
          if (!quitado && intentos < 3) setTimeout(() => cargar3d(url), 800); else fallo('el móvil se quedó sin memoria gráfica');
        });
      }).catch((e) => fallo(e && e.message));
      const fallo = (porque) => {
        if (quitado) return;
        nota.textContent = `No se pudo cargar el 3D${porque ? ` (${porque})` : ''} · toca aquí para reintentar`;
        nota.style.pointerEvents = 'auto'; nota.style.opacity = '1'; nota.style.cursor = 'pointer';
        nota.onclick = () => cargar3d(url);
      };
    };
    if (modelo && window.Holo3D) Promise.resolve(modelo).then(cargar3d, () => { /* sin modelo: se queda la foto */ });

    // Botón para cambiar entre holograma y foto normal (se recuerda en este dispositivo)
    const boton = el.querySelector('.hn-cambiar');
    const ponerVista = (normal) => {
      el.classList.toggle('normal', normal);
      boton.textContent = normal ? '🛸 Ver holograma' : '🖼️ Ver foto normal';
    };
    ponerVista(localStorage.getItem('hn-vista') === 'normal');
    boton.onclick = () => {
      const normal = !el.classList.contains('normal');
      try { localStorage.setItem('hn-vista', normal ? 'normal' : 'holo'); } catch { /* sin espacio */ }
      document.querySelectorAll('.hn').forEach((h) => h.dispatchEvent(new CustomEvent('hn-vista', { detail: normal })));
    };
    el.addEventListener('hn-vista', (e) => ponerVista(e.detail));
    const [bE, bC] = el.querySelectorAll('.hn-barra b');
    const [tE, tC] = el.querySelectorAll('.hn-barra span');
    const api = {
      el,
      estado({ escudo: fe = 1, casco: fc = 1, escudoHp, cascoHp } = {}) {
        fe = Math.max(0, Math.min(1, fe)); fc = Math.max(0, Math.min(1, fc));
        el.style.setProperty('--hn-esc', (0.25 + 0.75 * fe).toFixed(3));
        escudo.classList.toggle('caido', fe <= 0);
        bE.style.width = `${fe * 100}%`; bC.style.width = `${fc * 100}%`;
        tE.textContent = escudoHp == null ? `${Math.round(fe * 100)} %` : num(escudoHp);
        tC.textContent = cascoHp == null ? `${Math.round(fc * 100)} %` : num(cascoHp);
        el.querySelector('.hn-barra.cas').classList.toggle('baja', fc < 0.3);
        el.classList.toggle('muerta', fc <= 0);
        if (v3d) { v3d.destruida(fc <= 0); if (fc >= 1 && v3d.reparar) v3d.reparar(); }
        return api;
      },
      impacto(tipo = 'E', donde = 'escudo') {
        const blanco = donde === 'escudo' ? escudo : nave;
        blanco.classList.remove('golpe', 'golpe-D');
        void blanco.offsetWidth;
        blanco.classList.add('golpe');
        if (tipo === 'D') blanco.classList.add('golpe-D');
        if (v3d && donde !== 'escudo') v3d.golpe(tipo === 'D' ? 0.4 : 1);
        return api;
      },
    };
    api.quitar = () => { quitado = true; if (v3d) v3d.parar(); v3d = null; };
    return api.estado();
  }
  window.HoloNave = { crear };
})();
