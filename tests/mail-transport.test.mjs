import test from 'node:test'
import assert from 'node:assert/strict'
import {brevoMailer} from '../server/mail.mjs'
test('Brevo preserves global fetch receiver and sends confirmation through injected transport',async()=>{
  const original=globalThis.fetch
  let called=false
  try {
    globalThis.fetch=async function(url,options){
      assert.equal(this,globalThis)
      assert.equal(url,'https://api.brevo.com/v3/smtp/email')
      const payload=JSON.parse(options.body)
      assert.equal(options.headers['api-key'],'test-key')
      assert.equal(payload.textContent,'mensagem')
      assert.equal(payload.to[0].email,'fixture@example.test')
      called=true
      return new Response(JSON.stringify({messageId:'fixture'}),{status:201})
    }
    const mailer=brevoMailer(' test-key ','Fluyr+ <fixture@example.test>')
    assert.equal((await mailer.sendMail({to:'fixture@example.test',subject:'Teste',text:'mensagem',html:'<p>mensagem</p>'})).messageId,'fixture')
    assert.equal(called,true)
  } finally {globalThis.fetch=original}
})
test('Brevo reports controlled provider and transport errors',async()=>{
  const msg={to:'fixture@example.test',subject:'Teste',text:'mensagem',html:'<p>mensagem</p>'}
  await assert.rejects(brevoMailer('test','fixture@example.test',async()=>new Response('{}',{status:401})).sendMail(msg),{status:503,code:'MAIL_PROVIDER_401'})
  await assert.rejects(brevoMailer('test','fixture@example.test',async()=>{throw new TypeError('fixture')}).sendMail(msg),{status:503,code:'MAIL_TRANSPORT'})
})

test('Brevo refuses redirects rather than forwarding credentials',async()=>{
  let calls=0
  const mailer=brevoMailer('test','fixture@example.test',async(url,options)=>{
    calls++
    assert.equal(options.redirect,'manual')
    return new Response(null,{status:307,headers:{location:'https://example.test/'}})
  })
  await assert.rejects(mailer.sendMail({to:'fixture@example.test',subject:'Teste',html:'<p>Teste</p>'}),{status:503,code:'MAIL_PROVIDER_307'})
  assert.equal(calls,1)
})
