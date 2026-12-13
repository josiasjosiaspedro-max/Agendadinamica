import { useEffect, useRef, useState } from 'react'
import { appointmentConflicts } from './appointments.js'

export async function api(path, data) {
  const response = await fetch('/api/' + path, data === undefined ? {} : {
    method:'POST',headers:{ 'Content-Type':'application/json' },body:JSON.stringify(data),
  })
  const result = await response.json()
  if (!response.ok) throw Object.assign(new Error(result.error || 'Não foi possível concluir a operação.'),{ status:response.status })
  return result
}
const empty = () => ({ records:[], queue:[], conflicts:[] })
const disk = new Promise((resolve,reject) => {
  const request = indexedDB.open('fluyr-plus',1)
  request.onupgradeneeded = () => request.result.createObjectStore('workspace')
  request.onsuccess = () => resolve(request.result)
  request.onerror = () => reject(request.error)
})
async function read(scope) {
  const db = await disk
  return new Promise((resolve,reject) => {
    const transaction = db.transaction('workspace')
    const request = transaction.objectStore('workspace').get(scope)
    request.onsuccess = () => resolve(request.result || empty())
    request.onerror = () => reject(request.error)
  })
}
async function write(scope,data) {
  const db = await disk
  return new Promise((resolve,reject) => {
    const transaction = db.transaction('workspace','readwrite')
    transaction.objectStore('workspace').put(data,scope)
    transaction.oncomplete = resolve
    transaction.onerror = () => reject(transaction.error)
    transaction.onabort = () => reject(transaction.error)
  })
}
function replace(rows,item) { return [...rows.filter(x => x.id !== item.id),item] }

