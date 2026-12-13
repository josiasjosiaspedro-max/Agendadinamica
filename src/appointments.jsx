import { useMemo, useState } from 'react'
import { CalendarDays, Check, Upload } from 'lucide-react'
import { appointmentSlots, appointmentConflicts, importPatientNames } from './appointments.js'
import { eventRange, formatDay, systemZone } from './domain.js'
import { Empty, PageHeading, PanelTitle, TimelineRow } from './ui.jsx'
import { ModulePage } from './pages.jsx'

export default function AppointmentsPage(props) {
  const {items,date,setDate,today,settings,saveBatch,open,toggle,notify}=props
  const [names,setNames]=useState('')
  const [start,setStart]=useState('08:00')
  const [duration,setDuration]=useState('30')
  const [busy,setBusy]=useState(false)
  const [problem,setProblem]=useState('')
  const [legacy,setLegacy]=useState(false)
  const preview=useMemo(()=>{
    try {
      const slots=appointmentSlots(names,start,Number(duration),date)
      return {slots, clashes:appointmentConflicts(slots,items)}
    } catch(err) { return {slots:[],clashes:[],error:err.message} }
  },[names,start,duration,date,items])
  const scheduled=eventRange(items.filter(x=>x.appointment===true && x.kind==='event' && x.status!=='cancelled'),date,date)
  const hasFinance=items.some(x=>['pay','receive'].includes(x.kind))
  async function importFile(e) {
    const file=e.target.files?.[0]
    e.target.value=''
    if (!file) return
    setProblem('')
    try {
      if (!/\.(txt|csv)$/i.test(file.name) || file.size>200000) throw new Error('Escolha um TXT ou CSV de até 200 KB.')
      const text=importPatientNames(await file.text(),/\.csv$/i.test(file.name))
      if (!text) throw new Error('O arquivo não contém nomes.')
      setNames(text)
    } catch(err) {setProblem(err.message)}
  }
  async function schedule(e) {
    e.preventDefault()
    if (busy || preview.error || preview.clashes.length || !preview.slots.length) return
    setBusy(true);setProblem('')
    try {
      await saveBatch(preview.slots.map(slot=>({...slot,zone:settings.timezone || systemZone(),category:'',reminders:settings.reminderOffsets})))
      setNames('')
      notify(preview.slots.length+' atendimento(s) adicionado(s) à agenda.')
    } catch(err) {setProblem(err.message)}
    finally {setBusy(false)}
  }
  if (legacy) return <><button className="button" onClick={()=>setLegacy(false)}>Voltar a Atendimentos</button><ModulePage {...props} view="finance"/></>
  return <>
    <PageHeading title="Atendimentos" subtitle="Organize sua lista de pessoas e agende sessões em sequência.">{hasFinance && <button className="button" onClick={()=>setLegacy(true)}>Registros financeiros anteriores</button>}</PageHeading>
    <section className="panel appointments-panel">
      <PanelTitle icon={CalendarDays} title="Agendar atendimentos"/>
      <form className="stack" onSubmit={schedule}>
        <div className="form-grid appointment-fields"><label>Data<input type="date" required value={date} onChange={e=>e.target.value && setDate(e.target.value)} disabled={busy}/></label><label>Horário de início<input type="time" required value={start} onChange={e=>setStart(e.target.value)} disabled={busy}/></label><label>Tempo de sessão (minutos)<input type="number" min="1" max="720" step="1" required value={duration} onChange={e=>setDuration(e.target.value)} disabled={busy}/></label></div>
        <label>Lista de pessoas<textarea rows="7" value={names} onChange={e=>setNames(e.target.value)} placeholder={'Uma pessoa por linha\nPessoa 1\nPessoa 2\nPessoa 3'} disabled={busy} maxLength={20000}/></label>
        <label className="button file-label appointment-import"><Upload size={16}/> Importar lista (.txt ou .csv)<input type="file" accept=".txt,.csv,text/plain,text/csv" onChange={importFile} disabled={busy}/></label>
        <small>Use apenas o nome ou identificador necessário, sem informações clínicas. Os dados ficam vinculados à sua conta.</small>
        {(problem || preview.error) && <p className="error" role="alert">{problem || preview.error}</p>}
        {!!preview.clashes.length && <p className="error" role="alert">Há compromissos nos horários {preview.clashes.join(', ')}. Ajuste o início ou a duração antes de agendar.</p>}
        {!!preview.slots.length && <div className="appointment-preview"><strong>{preview.slots.length} atendimento(s) · {preview.slots[0].time} – {preview.slots.at(-1).end}</strong><div className="appointment-list">{preview.slots.map((slot,i)=><div className="appointment-line" key={i}><span>{slot.time} – {slot.end}</span><strong>{slot.title}</strong></div>)}</div></div>}
        <button className="new-primary" disabled={busy || !!preview.error || !!preview.clashes.length || !preview.slots.length}>{busy?'Agendando…':'Agendar todos'}</button>
      </form>
    </section>
    <section className="panel">
      <PanelTitle icon={CalendarDays} title={'Atendimentos · '+formatDay(date)}/>
      {scheduled.length ? <div className="timeline-list">{scheduled.map(item=><div className="appointment-scheduled" key={item.id+item.date}><TimelineRow item={item} open={open}/><button className="button" aria-label={item.status==='done'?'Reabrir '+item.title:'Concluir '+item.title} aria-pressed={item.status==='done'} disabled={item.permission==='view'} onClick={()=>toggle(item)}>{item.status==='done'?<><Check size={15}/> Concluído</>:'Concluir'}</button></div>)}</div>:<Empty title="Nenhum atendimento nesta data"/>}
    </section>
  </>
}
