import * as T from 'three'
let serial=0
function indicador(host,ship){
 const target=host.querySelector('.hn-nave')
 const id='ignis-damage-'+(++serial)
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
 svg.style.cssText='width:0;height:0;position:absolute;pointer-events:none'
 svg.setAttribute('aria-hidden','true')
 svg.innerHTML='<defs><filter id="'+id+'" color-interpolation-filters="sRGB"><feColorMatrix type="matrix"/></filter></defs>'
 const matrix=svg.querySelector('feColorMatrix')
 if(target)host.append(svg)
 const badge=document.createElement('span')
 badge.style.cssText='position:absolute;bottom:1%;left:50%;transform:translateX(-50%);z-index:6;pointer-events:none;white-space:nowrap;font:700 clamp(10px,1vw,12px) system-ui;letter-spacing:.05em;border:1px solid currentColor;background:#090d15ed;padding:3px 7px;border-radius:6px'
 badge.hidden=true;host.append(badge)
 const mats=new Map()
 ship?.traverse(o=>{if(o.material?.emissive)mats.set(o.material,[o.material.color.clone(),o.material.emissive.clone()])})
 const red=new T.Color(0xff2210),glow=new T.Color(0x9f0701)
 const prev=target?.style.filter||''
 let last=''
 function update(hp,shield){
   const pct=Math.max(0,Math.min(100,Math.ceil(hp*100)))
   const key=pct+'-'+(shield<=0)
   if(last===key)return
   last=key
   const f=pct===0?0:Math.min(1,(100-pct)/85)
   const k=1-f
   if(target){
     // Mezcla de la imagen original con una versión roja basada en su luminancia.
     matrix.setAttribute('values',[k+.72*f,.86*f,.36*f,0,0, .02*f,k+.07*f,.025*f,0,0, .025*f,.025*f,k+.035*f,0,0, 0,0,0,1,0].join(' '))
     target.style.filter=f?'url(#'+id+') drop-shadow(0 0 '+Math.round(f*9)+'px rgba(255,30,12,'+f*.75+'))':prev
   }
   for(const [m,[c,e]] of mats){
     m.color.copy(c).lerp(red,f*.85)
     m.emissive.copy(e).lerp(glow,f)
   }
   badge.hidden=pct===0||(pct>50&&shield>0)
   badge.style.color=pct<=25?'#ff6a61':'#ffbf62'
   badge.textContent=pct<=25?'CRÍTICO · '+pct+' %':pct<=50?'CASCO · '+pct+' %':'SIN ESCUDO'
 }
 return {update,remove(){if(target)target.style.filter=prev;svg.remove();badge.remove()}}
}

