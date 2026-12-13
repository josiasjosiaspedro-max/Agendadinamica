import { createServer } from 'node:http'
import { createHash, randomBytes, randomUUID, scrypt as derive, timingSafeEqual } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve, extname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { promisify } from 'node:util'
import * as webpush from 'web-push'
import nodemailer from 'nodemailer'
import { brevoMailer } from './mail.mjs'
import { kinds } from '../src/domain.js'
import { setUpPush, validSubscription } from './notifications.mjs'
import { googleCalendar } from './google-calendar.mjs'
import { readAttachment, writeAttachment } from './attachments.mjs'

// Refuse unsafe production startup before creating the database or scheduling reminders.
if (process.env.FLUYR_REQUIRE_PRODUCTION === '1') {
  const required = ['PUBLIC_ORIGIN','DATA_DIR','MAIL_FROM','VAPID_SUBJECT']
  const missing = required.filter(key => !process.env[key]?.trim())
  if (!process.env.SMTP_URL?.trim() && !process.env.BREVO_API_KEY?.trim()) missing.push('SMTP_URL ou BREVO_API_KEY')
  if (missing.length) throw new Error('Configuração de produção incompleta: '+missing.join(', '))
  const publicOrigin = new URL(process.env.PUBLIC_ORIGIN)
  if (publicOrigin.protocol !== 'https:' || publicOrigin.origin !== process.env.PUBLIC_ORIGIN) {
    throw new Error('PUBLIC_ORIGIN deve ser uma origem HTTPS pública, sem caminho ou barra final.')
  }
}
const port = Number(process.env.PORT || 3000)
const directory = resolve(process.env.DATA_DIR || 'data')
mkdirSync(directory,{ recursive:true,mode:0o700 })
const db = new DatabaseSync(resolve(directory,'fluyr.sqlite'))
db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA secure_delete=ON; PRAGMA busy_timeout=5000;')
const migrationDirectory = new URL('../migrations/',import.meta.url)
for (const name of readdirSync(migrationDirectory).filter(name=>/^\d+_.+\.sql$/.test(name)).sort()) {
  const version = Number(name.split('_')[0])
  if (version <= db.prepare('PRAGMA user_version').get().user_version) continue
  db.exec('BEGIN; ' + readFileSync(new URL(name,migrationDirectory),'utf8') + '; PRAGMA user_version='+version+'; COMMIT;')
}
const vapidPath = resolve(directory,'vapid.json')
let vapid
try { vapid = JSON.parse(readFileSync(vapidPath,'utf8')) }
catch (err) {
  if (err.code !== 'ENOENT') throw err
  vapid = webpush.generateVAPIDKeys()
  writeFileSync(vapidPath,JSON.stringify(vapid),{ mode:0o600,flag:'wx' })
}
const push = setUpPush(db,vapid)
const mailer = process.env.BREVO_API_KEY ? brevoMailer(process.env.BREVO_API_KEY, process.env.MAIL_FROM) : process.env.SMTP_URL && nodemailer.createTransport(process.env.SMTP_URL)
const production = Boolean(process.env.PUBLIC_ORIGIN)
const google = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)
const scrypt = promisify(derive)
const sessionTTL = 30 * 86400000
const token = () => randomBytes(32).toString('base64url')
const digest = value => createHash('sha256').update(value).digest('hex')
const emailValid = value => typeof value === 'string' && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
const validId = value => typeof value === 'string' && /^[0-9a-f-]{36}$/i.test(value)
const encode = data => JSON.stringify(data)
const error = (message,status = 400) => Object.assign(new Error(message),{ status })
const rates = new Map()
const dbLimit = Math.max(1,Number(process.env.MAX_DB_MB || 256)) * 1024 * 1024
const fileLimit = Math.min(4,Math.max(1,Number(process.env.MAX_FILE_MB || 4))) * 1024 * 1024
const accountFileLimit = Math.max(1,Number(process.env.MAX_ACCOUNT_FILES_MB || 25)) * 1024 * 1024
const mailLimit = Math.min(300,Math.max(1,Number(process.env.MAX_DAILY_EMAILS || 290)))
const requestLimit = Math.max(100,Number(process.env.DAILY_REQUEST_TARGET || 100000))
const pendingUsage = new Map()
const utcDay = () => new Date().toISOString().slice(0,10)
const usage = db.prepare('INSERT INTO usage_daily VALUES(?,?,?) ON CONFLICT(day,metric) DO UPDATE SET total=total+excluded.total')
const todayUsage = metric => (db.prepare('SELECT total FROM usage_daily WHERE day=? AND metric=?').get(utcDay(),metric)?.total || 0)+(pendingUsage.get(utcDay()+':'+metric) || 0)
function count(metric) {
  const key=utcDay()+':'+metric
  pendingUsage.set(key,(pendingUsage.get(key) || 0)+1)
}
function flushUsage() {
  for (const [key,total] of pendingUsage) { const [day,metric]=key.split(':');usage.run(day,metric,total) }
  pendingUsage.clear()
}
function dbBytes() {
  return (db.prepare('PRAGMA page_count').get().page_count-db.prepare('PRAGMA freelist_count').get().freelist_count)*db.prepare('PRAGMA page_size').get().page_size
}
function capacity(additionalBytes = 0) {
  if (dbBytes() + additionalBytes >= dbLimit) throw error('Limite de armazenamento atingido. Exporte seus dados ou libere espaço.',507)
}
function adminUsage() {
  const metrics=[
    { name:'Banco de dados',used:dbBytes(),limit:dbLimit,unit:'bytes' },
    { name:'Requisições API hoje',used:todayUsage('requests'),limit:requestLimit,unit:'requisições' },
    { name:'E-mails reservados hoje',used:todayUsage('mail'),limit:mailer ? mailLimit : null,unit:'e-mails' },
    { name:'Operações de autenticação hoje',used:todayUsage('auth'),limit:null,unit:'operações' },
    { name:'Anexos armazenados',used:db.prepare('SELECT COALESCE(SUM(size),0) AS n FROM attachments').get().n,limit:null,unit:'bytes' },
  ]
  return { plan:'Servidor próprio · sem plano de cobrança integrado', cost:'R$ 0,00 em serviços contratados pelo aplicativo', metrics:metrics.map(row=>{
    const percent=row.limit ? Math.round(100*row.used/row.limit) : null
    return { ...row,percent,alert:[95,85,70].find(n=>percent>=n) || null }
  }) }
}
function limit(key,max,interval) {
  const now = Date.now()
  let entry = rates.get(key)
  if (!entry || entry.until <= now) { entry = { count:0,until:now+interval }; rates.set(key,entry) }
  if (++entry.count > max) throw error('Muitas tentativas. Aguarde alguns minutos.',429)
}
function transaction(callback) {
  db.exec('BEGIN IMMEDIATE')
  try { const result = callback(); db.exec('COMMIT'); return result }
  catch (err) { db.exec('ROLLBACK'); throw err }
}
async function passwordHash(password,salt = randomBytes(16).toString('hex')) {
  return salt + ':' + (await scrypt(password,salt,64)).toString('hex')
}
async function matches(password,record) {
  if (typeof password !== 'string' || password.length > 128) return false
  const hash = record || '00000000000000000000000000000000:' + '0'.repeat(128)
  const candidate = await passwordHash(password,hash.split(':')[0])
  return Boolean(record) && timingSafeEqual(Buffer.from(candidate),Buffer.from(hash))
}
function passwordValid(password) {
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) throw error('Use entre 8 e 128 caracteres na senha.')
}
const secure = origin => origin.startsWith('https://')
function cookie(response,key,value,age,origin) {
  response.appendHeader('Set-Cookie',`${key}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure(origin) ? '; Secure' : ''}`)
}
function cookieValue(request,key) { return (request.headers.cookie || '').split('; ').find(x => x.startsWith(key+'='))?.slice(key.length+1) || '' }
function userInfo(row) { return { id:row.id, email:row.email, name:row.name, role:row.role, verified:Boolean(row.verified) } }
function createSession(response,user,origin,agent) {
  const value = token()
  const now = Date.now()
  db.prepare('INSERT INTO sessions VALUES (?,?,?,?,?)').run(digest(value),user.id,String(agent || 'Navegador').slice(0,240),now,now+sessionTTL)
  cookie(response,'fluyr_session',value,sessionTTL/1000,origin)
  return userInfo(user)
}
function session(request,response,origin) {
  const value = cookieValue(request,'fluyr_session')
  if (!value) return null
  const key = digest(value)
  const row = db.prepare('SELECT u.*,s.token,s.last_seen FROM users u JOIN sessions s ON s.user_id=u.id WHERE s.token=? AND s.expires>?').get(key,Date.now())
  if (row && Date.now()-row.last_seen > 86400000) {
    db.prepare('UPDATE sessions SET last_seen=?,expires=? WHERE token=?').run(Date.now(),Date.now()+sessionTTL,key)
    cookie(response,'fluyr_session',value,sessionTTL/1000,origin)
  }
  return row || null
}
function issue(user,kind,ttl) {
  const value = token()
  db.prepare('INSERT INTO auth_tokens VALUES(?,?,?,?)').run(digest(value),user.id,kind,Date.now()+ttl)
  return value
}
async function sendAuth(user,kind,origin) {
  if (!mailer) return
  if (todayUsage('mail') >= mailLimit) throw error('A cota diária de e-mails foi atingida. Tente novamente amanhã.',503)
  usage.run(utcDay(),'mail',1)
  const confirmation = kind === 'verify'
  const heading = confirmation ? 'Confirme seu e-mail' : 'Redefina sua senha'
  const url = origin + '/?' + kind + '=' + issue(user,kind,confirmation ? 86400000 : 1800000)
  await mailer.sendMail({
    from:process.env.MAIL_FROM, to:user.email, subject:`Fluyr+ — ${heading}`,
    text:`${heading} no Fluyr+: ${url}`,
    html:`<div lang="pt-BR" style="font-family:Arial;color:#161d38"><h1>Fluyr+</h1><h2>${heading}</h2><p><a style="color:#176348" href="${url}">${heading}</a></p><p>Ignore esta mensagem se você não solicitou esta ação.</p></div>`,
  })
}
function access(row,user) {
  if (!row || row.deleted) return null
  if (row.user_id === user.id) return 'owner'
  const { category,project } = JSON.parse(row.data)
  const shares = db.prepare(`SELECT s.permission FROM shares s JOIN records r ON r.id=s.resource
    WHERE s.email=? AND s.accepted=1 AND r.deleted=0 AND (s.resource=? OR (r.user_id=? AND
      ((s.resource=? AND json_extract(r.data,'$.kind')='category') OR (s.resource=? AND json_extract(r.data,'$.kind')='project'))))`).all(user.email,row.id,row.user_id,category || '',project || '')
  return ['admin','edit','view'].find(permission => shares.some(s => s.permission === permission)) || null
}
function record(row,permission = 'owner') {
  return { ...JSON.parse(row.data), id:row.id, version:row.version, deleted:Boolean(row.deleted), updatedAt:row.updated_at, permission }
}
function ownedRow(id) { return db.prepare('SELECT * FROM records WHERE id=?').get(id) }
function listRecords(user) {
  const rows = db.prepare(`SELECT DISTINCT r.* FROM records r LEFT JOIN shares s ON s.email=? AND s.accepted=1
    AND (s.resource=r.id OR s.resource=json_extract(r.data,'$.category') OR s.resource=json_extract(r.data,'$.project')) WHERE r.user_id=? OR (r.deleted=0 AND s.id IS NOT NULL)`).all(user.email,user.id)
  return rows.flatMap(row => {
    const permission = row.user_id === user.id ? 'owner' : access(row,user)
    return permission ? [record(row,permission)] : []
  })
}
function cleanRecord(input) {
  if (!input || typeof input !== 'object' || ![...Object.keys(kinds),'settings'].includes(input.kind)) throw error('Tipo de item inválido.')
  const { id, version, deleted, updatedAt, permission, occurrence, originalDate, ...data } = input
  if (typeof data.title !== 'string' || !data.title.trim() || data.title.length > 180) throw error('Informe um título de até 180 caracteres.')
  if (encode(data).length > 50000) throw error('O registro excedeu o tamanho permitido.')
  const datePattern = /^\d{4}-\d\d-\d\d$/
  for (const key of ['date','until']) {
    const value = data[key]
    if (value && (typeof value !== 'string' || !datePattern.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0,10) !== value)) throw error('Data inválida.')
  }
  for (const value of [data.time,data.end,data.allDayTime,data.summaryTime,data.quietStart,data.quietEnd]) {
    if (value && !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) throw error('Horário inválido.')
  }
  if (data.time && data.end && data.time >= data.end && !data.allDay) throw error('O horário final precisa ser posterior ao início.')
  if (data.kind === 'event' && !data.date) throw error('Informe a data do compromisso.')
  for (const value of [data.zone,data.timezone]) if (value) {
    try { new Intl.DateTimeFormat('pt-BR',{ timeZone:value }) } catch { throw error('Fuso horário inválido.') }
  }
  for (const values of [data.reminders,data.reminderOffsets]) {
    if (values != null && (!Array.isArray(values) || values.length > 16 || values.some(n => !Number.isInteger(n) || n < 0 || n > 10080))) throw error('Os lembretes devem estar entre 0 e 10.080 minutos.')
  }
  if (data.rrule && (typeof data.rrule !== 'string' || !/^FREQ=(DAILY|WEEKLY|MONTHLY|YEARLY)(;[A-Z]+=[A-Z0-9,+-]+)*$/.test(data.rrule) || data.rrule.length > 300)) throw error('Recorrência ICS incompatível.')
  if (data.interval != null && (!Number.isInteger(data.interval) || data.interval < 1 || data.interval > 366)) throw error('Intervalo de recorrência inválido.')
  return data
}
function mutate(user,change) {
  if (!validId(change.id) || !validId(change.operation) || !Number.isInteger(change.base)) throw error('Alteração inválida.')
  const previous = db.prepare('SELECT response FROM mutations WHERE user_id=? AND id=?').get(user.id,change.operation)
  if (previous) return JSON.parse(previous.response)
  const current = ownedRow(change.id)
  const permission = !current || current.user_id === user.id ? 'owner' : access(current,user)
  if (!permission || permission === 'view' || (change.deleted && permission === 'edit')) throw error('Você não possui permissão para esta alteração.',403)
  if ((current?.version || 0) !== change.base) return { conflict:true,current:record(current,permission) }
  const data = cleanRecord(change.data)
  if (!current && !change.deleted) capacity()
  if (current && JSON.parse(current.data).kind !== data.kind) throw error('Tipo do item não pode ser alterado.')
  if (permission !== 'owner' && ['category','project'].some(key=>JSON.parse(current.data)[key]!==data[key])) throw error('A agenda de um item compartilhado não pode ser alterada.',403)
  const owner = current?.user_id || user.id
  const now = Date.now()
  db.prepare(`INSERT INTO records VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET
    data=excluded.data, version=excluded.version, deleted=excluded.deleted, updated_at=excluded.updated_at`).run(change.id,owner,encode(data),change.base+1,Number(Boolean(change.deleted)),now)
  if (change.deleted) db.prepare('DELETE FROM attachments WHERE record_id=?').run(change.id)
  if (data.kind === 'settings') {
    db.prepare("DELETE FROM notifications WHERE user_id=? AND record_id IS NULL AND id LIKE ? AND state IN ('pending','waiting')").run(owner,owner+':%')
    for (const row of db.prepare('SELECT * FROM records WHERE user_id=? AND deleted=0').all(owner)) push.schedule(row,true)
  } else {
    push.schedule(ownedRow(change.id),true)
    db.prepare('INSERT INTO activity(user_id,record_id,title,action,at) VALUES (?,?,?,?,?)').run(owner,change.id,data.title,change.deleted ? 'Excluído' : !current ? 'Criado' : data.status === 'done' ? 'Concluído' : 'Atualizado',now)
  }
  const result = { record:record(ownedRow(change.id),permission) }
  db.prepare('INSERT INTO mutations VALUES(?,?,?,?)').run(change.operation,user.id,encode(result),now)
  return result
}

