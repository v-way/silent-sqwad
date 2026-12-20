'use strict';
// The original game pack already contains each material as an imported
// texture. Reuse the embedded WebP streams instead of downloading a second set.
window.terrain=(()=>{
 const names={frost:'霜线试验站',port:'潮汐港',ridge:'赤岩矿区',dam:'云岭水库',polar:'极夜冻原'}
 const list=document.querySelector('#list'),info=document.querySelector('#info')
 let worker,prepared='',retryAt=0
 const sources={}
 const retry=document.createElement('button')
 retry.id='detailStatus';retry.hidden=true;retry.style.pointerEvents='auto'
 document.querySelector('#stage').appendChild(retry)
 retry.onclick=()=>{retryAt=0;retry.hidden=true;pump()}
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
  if(Date.now()<retryAt)return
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
  try{
   if(prepared!==map)await prepare(map)
   if((active||batch)!==map){busy=null;refresh();pump();return}
   worker.postMessage({map,index})
  }catch(e){groundFailed(e)}
 }
 const receive=async({data:{map,index,bytes}})=>{
  if(bytes.length!==size(map))return groundFailed(Error('地形尺寸错误'))
  retry.hidden=true;retryAt=0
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
 function groundFailed(error){
  console.error(error)
  worker?.terminate();worker=null;prepared=''
  const map=busy?.map
  busy=null
  if(map&&map===batch){batch='';info.textContent=names[map]+'生成失败，点地图按钮重试。'}
  refresh()
  if(map&&map===active){
   retry.textContent='地形加载失败，点此重试'
   retry.hidden=false;retryAt=Date.now()+5000
   setTimeout(pump,5100)
  }else pump()
 }
 async function rgb(blob){
  // Some in-app browsers can display WebP but cannot create a bitmap from a Blob.
  const c=document.createElement('canvas')
  let im,url
  try{
   if(typeof createImageBitmap==='function'){
    try{im=await createImageBitmap(blob)}catch{}
   }
   if(!im){
    im=new Image()
    url=URL.createObjectURL(blob)
    await new Promise((ok,no)=>{
     im.onload=ok;im.onerror=()=>no(Error('浏览器无法读取地图图片'));im.src=url
    })
   }
   c.width=im.width;c.height=im.height
   const ctx=c.getContext('2d');ctx.drawImage(im,0,0)
   const rgba=ctx.getImageData(0,0,c.width,c.height).data
   const out=new Uint8Array(c.width*c.height*3)
   for(let j=0,i=0;i<rgba.length;i+=4){out[j++]=rgba[i];out[j++]=rgba[i+1];out[j++]=rgba[i+2]}
   return out
  }finally{
   im?.close?.();if(url)URL.revokeObjectURL(url)
   c.width=c.height=0
  }
 }
 async function platform(){
  for(const path of ['platform.webp','../platform.webp']){
   const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),6000)
   try{
    const r=await fetch(path,{cache:'force-cache',signal:ctrl.signal})
    if(r.ok)return await rgb(await r.blob())
   }catch{}finally{clearTimeout(timer)}
  }
  throw Error('站台图片暂时不可用')
 }
 // Keep only the compressed texture slices. Never gate engine startup on a
 // particular map or allocate decoded images for all five maps at once.
 window.installGround=bytes=>{
  const unique=new Map()
  for(const [map,assets] of Object.entries(SQ.textures)){
   const textures=sources[map]={}
   for(const [id,[start,end]] of Object.entries(assets)){
    if(!unique.has(start))unique.set(start,new Blob([bytes.subarray(start,end)],{type:'image/webp'}))
    textures[id]=unique.get(start)
   }
  }
  initialized=true;pump()
 }
 async function prepare(map){
  const textures={}
  if(map==='frost')textures.platform=await platform()
  for(const [id,blob] of Object.entries(sources[map])){
   if((active||batch)!==map)return
   textures[id]=await rgb(blob)
  }
  if(!worker){
   worker=new Worker('ground.js')
   worker.onmessage=receive
   worker.onerror=e=>{e.preventDefault();groundFailed(Error(e.message||'地形组件不可用'))}
  }
  worker.postMessage({plans:SQ.plans,materials:{[map]:textures}},Object.values(textures).map(v=>v.buffer))
  prepared=map
 }
 return {
  download:start,
  view(map,ids){
   if(map&&batch){info.textContent='已暂停生成'+names[batch]+'，对局结束后可继续。';batch=''}
   if(map!==active){ready.clear();cache.clear();retry.hidden=true;retryAt=0}
   active=map;wanted=ids
   for(const i of ready.keys())if(!ids.includes(i))ready.delete(i)
   refresh();pump()
  },
  available(map){return active===map&&ready.size?ready.keys().next().value:-1},
  take(i){const b=ready.get(i);ready.delete(i);wanted=wanted.filter(x=>x!==i);return b}
 }
})()
