import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID,randomBytes} from 'node:crypto'
import {setTimeout as delay} from 'node:timers/promises'

const origin='https://fluyr.example.test'
const base='http://127.0.0.1:8789'
const folder=mkdtempSync(join(tmpdir(),'fluyr-cloudflare-'))
let proc
async function start(){
  proc=spawn('npx',['--yes','wrangler@4.145.0','dev','--local','--config','wrangler.test.toml','--ip','127.0.0.1','--port','8789','--test-scheduled','--persist-to',folder],{
    stdio:['ignore','inherit','inherit'],detached:true,env:{...process.env,CI:'true',WRANGLER_SEND_METRICS:'false'}
  })
  const deadline=Date.now()+120000
  while(Date.now()<deadline){
    if(proc.exitCode!==null)throw Error('Wrangler encerrou antes do teste')
    try{
      const response=await fetch(base+'/healthz',{signal:AbortSignal.timeout(2000)})
      if(response.ok){assert.deepEqual(await response.json(),{status:'ok'});return}
    }catch{}
    await delay(700)
  }
  throw Error('Worker local não iniciou')
}
async function stop(){
  if(!proc||proc.exitCode!==null)return
  const done=once(proc,'exit')
  try{process.kill(-proc.pid,'SIGTERM')}catch{}
  const result=await Promise.race([done.then(()=>true),delay(5000,false)])
  if(!result){try{process.kill(-proc.pid,'SIGKILL')}catch{};await done}
}
function client(){
  let cookie=''
  return async(path,body,expected=200,extra={})=>{
    const response=await fetch(base+'/api/'+path,{method:body===undefined?'GET':'POST',
      headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json',...extra},
      body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(15000)})
    const set=response.headers.getSetCookie().find(x=>x.startsWith('fluyr_session='))
    if(set)cookie=set.split(';')[0]
    assert.equal(response.status,expected,path+' HTTP '+response.status)
    if(path.startsWith('file/'))return Buffer.from(await response.arrayBuffer())
    if(response.status===304)return null
    return response.json()
  }
}
async function authCode(email,kind){
  const response=await fetch(base+'/__local-test-mail?email='+encodeURIComponent(email))
  assert.equal(response.status,200)
  const {text}=await response.json()
  const token=new URL(text.slice(text.indexOf('https://'))).searchParams.get(kind)
  assert.ok(token)
  return token
}
const password='senha-local-segura'
async function register(api,email){
  await api('register',{name:'Teste',email,password})
  await api('login',{email,password},403)
  await api('verify',{token:await authCode(email,'verify')})
  await api('login',{email,password})
  assert.equal((await api('session')).user.email,email)
}
try{
  await start()
  const manifest=await fetch(base+'/manifest.webmanifest')
  assert.equal(manifest.status,200)
  assert.equal((await manifest.json()).short_name,'Fluyr+')
  assert.equal((await fetch(base+'/sw.js')).status,200)
  assert.equal((await fetch(base+'/')).status,200)
  const ana=client(),bia=client(),second=client()
  await register(ana,'ana@example.test')
  await register(bia,'bia@example.test')
  await second('login',{email:'ana@example.test',password})
  await ana('records',{},403,{Origin:'https://other.example.test'})
  const id=randomUUID(),date=new Date(Date.now()+8*86400000).toISOString().slice(0,10)
  const data={kind:'event',title:'Compromisso local',date,time:'14:00',end:'15:00',zone:'UTC'}
  const change={id,operation:randomUUID(),base:0,data}
  assert.equal((await ana('records',change)).record.version,1)
  assert.equal((await ana('records',change)).record.version,1)
  assert.equal((await second('records')).records[0].title,data.title)
  assert.equal((await bia('records')).records.length,0)
  await bia('records',{...change,operation:randomUUID(),base:1},403)
  const first=(await ana('notifications')).rows
  assert.equal(first.length,3)
  const appointment=Date.parse(date+'T14:00:00Z')
  assert.deepEqual(first.map(x=>(appointment-x.due)/60000).sort((a,b)=>a-b),[60,180,1440])
  await second('records',{...change,operation:randomUUID(),base:1,data:{...data,time:'16:00',end:'17:00'}})
  assert.equal((await ana('records')).records[0].time,'16:00')
  const updated=(await ana('notifications')).rows
  assert.equal(updated.length,3)
  assert.ok(updated.every(x=>!first.some(y=>y.id===x.id)))
  const bytes=randomBytes(2*1024*1024+7)
  await ana('upload',{record:id,name:'fixture.bin',type:'application/octet-stream',data:bytes.toString('base64')})
  const file=(await ana('files?record='+id)).files[0]
  assert.deepEqual(await second('file/'+file.id),bytes)
  await bia('files?record='+id,undefined,404)
  const cron=await fetch(base+'/cdn-cgi/local/scheduled?cron='+encodeURIComponent('* * * * *'))
  assert.equal(cron.status,200)
  await stop()
  await start()
  assert.equal((await ana('session')).user.email,'ana@example.test')
  assert.equal((await second('records')).records[0].time,'16:00')
  assert.deepEqual(await ana('file/'+file.id),bytes)
  await ana('records',{...change,operation:randomUUID(),base:2,data:{...data,time:'16:00',end:'17:00'},deleted:true})
  assert.equal((await ana('notifications')).rows.length,0)
  await ana('recovery',{email:'ana@example.test'})
  await ana('reset',{token:await authCode('ana@example.test','reset'),password:'senha-nova-local'})
  assert.equal((await second('session')).user,null)
  await ana('login',{email:'ana@example.test',password:'senha-nova-local'})
  console.log('Cloudflare local smoke passed: storage restart, auth, account isolation, synchronization, attachments, reminder scheduling and cron. No external mail or push sent.')
}finally{
  await stop()
  rmSync(folder,{recursive:true,force:true})
}
