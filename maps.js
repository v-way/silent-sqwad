'use strict';
window.terrain=(()=>{
 const names={frost:'霜线试验站',port:'潮汐港',ridge:'赤岩矿区',dam:'云岭水库',polar:'极夜冻原'};
 const info=document.querySelector('#info'),list=document.querySelector('#list');
 let db,spec,active='',wanted=[],generation=0,inProgress=0,download='';
 const saved=new Set(), memory=new Map(), jobs=new Map(), ready=new Map(), errors={}, ui={};
 const key=(m,i)=>m+'/'+i+'-'+spec[m][i][1];
 const size=n=>(n/1048576).toFixed(1)+' MB';
 const promise=req=>new Promise((ok,no)=>{req.onsuccess=()=>ok(req.result);req.onerror=()=>no(req.error)});
 const storage=(mode='readonly')=>db.transaction('tiles',mode).objectStore('tiles');
 function note(s){info.textContent=s}
 function refresh(m){
   const part=spec[m],u=ui[m],running=download===m;
   let total=0,bytes=0,count=0;
   part.forEach(([n],i)=>{total+=n;if(saved.has(key(m,i))){bytes+=n;count++}});
   const full=count===part.length;
   u.text.textContent=(full?'已缓存 · ':bytes?size(bytes)+' / ':'')+size(total);
   u.bar.value=bytes/total;
   u.btn.textContent=running?'暂停':full?'已下载':bytes?'继续':'下载';
   u.btn.disabled=!db||full||!!download&&!running;
   u.clear.disabled=!db||running||!bytes;
   u.div.dataset.count=count
 }
 function refreshAll(){Object.keys(ui).forEach(refresh)}
 async function init(){
   const response=await fetch('maps.json',{cache:'no-cache'});
   if(!response.ok)throw Error('地图索引加载失败');
   spec=await response.json();
   try{
     const req=indexedDB.open('sqwad-ground-v1',1);
     req.onupgradeneeded=()=>req.result.createObjectStore('tiles');
     db=await promise(req);
     const keys=await promise(storage().getAllKeys());
     const valid=new Set(Object.keys(names).flatMap(m=>spec[m].map((_,i)=>key(m,i))));
     for(const k of keys)if(valid.has(k))saved.add(k);else storage('readwrite').delete(k)
   }catch{db=null}
   for(const [m,name] of Object.entries(names)){
     const div=document.createElement('div');div.className='row';div.id='map-'+m;
     div.innerHTML='<div><b></b><span></span><progress max="1"></progress></div><button class="main"></button><button>清理</button>';
     div.querySelector('b').textContent=name;
     const [btn,clear]=div.querySelectorAll('button');
     ui[m]={div,text:div.querySelector('span'),bar:div.querySelector('progress'),btn,clear};
     list.appendChild(div);
     btn.onclick=()=>batch(m);
     clear.onclick=async()=>{
       const keys=spec[m].map((_,i)=>key(m,i));
       const store=storage('readwrite');
       try{
         await Promise.all(keys.map(k=>promise(store.delete(k))));
         keys.forEach(k=>{saved.delete(k);memory.delete(k)});
         note(name+'已清理，仍可直接开局。');refresh(m)
       }catch{note('清理失败，请检查浏览器存储权限。')}
     };
   }
   refreshAll();note(db?'下载保存在当前浏览器，换设备后需要重新下载。':'浏览器存储不可用，仍可在线进入对局。');
   pump()
 }
 async function load(m,i,save){
   const id=key(m,i);
   let job=jobs.get(id);
   if(!job){
     job=(async()=>{
       if(memory.has(id))return memory.get(id);
       if(db&&saved.has(id)){
         const data=await promise(storage().get(id)).catch(()=>null);
         if(data&&data.byteLength===spec[m][i][0])return data;
         saved.delete(id);refresh(m)
       }
       const ac=new AbortController(),timer=setTimeout(()=>ac.abort(),20000);
       try{
         const r=await fetch('terrain/'+m+'/'+i+'.webp?v='+spec[m][i][1],{signal:ac.signal});
         if(!r.ok)throw Error('地图请求失败');
         const data=await r.arrayBuffer();
         if(data.byteLength!==spec[m][i][0])throw Error('地图块不完整');
         if(window.crypto?.subtle){
           const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',data));
           const hex=Array.from(hash.slice(0,8),b=>b.toString(16).padStart(2,'0')).join('');
           if(hex!==spec[m][i][1])throw Error('地图版本不符')
         }
         return data
       }finally{clearTimeout(timer)}
     })();jobs.set(id,job)
   }
   try{
     const bytes=await job;
     if(save&&db&&!saved.has(id)){
       const store=storage('readwrite');
       await new Promise((ok,no)=>{
         store.transaction.oncomplete=ok;
         store.transaction.onabort=()=>no(Error('存储空间不足'));
         store.put(bytes,id)
       });
       saved.add(id);refresh(m)
     }
     if(!save){
       memory.set(id,bytes);if(memory.size>12)memory.delete(memory.keys().next().value)
     }
     return bytes
   }finally{jobs.delete(id)}
 }
 async function batch(m){
   if(download===m){generation++;download='';refreshAll();note('已暂停，已完成的部分会保留。');return}
   if(download||!db)return;
   const gen=++generation;download=m;refreshAll();note('正在下载'+names[m]+'，进入对局会自动暂停预下载。');
   let next=0;
   async function worker(){
     while(gen===generation&&next<spec[m].length){
       const i=next++;
       if(!saved.has(key(m,i)))await load(m,i,true)
     }
   }
   try{
     await Promise.all([worker(),worker(),worker()]);
     if(gen===generation)note(names[m]+'下载完成，可直接使用本机高清地形。')
   }catch(e){
     if(gen===generation){note('下载中断，检查网络或剩余空间后点击继续。');generation++;download='';refreshAll()}
   }finally{if(gen===generation){download='';refreshAll()}}
 }
 const busy=new Set();
 function pump(){
   if(!spec||!active)return;
   for(const i of wanted){
     if(inProgress>=3)break;
     const m=active,id=key(m,i);
     if(busy.has(id)||ready.has(i)||errors[id]>Date.now())continue;
     busy.add(id);inProgress++;
     load(m,i,false).then(bytes=>{
       if(active===m&&wanted.includes(i))ready.set(i,bytes)
     }).catch(()=>{errors[id]=Date.now()+3500}).finally(()=>{busy.delete(id);inProgress--;pump()})
   }
 }
 init().catch(e=>{console.error(e);note('地图列表加载失败，请刷新重试。')});
 return {
   view(m,ids){
     if(m&&download)batch(download);
     if(m!==active)ready.clear();
     active=m;wanted=ids;
     for(const i of ready.keys())if(!wanted.includes(i))ready.delete(i);
     pump()
   },
   available(m){return active===m&&ready.size?ready.keys().next().value:-1},
   take(i){const buffer=ready.get(i);ready.delete(i);wanted=wanted.filter(x=>x!==i);return buffer}
 }
})();
