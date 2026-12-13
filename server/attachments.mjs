export const ATTACHMENT_CHUNK_BYTES = 512 * 1024
export function writeAttachment(db,meta,bytes) {
  db.prepare('INSERT INTO attachments(id,record_id,name,type,size) VALUES(?,?,?,?,?)')
    .run(meta.id,meta.record_id,meta.name,meta.type,bytes.length)
  const insert = db.prepare('INSERT INTO attachment_chunks(attachment_id,chunk_index,data) VALUES(?,?,?)')
  for (let offset=0,index=0;offset<bytes.length;offset+=ATTACHMENT_CHUNK_BYTES,index++) {
    insert.run(meta.id,index,bytes.subarray(offset,offset+ATTACHMENT_CHUNK_BYTES))
  }
}
export function readAttachment(db,meta) {
  const rows = db.prepare('SELECT chunk_index,data FROM attachment_chunks WHERE attachment_id=? ORDER BY chunk_index').all(meta.id)
  if (rows.some((row,index)=>row.chunk_index!==index)) throw new Error('Anexo incompleto')
  const bytes = Buffer.concat(rows.map(row=>Buffer.from(row.data)))
  if (bytes.length!==meta.size) throw new Error('Anexo incompleto')
  return bytes
}
