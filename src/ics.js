import { dateAt, safeUrl } from './domain.js'
const escape = value => String(value || '').replaceAll('\\','\\\\').replaceAll('\n','\\n').replaceAll(',','\\,').replaceAll(';','\\;')
const unescape = value => value.replace(/\\([nN,;\\])/g,(_,c) => c.toLowerCase()==='n' ? '\n' : c)
const stamp = ms => new Date(ms).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z/,'Z')
const keyDate = date => date.replaceAll('-','')
const dateKey = key => key.slice(0,4)+'-'+key.slice(4,6)+'-'+key.slice(6,8)
export function exportIcs(events) {
  return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Fluyr+//Agenda//PT-BR','CALSCALE:GREGORIAN',...events.filter(x=>x.kind==='event' && x.date).flatMap(x => {
    const zone = x.zone || 'UTC'
    const allDay = x.allDay || !x.time
    return ['BEGIN:VEVENT','UID:'+(x.icsUid || x.id+'@fluyr.local'),'DTSTAMP:'+stamp(Date.now()),allDay ? 'DTSTART;VALUE=DATE:'+keyDate(x.date) : 'DTSTART:'+stamp(dateAt(x.date,x.time,zone)),x.end && !allDay ? 'DTEND:'+stamp(dateAt(x.date,x.end,zone)) : '', 'SUMMARY:'+escape(x.title),x.description ? 'DESCRIPTION:'+escape(x.description) : '',x.location ? 'LOCATION:'+escape(x.location) : '',safeUrl(x.link) ? 'URL:'+safeUrl(x.link) : '',x.rrule || x.recurrence ? 'RRULE:'+(x.rrule || ('FREQ='+x.recurrence.toUpperCase()+';INTERVAL='+(x.interval || 1)+(x.until ? ';UNTIL='+keyDate(x.until)+'T235959Z' : ''))) : '', x.exceptions?.length ? 'EXDATE'+(allDay ? ';VALUE=DATE:' : ':')+x.exceptions.map(d=>allDay ? keyDate(d) : stamp(dateAt(d,x.time,zone))).join(',') : '', 'END:VEVENT'].filter(Boolean)
  }),'END:VCALENDAR'].join('\r\n')+'\r\n'
}
export function importIcs(text,zone) {
  return [...text.replace(/\r?\n[ \t]/g,'').matchAll(/^BEGIN:VEVENT\r?\n([\s\S]*?)^END:VEVENT/gm)].slice(0,2000).flatMap(([,entry]) => {
    const fields = new Map(entry.split(/\r?\n/).map(line => {
      const colon = line.indexOf(':')
      const [key,...params] = line.slice(0,colon).split(';')
      return [key,[line.slice(colon+1),params]]
    }))
    const [start,params] = fields.get('DTSTART') || []
    if (!/^\d{8}(T\d{6}Z?)?$/.test(start || '')) return []
    const read = name => unescape(fields.get(name)?.[0] || '')
    let timezone = start.endsWith('Z') ? 'UTC' : params.find(x=>x.startsWith('TZID='))?.slice(5) || zone
    try { new Intl.DateTimeFormat('pt-BR',{timeZone:timezone}) } catch { timezone = zone }
    const time = value => value.length>8 ? value.slice(9,11)+':'+value.slice(11,13) : ''
    const end = time(read('DTEND'))
    const rrule = read('RRULE')
    return [{kind:'event',title:(read('SUMMARY') || 'Compromisso importado').slice(0,180),description:read('DESCRIPTION').slice(0,18000),location:read('LOCATION'),link:safeUrl(read('URL')) || '',date:dateKey(start),time:time(start),end:end>time(start) ? end : '',allDay:start.length===8,zone:timezone,icsUid:read('UID'),rrule:/^FREQ=(DAILY|WEEKLY|MONTHLY|YEARLY)(;[A-Z]+=[A-Z0-9,+-]+)*$/.test(rrule) ? rrule : '',exceptions:read('EXDATE').split(',').filter(d=>/^\d{8}/.test(d)).map(dateKey),status:read('STATUS')==='CANCELLED' ? 'cancelled' : 'pending'}]
  })
}
export function download(name,contents,type) {
  const url = URL.createObjectURL(new Blob([contents],{type}))
  const link = document.createElement('a')
  link.href=url; link.download=name; link.click()
  setTimeout(() => URL.revokeObjectURL(url),10000)
}
