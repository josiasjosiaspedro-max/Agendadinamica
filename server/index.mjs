import { createServer } from 'node:http'
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve, extname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import * as webpush from 'web-push'
import nodemailer from 'nodemailer'
import { brevoMailer } from './mail.mjs'
import { createNodeDatabase } from './database.mjs'
import { setUpPush } from './notifications.mjs'
import { createApplication } from './application.mjs'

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
const database = createNodeDatabase(db)
const { transaction, dbBytes } = database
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
const dist = resolve('dist')
const types = { '.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json','.woff2':'font/woff2' }

function serveStatic(request,response,url) {
  if (!['GET','HEAD'].includes(request.method)) throw Object.assign(new Error('Método indisponível.'),{status:405})
  const pathname = url.pathname === '/' || !extname(url.pathname) ? '/index.html' : decodeURIComponent(url.pathname)
  const file = resolve(dist,'.'+pathname)
  if (!file.startsWith(dist+'/')) throw Object.assign(new Error('Arquivo indisponível.'),{status:404})
  const contents = readFileSync(file)
  response.writeHead(200,{ 'Content-Type':types[extname(file)] || 'application/octet-stream', 'Cache-Control':pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' })
  response.end(request.method === 'HEAD' ? undefined : contents)
}
const app = createApplication({db,transaction,dbBytes,vapid,push,mailer,env:process.env,port,serveStatic})
const server = createServer(app.handle)
server.listen(port,'0.0.0.0',() => console.log('Fluyr+ na porta '+port))
setInterval(() => void push.processQueue(),15000).unref()
setInterval(app.flushUsage,60000).unref()
for (const signal of ['SIGTERM','SIGINT']) process.on(signal,()=>server.close(()=>{app.flushUsage();db.close();process.exit(0)}))
setInterval(app.maintain,300000).unref()
push.refresh()
void push.processQueue()
