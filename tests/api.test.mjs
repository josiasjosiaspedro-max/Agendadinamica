import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { SMTPServer } from 'smtp-server'
import { addDays, today } from '../src/domain.js'

test('API integra SMTP, sessões, isolamento, concorrência, compartilhamento e fila de avisos',async t=>{
  const path=mkdtempSync(join(tmpdir(),'fluyr-api-'))
  const inbox=[]
  const smtp=new SMTPServer({
    disabledCommands:['AUTH','STARTTLS'],
    onData(stream,session,callback) {
      const parts=[]
      stream.on('data',chunk=>parts.push(chunk))
      stream.on('end',()=>{inbox.push({address:session.envelope.rcptTo[0].address,data:Buffer.concat(parts).toString()});callback()})
    },
  })
  await new Promise((resolve,reject)=>{smtp.once('error',reject);smtp.listen(0,'127.0.0.1',resolve)})
  t.after(()=>smtp.close())
  const smtpPort=smtp.server.address().port
  const port=3199
  const origin='http://localhost:'+port
  const child=spawn(process.execPath,['server/index.mjs'],{
    env:{...process.env,DATA_DIR:path,PORT:String(port),SMTP_URL:'smtp://127.0.0.1:'+smtpPort,MAIL_FROM:'Fluyr+ <fluyr@example.test>',PUBLIC_ORIGIN:'',ADMIN_EMAIL:'ana@example.test'},
    stdio:['ignore','pipe','pipe'],
  })
  t.after(async()=>{
    if(child.exitCode===null) { child.kill(); await once(child,'exit') }
    rmSync(path,{recursive:true,force:true})
  })
  await Promise.race([once(child.stdout,'data'),once(child,'exit').then(()=>{throw new Error('Servidor de testes falhou ao iniciar')})])
  const health=await fetch(origin+'/healthz')
  assert.equal(health.status,200)
  assert.deepEqual(await health.json(),{status:'ok'})
  function client() {
    let cookie=''
    return async (resource,body,expected=200,headers={})=>{
      const response=await fetch(origin+'/api/'+resource,{
        method:body===undefined ? 'GET' : 'POST',
        headers:{'Content-Type':'application/json',Origin:origin,Cookie:cookie,...headers},
        body:body===undefined ? undefined : JSON.stringify(body),
      })
      const set=response.headers.getSetCookie().find(x=>x.startsWith('fluyr_session='))
      if(set) cookie=set.split(';')[0]
      const data=response.status===304 ? null : await response.json()
      assert.equal(response.status,expected,resource+': '+JSON.stringify(data))
      return { data,etag:response.headers.get('etag') }
    }
  }
  const ana=client(),bia=client(),third=client()
  const password='senha-de-teste-segura'
  const code=kind=>inbox.at(-1).data.replace(/=\r?\n/g,'').match(new RegExp('[?]'+kind+'(?:=3D|=)([A-Za-z0-9_-]{43})'))?.[1]
  for(const [request,name] of [[ana,'ana'],[bia,'bia']]) {
    const email=name+'@example.test'
    await request('register',{name,email,password})
    assert.equal(inbox.at(-1).address,email)
    await request('login',{email,password},403)
    assert.ok(code('verify'))
    await request('verify',{token:code('verify')})
    await request('verify',{token:code('verify')},400)
    await request('login',{email,password})
    assert.equal((await request('session')).data.user.email,email)
  }
  await ana('admin')
  await bia('admin',undefined,403)
  await ana('records',{},403,{Origin:'https://other.example.test'})
  const id=randomUUID()
  const date=addDays(today('UTC'),8)
  const data={kind:'event',title:'Registro privado',date,time:'14:00',end:'15:00',zone:'UTC',recurrence:'weekly'}
  const change={id,operation:randomUUID(),base:0,data}
  assert.equal((await ana('records',change)).data.record.version,1)
  assert.equal((await ana('records',change)).data.record.version,1)
  const initial=(await ana('notifications')).data.rows
  assert.ok(initial.length>=3)
  assert.equal(new Set(initial.map(x=>x.id)).size,initial.length)
  assert.equal((await bia('records')).data.records.length,0)
  await bia('records',{...change,operation:randomUUID(),base:1},403)
  const revision=await ana('records')
  await ana('records',undefined,304,{'If-None-Match':revision.etag})
  const invite=(await ana('share',{record:id,email:'bia@example.test',permission:'edit'})).data.link
  const invitation=new URL(invite).searchParams.get('invite')
  await ana('accept-share',{token:invitation},404)
  await bia('accept-share',{token:invitation})
  assert.equal((await bia('records')).data.records[0].permission,'edit')
  const reschedule={...change,operation:randomUUID(),base:1,data:{...data,time:'16:00',end:'17:00'}}
  await bia('records',reschedule)
  const rescheduled=(await ana('notifications')).data.rows
  assert.ok(rescheduled.every(x=>!initial.some(y=>y.id===x.id)))
  const conflict=(await ana('records',{...change,operation:randomUUID(),base:1})).data
  assert.equal(conflict.current.version,2)
  assert.equal(conflict.current.time,'16:00')
  await ana('upload',{record:id,name:'nota.txt',type:'text/plain',data:Buffer.from('arquivo privado').toString('base64')})
  assert.equal((await bia('files?record='+id)).data.files.length,1)
  const share=(await ana('shares?record='+id)).data.rows[0]
  await ana('unshare',{id:share.id})
  await bia('files?record='+id,undefined,404)
  assert.equal((await bia('records')).data.records.length,0)
  await ana('records',{...reschedule,operation:randomUUID(),base:2,deleted:true})
  assert.equal((await ana('notifications')).data.rows.length,0)
  assert.equal((await ana('export')).data.records.length,0)
  await third('login',{email:'ana@example.test',password})
  const sessions=(await ana('devices')).data.sessions
  await ana('revoke',{id:sessions.find(x=>!x.current).id})
  assert.equal((await third('session')).data.user,null)
  await ana('recovery',{email:'ana@example.test'})
  assert.ok(code('reset'))
  await ana('reset',{token:code('reset'),password:'nova-senha-segura'})
  assert.equal((await ana('session')).data.user,null)
  await ana('login',{email:'ana@example.test',password},401)
  await ana('login',{email:'ana@example.test',password:'nova-senha-segura'})
  await ana('delete-account',{email:'ana@example.test',password:'nova-senha-segura'})
  assert.equal((await ana('session')).data.user,null)
})
