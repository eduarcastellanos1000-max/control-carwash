{
'use strict';
/* ---------- Datos fijos ---------- */
const VEH = [['carro','Carro'],['moto','Moto'],['camioneta','Camioneta'],['pickup','Pickup'],['microbus','Microbús']];
const VEHN = Object.fromEntries(VEH);
const EVT = {entrada:'Entrada', almuerzo_salida:'Salida a almuerzo', almuerzo_regreso:'Regreso de almuerzo', local:'Foto del local', salida:'Salida'};
const HINT = {
  entrada:'del frente del local al llegar',
  almuerzo_salida:'del área de trabajo antes de salir a almorzar',
  almuerzo_regreso:'del área de trabajo al regresar',
  local:'del área de trabajo: piso limpio, toallas y producto en su lugar',
  salida:'de cómo queda todo al cerrar: piso, toallas, máquinas guardadas'
};
const DEF = {
  negocio:'Mi Carwash', moneda:'$',
  paquetes:[
    {id:'p1',nombre:'Básico',desc:'Exterior y secado',precios:{carro:5,moto:3,camioneta:6,pickup:6,microbus:8}},
    {id:'p2',nombre:'Completo',desc:'Exterior, aspirado, vidrios y llantas',precios:{carro:8,moto:5,camioneta:10,pickup:10,microbus:13}},
    {id:'p3',nombre:'Premium',desc:'Completo + silicón, tablero y cera',precios:{carro:12,moto:7,camioneta:15,pickup:15,microbus:18}}
  ],
  entrada:'07:00', almuerzo:'12:00', salida:'17:00', tolerancia:10, minAlmuerzo:60,
  horasLocal:['09:00','11:00','14:00','16:00'],
  ubic:{lat:null,lng:null,radio:150},
  pinT:'1234', pinD:'4321', minFotos:3,
  productos:[
    {id:'shampoo',nombre:'Shampoo',tipo:'pct'},
    {id:'silicon',nombre:'Silicón',tipo:'pct'},
    {id:'silicon_llantas',nombre:'Silicón de llantas',tipo:'pct'},
    {id:'silicon_gel',nombre:'Silicón en gel',tipo:'pct'},
    {id:'cera',nombre:'Cera',tipo:'pct'},
    {id:'aromas',nombre:'Aromas',tipo:'pct'},
    {id:'trapos',nombre:'Trapos',tipo:'cant'},
    {id:'pinos',nombre:'Pinos',tipo:'cant'}
  ],
  metaLavados:5, bono:5, sueldoDia:0
};

/* ---------- Utilidades ---------- */
const $ = (s,r=document)=>r.querySelector(s);
const $$ = (s,r=document)=>[...r.querySelectorAll(s)];
const esc = s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad = n=>String(n).padStart(2,'0');
const dayKey = d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const hhmm = d=>`${pad(d.getHours())}:${pad(d.getMinutes())}`;
const mins = t=>{const [h,m]=String(t).split(':').map(Number);return (h||0)*60+(m||0)};
const minOf = d=>d.getHours()*60+d.getMinutes();
const fmtMin = m=>`${pad(Math.floor(m/60))}:${pad(m%60)}`;
const uid = ()=>crypto.randomUUID ? crypto.randomUUID() : 'x'+Date.now().toString(36)+Math.random().toString(36).slice(2);
const byHora = (a,b)=>a.hora<b.hora?-1:a.hora>b.hora?1:0;
const LS = {
  get(k,d){try{const v=localStorage.getItem(k);return v?JSON.parse(v):d}catch{return d}},
  set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{}}
};
const money = n=>cfg.moneda+Number(n||0).toFixed(2);
const fechaLarga = d=>{const s=d.toLocaleDateString('es',{weekday:'long',day:'numeric',month:'long'});return s[0].toUpperCase()+s.slice(1)};

function toast(msg,bad){const t=$('#toast');t.textContent=msg;t.className='show'+(bad?' bad':'');clearTimeout(toast.h);toast.h=setTimeout(()=>t.className='',3200)}
function busy(txt){const b=$('#busy');if(txt){$('#busyTxt').textContent=txt;b.hidden=false}else b.hidden=true}

/* ---------- IndexedDB (cola sin señal + copia local) ---------- */
let dbp;
function idb(){
  if(!dbp) dbp=new Promise((res,rej)=>{
    const r=indexedDB.open('carwash',2);
    r.onupgradeneeded=()=>{const d=r.result;for(const s of ['cola','eventos','lavados','mio','inv_mov','multas'])if(!d.objectStoreNames.contains(s))d.createObjectStore(s,{keyPath:'id'});if(!d.objectStoreNames.contains('fotos'))d.createObjectStore('fotos')};
    r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);
  });
  return dbp;
}
async function tx(store,mode,fn){
  const d=await idb();
  return new Promise((res,rej)=>{const t=d.transaction(store,mode);const req=fn(t.objectStore(store));let out;if(req)req.onsuccess=()=>out=req.result;t.oncomplete=()=>res(out);t.onerror=()=>rej(t.error)});
}
const put=(st,v,k)=>tx(st,'readwrite',s=>k===undefined?s.put(v):s.put(v,k));
const del=(st,k)=>tx(st,'readwrite',s=>s.delete(k));
const getAll=st=>tx(st,'readonly',s=>s.getAll());
const getOne=(st,k)=>tx(st,'readonly',s=>s.get(k));

/* ---------- Dónde se guardan los datos ---------- */
const C = window.CW_CONFIG||{};
const ONLINE = !!(C.supabaseUrl && C.supabaseKey);
let sbc=null; // se crea al usarlo: si la librería no cargó (sin señal) todo queda en la cola
const sb = new Proxy({},{get:(_,k)=>{if(!sbc){if(!window.supabase)throw new Error('Sin conexión');sbc=window.supabase.createClient(C.supabaseUrl,C.supabaseKey)}const v=sbc[k];return typeof v==='function'?v.bind(sbc):v}});
const rango = day=>{const a=new Date(day+'T00:00:00');const b=new Date(a);b.setDate(b.getDate()+1);return [a,b]};
const B = ONLINE ? {
  async insert(t,row){const {error}=await sb.from(t).upsert(row,{onConflict:'id',ignoreDuplicates:true});if(error)throw error},
  async list(t,day){const [a,b]=rango(day);const {data,error}=await sb.from(t).select('*').gte('hora',a.toISOString()).lt('hora',b.toISOString()).order('hora');if(error)throw error;return data||[]},
  async up(blob,path){const {error}=await sb.storage.from('fotos').upload(path,blob,{contentType:'image/jpeg'});if(error&&!/exist|duplicate/i.test(error.message||''))throw error;return path},
  async src(ref){return sb.storage.from('fotos').getPublicUrl(ref).data.publicUrl},
  async getCfg(){const {data,error}=await sb.from('config').select('datos').eq('id',1).maybeSingle();if(error)throw error;return data?.datos||null},
  async setCfg(v){const {error}=await sb.from('config').upsert({id:1,datos:v});if(error)throw error},
  async getInv(){const {data,error}=await sb.from('inventario').select('datos').eq('id',1).maybeSingle();if(error)throw error;return data?.datos||null},
  async setInv(v){const {error}=await sb.from('inventario').upsert({id:1,datos:v});if(error)throw error},
  async listDia(t,dia){const {data,error}=await sb.from(t).select('*').eq('dia',dia).order('hora');if(error)throw error;return data||[]}
} : {
  async insert(t,row){await put(t,row)},
  async list(t,day){return (await getAll(t)).filter(r=>dayKey(new Date(r.hora))===day).sort(byHora)},
  async up(blob,path){await put('fotos',blob,path);return path},
  async src(ref){const b=await getOne('fotos',ref);return b?URL.createObjectURL(b):''},
  async getCfg(){return LS.get('cw_cfg_demo',null)},
  async setCfg(v){LS.set('cw_cfg_demo',v)},
  async getInv(){return LS.get('cw_inv_demo',null)},
  async setInv(v){LS.set('cw_inv_demo',v)},
  async listDia(t,dia){return (await getAll(t)).filter(r=>r.dia===dia).sort(byHora)}
};

