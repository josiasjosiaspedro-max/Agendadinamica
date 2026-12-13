import test from 'node:test'
import assert from 'node:assert/strict'
import { addDays, addMonths, conflicts, dateAt, eventRange, monthCells, occurrences, progress } from '../src/domain.js'
import { exportIcs, importIcs } from '../src/ics.js'
import { reminderJobs, validSubscription } from '../server/notifications.mjs'

test('calendário, recorrência e exceções',()=>{
  const item={title:'Consulta',date:'2026-12-01',recurrence:'weekly',exceptions:['2026-12-08'],until:'2026-12-21'}
  assert.deepEqual(occurrences(item,'2026-12-01','2026-12-31').map(x=>x.date),['2026-12-01','2026-12-15'])
  assert.equal(monthCells('2026-12-01',1).length,42)
  assert.equal(addMonths('2024-01-31',1),'2024-02-29')
  assert.equal(addDays('2026-12-31',1),'2027-01-01')
})
test('conflitos ignoram horários adjacentes e compromissos cancelados',()=>{
  const item={id:'1',kind:'event',title:'Consulta',date:'2026-12-17',time:'12:00',end:'13:00'}
  const event={...item,id:'2',time:'12:30',end:'14:00'}
  assert.equal(conflicts(item,[event]).length,1)
  assert.equal(conflicts(item,[{...event,time:'13:00'},{...event,status:'cancelled'}]).length,0)
  assert.equal(progress({kind:'task',subtasks:[{done:true},{done:false}]},[]),50)
})
test('antecedências de 24h, 3h e 1h, horário de dia inteiro, antecedência curta e fuso',()=>{
  const now=Date.parse('2026-12-15T00:00:00Z')
  const item={id:'consulta',kind:'event',title:'Consulta',date:'2026-12-18',time:'14:00',zone:'America/Sao_Paulo'}
  assert.deepEqual(reminderJobs(item,{},now).map(x=>new Date(x.due).toISOString()),['2026-12-17T17:00:00.000Z','2026-12-18T14:00:00.000Z','2026-12-18T16:00:00.000Z'])
  assert.equal(dateAt('2026-12-18','14:00','America/Sao_Paulo'),Date.parse('2026-12-18T17:00:00Z'))
  assert.equal(reminderJobs(item,{},Date.parse('2026-12-18T15:00:00Z')).length,1)
  assert.equal(reminderJobs({...item,time:'',reminders:[0]},{allDayTime:'09:00'},now)[0].due,Date.parse('2026-12-18T12:00:00Z'))
  assert.equal(reminderJobs({...item,deleted:true},{},now).length,0)
  assert.equal(reminderJobs({...item,status:'done'},{},now).length,0)
})
test('ICS preserva resumo, descrição e recorrência recorrente e exporta horário UTC',()=>{
  const file=exportIcs([{id:'abc',kind:'event',title:'Consulta; João',description:'Linha 1\nLinha 2',date:'2026-12-18',time:'14:00',end:'15:00',zone:'America/Sao_Paulo',recurrence:'weekly'}])
  const [item]=importIcs(file,'America/Sao_Paulo')
  assert.equal(item.title,'Consulta; João')
  assert.equal(item.description,'Linha 1\nLinha 2')
  assert.equal(item.time,'17:00')
  assert.equal(eventRange([item],'2026-12-18','2027-01-01').length,3)
})
test('lista de provedores Web Push bloqueia destinos arbitrários',()=>{
  const keys={p256dh:'x'.repeat(87),auth:'a'.repeat(22)}
  assert.equal(validSubscription({endpoint:'https://fcm.googleapis.com/send/a',keys}),true)
  assert.equal(validSubscription({endpoint:'https://fcm.googleapis.com.localhost/a',keys}),false)
  assert.equal(validSubscription({endpoint:'http://127.0.0.1/a',keys}),false)
})

test('Google Agenda converte horários e eventos recorrentes com fuso',async()=>{
  const { packGoogleEvent,unpackGoogleEvent } = await import('../server/google-calendar.mjs')
  const payload=packGoogleEvent({title:'Consulta',date:'2026-12-18',time:'14:00',end:'15:00',zone:'America/Sao_Paulo',recurrence:'weekly'})
  assert.equal(payload.start.dateTime,'2026-12-18T17:00:00.000Z')
  assert.equal(payload.recurrence[0],'RRULE:FREQ=WEEKLY;INTERVAL=1')
  const roundtrip=unpackGoogleEvent({...payload,id:'example'})
  assert.equal(roundtrip.time,'14:00')
  assert.equal(roundtrip.end,'15:00')
})
