CREATE TABLE review_undo (
  log_id TEXT PRIMARY KEY REFERENCES review_logs(id) ON DELETE CASCADE,
  snapshot TEXT NOT NULL
);
INSERT INTO schema_migrations VALUES(4,strftime('%Y-%m-%dT%H:%M:%fZ','now'));
PRAGMA user_version=4;
