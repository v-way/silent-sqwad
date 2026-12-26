'use strict'
const config=window.sqwadAdminConfig
const el=id=>document.getElementById(id)
const notice=el('notice'),result=el('result'),secret=el('secret'),password=el('newPassword')
let token='',expiry
if(config && /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(config.url) && /^sb_publishable_[\w-]+$/.test(config.key)){
 secret.disabled=el('login').querySelector('button').disabled=false
 notice.textContent='仅限管理员。离开或刷新此页面将退出管理。'
}
async function call(path,body,auth=''){
 const headers={apikey:config.key,'Content-Type':'application/json'}
 if(auth)headers.Authorization='Bearer '+auth
 const controller=new AbortController()
 const timer=setTimeout(()=>controller.abort(),15000)
 try{
  const response=await fetch(config.url+path,{headers,method:'POST',cache:'no-store',
   signal:controller.signal,body:JSON.stringify(body),redirect:'error'})
  if(!response.ok)throw response.status
  return response.status===204?{}:await response.json()
 }finally{clearTimeout(timer)}
}
function lock(){
 clearTimeout(expiry)
 const old=token
 token=''
 el('login').reset()
 el('manage').reset()
 result.textContent=''
 el('desk').hidden=true
 el('gate').hidden=false
 notice.textContent='已退出管理。'
 if(old)call('/auth/v1/logout?scope=local',{},old).catch(()=>{})
}
window.addEventListener('pagehide',lock)
el('logout').onclick=lock
el('login').onsubmit=async e=>{
 e.preventDefault()
 const submit=el('login').querySelector('button')
 if(submit.disabled)return
 submit.disabled=true
 notice.textContent='正在验证…'
 try{
  const session=await call('/auth/v1/token?grant_type=password',{email:'sqwad-owner@players.sqwad.invalid',password:secret.value})
  const ok=await call('/functions/v1/sqwad-admin',{action:'check'},session.access_token)
  if(!ok.ok)throw 403
  token=session.access_token
  el('gate').hidden=true
  el('desk').hidden=false
  expiry=setTimeout(lock,15*60*1000)
  el('name').focus()
 }catch(error){
  notice.textContent=[400,401,403].includes(error)?'密码错误或无管理员权限。':'无法连接管理服务，请稍后重试。'
 }finally{submit.disabled=false;secret.value=''}
}
el('name').oninput=()=>{result.textContent='';password.value=''}
el('manage').onsubmit=async e=>{
 e.preventDefault()
 const action=e.submitter?.value||'lookup'
 if(!token)return
 const name=el('name').value.toLowerCase()
 const body={action,name}
 if(action!=='lookup'){
  if(password.value.length<8){result.textContent='请设置至少 8 位的新密码。';return}
  if(action==='reset'&&!confirm('重置 '+name+' 的登录密码？原有进度将保留。'))return
  body.password=password.value
 }
 password.value=''
 const inputs=el('manage').querySelectorAll('input,button')
 inputs.forEach(x=>x.disabled=true)
 result.textContent='正在处理…'
 const active=token
 try{
  const row=await call('/functions/v1/sqwad-admin',body,active)
  if(active!==token)return
  if(action==='lookup'){
   result.textContent=name+(row.revision?'　存档版本 '+row.revision+'\n资金 '+row.credits+'　仓库 '+row.groups+' 组':'　尚无云存档')
  }else result.textContent=name+(action==='create'?' 已创建。':' 密码已重置。')
 }catch(error){
  if(active!==token)return
  if([401,403].includes(error)){lock();return}
  result.textContent=({404:'未找到该玩家。',409:'此账号已存在。',422:'保存失败，请检查账号和密码要求。'})[error]||'请求未确认，请先查询账号状态。'
 }finally{inputs.forEach(x=>x.disabled=false)}
}
