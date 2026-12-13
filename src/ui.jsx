import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowUpRight, Bell, Calendar, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, CircleCheck, Clock3, CloudCheck, Ellipsis, FolderKanban, Heart, House, ListChecks, MapPin, NotebookPen, Plus, Search, Settings2, Sparkles, Target, TrendingUp, Wallet, X, Zap, History, ShieldCheck } from 'lucide-react'
import { addDays, addMonths, formatDay, monthCells, upperFirst, weekStart } from './domain.js'

export const navigation = [
  ['home','Meu dia',House],['calendar','Agenda',CalendarDays],['tasks','Tarefas',ListChecks],['notes','Anotações',NotebookPen],
  ['projects','Projetos',FolderKanban],['goals','Metas',Target],['habits','Hábitos',Zap],
  ['finance','Atendimentos',CalendarDays],['wishes','Lista de desejos',Heart],['history','Histórico',History],['reports','Relatórios',TrendingUp],
  ['assistant','Assistente',Sparkles],['notifications','Notificações',Bell],['settings','Configurações',Settings2],['admin','Administração',ShieldCheck],
]
export const optional = ['notes','projects','goals','habits','finance','wishes','reports','assistant']
export const kindIcons = { event:CalendarDays, task:ListChecks, reminder:Bell, note:NotebookPen, project:FolderKanban, goal:Target, habit:Zap, pay:Wallet, receive:Wallet, category:Calendar, wish:Heart }
export function IconButton({ label,icon:Icon,onClick,className='',...props }) {
  return <button type="button" className={'icon-button '+className} aria-label={label} title={label} onClick={onClick} {...props}><Icon size={18}/></button>
}
export function Logo() { return <div className="logo"><img src="/brand.svg" width="38" height="38" alt=""/> <span>Fluyr<span>+</span><small>AGENDA INTELIGENTE</small></span></div> }
export function Empty({ icon:Icon=CalendarDays,title,children,action,label }) {
  return <div className="empty"><span className="empty-icon"><Icon size={21}/></span><strong>{title}</strong>{children && <p>{children}</p>}{action && <button className="text-button" onClick={action}><Plus size={16}/>{label}</button>}</div>
}
export function Modal({ title,children,close,wide=false,side=false }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    const media = matchMedia('(min-width: 1220px)')
    const before = document.body.style.overflow
    const position = () => {
      dialog.close()
      if (side && media.matches) dialog.show()
      else dialog.showModal()
      document.body.style.overflow = side && media.matches ? before : 'hidden'
    }
    position()
    media.addEventListener('change',position)
    return () => { media.removeEventListener('change',position);document.body.style.overflow = before }
  },[])
  return createPortal(<dialog ref={ref} className={'dialog '+(wide ? 'wide ' : '')+(side ? 'side-editor' : '')} aria-labelledby="dialog-title" onCancel={e => { e.preventDefault(); close() }} onClick={e => { if (e.target === ref.current) close() }}>
    <div className="dialog-inner"><header className="dialog-head"><h2 id="dialog-title">{title}</h2><IconButton label="Fechar" icon={X} onClick={close}/></header>{children}</div>
  </dialog>,document.body)
}
export function CalendarMini({ selected,setDate,today,marks,firstDay=1,header=true }) {
  const [month,setMonth] = useState(selected)
  useEffect(() => { setMonth(selected) },[selected])
  const cells = monthCells(month,firstDay)
  return <div className="mini">
    {header && <div className="panel-title"><div><CalendarDays size={18}/><h2>Calendário</h2></div><button className="text-button" onClick={() => { setMonth(today); setDate(today) }}>Hoje</button></div>}
    <div className="mini-month"><IconButton icon={ChevronLeft} label="Mês anterior" onClick={() => setMonth(addMonths(month,-1))}/><strong>{formatDay(month,{month:'long',year:'numeric'}).replace(' de ',' ')}</strong><IconButton icon={ChevronRight} label="Próximo mês" onClick={() => setMonth(addMonths(month,1))}/></div>
    <div className="mini-grid">
      {cells.slice(0,7).map(date => <span className="weekday" key={'week'+date}>{formatDay(date,{weekday:'short'}).slice(0,3)}</span>)}
      {cells.map(date => <button key={date} onClick={() => setDate(date)} title={formatDay(date)} aria-label={formatDay(date)} aria-pressed={selected===date} className={[date.slice(0,7)!==month.slice(0,7) ? 'muted' : '',date===today ? 'is-today' : '',date===selected ? 'is-selected' : ''].join(' ')}>{+date.slice(-2)}{marks?.has(date) && <i/>}</button>)}
    </div>
  </div>
}
export function DayStrip({ date,today,setDate,firstDay }) {
  return <div className="daystrip">
    {Array.from({ length:7 },(_,i) => addDays(weekStart(date,firstDay),i)).map(day => <button key={day} className={(day===date ? 'selected' : '')+(day===today ? ' today' : '')} onClick={() => setDate(day)} aria-label={formatDay(day)} aria-pressed={day===date}><span>{formatDay(day,{weekday:'short'}).replace('.','')}</span><strong>{Number(day.slice(-2))}</strong></button>)}
  </div>
}
export function Sidebar({ view,go,user,status,settings,newItem,openAccount,collapsed,collapse }) {
  const primary = navigation.slice(0,3)
  const organization = navigation.slice(3,11).filter(([key]) => settings.modules[key] !== false)
  const tools = navigation.slice(11).filter(([key]) => (key !== 'admin' || user?.role === 'admin') && settings.modules[key] !== false)
  return <aside className={'sidebar '+(collapsed ? 'collapsed' : '')}>
    <div className="sidebar-brand"><button className="brand-link" onClick={() => go('home')} aria-label="Fluyr+, Meu dia"><Logo/></button><IconButton icon={ChevronLeft} label={collapsed ? 'Expandir menu' : 'Recolher menu'} onClick={collapse} className={collapsed ? 'reopen' : 'collapse-menu'}/></div>
    <button className="new-primary side-new" onClick={newItem} title="Novo item" aria-label="Novo item"><Plus size={20}/><span>Novo item</span><kbd>N</kbd></button>
    <nav className="desktop-nav" aria-label="Menu principal">
      {[[null,primary],['ORGANIZAÇÃO',organization],['PREFERÊNCIAS',tools]].map(([heading,list]) => list.length>0 && <div className="nav-group" key={heading || 'main'}>{heading && <p>{heading}</p>}{list.map(([key,label,Icon]) => <button title={label} key={key} className={view===key ? 'active' : ''} onClick={() => go(key)} aria-current={view===key ? 'page' : undefined}><Icon size={18}/><span>{label}</span>{view===key && <i/>}</button>)}</div>)}
    </nav>
    <button className="profile" onClick={openAccount} title={user?.name || 'Minha conta'} aria-label={user?.name || 'Minha conta'}>
      <span className="avatar">{user?.name ? user.name.split(' ').slice(0,2).map(x => x[0]).join('').toUpperCase() : 'F+'}</span>
      <span><strong>{user?.name || settings.name || 'Minha conta'}</strong><small>{status}</small></span><Ellipsis size={17}/>
    </button>
  </aside>
}
export function Header({ view,settings,openSearch,go,newItem,openAccount,unread,date }) {
  return <header className="topbar">
    <div className="crumb"><span className="header-brand"><Logo/></span><span className="crumb-root">Espaço pessoal</span><ChevronRight size={14}/><strong>{navigation.find(x => x[0]===view)?.[1] || 'Mais'}</strong></div>
    <div className="header-actions">
      <button className="search-button" onClick={openSearch} aria-label="Pesquisar"><Search size={17}/><span>Pesquisar qualquer coisa...</span><kbd>Ctrl K</kbd></button>
      <IconButton icon={Bell} label={unread ? `Notificações (${unread} não lidas)` : 'Notificações'} onClick={() => go('notifications')} className={unread ? 'notice-dot' : ''}/>
      <span className="header-separator"/>
      <button className="top-date" onClick={() => go('calendar')}><CalendarDays size={15}/>{formatDay(date,{day:'numeric',month:'short'})}</button>
      <button className="avatar header-avatar" aria-label="Minha conta" onClick={openAccount}>{settings.name ? settings.name[0].toUpperCase() : 'F+'}</button>
      <button className="new-primary header-new" onClick={newItem}><Plus size={18}/> Criar</button>
    </div>
  </header>
}
export function MobileNav({ view,go,newItem }) {
  return <nav className="mobile-nav" aria-label="Navegação móvel">
    {[['home','Início',House],['calendar','Agenda',CalendarDays],['new','Adicionar',Plus],['tasks','Tarefas',ListChecks],['more','Mais',Ellipsis]].map(([key,label,Icon]) => <button key={key} className={(view===key ? 'active ' : '') + (key==='new' ? 'mobile-new' :'')} onClick={key==='new' ? newItem : () => go(key)} aria-current={view===key ? 'page' : undefined}><span><Icon size={key==='new' ? 23 : 20}/></span>{label}</button>)}
  </nav>
}
export function TimelineRow({ item,open,category }) {
  const Icon = kindIcons[item.kind] || Calendar
  return <div className="timeline-row">
    <div className="timeline-time">{item.allDay ? 'Dia todo' : item.time || 'Dia todo'}{item.end && !item.allDay && <small>{item.end}</small>}</div>
    <button className="timeline-item" onClick={() => open(item)} style={{ '--item-color':item.color || category?.color || '#7161e9' }}>
      <span className="timeline-icon"><Icon size={17}/></span><span><strong>{item.title}</strong><small>{category?.title || (item.appointment ? 'Atendimento' : item.kind==='reminder' ? 'Lembrete' : 'Compromisso')}{item.location ? ' · '+item.location : ''}</small></span><ChevronRight size={16}/>
    </button>
  </div>
}
export function TaskRow({ item,open,toggle,today }) {
  const done = item.status==='done' || Boolean(item.checks?.includes(item.occurrence || item.date || today))
  return <div className={'task-row '+(done ? 'done' : '')}>
    <button className="task-check" aria-label={done ? 'Reabrir '+item.title : 'Concluir '+item.title} aria-pressed={done} onClick={() => toggle(item)} disabled={item.permission==='view'}>{done && <Check size={14}/>}</button>
    <button className="task-name" onClick={() => open(item)}><strong>{item.title}</strong>{item.date && <small>{item.date===today ? 'Hoje' : formatDay(item.date,{day:'numeric',month:'short'})}</small>}</button>
    {['alta','urgente'].includes(item.priority) && <span className="priority">{item.priority==='alta' ? 'Alta' : 'Urgente'}</span>}
  </div>
}
export function WeekEvent({ item,open,category,draggable=true }) {
  return <button onClick={() => open(item)} draggable={draggable && item.permission!=='view'} onDragStart={e => e.dataTransfer.setData('text/plain',JSON.stringify({id:item.id,occurrence:item.occurrence}))} className="week-event" style={{ '--item-color':item.color || category?.color || '#7161e9' }}><strong>{item.time && !item.allDay ? item.time+' ' : ''}{item.title}</strong></button>
}
export function PanelTitle({ icon:Icon,title,action,label }) {
  return <div className="panel-title"><div>{Icon && <Icon size={18}/>}<h2>{title}</h2></div>{action && <button className="text-button" onClick={action}>{label}<ChevronRight size={15}/></button>}</div>
}
export function PageHeading({ title,subtitle,action,label='Adicionar',children }) {
  return <header className="page-heading"><div><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div><div>{children}{action && <button className="new-primary" onClick={action}><Plus size={18}/>{label}</button>}</div></header>
}
export const uiIcons = {ArrowUpRight,Bell,Calendar,CalendarDays,Check,ChevronDown,ChevronLeft,ChevronRight,CircleCheck,Clock3,CloudCheck,Ellipsis,FolderKanban,Heart,House,ListChecks,MapPin,NotebookPen,Plus,Search,Settings2,Sparkles,Target,TrendingUp,Wallet,X,Zap}
