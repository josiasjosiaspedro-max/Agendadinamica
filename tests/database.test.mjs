import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { createNodeDatabase,createDurableDatabase,migrateDurableDatabase } from '../server/database.mjs'
import { readFileSync } from 'node:fs'

test('Node database boundary preserves rollback, changes and byte counts',()=>{
  const raw=new DatabaseSync(':memory:')
  try {
    raw.exec('CREATE TABLE items(id INTEGER PRIMARY KEY,value TEXT)')
    const db=createNodeDatabase(raw)
    db.transaction(()=>db.prepare('INSERT INTO items VALUES(?,?)').run(1,'a'))
    assert.throws(()=>db.transaction(()=>{db.prepare('DELETE FROM items').run();throw Error('rollback')}),/rollback/)
    assert.equal(db.prepare('SELECT count(*) n FROM items').get().n,1)
    assert.ok(db.dbBytes()>0)
  } finally {raw.close()}
})

// SQLite-backed test double exercising the Cloudflare adapter contract;
// not a test on the real Cloudflare runtime.
test('Durable adapter handles schema migration, binary bindings and rollback',()=>{
  const raw=new DatabaseSync(':memory:')
  raw.exec('PRAGMA foreign_keys=ON')
  const node=createNodeDatabase(raw)
  const storage={
    sql:{
      get databaseSize(){return node.dbBytes()},
      exec(statement,...values){
        let rows=[]
        if (values.length || /^\s*(SELECT|INSERT|DELETE|UPDATE)\b/i.test(statement.trim()) && !statement.includes(';')) {
          const s=raw.prepare(statement)
          if (/^\s*SELECT\b/i.test(statement)) rows=s.all(...values.map(x=>x instanceof ArrayBuffer?new Uint8Array(x):x))
          else s.run(...values.map(x=>x instanceof ArrayBuffer?new Uint8Array(x):x))
        } else raw.exec(statement)
        return {toArray:()=>rows,one:()=>{assert.equal(rows.length,1);return rows[0]},[Symbol.iterator]:()=>rows[Symbol.iterator]()}
      }
    },
    transactionSync:node.transaction
  }
  try {
    const migrations=[1,2,3,4].map((version,i)=>({version,sql:readFileSync(new URL('../migrations/'+['001_initial.sql','002_usage.sql','003_calendar_google.sql','004_attachment_chunks.sql'][i],import.meta.url),'utf8')}))
    const db=migrateDurableDatabase(storage,migrations)
    migrateDurableDatabase(storage,migrations)
    assert.equal(db.prepare('SELECT count(*) n FROM fluyr_schema').get().n,4)
    assert.equal(db.prepare('INSERT INTO users(id,email,name,created_at) VALUES(?,?,?,?)').run('u','u@example.test','U',0).changes,1)
    db.prepare('INSERT INTO records VALUES(?,?,?,?,?,?)').run('r','u','{}',1,0,0)
    db.prepare('INSERT INTO attachments VALUES(?,?,?,?,?)').run('a','r','a.bin','application/octet-stream',3)
    const slice=Buffer.from([9,1,2,3,9]).subarray(1,4)
    db.prepare('INSERT INTO attachment_chunks VALUES(?,?,?)').run('a',0,slice)
    assert.deepEqual(Buffer.from(db.prepare('SELECT data FROM attachment_chunks').get().data),Buffer.from([1,2,3]))
    assert.throws(()=>migrateDurableDatabase(storage,[{version:5,sql:'CREATE TABLE fail(x); INSERT INTO missing VALUES(1);'}]))
    assert.equal(db.prepare("SELECT count(*) n FROM sqlite_master WHERE name='fail'").get().n,0)
    assert.equal(db.prepare('SELECT count(*) n FROM fluyr_schema').get().n,4)
    assert.equal(db.prepare('DELETE FROM users WHERE id=?').run('u').changes,1)
    assert.equal(db.prepare('SELECT count(*) n FROM attachment_chunks').get().n,0)
  } finally {raw.close()}
})
