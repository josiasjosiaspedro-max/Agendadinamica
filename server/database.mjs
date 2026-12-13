// Shared synchronous database boundary. No runtime-specific globals are required.
export function createNodeDatabase(db) {
  return {
    prepare: sql=>db.prepare(sql),
    transaction(callback) {
      db.exec('BEGIN IMMEDIATE')
      try {
        const result=callback()
        if (result && typeof result.then==='function') throw new TypeError('Use uma transação síncrona.')
        db.exec('COMMIT')
        return result
      } catch (err) { db.exec('ROLLBACK'); throw err }
    },
    dbBytes:()=> (db.prepare('PRAGMA page_count').get().page_count-db.prepare('PRAGMA freelist_count').get().freelist_count)*db.prepare('PRAGMA page_size').get().page_size
  }
}

function binding(value) {
  if (value instanceof Uint8Array) return value.buffer.slice(value.byteOffset,value.byteOffset+value.byteLength)
  return value
}

// Adapter for SQLite-backed Durable Objects, not the asynchronous D1 API.
// Call only from a Durable Object instance, with its own private storage.
export function createDurableDatabase(storage) {
  const sql=storage.sql
  return {
    prepare(statement) {
      const execute=values=>sql.exec(statement,...values.map(binding))
      return {
        all:(...values)=>execute(values).toArray(),
        get:(...values)=>execute(values).toArray()[0],
        iterate:(...values)=>execute(values).toArray(),
        run(...values) {
          execute(values).toArray()
          // changes() excludes trigger and cascading writes, matching Node SQLite.
          return {changes:sql.exec('SELECT changes() AS n').one().n}
        }
      }
    },
    transaction(callback) {
      return storage.transactionSync(()=>{
        const result=callback()
        if (result && typeof result.then==='function') throw new TypeError('Use uma transação síncrona.')
        return result
      })
    },
    dbBytes:()=>sql.databaseSize
  }
}

// Cloud storage tracks schema versions in a table instead of PRAGMA user_version.
// A failed migration and its version update must roll back together.
export function migrateDurableDatabase(storage,migrations) {
  const db=createDurableDatabase(storage)
  storage.sql.exec('CREATE TABLE IF NOT EXISTS fluyr_schema (version INTEGER PRIMARY KEY)')
  for (const {version,sql} of [...migrations].sort((a,b)=>a.version-b.version)) {
    if (!Number.isSafeInteger(version) || version<1) throw new TypeError('Versão de migração inválida')
    db.transaction(()=>{
      if (db.prepare('SELECT version FROM fluyr_schema WHERE version=?').get(version)) return
      storage.sql.exec(sql)
      db.prepare('INSERT INTO fluyr_schema(version) VALUES(?)').run(version)
    })
  }
  return db
}