/* ---------- Configuración compartida ---------- */
let cfg = mezclar(LS.get('cw_cfg',null));
function mezclar(r){r=r||{};return {...DEF,...r,ubic:{...DEF.ubic,...(r.ubic||{})},paquetes:(r.paquetes&&r.paquetes.length?r.paquetes:DEF.paquetes),productos:(r.productos&&r.productos.length?r.productos:DEF.productos)}}
async function cargarCfg(){try{const r=await B.getCfg();if(r){cfg=mezclar(r);LS.set('cw_cfg',cfg)}}catch(e){console.warn('config',e)}}

/* ---------- Inventario (niveles compartidos) ---------- */
// Productos tipo "pct": {pct: nivel del que está en uso, extra: cuántos más llenos/sin abrir hay}
// Productos tipo "cant": un número simple (cuántos hay).
let inv={};
function nivelDe(id){const v=inv[id];if(v&&typeof v==='object')return {pct:Number(v.pct)||0,extra:Number(v.extra)||0};return {pct:Number(v)||0,extra:0}}
async function cargarInv(){try{inv=(await B.getInv())||{}}catch(e){console.warn('inventario',e)}}
async function guardarPct(id,campo,valor){
  const nuevo={...nivelDe(id),[campo]:valor};
  inv={...inv,[id]:nuevo};
  try{await B.setInv(inv);await B.insert('inv_mov',{id:uid(),hora:new Date().toISOString(),trabajador:nombre||'Dueño',producto:id,tipo:'ajuste',valor:campo==='pct'?valor:nuevo.pct,nota:campo==='extra'?`${valor} de más sin abrir`:null})}
  catch(e){console.error(e);toast('No se pudo guardar',true)}
}
async function guardarCantidad(id,val){
  inv={...inv,[id]:val};
  try{await B.setInv(inv);await B.insert('inv_mov',{id:uid(),hora:new Date().toISOString(),trabajador:nombre||'Dueño',producto:id,tipo:'ajuste',valor:val,nota:null})}
  catch(e){console.error(e);toast('No se pudo guardar',true)}
}
async function pantallaInventario(volver){
  app.innerHTML=`${cabecera('Inventario',true)}<main class="wrap"><p class="empty">Cargando…</p></main>`;
  engancharCabecera(volver);
  await cargarInv();
  pintarInventario(volver);
}
function pintarInventario(volver){
  const c=$('main.wrap');
  const pct=cfg.productos.filter(p=>p.tipo==='pct'),cant=cfg.productos.filter(p=>p.tipo==='cant');
  c.innerHTML=`
    <h3 style="margin-top:0">Niveles</h3>
    ${pct.map(p=>{const {pct:v,extra:ex}=nivelDe(p.id);return `<div class="pq"><div class="row2" style="margin:0;align-items:center"><b>${esc(p.nombre)}</b><span style="text-align:right;font-weight:700">${v}%</span></div>
      <div class="row2" style="grid-template-columns:repeat(4,1fr)">${[25,50,75,100].map(n=>`<button type="button" class="btn${v===n?' pri':''}" data-pct="${p.id}:${n}" style="min-height:40px;font-size:15px">${n}</button>`).join('')}</div>
      <div class="row2" style="margin-top:10px;align-items:center"><small style="color:var(--mut);font-weight:600">De más, sin abrir</small>
      <span class="row2" style="margin:0;grid-template-columns:40px 1fr 40px;gap:4px"><button type="button" class="btn" data-extra="${p.id}:-1" style="min-height:40px">−</button><input data-inpx="${p.id}" type="number" min="0" value="${ex}" style="text-align:center"><button type="button" class="btn" data-extra="${p.id}:1" style="min-height:40px">+</button></span></div></div>`}).join('')}
    ${cant.length?`<h3>Cantidades</h3>${cant.map(p=>{const v=inv[p.id]??0;return `<div class="pq"><div class="row2" style="margin:0;align-items:center"><b>${esc(p.nombre)}</b>
      <span class="row2" style="margin:0;grid-template-columns:40px 1fr 40px;gap:4px"><button type="button" class="btn" data-cant="${p.id}:-1" style="min-height:40px">−</button><input data-inp="${p.id}" type="number" min="0" value="${v}" style="text-align:center"><button type="button" class="btn" data-cant="${p.id}:1" style="min-height:40px">+</button></span></div></div>`}).join('')}`:''}
    <h3>Derrame o desperdicio</h3>
    <form id="fd" class="pq">
      <label>Producto<select id="d_p">${cfg.productos.map(p=>`<option value="${esc(p.id)}">${esc(p.nombre)}</option>`).join('')}</select></label>
      <label>¿Qué pasó? (cantidad, motivo)<input id="d_n" maxlength="140" placeholder="Ej. se cayó medio galón de cera"></label>
      <button class="btn acc" style="margin-top:10px">Reportar</button>
    </form>`;
  c.onclick=async e=>{
    const bp=e.target.closest('[data-pct]');
    if(bp){const [id,n]=bp.dataset.pct.split(':');await guardarPct(id,'pct',Number(n));return pintarInventario(volver)}
    const bx=e.target.closest('[data-extra]');
    if(bx){const [id,d]=bx.dataset.extra.split(':');const v=Math.max(0,nivelDe(id).extra+Number(d));await guardarPct(id,'extra',v);return pintarInventario(volver)}
    const bc=e.target.closest('[data-cant]');
    if(bc){const [id,d]=bc.dataset.cant.split(':');const v=Math.max(0,(inv[id]??0)+Number(d));await guardarCantidad(id,v);return pintarInventario(volver)}
  };
  $$('input[data-inpx]',c).forEach(inp=>inp.onchange=async()=>{await guardarPct(inp.dataset.inpx,'extra',Math.max(0,Number(inp.value)||0));pintarInventario(volver)});
  $$('input[data-inp]',c).forEach(inp=>inp.onchange=async()=>{await guardarCantidad(inp.dataset.inp,Math.max(0,Number(inp.value)||0));pintarInventario(volver)});
  $('#fd').onsubmit=async e=>{
    e.preventDefault();
    const pid=$('#d_p').value,nota=$('#d_n').value.trim();
    if(!nota)return toast('Describe qué pasó',true);
    busy('Guardando…');
    try{await B.insert('inv_mov',{id:uid(),hora:new Date().toISOString(),trabajador:nombre||'Dueño',producto:pid,tipo:'derrame',valor:null,nota});toast('Reportado');pintarInventario(volver)}
    catch(err){console.error(err);toast('No se pudo guardar',true)}finally{busy()}
  };
}

