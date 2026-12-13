import { DurableObject } from 'cloudflare:workers'
import * as webpush from 'web-push'
import { createApplication } from './server/application.mjs'
import { migrateDurableDatabase } from './server/database.mjs'
import { setUpPush } from './server/notifications.mjs'
import { brevoMailer } from './server/mail.mjs'
import { invokeApplication } from './server/fetch-adapter.mjs'
import m1 from './migrations/001_initial.sql'
import m2 from './migrations/002_usage.sql'
import m3 from './migrations/003_calendar_google.sql'
import m4 from './migrations/004_attachment_chunks.sql'

const migrations=[m1,m2,m3,m4].map((sql,i)=>({version:i+1,sql}))
const key='fluyr-primary-v1'
const privateRoutes=path=>path==='/healthz'||path.startsWith('/api/')
const failure=()=>Response.json({error:'Serviço temporariamente indisponível.'},{status:503,headers:{'Cache-Control':'no-store'}})
function origin(env){
  const u=new URL(env.PUBLIC_ORIGIN)
  if(u.origin!==env.PUBLIC_ORIGIN||u.protocol!=='https:')throw Error('PUBLIC_ORIGIN inválida')
  return u.origin
}
export class FluyrDatabase extends DurableObject {
  constructor(ctx,env){
    super(ctx,env)
    this.ctx=ctx
    this.env=env
    this.ready=ctx.blockConcurrencyWhile(async()=>{
      origin(env)
      if(!env.BREVO_API_KEY||!env.MAIL_FROM||!env.VAPID_SUBJECT)throw Error('Configuração de produção incompleta')
      const db=migrateDurableDatabase(ctx.storage,migrations)
      let vapid=await ctx.storage.get('vapid')
      if(!vapid){
        vapid=webpush.generateVAPIDKeys()
        await ctx.storage.put('vapid',vapid)
      }
      this.push=setUpPush(db,vapid,env.VAPID_SUBJECT)
      this.app=createApplication({db,transaction:db.transaction,dbBytes:db.dbBytes,vapid,push:this.push,
        mailer:this.createMailer(env),env,
        serveStatic:()=>{throw Object.assign(Error('Arquivo indisponível.'),{status:404})}
      })
    })
  }
  createMailer(env){return brevoMailer(env.BREVO_API_KEY,env.MAIL_FROM)}
  async fetch(request){
    await this.ready
    if(!privateRoutes(new URL(request.url).pathname))return new Response(null,{status:404})
    return invokeApplication(this.app,request,request.headers.get('cf-connecting-ip')||'unknown')
  }
  // Internal RPC method, called by the scheduled Worker; not an HTTP route.
  async tick(scheduledTime){
    await this.ready
    if(!this.lastMaintenance||scheduledTime-this.lastMaintenance>=300000){
      this.app.maintain()
      this.lastMaintenance=scheduledTime
    }
    await this.push.processQueue()
    this.app.flushUsage()
  }
}
export default {
  async fetch(request,env){
    const url=new URL(request.url)
    if(privateRoutes(url.pathname)){
      try{
        if(url.origin!==origin(env))return new Response('Origem inválida',{status:403})
        return await env.FLUYR.get(env.FLUYR.idFromName(key)).fetch(request)
      }catch(err){console.error('Fluyr API unavailable',err.name);return failure()}
    }
    if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405})
    const asset=await env.ASSETS.fetch(request)
    const headers=new Headers(asset.headers)
    headers.set('X-Content-Type-Options','nosniff')
    headers.set('X-Frame-Options','SAMEORIGIN')
    headers.set('Referrer-Policy','no-referrer')
    headers.set('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'self'; form-action 'self'")
    return new Response(asset.body,{status:asset.status,headers})
  },
  async scheduled(event,env,ctx){
    ctx.waitUntil(env.FLUYR.get(env.FLUYR.idFromName(key)).tick(event.scheduledTime))
  }
}
