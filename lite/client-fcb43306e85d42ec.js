'use strict';
const $=s=>document.querySelector(s),stage=$('#stage'),canvas=$('#canvas'),body=document.body;
let turned=false,vertical=false,active=false;
let touch=matchMedia('(pointer:coarse)').matches;
const queue=[],points=new Map();
function send(...e){
 const last=queue[queue.length-1];
 if(last&&last[0]===e[0]&&e[0]==='move'){queue[queue.length-1]=e;return}
 if(last&&last[0]==='aim'&&e[0]==='aim'&&last[3]===e[3]){queue[queue.length-1]=e;return}
 queue.push(e)
}
function reset(){
 const sweeping=owners.has('loot');
 points.clear();queue.length=0;send('reset');send('touchMode',touch);
 if(sweeping)send('loot',false);
 releaseControls()
}
function inputMode(value){
 touch=value;body.classList.toggle('touch',touch);$('#mode').textContent=touch?'切至键鼠':'切至触控';reset()
}
let magnification=1;
function backing(){
 const menu=['start','hub','depot'].includes(body.dataset.screen);
 const width=parseFloat(canvas.style.width);
 const density=window.devicePixelRatio||1;
 const limit=window.launchLobby.safe?1280:window.launchLobby.tablet?1920:menu?2880:1920;
 const unit=Math.round(Math.min(limit,Math.max(1024,width*density))/8);
 if(canvas.width!==unit*8){canvas.width=unit*8;canvas.height=unit*5}
}
function layout(){
 const upright=innerHeight>innerWidth;
 turned=upright&&!vertical;
 const w=turned?innerHeight:innerWidth,h=turned?innerWidth:innerHeight;
 body.classList.toggle('portrait',upright);stage.classList.toggle('turned',turned);
 stage.classList.toggle('narrow',w<560);
 stage.classList.toggle('short',h<390);
 const key=Math.max(44,Math.min(56,h*.113));
 const span=Math.min(w*.32,h*.272,144);
 stage.style.setProperty('--u',key+'px');
 stage.style.setProperty('--stick',Math.round(span)+'px');
 stage.style.setProperty('--fire-stick',Math.round(span*1.1)+'px');
 stage.style.width=w+'px';stage.style.height=h+'px';
 const menu=['start','hub','depot'].includes(body.dataset.screen);
 const factor=Math.floor(Math.min(w/8,(h-(menu?34:0))/5))/160;
 magnification=vertical&&upright?2.15:h<=500?1.72:h<=820&&touch?1.38:touch?1.24:1.12;
 const gutter=(w-factor*1280)/2;
 stage.classList.toggle('wings',gutter>=key+20 && h>300);
 stage.style.setProperty('--rail',Math.max(12,Math.min(w*.06,(gutter-key)/2))+'px');
 stage.style.setProperty('--inset',Math.max(14,Math.min(w*.035,(gutter-span)/2))+'px');
 stage.style.setProperty('--mapInset', Math.round((w-factor*1280)/2+factor*1280*.185+10)+'px');
 stage.classList.toggle('sidePause',(w-factor*1280)/2>parseFloat(stage.style.getPropertyValue('--u'))*1.1+w*.022);
 canvas.style.width=Math.round(factor*1280)+'px';canvas.style.height=Math.round(factor*800)+'px';
 canvas.style.left=Math.round((w-factor*1280)/2)+'px';
 canvas.style.top=Math.round((h-factor*800)/2)+'px';
 const hud=$('#touchHud');
 for(const k of ['top','left','width','height'])hud.style[k]=canvas.style[k];
 backing();reset()
}
async function landscape(){
 try{if(!document.fullscreenElement&&document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen()}catch{}
 try{if(screen.orientation?.lock)await screen.orientation.lock('landscape')}catch{}
 layout()
}
// These files are requested only after Godot has initialized, independently
// of the 495 full-resolution map tiles and the gameplay collision data.
const previews=new Map();
let musicData=null;
async function extra(path){
 for(let n=0;n<3;n++){
  const control=new AbortController(),timeout=setTimeout(()=>control.abort(),16000);
  try{
   const res=await fetch(path,{cache:n?'reload':'force-cache',signal:control.signal});
   if(res.ok)return await res.arrayBuffer()
  }catch{}finally{clearTimeout(timeout)}
 }
 return null
}
window.squad={
 preview(){},sheet(){return null},
 music(){
  if(window.launchLobby.safe)return;
  const load=()=>extra('theme.mp3?v=736').then(bytes=>{musicData=bytes})
  // Keep music decoding out of the first frame on tablets.
  if(window.launchLobby.tablet)document.addEventListener('pointerdown',load,{once:true,capture:true})
  else load()
 },
 takeMusic(){const bytes=musicData;musicData=null;return bytes},
 ...window.terrain,...window.launchLobby,landscape,
 zoom(){return magnification},
 context(name){
  body.dataset.context=name;
  const words={stopAid:'取消救援',aid:'救援',stopSearch:'取消搜索',list:'物资',case:'搜索',take:'拾取',valuable:'拾取'};
  $('[data-op=use]').textContent=words[name]||'拾取';
 },
 screen(name){
   if(name!==body.dataset.screen&&!['field','loot'].includes(name))reset();
   const old=body.dataset.screen;body.dataset.screen=name;
   if(['hub','depot'].includes(old)||['hub','depot'].includes(name))layout();
   if(!active){active=true;layout();canvas.focus()}
 },
 poll(){return queue.length?JSON.stringify(queue.splice(0)):''}
};
function local(el,ev){
 const r=el.getBoundingClientRect();
 return turned?[(ev.clientY-r.top)/r.height,1-(ev.clientX-r.left)/r.width]:[(ev.clientX-r.left)/r.width,(ev.clientY-r.top)/r.height]
}
const moveStick=$('#move'),aimStick=$('#aim');
const owners=new Map();
function beginControl(e,el,role){
 if(owners.has(role)){e.preventDefault();e.stopPropagation();return false}
 owners.set(role,e.pointerId);claim(el,e);return true
}
function resting(el){
 el.classList.remove('pressed','firing','directed');
 el.querySelector('i').style.transform='';

}
function releaseControls(){
 owners.clear();
 for(const stick of [moveStick,aimStick])resting(stick);
 for(const el of document.querySelectorAll('[data-op].pressed'))el.classList.remove('pressed')
}
function vector(el,x,y){
 const mag=Math.hypot(x,y),isMove=el===moveStick;
 const dead=isMove ? .09 : .035;
 const limit=isMove ? .69 : 1;
 const power=Math.min(1,Math.max(0,(mag-dead)/(limit-dead)));
 const unit=mag>0?power/mag:0;
 x*=unit;y*=unit;
 el.querySelector('i').style.transform='translate('+x*61+'%,'+y*61+'%)';
 if(!isMove){
  el.classList.toggle('directed',power>0);
  if(power>0)el.style.setProperty('--bearing',Math.atan2(y,x)+'rad')
 }
 const fire=!isMove&&mag>1;
 el.classList.toggle('firing',fire);
 send(el.id,x,y,fire)
}
function stick(el,e){
 const [x,y]=local(el,e);
 vector(el,x*2-1,y*2-1)
}
function claim(el,e){
 if(e.cancelable)e.preventDefault();e.stopPropagation();points.set(e.pointerId,el);
 try{el.setPointerCapture(e.pointerId)}catch{}
}
for(const el of document.querySelectorAll('.stick,[data-op]')){
 const role=el.dataset.op||el.id;
 el.addEventListener('pointerdown',e=>{
   if(!el.dataset.op){
    const [x,y]=local(el,e);
    if(Math.hypot(x-.5,y-.5)>.5)return
   }
   if(!beginControl(e,el,role))return;
   el.classList.add('pressed');
   if(el.dataset.op)send(el.dataset.op,true);else stick(el,e)
 });
 el.addEventListener('pointermove',e=>{
  if(points.get(e.pointerId)!==el||el.dataset.op)return;
  stick(el,e)
 });
 function end(e){
   if(points.get(e.pointerId)!==el)return;
   points.delete(e.pointerId);owners.delete(role);
   if(el.dataset.op){el.classList.remove('pressed');send(el.dataset.op,false)}
   else{
    resting(el);send(role,0,0,false)
   }
 }
 for(const evt of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(evt,end)
}
// Battle input must start inside a stick. UI taps remain available for
// looting, dragging inventory entries and marking the full map.
let dragStart=null;
function battle(){return ['field','loot'].includes(body.dataset.screen)}
canvas.addEventListener('pointerdown',e=>{
 if(e.pointerType==='mouse'&&!turned&&!touch)return;
 if(e.pointerType!=='mouse'&&!touch)inputMode(true);
 const pos=local(canvas,e);
 if(battle()&&!(body.dataset.screen==='loot'&&pos[0]>=.24&&pos[0]<=.48&&pos[1]>=.21&&pos[1]<=.56)){
  e.preventDefault();e.stopImmediatePropagation();return
 }
 if(!beginControl(e,canvas,'cursor'))return;
 dragStart={x:e.clientX,y:e.clientY,pos};canvas.focus();send('mouse','down',...pos)
},true);
for(const evt of ['pointermove','pointerup','pointercancel','lostpointercapture']){
 canvas.addEventListener(evt,e=>{
  if(points.get(e.pointerId)!==canvas){
   if(touch&&battle()){if(e.cancelable)e.preventDefault();e.stopImmediatePropagation()}
   return
  }
  const moving=evt==='pointermove';
  if(!moving){points.delete(e.pointerId);owners.delete('cursor')}
  if(evt==='pointercancel'||evt==='lostpointercapture'){
   dragStart=null;send('mouse','cancel',0,0);return
  }
  let pos=local(canvas,e);
  if(dragStart&&Math.hypot(e.clientX-dragStart.x,e.clientY-dragStart.y)<4){
   if(moving)return;
   pos=dragStart.pos
  }
  dragStart=null;
  send('mouse',moving?'move':'up',...pos)
 },true)
}
for(const evt of ['mousedown','mousemove','mouseup','click','contextmenu']){
 canvas.addEventListener(evt,e=>{
  if(touch&&battle()){if(e.cancelable)e.preventDefault();e.stopImmediatePropagation()}
 },true)
}
for(const name of ['touchstart','touchend','touchmove','touchcancel'])canvas.addEventListener(name,e=>{if(e.cancelable)e.preventDefault();e.stopImmediatePropagation()},{capture:true,passive:false});

document.addEventListener('contextmenu',e=>e.preventDefault());
addEventListener('resize',()=>{if(points.size)reset();layout()});addEventListener('blur',reset);document.addEventListener('visibilitychange',reset);
$('#rotate').onclick=()=>{reset();vertical=!vertical;layout()};
$('#mode').onclick=()=>inputMode(!touch);
$('#wide').onclick=()=>document.fullscreenElement?document.exitFullscreen().catch(()=>{}):landscape();
window.openMapPanel=(id='')=>{
 $('#drawer').hidden=false;canvas.blur();reset();
 document.querySelectorAll('.row').forEach(row=>row.classList.toggle('chosen',row.id==='map-'+id));
 const chosen=$('.chosen');
 if(chosen)chosen.scrollIntoView({block:'nearest'});
 if(id)window.terrain.download?.(id)
};
for(const btn of document.querySelectorAll('.maps'))btn.onclick=()=>openMapPanel();
window.addEventListener('keydown',e=>{
 if(!$('#drawer').hidden){
   if(e.key==='Escape')$('#done').click();
   e.stopImmediatePropagation()
 }
},true);
$('#drawer').onclick=e=>{if(e.target===$('#drawer'))$('#done').click()};
$('#done').onclick=()=>{$('#drawer').hidden=true;if(active)canvas.focus()};
layout();inputMode(touch);
// Confirm both sound modules on the actual context before selecting the driver.
// A rejected audio permission or a blocked worklet must not abort the game.
window.squadPrepareAudio=async()=>{
 const Audio=window.AudioContext||window.webkitAudioContext
 let ctx,timer
 try{
  if(!Audio||typeof AudioWorkletNode!=='function'||launchLobby.safe)return
  ctx=new Audio()
  if(!ctx.audioWorklet)return
  const load=Promise.all(['game.audio.worklet.js','game.audio.position.worklet.js'].map(file=>ctx.audioWorklet.addModule(file)))
  await Promise.race([load,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('音频加载超时')),6000)})])
  window.squadAudioContext=ctx
 }catch(e){console.warn('本次使用无声模式',e)}
 finally{
  clearTimeout(timer)
  if(!window.squadAudioContext){
   try{ctx?.close()?.catch(()=>{})}catch{}
   const sound=document.createElement('button')
   sound.id='soundRetry';sound.textContent='无声 · 重新启动'
   sound.onclick=()=>{
    const url=new URL(location.href)
    for(const key of ['safe','runtime'])url.searchParams.delete(key)
    location.replace(url.href)
   }
   $('#tools').appendChild(sound)
  }
 }
}