/* ---------- Salario, metas y multas ---------- */
function cardSalario(n,lav,multas){
  const misLav=lav.filter(l=>l.trabajador===n);
  const total=misLav.reduce((a,l)=>a+Number(l.precio||0),0);
  const meta=Number(cfg.metaLavados)||0;
  const pct=meta?Math.min(100,Math.round(misLav.length/meta*100)):0;
  const logroMeta=meta>0&&misLav.length>=meta;
  const mT=multas.filter(m=>m.trabajador===n);
  const sumMultas=mT.reduce((a,m)=>a+Number(m.monto||0),0);
  const sueldo=Number(cfg.sueldoDia)||0;
  const bono=logroMeta?Number(cfg.bono)||0:0;
  const pago=sueldo+bono-sumMultas;
  return `<div class="lav">
    <header><b>${esc(n)}</b><span>${misLav.length} lavado(s) · ${money(total)} en ventas</span></header>
    ${meta?`<div class="hb"><span>Meta (${meta})</span><i style="width:${pct}%;background:${logroMeta?'var(--ok)':'var(--brand2)'}"></i><b>${misLav.length}/${meta}</b></div>`:''}
    ${logroMeta&&bono?`<p class="tag">¡Meta cumplida! Bono ${money(bono)}</p>`:''}
    <div class="kpis" style="margin-top:10px">
      <div class="kpi"><small>Sueldo del día</small><div class="num">${money(sueldo)}</div></div>
      <div class="kpi"><small>Multas</small><div class="num" style="color:var(--bad)">${sumMultas?'-'+money(sumMultas):money(0)}</div></div>
      <div class="kpi"><small>Pago del día</small><div class="num">${money(pago)}</div></div>
    </div>
    ${mT.length?`<ul class="al">${mT.map(m=>`<li class="bad">${hhmm(new Date(m.hora))} · ${esc(m.motivo)} · -${money(m.monto)}</li>`).join('')}</ul>`:''}
  </div>`;
}
async function pantallaMiPago(volver){
  const hoy=dayKey(new Date());
  app.innerHTML=`${cabecera('Mi pago de hoy',true)}<main class="wrap"><p class="empty">Cargando…</p></main>`;
  engancharCabecera(volver);
  let lav=[],multas=[];
  try{[lav,multas]=await Promise.all([B.list('lavados',hoy),B.listDia('multas',hoy)])}catch(e){console.warn(e)}
  $('main.wrap').innerHTML=cardSalario(nombre,lav,multas);
}

/* ---------- Cola: guarda primero en el teléfono, sube cuando hay señal ---------- */
let subiendo=false;
async function encolar(table,row,blobs){
  await put('cola',{id:row.id,table,row,blobs});
  await put('mio',{id:row.id,tabla:table,tipo:row.tipo||'lavado',hora:row.hora,trabajador:row.trabajador,vehiculo:row.vehiculo,paquete:row.paquete,precio:row.precio});
  procesar();
}
async function procesar(){
  if(subiendo)return;subiendo=true;
  try{
    const jobs=(await getAll('cola')).sort((a,b)=>byHora(a.row,b.row));
    for(const j of jobs){
      try{
        const refs=[];
        for(let i=0;i<j.blobs.length;i++)refs.push(await B.up(j.blobs[i],`${j.row.hora.slice(0,10)}/${j.row.id}-${i}.jpg`));
        if(j.table==='lavados')j.row.fotos=refs;else j.row.foto=refs[0]||null;
        await B.insert(j.table,j.row);
        await del('cola',j.id);
      }catch(e){console.warn('Sin subir todavía',e);break}
    }
  }finally{subiendo=false;pintarCola()}
}
async function pintarCola(){const el=$('#cola');if(!el)return;try{const n=(await getAll('cola')).length;el.textContent=n?`${n} sin subir (sin señal)`:''}catch{}}
addEventListener('online',procesar);
setInterval(procesar,60000);

/* ---------- Fotos y ubicación ---------- */
function cargarImg(file){
  const viaImg=()=>new Promise((res,rej)=>{const i=new Image();i.onload=()=>res(i);i.onerror=rej;i.src=URL.createObjectURL(file)});
  return window.createImageBitmap ? createImageBitmap(file,{imageOrientation:'from-image'}).catch(viaImg) : viaImg();
}
async function prepararFoto(file,etiqueta){
  const img=await cargarImg(file);
  const max=1280,k=Math.min(1,max/Math.max(img.width,img.height));
  const w=Math.round(img.width*k),h=Math.round(img.height*k);
  const c=document.createElement('canvas');c.width=w;c.height=h;
  const x=c.getContext('2d');x.drawImage(img,0,0,w,h);
  const d=new Date(),fs=Math.max(16,Math.round(w/38));
  x.fillStyle='rgba(0,0,0,.55)';x.fillRect(0,h-fs*1.9,w,fs*1.9);
  x.fillStyle='#fff';x.font=`600 ${fs}px sans-serif`;
  x.fillText(`${d.toLocaleDateString('es')} ${hhmm(d)} · ${etiqueta}`,fs*.6,h-fs*.62);
  const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',.72));
  const vieja=!!file.lastModified && (Date.now()-file.lastModified)>15*60000;
  return {blob,vieja,url:URL.createObjectURL(blob)};
}
function ubicar(){
  return new Promise(res=>{
    if(!navigator.geolocation)return res(null);
    navigator.geolocation.getCurrentPosition(
      p=>res({lat:p.coords.latitude,lng:p.coords.longitude,prec:Math.round(p.coords.accuracy)}),
      ()=>res(null),{enableHighAccuracy:true,timeout:15000,maximumAge:0});
  });
}
function distancia(a,b){
  const R=6371000,r=x=>x*Math.PI/180,dLa=r(b.lat-a.lat),dLo=r(b.lng-a.lng);
  const h=Math.sin(dLa/2)**2+Math.cos(r(a.lat))*Math.cos(r(b.lat))*Math.sin(dLo/2)**2;
  return Math.round(2*R*Math.asin(Math.sqrt(h)));
}
const ICAM='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="4"/></svg>';
function slotFoto(i,label){return `<label class="shot" data-i="${i}"><input type="file" accept="image/*" capture="environment">${ICAM}<span>${esc(label)}</span><img hidden alt=""></label>`}
function engancharFoto(el,etiqueta,onDone){
  const inp=$('input',el);
  inp.addEventListener('change',async()=>{
    const f=inp.files&&inp.files[0];if(!f)return;
    try{const r=await prepararFoto(f,etiqueta);const im=$('img',el);im.src=r.url;im.hidden=false;el.classList.add('done');onDone(r)}
    catch(e){console.error(e);toast('No se pudo leer la foto, intenta otra vez',true)}
    inp.value='';
  });
}

