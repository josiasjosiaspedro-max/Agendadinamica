import React, { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowRight, Bell, CalendarDays, Check, ChevronRight, Cloud, Mic, Plus, X } from 'lucide-react'
import './styles.css'
import { NEW_SETTINGS, addDays, addMonths, conflicts, dayDate, kinds, moduleForKind, systemZone, today } from './domain.js'
import { api, useWorkspace } from './store.js'
import Dashboard from './dashboard.jsx'
import { Header, IconButton, Modal, MobileNav, PageHeading, Sidebar, kindIcons, navigation } from './ui.jsx'

const CalendarPage=lazy(()=>import('./pages.jsx').then(m=>({default:m.CalendarPage})))
const TasksPage=lazy(()=>import('./pages.jsx').then(m=>({default:m.TasksPage})))
const ModulePage=lazy(()=>import('./pages.jsx').then(m=>({default:m.ModulePage})))
const AppointmentsPage=lazy(()=>import('./appointments.jsx'))
const SearchPanel=lazy(()=>import('./pages.jsx').then(m=>({default:m.SearchPanel})))
const Reports=lazy(()=>import('./pages.jsx').then(m=>({default:m.Reports})))
const RecordEditor=lazy(()=>import('./records.jsx').then(m=>({default:m.RecordEditor})))
const SettingsPage=lazy(()=>import('./settings.jsx').then(m=>({default:m.SettingsPage})))
const AuthDialog=lazy(()=>import('./settings.jsx').then(m=>({default:m.AuthDialog})))
const NotificationsPage=lazy(()=>import('./settings.jsx').then(m=>({default:m.NotificationsPage})))
const HistoryPage=lazy(()=>import('./settings.jsx').then(m=>({default:m.HistoryPage})))
const AdminPage=lazy(()=>import('./settings.jsx').then(m=>({default:m.AdminPage})))
const PrivacyPage=lazy(()=>import('./settings.jsx').then(m=>({default:m.PrivacyPage})))
const Assistant=lazy(()=>import('./assistant.jsx'))
const params = new URLSearchParams(location.search)
const initialView = navigation.some(([key])=>key===params.get('view')) ? params.get('view') : 'home'
const initialToken = ['verify','reset'].find(key=>params.has(key))
const loading = <div role="status" className="loading">Carregando…</div>
let promptEvent
window.addEventListener('beforeinstallprompt',event=>{ event.preventDefault();promptEvent=event;window.dispatchEvent(new Event('fluyrInstall')) })
if ('serviceWorker' in navigator && import.meta.env.PROD) window.addEventListener('load',()=>navigator.serviceWorker.register('/sw.js').catch(console.error))

