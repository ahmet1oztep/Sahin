-- Local delivery journal; exact payload retained until acknowledged.
CREATE TABLE stock_transfers(store_id TEXT NOT NULL REFERENCES stores(id),revision INTEGER NOT NULL,json TEXT CHECK(json IS NULL OR json_valid(json)),digest TEXT NOT NULL,created_at TEXT NOT NULL,PRIMARY KEY(store_id,revision),FOREIGN KEY(store_id,revision) REFERENCES stock_export_revisions(store_id,revision));
CREATE TABLE stock_transfer_state(store_id TEXT NOT NULL,revision INTEGER NOT NULL,state TEXT NOT NULL CHECK(state IN('pending','sent','superseded')),attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts>=0),next_at TEXT NOT NULL,last_error TEXT,PRIMARY KEY(store_id,revision),FOREIGN KEY(store_id,revision) REFERENCES stock_transfers(store_id,revision));
CREATE TABLE daily_stock_exports(store_id TEXT NOT NULL REFERENCES stores(id),business_date TEXT NOT NULL,revision INTEGER NOT NULL,csv TEXT NOT NULL,created_at TEXT NOT NULL,PRIMARY KEY(store_id,business_date),FOREIGN KEY(store_id,revision) REFERENCES stock_transfers(store_id,revision));
CREATE TRIGGER stock_transfer_immutable BEFORE UPDATE ON stock_transfers WHEN NOT (OLD.json IS NOT NULL AND NEW.json IS NULL AND NEW.store_id=OLD.store_id AND NEW.revision=OLD.revision AND NEW.digest=OLD.digest AND NEW.created_at=OLD.created_at AND OLD.revision<(SELECT MAX(revision) FROM stock_transfers WHERE store_id=OLD.store_id) AND EXISTS(SELECT 1 FROM stock_transfer_state WHERE store_id=OLD.store_id AND revision=OLD.revision AND state!='pending')) BEGIN SELECT RAISE(ABORT,'immutable transfer'); END;
CREATE TRIGGER stock_transfer_no_delete BEFORE DELETE ON stock_transfers BEGIN SELECT RAISE(ABORT,'immutable transfer'); END;

CREATE TABLE stock_delivery_gate(store_id TEXT PRIMARY KEY REFERENCES stores(id),attempts INTEGER NOT NULL DEFAULT 0,next_at TEXT NOT NULL,claim_token TEXT,lease_until TEXT);

-- A daily archive survives supersession of the real-time snapshot and restarts.
CREATE TABLE IF NOT EXISTS daily_workbook_queue(
 store_id TEXT NOT NULL REFERENCES stores(id),
 business_date TEXT NOT NULL,
 revision INTEGER NOT NULL CHECK(revision>0),
 snapshot_json TEXT NOT NULL CHECK(json_valid(snapshot_json)),
 archived_revision INTEGER NOT NULL DEFAULT 0,
 sent_revision INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(store_id,business_date)
);
