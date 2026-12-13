import { ArrowRight, ArrowUpRight, Bell, CalendarDays, Check, ChevronRight, CircleCheck, Clock3, ListChecks, Plus, Settings2, Sparkles, Target, Wallet, Zap } from 'lucide-react'
import { CalendarMini, DayStrip, Empty, IconButton, PanelTitle, TaskRow, TimelineRow } from './ui.jsx'
import { addDays, eventRange, formatDay, money, monthCells, progress, upperFirst } from './domain.js'

export default function Dashboard({ items,settings,user,today,date,setDate,go,open,create,toggle }) {
  const visible = kind => settings.modules[kind] !== false
  const categories = items.filter(x => x.kind==='category' && x.visible!==false)
  const agendas = items.filter(x => ['event','reminder'].includes(x.kind) && x.status!=='cancelled' && (!x.category || !items.some(y => y.id===x.category && y.visible===false)))
  const agenda = eventRange(agendas,date,date)
  const tasks = items.filter(x => x.kind==='task')
  const dayTasks = eventRange(tasks,date,date)
  const overdue = tasks.filter(x => x.date && x.date < today && x.status!=='done' && x.status!=='archived' && !x.recurrence && !x.rrule)
  const pending = dayTasks.filter(x => x.status!=='done' && !(x.checks || []).includes(date))
  const done = dayTasks.length-pending.length
  const week = eventRange(agendas,today,addDays(today,14)).filter(x => x.status!=='done' && (x.date>today || !x.time || x.time>=new Date().toTimeString().slice(0,5)))
  const flags = new Set(eventRange(agendas,monthCells(date,settings.firstDay)[0],monthCells(date,settings.firstDay).at(-1)).map(item => item.date))
  const next = week[0]
  const bills = eventRange(items.filter(x => ['pay','receive'].includes(x.kind) && x.status!=='done'),today,addDays(today,7))
  const habits = eventRange(items.filter(x => x.kind==='habit'),today,today)
  const reminders = agenda.filter(x => x.kind==='reminder')
  const goals = items.filter(x => x.kind==='goal' && !['done','archived'].includes(x.status)).slice(0,3)
  const dayTitle = upperFirst(formatDay(date,{ weekday:'long',day:'numeric',month:'long' }))
  const name = (user?.name || settings.name || '').split(' ')[0]
  const hidden = key => settings.homeHidden.includes(key)
  const schedule = <section className="panel timeline-card" key="agenda">
    <PanelTitle icon={CalendarDays} title={date===today ? 'Agenda de hoje' : 'Agenda do dia'} action={() => go('calendar')} label="Ver agenda"/>
    {agenda.length > 0 ? <div className="timeline-list">{agenda.map(x => <TimelineRow key={x.id+x.date} item={x} open={open} category={categories.find(c => c.id===x.category)}/>)}</div>
      : <div className="schedule-empty"><div className="time-rail" aria-hidden="true"><span>08:00</span><span>09:00</span><span>10:00</span></div><Empty icon={CalendarDays} title="Sua agenda está livre" action={() => create('event',date)} label="Adicionar compromisso">Reserve um horário para o que importa.</Empty></div>}
  </section>
  const taskPanel = <section className="panel" key="tarefas"><PanelTitle icon={ListChecks} title={date===today ? 'Tarefas de hoje' : 'Tarefas do dia'} action={() => go('tasks')} label="Ver tarefas"/>
    {dayTasks.length ? <div className="task-list">{dayTasks.slice(0,6).map(item => <TaskRow key={item.id+item.date} item={item} open={open} toggle={toggle} today={today}/>)}</div> : <Empty icon={ListChecks} title="Nenhuma tarefa para este dia" action={() => create('task',date)} label="Adicionar tarefa"/>}
  </section>
  return <div className="dashboard">
    <div className="dashboard-heading">
      <div><div className="date-kicker"><span/> {upperFirst(formatDay(today,{weekday:'long',day:'numeric',month:'long'}))}</div><h1>Meu dia</h1><p>Organize seu tempo. Simplifique sua vida.</p></div>
      <button className="button subtle personalize" onClick={() => go('settings')}><Settings2 size={16}/> Personalizar</button>
    </div>
    <section className="hero">
      <div className="hero-copy"><div className="hero-label"><Sparkles size={14}/> SEU PLANEJAMENTO DIÁRIO</div><h2>Olá{name ? ', '+name : ''}! <span>✦</span></h2><p>{next ? `Próximo compromisso: ${next.title}.` : 'O seu tempo, no seu ritmo.'}</p><button onClick={next ? () => open(next) : () => create('event',today)}>{next ? 'Ver compromisso' : 'Planejar meu dia'} <ArrowUpRight size={16}/></button></div>
      <div className="hero-art" aria-hidden="true"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="orbit orbit-three"/><i className="orbit-dot dot-one"/><i className="orbit-dot dot-two"/><i className="orbit-dot dot-three"/><span className="hero-spark">✧</span><span className="hero-spark small">✦</span><div className="clock-face"><span className="clock-north"/><span className="clock-east"/><span className="clock-south"/><span className="clock-west"/><div className="clock-hour"/><div className="clock-minute"/><b/></div><div className="clock-note"><Check size={20}/></div></div>
    </section>
    <div className="metrics">
      {[
        [CalendarDays,'Compromissos',agenda.filter(x => x.kind==='event').length,'lavender',() => go('calendar')],
        [ListChecks,'Tarefas pendentes',pending.length,'blue',() => go('tasks')],
        [CircleCheck,'Concluídas',done,'mint',() => go('tasks')],
        [Clock3,'Atrasadas',overdue.length,'peach',() => go('tasks','Atrasadas')],
      ].map(([Icon,label,value,color,action]) => <button className="metric" onClick={action} key={label}><span className={'metric-icon '+color}><Icon size={20}/></span><span><strong>{value}</strong><small>{label}</small></span><ArrowUpRight size={14} className="metric-arrow"/></button>)}
    </div>
    <div className="dashboard-grid">
      <div className="dashboard-central">
        <section className="panel week-overview"><div className="panel-title"><div><CalendarDays size={18}/><h2>{dayTitle}</h2></div><div className="week-buttons"><button className="text-button" onClick={() => setDate(today)}>Hoje</button><button className="icon-button" aria-label="Semana anterior" onClick={() => setDate(addDays(date,-7))}><ChevronRight className="reverse" size={17}/></button><button className="icon-button" aria-label="Próxima semana" onClick={() => setDate(addDays(date,7))}><ChevronRight size={17}/></button></div></div><DayStrip date={date} today={today} setDate={setDate} firstDay={settings.firstDay}/></section>
        {settings.homeOrder.filter(key => !hidden(key)).map(key => key==='agenda' ? schedule : taskPanel)}
        {!hidden('tarefas') && overdue.length>0 && <section className="panel"><PanelTitle icon={Clock3} title="Tarefas atrasadas" action={() => go('tasks','Atrasadas')} label="Ver todas"/><div className="task-list">{overdue.slice(0,4).map(item => <TaskRow key={item.id} item={item} open={open} toggle={toggle} today={today}/>)}</div></section>}
      </div>
      <div className="dashboard-rail">
        {!hidden('calendario') && <section className="panel mini-card"><CalendarMini today={today} selected={date} setDate={setDate} marks={flags} firstDay={settings.firstDay}/></section>}
        {!hidden('progresso') && <section className="panel progress-card"><PanelTitle icon={Target} title="Progresso do dia"/><div className="progress-info"><span>Tarefas concluídas</span><strong>{done} de {dayTasks.length}</strong></div><progress max={Math.max(dayTasks.length,1)} value={done}/></section>}
        {!hidden('proximos') && <section className="panel"><PanelTitle icon={Clock3} title="Próximos compromissos" action={() => go('calendar')} label="Ver todos"/>{week.length ? <div className="compact-list">{week.slice(0,3).map(x => <button key={x.id+x.date} onClick={() => open(x)}><div className="compact-date">{x.date.slice(-2)}<small>{formatDay(x.date,{month:'short'}).slice(0,3)}</small></div><span><strong>{x.title}</strong><small>{x.time || 'Dia inteiro'}</small></span><ChevronRight size={15}/></button>)}</div> : <Empty icon={Clock3} title="Sem compromissos próximos"/>}</section>}
        {!!reminders.length && !hidden('agenda') && <section className="panel"><PanelTitle icon={Bell} title="Lembretes"/><div className="compact-list">{reminders.map(x => <button key={x.id} onClick={() => open(x)}><strong>{x.title}</strong><span>{x.time}</span></button>)}</div></section>}
        {visible('finance') && !!bills.length && !hidden('finance') && <section className="panel"><PanelTitle icon={Wallet} title="Próximos vencimentos"/><div className="compact-list">{bills.slice(0,4).map(x => <button key={x.id+x.date} onClick={() => open(x)}><span><strong>{x.title}</strong><small>{formatDay(x.date)}</small></span><span>{money(x.amount)}</span></button>)}</div></section>}
        {visible('goals') && !!goals.length && !hidden('goals') && <section className="panel"><PanelTitle icon={Target} title="Metas em andamento" action={()=>go('goals')} label="Ver metas"/><div className="compact-list">{goals.map(x=><button key={x.id} onClick={()=>open(x)}><strong>{x.title}</strong><span>{progress(x,items)}%</span></button>)}</div></section>}
        {visible('habits') && !!habits.length && !hidden('habits') && <section className="panel"><PanelTitle icon={Zap} title="Hábitos de hoje"/><div className="task-list">{habits.map(x => <TaskRow key={x.id} item={{...x,status:x.checks?.includes(today) ? 'done' : 'pending'}} open={open} toggle={toggle} today={today}/>)}</div></section>}
      </div>
    </div>
  </div>
}