/* ---------- Horarios de foto del local ---------- */
function turnos(evs){
  const hs=cfg.horasLocal.map(mins).sort((a,b)=>a-b);
  const fotos=evs.filter(e=>e.tipo==='local').map(e=>minOf(new Date(e.hora)));
  return hs.map((m,i)=>{const fin=i<hs.length-1?hs[i+1]-30:1440;return {m,hecha:fotos.some(f=>f>=m-30&&f<fin)}});
}
function estadoDe(evs){let s='fuera';for(const e of evs){if(e.tipo==='entrada')s='turno';else if(e.tipo==='almuerzo_salida')s='almuerzo';else if(e.tipo==='almuerzo_regreso')s='turno';else if(e.tipo==='salida')s='cerrado'}return s}

/* ---------- Pantallas ---------- */
const app=$('#app');
let rol=sessionStorage.getItem('cw_rol');
let nombre=LS.get('cw_nombre','');

function salir(){sessionStorage.removeItem('cw_rol');rol=null;login()}
function cabecera(sub,atras){
  return `<header class="top">${atras?'<button class="link" id="back" type="button">‹ Volver</button>':''}<div><b>${esc(cfg.negocio)}</b><span>${esc(sub)}</span></div><div class="sp"></div>${atras?'':'<button class="link" id="out" type="button">Salir</button>'}</header>`;
}
function engancharCabecera(onBack){const o=$('#out');if(o)o.onclick=salir;const b=$('#back');if(b)b.onclick=onBack}

function login(){
  let r='t';
  app.innerHTML=`<div class="hero"><svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="30" fill="rgba(255,255,255,.15)"/><path d="M14 40l4-11c1-3 3-4 6-4h16c3 0 5 1 6 4l4 11v8h-6v-4H20v4h-6z" fill="#fff"/><circle cx="22" cy="40" r="3" fill="#0077b6"/><circle cx="42" cy="40" r="3" fill="#0077b6"/><circle cx="20" cy="14" r="4" fill="#9be7f7"/><circle cx="30" cy="10" r="3" fill="#9be7f7"/><circle cx="44" cy="15" r="5" fill="#9be7f7"/></svg>
  <h1>${esc(cfg.negocio)}</h1><p>Control de turnos y lavados</p></div>
  <main class="wrap"><form class="card lift" id="f">
    <div class="seg" role="tablist"><button type="button" data-r="t" class="on">Trabajador</button><button type="button" data-r="d">Dueño</button></div>
    <label id="nomBox">Tu nombre<input id="nom" autocomplete="name" value="${esc(nombre)}" placeholder="Ej. Carlos"></label>
    <label>PIN<input id="pin" type="password" inputmode="numeric" autocomplete="off" maxlength="8"></label>
    <button class="btn pri" style="margin-top:18px">Entrar</button>
    ${ONLINE?'':`<p class="demo"><b>Modo de prueba.</b> Los datos solo se guardan en este teléfono. PIN de prueba: trabajador ${esc(cfg.pinT)}, dueño ${esc(cfg.pinD)}. Para conectarla, ve el archivo LEEME.md.</p>`}
  </form></main>`;
  $$('.seg button').forEach(b=>b.onclick=()=>{r=b.dataset.r;$$('.seg button').forEach(x=>x.classList.toggle('on',x===b));$('#nomBox').hidden=r!=='t'});
  $('#f').onsubmit=async e=>{
    e.preventDefault();
    await cargarCfg();
    const pin=$('#pin').value.trim();
    if(r==='t'){
      const n=$('#nom').value.trim();
      if(!n)return toast('Escribe tu nombre',true);
      if(pin!==String(cfg.pinT))return toast('PIN incorrecto',true);
      nombre=n;LS.set('cw_nombre',n);
    }else if(pin!==String(cfg.pinD))return toast('PIN incorrecto',true);
    rol=r;sessionStorage.setItem('cw_rol',r);inicio();
  };
}
function inicio(){if(rol==='t')trabajador();else if(rol==='d')dueno();else login()}

/* ----- Trabajador ----- */
async function hoyMio(){const k=dayKey(new Date());return (await getAll('mio')).filter(r=>r.trabajador===nombre&&dayKey(new Date(r.hora))===k).sort(byHora)}

async function trabajador(){
  const mio=await hoyMio();
  const evs=mio.filter(r=>r.tabla==='eventos'),lav=mio.filter(r=>r.tabla==='lavados');
  const s=estadoDe(evs),now=minOf(new Date());
  const ult=t=>{const e=[...evs].reverse().find(x=>x.tipo===t);return e?hhmm(new Date(e.hora)):''};
  const lbl={fuera:['Fuera de turno','Marca tu entrada al llegar'],turno:['En turno',`Entraste a las ${ult('entrada')}`],almuerzo:['En almuerzo',`Saliste a las ${ult('almuerzo_salida')}`],cerrado:['Turno terminado',`Saliste a las ${ult('salida')}`]}[s];
  const actual=s==='turno'?turnos(evs).filter(t=>t.m<=now).pop():null; // solo cuenta la hora más reciente
  const pend=actual&&!actual.hecha?actual:null;
  const prox=s==='turno'?turnos(evs).find(t=>!t.hecha&&t.m>now):null;
  const total=lav.reduce((a,l)=>a+Number(l.precio||0),0);
  const metaN=Number(cfg.metaLavados)||0,metaPct=metaN?Math.min(100,Math.round(lav.length/metaN*100)):0,metaOk=metaN>0&&lav.length>=metaN;
  let acciones='';
  if(s==='fuera')acciones=`<button class="btn big pri" data-ev="entrada">Marcar entrada</button>`;
  if(s==='turno')acciones=`<button class="btn big pri" id="nuevo">+ Nuevo lavado</button>
    ${pend?`<div class="due"><p>Toca la foto del local de las ${fmtMin(pend.m)}</p><button class="btn acc" data-ev="local">Tomar</button></div>`:''}
    <div class="row2"><button class="btn" data-ev="local">Foto del local${prox?`<br><small style="font-weight:400">próxima ${fmtMin(prox.m)}</small>`:''}</button>
    ${ult('almuerzo_salida')?'<button class="btn" disabled>Almuerzo hecho</button>':'<button class="btn" data-ev="almuerzo_salida">Salir a almuerzo</button>'}</div>
    <div class="row2" style="grid-template-columns:1fr"><button class="btn" data-ev="salida">Marcar salida</button></div>`;
  if(s==='almuerzo')acciones=`<button class="btn big acc" data-ev="almuerzo_regreso">Regresar de almuerzo</button>`;
  if(s==='cerrado')acciones=`<div class="card" style="text-align:center"><h2>¡Buen trabajo!</h2><p>Hoy: ${lav.length} lavados.</p></div>`;
  app.innerHTML=`${cabecera(fechaLarga(new Date()))}<main class="wrap">
    <section class="status st-${s}"><span class="dot"></span><div><b>${lbl[0]}</b><small>${esc(lbl[1])} · ${esc(nombre)}</small></div><span id="cola" class="cola"></span></section>
    ${metaN?`<div class="hb"><span>Meta (${metaN})</span><i style="width:${metaPct}%;background:${metaOk?'var(--ok)':'var(--brand2)'}"></i><b>${lav.length}/${metaN}</b></div>${metaOk&&cfg.bono?`<p class="tag" style="margin:4px 0 0">¡Meta cumplida! Bono ${money(cfg.bono)}</p>`:''}`:''}
    <div class="row2"><button class="btn" id="navInv" type="button">Inventario</button><button class="btn" id="navPago" type="button">Mi pago</button></div>
    ${acciones}
    <h3>Hoy: ${lav.length} lavados · ${money(total)}</h3>
    ${mio.length?`<ul class="list">${[...mio].reverse().map(r=>`<li><span class="t">${hhmm(new Date(r.hora))}</span><span class="x">${r.tabla==='lavados'?`${esc(VEHN[r.vehiculo]||r.vehiculo)} · ${esc(r.paquete)}`:`<i>${esc(EVT[r.tipo])}</i>`}</span><span class="p">${r.tabla==='lavados'?money(r.precio):''}</span></li>`).join('')}</ul>`:'<p class="empty">Todavía no hay nada registrado hoy.</p>'}
  </main>`;
  engancharCabecera();
  $$('[data-ev]').forEach(b=>b.onclick=()=>pantallaEvento(b.dataset.ev));
  const n=$('#nuevo');if(n)n.onclick=pantallaLavado;
  $('#navInv').onclick=()=>pantallaInventario(trabajador);
  $('#navPago').onclick=()=>pantallaMiPago(trabajador);
  pintarCola();
}

