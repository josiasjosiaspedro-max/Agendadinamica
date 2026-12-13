CREATE TABLE users (
  id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, password TEXT,
  verified INTEGER NOT NULL DEFAULT 0, role TEXT NOT NULL DEFAULT 'user', created_at INTEGER NOT NULL
) STRICT;
CREATE TABLE sessions (
  token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device TEXT NOT NULL, last_seen INTEGER NOT NULL, expires INTEGER NOT NULL
) STRICT;
CREATE INDEX sessions_user ON sessions(user_id);
CREATE TABLE auth_tokens (
  token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL, expires INTEGER NOT NULL
) STRICT;
CREATE TABLE records (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  data TEXT NOT NULL CHECK(json_valid(data)), version INTEGER NOT NULL, deleted INTEGER NOT NULL, updated_at INTEGER NOT NULL
) STRICT;
CREATE INDEX records_user ON records(user_id, deleted);
CREATE TABLE mutations (
  id TEXT NOT NULL, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  response TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY(user_id, id)
) STRICT;
CREATE TABLE shares (
  id TEXT PRIMARY KEY, resource TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
  email TEXT NOT NULL, permission TEXT NOT NULL CHECK(permission IN ('view','edit','admin')),
  token TEXT UNIQUE, accepted INTEGER NOT NULL DEFAULT 0, UNIQUE(resource,email)
) STRICT;
CREATE INDEX shares_email ON shares(email,accepted);
CREATE TABLE activity (
  id INTEGER PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  record_id TEXT NOT NULL, title TEXT NOT NULL, action TEXT NOT NULL, at INTEGER NOT NULL
) STRICT;
CREATE INDEX activity_user ON activity(user_id, at DESC);
CREATE TABLE devices (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_id TEXT NOT NULL REFERENCES sessions(token) ON DELETE CASCADE, label TEXT NOT NULL, subscription TEXT NOT NULL,
  endpoint TEXT NOT NULL UNIQUE, enabled INTEGER NOT NULL DEFAULT 1
) STRICT;
CREATE INDEX devices_user ON devices(user_id,enabled);
CREATE TABLE notifications (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  record_id TEXT REFERENCES records(id) ON DELETE CASCADE, occurrence TEXT NOT NULL, due INTEGER NOT NULL,
  payload TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'pending', read INTEGER NOT NULL DEFAULT 0
) STRICT;
CREATE INDEX notifications_due ON notifications(state,due);
CREATE INDEX notifications_user ON notifications(user_id,due DESC);
CREATE TABLE deliveries (
  notification_id TEXT NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE, attempts INTEGER NOT NULL DEFAULT 0,
  state TEXT NOT NULL DEFAULT 'pending', retry_at INTEGER NOT NULL DEFAULT 0, code INTEGER,
  PRIMARY KEY(notification_id,device_id)
) STRICT;
CREATE TABLE attachments (
  id TEXT PRIMARY KEY, record_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE, name TEXT NOT NULL,
  type TEXT NOT NULL, data BLOB NOT NULL
) STRICT;
CREATE INDEX attachment_record ON attachments(record_id);