function App() {
  const workspace=useWorkspace()
  const { session,records,save }=workspace
  const prefs = records.find(x=>x.kind==='settings')
  const settings = { ...NEW_SETTINGS,...prefs,modules:{...NEW_SETTINGS.modules,...prefs?.modules} }
  const zone = settings.timezone || systemZone()
  const [currentDay,setCurrentDay] = useState(()=>today())
  const [date,setDate] = useState(currentDay)
  const [view,setView] = useState(initialView)
  const [taskFilter,setTaskFilter] = useState('')
  const [voice,setVoice] = useState(false)
  const [modal,setModal] = useState(initialToken ? {kind:'auth',mode:initialToken,token:params.get(initialToken)} : null)
  const [toast,setToast] = useState(params.has('authError') ? {text:'Não foi possível entrar com Google.'} : null)
  const [collapsed,setCollapsed] = useState(()=>localStorage.getItem('fluyr-menu')==='closed')
  const [unread,setUnread] = useState(0)
  const [installer,setInstaller] = useState(Boolean(promptEvent))
  const [deepLink,setDeepLink] = useState(params.get('item'))
  const [invite,setInvite] = useState(params.get('invite'))
  const timer=useRef(undefined)
  const localSettingsId=useRef(crypto.randomUUID())
  const items=records.filter(x=>x.kind!=='settings')
  const user=session.user
  const close=()=>setModal(null)
  function notify(text,undo) { clearTimeout(timer.current);setToast({text,undo});timer.current=setTimeout(()=>setToast(null),undo ? 10000 : 4500) }
  function go(next,filter='') {
    setTaskFilter(filter);setView(next);setVoice(false)
    window.scrollTo({ top:0,behavior:'auto' })
  }
  function auth(mode='login') { setModal({kind:'auth',mode}) }
  function create(kind,day,time) {
    const attributes=typeof kind==='object' ? kind : {kind,date:day,time}
    const type=attributes.kind
    const dated=['event','reminder','habit','pay','receive'].includes(type)
    setModal({ kind:'edit',item:{ date:dated ? date : '',status:'pending',priority:'normal',zone,category:settings.defaultCategory || '',...(type==='habit' ? {recurrence:'daily'} : {}),...attributes,...(!attributes.date && dated ? {date} : {}) } })
  }
  function open(item) { if(item)setModal({kind:'edit',item}) }
  const createMenu=()=>setModal({kind:'create'})
  const openAccount=()=>user ? go('settings') : auth()
  useEffect(()=>{
    const handle=()=>setInstaller(Boolean(promptEvent))
    window.addEventListener('fluyrInstall',handle)
    const installed=()=>{promptEvent=undefined;setInstaller(false)}
    window.addEventListener('appinstalled',installed)
    return ()=>{window.removeEventListener('fluyrInstall',handle);window.removeEventListener('appinstalled',installed)}
  },[])
  useEffect(()=>{
    const update=()=>setCurrentDay(previous=>{const next=today(zone);if(next!==previous) setDate(old=>old===previous ? next : old);return next})
    update()
    const interval=setInterval(update,30000)
    return ()=>clearInterval(interval)
  },[zone])
  useEffect(()=>{
    document.documentElement.dataset.theme=settings.theme
    document.documentElement.dataset.font=settings.font
  },[settings.theme,settings.font])
  useEffect(()=>{
    const key=e=>{
      if (!user || session.loading) return
      if (e.key==='Escape' && document.querySelector('.side-editor[open]') && matchMedia('(min-width: 1220px)').matches) { e.preventDefault();document.querySelector('.side-editor[open] button[aria-label=Fechar]')?.click();return }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase()==='k') {e.preventDefault();setModal({kind:'search'});return}
      if (!document.querySelector('dialog[open]') && !e.ctrlKey && !e.metaKey && !e.altKey && !['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName) && !e.target.isContentEditable && e.key.toLowerCase()==='n') {e.preventDefault();createMenu()}
    }
    window.addEventListener('keydown',key)
    return ()=>window.removeEventListener('keydown',key)
  },[user?.id,session.loading])
  useEffect(()=>{
    if (!user) {setUnread(0);return}
    const load=()=>{if(document.visibilityState==='visible')api('notifications').then(x=>setUnread(x.rows.filter(row=>!row.read && row.due<=Date.now()).length)).catch(()=>{})}
    load();const interval=setInterval(load,18000)
    return ()=>clearInterval(interval)
  },[user?.id])
  useEffect(()=>{
    if (!user || session.loading || !deepLink) return
    const match=items.find(x=>x.id===deepLink)
    if (match) {open(match);setDeepLink(null);history.replaceState({},'',location.pathname)}
  },[deepLink,records,user?.id,session.loading])
  useEffect(()=>{
    if (!invite || session.loading) return
    if (!user) return
    api('accept-share',{token:invite}).then(()=>{notify('Convite aceito');workspace.sync()}).catch(err=>notify(err.message)).finally(()=>{setInvite(null);history.replaceState({},'',location.pathname)})
  },[invite,user?.id,session.loading])
  useEffect(()=>{if(settings.modules[view]===false || view==='admin' && session.user?.role!=='admin')setView('home')},[view,settings.modules,session.user?.role])

  async function install() {
    if (!promptEvent) return
    await promptEvent.prompt()
    promptEvent=undefined
    setInstaller(false)
  }
  function change(patch) {
    const id=prefs?.id || user?.id || localSettingsId.current
    void save({ ...settings,...patch,id,kind:'settings',title:'Preferências',zone }).catch(err=>notify(err.message))
  }
  const recurrenceEnd=(base,date)=>({...base,until:addDays(date,-1),rrule:base.rrule ? base.rrule.replace(/;UNTIL=[^;]+/,'')+';UNTIL='+addDays(date,-1).replaceAll('-','')+'T235959Z' : ''})
  async function submit(item,mode,base) {
    if (item.kind==='goal' && (base?.current || 0)!==(item.current || 0)) item={...item,goalLog:[...(base?.goalLog || []),{date:currentDay,value:item.current || 0}].slice(-150)}
    if (item.occurrence && base) {
      const { occurrence,originalDate,...updated }=item
      if (mode==='one') {
        await save({...base,exceptions:[...new Set([...(base.exceptions || []),occurrence])]})
        await save({...updated,id:undefined,permission:'owner',exceptions:[],checks:[],recurrence:'',weekdays:undefined,rrule:'',until:''})
      } else if (mode==='next') {
        if(occurrence===base.date) await save(updated)
        else {await save(recurrenceEnd(base,occurrence));await save({...updated,id:undefined,permission:'owner',exceptions:(base.exceptions || []).filter(day=>day>=occurrence),checks:(base.checks || []).filter(day=>day>=occurrence)})}
      } else {
        const difference=Math.round((dayDate(item.date)-dayDate(occurrence))/86400000)
        await save({...updated,date:addDays(base.date,difference)})
      }
    } else {
      await save(item)
      if (!base && item.financeType==='installments' && item.installments>1 && item.date) {
        const group=crypto.randomUUID()
        for(let i=1;i<Math.min(item.installments,60);i++) await save({...item,id:undefined,title:item.title+` (${i+1}/${item.installments})`,date:addMonths(item.date,i),installmentGroup:group,installments:1})
      }
    }
    notify(item.kind==='goal' && item.current>=item.target ? 'Meta alcançada. Parabéns!' : 'Alteração salva')
  }
  async function remove(item,mode,base) {
    if (item.occurrence && base && mode!=='all') {
      if(mode==='one') await save({...base,exceptions:[...new Set([...(base.exceptions || []),item.occurrence])]})
      else if(item.occurrence===base.date) await save(base,true)
      else await save(recurrenceEnd(base,item.occurrence))
      notify('Ocorrência removida',()=>save(base))
    } else {await save(base || item,true);notify('Item excluído',()=>save(base || item))}
  }
  async function toggle(item) {
    const base=items.find(x=>x.id===item.id) || item
    if (item.permission==='view') return
    try {
      if (item.kind==='habit' || item.occurrence || base.recurrence || base.rrule) {
        const day=item.occurrence || (item.kind==='habit' ? currentDay : item.date || currentDay)
        const checks=base.checks || []
        await save({...base,checks:checks.includes(day) ? checks.filter(x=>x!==day) : [...checks,day]})
      } else await save({...base,status:base.status==='done' ? 'pending' : 'done'})
    } catch (err) {notify(err.message)}
  }
  function move(item,day,occurrence) {
    if (item.permission==='view') return
    const candidate={...item,date:day,...(occurrence ? {occurrence,originalDate:item.date} : {})}
    if (!confirm('Reagendar “'+item.title+'” para '+day.split('-').reverse().join('/')+'?')) return
    if (conflicts(candidate,items).length) {open(candidate);return}
    void submit(candidate,'one',item).catch(err=>notify(err.message))
  }
  if (session.loading || (user && !workspace.ready)) return <main className="auth-screen"><div className="auth-card"><img src="/icon-192.png" alt="Fluyr+" width="76" height="76"/>{loading}</div></main>
  if (!user) return <main className="auth-screen"><div className="auth-card"><img src="/icon-192.png" alt="Fluyr+" width="76" height="76"/><p className="auth-brand">Fluyr+</p><p className="muted-text">Organize seu tempo. Simplifique sua vida.</p><p className="auth-message">Entre ou crie sua conta gratuita para acessar sua agenda em qualquer dispositivo.</p>{!workspace.online && <p role="status" className="form-info">Conecte-se à internet para entrar ou criar uma conta.</p>}<Suspense fallback={loading}><AuthDialog required session={session} setAccount={workspace.setAccount} initial={modal?.kind==='auth' ? modal.mode : 'login'} token={modal?.token} close={close} notify={notify}/><details className="auth-privacy"><summary>Privacidade e proteção de dados</summary><PrivacyPage/></details></Suspense></div></main>
  let page
  const common={items,today:currentDay,date,setDate,settings,create,open,toggle,save,saveBatch:workspace.saveBatch,notify}
  if(view==='home') page=<Dashboard {...common} user={user} go={go}/>
  else if(view==='calendar') page=<CalendarPage {...common} move={move}/>
  else if(view==='tasks') page=<TasksPage key={taskFilter} {...common} initialFilter={taskFilter}/>
  else if(view==='finance') page=<AppointmentsPage {...common}/>
  else if(['notes','projects','goals','habits','wishes'].includes(view)) page=<ModulePage key={view} {...common} view={view}/>
  else if(view==='settings') page=<SettingsPage {...common} workspace={workspace} change={change} auth={auth} installer={installer} install={install} go={go}/>
  else if(view==='reports') page=<Reports {...common}/>
  else if(view==='assistant') page=<Assistant {...common} voice={voice}/>
  else if(view==='notifications') page=<NotificationsPage user={user} go={go} notify={notify}/>
  else if(view==='history') page=<HistoryPage {...common} user={user}/>
  else if(view==='admin') page=<AdminPage/>
  else if(view==='privacy') page=<PrivacyPage/>
  else page=<><PageHeading title="Mais" subtitle="Acesse suas ferramentas e preferências."/><section className="panel"><div className="compact-list">{navigation.slice(3).filter(([key])=>settings.modules[key]!==false && (key!=='admin' || user?.role==='admin')).map(([key,label,Icon])=><button key={key} onClick={()=>go(key)}><Icon size={19}/><strong>{label}</strong><ChevronRight size={16}/></button>)}</div></section></>
  return <>
    <a className="skip" href="#conteudo">Ir para conteúdo</a>
    <div className={'shell '+(collapsed ? 'sidebar-closed' : '')}>
      <Sidebar view={view} go={go} user={user} settings={settings} status={workspace.status} newItem={createMenu} openAccount={openAccount} collapsed={collapsed} collapse={()=>{localStorage.setItem('fluyr-menu',collapsed ? 'open' : 'closed');setCollapsed(!collapsed)}}/>
      <div className="main-shell"><Header view={view} settings={{...settings,name:user?.name || settings.name}} date={currentDay} openSearch={()=>setModal({kind:'search'})} go={go} newItem={createMenu} openAccount={openAccount} unread={unread}/>
        <main className="content" id="conteudo" tabIndex={-1}>{workspace.issue && <p className="error">{workspace.issue}</p>}{workspace.conflicts.length>0 && view!=='settings' && <button className="button conflict-banner" onClick={()=>go('settings')}><Cloud size={17}/> Revisar {workspace.conflicts.length} alteração(ões) pendente(s)</button>}<Suspense fallback={loading}>{page}</Suspense></main>
      </div>
    </div>
    <MobileNav view={view} go={go} newItem={createMenu}/>
    <Suspense fallback={loading}>
      {modal?.kind==='create' && <Modal title="Adicionar ao Fluyr+" close={close}><div className="create-grid">{Object.entries(kinds).filter(([kind])=>kind!=='category' && settings.modules[moduleForKind[kind]]!==false).map(([kind,label])=>{const Icon=kindIcons[kind];return <button key={kind} onClick={()=>create(kind)}><span><Icon size={20}/></span>{label}</button>})}{settings.modules.assistant!==false && <button onClick={()=>{close();go('assistant');setVoice(true)}}><span><Mic size={20}/></span>Comando de voz</button>}</div></Modal>}
      {modal?.kind==='search' && <Modal title="Pesquisar no Fluyr+" close={close} wide><SearchPanel items={items} settings={settings} open={open}/></Modal>}
      {modal?.kind==='edit' && <RecordEditor key={(modal.item.id || modal.item.title || modal.item.kind)+(modal.item.occurrence || '')} item={modal.item} records={items} settings={settings} onClose={close} onSave={submit} onAutosave={save} onRemove={remove} account={user} notify={notify} onNew={create}/>}
      {modal?.kind==='auth' && <AuthDialog session={session} setAccount={workspace.setAccount} initial={modal.mode} token={modal.token} close={close} notify={notify}/>}
    </Suspense>
    {toast && <div className="toast" role="status"><Check size={18}/><span>{toast.text}</span>{toast.undo && <button onClick={()=>{void toast.undo();setToast(null)}}>Desfazer</button>}<IconButton icon={X} label="Dispensar mensagem" onClick={()=>setToast(null)}/></div>}
  </>
}
createRoot(document.getElementById('root')).render(<App/>)