async function boot(){
 const tip=$('#tip');
 try{
   if(!window.Engine && document.readyState==='loading'){
     await new Promise(resolve=>document.addEventListener('DOMContentLoaded',resolve,{once:true}))
   }
   if(!window.Engine){launchLobby.fail('游戏引擎未加载，请重新连接','重新加载');return}
   const missing=window.squadMissing||Engine.getMissingFeatures({threads:false});
   if(missing.length){launchLobby.unsupported(missing);return}


   if(typeof BigInt64Array==='undefined'||typeof BigUint64Array==='undefined'){
    launchLobby.unsupported(['64 位整数']);return
   }
   const engine=new Engine({canvas,canvasResizePolicy:0,executable:'game',mainPack:SQ.pack||'game.pck',fileSizes:SQ.files,focusCanvas:false,ensureCrossOriginIsolationHeaders:false});
   await engine.startGame({onProgress:(n,total)=>{
     if(window.readCore)return;
     if(total>0)window.launchLobby.progress(n,total);
   },onExit:()=>{body.dataset.screen='start';launchLobby.fail('已退出游戏')}});
   window.squadField?.connect(engine)
   layout()
 }catch(err){
   console.error(err)
   if(typeof WebAssembly!=='undefined'&&err instanceof WebAssembly.CompileError)
    launchLobby.fail('浏览器无法运行当前引擎，请更新系统或换浏览器打开','重新检测')
   else launchLobby.engineFailure(err)
 }
}
boot();