function pantallaEvento(tipo){
  let foto=null,gps,gpsP=ubicar();
  app.innerHTML=`${cabecera(EVT[tipo],true)}<main class="wrap">
    <h2>${EVT[tipo]}</h2><p>Toma una foto ${HINT[tipo]}. Se guarda la hora y tu ubicación.</p>
    <label class="shot big"><input type="file" accept="image/*" capture="environment">${ICAM}<span>Tomar foto</span><img hidden alt=""></label>
    <p id="gps" class="gps">Buscando tu ubicación…</p>
    <label>Nota (opcional)<input id="nota" maxlength="200" placeholder="Ej. se acabó el shampoo"></label>
    <button class="btn pri" id="ok" style="margin-top:18px" disabled>Guardar ${EVT[tipo].toLowerCase()}</button>
  </main>`;
  engancharCabecera(trabajador);
  gpsP.then(g=>{gps=g;const el=$('#gps');if(!el)return;
    if(!g){el.className='gps bad';el.textContent='No se pudo obtener la ubicación. Activa el GPS y permite el acceso.';return}
    if(cfg.ubic.lat!=null){const d=distancia(g,cfg.ubic);const ok=d<=cfg.ubic.radio;el.className='gps '+(ok?'ok':'bad');el.textContent=ok?`Ubicación confirmada: estás en el local (${d} m)`:`Estás a ${d} m del local. Se avisará al dueño.`}
    else{el.className='gps ok';el.textContent=`Ubicación obtenida (±${g.prec} m)`}
  });
  engancharFoto($('.shot'),EVT[tipo],r=>{foto=r;$('#ok').disabled=false});
  $('#ok').onclick=async()=>{
    busy('Guardando…');
    try{
      if(gps===undefined)gps=await gpsP;
      const al=[];
      if(!gps)al.push('sin_ubicacion');
      const d=gps&&cfg.ubic.lat!=null?distancia(gps,cfg.ubic):null;
      if(d!=null&&d>cfg.ubic.radio)al.push('fuera_de_rango');
      if(foto.vieja)al.push('foto_vieja');
      await encolar('eventos',{id:uid(),hora:new Date().toISOString(),tipo,trabajador:nombre,lat:gps?.lat??null,lng:gps?.lng??null,precision_m:gps?.prec??null,distancia_m:d,alertas:al.join(',')||null,nota:$('#nota').value.trim()||null},[foto.blob]);
      toast(`${EVT[tipo]} registrada a las ${hhmm(new Date())}`);
      trabajador();
    }catch(e){console.error(e);toast('No se pudo guardar',true)}finally{busy()}
  };
}

function pantallaLavado(){
  let veh=null,pq=null;const fotos=[];
  const etiquetas=['Frente','Lado','Atrás','Interior / extra'];
  const pintarPq=()=>$('#pqs').innerHTML=cfg.paquetes.map(p=>`<button type="button" class="tile${pq===p.id?' on':''}" data-p="${esc(p.id)}">${esc(p.nombre)}<small>${esc(p.desc)}</small>${veh?`<span class="pr">${money(p.precios[veh])}</span>`:''}</button>`).join('');
  app.innerHTML=`${cabecera('Nuevo lavado',true)}<main class="wrap">
    <h3 style="margin-top:6px">1. Vehículo</h3><div class="tiles" id="vs">${VEH.map(([k,n])=>`<button type="button" class="tile" data-v="${k}">${n}</button>`).join('')}</div>
    <h3>2. Lavado</h3><div class="tiles" id="pqs"></div>
    <h3>3. Fotos del carro terminado <small style="font-weight:400;font-size:15px">(mínimo ${cfg.minFotos})</small></h3>
    <div class="shots">${etiquetas.map((l,i)=>slotFoto(i,l)).join('')}</div>
    <label>Placa (opcional)<input id="placa" maxlength="12" autocapitalize="characters" placeholder="P123-456"></label>
    <button class="btn pri big" id="ok" style="margin-top:20px" disabled>Marcar como lavado</button>
  </main>`;
  engancharCabecera(trabajador);
  pintarPq();
  const listo=()=>{const n=fotos.filter(Boolean).length;const b=$('#ok');b.disabled=!(veh&&pq&&n>=cfg.minFotos);
    const p=cfg.paquetes.find(x=>x.id===pq);b.textContent=veh&&p?`Marcar como lavado · ${money(p.precios[veh])}`:'Marcar como lavado';
    if(veh&&pq&&n<cfg.minFotos)b.textContent=`Faltan ${cfg.minFotos-n} foto(s)`};
  $('#vs').onclick=e=>{const b=e.target.closest('[data-v]');if(!b)return;veh=b.dataset.v;$$('#vs .tile').forEach(x=>x.classList.toggle('on',x===b));pintarPq();listo()};
  $('#pqs').onclick=e=>{const b=e.target.closest('[data-p]');if(!b)return;pq=b.dataset.p;pintarPq();listo()};
  $$('.shot').forEach(el=>engancharFoto(el,'Lavado',r=>{fotos[+el.dataset.i]=r;listo()}));
  $('#ok').onclick=async()=>{
    const p=cfg.paquetes.find(x=>x.id===pq);const fs=fotos.filter(Boolean);
    busy('Guardando lavado…');
    try{
      await encolar('lavados',{id:uid(),hora:new Date().toISOString(),trabajador:nombre,vehiculo:veh,paquete:p.nombre,precio:Number(p.precios[veh]||0),placa:$('#placa').value.trim().toUpperCase()||null,alertas:fs.some(f=>f.vieja)?'foto_vieja':null,nota:null},fs.map(f=>f.blob));
      toast('Lavado registrado');trabajador();
    }catch(e){console.error(e);toast('No se pudo guardar',true)}finally{busy()}
  };
}

