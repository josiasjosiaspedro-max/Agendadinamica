import { useEffect, useState } from 'react'
import { ArrowUpRight, Bell, CalendarDays, Check, Copy, File, Link, Paperclip, Plus, Share2, Trash2 } from 'lucide-react'
import { BUSINESS_DAYS, WEEKDAYS, DEFAULT_REMINDERS, addDays, conflicts, dayDate, formatDay, kinds, offsetLabel, priorities, progress, safeUrl, selectedWeekdays, statuses, systemZone } from './domain.js'
import { IconButton, Modal, kindIcons } from './ui.jsx'
import { api } from './store.js'

const supportedOffsets = [0,5,10,15,30,60,120,180,360,720,1440,2880,10080]
const colors = ['#7161e9','#327cbf','#288365','#dc6e64','#b77e22','#9a53a2']
const timed = ['event','task','reminder','habit','goal','pay','receive']
const recurring = ['event','task','reminder','habit','pay','receive']
const limited = ['note','wish','category']
export function ReminderPicker({ values,set }) {
  const [custom,setCustom] = useState('')
  function toggle(n) { set(values.includes(n) ? values.filter(x => x!==n) : [...values,n].sort((a,b)=>a-b)) }
  return <div className="field"><span>Antecedência dos lembretes</span><div className="chips">{[...new Set([...supportedOffsets,...values])].sort((a,b)=>a-b).map(n => <button key={n} type="button" className={values.includes(n) ? 'chip selected' : 'chip'} aria-pressed={values.includes(n)} onClick={() => toggle(n)}>{offsetLabel(n)}</button>)}</div><div className="inline"><input aria-label="Minutos personalizados" type="number" min="0" max="10080" placeholder="Outro intervalo em minutos" value={custom} onChange={e => setCustom(e.target.value)}/><IconButton icon={Plus} label="Adicionar intervalo" onClick={() => { if (custom && Number.isInteger(Number(custom)) && Number(custom)>=0 && Number(custom)<=10080 && !values.includes(Number(custom))) { toggle(Number(custom)); setCustom('') } }}/></div></div>
}
function FilesAndShares({ item,account,notify }) {
  const [files,setFiles] = useState([])
  const [shares,setShares] = useState([])
  const [email,setEmail] = useState('')
  const [permission,setPermission] = useState('view')
  const [link,setLink] = useState('')
  const [problem,setProblem] = useState('')
  const canAdmin = ['admin','owner'].includes(item.permission)
  const sharedKind = ['event','category','task','project','note'].includes(item.kind)
  const read = () => {
    api('files?record='+item.id).then(x => setFiles(x.files)).catch(() => {})
    if (canAdmin && sharedKind) api('shares?record='+item.id).then(x => setShares(x.rows)).catch(() => {})
  }
  useEffect(read,[item.id])
  if (!account || !item.id) return null
  async function upload(e) {
    const file = e.currentTarget.files[0]
    if (!file) return
    if (file.size>4*1024*1024) { setProblem('O arquivo deve ter até 4 MB.'); return }
    try {
      const data = await new Promise((resolve,reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.onerror = reject; reader.readAsDataURL(file) })
      await api('upload',{ record:item.id,name:file.name,type:file.type,data })
      read()
      notify('Anexo salvo')
    } catch (err) { setProblem(err.message) }
  }
  async function action(path,payload) {
    setProblem('')
    try { const result = await api(path,payload); if (result.link) setLink(result.link); read() }
    catch (err) { setProblem(err.message) }
  }
  return <div className="attachments">
    <details><summary><Paperclip size={16}/> Anexos ({files.length})</summary>
      {files.map(file => <div className="listed-file" key={file.id}><a href={'/api/file/'+file.id}><File size={15}/> {file.name}</a>{item.permission!=='view' && <IconButton icon={Trash2} label={'Remover '+file.name} onClick={() => action('remove-file',{ id:file.id })}/>}</div>)}
      {item.permission!=='view' && <label className="field file-control"><span>Adicionar arquivo, até 4 MB</span><input type="file" onChange={upload}/></label>}
    </details>
    {canAdmin && sharedKind && <details><summary><Share2 size={16}/> Compartilhar</summary>
      <div className="form-grid"><label>E-mail do convidado<input type="email" value={email} onChange={e => setEmail(e.target.value)}/></label><label>Permissão<select value={permission} onChange={e => setPermission(e.target.value)}><option value="view">Visualizar</option><option value="edit">Visualizar e editar</option><option value="admin">Administrar</option></select></label></div>
      <button className="button" type="button" onClick={() => action('share',{ record:item.id,email,permission })}>Gerar convite</button>
      {link && <label className="field"><span>Link vinculado ao e-mail</span><input readOnly value={link} onFocus={e => e.target.select()}/></label>}
      {shares.map(s => <div key={s.id} className="listed-file"><span>{s.email} · {s.accepted ? 'Aceito' : 'Aguardando'}</span><IconButton icon={Trash2} label={'Revogar acesso de '+s.email} onClick={() => action('unshare',{ id:s.id })}/></div>)}
    </details>}
    {problem && <p role="alert" className="error">{problem}</p>}
  </div>
}
export function RecordEditor({ item,records,settings,onClose,onSave,onRemove,account,notify,onNew,onAutosave }) {
  const base = records.find(x => x.id===item.id)
  const [data,setData] = useState({ status:'pending',priority:'normal',zone:settings.timezone || systemZone(),...item })
  const [mode,setMode] = useState('one')
  const [problem,setProblem] = useState('')
  const [saving,setSaving] = useState(false)
  const [warned,setWarned] = useState(false)
  const [subtask,setSubtask] = useState('')
  const [deleting,setDeleting] = useState(false)
  const [noteDirty,setNoteDirty] = useState(false)
  const autosave = async () => {
    if (!noteDirty || !data.title?.trim() || viewOnly) return
    try { await onAutosave({ ...data,title:data.title.trim() });setNoteDirty(false) }
    catch (err) { setProblem(err.message) }
  }
  useEffect(() => {
    if (!(item.id && item.kind==='note' && noteDirty)) return
    const timer = setTimeout(()=>void autosave(),900)
    return ()=>clearTimeout(timer)
  },[data,noteDirty])
  async function closeEditor() {
    if(item.id && item.kind==='note') await autosave()
    onClose()
  }
  const viewOnly = item.permission==='view'
  const set = (key,value) => { setData(previous => ({...previous,[key]:value})); if(item.id && item.kind==='note') setNoteDirty(true); setWarned(false); setProblem('') }
  const chosenDays = selectedWeekdays(data)
  const recurrenceChoice = chosenDays ? (chosenDays.length===5 && BUSINESS_DAYS.every(day=>chosenDays.includes(day)) ? 'business' : 'custom') : data.rrule ? 'imported' : data.recurrence || ''
  const changeRecurrence = choice => {
    const weekday = data.date ? WEEKDAYS[(dayDate(data.date).getUTCDay()+6)%7] : 'MO'
    const days = choice==='business' ? [...BUSINESS_DAYS] : choice==='custom' ? [...(chosenDays || [weekday])] : undefined
    setData(previous=>({...previous, recurrence:days ? 'weekly' : choice, weekdays:days, rrule:'', ...(days && !chosenDays ? {interval:1} : {})}))
    setWarned(false); setProblem('')
  }
  const toggleWeekday = day => {
    const current = chosenDays || []
    if (current.length===1 && current.includes(day)) { setProblem('Selecione pelo menos um dia da semana.'); return }
    set('weekdays',WEEKDAYS.filter(value=>value===day ? !current.includes(value) : current.includes(value)))
  }
  const categories = records.filter(x => x.kind==='category')
  const projects = records.filter(x => x.kind==='project')
  const options = (name,key,values) => <label>{name}<select value={data[key] || ''} onChange={e => set(key,e.target.value)}>{values.map(([value,label]) => <option value={value} key={value}>{label}</option>)}</select></label>
  const input = (label,key,type='text',extra={}) => <label>{label}<input type={type} value={data[key] ?? ''} onChange={e => set(key,type==='number' && e.target.value!=='' ? Number(e.target.value) : e.target.value)} {...extra}/></label>
  async function submit(e) {
    e.preventDefault()
    if (saving || viewOnly) return
    if (data.end && data.time && data.end<=data.time && !data.allDay) { setProblem('O horário final precisa ser posterior ao início.'); return }
    if (chosenDays && !data.date) { setProblem('Informe a data inicial da recorrência.'); return }
    const overlaps = conflicts(data,records)
    if (!warned && overlaps.length) { setWarned(true); setProblem('Conflito de horário com '+overlaps.map(x => x.title).join(', ')+'. Confira antes de salvar.'); return }
    setSaving(true)
    try { await onSave({ ...data,title:data.title.trim(),...(data.allDay ? { time:'',end:'' } : {}) },mode,base); onClose() }
    catch (err) { setProblem(err.message); setSaving(false) }
  }
  return <Modal title={item.id ? kinds[item.kind] : (item.kind==='event' ? 'Novo compromisso' : kinds[item.kind])} close={closeEditor} wide side={Boolean(item.id)}>
    <form onSubmit={submit} className="editor">
      <fieldset disabled={viewOnly}>
        {input('Título','title','text',{required:true,maxLength:180,autoFocus:!item.id,placeholder:item.kind==='event' ? 'Ex. Reunião de planejamento' : 'Como você quer chamar este item?'})}
        {timed.includes(item.kind) && <div className="form-grid date-fields">{input(item.kind==='task' || item.kind==='goal' ? 'Prazo' : 'Data','date','date',{ required:['event','reminder','habit'].includes(item.kind) })}{!data.allDay && input(item.kind==='event' ? 'Início' : 'Horário','time','time')}{item.kind==='event' && !data.allDay && input('Término','end','time')}</div>}
        {item.kind==='event' && <label className="check-label"><input type="checkbox" checked={Boolean(data.allDay)} onChange={e => set('allDay',e.target.checked)}/> Dia inteiro</label>}
        {item.kind==='note' || item.kind==='project' ? <label>Conteúdo<textarea value={data.description || ''} onChange={e => set('description',e.target.value)} rows={5} maxLength={18000} placeholder={item.kind==='note' ? 'Texto, links e listas' : 'Descreva seu projeto'}/></label> : null}
        {['pay','receive'].includes(item.kind) && <div className="form-grid">{input('Valor (R$)','amount','number',{ min:0,step:0.01,required:true })}{input('Forma de pagamento','payment')}{input('Parcelas','installments','number',{ min:1,max:60 })}{options('Tipo','financeType',[['','Avulsa'],['subscription','Assinatura'],['installments','Parcelada']])}</div>}
        {item.kind==='goal' && <div className="form-grid">{input('Quantidade desejada','target','number',{ min:1,required:true })}{input('Progresso atual','current','number',{ min:0 })}</div>}
        {item.kind==='category' && <label className="check-label"><input type="checkbox" checked={data.visible!==false} onChange={e => set('visible',e.target.checked)}/> Exibir na agenda</label>}
        <details className="advanced" open={item.kind==='category' || item.kind==='habit' || undefined}>
          <summary>Opções adicionais</summary>
          <div className="form-grid">
            {item.kind!=='category' && options('Agenda','category',[['','Sem agenda'],...categories.map(x => [x.id,x.title])])}
            {!limited.includes(item.kind) && options('Prioridade','priority',Object.entries(priorities))}
            {!limited.includes(item.kind) && options('Situação','status',Object.entries(statuses))}
            {item.kind==='task' && options('Projeto','project',[['','Sem projeto'],...projects.map(x => [x.id,x.title])])}
            {item.kind==='note' && input('Pasta','folder')}
            {['note','wish'].includes(item.kind) && input('Etiquetas','tags')}
            {item.kind==='event' && input('Localização','location')}
            {['event','project'].includes(item.kind) && input('Participantes','participants','text',{placeholder:'Separe os nomes por vírgulas'})}
            {item.kind!=='category' && input('Link','link','url')}
            {item.kind!=='category' && options('Anotação vinculada','note',[['','Sem anotação'],...records.filter(x=>x.kind==='note' && x.id!==item.id).map(x=>[x.id,x.title])])}
            {item.kind==='note' && options('Vincular a','linked',[['','Sem vínculo'],...records.filter(x=>['event','task','project'].includes(x.kind)).map(x=>[x.id,x.title])])}
            {item.kind==='project' && input('Início do projeto','date','date')}
            {item.kind==='project' && input('Prazo','until','date')}
          </div>
          {item.kind==='event' && data.link && safeUrl(data.link) && <a className="text-button" href={safeUrl(data.link)} target="_blank" rel="noreferrer"><ArrowUpRight size={15}/> Abrir link</a>}
          {!['note','project','category'].includes(item.kind) && <label>Descrição<textarea rows={3} maxLength={18000} value={data.description || ''} onChange={e => set('description',e.target.value)}/></label>}
          {['event','note','project','goal','category'].includes(item.kind) && <div className="field"><span>Cor</span><div className="swatches">{colors.map((color,i) => <button key={color} type="button" style={{background:color}} className={data.color===color ? 'picked' : ''} aria-label={'Cor '+['lilás','azul','verde','coral','âmbar','rosa'][i]} aria-pressed={data.color===color} onClick={() => set('color',color)}>{data.color===color && <Check size={14}/>}</button>)}</div></div>}
          {item.kind==='note' && <label className="check-label"><input type="checkbox" checked={Boolean(data.pinned)} onChange={e => set('pinned',e.target.checked)}/> Fixar anotação</label>}
          {recurring.includes(item.kind) && <><div className="form-grid"><label>Recorrência<select aria-label="Recorrência" value={recurrenceChoice} onChange={e=>changeRecurrence(e.target.value)}>{data.rrule && <option value="imported">Recorrência importada</option>}{[['','Sem recorrência'],['daily','Diária'],['business','Dias úteis (segunda a sexta)'],['weekly','Semanal'],['custom','Dias da semana (personalizar)'],['monthly','Mensal'],['yearly','Anual']].map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>{data.recurrence && input(chosenDays ? 'Repetir a cada (semanas)' : 'Repetir a cada','interval','number',{min:1,max:366,placeholder:'1'})}{data.recurrence && input('Até','until','date',{ min:data.date })}</div>{chosenDays && <div className="field"><span>Dias da semana</span><div className="chips">{WEEKDAYS.map((day,index)=><button key={day} type="button" className={chosenDays.includes(day) ? 'chip selected' : 'chip'} aria-label={['Segunda-feira','Terça-feira','Quarta-feira','Quinta-feira','Sexta-feira','Sábado','Domingo'][index]} aria-pressed={chosenDays.includes(day)} onClick={()=>toggleWeekday(day)}>{['S','T','Q','Q','S','S','D'][index]}</button>)}</div><small>O item se repete somente nos dias selecionados. Os avisos antecipados mantêm a antecedência configurada, inclusive aos fins de semana.</small></div>}</>}
          {timed.includes(item.kind) && <ReminderPicker values={data.reminders ?? (item.kind==='event' ? settings.reminderOffsets || DEFAULT_REMINDERS : item.kind==='reminder' ? [0] : ['pay','receive'].includes(item.kind) ? [1440] : [])} set={values => set('reminders',values)}/>}
          {['task','goal','note'].includes(item.kind) && <div className="field"><span>{item.kind==='task' ? 'Subtarefas' : item.kind==='note' ? 'Lista de verificação' : 'Etapas'}</span>
            {(data.subtasks || []).map((step,i) => <div className="inline" key={i}><label className="check-label"><input type="checkbox" checked={step.done} onChange={() => set('subtasks',data.subtasks.map((x,j) => j===i ? {...x,done:!x.done} : x))}/>{step.title}</label><IconButton label={'Remover '+step.title} icon={Trash2} onClick={() => set('subtasks',data.subtasks.filter((_,j) => i!==j))}/></div>)}
            <div className="inline"><input placeholder="Adicionar etapa" aria-label="Nova etapa" value={subtask} onChange={e => setSubtask(e.target.value)} onKeyDown={e => { if (e.key==='Enter') e.preventDefault() }}/><IconButton icon={Plus} label="Adicionar etapa" onClick={() => { if(subtask.trim()) { set('subtasks',[...(data.subtasks || []),{title:subtask.trim(),done:false}]); setSubtask('') } }}/></div>
          </div>}
        </details>
        {item.occurrence && <label>Aplicar a<select value={mode} onChange={e => setMode(e.target.value)}><option value="one">Somente esta ocorrência</option><option value="next">Esta e as próximas</option><option value="all">Toda a série</option></select></label>}
      </fieldset>
      {(item.recurrence || item.checks) && item.kind==='habit' && <p className="form-info">{(item.checks || []).length} registros · {(item.checks || []).slice(-14).map(date => formatDay(date,{day:'2-digit',month:'2-digit'})).join(' · ')}</p>}
      {item.kind==='goal' && Boolean(item.goalLog?.length) && <p className="form-info">Histórico {item.goalLog.slice(-5).map(x => formatDay(x.date,{day:'2-digit',month:'2-digit'})+' ('+x.value+')').join(' · ')}</p>}
      {item.kind==='project' && item.id && <p className="form-info">Progresso do projeto: {progress(item,records)}%</p>}
      {!viewOnly && item.id && ['note','wish'].includes(item.kind) && <div className="inline"><button type="button" className="button" onClick={() => onNew({ kind:'task',title:data.title,description:data.description })}>Criar tarefa</button><button type="button" className="button" onClick={() => onNew({ kind:item.kind==='wish' ? 'goal' : 'event',title:data.title,description:data.description })}>{item.kind==='wish' ? 'Criar meta' : 'Criar compromisso'}</button></div>}
      <FilesAndShares item={item} account={account} notify={notify}/>
      {problem && <p className="error" role="alert">{problem}</p>}
      {deleting && <div className="confirm-inline"><p>Excluir {item.occurrence && mode==='one' ? 'esta ocorrência' : 'este item'}?</p><button type="button" className="danger" onClick={async () => { try { await onRemove(item,mode,base); onClose() } catch (err) { setProblem(err.message) } }}>Confirmar exclusão</button></div>}
      <footer className="dialog-actions">
        {item.id && ['owner','admin'].includes(item.permission) && <IconButton icon={Trash2} label="Excluir item" className="delete-icon" onClick={() => setDeleting(!deleting)}/>}
        {item.id && <IconButton icon={Copy} label="Duplicar item" onClick={() => onNew({ ...data,id:undefined,occurrence:undefined,originalDate:undefined,permission:'owner',status:'pending' })}/>}
        <span className="spacer"/><button type="button" className="button" onClick={closeEditor}>{viewOnly ? 'Fechar' : 'Cancelar'}</button>{!viewOnly && <button className="new-primary" disabled={saving}>{warned ? 'Salvar mesmo assim' : saving ? 'Salvando…' : 'Salvar'}</button>}
      </footer>
    </form>
  </Modal>
}
