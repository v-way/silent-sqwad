'use strict';
// Evaluate the original offline material shader on one world-space rectangle.
// Keep a one-pixel apron on every side, including across worker boundaries.
function raster(name,s,tex,index){
 const frost=name==='frost', scale=frost?1:.5
 const [ww,wh]=s.size,tw=frost?1536:1280,th=frost?1600:1080,cols=ww/tw
 const left=index%cols*tw,top=Math.floor(index/cols)*th
 const x0=left*scale-1,y0=top*scale-1,W=tw*scale+2,H=th*scale+2,N=W*H
 const lanes=new Float32Array(N).fill(999),edge=new Float32Array(N).fill(999)
 const zone=new Uint8Array(N),apron=new Float32Array(N).fill(999),bank=apron
 let seed=s.seed||41031
 const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 const field=Float32Array.from({length:1024*(frost?1024:1026)},()=>random()-.5)
 const initial=seed
 // Jump to the exact random sequence used for this row by the original bake.
 function seek(n){
  seed=initial
  let a=1664525,b=1013904223
  for(;n;n>>>=1){
   if(n&1)seed=(Math.imul(a,seed)+b)>>>0
   b=Math.imul(a+1,b)>>>0;a=Math.imul(a,a)>>>0
  }
 }
 const clamp=x=>Math.min(1,Math.max(0,x))
 function ribbon(dst,pts,radius,pad){
  for(let i=1;i<pts.length;i++){
   const [x,y]=pts[i-1],[u,v]=pts[i],dx=u-x,dy=v-y,m=radius+pad,den=dx*dx+dy*dy
   for(let j=Math.max(y0,Math.floor((Math.min(y,v)-m)*scale));j<Math.min(y0+H,(Math.max(y,v)+m)*scale);j++)
    for(let k=Math.max(x0,Math.floor((Math.min(x,u)-m)*scale));k<Math.min(x0+W,(Math.max(x,u)+m)*scale);k++){
     const a=k/scale-x,b=j/scale-y,t=clamp((a*dx+b*dy)/den),p=(j-y0)*W+k-x0
     dst[p]=Math.min(dst[p],Math.sqrt((a-t*dx)**2+(b-t*dy)**2)-radius)
    }
  }
 }
 for(const [w,...pts] of s.roads)ribbon(lanes,pts,w*.5,190)
 if(frost)ribbon(bank,s.river,0,540)
 s.wings.forEach((wing,id)=>{
  const pts=frost?wing:wing.poly
  ribbon(edge,[...pts,pts[0]],0,170)
  for(let j=0;j<H;j++){
   const list=[],y=(j+y0)/scale
   pts.forEach(([a,b],i)=>{
    const [c,d]=pts[(i+1)%pts.length]
    if((b>y)!=(d>y))list.push((a+(c-a)*(y-b)/(d-b))*scale)
   })
   list.sort((a,b)=>a-b)
   for(let k=0;k<list.length;k+=2){
    const lo=Math.max(0,Math.ceil(list[k])-x0),hi=Math.min(W,Math.ceil(list[k+1])-x0)
    if(lo<hi)zone.fill(id+1,j*W+lo,j*W+hi)
   }
  }
 })
 for(const [x,y,w,h] of s.yards||[]){
  for(let j=Math.max(y0,(y-260)/2|0);j<Math.min(y0+H,(y+h+260)/2);j++)
   for(let i=Math.max(x0,(x-260)/2|0);i<Math.min(x0+W,(x+w+260)/2);i++){
    const p=(j-y0)*W+i-x0
    apron[p]=Math.min(apron[p],Math.max(x-2*i,2*i-x-w,y-2*j,2*j-y-h))
   }
 }
 let r,g,b
 const platform=tex.platform
 function noise(x,y,k){
 x/=k;y/=k
 const i=Math.floor(x),j=Math.floor(y),p=(i&1023)+1024*(j&1023)
 let a=x-i,b=y-j
 a*=a*(3-2*a); b*=b*(3-2*b)
 return (field[p]*(1-a)+field[p+1]*a)*(1-b)+(field[p+1024]*(1-a)+field[p+1025]*a)*b
}

function paint(img,x,y,w,a,red=1,green=1,blue=1){
 if(a<=0)return
 // Symmetric extension makes both ends continuous, even at corners.
 const u=Math.floor(x*512/w)&1023,v=Math.floor(y*512/w)&1023
 const k=(Math.min(u,1023-u)+Math.min(v,1023-v)*512)*3
 r+=a*(img[k]*red-r)
 g+=a*(img[k+1]*green-g)
 b+=a*(img[k+2]*blue-b)
}

const north=[],south=[]
for(let x=0,k=1;!frost&&x<ww;x++){
 while(s.banks[k][0]<x)k++
 let [u,m,n]=s.banks[k-1],[v,h,l]=s.banks[k],t=(x-u)/(v-u)
 north[x]=m+t*(h-m);south[x]=n+t*(l-n)
}
const floors={machine:['plate',.92,.94,.87],medical:['tile',.91,1.13,1.04],lab:['plate',.8,1,1.14],fuel:['red',1.06,.88,.78],store:['slab',1.18,1.08,.92],repair:['plate',1.08,.95,.82],office:['tile',1.06,1.08,1.03],radio:['tile',.85,.92,1.08],fish:['quay',.74,.8,.79]}
const deck=frost?[]:s.wings.map(v=>floors[v.type])
function coast(x,y,p){
 const road=lanes[p],d=edge[p],f=zone[p]-1
 const low=noise(x+140,y+50,390),mid=noise(x,y,74),hi=noise(x+11,y,14),dust=noise(x,y,4)
 const n=low*.54+mid*.64+hi*.36+dust*.22
 let tide=Math.max(north[x]-y,y-south[x])
 if(y>2490&&y<6100)for(let l=0;l<s.slips.length;l++){
  let box=s.slips[l]
  tide=Math.min(tide,Math.max(box[0]-x,x-box[0]-box[2],box[1]-y,y-box[1]-box[3]))
 }
 r=g=b=0
 if(f>=0){
  const [mat,tr,tg,tb]=deck[f]
  paint(tex[mat],x+f*137,y+f*63,mat==='tile'?226:309,1,tr,tg,tb)
  paint(tex.gravel,x,y,266,clamp(n+.05)*.47)
  paint(tex.road,x,y,168,clamp(-n-.25)*.52)
 }else if(tide<0){
  paint(tex.sea,x+low*65,y+mid*23,549,1,.83,1.04,1.08)
  paint(tex.sea,y*.81-x*.58,x*.81+y*.58,341,clamp(.45+mid+hi*.38),.78,.94,1.01)
  paint(tex.sand,x,y,157,clamp(1+tide/38+n)*.33,1.06,1.31,1.38)
 }else{
  const yard=apron[p]
  paint(tex.grass,x+mid*15,y+low*32,387,1,.75,.82,.87)
  if(name!=="port"){
   paint(tex.grass,x*.76+y*.65,y*.76-x*.65,531,clamp(.52+mid*.94+low*.55),.8,.86,.84)
  }
  paint(name==="polar"?tex.grass:tex.sand,x*.72+y*.69,y*.72-x*.69,493,clamp((name==="port"?.27:name==="ridge"?.05:-.08)+n*1.68+Math.max(0,.68-road*.003,.6-tide/300)),.96,.93,.94)
  paint(tex.quay,x,y,431,clamp((name==="port"?.47:.08)+Math.max(-yard/103,1-tide/126,1-d/133)+n*1.38),.8,.82,.83)
  paint(tex.gravel,x,y,345,clamp(.12+n*1.08+Math.max(0,.9-road*.006)),.9,.93,.88)
  if(road<88){
   paint(tex.road,x,y,310,clamp(.5-road*.042+n*.65),1.15,1.13,1.08)
   if(Math.abs(road+14)<2.1)paint(tex.quay,x,y,246,clamp(.60+n+hi+dust),1.34,1.08,.59)
   paint(tex.sand,x,y,173,clamp(.08+n*.65)*.53)
  }
  if(name==="port"&&y>2060&&y<3010&&x<1920){
   const track=Math.min(Math.abs(y-2170),Math.abs(y-2580),Math.abs(y-2880))
   paint(tex.gravel,x,y,348,clamp((97-track)*.041+n)*clamp((1920-x)/70))
   if(track>73&&track<80)paint(tex.quay,x,y,243,clamp(.72+n),1.54,1.21,.47)
  }
  if(tide<18)paint(tex.quay,x,y,217,.94,.56,.53,.46)
  if(tide>=18&&tide<26)paint(tex.quay,x,y,234,clamp(.76+n),1.5,1.14,.47)
 }
 if(name==="ridge"){r*=1.16;g*=.94;b*=.79}
 if(name==="polar"){r*=.86;g*=.99;b*=1.11}
 if(name==="dam"){g*=1.07;b*=1.02}
 let m=(1+low*.21+mid*.13+hi*.11+dust*.064+(random()-.5)*.075)*(d>170?1:1-.61*Math.exp(-d/22))
 return (Math.min(255,r*m)<<16)|(Math.min(255,g*m)<<8)|Math.min(255,b*m)
}

const tint=[[.7,.85,.95],[.94,.88,.77],[.8,1,1.12],[.8,1.02,.94],[1,1,1.02],[.86,.79,.79],[.76,.77,.83],[1.06,.91,.73],[.8,.83,.86],[.82,.95,.89]]
function snow(x,y,p){
 const f=zone[p]-1,d=edge[p]
 let a=noise(x,y,310),c=noise(x,y,80),e=noise(x,y,24),dust=noise(x,y,6),n=a*.5+c*.6+e*.37+dust*.22+(random()-.5)*.1
 r=g=b=0
 if(f>=0){
  const [tr,tg,tb]=tint[f%tint.length]
  paint(tex[s.floors[f]],x+f*119,y+f*57,f===4?292:238,1,tr,tg,tb)
  paint(tex.gravel,x*.8+y*.6,y*.8-x*.6,263,clamp(n+.03)*.58)
  paint(tex.road,x,y,149,clamp(-n-.2)*.4)
  paint(tex.snow,x,y,316,clamp((28-d)/50+n-.29)*.5)
 }else{
  const road=lanes[p],water=bank[p],yard=Math.max(Math.abs(y-2340)-350,x-1980)
  paint(tex.snow,x+35*a+17*c,y+23*c,363,1,.95,1,1.02)
  paint(tex.snow,x*.86-y*.51,y*.86+x*.51,736,clamp(.5+a+c*.6),1.08,1.05,1.02)
  paint(tex.gravel,x,y,334,clamp(.46+n*2.1+Math.max(-.6,1-Math.min(road+40,yard,d)*.011)))
  if(road<170){
   paint(tex.road,x,y,330,clamp(.5-road*.019+n*1.55),.9,.98,1.02)
   paint(tex.snow,x,y,245,clamp(n*2.2+road*.002-.52)*.72)
   if(road<0){
    const worn=clamp(.5+c+e+dust*1.2)
    if(Math.abs(road+14)<3)paint(tex.slab,x,y,200,.85*worn,2.15,1.67,.86)
    if(Math.abs(road+42)<9)paint(tex.road,x,y,197,.45*worn,.53,.61,.64)
   }
  }
  paint(tex.snow,x*.6+y*.8,y*.6-x*.8,193,clamp(.12+a*.45+c*.27+e*.16)*.43)
  if(x<1640 && y>=2165 && y<2545){
   const k=(x+(y-2165)*1640)*3
   const t=clamp((1640-x)/126+n*.56)*clamp((1640-x)/42)
   r+=(platform[k]-r)*t; g+=(platform[k+1]-g)*t; b+=(platform[k+2]-b)*t
  }
  const shore=water-216+75*c+34*e+22*dust
  paint(tex.snow,x,y,271,clamp(1-Math.abs(shore)*.011)*.86,1.38,1.34,1.26)
  paint(tex.river,x+85*a+15*c,y+35*a+22*c,440,clamp(.5-shore*.026),.8,.94,1.03)
  paint(tex.river,x*.79-y*.61,y*.79+x*.61,332,clamp(.5-shore*.026)*clamp(.36+a+c*.8),.77,.95,1.12)
 }
 let m=(1+a*.26+c*.14+e*.09+dust*.09+(random()-.5)*.08)*(1-.60*Math.exp(-d/29))
 if(f===4){const radius=Math.hypot(x-4365,y-2368);g+=54*Math.exp(-radius/250);b+=85*Math.exp(-radius/255)}
 return (Math.min(255,r*m)<<16)|(Math.min(255,g*m)<<8)|Math.min(255,b*m)
}
 const sample=frost?snow:coast
 const bytes=new Uint8Array((tw+2)*(th+2)*3)
 let o=0
 for(let j=-1;j<=th;j++){
  const y=Math.min(wh-1,Math.max(0,top+j))
  seek((frost?2*y:y+1)*ww+Math.max(0,left-1)*(frost?2:1))
  let rgb=0
  for(let i=-1;i<=tw;i++){
   const x=Math.max(0,Math.min(ww-1,left+i))
   if(i===-1||left+i>0&&left+i<ww)
    rgb=sample(x,y,(Math.floor(y*scale)-y0)*W+Math.floor(x*scale)-x0)
   bytes[o++]=rgb>>16;bytes[o++]=rgb>>8;bytes[o++]=rgb
  }
 }
 return bytes
}
let materials,plans
onmessage=({data})=>{
 if(data.plans){materials=data.materials;plans=data.plans;return}
 const {map,index}=data
 const bytes=raster(map,plans[map],materials[map],index)
 postMessage({map,index,bytes},[bytes.buffer])
}