/* ----- Dueño ----- */
let dDia=dayKey(new Date()),dTab='resumen';
async function dueno(){
  app.innerHTML=`${cabecera('Panel del dueño')}<main class="wrap wide">
    <div class="bar"><button class="btn" id="prev" aria-label="Día anterior">‹</button><input type="date" id="dia" value="${dDia}"><button class="btn" id="next" aria-label="Día siguiente">›</button><button class="btn" id="hoy">Hoy</button></div>
    <nav class="tabs">${[['resumen','Resumen'],['lavados','Lavados'],['asistencia','Asistencia'],['inventario','Inventario'],['salarios','Salarios'],['ajustes','Ajustes']].map(([k,n])=>`<button data-t="${k}" class="${dTab===k?'on':''}">${n}</button>`).join('')}</nav>
    <div id="cont"><p class="empty">Cargando…</p></div></main>`;
  engancharCabecera();
  const mover=n=>{const d=new Date(dDia+'T12:00:00');d.setDate(d.getDate()+n);dDia=dayKey(d);dueno()};
  $('#prev').onclick=()=>mover(-1);$('#next').onclick=()=>mover(1);$('#hoy').onclick=()=>{dDia=dayKey(new Date());dueno()};
  $('#dia').onchange=e=>{if(e.target.value){dDia=e.target.value;dueno()}};
  $$('.tabs button').forEach(b=>b.onclick=()=>{dTab=b.dataset.t;dueno()});
  if(dTab==='ajustes')return ajustes();
  let evs,lav;
  try{await cargarCfg();[evs,lav]=await Promise.all([B.list('eventos',dDia),B.list('lavados',dDia)])}
  catch(e){console.error(e);$('#cont').innerHTML=`<div class="card"><b>No se pudieron cargar los datos.</b><p>Revisa tu conexión a internet. (${esc(e.message||e)})</p></div>`;return}
  const c=$('#cont');
  if(dTab==='resumen')c.innerHTML=resumen(evs,lav);
  if(dTab==='lavados')c.innerHTML=lav.length?lav.map(l=>`<article class="lav"><header><b>${hhmm(new Date(l.hora))}</b><b>${esc(VEHN[l.vehiculo]||l.vehiculo)} · ${esc(l.paquete)}</b><span>${esc(l.trabajador)}${l.placa?' · '+esc(l.placa):''}</span>${l.alertas?'<span class="tag warn">foto no tomada en el momento</span>':''}<span class="p">${money(l.precio)}</span></header><div class="strip">${(l.fotos||[]).map(f=>`<img data-ref="${esc(f)}" alt="Foto del lavado">`).join('')}</div></article>`).join('')+`<div class="foot"><button class="btn" id="csv">Descargar lavados del día (CSV)</button></div>`:'<p class="empty">No hay lavados este día.</p>';
  if(dTab==='asistencia')c.innerHTML=asistencia(evs);
  if(dTab==='inventario'){
    await cargarInv();
    let movs=[];try{movs=await B.list('inv_mov',dDia)}catch(e){console.warn(e)}
    c.innerHTML=renderInventarioDueno(movs);
  }
  if(dTab==='salarios'){
    let multas=[];try{multas=await B.listDia('multas',dDia)}catch(e){console.warn(e)}
    c.innerHTML=renderSalarios(evs,lav,multas);
  }
  for(const im of $$('img[data-ref]',c))B.src(im.dataset.ref).then(u=>{im.src=u}).catch(()=>{});
  c.onclick=e=>{const im=e.target.closest('img[data-ref]');if(im&&im.src){$('#lb img').src=im.src;$('#lb').hidden=false}};
  const cv=$('#csv');if(cv)cv.onclick=()=>{
    const q=v=>`"${String(v??'').replace(/"/g,'""')}"`;
    const rows=[['hora','trabajador','vehiculo','paquete','precio','placa'],...lav.map(l=>[hhmm(new Date(l.hora)),l.trabajador,VEHN[l.vehiculo]||l.vehiculo,l.paquete,l.precio,l.placa])];
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['﻿'+rows.map(r=>r.map(q).join(',')).join('\n')],{type:'text/csv'}));a.download=`lavados-${dDia}.csv`;a.click();
  };
  const gi=$('#goInv');if(gi)gi.onclick=()=>pantallaInventario(dueno);
  const fm=$('#fm');if(fm)fm.onsubmit=async e=>{
    e.preventDefault();
    const monto=Number($('#m_m').value);
    if(!monto)return toast('Pon un monto',true);
    busy('Guardando…');
    try{await B.insert('multas',{id:uid(),hora:new Date().toISOString(),dia:dDia,trabajador:$('#m_t').value,monto,motivo:$('#m_mo').value.trim()||'Sin motivo'});toast('Multa agregada');dueno()}
    catch(err){console.error(err);toast('No se pudo guardar',true)}finally{busy()}
  };
}
function renderInventarioDueno(movs){
  const pct=cfg.productos.filter(p=>p.tipo==='pct'),cant=cfg.productos.filter(p=>p.tipo==='cant');
  return `<h3 style="margin-top:0">Niveles actuales</h3>
    ${pct.map(p=>{const {pct:v,extra:ex}=nivelDe(p.id);return `<div class="hb"><span>${esc(p.nombre)}</span><i style="width:${v}%"></i><b>${v}%</b></div>${ex?`<p class="empty" style="margin:-4px 0 6px;text-align:left">+${ex} de más sin abrir</p>`:''}`}).join('')}
    ${cant.length?`<div class="kpis" style="margin-top:10px">${cant.map(p=>`<div class="kpi"><small>${esc(p.nombre)}</small><div class="num">${inv[p.id]??0}</div></div>`).join('')}</div>`:''}
    <h3>Movimientos del día</h3>
    ${movs.length?`<ul class="al">${movs.map(m=>{const p=cfg.productos.find(x=>x.id===m.producto);return `<li class="${m.tipo==='derrame'?'bad':'ok'}">${hhmm(new Date(m.hora))} · ${esc(p?p.nombre:m.producto)} — ${m.tipo==='derrame'?'Derrame/desperdicio: '+esc(m.nota||''):'Ajuste a '+esc(m.valor)}${m.trabajador?' · '+esc(m.trabajador):''}</li>`}).join('')}</ul>`:'<p class="empty">Sin movimientos este día.</p>'}
    <div class="foot"><button type="button" class="btn pri" id="goInv">Abrir inventario (editar)</button></div>`;
}
function renderSalarios(evs,lav,multas){
  const nombres=[...new Set([...evs,...lav].map(r=>r.trabajador).filter(Boolean))];
  if(!nombres.length)return '<p class="empty">No hay trabajadores registrados este día.</p>';
  return nombres.map(n=>cardSalario(n,lav,multas)).join('')+`
  <h3>Agregar multa</h3>
  <form id="fm" class="pq">
    <label>Trabajador<select id="m_t">${nombres.map(n=>`<option>${esc(n)}</option>`).join('')}</select></label>
    <div class="row2" style="margin:0"><label style="margin:0">Monto<input id="m_m" type="number" min="0" step="0.01" inputmode="decimal"></label><label style="margin:0">Motivo<input id="m_mo" maxlength="140" placeholder="Ej. llegó tarde"></label></div>
    <button class="btn acc" style="margin-top:10px">Agregar multa</button>
  </form>`;
}
$('#lb').onclick=()=>{$('#lb').hidden=true};

