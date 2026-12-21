// Holo3D: pinta en 3D, como holograma, el modelo de una nave (.pnv, sacado de los archivos del juego
// con tools/glb_holo.py). WebGL 1, sin dependencias. Uso:
//   const v = await Holo3D.crear(canvas, 'modelos/AEGS_Gladius.pnv', { color: '#5ff5ff' });
//   v.golpe(); v.destruida(true); v.parar();
(() => {
  if (window.Holo3D) return;
  const VS = `attribute vec3 p;attribute vec3 n;uniform mat4 mvp;uniform mat3 nm;uniform vec3 esc,ori;
varying vec3 vn,vq;varying float vy;void main(){vec3 q=ori+(p+32768.)*esc;vq=q;vn=normalize(nm*n);vy=q.y;gl_Position=mvp*vec4(q,1.);}`;
  const FS = `precision mediump float;varying vec3 vn,vq;varying float vy;uniform vec3 col;uniform float t,flash,muerta,alto;uniform vec4 hp[8];uniform vec2 hv[8];
void main(){vec3 nn=normalize(vn);float fr=pow(1.-abs(nn.z),2.2);float luz=(.05+.3*max(nn.y,0.)+.12*abs(nn.x)+.9*fr)*.62;
float scan=.82+.18*sin(vy/alto*140.-t*3.);float barrido=(1.-smoothstep(0.,.06,abs(fract(vy/alto*.5-t*.12)-.5)-.44))*.6;
vec3 c=col*(luz*scan+barrido);float g=0.,b=0.;for(int i=0;i<8;i++){float k=1.-smoothstep(0.,hp[i].w+.0001,distance(vq,hp[i].xyz));g+=k*hv[i].x;b+=k*hv[i].y;}float bb=clamp(b,0.,1.);float ember=pow(max(0.,sin(t*9.+vq.x*61.)*sin(t*7.+vq.z*53.+vq.y*29.)),3.);c=mix(c,c*.12+vec3(1.,.85,.4)*ember*.9,bb);c+=vec3(1.,1.,.75)*g*1.6;c=mix(c,vec3(1.,.35,.25)*luz,flash);c*=1.-.3*muerta;c=min(c,vec3(1.));gl_FragColor=vec4(c,max(c.r,max(c.g,c.b)));}`;

  const cache = new Map();
  // Los modelos de más de 65535 vértices se parten en trozos con índices de 16 bits:
  // así funcionan también en móviles sin la extensión OES_element_index_uint
  function trocear(pos, nor, ind) {
    const P = new Int16Array(pos.buffer, pos.byteOffset, pos.byteLength >> 1);
    const trozos = [], mapa = new Int32Array(P.length / 3).fill(-1);
    let i = 0;
    while (i < ind.length) {
      const usados = [], loc = [];
      while (i < ind.length) {
        let nuevos = 0;
        for (let k = 0; k < 3; k++) if (mapa[ind[i + k]] < 0) nuevos++;
        if (usados.length + nuevos > 65535) break;
        for (let k = 0; k < 3; k++) {
          const v = ind[i + k];
          if (mapa[v] < 0) { mapa[v] = usados.length; usados.push(v); }
          loc.push(mapa[v]);
        }
        i += 3;
      }
      const tp = new Int16Array(usados.length * 3), tn = new Uint8Array(usados.length * 4);
      usados.forEach((v, j) => { tp[j * 3] = P[v * 3]; tp[j * 3 + 1] = P[v * 3 + 1]; tp[j * 3 + 2] = P[v * 3 + 2]; tn.set(nor.subarray(v * 4, v * 4 + 4), j * 4); mapa[v] = -1; });
      trozos.push({ pos: tp, nor: tn, ind: new Uint16Array(loc), nt: loc.length / 3 });
    }
    return trozos;
  }

  // Descomprime gzip: con DecompressionStream si el navegador lo tiene; si no, con un inflate propio
  async function gunzip(b) {
    if (window.DecompressionStream) {
      try { return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); } catch { /* prueba el propio */ }
    }
    return inflar(b);
  }
  function inflar(src) {
    let o = 10; const fl = src[3];
    if (fl & 4) o += 2 + (src[o] | (src[o + 1] << 8));
    if (fl & 8) while (src[o++]);
    if (fl & 16) while (src[o++]);
    if (fl & 2) o += 2;
    const n = src[src.length - 4] | (src[src.length - 3] << 8) | (src[src.length - 2] << 16) | (src[src.length - 1] << 24) >>> 0;
    const out = new Uint8Array(n >>> 0); let op = 0, bb = 0, bc = 0;
    const bit = (c) => { while (bc < c) { bb |= src[o++] << bc; bc += 8; } const v = bb & ((1 << c) - 1); bb >>>= c; bc -= c; return v; };
    const arbol = (lens) => { const cnt = new Uint16Array(16), sym = new Uint16Array(lens.length); for (const l of lens) cnt[l]++; cnt[0] = 0; const offs = new Uint16Array(16); for (let i = 1; i < 16; i++) offs[i] = offs[i - 1] + cnt[i - 1]; lens.forEach((l, s) => { if (l) sym[offs[l]++] = s; }); return { cnt, sym }; };
    const dec = (t) => { let code = 0, first = 0, idx = 0; for (let l = 1; l < 16; l++) { code |= bit(1); const c = t.cnt[l]; if (code - c < first) return t.sym[idx + code - first]; idx += c; first += c; first <<= 1; code <<= 1; } throw new Error('gzip roto'); };
    const LB = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258], LE = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
    const DB = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577], DE = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
    let fijoL = null, fijoD = null, fin = 0;
    while (!fin) {
      fin = bit(1); const tipo = bit(2);
      if (tipo === 0) { bb = 0; bc = 0; const len = src[o] | (src[o + 1] << 8); o += 4; out.set(src.subarray(o, o + len), op); o += len; op += len; continue; }
      let tl, td;
      if (tipo === 1) {
        if (!fijoL) { const l = new Uint8Array(288); l.fill(8, 0, 144); l.fill(9, 144, 256); l.fill(7, 256, 280); l.fill(8, 280); fijoL = arbol(l); fijoD = arbol(new Uint8Array(30).fill(5)); }
        tl = fijoL; td = fijoD;
      } else {
        const hl = bit(5) + 257, hd = bit(5) + 1, hc = bit(4) + 4, ORD = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
        const cl = new Uint8Array(19); for (let i = 0; i < hc; i++) cl[ORD[i]] = bit(3);
        const tc = arbol(cl), lens = new Uint8Array(hl + hd);
        for (let i = 0; i < hl + hd;) { const s = dec(tc); if (s < 16) lens[i++] = s; else if (s === 16) { const p = lens[i - 1]; for (let r = 3 + bit(2); r--;) lens[i++] = p; } else if (s === 17) i += 3 + bit(3); else i += 11 + bit(7); }
        tl = arbol(lens.subarray(0, hl)); td = arbol(lens.subarray(hl));
      }
      for (;;) {
        const s = dec(tl);
        if (s < 256) out[op++] = s;
        else if (s === 256) break;
        else { const l = LB[s - 257] + bit(LE[s - 257]), ds = dec(td), d = DB[ds] + bit(DE[ds]); for (let k = 0; k < l; k++, op++) out[op] = out[op - d]; }
      }
    }
    return out;
  }

  async function bajar(url) {
    if (cache.has(url)) return cache.get(url);
    const pr = (async () => {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`modelo ${r.status}`);
      let b = new Uint8Array(await r.arrayBuffer());
      if (b[0] === 0x1f && b[1] === 0x8b) b = await gunzip(b);
      const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
      if (String.fromCharCode(b[0], b[1], b[2], b[3]) !== 'PNV1') throw new Error('modelo no válido');
      const nv = dv.getUint32(4, true), nt = dv.getUint32(8, true);
      const lo = [0, 1, 2].map((i) => dv.getFloat32(12 + 4 * i, true)), hi = [0, 1, 2].map((i) => dv.getFloat32(24 + 4 * i, true));
      let o = 36;
      const pos = b.slice(o, o + nv * 6); o += nv * 6; o += (4 - (o % 4)) % 4;
      const nor = b.slice(o, o + nv * 4); o += nv * 4;
      const u32 = nv > 65535;
      const ind = b.slice(o, o + nt * 3 * (u32 ? 4 : 2));
      return { nv, nt, lo, hi, trozos: u32 ? trocear(pos, nor, new Uint32Array(ind.buffer, ind.byteOffset, nt * 3)) : [{ pos, nor, ind, nt }] };
    })();
    cache.set(url, pr);
    pr.catch(() => cache.delete(url));
    return pr;
  }

  const hex = (c) => { const m = /^#?([0-9a-f]{6})$/i.exec(c || '') ; const v = m ? parseInt(m[1], 16) : 0x5ff5ff; return [(v >> 16) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255]; };
  const mul = (a, b) => { const r = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; r[i * 4 + j] = s; } return r; };
  const rotY = (a) => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); };
  const rotX = (a) => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); };

  // Prepara WebGL con el modelo y devuelve pintar(w, h, yaw, pitch, t, flash, muerta)
  function motor(canvas, m, color, extra = {}) {
    const gl = canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true, ...extra });
    if (!gl) throw new Error('sin WebGL');
    const sh = (tipo, src) => { const s = gl.createShader(tipo); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const pg = gl.createProgram();
    gl.attachShader(pg, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pg, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pg);
    gl.useProgram(pg);
    const U = {}; for (const k of ['mvp', 'nm', 'esc', 'ori', 'col', 't', 'flash', 'muerta', 'alto', 'hp', 'hv']) U[k] = gl.getUniformLocation(pg, k);
    const buf = (tipo, datos) => { const b = gl.createBuffer(); gl.bindBuffer(tipo, b); gl.bufferData(tipo, datos, gl.STATIC_DRAW); return b; };
    const ap = gl.getAttribLocation(pg, 'p'), an = gl.getAttribLocation(pg, 'n');
    gl.enableVertexAttribArray(ap); gl.enableVertexAttribArray(an);
    const trozos = m.trozos.map((z) => ({ bp: buf(gl.ARRAY_BUFFER, z.pos), bn: buf(gl.ARRAY_BUFFER, z.nor), bi: buf(gl.ELEMENT_ARRAY_BUFFER, z.ind), n: z.nt * 3 }));
    const dibujarTodo = () => {
      for (const z of trozos) {
        gl.bindBuffer(gl.ARRAY_BUFFER, z.bp); gl.vertexAttribPointer(ap, 3, gl.SHORT, false, 6, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, z.bn); gl.vertexAttribPointer(an, 3, gl.BYTE, true, 4, 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, z.bi);
        gl.drawElements(gl.TRIANGLES, z.n, gl.UNSIGNED_SHORT, 0);
      }
    };
    // centra la nave en el origen y la escala para que quepa
    const tam = m.hi.map((h, i) => h - m.lo[i]);
    const R = (Math.max(...tam) / 2) * 1.08 || 1;
    gl.uniform3f(U.esc, ...tam.map((t) => t / 65535 / R));
    gl.uniform3f(U.ori, ...m.lo.map((l, i) => (l - (m.lo[i] + m.hi[i]) / 2) / R));
    gl.uniform3f(U.col, ...hex(color));
    gl.uniform1f(U.alto, tam[1] / R || 1);
    gl.enable(gl.DEPTH_TEST); gl.clearColor(0, 0, 0, 0);
    const esc = tam.map((t) => t / 65535 / R), ori = m.lo.map((l, i) => (l - (m.lo[i] + m.hi[i]) / 2) / R);
    // un punto al azar de la superficie (para los impactos)
    const punto = () => {
      const z = m.trozos[Math.floor(Math.random() * m.trozos.length)];
      const P = new Int16Array(z.pos.buffer, z.pos.byteOffset, z.pos.byteLength >> 1), v = Math.floor(Math.random() * (P.length / 3));
      return [0, 1, 2].map((i) => ori[i] + (P[v * 3 + i] + 32768) * esc[i]);
    };
    const HP = new Float32Array(32), HV = new Float32Array(16);
    function pintar(w, h, yaw, pitch, t, flash, muerta, marcas = []) {
      HP.fill(0); HV.fill(0);
      marcas.slice(0, 8).forEach((k, i) => { HP.set([...k.p, k.r], i * 4); HV.set([k.f, k.b], i * 2); });
      gl.uniform4fv(U.hp, HP); gl.uniform2fv(U.hv, HV);
      gl.viewport(0, 0, w, h);
      const asp = w / h, f = 1 / Math.tan(0.42), cerca = 0.1, lejos = 10, d = 2.15;
      const P = new Float32Array([f / asp, 0, 0, 0, 0, f, 0, 0, 0, 0, (lejos + cerca) / (cerca - lejos), -1, 0, 0, (2 * lejos * cerca) / (cerca - lejos), 0]);
      const V = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, -d, 1]);
      const M = mul(rotX(pitch), rotY(yaw));
      gl.uniformMatrix4fv(U.mvp, false, mul(P, mul(V, M)));
      gl.uniformMatrix3fv(U.nm, false, new Float32Array([M[0], M[1], M[2], M[4], M[5], M[6], M[8], M[9], M[10]]));
      gl.uniform1f(U.t, t); gl.uniform1f(U.flash, flash); gl.uniform1f(U.muerta, muerta);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      // 1) solo profundidad, 2) color sumado: se ve la piel exterior brillando, sin el lío de dentro
      gl.disable(gl.BLEND); gl.colorMask(false, false, false, false); gl.depthFunc(gl.LESS);
      dibujarTodo();
      gl.colorMask(true, true, true, true); gl.depthFunc(gl.LEQUAL); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      dibujarTodo();
    }
    return { gl, pintar, punto };
  }

  async function crear(canvas, url, { color = '#5ff5ff' } = {}) {
    const m = await bajar(url);
    const { gl, pintar, punto } = motor(canvas, m, color);
    const marcas = [];
    let yaw = 0.7, pitch = 0.32, vivo = true, visible = true, flash = 0, muerta = 0, arrastre = null, ult = 0, quieto = 0;
    const t0 = performance.now();
    function dibujar(ahora) {
      if (!vivo) return;
      requestAnimationFrame(dibujar);
      if (!visible) return;
      const dt = Math.min(0.1, (ahora - (ult || ahora)) / 1000); ult = ahora;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
      if (!w || !h) return;
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      if (!arrastre && ahora > quieto) yaw += dt * 0.35;
      flash = Math.max(0, flash - dt * 3);
      for (const k of marcas) k.f = Math.max(0, k.f - dt * 2.5);
      pintar(w, h, yaw, pitch, (ahora - t0) / 1000, flash * 0.35, muerta, marcas);
    }
    requestAnimationFrame(dibujar);
    let alPerder = null;
    canvas.addEventListener('webglcontextlost', (e) => { if (vivo && alPerder) { e.preventDefault(); alPerder(); } });

    // girar con el dedo o el ratón
    canvas.style.touchAction = 'pan-y';
    canvas.addEventListener('pointerdown', (e) => { arrastre = { x: e.clientX, y: e.clientY, yaw, pitch }; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', (e) => {
      if (!arrastre) return;
      yaw = arrastre.yaw + (e.clientX - arrastre.x) * 0.012;
      pitch = Math.max(-1.2, Math.min(1.2, arrastre.pitch + (e.clientY - arrastre.y) * 0.008));
    });
    const soltar = () => { arrastre = null; quieto = performance.now() + 2500; };
    canvas.addEventListener('pointerup', soltar); canvas.addEventListener('pointercancel', soltar);
    let io = null;
    if (window.IntersectionObserver) { io = new IntersectionObserver((es) => { visible = es[0].isIntersecting; }); io.observe(canvas); }
    return {
      // impacto en un punto de la nave: brilla y deja la zona quemada (cuanto más golpes, más se quema)
      golpe(fuerza = 1) {
        flash = 1;
        // los golpes se concentran en pocas zonas, que se van quemando
        const p = punto();
        let k = marcas.length >= 3 && Math.random() < 0.65 ? marcas[Math.floor(Math.random() * marcas.length)]
          : marcas.find((x) => Math.hypot(x.p[0] - p[0], x.p[1] - p[1], x.p[2] - p[2]) < x.r * 0.8);
        if (!k) {
          if (marcas.length >= 8) marcas.sort((a, b) => a.b - b.b).shift();
          k = { p, r: 0.16 + Math.random() * 0.1, f: 0, b: 0 }; marcas.push(k);
        }
        k.f = 1; k.b = Math.min(1, k.b + 0.22 * fuerza);
      },
      reparar() { marcas.length = 0; },
      destruida(si) { muerta = si ? 1 : 0; },
      parar() { vivo = false; if (io) io.disconnect(); const e = gl.getExtension('WEBGL_lose_context'); if (e) e.loseContext(); },
      triangulos: m.nt,
      perdido(fn) { alPerder = fn; },
    };
  }

  // Busca el modelo de una nave: primero junto a la app y si no, en la web de ProteoDPS
  const BASES = ['', 'https://braisswc-stack.github.io/ProteoDPS-/'];
  // El índice se vuelve a pedir si falta la nave (por si se guardó uno viejo o a medias)
  let indice = null, pedido = 0;
  const leerIndice = (fresco) => (async () => {
    for (const b of BASES) {
      try {
        const r = await fetch(b + 'modelos/index.json', fresco ? { cache: 'reload' } : {});
        if (r.ok) { const mapa = await r.json(); if (mapa && Object.keys(mapa).length) return { base: b, mapa }; }
      } catch { /* siguiente */ }
    }
    return { base: '', mapa: {} };
  })();
  async function modelo(id) {
    if (!indice) { indice = leerIndice(false); pedido = Date.now(); }
    let { base, mapa } = await indice;
    if (!mapa[id] && Date.now() - pedido > 3000) {
      pedido = Date.now(); indice = leerIndice(true);
      ({ base, mapa } = await indice);
    }
    return mapa[id] ? base + 'modelos/' + mapa[id] : null;
  }
  // Hoja de fotogramas de la nave girando (para el holograma del copiloto encima del juego)
  async function fotogramas(url, { color = '#5ff5ff', n = 36, w = 300, h = 190, cols = 6 } = {}) {
    const m = await bajar(url);
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const { gl, pintar } = motor(cv, m, color, { preserveDrawingBuffer: true });
    const filas = Math.ceil(n / cols);
    const hoja = document.createElement('canvas'); hoja.width = w * cols; hoja.height = h * filas;
    const cx = hoja.getContext('2d');
    for (let i = 0; i < n; i++) {
      pintar(w, h, 0.7 + (i / n) * Math.PI * 2, 0.32, i * 0.12, 0, 0);
      cx.drawImage(cv, (i % cols) * w, Math.floor(i / cols) * h);
    }
    const e = gl.getExtension('WEBGL_lose_context'); if (e) e.loseContext();
    return { hoja, n, w, h, cols };
  }
  window.Holo3D = { crear, modelo, fotogramas };
})();
