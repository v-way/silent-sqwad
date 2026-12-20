'use strict';
window.launchLobby=(()=>{
 const el=id=>document.getElementById(id);
 let stopped=false;
 el('retry').onclick=()=>location.reload();
 return {
  progress(n,total){
   if(stopped||!total)return;
   const pct=Math.min(100,Math.floor(n*100/total));
   el('fill').style.width=pct+'%';
   el('percent').textContent=pct+'%';
   el('tip').textContent=pct===100?'下载完成，正在启动游戏':'正在下载游戏资源';
   el('bytes').textContent=(n/1048576).toFixed(1)+' / '+(total/1048576).toFixed(1)+' MB';
   el('meter').classList.toggle('starting',pct===100)
  },
  fail(message){
   stopped=true;
   el('tip').textContent=message||'连接中断，请重试';
   el('retry').hidden=false
  }
 }
})();
