import * as webpush from 'web-push'
import { addDays, dateAt, DEFAULT_REMINDERS, occurrences, offsetLabel, today } from '../src/domain.js'

const hosts = new Set(['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com', 'notify.windows.com', 'wns2-bl2p.notify.windows.com'])
export function validSubscription(subscription) {
  try {
    const endpoint = new URL(subscription.endpoint)
    return endpoint.protocol === 'https:' && !endpoint.port && !endpoint.username && !endpoint.password
      && (hosts.has(endpoint.hostname) || endpoint.hostname.endsWith('.push.apple.com') || endpoint.hostname.endsWith('.notify.windows.com'))
      && /^[\w-]{87}$/.test(subscription.keys.p256dh) && /^[\w-]{22}$/.test(subscription.keys.auth)
  } catch { return false }
}

export function reminderJobs(item, settings = {}, now = Date.now()) {
  if (item.deleted || !item.date || ['done','archived','cancelled'].includes(item.status)) return []
  if (!['event','task','reminder','habit','goal','pay','receive'].includes(item.kind)) return []
  const zone = item.zone || 'UTC'
  const start = today(zone,now)
  const offsets = item.reminders ?? (item.kind === 'event' ? settings.reminderOffsets ?? DEFAULT_REMINDERS : item.kind === 'reminder' ? [0] : ['pay','receive'].includes(item.kind) ? [1440] : [])
  const scheduled = occurrences(item, addDays(start,-1), addDays(start, 21)).flatMap(entry => {
    if ((item.checks || []).includes(entry.date)) return []
    const time = entry.time || settings.allDayTime || '09:00'
    const at = dateAt(entry.date, time, zone)
    if (at < now || !Number.isFinite(at)) return []
    return offsets.map(n => [n, at - n * 60000]).filter(([,due]) => due >= now).map(([offset,due]) => ({
      id: `${item.id}:${entry.date}:${due + offset * 60000}:${offset}`, occurrence:entry.date, due,
      payload: {
        title: 'Fluyr+ • Lembrete',
        body: settings.privatePush || item.appointment ? 'Abra o Fluyr+ para ver seu lembrete.' : `${item.title} • ${time}${offset ? ' · ' + offsetLabel(offset) : ''}${item.location ? ' • ' + item.location : ''}`,
        url: '/?item=' + item.id,
      },
    }))
  })
  if (item.kind === 'task' && !item.recurrence && !item.rrule) {
    const due = dateAt(addDays(item.date,1),settings.allDayTime || '09:00',zone)
    if (due>=now && item.date<=addDays(start,21)) scheduled.push({
      id:item.id+':overdue:'+item.date,occurrence:item.date,due,
      payload:{title:'Fluyr+ • Tarefa atrasada',body:settings.privatePush ? 'Abra o Fluyr+ para ver seu lembrete.' : item.title,url:'/?item='+item.id},
    })
  }
  return scheduled
}