export function useWorkspace() {
  const [session,setSession] = useState(() => {
    try { return { user:JSON.parse(localStorage.getItem('fluyr-account') || 'null'), loading:true } }
    catch { return { user:null,loading:true } }
  })
  const [snapshot,setSnapshot] = useState(empty)
  const [status,setStatus] = useState('Conectando')
  const [online,setOnline] = useState(navigator.onLine)
  const [issue,setIssue] = useState('')
  const current = useRef(empty())
  const scope = useRef(null)
  const scopedUser = useRef(null)
  const syncing = useRef(false)
  const syncAgain = useRef(false)
  const etag = useRef('')
  const scopeId = session.user?.id || 'local'

  function apply(next,key = scope.current) {
    if (!key || key !== scope.current) return Promise.resolve()
    current.current = next
    setSnapshot(next)
    return write(key,next).catch(() => setIssue('Armazenamento local indisponível. Mantenha a página aberta até sincronizar.'))
  }
  function setAccount(next) {
    if (next.user) localStorage.setItem('fluyr-account',JSON.stringify(next.user))
    else localStorage.removeItem('fluyr-account')
    setSession({ ...next,loading:false })
  }
  useEffect(() => {
    let active = true
    api('session').then(result => { if (active) setAccount(result) }).catch(() => {
      if (active) setSession(prev => ({ ...prev,loading:false }))
    })
    const connectivity = () => setOnline(navigator.onLine)
    window.addEventListener('online',connectivity)
    window.addEventListener('offline',connectivity)
    return () => { active = false; window.removeEventListener('online',connectivity); window.removeEventListener('offline',connectivity) }
  },[])
  useEffect(() => {
    let active = true
    scope.current = null
    etag.current = ''
    current.current = empty()
    setSnapshot(current.current)
    scopedUser.current = session.user
    read(scopeId).then(async data => {
      if (!active) return
      scope.current = scopeId
      current.current = data
      setSnapshot(data)
      setStatus(session.user ? 'Conectando' : 'Modo local')
      if (session.user && !session.loading) await sync()
    }).catch(() => {
      if (!active) return
      scope.current = scopeId
      setIssue('O navegador bloqueou o armazenamento offline.')
      if (session.user && !session.loading) void sync()
    })
    return () => { active = false; scope.current = null }
  },[scopeId])
  useEffect(() => {
    if (session.loading || !session.user) return
    const update = () => { if (document.visibilityState === 'visible') void sync() }
    const interval = setInterval(update,7000)
    window.addEventListener('focus',update)
    if (online) void sync()
    return () => { clearInterval(interval); window.removeEventListener('focus',update) }
  },[online,scopeId,session.loading])

  async function sync() {
    const key = scope.current
    if (!key || !scopedUser.current || !navigator.onLine) return
    if (syncing.current) { syncAgain.current = true; return }
    syncing.current = true
    setStatus('Sincronizando')
    try {
      while (key === scope.current && current.current.queue.length) {
        const change = current.current.queue[0]
        try {
          const result = await api('records',change)
          if (key !== scope.current) break
          const latest = current.current
          const rest = latest.queue.filter(q => q.operation !== change.operation)
          const remaining = rest.filter(q => q.id === change.id)
          if (result.conflict) {
            await apply({ ...latest, queue:rest.filter(q => q.id !== change.id), conflicts:[...latest.conflicts.filter(q => q.id !== change.id),{ ...(remaining.at(-1) || change),server:result.current }], records:replace(latest.records,result.current) },key)
          } else {
            await apply({ ...latest,queue:rest,records:remaining.length ? latest.records : replace(latest.records,result.record) },key)
          }
        } catch (err) {
          if (![400,403].includes(err.status)) throw err
          if (key !== scope.current) break
          const latest = current.current
          await apply({ ...latest,queue:latest.queue.filter(q => q.id !== change.id),conflicts:[...latest.conflicts.filter(q => q.id !== change.id),{ ...change,server:null,error:err.message }] },key)
        }
      }
      if (key !== scope.current) return
      const response = await fetch('/api/records',{ headers:etag.current ? {'If-None-Match':etag.current} : {} })
      if (key !== scope.current) return
      if (response.status !== 304) {
        if (!response.ok) throw Object.assign(new Error('Sincronização indisponível.'),{status:response.status})
        const remote = await response.json()
        if (key !== scope.current) return
        etag.current = response.headers.get('etag') || ''
        const latest = current.current
        const dirty = new Set(latest.queue.map(x => x.id))
        await apply({ ...latest,records:[...remote.records.filter(x => !dirty.has(x.id)),...latest.records.filter(x => dirty.has(x.id))] },key)
      }
      setStatus('Sincronizado')
    } catch (err) {
      if (key === scope.current) {
        setStatus(err.status === 401 ? 'Sessão expirada' : err.status === 507 ? 'Armazenamento do servidor cheio' : 'Aguardando conexão')
        if (err.status === 401) setAccount({ ...session,user:null })
      }
    } finally {
      syncing.current = false
      if (syncAgain.current) { syncAgain.current = false; void sync() }
    }
  }
  async function save(item,deleted = false) {
    if (!scopedUser.current || scope.current==='local') throw new Error('Entre na sua conta para salvar os dados.')
    if (!scope.current) throw new Error('Aguarde o carregamento dos dados.')
    const latest = current.current
    const id = item.id || crypto.randomUUID()
    const base = latest.records.find(x => x.id === id)?.version || 0
    const value = { ...item,id,deleted,version:base+1,updatedAt:Date.now(),permission:item.permission || 'owner' }
    const queue = scopedUser.current ? [...latest.queue,{ operation:crypto.randomUUID(),id,base,data:value,deleted }] : latest.queue
    await apply({ ...latest,queue,records:replace(latest.records,value) })
    if (scopedUser.current) void sync()
    return value
  }
  async function saveBatch(items) {
    if (!scopedUser.current || !scope.current || scope.current==='local') throw new Error('Entre na sua conta para salvar os dados.')
    const latest=current.current
    if (!Array.isArray(items) || !items.length || items.length>100) throw new Error('Lista de atendimentos inválida.')
    if (appointmentConflicts(items,latest.records.filter(x=>!x.deleted)).length) throw new Error('A agenda mudou. Confira os horários antes de salvar.')
    const values=items.map(item=>({...item,id:crypto.randomUUID(),deleted:false,version:1,updatedAt:Date.now(),permission:'owner'}))
    const queue=[...latest.queue,...values.map(value=>({operation:crypto.randomUUID(),id:value.id,base:0,data:value,deleted:false}))]
    await apply({...latest,queue,records:[...latest.records,...values]})
    void sync()
    return values
  }
  async function resolveConflict(conflict,keep) {
    const latest = current.current
    await apply({ ...latest,conflicts:latest.conflicts.filter(x => x.id !== conflict.id) })
    if (keep && conflict.server) return save(conflict.data,conflict.deleted)
    if (keep) return save({ ...conflict.data,id:undefined,permission:'owner' },false)
  }
  async function migrateLocal() {
    const data = await read('local')
    for (const item of data.records.filter(x => !x.deleted && x.kind !== 'settings')) {
      if (!current.current.records.some(x => x.id === item.id)) await save(item)
    }
  }
  async function logout() {
    if (current.current.queue.length) await sync()
    if (current.current.queue.length || current.current.conflicts.length) throw new Error('Sincronize ou resolva as alterações pendentes antes de sair.')
    await api('logout',{})
    await write(session.user.id,empty())
    setAccount({ ...session,user:null })
  }
  async function deleteLocalAccount() {
    await write(session.user.id,empty())
    setAccount({ ...session,user:null })
  }
  return { session,setAccount,scopeId,ready:scope.current===scopeId,status:online ? status : 'Offline',online,issue,queue:snapshot.queue.length,records:snapshot.records.filter(x => !x.deleted),conflicts:snapshot.conflicts,save,saveBatch,sync,logout,deleteLocalAccount,resolveConflict,migrateLocal }
}
