import { createCipheriv, createDecipheriv, randomBytes, createHash, randomUUID } from 'node:crypto'
import { addDays, dateAt, today } from '../src/domain.js'

const root='https://www.googleapis.com/calendar/v3'
const fail=(message,status=400)=>Object.assign(new Error(message),{status})
export function unpackGoogleEvent(event) {
  if (!event.start || !event.id) return null
  const allDay=Boolean(event.start.date)
  const timezone=event.start.timeZone || (event.start.dateTime?.endsWith('Z') ? 'UTC' : '')
  let zone=timezone || 'UTC'
  try { new Intl.DateTimeFormat('pt-BR',{timeZone:zone}) } catch { zone='UTC' }
  const format=new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
  const start=allDay ? event.start.date : format.format(new Date(event.start.dateTime))
  const end=!allDay && event.end?.dateTime ? format.format(new Date(event.end.dateTime)) : ''
  const rule=event.recurrence?.find(x=>x.startsWith('RRULE:'))?.slice(6)
  const rrule=/^FREQ=(DAILY|WEEKLY|MONTHLY|YEARLY)(;[A-Z]+=[A-Z0-9,+-]+)*$/.test(rule || '') ? rule.slice(0,300) : ''
  return { kind:'event',title:String(event.summary || 'Compromisso sem título').slice(0,180),date:start.slice(0,10),time:allDay ? '' : start.slice(11),end:end.slice(0,10)===start.slice(0,10) && end.slice(11)>start.slice(11) ? end.slice(11) : '',zone,allDay,description:String(event.description || '').slice(0,14000),location:String(event.location || '').slice(0,500),rrule,icsUid:event.iCalUID || '' }
}
export function packGoogleEvent(item) {
  const zone=item.zone || 'UTC'
  const allDay=item.allDay || !item.time
  const start=allDay ? {date:item.date} : {dateTime:new Date(dateAt(item.date,item.time,zone)).toISOString(),timeZone:zone}
  const end=allDay ? {date:addDays(item.date,1)} : {dateTime:new Date(item.end ? dateAt(item.date,item.end,zone) : dateAt(item.date,item.time,zone)+3600000).toISOString(),timeZone:zone}
  const until=item.until ? ';UNTIL='+item.until.replaceAll('-','')+'T235959Z' : ''
  const rule=item.rrule || (item.recurrence ? 'FREQ='+item.recurrence.toUpperCase()+';INTERVAL='+(item.interval || 1)+until : '')
  const recurrence=rule ? ['RRULE:'+rule] : []
  if (rule && item.exceptions?.length) recurrence.push('EXDATE'+(allDay ? ';VALUE=DATE:' : ':')+item.exceptions.map(day=>allDay ? day.replaceAll('-','') : new Date(dateAt(day,item.time,zone)).toISOString().replace(/[-:]/g,'').replace(/\.\d+Z$/,'Z')).join(','))
  return { summary:item.title,description:item.description || '',location:item.location || '',start,end,recurrence }
}