export function capa(host,color,side,ship){
 const r=new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:'low-power'})
 const cv=r.domElement
 cv.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:4;mix-blend-mode:screen'
 cv.setAttribute('aria-hidden','true');host.append(cv)
 r.setPixelRatio(Math.min(devicePixelRatio,2))
 const scene=new T.Scene(),camera=new T.OrthographicCamera(-6,6,4,-4,.1,50)
 camera.position.z=15

 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
 const uniforms={tone:{value:new T.Color(color)},hit:{value:new T.Vector3(side,.1,.2)},hex:{value:1},power:{value:1},age:{value:5},collapse:{value:5},flash:{value:new T.Color(0xffffff)}}
 const shield=new T.Mesh(new T.SphereGeometry(1,64,40),new T.ShaderMaterial({
  transparent:true,depthWrite:false,blending:T.AdditiveBlending,uniforms,
  vertexShader:`varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec3 p;uniform vec3 tone,hit,flash;uniform float age,power,collapse,hex;
  void main(){
   float d=distance(p,hit);
   float rim=pow(1.-abs(p.z),2.5);
   float pulse=exp(-13.*abs(d-age*2.8))*max(0.,1.-age*1.3);
   float impact=exp(-5.*d-6.*age);
   vec2 uv=p.xy*vec2(10.,5.2);
   vec2 tile=vec2(1.,1.73205);
   vec2 cell=mod(uv,tile)-tile*.5,b=mod(uv+tile*.5,tile)-tile*.5;
   vec2 q=abs(dot(cell,cell)<dot(b,b)?cell:b);
   float dist=max(dot(q,vec2(.5,.866025)),q.x);
   float grid=hex*smoothstep(.455,.499,dist);
   float broken=max(0.,1.-collapse*1.8)*step(.38,fract(p.x*7.+p.y*11.));
   float a=(.018+rim*.88+grid*(.085+pulse*.55))*sqrt(power);
   gl_FragColor=vec4(mix(tone,vec3(1.,.11,.02),1.-smoothstep(.0,.28,power))*a+flash*(pulse*.85+impact*2.)+vec3(.95,.42,.14)*broken*(grid+rim),1.);
  }`
 }))
 shield.scale.set(5.5,2.85,3.7);scene.add(shield)
 const sparks=new T.BufferGeometry(),coords=new Float32Array(3*52)
 sparks.setAttribute('position',new T.BufferAttribute(coords,3))
 const fire=new T.Points(sparks,new T.PointsMaterial({color:0xffac35,size:3,sizeAttenuation:false,transparent:true,depthTest:false}))
 fire.renderOrder=6;scene.add(fire)
 const vec=Array.from({length:52},()=>new T.Vector3(Math.random()-.5,Math.random()-.5,0).multiplyScalar(6))
 if(ship){
  scene.add(ship,new T.HemisphereLight(0xf2faff,0x8197bd,1.8))
  const light=new T.DirectionalLight(0xffedd3,2.6);light.position.set(2,5,3);scene.add(light)
 }
 const dmg=indicador(host,ship)
 let tHit=-1e4,tSh=-1e4,tBreak=-1e4,hp=1,last=0,dead=false,visible=true,dirty=true
 const io=new IntersectionObserver(([e])=>{visible=e.isIntersecting;dirty=true});io.observe(host)
 const size=()=>{let w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;dirty=true;r.setSize(w,h,false)
 const half=Math.max(6,3.2*w/h);camera.right=half;camera.left=-half;camera.top=half*h/w;camera.bottom=-camera.top;camera.updateProjectionMatrix()}
 const ro=new ResizeObserver(size);ro.observe(host);size()
 r.setAnimationLoop(ms=>{
  if(!visible||document.hidden||ms-last<32)return
  // En el VS no hace falta redibujar la burbuja cuando ya no hay impactos.
  if(!ship&&!dirty&&ms-Math.max(tHit,tSh,tBreak)>900)return
  dirty=false;last=ms
  const since=(ms-tHit)/1000
  uniforms.age.value=Math.max(0,(ms-tSh)/1000)
  uniforms.collapse.value=Math.max(0,(ms-tBreak)/1000)
  if(ship){ship.rotation.x=.44;ship.rotation.y=(side===1?Math.PI:0)+.27+(reduced?0:.11*Math.sin(ms*.0008));ship.rotation.z=dead?.3:0;ship.visible=!dead}
  fire.visible=since>=0&&since<.65&&!reduced
  if(fire.visible){
   vec.forEach((v,i)=>{coords[3*i]=(dead?0:side*2)+v.x*since*(dead?3:1);coords[3*i+1]=v.y*since*(dead?2:1)-since*since})
   sparks.attributes.position.needsUpdate=true;fire.frustumCulled=false;fire.material.opacity=1-since/.65
  }
  r.render(scene,camera)
 })
 return {
  estado({escudo=1,casco=1}={}){
   const opt=window.IgnisPrefs||{}
   dmg.update(opt.dano===false?1:casco,escudo);
   uniforms.hex.value=opt.hex===false?0:1
   cv.style.display=opt.escudo===false?'none':'block'
   const ratio=Math.min(devicePixelRatio,opt.ligero?1:2)
   if(ratio!==r.getPixelRatio())r.setPixelRatio(ratio)
   if(opt.salto){tHit=tSh=tBreak=-1e4;hp=escudo;dead=casco<=0}
   dirty=true;const now=performance.now()
   if(hp>0&&escudo<=0&&!reduced&&opt.arco!==false)tBreak=now
   if(!dead&&casco<=0&&opt.explosion!==false)tHit=now
   if(escudo>=1&&casco>=1)tHit=tBreak=tSh=-1e4
   hp=uniforms.power.value=T.MathUtils.clamp(escudo,0,1);dead=casco<=0
  },
  impacto(tipo,donde){
   if(dead||reduced||window.IgnisPrefs?.impactos===false)return
   if(!ship)side=host.closest('[data-lado]')?.dataset.lado==='b'?-1:1
   if(donde==='casco'){tHit=performance.now();return}
   tSh=performance.now()
   uniforms.flash.value.set(tipo==='D'?0xb475ff:tipo==='P'?0xff992b:0x9bffff)
   uniforms.hit.value.set(side*.84,Math.random()*.75-.375,.48).normalize()
  },
  quitar(){
   dmg.remove();r.setAnimationLoop(null);io.disconnect();ro.disconnect()
   scene.traverse(o=>{o.geometry?.dispose();o.material?.dispose()})
   r.dispose();r.forceContextLoss();cv.remove()
  }
 }
}

// Instalación automática limitada a los dos paneles de ProteoVS.
export function instalar(){
 const api=window.HoloNave
 if(!api || api.ignisVS)return false
 const crear=api.crear.bind(api)
 api.crear=(op={})=>{
  const h=crear(op)
  let fx,retirado=false,ultimo,old
  const restaurar=()=>{
   if(old)old.style.visibility=''
   const actual=fx
   fx=null
   actual?.quitar()
  }
  for(const name of ['estado','impacto','quitar']){
   const previo=h[name]?.bind(h)
   h[name]=(...args)=>{
    if(name==='estado')ultimo=args[0]
    if(name==='quitar'){retirado=true;restaurar()}
    else fx?.[name](...args)
    return previo?.(...args)??h
   }
  }
  // vs.js inserta el elemento y calcula su estado en la misma tarea.
  queueMicrotask(()=>{
   if(retirado||!h.el.closest('.vs-arena'))return
   const stage=h.el.querySelector('.hn-escena')
   if(!stage)return
   old=stage.querySelector('.hn-escudo')
   const before=new Set(stage.querySelectorAll('canvas'))
   try{
    fx=capa(stage,op.color||'#5ff5ff',1)
    const cv=[...stage.querySelectorAll('canvas')].find(c=>!before.has(c))
    cv.dataset.ignisVs='1'
    cv.addEventListener('webglcontextlost',restaurar,{once:true})
    if(old)old.style.visibility='hidden'
    fx.estado(ultimo)
   }catch(error){
    restaurar()
    console.warn('Ignis VS · Se conserva el escudo original',error)
   }
  })
  return h
 }
 api.ignisVS=true
 return true
}
instalar()

