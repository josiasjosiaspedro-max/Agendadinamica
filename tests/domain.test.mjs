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

test('dias úteis e personalizados respeitam data inicial, intervalo, fim e exceções',()=>{
  const base={id:'rotina',kind:'habit',title:'Rotina',date:'2026-12-12',recurrence:'weekly',weekdays:['MO','TU','WE','TH','FR'],until:'2026-12-21',exceptions:['2026-12-16']}
  assert.deepEqual(occurrences(base,'2026-12-12','2026-12-22').map(x=>x.date),['2026-12-14','2026-12-15','2026-12-17','2026-12-18','2026-12-21'])
  assert.deepEqual(occurrences({...base,date:'2026-12-14',weekdays:['MO','WE','FR'],interval:2,until:'2026-12-31',exceptions:[]},'2026-12-14','2026-12-31').map(x=>x.date),['2026-12-14','2026-12-16','2026-12-18','2026-12-28','2026-12-30'])
  assert.deepEqual(occurrences({...base,weekdays:['SA','SU'],exceptions:[]},'2026-12-12','2026-12-21').map(x=>x.date),['2026-12-12','2026-12-13','2026-12-19','2026-12-20'])
  assert.deepEqual(occurrences({...base,weekdays:undefined,exceptions:[]},'2026-12-12','2026-12-21').map(x=>x.date),['2026-12-12','2026-12-19'])
})
test('recorrência selecionada preserva avisos antecipados mesmo no fim de semana',()=>{
  const item={id:'rotina',kind:'event',title:'Rotina',date:'2026-12-14',recurrence:'weekly',weekdays:['MO','TU','WE','TH','FR'],until:'2026-12-15',time:'09:00',zone:'America/Recife',reminders:[1440,180,60,0]}
  const jobs=reminderJobs(item,{},Date.parse('2026-12-12T00:00:00Z'))
  assert.equal(jobs.length,8)
  assert.equal(jobs.find(x=>x.occurrence==='2026-12-14' && x.id.endsWith(':1440')).due,Date.parse('2026-12-13T12:00:00Z'))
  assert.ok(jobs.every(x=>['2026-12-14','2026-12-15'].includes(x.occurrence)))
  assert.match(exportIcs([item]),/RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,TU,WE,TH,FR/)
})

test('agenda atendimento em lote, mantém ordem e calcula intervalos sem sobreposição',async()=>{
  const {appointmentSlots,appointmentConflicts,importPatientNames}=await import('../src/appointments.js')
  const names=importPatientNames('\uFEFFNome\r\n"Ana Teste"\r\nBruno Teste\r\n',true)
  const slots=appointmentSlots(names,'08:00',30,'2026-12-14')
  assert.deepEqual(slots.map(x=>[x.title,x.time,x.end]),[['Ana Teste','08:00','08:30'],['Bruno Teste','08:30','09:00']])
  assert.ok(slots.every(x=>x.kind==='event' && x.appointment))
  assert.deepEqual(appointmentConflicts(slots,[{id:'outro',title:'Reunião',kind:'event',date:'2026-12-14',time:'08:15',end:'08:30'}]),['08:00'])
  assert.throws(()=>appointmentSlots(names,'23:30',30,'2026-12-14'),/meia-noite/)
  assert.throws(()=>appointmentSlots(names,'08:00',0,'2026-12-14'),/duração/)
  assert.throws(()=>importPatientNames('Nome;CPF\nAna;123',true),/única coluna/)
  assert.equal(reminderJobs({...slots[0],id:'teste',zone:'UTC',reminders:[0]}, {},Date.parse('2026-12-14T07:00:00Z'))[0].payload.body,'Abra o Fluyr+ para ver seu lembrete.')
})
