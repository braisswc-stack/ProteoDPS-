// Holo3D: pinta en 3D, como holograma, el modelo de una nave (.pnv, sacado de los archivos del juego
// con tools/glb_holo.py). WebGL 1, sin dependencias. Uso:
//   const v = await Holo3D.crear(canvas, 'modelos/AEGS_Gladius.pnv', { color: '#5ff5ff' });
//   v.golpe(); v.destruida(true); v.parar();
(() => {
  if (window.Holo3D) return;
  const VS = `attribute vec3 p;attribute vec3 n;uniform mat4 mvp;uniform mat3 nm;uniform vec3 esc,ori;
varying vec3 vn;varying float vy;void main(){vec3 q=ori+(p+32768.)*esc;vn=normalize(nm*n);vy=q.y;gl_Position=mvp*vec4(q,1.);}`;
  const FS = `precision mediump float;varying vec3 vn;varying float vy;uniform vec3 col;uniform float t,flash,muerta,alto;
void main(){vec3 nn=normalize(vn);float fr=pow(1.-abs(nn.z),2.2);float luz=(.05+.3*max(nn.y,0.)+.12*abs(nn.x)+.9*fr)*.62;
float scan=.82+.18*sin(vy/alto*140.-t*3.);float barrido=smoothstep(.06,0.,abs(fract(vy/alto*.5-t*.12)-.5)-.44)*.6;
vec3 c=col*(luz*scan+barrido);c=mix(c,vec3(1.,.35,.25)*luz,flash);c*=1.-.3*muerta;c=min(c,vec3(1.));gl_FragColor=vec4(c,max(c.r,max(c.g,c.b)));}`;

  const cache = new Map();
  async function bajar(url) {
    if (cache.has(url)) return cache.get(url);
    const pr = (async () => {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`modelo ${r.status}`);
      let b = new Uint8Array(await r.arrayBuffer());
      if (b[0] === 0x1f && b[1] === 0x8b) {
        if (!window.DecompressionStream) throw new Error('el navegador no sabe descomprimir el modelo');
        b = new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
      }
      const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
      if (String.fromCharCode(b[0], b[1], b[2], b[3]) !== 'PNV1') throw new Error('modelo no válido');
      const nv = dv.getUint32(4, true), nt = dv.getUint32(8, true);
      const lo = [0, 1, 2].map((i) => dv.getFloat32(12 + 4 * i, true)), hi = [0, 1, 2].map((i) => dv.getFloat32(24 + 4 * i, true));
      let o = 36;
      const pos = b.slice(o, o + nv * 6); o += nv * 6; o += (4 - (o % 4)) % 4;
      const nor = b.slice(o, o + nv * 4); o += nv * 4;
      const u32 = nv > 65535;
      const ind = b.slice(o, o + nt * 3 * (u32 ? 4 : 2));
      return { nv, nt, lo, hi, pos, nor, ind, u32 };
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
    if (m.u32 && !gl.getExtension('OES_element_index_uint')) throw new Error('modelo demasiado grande para este dispositivo');
    const sh = (tipo, src) => { const s = gl.createShader(tipo); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const pg = gl.createProgram();
    gl.attachShader(pg, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pg, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pg);
    gl.useProgram(pg);
    const U = {}; for (const k of ['mvp', 'nm', 'esc', 'ori', 'col', 't', 'flash', 'muerta', 'alto']) U[k] = gl.getUniformLocation(pg, k);
    const buf = (tipo, datos) => { const b = gl.createBuffer(); gl.bindBuffer(tipo, b); gl.bufferData(tipo, datos, gl.STATIC_DRAW); return b; };
    const bp = buf(gl.ARRAY_BUFFER, m.pos), bn = buf(gl.ARRAY_BUFFER, m.nor), bi = buf(gl.ELEMENT_ARRAY_BUFFER, m.ind);
    const ap = gl.getAttribLocation(pg, 'p'), an = gl.getAttribLocation(pg, 'n');
    gl.bindBuffer(gl.ARRAY_BUFFER, bp); gl.enableVertexAttribArray(ap); gl.vertexAttribPointer(ap, 3, gl.SHORT, false, 6, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, bn); gl.enableVertexAttribArray(an); gl.vertexAttribPointer(an, 3, gl.BYTE, true, 4, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bi);
    // centra la nave en el origen y la escala para que quepa
    const tam = m.hi.map((h, i) => h - m.lo[i]);
    const R = (Math.max(...tam) / 2) * 1.08 || 1;
    gl.uniform3f(U.esc, ...tam.map((t) => t / 65535 / R));
    gl.uniform3f(U.ori, ...m.lo.map((l, i) => (l - (m.lo[i] + m.hi[i]) / 2) / R));
    gl.uniform3f(U.col, ...hex(color));
    gl.uniform1f(U.alto, tam[1] / R || 1);
    gl.enable(gl.DEPTH_TEST); gl.clearColor(0, 0, 0, 0);
    const tipoInd = m.u32 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
    function pintar(w, h, yaw, pitch, t, flash, muerta) {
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
      gl.drawElements(gl.TRIANGLES, m.nt * 3, tipoInd, 0);
      gl.colorMask(true, true, true, true); gl.depthFunc(gl.LEQUAL); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      gl.drawElements(gl.TRIANGLES, m.nt * 3, tipoInd, 0);
    }
    return { gl, pintar };
  }

  async function crear(canvas, url, { color = '#5ff5ff' } = {}) {
    const m = await bajar(url);
    const { gl, pintar } = motor(canvas, m, color);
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
      pintar(w, h, yaw, pitch, (ahora - t0) / 1000, flash, muerta);
    }
    requestAnimationFrame(dibujar);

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
      golpe() { flash = 1; },
      destruida(si) { muerta = si ? 1 : 0; },
      parar() { vivo = false; if (io) io.disconnect(); const e = gl.getExtension('WEBGL_lose_context'); if (e) e.loseContext(); },
      triangulos: m.nt,
    };
  }

  // Busca el modelo de una nave: primero junto a la app y si no, en la web de ProteoDPS
  const BASES = ['', 'https://braisswc-stack.github.io/ProteoDPS-/'];
  let indice = null;
  function modelo(id) {
    if (!indice) {
      indice = (async () => {
        for (const b of BASES) {
          try { const r = await fetch(b + 'modelos/index.json'); if (r.ok) return { base: b, mapa: await r.json() }; } catch { /* siguiente */ }
        }
        return { base: '', mapa: {} };
      })();
    }
    return indice.then(({ base, mapa }) => (mapa[id] ? base + 'modelos/' + mapa[id] : null));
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
