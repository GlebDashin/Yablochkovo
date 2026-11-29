CREATE TABLE IF NOT EXISTS catalog_snapshots (
  cache_key TEXT PRIMARY KEY,
  checked_at INTEGER NOT NULL,
  payload TEXT NOT NULL
);
