import { conflicts } from './domain.js'

export function importPatientNames(text, csv=false) {
  const lines=String(text).replace(/^\uFEFF/,'').split(/\r\n|\n|\r/).map(line=>line.trim()).filter(Boolean)
  if (!csv) return lines.join('\n')
  const names=lines.map(line=>{
    if (/^"(?:[^"]|"")*"$/.test(line)) return line.slice(1,-1).replaceAll('""','"').trim()
    if (/[;,"]/.test(line)) throw new Error('Use um CSV com uma única coluna de nomes.')
    return line
  })
  if (/^(nome(s)?|paciente(s)?|nome do paciente|nome completo)$/i.test(names[0] || '')) names.shift()
  return names.filter(Boolean).join('\n')
}
const clock = minutes => String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0')
export function appointmentSlots(text,start,duration,date) {
  const names=importPatientNames(text).split('\n').filter(Boolean)
  if (!names.length) return []
  if (names.length>100) throw new Error('Adicione até 100 pessoas por lista.')
  if (names.some(name=>name.length>180)) throw new Error('Cada nome pode ter até 180 caracteres.')
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(start)) throw new Error('Informe o horário de início.')
  if (!Number.isInteger(duration) || duration<1 || duration>720) throw new Error('Informe uma duração de 1 a 720 minutos.')
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10)!==date) throw new Error('Informe a data dos atendimentos.')
  const [h,m]=start.split(':').map(Number)
  const first=h*60+m
  if (first+names.length*duration>=1440) throw new Error('Os atendimentos precisam terminar antes da meia-noite. Divida a lista em dois dias.')
  return names.map((title,index)=>({kind:'event',appointment:true,title,date,time:clock(first+index*duration),end:clock(first+(index+1)*duration),status:'pending',priority:'normal'}))
}
export function appointmentConflicts(slots,items) {
  return slots.flatMap(slot=>conflicts(slot,items).length ? [slot.time] : [])
}
