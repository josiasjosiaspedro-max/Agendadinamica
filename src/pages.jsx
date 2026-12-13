import { useEffect, useMemo, useState } from 'react'
import { ArrowUpRight, CalendarDays, ChevronLeft, ChevronRight, Clock3, Download, Filter, FolderKanban, LayoutGrid, List, ListChecks, Plus, Search, TrendingUp, Upload, Wallet } from 'lucide-react'
import { addDays, addMonths, occurrences, selectedWeekdays, eventRange, formatDay, kinds, moduleForKind, money, monthCells, priorities, progress, statuses, upperFirst, weekStart } from './domain.js'
import { CalendarMini, Empty, IconButton, kindIcons, PageHeading, PanelTitle, TaskRow, TimelineRow, WeekEvent } from './ui.jsx'
import { download, exportIcs, importIcs } from './ics.js'

export function CalendarPage({ date,setDate,today,items,settings,create,open,save,move,notify }) {
  const [view,setView] = useState('Mensal')
  const [category,setCategory] = useState('')
  const [priority,setPriority] = useState('')
  const [status,setStatus] = useState('')
  const [query,setQuery] = useState('')
  const [filters,setFilters] = useState(false)
  const [problem,setProblem] = useState('')
  const first = settings.firstDay
  const categories = items.filter(x=>x.kind==='category')
  const calendar = items.filter(x => (['event','reminder'].includes(x.kind) || (settings.modules.finance!==false && settings.financeCalendar && ['pay','receive'].includes(x.kind))) && (status ? x.status===status : x.status!=='cancelled') && (!x.category || !categories.some(c => c.id===x.category && c.visible===false)) && (!category || x.category===category) && (!priority || x.priority===priority) && (!query || (x.title+' '+(x.description || '')).toLocaleLowerCase('pt-BR').includes(query.toLocaleLowerCase('pt-BR'))))
  const cells = monthCells(date,first)
  const week = Array.from({length:7},(_,i)=>addDays(weekStart(date,first),i))
  const from = view==='Anual' ? date.slice(0,4)+'-01-01' : view==='Mensal' ? cells[0] : view==='Semanal' ? week[0] : date
  const to = view==='Anual' ? date.slice(0,4)+'-12-31' : view==='Mensal' ? cells.at(-1) : view==='Semanal' ? week.at(-1) : view==='Lista' ? addDays(date,90) : date
  const events = eventRange(calendar,from,to)
  const days = new Map()
  for (const item of events) {
    if (!days.has(item.date)) days.set(item.date,[])
    days.get(item.date).push(item)
  }
  const marks = new Set(days.keys())
  const rangeTitle = view==='Anual' ? date.slice(0,4) : view==='Diária' ? upperFirst(formatDay(date,{ weekday:'long',day:'numeric',month:'long' })) : upperFirst(formatDay(date,{month:'long',year:'numeric'}))
  const cat = item => categories.find(x => x.id===item.category)
  const advance = dir => setDate(view==='Anual' ? addMonths(date,dir*12) : ['Lista','Mensal'].includes(view) ? addMonths(date,dir) : addDays(date,dir*(view==='Semanal' ? 7 : 1)))
  function drop(e,day) {
    e.preventDefault()
    try { const { id,occurrence } = JSON.parse(e.dataTransfer.getData('text/plain')); const item = items.find(x => x.id===id); if (item) move(item,day,occurrence) } catch { /* Ignore other drags. */ }
  }
  async function loadIcs(e) {
    try {
      const file = e.currentTarget.files[0]
      if (!file) return
      if (file.size>1500000) throw new Error('Selecione um arquivo ICS de até 1,5 MB.')
      const results = importIcs(await file.text(),settings.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone)
      if (!results.length) throw new Error('Nenhum compromisso ICS válido encontrado.')
      const seen = new Set(items.map(x=>x.icsUid || x.id+'@fluyr.local'))
      let count = 0
      for (const item of results) if (!item.icsUid || !seen.has(item.icsUid)) { await save(item); seen.add(item.icsUid); count++ }
      setProblem('')
      notify(count ? `${count} compromisso(s) importado(s)` : 'Os compromissos já estavam na agenda.')
    } catch (err) { setProblem(err.message) }
  }
  return <>
    <PageHeading title="Agenda" subtitle="Seus compromissos, períodos e agendas em um só lugar." action={() => create('event',date)} label="Novo compromisso"/>
    <section className="panel calendar-panel">
      <div className="calendar-toolbar"><div><IconButton icon={ChevronLeft} label="Período anterior" onClick={()=>advance(-1)}/><button className="button subtle" onClick={()=>setDate(today)}>Hoje</button><IconButton icon={ChevronRight} label="Próximo período" onClick={()=>advance(1)}/><h2>{rangeTitle}</h2></div><div><IconButton icon={Filter} label="Filtros da agenda" aria-expanded={filters} onClick={()=>setFilters(!filters)}/><select aria-label="Visualização da agenda" value={view} onChange={e=>setView(e.target.value)}>{['Diária','Semanal','Mensal','Anual','Lista'].map(x=><option key={x}>{x}</option>)}</select></div></div>
      {filters && <div className="calendar-filters"><input placeholder="Pesquisar na agenda" aria-label="Pesquisar na agenda" value={query} onChange={e=>setQuery(e.target.value)}/><select aria-label="Agenda" value={category} onChange={e=>setCategory(e.target.value)}><option value="">Todas as agendas</option>{categories.map(x=><option key={x.id} value={x.id}>{x.title}</option>)}</select><select aria-label="Prioridade" value={priority} onChange={e=>setPriority(e.target.value)}><option value="">Qualquer prioridade</option>{Object.entries(priorities).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select><select aria-label="Situação" value={status} onChange={e=>setStatus(e.target.value)}><option value="">Qualquer situação</option>{Object.entries(statuses).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></div>}
      {view==='Mensal' && <div className="large-calendar">{cells.slice(0,7).map(d=><strong key={'d'+d} className="weekday">{formatDay(d,{weekday:'short'}).replace('.','')}</strong>)}{cells.map(day => <div className={'date-cell '+(day.slice(0,7)!==date.slice(0,7) ? 'outside' : '')} key={day} onDragOver={e=>e.preventDefault()} onDrop={e=>drop(e,day)}><button className={day===date ? 'chosen' : ''} aria-label={'Novo compromisso em '+formatDay(day)} onClick={()=>{ setDate(day); create('event',day) }}>{Number(day.slice(-2))}</button>{(days.get(day) || []).slice(0,3).map(x=><WeekEvent key={x.id+x.date} item={x} category={cat(x)} open={open}/>)}{days.get(day)?.length>3 && <button className="overflow-day" onClick={()=>{setDate(day);setView('Diária')}}>+{days.get(day).length-3}</button>}</div>)}</div>}
      {view==='Semanal' && <div className="week-calendar">{week.map(day => <div key={day} onDragOver={e=>e.preventDefault()} onDrop={e=>drop(e,day)}><button className="week-date" onClick={()=>{setDate(day);setView('Diária')}}>{formatDay(day,{weekday:'short'})} <strong>{Number(day.slice(-2))}</strong></button>{(days.get(day) || []).map(x=><WeekEvent key={x.id+x.date} item={x} category={cat(x)} open={open}/>)}<IconButton icon={Plus} label={'Adicionar em '+formatDay(day)} onClick={()=>create('event',day,'09:00')}/></div>)}</div>}
      {view==='Anual' && <div className="year-calendar">{Array.from({length:12},(_,i)=>date.slice(0,4)+'-'+String(i+1).padStart(2,'0')+'-01').map(selected=><CalendarMini key={selected} selected={selected} setDate={d=>{setDate(d);setView('Mensal')}} today={today} marks={marks} firstDay={first} header={false}/>)}</div>}
      {view==='Diária' && <div className="daily-calendar">{(days.get(date) || []).filter(x=>x.allDay||!x.time).map(x=><TimelineRow key={x.id+x.date} item={x} open={open} category={cat(x)}/>)}{Array.from({length:24},(_,i)=>String(i).padStart(2,'0')).map(hour=><div className="day-slot" key={hour}><button className="text-button" onClick={()=>create('event',date,hour+':00')} aria-label={'Criar às '+hour+' horas'}>{hour}:00</button><div>{(days.get(date)||[]).filter(x=>!x.allDay && x.time?.startsWith(hour)).map(x=><WeekEvent key={x.id+x.date} item={x} category={cat(x)} open={open}/>)}</div></div>)}</div>}
      {view==='Lista' && (events.length ? <div className="calendar-list">{[...days].map(([day,rows])=><div key={day}><h3>{upperFirst(formatDay(day,{weekday:'long',day:'numeric',month:'long'}))}</h3>{rows.map(x=><TimelineRow key={x.id+x.date} item={x} open={open} category={cat(x)}/>)}</div>)}</div> : <Empty title="Nenhum compromisso no período" action={()=>create('event',date)} label="Criar compromisso"/>)}
      <div className="panel-footer"><label className="button file-label"><Upload size={16}/> Importar ICS<input type="file" accept=".ics,text/calendar" onChange={loadIcs}/></label><button className="button" onClick={()=>download('fluyr-agenda.ics',exportIcs(calendar.filter(x=>!x.appointment)),'text/calendar')}><Download size={16}/> Exportar ICS</button></div>
      {problem && <p className="error" role="alert">{problem}</p>}
    </section>
    <section className="panel category-panel"><PanelTitle icon={CalendarDays} title="Minhas agendas" action={()=>create('category')} label="Nova agenda"/><div className="chips">{categories.length ? categories.map(x=><button key={x.id} className="chip" onClick={()=>open(x)}><span className="color-dot" style={{background:x.color || '#7161e9'}}/>{x.title}{x.visible===false ? ' · oculta' : ''}</button>) : <span className="muted-text">Crie agendas para organizar seus compromissos por contexto.</span>}</div></section>
  </>
}
const taskFilters = ['Todas','Hoje','Amanhã','Próximos 7 dias','Atrasadas','Concluídas','Sem prazo']
export function TasksPage({ items,today,open,create,toggle,save,initialFilter }) {
  const [filter,setFilter] = useState(initialFilter || 'Todas')
  const [category,setCategory] = useState('')
  const [project,setProject] = useState('')
  const [sort,setSort] = useState('date')
  const tasks = items.filter(x=>x.kind==='task' && (!category || category===x.category) && (!project || project===x.project))
  const next = addDays(today,1)
  const range = eventRange(tasks,today,addDays(today,7))
  const list = ({ Hoje:range.filter(x=>x.date===today),Amanhã:range.filter(x=>x.date===next),'Próximos 7 dias':range,Atrasadas:tasks.filter(x=>x.date && x.date<today && !x.recurrence && !x.rrule && !['done','archived','cancelled'].includes(x.status)),Concluídas:tasks.filter(x=>x.status==='done' || x.checks?.length),'Sem prazo':tasks.filter(x=>!x.date) }[filter] || tasks).slice()
  list.sort((a,b)=>sort==='priority' ? ['urgente','alta','normal','baixa'].indexOf(a.priority)-['urgente','alta','normal','baixa'].indexOf(b.priority) : sort==='manual' ? (a.order || 0)-(b.order || 0) : (a.date || 'z').localeCompare(b.date || 'z'))
  async function drag(e,current) {
    e.preventDefault()
    const id = e.dataTransfer.getData('text/plain')
    const index = list.findIndex(x=>x.id===id)
    const target = list.findIndex(x=>x.id===current)
    if (sort!=='manual' || index<0 || target<0 || index===target) return
    const next = [...list]
    next.splice(target,0,next.splice(index,1)[0])
    for (const [i,x] of next.entries()) if (x.order!==i && x.permission!=='view') await save({...x,order:i})
  }
  return <><PageHeading title="Tarefas" subtitle="Organize suas prioridades e acompanhe o que foi feito." action={()=>create('task')} label="Nova tarefa"/>
    <section className="panel"><div className="list-tools"><div className="chips">{taskFilters.map(x=><button className={'chip '+(x===filter ? 'selected' : '')} key={x} aria-pressed={x===filter} onClick={()=>setFilter(x)}>{x}</button>)}</div><div className="calendar-filters"><select aria-label="Filtrar por agenda" value={category} onChange={e=>setCategory(e.target.value)}><option value="">Todas as agendas</option>{items.filter(x=>x.kind==='category').map(x=><option value={x.id} key={x.id}>{x.title}</option>)}</select><select aria-label="Filtrar por projeto" value={project} onChange={e=>setProject(e.target.value)}><option value="">Todos os projetos</option>{items.filter(x=>x.kind==='project').map(x=><option value={x.id} key={x.id}>{x.title}</option>)}</select><select aria-label="Ordenação" value={sort} onChange={e=>setSort(e.target.value)}><option value="date">Por prazo</option><option value="priority">Por prioridade</option><option value="manual">Manual</option></select></div></div>
    {list.length ? <div className="task-list">{list.map(x=><div key={x.id+x.date} draggable={sort==='manual' && x.permission!=='view'} onDragStart={e=>e.dataTransfer.setData('text/plain',x.id)} onDragOver={e=>e.preventDefault()} onDrop={e=>void drag(e,x.id)}><TaskRow item={{...x,status:x.checks?.includes(x.date) ? 'done' : x.status}} open={open} toggle={toggle} today={today}/>{x.subtasks?.length>0 && <div className="task-progress"><progress max="100" value={progress(x,items)}/><small>{progress(x,items)}%</small></div>}</div>)}</div> : <Empty icon={ListChecks} title="Nenhuma tarefa nesta lista" action={()=>create('task')} label="Adicionar tarefa"/>}</section></>
}
const modules = {
  notes:['Anotações','Anote ideias, informações e listas.','note'],projects:['Projetos','Acompanhe etapas e mantenha as tarefas relacionadas no mesmo lugar.','project'],
  goals:['Metas','Defina objetivos e acompanhe sua evolução.','goal'],habits:['Hábitos','Registre suas rotinas com um toque.','habit'],
  finance:['Finanças','Acompanhe o que entra, o que sai e os próximos vencimentos.','pay'],wishes:['Lista de desejos','Guarde ideias e planos futuros.','wish'],
}
export function ModulePage({ view,items,today,create,open,save,toggle }) {
  const [period,setPeriod] = useState(today.slice(0,7))
  const [query,setQuery] = useState('')
  const [filter,setFilter] = useState('')
  const [board,setBoard] = useState(false)
  const [title,subtitle,kind] = modules[view]
  const list = items.filter(x=>view==='finance' ? ['pay','receive'].includes(x.kind) : x.kind===kind)
  const notesFolders = [...new Set(list.map(x=>x.folder).filter(Boolean))]
  let entries = list.filter(x=>(!query || [x.title,x.description,x.tags].join(' ').toLowerCase().includes(query.toLowerCase())) && (!filter || (view==='notes' ? x.folder===filter : filter==='overdue' ? x.until && x.until<today && !['done','archived'].includes(x.status) : x.status===filter)))
  if (view==='notes') entries.sort((a,b)=>Number(Boolean(b.pinned))-Number(Boolean(a.pinned)) || b.updatedAt-a.updatedAt)
  if (view==='finance') entries = eventRange(entries,period+'-01',addDays(addMonths(period+'-01',1),-1))
  const totals = kind => entries.filter(x=>x.kind===kind).reduce((total,x)=>total+Number(x.amount || 0),0)
  const stages = { pending:'A fazer',active:'Em andamento',review:'Em revisão',done:'Concluído' }
  const Icon = kindIcons[kind]
  const card = x => <div className="module-card" key={x.id+(x.occurrence || '')} draggable={board && x.permission!=='view'} onDragStart={e=>e.dataTransfer.setData('text/plain',x.id)}>
    <button className="module-open" onClick={()=>open(x)}><span className="module-icon" style={{ '--item-color':x.color || '#7161e9' }}><Icon size={19}/></span><span><strong>{x.title}</strong><small>{x.pinned ? 'Fixada · ' : ''}{x.folder ? x.folder+' · ' : ''}{x.date ? formatDay(x.date) : statuses[x.status] || kinds[x.kind]}</small></span><ArrowUpRight size={16}/></button>
    {x.description && <p>{x.description}</p>}
    {['goal','project'].includes(x.kind) && <div className="progress-info"><progress max="100" value={progress(x,items)}/><strong>{progress(x,items)}%</strong></div>}
    {x.kind==='habit' && <div className="habit-section"><div className="habit-days">{Array.from({length:7},(_,i)=>addDays(today,i-6)).map(day=><button key={day} className={x.checks?.includes(day) ? 'checked' : ''} aria-label={'Registrar '+formatDay(day)} aria-pressed={Boolean(x.checks?.includes(day))} disabled={x.permission==='view' || Boolean(selectedWeekdays(x) && !occurrences(x,day,day).length && !x.checks?.includes(day))} onClick={()=>toggle({...x,date:day,occurrence:day})}>{formatDay(day,{weekday:'short'}).slice(0,1)}</button>)}</div><small>{x.checks?.filter(d=>d>=addDays(today,-6) && d<=today).length || 0} registros nos últimos 7 dias</small></div>}
    {view==='finance' && <div className="finance-line"><strong>{money(x.amount)}</strong><button className="button" onClick={()=>toggle(x)} disabled={x.permission==='view'}>{x.status==='done' || x.checks?.includes(x.date) ? 'Reabrir' : x.kind==='pay' ? 'Marcar como paga' : 'Marcar como recebida'}</button></div>}
  </div>
  return <><PageHeading title={title} subtitle={subtitle} action={()=>create(kind)} label={view==='finance' ? 'Conta a pagar' : 'Adicionar'}>{view==='finance' && <button className="button" onClick={()=>create('receive')}><Plus size={16}/> Conta a receber</button>}</PageHeading>
    {view==='finance' && <div className="finance-summary">{[['A pagar',totals('pay')],['A receber',totals('receive')],['Em atraso',entries.filter(x=>x.date<today && x.status!=='done' && !x.checks?.includes(x.date)).length]].map(([label,n],i)=><div className="panel" key={label}><span>{label}</span><strong>{i===2 ? n : money(n)}</strong></div>)}</div>}
    <div className="view-tools"><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Buscar por título ou conteúdo" aria-label="Filtrar itens"/>{view==='notes' && <select aria-label="Pasta" value={filter} onChange={e=>setFilter(e.target.value)}><option value="">Todas as pastas</option>{notesFolders.map(x=><option key={x}>{x}</option>)}</select>}{view==='projects' && <><select aria-label="Situação do projeto" value={filter} onChange={e=>setFilter(e.target.value)}><option value="">Todos os projetos</option><option value="active">Ativos</option><option value="overdue">Atrasados</option><option value="done">Concluídos</option><option value="archived">Arquivados</option></select><button className="button" onClick={()=>setBoard(!board)}>{board ? <List size={16}/> : <LayoutGrid size={16}/>} {board ? 'Lista' : 'Kanban'}</button></>}{view==='finance' && <input type="month" aria-label="Mês do resumo financeiro" value={period} onChange={e=>e.target.value && setPeriod(e.target.value)}/>}</div>
    {entries.length ? board ? <div className="kanban">{Object.entries(stages).map(([key,label])=><section key={key} className="panel" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault(); const item=entries.find(x=>x.id===e.dataTransfer.getData('text/plain')); if(item && item.permission!=='view') void save({...item,status:key})}}><PanelTitle title={label}/>{entries.filter(x=>x.status===key).map(card)}</section>)}</div> : <div className="module-grid">{entries.map(card)}</div> : <section className="panel"><Empty icon={Icon} title="Nenhum item por aqui" action={()=>create(kind)} label="Adicionar"/></section>}
  </>
}
export function SearchPanel({ items,settings,open }) {
  const [query,setQuery]=useState('')
  const [kind,setKind]=useState('')
  const [date,setDate]=useState('')
  const [status,setStatus]=useState('')
  const [category,setCategory]=useState('')
  const candidates=items.filter(x=>x.kind!=='settings' && settings.modules[moduleForKind[x.kind]]!==false && (!kind || x.kind===kind) && (!date || x.date===date) && (!status || x.status===status) && (!category || x.category===category) && [x.title,x.description,x.location,x.tags].join(' ').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().includes(query.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase()))
  return <div className="search-panel"><label className="search-field"><Search size={18}/><input autoFocus aria-label="Pesquisa global" placeholder="Título, conteúdo, local ou etiqueta" value={query} onChange={e=>setQuery(e.target.value)}/></label><div className="form-grid"><select aria-label="Tipo de item" value={kind} onChange={e=>setKind(e.target.value)}><option value="">Todos os tipos</option>{Object.entries(kinds).filter(([k])=>settings.modules[moduleForKind[k]]!==false).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select><input aria-label="Data do item" type="date" value={date} onChange={e=>setDate(e.target.value)}/><select aria-label="Situação do item" value={status} onChange={e=>setStatus(e.target.value)}><option value="">Qualquer situação</option>{Object.entries(statuses).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select><select aria-label="Agenda do item" value={category} onChange={e=>setCategory(e.target.value)}><option value="">Todas as agendas</option>{items.filter(x=>x.kind==='category').map(x=><option value={x.id} key={x.id}>{x.title}</option>)}</select></div>
    {candidates.length ? <div className="compact-list search-results">{candidates.slice(0,50).map(x=>{const Icon=kindIcons[x.kind] || CalendarDays;return <button key={x.id} onClick={()=>open(x)}><Icon size={18}/><span><strong>{x.title}</strong><small>{kinds[x.kind]}{x.date ? ' · '+formatDay(x.date) : ''}</small></span><ChevronRight size={16}/></button>})}</div> : <Empty icon={Search} title="Nenhum resultado"/>}</div>
}
export function Reports({ items,today }) {
  const [range,setRange]=useState('Semana')
  const from = ({Dia:today,Semana:weekStart(today),Mês:today.slice(0,7)+'-01',Ano:today.slice(0,4)+'-01-01'})[range]
  const until = ({Dia:today,Semana:addDays(from,6),Mês:addDays(addMonths(from,1),-1),Ano:today.slice(0,4)+'-12-31'})[range]
  const data=eventRange(items,from,until)
  const tasks=data.filter(x=>x.kind==='task')
  const events=data.filter(x=>x.kind==='event')
  const names=['Tarefas concluídas','Tarefas pendentes','Tarefas atrasadas','Compromissos realizados']
  const complete=x=>x.status==='done' || x.checks?.includes(x.date)
  const values=[tasks.filter(complete).length,tasks.filter(x=>!complete(x) && x.status!=='cancelled').length,tasks.filter(x=>!complete(x) && x.date<today && x.status!=='cancelled').length,events.filter(complete).length]
  const categories=items.filter(x=>x.kind==='category')
  const mins = value => Number(value.slice(0,2))*60+Number(value.slice(3))
  const categoryTimes = [...categories,{id:'',title:'Sem agenda'}].map(cat=>[cat.title,events.filter(x=>(x.category || '')===cat.id && x.time && x.end).reduce((sum,x)=>sum+mins(x.end)-mins(x.time),0)])
  const summary=[...names.map((name,i)=>[name,values[i]]),...categoryTimes.map(([name,value])=>['Tempo (min) '+name,value])]
  return <><PageHeading title="Relatórios" subtitle={formatDay(from)+' a '+formatDay(until)}><select aria-label="Período do relatório" value={range} onChange={e=>setRange(e.target.value)}>{['Dia','Semana','Mês','Ano'].map(x=><option key={x}>{x}</option>)}</select><button className="button" onClick={()=>download('fluyr-relatorio.csv','\ufeffIndicador,Valor\r\n'+summary.map(([name,value])=>'"'+name.replaceAll('"','""')+'",'+value).join('\r\n'),'text/csv')}><Download size={16}/> CSV</button><button className="button" onClick={()=>window.print()}>Imprimir / PDF</button></PageHeading><section className="panel report"><PanelTitle title="Atividades no período" icon={TrendingUp}/>{names.map((name,i)=><div className="report-row" key={name}><span>{name}</span><progress max={Math.max(1,...values)} value={values[i]}/><strong>{values[i]}</strong></div>)}</section>
  <section className="panel report"><PanelTitle title="Tempo reservado por agenda" icon={Clock3}/>{categoryTimes.map(([name,value])=><div className="report-row" key={name}><span>{name}</span><progress max={Math.max(1,...categoryTimes.map(row=>row[1]))} value={value}/><strong>{value} min</strong></div>)}</section>
  <section className="panel report"><PanelTitle title="Metas, projetos e hábitos"/>{items.filter(x=>['goal','project','habit'].includes(x.kind)).map(x=>{ const value=x.kind==='habit' ? Math.round(100*(x.checks || []).filter(d=>d>=from && d<=until).length/Math.max(1,eventRange([x],from,until).length)) : progress(x,items); return <div className="report-row" key={x.id}><span>{x.title}</span><progress value={Math.min(100,value)} max="100"/><strong>{value}%</strong></div>})}</section></>
}
