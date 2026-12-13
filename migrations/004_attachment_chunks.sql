ALTER TABLE attachments RENAME TO attachments_legacy;
DROP INDEX attachment_record;
CREATE TABLE attachments (
  id TEXT PRIMARY KEY, record_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
  name TEXT NOT NULL, type TEXT NOT NULL, size INTEGER NOT NULL CHECK(size >= 0)
) STRICT;
CREATE INDEX attachment_record ON attachments(record_id);
CREATE TABLE attachment_chunks (
  attachment_id TEXT NOT NULL REFERENCES attachments(id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL CHECK(chunk_index >= 0),
  data BLOB NOT NULL CHECK(length(data) BETWEEN 1 AND 524288),
  PRIMARY KEY(attachment_id,chunk_index)
) STRICT;
INSERT INTO attachments(id,record_id,name,type,size)
  SELECT id,record_id,name,type,length(data) FROM attachments_legacy;
WITH RECURSIVE parts(id,idx,offset,size) AS (
  SELECT id,0,1,length(data) FROM attachments_legacy WHERE length(data)>0
  UNION ALL
  SELECT id,idx+1,offset+524288,size FROM parts WHERE offset+524288<=size
)
INSERT INTO attachment_chunks(attachment_id,chunk_index,data)
  SELECT parts.id,parts.idx,substr(a.data,parts.offset,524288)
  FROM parts JOIN attachments_legacy a ON a.id=parts.id;
DROP TABLE attachments_legacy;
