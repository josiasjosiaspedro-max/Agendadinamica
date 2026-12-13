import test from 'node:test'
import assert from 'node:assert/strict'
import { brevoMailer } from '../server/mail.mjs'
test('Brevo uses verified sender and rejects failed sends without exposing credentials',async()=>{
  const mail={to:'recipient@example.test',subject:'Confirme seu e-mail',html:'<p>Teste</p>'}
  const transport=brevoMailer('test-key','Fluyr+ <sender@example.test>',async(url,options)=>{
    assert.equal(url,'https://api.brevo.com/v3/smtp/email')
    assert.equal(options.headers['api-key'],'test-key')
    assert.equal(options.redirect,'manual')
    assert.deepEqual(JSON.parse(options.body),{sender:{name:'Fluyr+',email:'sender@example.test'},to:[{email:mail.to}],subject:mail.subject,htmlContent:mail.html})
    return new Response(JSON.stringify({messageId:'test'}),{status:201})
  })
  assert.equal((await transport.sendMail(mail)).messageId,'test')
  await assert.rejects(brevoMailer('test-key','sender@example.test',async()=>new Response('secret',{status:429})).sendMail(mail),{status:503,code:'MAIL_PROVIDER_429'})
  assert.throws(()=>brevoMailer('test-key','invalid'),/MAIL_FROM/)
})
