-- Additive migration. Does not modify the legacy entries or backups tables.
CREATE TABLE IF NOT EXISTS records (
 domain TEXT NOT NULL,
 record_key TEXT NOT NULL,
 revision INTEGER NOT NULL,
 payload TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 PRIMARY KEY(domain,record_key)
);
CREATE TABLE IF NOT EXISTS record_history (
 seq INTEGER PRIMARY KEY AUTOINCREMENT,
 operation_id TEXT NOT NULL UNIQUE,
 domain TEXT NOT NULL,
 record_key TEXT NOT NULL,
 revision INTEGER NOT NULL,
 payload TEXT NOT NULL,
 source TEXT NOT NULL,
 actor TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS record_history_entity ON record_history(domain,record_key,seq);
CREATE TRIGGER IF NOT EXISTS record_history_project AFTER INSERT ON record_history
BEGIN
 SELECT CASE WHEN NEW.revision != COALESCE((SELECT revision FROM records WHERE domain=NEW.domain AND record_key=NEW.record_key),0)+1 THEN RAISE(ABORT,'revision_conflict') END;
 INSERT INTO records(domain,record_key,revision,payload,updated_at) VALUES(NEW.domain,NEW.record_key,NEW.revision,NEW.payload,NEW.created_at)
 ON CONFLICT(domain,record_key) DO UPDATE SET revision=excluded.revision,payload=excluded.payload,updated_at=excluded.updated_at;
END;
CREATE TABLE IF NOT EXISTS record_backups (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 reason TEXT NOT NULL,
 payload TEXT NOT NULL
);
