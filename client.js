'use strict';
const $=s=>document.querySelector(s),stage=$('#stage'),canvas=$('#canvas'),body=document.body;
let turned=false,vertical=false,playing=false,active=false;
let touch=matchMedia('(pointer:coarse)').matches;
const queue=[],points=new Map();
function send(...e){queue.push(e)}
function reset(){points.clear();queue.length=0;send('reset');document.querySelectorAll('.stick i').forEach(i=>i.style.transform='')}
function inputMode(value){
 touch=value;body.classList.toggle('touch',touch);$('#mode').textContent=touch?'切至键鼠':'切至触控';reset()
}
let magnification=1;
function backing(){
 const menu=['start','hub','depot'].includes(body.dataset.screen);
 const width=parseFloat(canvas.style.width);
 const density=window.devicePixelRatio||1;
 const limit=menu?2880:1920;
 const unit=Math.round(Math.min(limit,Math.max(1024,width*density))/8);
 if(canvas.width!==unit*8){canvas.width=unit*8;canvas.height=unit*5}
}
function layout(){
 const upright=innerHeight>innerWidth;
 turned=upright&&!vertical;
 const w=turned?innerHeight:innerWidth,h=turned?innerWidth:innerHeight;
 body.classList.toggle('portrait',upright);stage.classList.toggle('turned',turned);
 stage.style.width=w+'px';stage.style.height=h+'px';
 const menu=['hub','depot'].includes(body.dataset.screen);
 const factor=Math.floor(Math.min(w/8,(h-(menu?34:0))/5))/160;
 magnification=vertical&&upright?2.15:h<=500?1.72:h<=820&&touch?1.38:touch?1.24:1.12;
 stage.classList.toggle('wings',(w-factor*1280)>142);
 canvas.style.width=Math.round(factor*1280)+'px';canvas.style.height=Math.round(factor*800)+'px';
 canvas.style.left=Math.round((w-factor*1280)/2)+'px';
 canvas.style.top=Math.round((h-factor*800)/2)+'px';
 backing();reset()
}
async function landscape(){
 try{if(!document.fullscreenElement&&document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen()}catch{}
 try{if(screen.orientation?.lock)await screen.orientation.lock('landscape')}catch{}
 layout()
}
window.squad={
 ...window.terrain,
 zoom(){return magnification},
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
function stick(el,e){
 let [x,y]=local(el,e);x=(x-.5)*2.45;y=(y-.5)*2.45;
 const r=Math.hypot(x,y);x/=Math.max(1,r);y/=Math.max(1,r);
 el.querySelector('i').style.transform='translate('+x*65+'%,'+y*65+'%)';
 send(el.id,x,y,r>.43)
}
function claim(el,e){
 if(e.cancelable)e.preventDefault();e.stopPropagation();points.set(e.pointerId,el);
 try{el.setPointerCapture(e.pointerId)}catch{}
}
for(const el of document.querySelectorAll('.stick,[data-op]')){
 el.addEventListener('pointerdown',e=>{
   claim(el,e);
   if(el.dataset.op)send(el.dataset.op,true);else stick(el,e)
 });
 el.addEventListener('pointermove',e=>{if(points.get(e.pointerId)===el&&!el.dataset.op)stick(el,e)});
 function end(e){
   if(points.get(e.pointerId)!==el)return;
   points.delete(e.pointerId);
   if(el.dataset.op)send(el.dataset.op,false);
   else{el.querySelector('i').style.transform='';send(el.id,0,0,false)}
 }
 for(const evt of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(evt,end)
}
canvas.addEventListener('pointerdown',e=>{
 if(e.pointerType==='mouse'&&!turned)return;
 if(e.pointerType!=='mouse'&&!touch)inputMode(true);
 claim(canvas,e);canvas.focus();
 const pos=local(canvas,e);
 if(['field','loot'].includes(body.dataset.screen)&&pos[0]>.42&&pos[1]>.18){
    points.set(e.pointerId,'target');send('aim',(pos[0]-.5)*1.6,pos[1]-.5,true)
 }else send('mouse','down',...pos)
},true);
for(const evt of ['pointermove','pointerup','pointercancel','lostpointercapture']){
 canvas.addEventListener(evt,e=>{
  const target=points.get(e.pointerId);if(target!==canvas&&target!=='target')return;
  const moving=evt==='pointermove';
  if(!moving)points.delete(e.pointerId);
  const pos=local(canvas,e);
  if(target==='target')send('aim',(pos[0]-.5)*1.6,pos[1]-.5,moving);
  else send('mouse',moving?'move':'up',...pos)
 },true)
}
for(const name of ['touchstart','touchend','touchmove','touchcancel'])canvas.addEventListener(name,e=>{if(e.cancelable)e.preventDefault();e.stopImmediatePropagation()},{capture:true,passive:false});
canvas.addEventListener('pointermove',e=>{if(e.pointerType==='mouse'&&!turned&&active&&touch)send('mouseAim')});
document.addEventListener('contextmenu',e=>e.preventDefault());
addEventListener('resize',layout);addEventListener('blur',reset);document.addEventListener('visibilitychange',reset);
$('#rotate').onclick=()=>{vertical=!vertical;layout()};
$('#mode').onclick=()=>inputMode(!touch);
$('#wide').onclick=()=>document.fullscreenElement?document.exitFullscreen().catch(()=>{}):landscape();
window.openMapPanel=(id='')=>{
 $('#drawer').hidden=false;canvas.blur();reset();
 document.querySelectorAll('.row').forEach(row=>row.classList.toggle('chosen',row.id==='map-'+id));
 const chosen=$('.chosen');
 if(chosen)chosen.scrollIntoView({block:'nearest'})
};
for(const btn of document.querySelectorAll('.maps'))btn.onclick=()=>openMapPanel();
window.addEventListener('keydown',e=>{
 if(!$('#drawer').hidden){
   if(e.key==='Escape')$('#done').click();
   e.stopImmediatePropagation()
 }
},true);
$('#done').onclick=()=>{$('#drawer').hidden=true;if(active)canvas.focus()};
layout();inputMode(touch);
$('#enter').onclick=async()=>{
 if(playing){location.reload();return}
 playing=true;
 if(touch||innerWidth<innerHeight)landscape();
 const tip=$('#tip'),bar=$('#bar'),btn=$('#enter');
 bar.hidden=false;btn.disabled=true;btn.textContent='加载中';
 try{
   const missing=Engine.getMissingFeatures({threads:false});
   if(missing.length)throw Error('浏览器缺少 '+missing.join('、'));
   const engine=new Engine({canvas,canvasResizePolicy:0,executable:'game',mainPack:'game-0731a.pck',fileSizes:SQ.files,focusCanvas:true,ensureCrossOriginIsolationHeaders:false});
   await engine.startGame({onProgress:(n,total)=>{
     if(total>0)bar.value=n/total;
     tip.textContent=bar.value>=.999?'正在准备大厅…':'正在加载核心资源  '+Math.floor(bar.value*100)+'%';
   },onExit:()=>{body.dataset.screen='start';btn.disabled=false;btn.textContent='重新进入'}});
   layout()
 }catch(err){console.error(err);tip.textContent='未能启动，请检查网络与 WebGL 2 支持。'+err.message;btn.disabled=false;btn.textContent='重试'}
};
