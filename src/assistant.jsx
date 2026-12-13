import { useState } from 'react'
import { pt } from 'chrono-node'
import { CalendarDays, Mic, Sparkles } from 'lucide-react'
import { addDays, addMonths, dayDate, eventRange, formatDay, kinds, weekStart } from './domain.js'
import { Empty, IconButton, PageHeading, PanelTitle } from './ui.jsx'

const samples = ['Agende uma reunião na terça-feira às 15h.','Quais tarefas estão atrasadas?','Encontre um horário livre de duas horas nesta semana.']
const hm = n => String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')
function understand(input,items,today) {
  const normalized=input.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu,'')
  const weekdays=['domingo','segunda','terca','quarta','quinta','sexta','sabado']
  const weekday=weekdays.findIndex(day=>new RegExp('\\b'+day+'\\b').test(normalized))
  const weekdayDelta=weekday<0 ? null : (weekday-dayDate(today).getUTCDay()+7)%7
  const statedDay=/\bdia\s+(\d{1,2})\b/.exec(normalized)
  const weekdayDate=weekdayDelta===null ? null : addDays(today,weekdayDelta)
  const statedDate=statedDay && Number(statedDay[1])<=31 && Number(statedDay[1])>0
    ? addDays(Number(statedDay[1])<Number(today.slice(-2)) ? addMonths(today.slice(0,7)+'-01',1) : today.slice(0,7)+'-01',Number(statedDay[1])-1)
    : null
  const explicitTime=/\b(?:as\s*)?([01]?\d|2[0-3])(?:h([0-5]\d)?|:([0-5]\d))\b/.exec(normalized)
    || /\bas\s+([01]?\d|2[0-3])\b/.exec(normalized)
  const overdue=items.filter(x=>x.kind==='task' && x.date && x.date<today && !x.recurrence && !['done','cancelled','archived'].includes(x.status))
  if (/contas|vencimentos/.test(normalized) && /quais|mostre|proxim|venciment/.test(normalized)) {
    return { title:'Próximos vencimentos',items:eventRange(items.filter(x=>['pay','receive'].includes(x.kind) && x.status!=='done'),today,addDays(today,7)) }
  }
  if (/avise.me|me avise/.test(normalized) && /consulta/.test(normalized) && !/agende|marque|crie/.test(normalized)) {
    const [item]=eventRange(items.filter(x=>x.kind==='event' && /consulta/i.test(x.title)),today,addDays(today,30))
    return item ? { title:'Revisar lembrete da consulta',edit:{...item,reminders:[...new Set([...(item.reminders || [1440,180,60]),1440])]} } : { title:'Consultas nos próximos 30 dias',items:[] }
  }
  if (/atrasad/.test(normalized) && !/^(crie|agende|marque)/.test(normalized)) {
    if (/organize|reagende|planeje/.test(normalized)) {
      const ranked=overdue.slice().sort((a,b)=>['urgente','alta','normal','baixa'].indexOf(a.priority)-['urgente','alta','normal','baixa'].indexOf(b.priority))
      return { title:'Sugestões para reagendar',suggestions:ranked.slice(0,15).map((item,i)=>({...item,date:addDays(today,Math.floor(i/3))})) }
    }
    return { title:'Tarefas atrasadas',items:overdue }
  }
  if (/horario livre|horas livres|bloco de tempo|planeje|organize minhas tarefas/.test(normalized)) {
    const duration=Math.min(480,(/(\d+)\s*hora/.exec(normalized)?.[1] || (/duas horas/.test(normalized) ? 2 : 1))*60)
    const startDate=weekdayDate || today
    const endDate=weekdayDate || addDays(startDate,6)
    const busy=eventRange(items.filter(x=>x.kind==='event' && !['done','cancelled'].includes(x.status)),startDate,endDate)
    const slots=[]
    const toM=t=>Number(t.slice(0,2))*60+Number(t.slice(3))
    for(let day=startDate;day<=endDate && slots.length<5;day=addDays(day,1)) {
      const entries=busy.filter(x=>x.date===day)
      if (entries.some(x=>x.allDay)) continue
      const now=new Date()
      const start=day===today ? Math.max(540,Math.ceil((now.getHours()*60+now.getMinutes())/30)*30) : 540
      for(let minute=start; minute+duration<=1080 && slots.length<5; minute+=Math.max(duration,30))
        if(!entries.some(x=>x.time && toM(x.time)<minute+duration && toM(x.end || x.time)>minute)) slots.push({ date:day,time:hm(minute),end:hm(minute+duration) })
    }
    return { title:'Sugestões de horários livres',slots }
  }
  if (/^(mostre|quais|resuma|resumo|como esta)/.test(normalized)) {
    const next=/proxima semana/.test(normalized)
    const start=next ? addDays(weekStart(today),7) : weekdayDate || today
    const end=/semana/.test(normalized) ? addDays(start,6) : start
    const types=/compromissos/.test(normalized) ? ['event'] : /tarefas/.test(normalized) ? ['task'] : ['event','task','reminder']
    return { title:'Programação de '+formatDay(start),items:eventRange(items.filter(x=>types.includes(x.kind) && x.status!=='cancelled'),start,end) }
  }
  const kind=/\btarefa\b/.test(normalized) ? 'task' : /lembre|lembrete/.test(normalized) && !/agende|marque|compromisso/.test(normalized) ? 'reminder' : 'event'
  const endMonth=/final do mes|fim do mes/.test(normalized)
  const result=pt.parse(input,new Date(today+'T12:00:00'),{forwardDate:true})[0]
  const parsed=result?.start.date()
  const parsedDate=parsed ? `${parsed.getFullYear()}-${String(parsed.getMonth()+1).padStart(2,'0')}-${String(parsed.getDate()).padStart(2,'0')}` : null
  const date=endMonth ? addDays(addMonths(today.slice(0,7)+'-01',1),-1) : statedDate || weekdayDate || (/amanha/.test(normalized) ? addDays(today,1) : parsedDate || today)
  const time=explicitTime ? hm(Number(explicitTime[1])*60+Number(explicitTime[2] || explicitTime[3] || 0)) : parsed && result.start.isCertain('hour') ? hm(parsed.getHours()*60+parsed.getMinutes()) : ''
  const title=input.replace(/^(?:crie\s+(?:uma?\s+)?(?:tarefa|compromisso)\s*(?:para\s+)?|me lembre de\s+|(?:agende|marque)\s+)/i,'').split(/\s+(?:amanhã|hoje|na terça|na segunda|na quarta|na quinta|na sexta|no sábado|no domingo|até|dia\s+\d+|para (?:segunda|terça|quarta|quinta|sexta|sábado|domingo)|às|e me avise)(?=\s|\.|$)/i)[0].replace(/[.?!]+$/,'').trim()
  const category=items.find(x=>x.kind==='category' && normalized.includes(x.title.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu,'')))
  return { title:'Revisar antes de salvar',draft:{ kind,title:title || input,date,time,category:category?.id,reminders:/um dia antes|24 horas antes/.test(normalized) ? [1440] : undefined } }
}
export default function Assistant({ items,today,open,create,voice=false }) {
  const [input,setInput]=useState('')
  const [result,setResult]=useState(null)
  const [message,setMessage]=useState('')
  const Recognition=window.SpeechRecognition || window.webkitSpeechRecognition
  function startVoice() {
    if (!Recognition) {setMessage('Este navegador não oferece reconhecimento de voz. Digite seu comando.');return}
    const recognition=new Recognition()
    recognition.lang='pt-BR'
    recognition.onresult=e=>{const text=e.results[0][0].transcript;setInput(text);setResult(understand(text,items,today));setMessage('')}
    recognition.onerror=()=>setMessage('O ditado não pôde ser concluído. Confira a permissão do microfone ou digite o comando.')
    setMessage('Ouvindo…')
    recognition.start()
  }
  return <><PageHeading title="Assistente" subtitle="Planeje sua rotina com comandos em português."/>
    <section className="panel settings-card assistant-panel"><PanelTitle icon={Sparkles} title="Como posso ajudar?"/>
      <form className="assistant-form" onSubmit={e=>{e.preventDefault(); if(input.trim()) setResult(understand(input.trim(),items,today))}}><label>Seu comando<textarea autoFocus={voice} placeholder="Digite um pedido sobre sua agenda ou tarefas" value={input} maxLength={500} onChange={e=>setInput(e.target.value)} rows={3} required/></label><div className="inline wrap"><button className="new-primary"><Sparkles size={17}/> Interpretar</button><IconButton icon={Mic} label="Ditar comando" onClick={startVoice}/></div></form>
      {message && <p role="status">{message}</p>}<div className="chips">{samples.map(x=><button className="chip" key={x} onClick={()=>{setInput(x);setResult(understand(x,items,today))}}>{x}</button>)}</div>
    </section>
    {result && <section className="panel settings-card"><PanelTitle icon={CalendarDays} title={result.title}/>
      {result.draft && <div className="assistant-result"><strong>{result.draft.title}</strong><p>{kinds[result.draft.kind]} · {formatDay(result.draft.date)} {result.draft.time}</p><button className="button" onClick={()=>create(result.draft)}>Revisar e salvar</button></div>}
      {result.edit && <div className="assistant-result"><strong>{result.edit.title}</strong><p>{formatDay(result.edit.date)} · Avisar 24 horas antes</p><button className="button" onClick={()=>open(result.edit)}>Revisar lembretes</button></div>}
      {result.suggestions && (result.suggestions.length ? <div className="compact-list">{result.suggestions.map(x=><button key={x.id} onClick={()=>open(x)}><strong>{x.title}</strong><span>{formatDay(x.date)}</span></button>)}</div> : <Empty title="Nenhuma tarefa atrasada"/>)}
      {result.items && (result.items.length ? <div className="compact-list">{result.items.map(x=><button key={x.id+x.date} onClick={()=>open(x)}><strong>{x.title}</strong><span>{formatDay(x.date)} {x.time}</span></button>)}</div> : <Empty title="Nenhum item encontrado"/>)}
      {result.slots && (result.slots.length ? <div className="compact-list">{result.slots.map(x=><button key={x.date+x.time} onClick={()=>create({kind:'event',title:'Bloco de tempo',...x})}><strong>{formatDay(x.date)}</strong><span>{x.time}–{x.end}</span></button>)}</div> : <Empty title="Sem horários disponíveis nos próximos sete dias"/>)}
    </section>}
  </>
}
