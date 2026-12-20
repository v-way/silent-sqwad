'use strict';
// The original game pack already contains each material as an imported
// texture. Reuse the embedded WebP streams instead of downloading a second set.
window.terrain=(()=>{
 const names={frost:'霜线试验站',port:'潮汐港',ridge:'赤岩矿区',dam:'云岭水库',polar:'极夜冻原'}
 const list=document.querySelector('#list'),info=document.querySelector('#info')
 const worker=new Worker('ground.js')
 const cache=new Map(),saved=new Set(),rows={},ready=new Map()
 let requested=''
 let db,active='',wanted=[],batch='',busy=null,initialized=false
 const key=(map,index)=>map+'/'+index
 const req=r=>new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})
 const store=mode=>db.transaction('tiles',mode).objectStore('tiles')
 const count=m=>SQ.plans[m].size[0]*SQ.plans[m].size[1]/(m==='frost'?1536*1600:1280*1080)
 const size=m=>m==='frost'?1538*1602*3:1282*1082*3
 function refresh(){
  for(const [map,u] of Object.entries(rows)){
   let n=0
   for(let i=0;i<count(map);i++)if(saved.has(key(map,i)))n++
   u.bar.value=n/count(map)
   u.status.textContent=n+'/'+count(map)+' 块 · 已存 '+Math.ceil(n*size(map)/1e6)+' / '+Math.ceil(count(map)*size(map)/1e6)+' MB'
   u.save.closest('.row').classList.toggle('running',batch===map)
   u.save.disabled=!db||n===count(map)||!!active||u.clearing===true
   const progress=n&&n*100<count(map)?'<1':Math.floor(n*100/count(map))
   u.save.textContent=batch===map?'暂停 '+progress+'%':n===count(map)?'完成':n?'继续':'预生成'
   u.clear.disabled=!db||!n||!!batch||!!busy?.save||u.clearing===true
  }
 }
 async function storage(){
  try{
   const request=indexedDB.open('sqwad-raster-'+SQ.version,1)
   request.onupgradeneeded=()=>request.result.createObjectStore('tiles')
   db=await req(request)
   for(const k of await req(store('readonly').getAllKeys()))saved.add(k)
   info.textContent='可以直接开局。预生成会占用本机空间，进局自动暂停。'
  }catch{db=null;info.textContent='无法保存缓存，仍可直接开局。'}
  refresh()
  if(requested&&db)start(requested)
 }
 function start(map){
  requested=map
  if(!db||!rows[map]||active||rows[map].clearing)return
  requested=''
  info.textContent='正在生成'+names[map]+'，可切换地图，已完成的部分会保留。'
  batch=map;refresh();pump()
 }
 for(const [map,title] of Object.entries(names)){
  const el=document.createElement('div')
  el.id='map-'+map;el.className='row'
  el.innerHTML='<div><b></b><span></span><progress max="1"></progress></div><button class="main"></button><button>清理</button>'
  el.querySelector('b').textContent=title;list.appendChild(el)
  const [save,clear]=el.querySelectorAll('button')
  rows[map]={save,clear,status:el.querySelector('span'),bar:el.querySelector('progress')}
  rows[map].bar.setAttribute('aria-label',title+'生成进度')
  save.onclick=()=>{
   if(batch!==map){start(map);return}
   batch='';info.textContent=title+'已暂停，已完成的部分会保留。';refresh()
  }
  clear.onclick=async()=>{
   rows[map].clearing=true;refresh()
   try{
    const st=store('readwrite')
    const done=new Promise((ok,no)=>{st.transaction.oncomplete=ok;st.transaction.onabort=no})
    for(let i=0;i<count(map);i++)st.delete(key(map,i))
    await done
    for(let i=0;i<count(map);i++)saved.delete(key(map,i))
    refresh()
   }catch{info.textContent='清理失败，请重试'}finally{rows[map].clearing=false;refresh()}
  }
 }
 refresh();storage()
 function remember(map,index,bytes){
  if(active===map&&wanted.includes(index)){
   cache.set(key(map,index),bytes)
   if(cache.size>6)cache.delete(cache.keys().next().value)
   ready.set(index,bytes)
  }
 }
 async function pump(){
  if(!initialized||busy)return
  let map=active,index
  if(map){
   for(const i of wanted){
    const b=cache.get(key(map,i))
    if(b)ready.set(i,b)
   }
   index=wanted.find(i=>!ready.has(i))
   if(index===undefined)return
  }else if(batch){
   map=batch;index=0
   while(index<count(map)&&saved.has(key(map,index)))index++
   if(index===count(map)){batch='';info.textContent=names[map]+'已生成，可直接开局。';refresh();return}
  }else return
  busy={map,index,save:!active}
  const id=key(map,index)
  if(saved.has(id)){
   try{
    const bytes=await req(store('readonly').get(id))
    if(bytes?.byteLength===size(map)){
     remember(map,index,bytes);busy=null;pump();return
    }
   }catch{}
   saved.delete(id);refresh()
  }
  worker.postMessage({map,index})
 }
 worker.onmessage=async({data:{map,index,bytes}})=>{
  if(bytes.length!==size(map))throw Error('地形尺寸错误')
  if(busy.save&&batch===map){
   try{
    const st=store('readwrite')
    await new Promise((ok,no)=>{
     st.transaction.oncomplete=ok;st.transaction.onabort=no
     st.put(bytes,key(map,index))
    })
    saved.add(key(map,index))
   }catch{batch='';info.textContent='没有足够的缓存空间，可以直接进入对局。'}
   refresh()
  }
  remember(map,index,bytes)
  busy=null;refresh();pump()
 }
 worker.onerror=e=>{console.error(e.message);info.textContent='地形生成失败，请重新加载';window.launchLobby.fail(info.textContent)}
 async function rgb(blob){
  const im=await createImageBitmap(blob)
  const c=document.createElement('canvas')
  c.width=im.width;c.height=im.height
  const ctx=c.getContext('2d');ctx.drawImage(im,0,0);im.close()
  const rgba=ctx.getImageData(0,0,c.width,c.height).data
  const out=new Uint8Array(c.width*c.height*3)
  for(let j=0,i=0;i<rgba.length;i+=4){out[j++]=rgba[i];out[j++]=rgba[i+1];out[j++]=rgba[i+2]}
  return out
 }
 async function platform(){
  const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),12000)
  try{
   const r=await fetch('platform.webp',{cache:'force-cache',signal:ctrl.signal})
   if(!r.ok)throw Error('平台纹理未加载')
   return await rgb(await r.blob())
  }finally{clearTimeout(timer)}
 }
 const earlyPlatform=platform().catch(()=>null)
 window.installGround=async bytes=>{
  const unique={},materials={}
  for(const [map,assets] of Object.entries(SQ.textures)){
   const textures=materials[map]={}
   for(const [id,[start,end]] of Object.entries(assets)){
    unique[start]??=rgb(new Blob([bytes.subarray(start,end)],{type:'image/webp'}))
    textures[id]=start
   }
  }
  await Promise.all(Object.keys(unique).map(async k=>{unique[k]=await unique[k]}))
  for(const textures of Object.values(materials)){
   for(const id of Object.keys(textures))textures[id]=unique[textures[id]]
  }
  materials.frost.platform=await earlyPlatform||await platform()
  worker.postMessage({plans:SQ.plans,materials},[...Object.values(unique),materials.frost.platform].map(v=>v.buffer))
  initialized=true;pump()
 }
 return {
  download:start,
  view(map,ids){
   if(map&&batch){info.textContent='已暂停生成'+names[batch]+'，对局结束后可继续。';batch=''}
   if(map!==active){ready.clear();cache.clear()}
   active=map;wanted=ids
   for(const i of ready.keys())if(!ids.includes(i))ready.delete(i)
   refresh();pump()
  },
  available(map){return active===map&&ready.size?ready.keys().next().value:-1},
  take(i){const b=ready.get(i);ready.delete(i);wanted=wanted.filter(x=>x!==i);return b}
 }
})()
