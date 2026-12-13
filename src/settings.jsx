import { useEffect, useState } from 'react'
import { AppWindow, Bell, ChevronDown, ChevronUp, Cloud, Download, History, LogIn, Monitor, ShieldCheck, Smartphone, SunMoon, UserRound } from 'lucide-react'
import { formatDay } from './domain.js'
import { Empty, IconButton, Modal, navigation, optional, PageHeading, PanelTitle } from './ui.jsx'
import { api } from './store.js'
import { download } from './ics.js'
import { ReminderPicker } from './records.jsx'

export function AuthDialog({ session,setAccount,close,initial='login',token,notify,required=false }) {
  const [mode,setMode] = useState(initial)
  const [name,setName] = useState('')
  const [email,setEmail] = useState('')
  const [password,setPassword] = useState('')
  const [feedback,setFeedback] = useState('')
  const [status,setStatus] = useState('')
  const [busy,setBusy] = useState(false)
  const titles = { login:'Entrar no Fluyr+',register:'Criar sua conta',recovery:'Recuperar senha',resend:'Novo link de confirmação',verify:'Confirmar e-mail',reset:'Redefinir senha' }
  async function submit(e) {
    e.preventDefault()
    setBusy(true); setFeedback(''); setStatus('')
    try {
      const result = await api(mode,{ name,email,password,token })
      if (result.user) { setAccount({ ...session,user:result.user }); close(); notify('Você entrou na sua conta'); return }
      if (result.confirmation) setStatus('Se o e-mail estiver apto para cadastro, você receberá um link de confirmação.')
      if (['recovery','resend'].includes(mode)) setStatus('Se houver uma conta elegível, você receberá um e-mail.')
      if (['verify','reset'].includes(mode)) {
        setMode('login'); setPassword(''); setStatus(mode==='verify' ? 'E-mail confirmado. Você já pode entrar.' : 'Senha atualizada. Entre novamente.')
        history.replaceState({},'',location.pathname)
      }
    } catch (err) { setFeedback(err.message) }
    finally { setBusy(false) }
  }
  const form=<form className="stack" onSubmit={submit}>
    {mode==='login' && <p className="muted-text">Use a mesma conta para acessar sua agenda em outros dispositivos.</p>}
    {mode==='register' && <label>Nome<input value={name} onChange={e=>setName(e.target.value)} autoComplete="name" required maxLength={100}/></label>}
    {!['verify','reset'].includes(mode) && <label>E-mail<input autoFocus type="email" value={email} onChange={e=>setEmail(e.target.value)} autoComplete="email" required/></label>}
    {['login','register','reset'].includes(mode) && <label>{mode==='reset' ? 'Nova senha' : 'Senha'}<input type="password" value={password} onChange={e=>setPassword(e.target.value)} autoComplete={mode==='login' ? 'current-password' : 'new-password'} minLength={mode==='login' ? undefined : 8} maxLength={128} required/></label>}
    {feedback && <p role="alert" className="error">{feedback}</p>}{status && <p className="form-info" role="status">{status}</p>}
    <button className="new-primary full" disabled={busy}>{busy ? 'Aguarde…' : { login:'Entrar',register:'Criar conta',recovery:'Enviar link',resend:'Enviar confirmação',verify:'Confirmar meu e-mail',reset:'Salvar nova senha' }[mode]}</button>
    {session.google && ['login','register'].includes(mode) && <a className="button full" href="/api/google">Entrar com Google</a>}
    <div className="links">{mode==='login' ? <><button type="button" className="text-button" onClick={()=>{setMode('register');setFeedback('')}}>Criar conta</button>{session.mail && <><button type="button" className="text-button" onClick={()=>setMode('recovery')}>Esqueci minha senha</button><button type="button" className="text-button" onClick={()=>setMode('resend')}>Reenviar confirmação</button></>}</> : <button type="button" className="text-button" onClick={()=>{setMode('login');setFeedback('');setStatus('')}}>Voltar para entrar</button>}</div>
  </form>
  return required ? <section aria-labelledby="auth-title" className="auth-form"><h1 id="auth-title">{titles[mode]}</h1>{form}</section> : <Modal title={titles[mode]} close={close}>{form}</Modal>
}
export function Installation({ installer,install }) {
  return <div className="installation"><p><strong>iPhone e iPad</strong> No Safari, toque em Compartilhar, escolha “Adicionar à Tela de Início” e abra o Fluyr+ pelo ícone. Para avisos nessa modalidade, use iOS ou iPadOS 16.4 ou posterior e ative as notificações abaixo.</p><p><strong>Android e computadores</strong> No menu do navegador compatível, escolha “Instalar aplicativo” ou “Adicionar à tela inicial”.</p>{installer && <button className="button" onClick={install}><Download size={16}/> Instalar Fluyr+</button>}</div>
}
const kindsHome = { agenda:'Compromissos',tarefas:'Tarefas',calendario:'Calendário',progresso:'Progresso',proximos:'Próximos compromissos',finance:'Vencimentos',habits:'Hábitos',goals:'Metas' }
function GoogleCalendarPanel({ user,enabled,sync,notify }) {
  const [connected,setConnected]=useState(false)
  const [calendars,setCalendars]=useState([])
  const [selection,setSelection]=useState('')
  const [problem,setProblem]=useState(()=>new URLSearchParams(location.search).get('calendar')==='error' ? 'O Google Agenda não autorizou a conexão.' : '')
  const [working,setWorking]=useState(false)
  useEffect(()=>{
    if(!user || !enabled) return
    api('google-calendar/status').then(async result=>{
      setConnected(result.connected)
      if(result.connected) {
        const {rows}=await api('google-calendar/list')
        setCalendars(rows)
        setSelection(rows[0]?.id || '')
      }
    }).catch(err=>setProblem(err.message))
  },[user?.id,enabled])
  if(!user || !enabled) return null
  const calendar=calendars.find(x=>x.id===selection)
  async function operation(type) {
    const exports=['export','sync'].includes(type)
    if (exports && !confirm('Enviar os compromissos da sua conta Fluyr+ para “'+calendar.title+'” no Google Agenda?')) return
    setProblem('');setWorking(true)
    try {
      if(type==='disconnect') { await api('google-calendar/disconnect',{});setConnected(false);setCalendars([]);return }
      const result=await api('google-calendar/'+type,{calendar:selection})
      notify(`${result.created} novos · ${result.updated} atualizados · ${result.exported} enviados · ${result.conflicts} conflitos`)
      if(result.conflicts || result.skipped || result.truncated) setProblem('Algumas ocorrências especiais, alterações simultâneas ou itens fora do limite desta execução exigem revisão.')
      await sync()
    } catch(err) { setProblem(err.message) }
    finally { setWorking(false) }
  }
  return <section className="panel settings-card"><PanelTitle icon={AppWindow} title="Google Agenda"/>
    {connected ? <><label>Calendário<select value={selection} onChange={e=>setSelection(e.target.value)} disabled={working}>{calendars.map(x=><option key={x.id} value={x.id}>{x.title}</option>)}</select></label><div className="inline wrap"><button className="button" disabled={!calendar || working} onClick={()=>operation('import')}>Importar</button><button className="button" disabled={!calendar?.write || working} onClick={()=>operation('export')}>Exportar compromissos</button><button className="button" disabled={!calendar?.write || working} onClick={()=>operation('sync')}>Sincronizar nos dois sentidos</button><button className="text-button" disabled={working} onClick={()=>operation('disconnect')}>Desconectar</button></div></> : <a className="button" href="/api/google-calendar/connect">Conectar Google Agenda</a>}
    {problem && <p role="alert" className="error">{problem}</p>}
  </section>
}
export function SettingsPage({ workspace,settings,change,auth,notify,installer,install,go }) {
  const [devices,setDevices]=useState(null)
  const [problem,setProblem]=useState('')
  const [password,setPassword]=useState('')
  const [nextPassword,setNextPassword]=useState('')
  const [deleteEmail,setDeleteEmail]=useState('')
  const [deletePassword,setDeletePassword]=useState('')
  const user=workspace.session.user
  const refresh=()=>user && api('devices').then(setDevices).catch(err=>setProblem(err.message))
  useEffect(()=>{ void refresh() },[user?.id])
  const setting=(name,key,values)=><label>{name}<select aria-label={name} value={settings[key]} onChange={e=>change({ [key]:typeof settings[key]==='number' ? Number(e.target.value) : e.target.value })}>{values.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
  const toggle=(label,key)=><label className="check-label"><input type="checkbox" checked={Boolean(settings[key])} onChange={e=>change({[key]:e.target.checked})}/>{label}</label>
  async function run(action,label) {
    setProblem('')
    try { await action(); if(label) notify(label); await refresh() } catch (err) { setProblem(err.message) }
  }
  async function subscribe() {
    if (!('Notification' in window) || !('PushManager' in window) || !('serviceWorker' in navigator)) throw new Error('O navegador atual não oferece Web Push. Consulte as instruções de instalação.')
    if (!await navigator.serviceWorker.getRegistration()) throw new Error('Recarregue o aplicativo para concluir a instalação do Service Worker.')
    const permission=await Notification.requestPermission()
    if (permission!=='granted') throw new Error('Permissão não concedida. Você pode revisar o ajuste no navegador.')
    const registration=await navigator.serviceWorker.ready
    const { key }=devices || await api('devices')
    let subscription=await registration.pushManager.getSubscription()
    if (!subscription) {
      const converted=key.replace(/-/g,'+').replace(/_/g,'/')
      const binary=atob(converted.padEnd(Math.ceil(converted.length/4)*4,'='))
      subscription=await registration.pushManager.subscribe({ userVisibleOnly:true,applicationServerKey:Uint8Array.from(binary,c=>c.charCodeAt(0)) })
    }
    const label=/iPad/.test(navigator.userAgent) || (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1) ? 'iPad' : /iPhone/.test(navigator.userAgent) ? 'iPhone' : /Android/.test(navigator.userAgent) ? 'Android' : 'Navegador neste computador'
    await api('push',{ id:crypto.randomUUID(),label,subscription:subscription.toJSON() })
  }
  async function exportData() {
    const data=user ? await api('export') : { records:workspace.records }
    download('fluyr-meus-dados.json',JSON.stringify(data,null,2),'application/json')
  }
  return <><PageHeading title="Configurações" subtitle="Ajuste a experiência do Fluyr+ para sua rotina."/>
    {problem && <p role="alert" className="error">{problem}</p>}
    <div className="settings-grid">
    <section className="panel settings-card"><PanelTitle icon={UserRound} title="Conta e sincronização"/>
      {user ? <><div className="account-summary"><strong>{user.name}</strong><span>{user.email}</span><small>{workspace.status}{workspace.queue>0 ? ' · '+workspace.queue+' alteração(ões) na fila' : ''}</small></div><div className="inline wrap"><button className="button" onClick={()=>workspace.sync()}><Cloud size={16}/> Sincronizar</button><button className="button" onClick={()=>run(workspace.migrateLocal,'Itens locais copiados para a conta')}>Importar itens locais</button><button className="button" onClick={()=>run(workspace.logout)}>Sair da conta</button></div></> : <><p>Entre ou crie uma conta para acessar sua agenda e sincronizar seus dados.</p><button className="new-primary" onClick={()=>auth()}><LogIn size={16}/> Entrar ou criar conta</button></>}
      {workspace.conflicts.map(conflict=><div key={conflict.id} className="conflict"><strong>{conflict.data.title}</strong><p>{conflict.error || 'Este item teve uma alteração em outro dispositivo.'}</p>{conflict.server && <p>Versão atual: {conflict.server.deleted ? 'item excluído' : conflict.server.title+(conflict.server.date ? ' · '+formatDay(conflict.server.date) : '')}</p>}<div className="inline wrap"><button className="button" onClick={()=>workspace.resolveConflict(conflict,false)}>Manter versão do servidor</button><button className="button" onClick={()=>workspace.resolveConflict(conflict,true)}>{conflict.server ? 'Aplicar minha alteração' : 'Guardar como cópia'}</button></div></div>)}
    </section>
    <section className="panel settings-card"><PanelTitle icon={SunMoon} title="Aparência e calendário"/>
      <div className="form-grid"><label>Nome de exibição<input value={settings.name || ''} onChange={e=>change({name:e.target.value})} placeholder="Seu nome" maxLength={100}/></label>{setting('Tema','theme',[['system','Do dispositivo'],['light','Claro'],['dark','Escuro']])}{setting('Tamanho da fonte','font',[['normal','Padrão'],['large','Ampliado']])}{setting('Início da semana','firstDay',[[1,'Segunda-feira'],[0,'Domingo']])}<label>Fuso horário<select value={settings.timezone || ''} onChange={e=>change({timezone:e.target.value})}><option value="">Usar fuso do dispositivo</option>{(Intl.supportedValuesOf?.('timeZone') || ['America/Sao_Paulo','Europe/Lisbon','UTC']).map(tz=><option key={tz}>{tz}</option>)}</select></label><label>Agenda padrão<select value={settings.defaultCategory || ''} onChange={e=>change({defaultCategory:e.target.value})}><option value="">Sem agenda</option>{workspace.records.filter(x=>x.kind==='category').map(x=><option key={x.id} value={x.id}>{x.title}</option>)}</select></label></div>{toggle('Exibir vencimentos na agenda principal','financeCalendar')}<small>Português (Brasil) · DD/MM/AAAA · 24 horas</small>
    </section>
    <section className="panel settings-card"><PanelTitle icon={AppWindow} title="Módulos"/><div className="setting-list">{navigation.filter(([key])=>optional.includes(key)).map(([key,label,Icon])=><label className="setting-row" key={key}><span><Icon size={17}/>{label}</span><input type="checkbox" checked={settings.modules[key]!==false} onChange={e=>change({ modules:{...settings.modules,[key]:e.target.checked} })}/></label>)}</div></section>
    <section className="panel settings-card"><PanelTitle icon={Monitor} title="Meu dia"/><div className="setting-list">{[...settings.homeOrder,...Object.keys(kindsHome).filter(x=>!settings.homeOrder.includes(x))].map((key,i)=><div className="setting-row" key={key}><label className="check-label"><input type="checkbox" checked={!settings.homeHidden.includes(key)} onChange={e=>change({ homeHidden:e.target.checked ? settings.homeHidden.filter(x=>x!==key) : [...settings.homeHidden,key] })}/>{kindsHome[key]}</label>{i<settings.homeOrder.length && <div className="inline"><IconButton icon={i===0 ? ChevronDown : ChevronUp} label="Mover seção" onClick={()=>change({homeOrder:[...settings.homeOrder].reverse()})}/></div>}</div>)}</div></section>
    <section className="panel settings-card"><PanelTitle icon={Bell} title="Notificações" action={()=>go('notifications')} label="Central"/>
      <ReminderPicker values={settings.reminderOffsets} set={reminderOffsets=>change({reminderOffsets})}/><div className="form-grid"><label>Avisar eventos de dia inteiro às<input type="time" value={settings.allDayTime} onChange={e=>e.target.value && change({allDayTime:e.target.value})}/></label><label>Horário do resumo<input type="time" value={settings.summaryTime || '08:00'} onChange={e=>change({summaryTime:e.target.value})}/></label><label>Silêncio a partir de<input type="time" value={settings.quietStart || ''} onChange={e=>change({quietStart:e.target.value})}/></label><label>Silêncio até<input type="time" value={settings.quietEnd || ''} onChange={e=>change({quietEnd:e.target.value})}/></label></div>
      {toggle('Ocultar detalhes na tela bloqueada','privatePush')}{toggle('Resumo diário','dailySummary')}{toggle('Resumo semanal (segunda-feira)','weeklySummary')}
      <div className="inline wrap"><button className="new-primary" onClick={()=>user ? run(subscribe,'Inscrição salva neste dispositivo') : auth()}>Ativar neste dispositivo</button>{user && <button className="button" onClick={()=>run(()=>api('test-push',{}),'Aviso de teste colocado na fila. Consulte a central para ver o estado.')}>Enviar teste</button>}</div>
      {devices?.devices.map(device=><label className="setting-row" key={device.id}><span><Smartphone size={16}/>{device.label}{device.current ? ' · atual' : ''}</span><input type="checkbox" checked={Boolean(device.enabled)} onChange={e=>run(()=>api('device',{id:device.id,enabled:e.target.checked}))}/></label>)}
    </section>
    <section className="panel settings-card"><PanelTitle icon={Smartphone} title="Instalar o Fluyr+"/><Installation installer={installer} install={install}/></section>
    <section className="panel settings-card"><PanelTitle icon={ShieldCheck} title="Privacidade e dados"/><p>Acesse a política de privacidade do aplicativo e exporte uma cópia dos seus dados.</p><div className="inline wrap"><button className="button" onClick={()=>run(exportData)}><Download size={16}/> Exportar dados</button><button className="button" onClick={()=>go('privacy')}>Política de privacidade</button></div>
      {user && <><details><summary>Dispositivos conectados</summary>{devices?.sessions.map(device=><div className="setting-row" key={device.id}><span title={device.device}>{device.current ? 'Sessão atual' : device.device.slice(0,45)}</span>{!device.current && <button className="text-button" onClick={()=>run(()=>api('revoke',{id:device.id}),'Sessão encerrada')}>Encerrar</button>}</div>)}</details><details><summary>Alterar senha</summary><form className="stack" onSubmit={e=>{e.preventDefault(); void run(async()=>{await api('password',{current:password,password:nextPassword});setPassword('');setNextPassword('')},'Senha atualizada')}}><label>Senha atual<input value={password} onChange={e=>setPassword(e.target.value)} type="password" autoComplete="current-password" required/></label><label>Nova senha<input value={nextPassword} onChange={e=>setNextPassword(e.target.value)} type="password" minLength={8} autoComplete="new-password" required/></label><button className="button">Salvar senha</button></form></details><details><summary>Excluir conta e dados</summary><form className="stack" onSubmit={e=>{e.preventDefault();if(!confirm('Excluir sua conta e todos os dados de forma definitiva?'))return;void run(async()=>{await api('delete-account',{email:deleteEmail,password:deletePassword});await workspace.deleteLocalAccount();setDeleteEmail('');setDeletePassword('')},'Conta excluída')}}><label>E-mail da conta<input value={deleteEmail} onChange={e=>setDeleteEmail(e.target.value)} type="email" required/></label><label>Senha (contas por e-mail)<input value={deletePassword} onChange={e=>setDeletePassword(e.target.value)} type="password" autoComplete="current-password"/></label><button className="danger">Excluir definitivamente</button></form></details></>}
    </section><GoogleCalendarPanel user={user} enabled={workspace.session.google} sync={workspace.sync} notify={notify}/></div></>
}
export function NotificationsPage({ user,go,notify }) {
  const [rows,setRows]=useState([])
  const [problem,setProblem]=useState('')
  const [tab,setTab]=useState('Recebidas')
  const load=()=>user && api('notifications').then(x=>setRows(x.rows)).catch(err=>setProblem(err.message))
  useEffect(()=>{ void load(); const timer=setInterval(load,7000); return ()=>clearInterval(timer) },[user?.id])
  const upcoming=x=>x.state==='pending' && x.due>Date.now()
  const labels={pending:'Na fila',waiting:'Nova tentativa pendente',accepted:'Aceita pelo serviço push',inbox:'Na central · sem dispositivo ativo',failed:'Falha no serviço push',expired:'Prazo de envio expirado',quiet:'Horário de silêncio · na central'}
  const list=rows.filter(x=>({ Recebidas:!upcoming(x), 'Não lidas':!upcoming(x) && !x.read, Próximas:upcoming(x) })[tab]).sort((a,b)=>tab==='Próximas' ? a.due-b.due : b.due-a.due)
  async function act(row,action,minutes) {
    try { await api('notification',{id:row.id,action,minutes}); load(); if(action==='snooze') notify('Lembrete adiado'); if(action==='complete') notify('Item atualizado') }
    catch (err) { setProblem(err.message) }
  }
  return <><PageHeading title="Notificações" subtitle="Consulte seus avisos e os próximos lembretes."><button className="button" onClick={()=>go('settings')}>Configurar avisos</button></PageHeading><section className="panel"><div className="list-tools chips">{['Recebidas','Não lidas','Próximas'].map(x=><button className={'chip '+(x===tab ? 'selected' : '')} key={x} onClick={()=>setTab(x)}>{x}</button>)}</div>{problem && <p role="alert" className="error">{problem}</p>}
    {list.length ? <div className="notice-list">{list.map(row=><article key={row.id}><Bell size={18}/><div><strong>{row.payload.title}{!row.read && !upcoming(row) ? ' · Novo' : ''}</strong><p>{row.payload.body}</p><small>{new Date(row.due).toLocaleString('pt-BR')} · {labels[row.state] || 'Na fila'}</small><div className="inline wrap"><a href={row.payload.url} className="text-button">Abrir</a>{!upcoming(row) && !row.read && <button className="text-button" onClick={()=>act(row,'read')}>Dispensar</button>}{!upcoming(row) && row.record_id && <><button className="text-button" onClick={()=>act(row,'complete')}>Concluir</button><select aria-label="Adiar lembrete" value="" onChange={e=>act(row,'snooze',Number(e.target.value))}><option value="" disabled>Adiar</option>{[5,15,30,60].map(n=><option key={n} value={n}>{n} min</option>)}</select></>}</div></div></article>)}</div> : <Empty icon={Bell} title={user ? 'Nenhum aviso nesta lista' : 'Conecte sua conta para receber avisos'}/>}</section></>
}
export function HistoryPage({ user,items,open }) {
  const [rows,setRows]=useState([])
  useEffect(()=>{ if(user) api('history').then(x=>setRows(x.rows)).catch(()=>{}) },[user?.id])
  const list=user ? rows : items.filter(x=>x.kind!=='settings').slice().sort((a,b)=>b.updatedAt-a.updatedAt).map(x=>({id:x.id,title:x.title,record_id:x.id,at:x.updatedAt,action:x.status==='done' ? 'Concluído' : 'Atualizado'}))
  return <><PageHeading title="Histórico" subtitle="Consulte alterações e encontre os itens arquivados."/><section className="panel"><PanelTitle icon={History} title="Atividade recente"/>{list.length ? <div className="notice-list">{list.map(x=><article key={x.id}><History size={18}/><div><strong>{x.title}</strong><p>{x.action} · {new Date(x.at).toLocaleString('pt-BR')}</p>{items.some(item=>item.id===x.record_id) && <button className="text-button" onClick={()=>open(items.find(item=>item.id===x.record_id))}>Abrir item</button>}</div></article>)}</div> : <Empty icon={History} title="Nenhuma atividade registrada"/>}</section></>
}
export function AdminPage() {
  const [data,setData]=useState(null)
  const [error,setError]=useState('')
  useEffect(()=>{api('admin').then(setData).catch(err=>setError(err.message))},[])
  const labels={users:'Contas',sessions:'Sessões',records:'Registros',deliveries:'Tentativas por dispositivo',attachments:'Anexos'}
  return <><PageHeading title="Administração" subtitle="Indicadores de operação e filas do Fluyr+."/>
    <section className="panel settings-card"><PanelTitle icon={ShieldCheck} title="Infraestrutura e consumo"/>{error && <p className="error">{error}</p>}{data && Object.entries(data.counts).map(([key,n])=><div className="setting-row" key={key}><span>{labels[key]}</span><strong>{n}</strong></div>)}{data?.usage && <><p>{data.usage.plan}</p><p>{data.usage.cost}</p>{data.usage.metrics.map(row=>{
      const print=n=>row.unit==='bytes' ? (n/1024/1024).toLocaleString('pt-BR',{maximumFractionDigits:2})+' MB' : n.toLocaleString('pt-BR')
      return <div className="setting-row" key={row.name}><span>{row.name}{row.alert ? ' · Alerta '+row.alert+'%' : ''}</span><strong>{print(row.used)}{row.limit ? ' / '+print(row.limit)+' · '+row.percent+'%' : ''}</strong></div>
    })}</>}</section>
    {data && <section className="panel settings-card"><PanelTitle icon={Bell} title="Fila de notificações"/>{data.status.map(x=><div className="setting-row" key={x.state}><span>{x.state}</span><strong>{x.total}</strong></div>)}</section>}</>
}
export function PrivacyPage() {
  return <><PageHeading title="Política de privacidade" subtitle="Como o Fluyr+ usa suas informações."/><section className="panel settings-card privacy">
    <h2>Dados tratados</h2><p>O aplicativo guarda os itens que você cria, suas preferências e, quando você cria uma conta, seu nome, e-mail e os dados necessários para autenticação e sincronização. O uso local guarda itens no armazenamento do navegador. Senhas de contas por e-mail são armazenadas com hash e salt.</p>
    <h2>Finalidade e compartilhamento</h2><p>Os dados permitem organizar sua rotina, sincronizar os dispositivos vinculados, entregar avisos solicitados e compartilhar os itens que você autorizar. Ao ativar avisos, o endpoint de inscrição e o conteúdo escolhido seguem para o serviço push do navegador. Ative a opção de ocultar detalhes para restringir o conteúdo.</p>
    <h2>Controle dos seus dados</h2><p>Em Configurações você pode baixar seus dados, revogar sessões, desativar avisos e excluir a conta. Na versão instalada, itens disponíveis offline permanecem no armazenamento local. Sair da conta limpa a cópia daquela conta no dispositivo atual. Use os controles do navegador para remover dados de outros dispositivos.</p>
  </section></>
}
