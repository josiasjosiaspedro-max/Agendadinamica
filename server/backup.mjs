import { DatabaseSync, backup } from 'node:sqlite'
import { copyFileSync, mkdirSync, chmodSync } from 'node:fs'
import { resolve } from 'node:path'

const source=resolve(process.env.DATA_DIR || 'data')
const target=process.argv[2] && resolve(process.argv[2])
if (!target || target===source) throw new Error('Informe um diretório de destino diferente do diretório de dados.')
mkdirSync(target,{recursive:false,mode:0o700})
const database=new DatabaseSync(resolve(source,'fluyr.sqlite'),{readOnly:true})
try {
  await backup(database,resolve(target,'fluyr.sqlite'))
  chmodSync(resolve(target,'fluyr.sqlite'),0o600)
  copyFileSync(resolve(source,'vapid.json'),resolve(target,'vapid.json'))
  chmodSync(resolve(target,'vapid.json'),0o600)
  console.log('Backup concluído em '+target)
} finally { database.close() }
