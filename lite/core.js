'use strict';
// The engine requests its two files concurrently. Fetch independent pieces
// and stream them to the engine in order, retaining successful retries.
const pendingCore=new Map();
window.readCore=async function(file){
 if(pendingCore.has(file)){
  const entry=pendingCore.get(file);
  pendingCore.delete(file);
  return entry
 }
 const spec=SQ.chunks[file];
 if(!spec)throw Error('Unknown file '+file);
 const total=Object.values(SQ.chunks).reduce((n,s)=>n+s.size,0);
 const parts=new Array(spec.parts.length);
 let next=0,emit=0;
 const type=file.endsWith('.wasm')?'application/wasm':'application/octet-stream';
 async function read(i){
  const [path,size]=spec.parts[i];
  let reported=0;
  for(let attempt=0;attempt<3;attempt++){
   const controller=new AbortController();
   let timer;
   function timeout(){clearTimeout(timer);timer=setTimeout(()=>controller.abort(),18000+attempt*12000)}
   timeout();
   try{
    const res=await fetch(path,{signal:controller.signal,cache:attempt?'reload':'force-cache'});
    if(!res.ok)throw Error(String(res.status));
    const data=new Uint8Array(size),reader=res.body.getReader();
    let offset=0;
    while(true){
     const {value,done}=await reader.read();
     if(done)break;
     timeout();
     data.set(value,offset);offset+=value.length;
     if(offset>reported){
      window.coreProgress=(window.coreProgress||0)+offset-reported;
      reported=offset;
      if(coreProgress<total)launchLobby.progress(coreProgress,total)
     }
    }
    if(offset!==size)throw Error('incomplete download');
    return data
   }catch(err){if(attempt===2)throw err}finally{clearTimeout(timer)}
  }
 }
 async function load(){
  while(next<parts.length){
   const i=next++
   parts[i]=await read(i)
  }
 }
 await Promise.all(Array.from({length:4},load))
 if(window.coreProgress===total)launchLobby.progress(total,total)
 const packed=new Uint8Array(spec.size)
 let pos=0
 for(const part of parts){packed.set(part,pos);pos+=part.length}
 const raw=await new Promise((resolve,reject)=>{
  if(decoderError)return reject(decoderError)
  waiting.set(file,{resolve,reject})
  unpacker.postMessage({file,packed},[packed.buffer])
 })
 if(raw.length!==SQ.files[file])throw Error('资源长度异常')
 if(file==='game.pck')await installGround(raw)
 return new Response(raw,{headers:{'Content-Type':type}})
}
const unpacker=new Worker('unpack.js',{type:'module'})
const waiting=new Map()
let decoderError,completed=0
unpacker.onerror=e=>{
 decoderError=Error(e.message||'解压程序启动失败')
 for(const job of waiting.values())job.reject(decoderError)
 waiting.clear();unpacker.terminate()
}
unpacker.onmessage=({data:{file,raw,error}})=>{
 const job=waiting.get(file)
 waiting.delete(file)
 if(error)job.reject(Error(error))
 else job.resolve(raw)
 if(++completed===Object.keys(SQ.chunks).length)unpacker.terminate()
}
for(const file of Object.keys(SQ.chunks)){
 const entry=window.readCore(file)
 entry.catch(e=>{console.error(e);launchLobby.fail()})
 pendingCore.set(file,entry)
}
