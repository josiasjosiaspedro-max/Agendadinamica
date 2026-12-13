// LOCAL TEST ONLY. Never deploy this entrypoint. It cannot send real email.
import production,{FluyrDatabase} from '../../worker.mjs'

export class TestDatabase extends FluyrDatabase {
  createMailer(){
    return {sendMail:async message=>{
      await this.ctx.storage.put('fixture-mail:'+message.to,message.text)
      return {messageId:'local-fixture'}
    }}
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