export function setUpPush(db, vapid, subject = process.env.VAPID_SUBJECT || 'https://fluyr.example.org') {
  webpush.setVapidDetails(subject, vapid.publicKey, vapid.privateKey)
  const insert = db.prepare('INSERT OR IGNORE INTO notifications(id,user_id,record_id,occurrence,due,payload) VALUES (?,?,?,?,?,?)')
  const preferences = db.prepare("SELECT data FROM records WHERE user_id=? AND json_extract(data,'$.kind')='settings' AND deleted=0 LIMIT 1")
  function schedule(row, rebuild = false) {
    if (rebuild) db.prepare("DELETE FROM notifications WHERE record_id=? AND state IN ('pending','waiting')").run(row.id)
    if (row.deleted || JSON.parse(row.data).kind === 'settings') return
    const settings = JSON.parse(preferences.get(row.user_id)?.data || '{}')
    const item = { ...JSON.parse(row.data), id:row.id }
    for (const job of reminderJobs(item, settings)) insert.run(job.id,row.user_id,row.id,job.occurrence,job.due,JSON.stringify(job.payload))
  }
  function scheduleSummary(userId, settings, todayKey) {
    const zone = settings.timezone || settings.zone || 'UTC'
    const at = dateAt(todayKey, settings.summaryTime || '08:00', zone)
    const items = db.prepare("SELECT data FROM records WHERE user_id=? AND deleted=0 AND json_extract(data,'$.kind') IN ('event','task')").all(userId).map(row => JSON.parse(row.data))
    for (const [key, enabled, dates, subtitle] of [
      ['daily', settings.dailySummary, [todayKey, todayKey], 'hoje'],
      ['weekly', settings.weeklySummary && new Date(todayKey + 'T12:00:00Z').getUTCDay() === 1, [todayKey, addDays(todayKey,6)], 'nesta semana'],
    ]) {
      if (!enabled || at <= Date.now()) continue
      const count = items.filter(x => !['done','cancelled','archived'].includes(x.status)).flatMap(x => occurrences(x, ...dates)).length
      const body = settings.privatePush ? 'Abra o Fluyr+ para consultar seu resumo.' : `${count} ${count === 1 ? 'item planejado' : 'itens planejados'} ${subtitle}.`
      insert.run(`${userId}:${key}:${todayKey}:${at}`,userId,null,todayKey,at,JSON.stringify({ title:'Fluyr+ • Seu resumo',body,url:'/' }))
    }
  }
  function refresh() {
    for (const row of db.prepare("SELECT * FROM records WHERE deleted=0 AND json_extract(data,'$.kind') IN ('event','task','reminder','habit','goal','pay','receive')").iterate()) schedule(row)
    for (const row of db.prepare("SELECT * FROM records WHERE deleted=0 AND json_extract(data,'$.kind')='settings'").iterate()) {
      const settings = JSON.parse(row.data)
      scheduleSummary(row.user_id,settings,today(settings.timezone || settings.zone || 'UTC'))
    }
  }
  let busy = false
  async function processQueue() {
    if (busy) return
    busy = true
    try {
      const due = db.prepare("SELECT * FROM notifications WHERE state IN ('pending','waiting') AND due<=? ORDER BY due LIMIT 100").all(Date.now())
      for (const job of due) {
        if (!db.prepare('SELECT 1 FROM notifications WHERE id=?').get(job.id)) continue
        if (job.due < Date.now() - 60 * 60000) {
          db.prepare("UPDATE notifications SET state='expired' WHERE id=?").run(job.id)
          continue
        }
        const payload = JSON.parse(job.payload)
        const settings = JSON.parse(preferences.get(job.user_id)?.data || '{}')
        if (!payload.deviceId && settings.quietStart && settings.quietEnd && settings.quietStart !== settings.quietEnd) {
          const clock = new Intl.DateTimeFormat('pt-BR',{ timeZone:settings.timezone || settings.zone || 'UTC',hour:'2-digit',minute:'2-digit',hourCycle:'h23' }).format(job.due)
          const [start,end] = [settings.quietStart,settings.quietEnd]
          const quiet = start < end ? clock >= start && clock < end : clock >= start || clock < end
          if (quiet) {
            db.prepare("UPDATE notifications SET state='quiet' WHERE id=?").run(job.id)
            continue
          }
        }
        const devices = db.prepare("SELECT d.* FROM devices d JOIN sessions s ON s.token=d.session_id WHERE d.user_id=? AND d.enabled=1 AND s.expires>? AND (? IS NULL OR d.id=?)").all(job.user_id,Date.now(),payload.deviceId || null,payload.deviceId || null)
        for (const device of devices) {
          if (!db.prepare('SELECT 1 FROM notifications WHERE id=?').get(job.id)) break
          db.prepare('INSERT OR IGNORE INTO deliveries(notification_id,device_id) VALUES (?,?)').run(job.id,device.id)
          const attempt = db.prepare('SELECT * FROM deliveries WHERE notification_id=? AND device_id=?').get(job.id,device.id)
          if (attempt.state !== 'pending' || attempt.retry_at > Date.now()) continue
          const update = (state, code, delay = 0) => db.prepare('UPDATE deliveries SET state=?, attempts=attempts+1, retry_at=?, code=? WHERE notification_id=? AND device_id=?').run(state,Date.now()+delay,code,job.id,device.id)
          try {
            const result = await webpush.sendNotification(JSON.parse(device.subscription),JSON.stringify({ ...payload, id:job.id }),{ TTL:3600, timeout:8000 })
            update('accepted',result.statusCode)
          } catch (err) {
            const code = err.statusCode || 0
            if ([404,410].includes(code)) db.prepare('UPDATE devices SET enabled=0 WHERE id=?').run(device.id)
            const retry = (code === 0 || code === 429 || code >= 500) && attempt.attempts < 3
            update(retry ? 'pending' : 'failed',code,60000 * (attempt.attempts + 1))
          }
        }
        const deliveries = db.prepare('SELECT state FROM deliveries WHERE notification_id=?').all(job.id)
        const state = deliveries.some(x => x.state === 'pending') ? 'waiting' : deliveries.some(x => x.state === 'accepted') ? 'accepted' : devices.length ? 'failed' : 'inbox'
        db.prepare('UPDATE notifications SET state=? WHERE id=?').run(state,job.id)
      }
    } catch (err) { console.error('Falha na fila de avisos', err.message) }
    finally { busy = false }
  }
  return { schedule, refresh, processQueue, insert }
}
