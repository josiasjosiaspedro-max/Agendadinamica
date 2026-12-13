// LOCAL TEST ONLY. Never deploy this entrypoint. It cannot send real email.
import production,{FluyrDatabase} from '../../worker.mjs'
import {brevoMailer} from '../../server/mail.mjs'

export class TestDatabase extends FluyrDatabase {
  createMailer(){
    return brevoMailer(this.env.BREVO_API_KEY,this.env.MAIL_FROM,async(url,options)=>{
      // Exercise real request construction in the actual Workers runtime without external I/O.
      const request=new Request(url,options)
      if(request.redirect!=='manual'||request.method!=='POST'||request.url!=='https://api.brevo.com/v3/smtp/email')throw Error('Transporte incompatível')
      const payload=await request.json()
      await this.ctx.storage.put('fixture-mail:'+payload.to[0].email,payload.textContent)
      return Response.json({messageId:'local-fixture'},{status:201})
    })
  }
  async readFixtureMail(email){
    await this.ready
    return this.ctx.storage.get('fixture-mail:'+email)
  }
}

export default {
  async fetch(request,env){
    const local=new URL(request.url)
    if(local.pathname==='/__local-test-mail'){
      const email=local.searchParams.get('email')
      const stub=env.FLUYR.get(env.FLUYR.idFromName('fluyr-primary-v1'))
      return Response.json({text:await stub.readFixtureMail(email)})
    }
    const target=env.PUBLIC_ORIGIN+local.pathname+local.search
    return production.fetch(new Request(target,request),env)
  },
  scheduled:production.scheduled
}