function alertasDia(evs,lav){
  const out=[],esHoy=dDia===dayKey(new Date()),now=minOf(new Date()),tol=Number(cfg.tolerancia)||0;
  const pas=dDia<dayKey(new Date());
  const ent=evs.find(e=>e.tipo==='entrada'),sal=evs.find(e=>e.tipo==='salida');
  if(!ent){if(pas||(esHoy&&now>mins(cfg.entrada)+tol))out.push(['bad','No se marcó entrada'])}
  else{const m=minOf(new Date(ent.hora));if(m>mins(cfg.entrada)+tol)out.push(['warn',`Entrada tarde: ${fmtMin(m)} (hora fijada ${cfg.entrada})`])}
  if(ent&&!sal&&(pas||(esHoy&&now>mins(cfg.salida)+60)))out.push(['bad','No se marcó salida'])
  if(sal){const m=minOf(new Date(sal.hora));if(m<mins(cfg.salida)-tol)out.push(['warn',`Salió antes: ${fmtMin(m)} (hora fijada ${cfg.salida})`])}
  const as=evs.find(e=>e.tipo==='almuerzo_salida'),ar=evs.find(e=>e.tipo==='almuerzo_regreso');
  if(as&&ar){const d=Math.round((new Date(ar.hora)-new Date(as.hora))/60000);if(d>Number(cfg.minAlmuerzo)+tol)out.push(['warn',`Almuerzo largo: ${d} min`])}
  if(ent)for(const t of turnos(evs))if(!t.hecha&&(pas||t.m+60<now)&&t.m>=minOf(new Date(ent.hora))-30&&(!sal||t.m<minOf(new Date(sal.hora))))out.push(['warn',`Faltó la foto del local de las ${fmtMin(t.m)}`]);
  for(const e of evs){const a=(e.alertas||'').split(',');
    if(a.includes('fuera_de_rango'))out.push(['bad',`${EVT[e.tipo]} (${hhmm(new Date(e.hora))}) marcada a ${e.distancia_m} m del local`]);
    if(a.includes('sin_ubicacion'))out.push(['warn',`${EVT[e.tipo]} (${hhmm(new Date(e.hora))}) sin ubicación`]);
    if(a.includes('foto_vieja'))out.push(['warn',`${EVT[e.tipo]} (${hhmm(new Date(e.hora))}): la foto no se tomó en el momento`]);}
  const fv=lav.filter(l=>l.alertas).length;if(fv)out.push(['warn',`${fv} lavado(s) con fotos que no se tomaron en el momento`]);
  return out;
}
function barras(mapa,total){
  const max=Math.max(1,...Object.values(mapa).map(v=>v.n));
  return Object.entries(mapa).filter(([,v])=>v.n).map(([k,v])=>`<div class="hb"><span>${esc(k)}</span><i style="width:${(v.n/max*100).toFixed(1)}%"></i><b>${v.n} · ${money(v.m)}</b></div>`).join('')||'<p class="empty">Sin datos</p>';
}
function resumen(evs,lav){
  const total=lav.reduce((a,l)=>a+Number(l.precio||0),0);
  const ent=evs.find(e=>e.tipo==='entrada'),sal=evs.find(e=>e.tipo==='salida');
  const ts=turnos(evs),hechas=ts.filter(t=>t.hecha).length;
  const tarde=ent&&minOf(new Date(ent.hora))>mins(cfg.entrada)+Number(cfg.tolerancia);
  const al=alertasDia(evs,lav);
  const porP={},porV={};
  for(const p of cfg.paquetes)porP[p.nombre]={n:0,m:0};
  for(const [,n] of VEH)porV[n]={n:0,m:0};
  for(const l of lav){(porP[l.paquete]??=({n:0,m:0})).n++;porP[l.paquete].m+=Number(l.precio||0);const vn=VEHN[l.vehiculo]||l.vehiculo;(porV[vn]??=({n:0,m:0})).n++;porV[vn].m+=Number(l.precio||0)}
  return `<div class="kpis">
    <div class="kpi"><small>Lavados</small><div class="num">${lav.length}</div></div>
    <div class="kpi"><small>Ingreso según la app</small><div class="num">${money(total)}</div><em>${lav.length?'ticket promedio '+money(total/lav.length):''}</em></div>
    <div class="kpi"><small>Entrada</small><div class="num">${ent?hhmm(new Date(ent.hora)):'—'}</div><em style="color:var(--${tarde?'bad':'ok'})">${ent?(tarde?'tarde':'a tiempo'):''}</em></div>
    <div class="kpi"><small>Salida</small><div class="num">${sal?hhmm(new Date(sal.hora)):'—'}</div></div>
    <div class="kpi"><small>Fotos del local</small><div class="num">${hechas}/${ts.length}</div></div>
  </div>
  <h3>Alertas</h3>${al.length?`<ul class="al">${al.map(([k,t])=>`<li class="${k}">${esc(t)}</li>`).join('')}</ul>`:'<ul class="al"><li class="ok">Todo en orden.</li></ul>'}
  <div class="cols"><section><h3>Por tipo de lavado</h3>${barras(porP)}</section><section><h3>Por vehículo</h3>${barras(porV)}</section></div>
  <p class="demo">Compara el ingreso de la app con el dinero de la caja al cierre: si no cuadra, hay lavados sin registrar.</p>`;
}
function asistencia(evs){
  if(!evs.length)return '<p class="empty">No hay registros este día.</p>';
  return evs.map(e=>{
    const d=e.distancia_m,tag=e.lat==null?'<span class="tag warn">sin ubicación</span>':d==null?`<span class="tag">±${esc(e.precision_m)} m</span>`:`<span class="tag ${d>cfg.ubic.radio?'bad':''}">${d>cfg.ubic.radio?'fuera del local · ':''}a ${esc(d)} m</span>`;
    return `<div class="ev"><span class="t">${hhmm(new Date(e.hora))}</span><div><b>${esc(EVT[e.tipo]||e.tipo)}</b><small>${esc(e.trabajador)}${e.nota?' · '+esc(e.nota):''}</small>${tag}${e.lat!=null?` <a href="https://maps.google.com/?q=${Number(e.lat)},${Number(e.lng)}" target="_blank" rel="noopener">ver mapa</a>`:''}</div>${e.foto?`<img data-ref="${esc(e.foto)}" alt="Foto">`:''}</div>`;
  }).join('');
}