export function googleCalendar(db,keyMaterial,helpers) {
  const { cookie,cookieValue,redirect,json,transaction,mutate,limit }=helpers
  const key=createHash('sha256').update('fluyr-google-calendar:'+keyMaterial).digest()
  function encrypt(value) {
    const iv=randomBytes(12)
    const cipher=createCipheriv('aes-256-gcm',key,iv)
    const data=Buffer.concat([cipher.update(JSON.stringify(value)),cipher.final()])
    return [iv,cipher.getAuthTag(),data].map(x=>x.toString('base64url')).join('.')
  }
  function decrypt(value) {
    const [iv,tag,data]=value.split('.').map(x=>Buffer.from(x,'base64url'))
    const cipher=createDecipheriv('aes-256-gcm',key,iv)
    cipher.setAuthTag(tag)
    return JSON.parse(Buffer.concat([cipher.update(data),cipher.final()]))
  }
  const credentials=db.prepare('SELECT credentials FROM google_connections WHERE user_id=?')
  const persist=db.prepare('INSERT INTO google_connections VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET credentials=excluded.credentials')
  const mapping=db.prepare('SELECT * FROM google_events WHERE user_id=? AND calendar_id=? AND remote_id=?')
  const byLocal=db.prepare('SELECT * FROM google_events WHERE user_id=? AND calendar_id=? AND record_id=?')
  const upsert=db.prepare(`INSERT INTO google_events VALUES(?,?,?,?,?,?) ON CONFLICT(user_id,calendar_id,remote_id)
    DO UPDATE SET remote_version=excluded.remote_version,local_version=excluded.local_version`)
  const checkOwner=db.prepare('SELECT * FROM records WHERE id=? AND user_id=?')
  function store(id,value) { persist.run(id,encrypt({...value,expires:Date.now()+(value.expires_in || 3600)*1000})) }
  async function token(params) {
    const response=await fetch('https://oauth2.googleapis.com/token',{
      method:'POST',signal:AbortSignal.timeout(10000),body:new URLSearchParams({
        client_id:process.env.GOOGLE_CLIENT_ID,client_secret:process.env.GOOGLE_CLIENT_SECRET,...params,
      }),
    })
    if(!response.ok) throw fail('A autorização do Google precisa ser renovada.',409)
    return response.json()
  }
  async function access(user) {
    const row=credentials.get(user.id)
    if(!row) throw fail('Conecte o Google Agenda primeiro.',409)
    const current=decrypt(row.credentials)
    if(current.expires>Date.now()+60000) return current.access_token
    const refreshed=await token({grant_type:'refresh_token',refresh_token:current.refresh_token})
    store(user.id,{...refreshed,refresh_token:refreshed.refresh_token || current.refresh_token})
    return refreshed.access_token
  }
  async function provider(path,auth,options={}) {
    const response=await fetch(root+path,{ ...options,signal:AbortSignal.timeout(10000),headers:{Authorization:'Bearer '+auth,...options.headers} })
    if ([404,409,412].includes(response.status)) return {error:response.status}
    if(!response.ok) throw fail(response.status===403 ? 'O Google recusou o acesso a este calendário ou o limite do serviço foi atingido.' : 'O Google Agenda está temporariamente indisponível.',502)
    return response.json()
  }
  async function listPages(path,auth) {
    const entries=[]
    let next=''
    for(let page=0;page<4;page++) {
      const result=await provider(path+(next ? '&pageToken='+encodeURIComponent(next) : ''),auth)
      if(result.error) throw fail('Calendário indisponível.',404)
      entries.push(...(result.items || []))
      next=result.nextPageToken
      if(!next) break
    }
    return {entries,truncated:Boolean(next)}
  }
  return async function route(request,response,url,origin,user,value) {
    const path=url.pathname.slice('/api/google-calendar/'.length)
    if(!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) throw fail('Integração com o Google Agenda ainda não configurada.',503)
    if(path==='status' && request.method==='GET') return json(response,{connected:Boolean(credentials.get(user.id))})
    if(path==='connect' && request.method==='GET') {
      const state=randomBytes(24).toString('base64url')
      const verifier=randomBytes(32).toString('base64url')
      cookie(response,'fluyr_cal',state+'.'+verifier+'.'+user.id,600,origin)
      const query=new URLSearchParams({
        client_id:process.env.GOOGLE_CLIENT_ID,redirect_uri:origin+'/api/google-calendar/callback',response_type:'code',
        scope:'https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.calendarlist.readonly',
        state,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256',
        access_type:'offline',prompt:'consent',
      })
      return redirect(response,'https://accounts.google.com/o/oauth2/v2/auth?'+query)
    }
    if(path==='callback' && request.method==='GET') {
      const [state,verifier,owner]=cookieValue(request,'fluyr_cal').split('.')
      cookie(response,'fluyr_cal','',0,origin)
      const code=url.searchParams.get('code')
      if (!state || owner!==user.id || state!==url.searchParams.get('state') || !code) return redirect(response,'/?view=settings&calendar=error')
      try {
        const result=await token({code,code_verifier:verifier,grant_type:'authorization_code',redirect_uri:origin+'/api/google-calendar/callback'})
        if(!result.refresh_token) throw fail('Permissão offline indisponível.')
        store(user.id,result)
        return redirect(response,'/?view=settings&calendar=connected')
      } catch { return redirect(response,'/?view=settings&calendar=error') }
    }
    if(path==='list' && request.method==='GET') {
      const result=await listPages('/users/me/calendarList?maxResults=250',await access(user))
      return json(response,{rows:result.entries.map(x=>({id:x.id,title:x.summaryOverride || x.summary,write:['owner','writer'].includes(x.accessRole)}))})
    }
    if(request.method!=='POST') throw fail('Rota indisponível.',404)
    if(path==='disconnect') {
      const row=credentials.get(user.id)
      if(row) {
        const result=decrypt(row.credentials)
        try { await fetch('https://oauth2.googleapis.com/revoke',{method:'POST',body:new URLSearchParams({token:result.refresh_token}),signal:AbortSignal.timeout(8000)}) } catch { /* Local credentials are removed even if Google is unavailable. */ }
        db.prepare('DELETE FROM google_connections WHERE user_id=?').run(user.id)
      }
      return json(response,{ok:true})
    }
    if(!['import','export','sync'].includes(path) || typeof value.calendar!=='string' || value.calendar.length>254) throw fail('Selecione um calendário.')
    limit('google-calendar:'+user.id,8,60000)
    const auth=await access(user)
    const calendar=value.calendar
    const target='/calendars/'+encodeURIComponent(calendar)+'/events'
    const totals={created:0,updated:0,exported:0,conflicts:0,skipped:0,truncated:false}
    const storeRemote=(remote,link,item,previous) => {
      const recordId=link?.record_id || randomUUID()
      transaction(()=>{
        const result=mutate(user,{id:recordId,operation:randomUUID(),base:previous?.version || 0,data:item})
        upsert.run(user.id,calendar,remote.id,recordId,remote.etag || '',result.record.version)
      })
      if(previous) totals.updated++
      else totals.created++
    }
    if(path!=='export') {
      const windowStart=addDays(today('UTC'),-120)+'T00:00:00Z'
      const result=await listPages(target+'?maxResults=250&showDeleted=true&timeMin='+encodeURIComponent(windowStart),auth)
      totals.truncated=result.truncated
      for(const remote of result.entries) {
        const link=mapping.get(user.id,calendar,remote.id)
        if(link?.remote_version===(remote.etag || '')) continue
        const local=link && checkOwner.get(link.record_id,user.id)
        if(local?.deleted || local && local.version!==link.local_version) { totals.conflicts++; continue }
        if(remote.recurringEventId) { totals.skipped++; continue }
        const previous=local ? JSON.parse(local.data) : {}
        const item=remote.status==='cancelled' ? local && {...previous,status:'cancelled'} : unpackGoogleEvent(remote)
        if(item) storeRemote(remote,link,{...previous,...item},local)
      }
    }
    if(path!=='import') {
      const localRows=db.prepare("SELECT * FROM records WHERE user_id=? AND deleted=0 AND json_extract(data,'$.kind')='event' ORDER BY updated_at DESC LIMIT 101").all(user.id)
      if(localRows.length>100) totals.truncated=true
      for(const row of localRows.slice(0,100)) {
        const item=JSON.parse(row.data)
        const link=byLocal.get(user.id,calendar,row.id)
        if (link?.local_version===row.version || item.status==='cancelled') continue
        const remoteId=link?.remote_id || row.id.replaceAll('-','')
        const remote=await provider(link ? target+'/'+encodeURIComponent(remoteId) : target,auth,{
          method:link ? 'PATCH' : 'POST',headers:{'Content-Type':'application/json',...(link?.remote_version ? {'If-Match':link.remote_version} : {})},
          body:JSON.stringify({...packGoogleEvent(item),...(!link ? {id:remoteId} : {})}),
        })
        if(remote.error) { totals.conflicts++; continue }
        upsert.run(user.id,calendar,remote.id,row.id,remote.etag || '',row.version)
        totals.exported++
      }
    }
    return json(response,totals)
  }
}
