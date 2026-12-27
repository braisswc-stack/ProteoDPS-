// ProteoDPS: funciona sin conexión una vez abierta. Cambia VER al publicar una versión nueva.
const VER='proteodps-3.5.0';
const CORE=['./','index.html','data.json','fotos.json','planos.json','misiones.json','misiones.js','holo3d.js','holo-nave.js','vs.js','ignis-vs.js','extra.js','minar.json','precios.json','manifest.webmanifest','icons/icon-180.png','icons/icon-192.png','icons/icon-512.png','logos/logos.json'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(VER).then(c=>c.addAll(CORE)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==VER).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET')return;
  const u=new URL(r.url);
  if(u.pathname.endsWith('.apk'))return;
  // Red primero para la app y los datos (siempre la última versión), caché si no hay conexión.
  if(u.origin===location.origin&&(r.mode==='navigate'||/\.(html|json)$/.test(u.pathname))){
    e.respondWith(fetch(r).then(res=>{const c=res.clone();caches.open(VER).then(x=>x.put(r,c));return res}).catch(()=>caches.match(r).then(m=>m||caches.match('index.html'))));return}
  // Caché primero para imágenes, logos y fuentes.
  e.respondWith(caches.match(r).then(m=>m||fetch(r).then(res=>{if(res.ok||res.type==='opaque'){const c=res.clone();caches.open(VER).then(x=>x.put(r,c))}return res})));
});