async function ajustes(){
  await cargarCfg();
  const c=$('#cont'),u=cfg.ubic;
  c.innerHTML=`<form id="fa" style="max-width:720px">
    <label>Nombre del negocio<input id="a_neg" value="${esc(cfg.negocio)}"></label>
    <label>Moneda<input id="a_mon" value="${esc(cfg.moneda)}" maxlength="4"></label>
    <h3>Lavados y precios</h3>
    <div id="paqs">${cfg.paquetes.map((p,i)=>`<div class="pq" data-i="${i}"><div class="row2" style="margin:0"><label style="margin:0">Nombre<input class="p_n" value="${esc(p.nombre)}"></label><label style="margin:0">Qué incluye<input class="p_d" value="${esc(p.desc)}"></label></div>
      <div class="pgrid">${VEH.map(([k,n])=>`<label>${n}<input class="p_v" data-v="${k}" type="number" min="0" step="0.25" inputmode="decimal" value="${esc(p.precios[k]??0)}"></label>`).join('')}</div></div>`).join('')}</div>
    <h3>Horario</h3>
    <div class="pgrid"><label>Entrada<input id="a_ent" type="time" value="${esc(cfg.entrada)}"></label><label>Salida<input id="a_sal" type="time" value="${esc(cfg.salida)}"></label>
    <label>Tolerancia (min)<input id="a_tol" type="number" min="0" value="${esc(cfg.tolerancia)}"></label><label>Almuerzo (min)<input id="a_alm" type="number" min="0" value="${esc(cfg.minAlmuerzo)}"></label></div>
    <label>Horas de foto del local (separadas por coma)<input id="a_hl" value="${esc(cfg.horasLocal.join(', '))}" placeholder="09:00, 11:00, 14:00, 16:00"></label>
    <label>Fotos mínimas por lavado<select id="a_mf">${[2,3,4].map(n=>`<option ${cfg.minFotos==n?'selected':''}>${n}</option>`).join('')}</select></label>
    <h3>Ubicación del local</h3>
    <p id="u_txt" style="margin:0">${u.lat!=null?`Guardada: ${u.lat.toFixed(5)}, ${u.lng.toFixed(5)}`:'Todavía no está guardada. Párate dentro del local y toca el botón.'}</p>
    <button type="button" class="btn" id="u_btn" style="margin-top:10px">Usar mi ubicación actual</button>
    <label>Radio permitido (metros)<input id="a_rad" type="number" min="30" value="${esc(u.radio)}"></label>
    <h3>Productos de inventario</h3>
    <div id="prods">${cfg.productos.map((p,i)=>`<div class="pq" data-i="${i}"><div class="row2" style="margin:0"><label style="margin:0">Nombre<input class="pr_n" value="${esc(p.nombre)}"></label><label style="margin:0">Tipo<select class="pr_t"><option value="pct" ${p.tipo==='pct'?'selected':''}>Porcentaje (25/50/75/100)</option><option value="cant" ${p.tipo==='cant'?'selected':''}>Cantidad</option></select></label></div></div>`).join('')}</div>
    <button type="button" class="btn" id="addProd" style="margin-top:8px">+ Agregar producto</button>
    <h3>Meta y pago diario</h3>
    <div class="pgrid">
      <label>Meta de lavados al día<input id="a_meta" type="number" min="0" value="${esc(cfg.metaLavados)}"></label>
      <label>Bono si se cumple la meta<input id="a_bono" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(cfg.bono)}"></label>
      <label>Sueldo fijo por día<input id="a_sueldo" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(cfg.sueldoDia)}"></label>
    </div>
    <h3>PINs</h3>
    <div class="row2" style="margin:0"><label>PIN del trabajador<input id="a_pt" inputmode="numeric" value="${esc(cfg.pinT)}"></label><label>PIN del dueño<input id="a_pd" inputmode="numeric" value="${esc(cfg.pinD)}"></label></div>
    <div class="foot"><button class="btn pri">Guardar ajustes</button></div>
  </form>`;
  let nu={...u};
  $('#addProd').onclick=()=>{$('#prods').insertAdjacentHTML('beforeend','<div class="pq"><div class="row2" style="margin:0"><label style="margin:0">Nombre<input class="pr_n" placeholder="Ej. Desengrasante"></label><label style="margin:0">Tipo<select class="pr_t"><option value="pct">Porcentaje (25/50/75/100)</option><option value="cant">Cantidad</option></select></label></div></div>')};
  $('#u_btn').onclick=async()=>{busy('Buscando ubicación…');const g=await ubicar();busy();if(!g)return toast('No se pudo obtener la ubicación',true);nu.lat=g.lat;nu.lng=g.lng;$('#u_txt').textContent=`Nueva: ${g.lat.toFixed(5)}, ${g.lng.toFixed(5)} (±${g.prec} m). Toca Guardar.`};
  $('#fa').onsubmit=async e=>{
    e.preventDefault();
    const hl=$('#a_hl').value.split(',').map(s=>s.trim()).filter(s=>/^\d{1,2}:\d{2}$/.test(s)).map(s=>s.padStart(5,'0'));
    const pqs=$$('#paqs .pq').map((el,i)=>({id:cfg.paquetes[i].id,nombre:$('.p_n',el).value.trim()||cfg.paquetes[i].nombre,desc:$('.p_d',el).value.trim(),precios:Object.fromEntries($$('.p_v',el).map(x=>[x.dataset.v,Number(x.value)||0]))}));
    const pt=$('#a_pt').value.trim(),pd=$('#a_pd').value.trim();
    if(!pt||!pd)return toast('Los PIN no pueden quedar vacíos',true);
    const productos=$$('#prods .pq').map((el,i)=>({id:(cfg.productos[i]&&cfg.productos[i].id)||uid(),nombre:$('.pr_n',el).value.trim(),tipo:$('.pr_t',el).value})).filter(p=>p.nombre);
    const nuevo={...cfg,negocio:$('#a_neg').value.trim()||'Mi Carwash',moneda:$('#a_mon').value.trim()||'$',paquetes:pqs,entrada:$('#a_ent').value||cfg.entrada,salida:$('#a_sal').value||cfg.salida,tolerancia:Number($('#a_tol').value)||0,minAlmuerzo:Number($('#a_alm').value)||60,horasLocal:hl,minFotos:Number($('#a_mf').value),ubic:{...nu,radio:Number($('#a_rad').value)||150},pinT:pt,pinD:pd,productos,metaLavados:Number($('#a_meta').value)||0,bono:Number($('#a_bono').value)||0,sueldoDia:Number($('#a_sueldo').value)||0};
    busy('Guardando…');
    try{await B.setCfg(nuevo);cfg=mezclar(nuevo);LS.set('cw_cfg',cfg);toast('Ajustes guardados');dueno()}
    catch(err){console.error(err);toast('No se pudo guardar. Revisa la conexión.',true)}finally{busy()}
  };
}

/* ---------- Arranque ---------- */
if('serviceWorker' in navigator&&(location.protocol==='https:'||location.hostname==='localhost'))navigator.serviceWorker.register('sw.js').catch(()=>{});
cargarCfg().finally(()=>{inicio();procesar()});
}
