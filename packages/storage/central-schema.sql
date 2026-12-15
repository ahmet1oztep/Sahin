-- Separate central database; never shares the local inventory ledger.
PRAGMA foreign_keys=ON;
CREATE TABLE central_stores(id TEXT PRIMARY KEY,timezone TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1 CHECK(active IN(0,1)));
CREATE TABLE central_snapshots(store_id TEXT NOT NULL REFERENCES central_stores(id),revision INTEGER NOT NULL CHECK(revision>0),captured_at TEXT NOT NULL,received_at TEXT NOT NULL,digest TEXT NOT NULL,snapshot_json TEXT NOT NULL CHECK(json_valid(snapshot_json)),PRIMARY KEY(store_id,revision));
CREATE TRIGGER central_snapshot_no_update BEFORE UPDATE ON central_snapshots BEGIN SELECT RAISE(ABORT,'immutable snapshot'); END;
CREATE TRIGGER central_snapshot_no_delete BEFORE DELETE ON central_snapshots BEGIN SELECT RAISE(ABORT,'immutable snapshot'); END;

CREATE TABLE central_source_highwater(store_id TEXT NOT NULL REFERENCES central_stores(id),source_id TEXT NOT NULL,through_seq INTEGER NOT NULL CHECK(through_seq>=0),PRIMARY KEY(store_id,source_id));
