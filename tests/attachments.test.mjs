import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { readAttachment,writeAttachment,ATTACHMENT_CHUNK_BYTES } from '../server/attachments.mjs'
test('attachment migration, round trip and cascade',()=>{
  const db=new DatabaseSync(':memory:')
  try {
    db.exec('PRAGMA foreign_keys=ON')
    const migrate=name=>db.exec(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8'))
    migrate('001_initial.sql')
    migrate('002_usage.sql')
    migrate('003_calendar_google.sql')
    db.prepare('INSERT INTO users(id,email,name,created_at) VALUES(?,?,?,?)').run('user','user@example.test','User',0)
    db.prepare('INSERT INTO records VALUES(?,?,?,?,?,?)').run('record','user','{}',1,0,0)
    const legacy=randomBytes(3*1024*1024+7)
    db.prepare('INSERT INTO attachments VALUES(?,?,?,?,?)').run('legacy','record','legacy.pdf','application/pdf',legacy)
    db.exec('BEGIN')
    migrate('004_attachment_chunks.sql')
    db.exec('COMMIT')
    assert.deepEqual(readAttachment(db,db.prepare('SELECT * FROM attachments WHERE id=?').get('legacy')),legacy)
    const fresh=randomBytes(4*1024*1024)
    db.exec('BEGIN')
    writeAttachment(db,{id:'fresh',record_id:'record',name:'fresh.pdf',type:'application/pdf'},fresh)
    db.exec('COMMIT')
    assert.deepEqual(readAttachment(db,db.prepare('SELECT * FROM attachments WHERE id=?').get('fresh')),fresh)
    assert.ok(db.prepare('SELECT MAX(length(data)) AS n FROM attachment_chunks').get().n<=ATTACHMENT_CHUNK_BYTES)
    db.prepare('DELETE FROM attachments WHERE id=?').run('legacy')
    assert.equal(db.prepare('SELECT count(*) AS n FROM attachment_chunks WHERE attachment_id=?').get('legacy').n,0)
    db.prepare('DELETE FROM records WHERE id=?').run('record')
    assert.equal(db.prepare('SELECT count(*) AS n FROM attachment_chunks').get().n,0)
  } finally { db.close() }
})
