CREATE TABLE google_connections (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, credentials TEXT NOT NULL
) STRICT;
CREATE TABLE google_events (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, calendar_id TEXT NOT NULL, remote_id TEXT NOT NULL,
  record_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE, remote_version TEXT NOT NULL, local_version INTEGER NOT NULL,
  PRIMARY KEY(user_id,calendar_id,remote_id), UNIQUE(user_id,calendar_id,record_id)
) STRICT;
