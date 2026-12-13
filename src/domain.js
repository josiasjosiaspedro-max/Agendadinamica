import * as recurrenceLibrary from 'rrule'

const { RRule, rrulestr } = Reflect.get(recurrenceLibrary, 'RRule') ? recurrenceLibrary : Reflect.get(recurrenceLibrary, 'default')
export const DEFAULT_REMINDERS = [1440, 180, 60]
export const NEW_SETTINGS = { theme: 'system', modules: {}, reminderOffsets: DEFAULT_REMINDERS, allDayTime: '09:00', timezone: '', firstDay: 1, font: 'normal', privatePush: false, homeHidden: [], homeOrder: ['agenda', 'tarefas'] }
export const kinds = {
  event: 'Compromisso', task: 'Tarefa', reminder: 'Lembrete', note: 'Anotação', project: 'Projeto', goal: 'Meta', habit: 'Hábito', pay: 'Conta a pagar', receive: 'Conta a receber', category: 'Agenda', wish: 'Desejo',
}
export const moduleForKind = { note:'notes', project:'projects', goal:'goals', habit:'habits', pay:'finance', receive:'finance', wish:'wishes' }
export const priorities = { baixa:'Baixa', normal:'Normal', alta:'Alta', urgente:'Urgente' }
export const statuses = { pending:'Pendente', active:'Em andamento', review:'Em revisão', done:'Concluído', cancelled:'Cancelado', archived:'Arquivado' }
export const money = (value) => Number(value || 0).toLocaleString('pt-BR', { style:'currency', currency:'BRL' })
export const systemZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone
export function today(zone = systemZone(), at = Date.now()) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: zone, year:'numeric', month:'2-digit', day:'2-digit' }).format(at)
}
export function dayDate(date) { return new Date(date + 'T12:00:00Z') }
export function addDays(date, amount) {
  const day = dayDate(date)
  day.setUTCDate(day.getUTCDate() + amount)
  return day.toISOString().slice(0, 10)
}
export function addMonths(date, amount) {
  const day = dayDate(date)
  const oldDay = day.getUTCDate()
  day.setUTCDate(1)
  day.setUTCMonth(day.getUTCMonth() + amount)
  const last = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + 1, 0)).getUTCDate()
  day.setUTCDate(Math.min(oldDay, last))
  return day.toISOString().slice(0, 10)
}
export function formatDay(date, format = { day:'2-digit', month:'2-digit', year:'numeric' }) {
  return date ? new Intl.DateTimeFormat('pt-BR', { ...format, timeZone:'UTC' }).format(dayDate(date)) : ''
}
export const upperFirst = (text) => text.charAt(0).toUpperCase() + text.slice(1)
export function weekStart(date, firstDay = 1) {
  return addDays(date, -((dayDate(date).getUTCDay() - firstDay + 7) % 7))
}
export function monthCells(date, firstDay) {
  const start = weekStart(date.slice(0, 7) + '-01', firstDay)
  return Array.from({ length: 42 }, (_, i) => addDays(start, i))
}
export function dateAt(date, time = '09:00', zone = 'UTC') {
  const desired = new Date(date + 'T' + time + ':00Z').valueOf()
  const format = new Intl.DateTimeFormat('sv-SE', { timeZone: zone, year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23' })
  let guess = desired
  for (let i = 0; i < 3; i++) {
    const local = new Date(format.format(guess).replace(' ', 'T') + ':00Z').valueOf()
    if (local === desired) return guess
    guess += desired - local
  }
  return guess
}
export const WEEKDAYS = ['MO','TU','WE','TH','FR','SA','SU']
export const BUSINESS_DAYS = WEEKDAYS.slice(0,5)
export function selectedWeekdays(item) {
  return item.recurrence === 'weekly' && Array.isArray(item.weekdays) && item.weekdays.length && item.weekdays.every(day => WEEKDAYS.includes(day)) ? item.weekdays : null
}
export function recurrenceRule(item) {
  if (item.rrule) return item.rrule
  if (!item.recurrence) return ''
  const days = selectedWeekdays(item)
  return 'FREQ='+item.recurrence.toUpperCase()+';INTERVAL='+(item.interval || 1)+(days ? ';BYDAY='+days.join(',') : '')+(item.until ? ';UNTIL='+item.until.replaceAll('-','')+'T235959Z' : '')
}
const frequencies = { daily:RRule.DAILY, weekly:RRule.WEEKLY, monthly:RRule.MONTHLY, yearly:RRule.YEARLY }
export function occurrences(item, from, to) {
  if (!item.date || item.deleted) return []
  const base = dayDate(item.date)
  if (!item.recurrence && !item.rrule) return item.date >= from && item.date <= to ? [item] : []
  try {
  const rule = item.rrule
    ? rrulestr(item.rrule, { dtstart:base })
    : new RRule({ freq: frequencies[item.recurrence] ?? RRule.WEEKLY, dtstart:base, interval: Number(item.interval || 1), until: item.until ? dayDate(item.until) : undefined, ...(selectedWeekdays(item) ? {byweekday:selectedWeekdays(item).map(day=>RRule[day])} : {}) })
  return rule.between(dayDate(from), dayDate(to), true)
    .map(date => date.toISOString().slice(0, 10))
    .filter(date => !(item.exceptions || []).includes(date))
    .map(date => ({ ...item, date, originalDate:item.date, occurrence:date }))
  } catch { return [] }
}
export function eventRange(items, from, to) {
  return items.flatMap(item => occurrences(item, from, to))
    .sort((a,b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')) || a.title.localeCompare(b.title))
}
export function conflicts(item, records) {
  if (item.kind !== 'event' || item.allDay || !item.time) return []
  return eventRange(records.filter(x => x.kind === 'event' && x.id !== item.id && !['done','cancelled'].includes(x.status)), item.date, item.date)
    .filter(x => !x.allDay && x.time && x.time < (item.end || item.time) && (x.end || x.time) > item.time)
}
export function progress(item, records) {
  if (item.kind === 'project') {
    const tasks = records.filter(x => x.kind === 'task' && x.project === item.id)
    return tasks.length ? Math.round(tasks.filter(x => x.status === 'done').length / tasks.length * 100) : 0
  }
  if (item.kind === 'goal') return Math.min(100, Math.round(100 * (item.current || 0) / (item.target || 1)))
  if (item.kind === 'task' && item.subtasks?.length) return Math.round(100 * item.subtasks.filter(x => x.done).length / item.subtasks.length)
  return item.status === 'done' ? 100 : 0
}
export function safeUrl(value) {
  try {
    const url = new URL(value)
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null
  } catch { return null }
}
export const offsetLabel = n => n === 0 ? 'No horário' : n >= 1440 && n % 1440 === 0 ? `${n / 1440} d antes` : n >= 60 && n % 60 === 0 ? `${n / 60} h antes` : `${n} min antes`