async function body(request,max = 7000000) {
  const parts = []
  let length = 0
  for await (const part of request) {
    length += part.length
    if (length > max) throw error('O conteúdo excede o limite permitido.',413)
    parts.push(part)
  }
  try { return JSON.parse(Buffer.concat(parts).toString() || '{}') }
  catch { throw error('Conteúdo inválido.') }
}
function json(response,value,status = 200) {
  response.writeHead(status,{ 'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store' })
  response.end(encode(value))
}
function redirect(response,url) { response.writeHead(303,{ Location:url,'Cache-Control':'no-store' }); response.end() }
function originOf(request) {
  if (production) return new URL(process.env.PUBLIC_ORIGIN).origin
  if (process.env.PRIVATE_PREVIEW_ORIGIN && request.headers.origin === process.env.PRIVATE_PREVIEW_ORIGIN) return process.env.PRIVATE_PREVIEW_ORIGIN
  const host = request.headers.host || `localhost:${port}`
  const protocol = /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(host) ? 'http:' : 'https:'
  return new URL(protocol + '//' + host).origin
}
async function api(request,response,url,origin) {
  const path = url.pathname
  const method = request.method
  if (!['GET','HEAD'].includes(method) && request.headers.origin !== origin) throw error('Origem da requisição inválida.',403)
  limit('api:'+request.socket.remoteAddress,2400,60000)
  const user = session(request,response,origin)
  if (method === 'GET' && path === '/api/session') return json(response,{ user:user ? userInfo(user) : null, google, mail:Boolean(mailer), confirmationRequired:production || Boolean(mailer) })
  if (method === 'GET' && path === '/api/google' && google) {
    const state = token()
    const verifier = token()
    cookie(response,'fluyr_oauth',state+'.'+verifier,600,origin)
    const query = new URLSearchParams({ client_id:process.env.GOOGLE_CLIENT_ID,redirect_uri:origin+'/api/google/callback',response_type:'code',scope:'openid email profile',state,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256' })
    return redirect(response,'https://accounts.google.com/o/oauth2/v2/auth?'+query)
  }
  if (method === 'GET' && path === '/api/google/callback' && google) {
    const [state,verifier] = cookieValue(request,'fluyr_oauth').split('.')
    cookie(response,'fluyr_oauth','',0,origin)
    if (!state || url.searchParams.get('state') !== state || !url.searchParams.get('code')) return redirect(response,'/?authError=google')
    const tokenResult = await fetch('https://oauth2.googleapis.com/token',{ method:'POST',body:new URLSearchParams({ code:url.searchParams.get('code'),client_id:process.env.GOOGLE_CLIENT_ID,client_secret:process.env.GOOGLE_CLIENT_SECRET,redirect_uri:origin+'/api/google/callback',grant_type:'authorization_code',code_verifier:verifier }),signal:AbortSignal.timeout(12000) })
    if (!tokenResult.ok) return redirect(response,'/?authError=google')
    const { access_token } = await tokenResult.json()
    const profileResult = await fetch('https://openidconnect.googleapis.com/v1/userinfo',{ headers:{ Authorization:'Bearer '+access_token },signal:AbortSignal.timeout(12000) })
    if (!profileResult.ok) return redirect(response,'/?authError=google')
    const profile = await profileResult.json()
    if (!profile.email_verified || !emailValid(profile.email)) return redirect(response,'/?authError=google')
    const email = profile.email.toLowerCase()
    let row = db.prepare('SELECT * FROM users WHERE email=?').get(email)
    if (row && !row.verified) return redirect(response,'/?authError=google')
    if (!row) {
      row = { id:randomUUID(),name:String(profile.name || 'Você').slice(0,100),email,role:'user',verified:1 }
      db.prepare('INSERT INTO users(id,email,name,verified,created_at) VALUES (?,?,?,?,?)').run(row.id,email,row.name,1,Date.now())
    }
    createSession(response,row,origin,request.headers['user-agent'])
    return redirect(response,'/')
  }
  if (method === 'POST' && ['/api/register','/api/login','/api/recovery','/api/verify','/api/reset','/api/resend'].includes(path)) {
    limit('auth:'+request.socket.remoteAddress,100,900000)
    count('auth')
    const value = await body(request,32000)
    const email = typeof value.email === 'string' ? value.email.trim().toLowerCase() : ''
    if (email) limit('auth-account:'+email,14,900000)
    const row = db.prepare('SELECT * FROM users WHERE email=?').get(email)
    if (path === '/api/register') {
      capacity()
      if (production && !mailer) throw error('O serviço de confirmação por e-mail ainda não está configurado.',503)
      if (!emailValid(email) || typeof value.name !== 'string' || !value.name.trim() || value.name.length > 100) throw error('Preencha seu nome e um e-mail válido.')
      passwordValid(value.password)
      if (row) {
        if (!row.verified && mailer) await sendAuth(row,'verify',origin)
        if (mailer) return json(response,{ confirmation:true })
        throw error('Já existe uma conta com este e-mail.',409)
      }
      const fresh = { id:randomUUID(),email,name:value.name.trim(),verified:mailer ? 0 : 1,role:email === process.env.ADMIN_EMAIL && mailer ? 'admin' : 'user' }
      const password = await passwordHash(value.password)
      const inserted = db.prepare('INSERT OR IGNORE INTO users VALUES (?,?,?,?,?,?,?)').run(fresh.id,email,fresh.name,password,fresh.verified,fresh.role,Date.now())
      if (!inserted.changes) return json(response,{ confirmation:Boolean(mailer) })
      if (mailer) { await sendAuth(fresh,'verify',origin); return json(response,{ confirmation:true }) }
      return json(response,{ user:createSession(response,fresh,origin,request.headers['user-agent']) },201)
    }
    if (path === '/api/login') {
      if (!(await matches(value.password,row?.password))) throw error('E-mail ou senha incorretos.',401)
      if (!row.verified) throw error('Confirme o e-mail para entrar. Você pode pedir um novo link.',403)
      return json(response,{ user:createSession(response,row,origin,request.headers['user-agent']) })
    }
    if (path === '/api/recovery' || path === '/api/resend') {
      if (!mailer) throw error('O envio de e-mails ainda não está configurado.',503)
      if (row && (path === '/api/recovery' ? row.verified : !row.verified)) await sendAuth(row,path === '/api/recovery' ? 'reset' : 'verify',origin)
      return json(response,{ ok:true })
    }
    const kind = path.slice(5)
    const key = digest(String(value.token || ''))
    const authorization = db.prepare('SELECT * FROM auth_tokens WHERE token=? AND kind=? AND expires>?').get(key,kind,Date.now())
    if (!authorization) throw error('O link expirou ou já foi utilizado.')
    let nextPassword
    if (kind === 'reset') { passwordValid(value.password); nextPassword = await passwordHash(value.password) }
    transaction(() => {
      if (!db.prepare('DELETE FROM auth_tokens WHERE token=?').run(key).changes) throw error('O link já foi utilizado.')
      if (kind === 'verify') db.prepare('UPDATE users SET verified=1 WHERE id=?').run(authorization.user_id)
      else {
        db.prepare('UPDATE users SET password=? WHERE id=?').run(nextPassword,authorization.user_id)
        db.prepare('DELETE FROM sessions WHERE user_id=?').run(authorization.user_id)
        db.prepare("DELETE FROM auth_tokens WHERE user_id=? AND kind='reset'").run(authorization.user_id)
      }
    })
    return json(response,{ ok:true })
  }
  if (!user) throw error('Entre na sua conta para continuar.',401)
  if (path.startsWith('/api/google-calendar/')) return await calendarApi(request,response,url,origin,user,method==='POST' ? await body(request,32000) : undefined)
  if (method === 'POST' && path === '/api/logout') {
    db.prepare('DELETE FROM sessions WHERE token=?').run(user.token)
    cookie(response,'fluyr_session','',0,origin)
    return json(response,{ ok:true })
  }
  if (method === 'GET' && path === '/api/records') {
    const content = encode({ records:listRecords(user) })
    const etag = '"'+digest(content)+'"'
    const headers = { ETag:etag,'Cache-Control':'private, no-store','Content-Type':'application/json; charset=utf-8' }
    if (request.headers['if-none-match'] === etag) { response.writeHead(304,headers);return response.end() }
    response.writeHead(200,headers)
    return response.end(content)
  }
  if (method === 'POST' && path === '/api/records') return json(response,transaction(() => mutate(user,request.change)))
  if (method === 'GET' && path === '/api/history') return json(response,{ rows:db.prepare('SELECT * FROM activity WHERE user_id=? ORDER BY id DESC LIMIT 200').all(user.id) })
  if (method === 'GET' && path === '/api/export') {
    const files = db.prepare('SELECT a.* FROM attachments a JOIN records r ON a.record_id=r.id WHERE r.user_id=? AND r.deleted=0').all(user.id).map(a => ({ ...a,data:readAttachment(db,a).toString('base64') }))
    return json(response,{ account:userInfo(user),records:listRecords(user).filter(x => x.permission === 'owner' && !x.deleted),files,history:db.prepare('SELECT * FROM activity WHERE user_id=?').all(user.id) })
  }
  if (method === 'GET' && path === '/api/admin') {
    if (user.role !== 'admin') throw error('Acesso restrito a administradores.',403)
    const counts = Object.fromEntries(['users','sessions','records','deliveries','attachments'].map(table => [table,db.prepare('SELECT COUNT(*) AS n FROM '+table).get().n]))
    return json(response,{ counts,usage:adminUsage(),status:db.prepare('SELECT state,COUNT(*) AS total FROM notifications GROUP BY state').all() })
  }
  if (method === 'GET' && path === '/api/devices') {
    const devices = db.prepare('SELECT id,label,enabled,session_id FROM devices WHERE user_id=?').all(user.id).map(({session_id,...device}) => ({ ...device,current:session_id === user.token }))
    const sessions = db.prepare('SELECT token,device,last_seen FROM sessions WHERE user_id=? AND expires>? ORDER BY last_seen DESC').all(user.id,Date.now()).map(row => ({ id:row.token,device:row.device,lastSeen:row.last_seen,current:row.token === user.token }))
    return json(response,{ devices,sessions,key:vapid.publicKey })
  }
  if (method === 'GET' && path === '/api/notifications') return json(response,{ rows:db.prepare('SELECT * FROM notifications WHERE user_id=? ORDER BY due DESC LIMIT 250').all(user.id).map(row => ({ ...row,payload:JSON.parse(row.payload) })) })
  if (method === 'GET' && path === '/api/files') {
    const row = ownedRow(url.searchParams.get('record'))
    if (!access(row,user)) throw error('Item indisponível.',404)
    return json(response,{ files:db.prepare('SELECT id,name,type FROM attachments WHERE record_id=?').all(row.id) })
  }
  if (method === 'GET' && path.startsWith('/api/file/')) {
    const file = db.prepare('SELECT * FROM attachments WHERE id=?').get(path.split('/').pop())
    if (!file || !access(ownedRow(file.record_id),user)) throw error('Arquivo indisponível.',404)
    response.writeHead(200,{ 'Content-Type':'application/octet-stream','Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(file.name),'Cache-Control':'private, no-store' })
    return response.end(readAttachment(db,file))
  }
  if (method === 'GET' && path === '/api/shares') {
    const row = ownedRow(url.searchParams.get('record'))
    if (!['owner','admin'].includes(access(row,user))) throw error('Acesso restrito.',403)
    return json(response,{ rows:db.prepare('SELECT id,email,permission,accepted FROM shares WHERE resource=?').all(row.id) })
  }
  if (method !== 'POST') throw error('Rota indisponível.',404)
  const value = await body(request)
  if (path === '/api/password') {
    passwordValid(value.password)
    if (!await matches(value.current,user.password)) throw error('Senha atual incorreta.',403)
    const hash = await passwordHash(value.password)
    transaction(() => {
      db.prepare('UPDATE users SET password=? WHERE id=?').run(hash,user.id)
      db.prepare('DELETE FROM sessions WHERE user_id=? AND token<>?').run(user.id,user.token)
    })
  } else if (path === '/api/delete-account') {
    if (value.email !== user.email || (user.password && !await matches(value.password,user.password)) || (!user.password && Date.now()-user.last_seen > 600000)) throw error('Confirme a conta. Para contas Google, entre novamente antes de excluir.',403)
    db.prepare('DELETE FROM users WHERE id=?').run(user.id)
    cookie(response,'fluyr_session','',0,origin)
  } else if (path === '/api/revoke') {
    if (value.id === user.token) throw error('Use Sair da conta para encerrar esta sessão.')
    db.prepare('DELETE FROM sessions WHERE token=? AND user_id=?').run(String(value.id),user.id)
  } else if (path === '/api/push') {
    if (!validSubscription(value.subscription) || !validId(value.id)) throw error('Inscrição push inválida.')
    db.prepare(`INSERT INTO devices VALUES(?,?,?,?,?,?,1) ON CONFLICT(endpoint) DO UPDATE SET
      user_id=excluded.user_id,session_id=excluded.session_id,label=excluded.label,subscription=excluded.subscription,enabled=1`).run(value.id,user.id,user.token,String(value.label || 'Dispositivo').slice(0,80),encode(value.subscription),value.subscription.endpoint)
  } else if (path === '/api/device') {
    db.prepare('UPDATE devices SET enabled=? WHERE id=? AND user_id=?').run(Number(Boolean(value.enabled)),String(value.id),user.id)
  } else if (path === '/api/test-push') {
    limit('push:'+user.id,5,300000)
    const device = db.prepare('SELECT id FROM devices WHERE user_id=? AND session_id=? AND enabled=1').get(user.id,user.token)
    if (!device) throw error('Ative as notificações neste dispositivo primeiro.')
    const id = randomUUID()
    push.insert.run(id,user.id,null,'',Date.now(),encode({ deviceId:device.id,title:'Fluyr+ • Notificação de teste',body:'Seu dispositivo está inscrito no Fluyr+.',url:'/?view=notifications' }))
    void push.processQueue()
    return json(response,{ queued:true,id })
  } else if (path === '/api/notification') {
    const notification = db.prepare('SELECT * FROM notifications WHERE id=? AND user_id=?').get(String(value.id),user.id)
    if (!notification) throw error('Aviso indisponível.',404)
    if (value.action === 'snooze' && [5,15,30,60].includes(value.minutes)) {
      limit('snooze:'+user.id,30,60000)
      const item = ownedRow(notification.record_id)
      if (!item || item.deleted || ['done','cancelled'].includes(JSON.parse(item.data).status)) throw error('O item já foi encerrado.')
      push.insert.run(notification.id+':snooze:'+value.minutes,user.id,item.id,notification.occurrence,Date.now()+value.minutes*60000,notification.payload)
    } else if (value.action === 'complete' && notification.record_id) {
      const row = ownedRow(notification.record_id)
      if (row && !row.deleted) {
        const item = record(row)
        const data = (item.recurrence || item.rrule) && notification.occurrence
          ? { ...item,exceptions:[...new Set([...(item.exceptions || []),notification.occurrence])] }
          : { ...item,status:'done' }
        transaction(() => mutate(user,{ id:row.id,operation:randomUUID(),base:row.version,data }))
      }
    }
    db.prepare('UPDATE notifications SET read=1 WHERE id=?').run(notification.id)
  } else if (path === '/api/share') {
    const row = ownedRow(value.record)
    if (!['owner','admin'].includes(access(row,user)) || !['event','category','task','project','note'].includes(JSON.parse(row.data).kind)) throw error('Você não pode compartilhar este item.',403)
    if (!emailValid(value.email) || !['view','edit','admin'].includes(value.permission)) throw error('Preencha o e-mail e a permissão.')
    const invitation = token()
    db.prepare(`INSERT INTO shares VALUES (?,?,?,?,?,0) ON CONFLICT(resource,email) DO UPDATE SET
      permission=excluded.permission,token=excluded.token,accepted=0`).run(randomUUID(),row.id,value.email.toLowerCase(),value.permission,digest(invitation))
    return json(response,{ link:origin+'/?invite='+invitation })
  } else if (path === '/api/accept-share') {
    const result = db.prepare('UPDATE shares SET accepted=1,token=NULL WHERE token=? AND email=?').run(digest(String(value.token)),user.email)
    if (!result.changes) throw error('Convite inválido ou destinado a outro e-mail.',404)
  } else if (path === '/api/unshare') {
    const share = db.prepare('SELECT * FROM shares WHERE id=?').get(String(value.id))
    if (!share || !['owner','admin'].includes(access(ownedRow(share.resource),user))) throw error('Acesso restrito.',403)
    db.prepare('DELETE FROM shares WHERE id=?').run(share.id)
  } else if (path === '/api/upload') {
    const row = ownedRow(value.record)
    if (!['owner','admin','edit'].includes(access(row,user))) throw error('Acesso restrito.',403)
    if (typeof value.data !== 'string' || typeof value.name !== 'string' || !value.name.trim() || value.name.length > 180) throw error('Arquivo inválido.')
    const file = Buffer.from(value.data,'base64')
    capacity(file.length)
    if (file.length === 0 || file.length > fileLimit) throw error('Selecione um arquivo de até '+fileLimit/1024/1024+' MB.')
    const usage = db.prepare('SELECT COALESCE(SUM(a.size),0) AS n FROM attachments a JOIN records r ON a.record_id=r.id WHERE r.user_id=?').get(row.user_id).n
    if (usage + file.length > accountFileLimit) throw error('O limite de anexos desta conta é '+accountFileLimit/1024/1024+' MB.')
    transaction(() => writeAttachment(db,{ id:randomUUID(),record_id:row.id,name:value.name,type:String(value.type || '').slice(0,120) },file))
  } else if (path === '/api/remove-file') {
    const file = db.prepare('SELECT * FROM attachments WHERE id=?').get(String(value.id))
    if (!file || !['owner','admin','edit'].includes(access(ownedRow(file.record_id),user))) throw error('Acesso restrito.',403)
    db.prepare('DELETE FROM attachments WHERE id=?').run(file.id)
  } else throw error('Rota indisponível.',404)
  return json(response,{ ok:true })
}

const calendarApi = googleCalendar(db,vapid.privateKey,{ cookie,cookieValue,json,redirect,transaction,mutate,limit })
const dist = resolve('dist')
const types = { '.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json','.woff2':'font/woff2' }
const server = createServer(async (request,response) => {
  response.setHeader('X-Content-Type-Options','nosniff')
  response.setHeader('X-Frame-Options','SAMEORIGIN')
  response.setHeader('Referrer-Policy','no-referrer')
  response.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'self'; form-action 'self'")
  try {
    const origin = originOf(request)
    const url = new URL(request.url,origin)
    if (url.pathname === '/healthz' && request.method === 'GET') {
      // No credentials, account information or internal configuration are exposed.
      db.prepare('SELECT 1 AS ok').get()
      return json(response,{ status:'ok' })
    }
    if (url.pathname.startsWith('/api/')) {
      count('requests')
      if (request.method === 'POST' && url.pathname === '/api/records') request.change = await body(request,75000)
      return await api(request,response,url,origin)
    }
    if (!['GET','HEAD'].includes(request.method)) throw error('Método indisponível.',405)
    const pathname = url.pathname === '/' || !extname(url.pathname) ? '/index.html' : decodeURIComponent(url.pathname)
    const file = resolve(dist,'.'+pathname)
    if (!file.startsWith(dist+'/')) throw error('Arquivo indisponível.',404)
    const contents = readFileSync(file)
    response.writeHead(200,{ 'Content-Type':types[extname(file)] || 'application/octet-stream', 'Cache-Control':pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' })
    response.end(request.method === 'HEAD' ? undefined : contents)
  } catch (err) {
    const status = err.status || (err.code === 'ENOENT' ? 404 : 500)
    if (status === 500) console.error('Falha do servidor',err.name,err.code || '')
    if (!response.headersSent) json(response,{ error:err.status ? err.message : status === 404 ? 'Arquivo indisponível.' : 'Serviço temporariamente indisponível.' },status)
    else response.end()
  }
})
server.listen(port,'0.0.0.0',() => console.log('Fluyr+ na porta '+port))
setInterval(() => void push.processQueue(),15000).unref()
setInterval(flushUsage,60000).unref()
for (const signal of ['SIGTERM','SIGINT']) process.on(signal,()=>server.close(()=>{flushUsage();db.close();process.exit(0)}))
setInterval(() => {
  try {
    push.refresh()
    const now = Date.now()
    db.prepare('DELETE FROM sessions WHERE expires<?').run(now)
    db.prepare('DELETE FROM auth_tokens WHERE expires<?').run(now)
    db.prepare('DELETE FROM mutations WHERE created_at<?').run(now-90*86400000)
    for (const [key,value] of rates) if (value.until <= now) rates.delete(key)
  } catch (err) { console.error('Falha na manutenção',err.message) }
},300000).unref()
push.refresh()
void push.processQueue()
