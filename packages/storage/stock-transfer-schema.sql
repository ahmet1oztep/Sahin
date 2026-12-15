-- Local delivery journal; exact payload retained until acknowledged.
CREATE TABLE stock_transfers(store_id TEXT NOT NULL REFERENCES stores(id),revision INTEGER NOT NULL,json TEXT NOT NULL CHECK(json_valid(json)),digest TEXT NOT NULL,created_at TEXT NOT NULL,PRIMARY KEY(store_id,revision),FOREIGN KEY(store_id,revision) REFERENCES stock_export_revisions(store_id,revision));
CREATE TABLE stock_transfer_state(store_id TEXT NOT NULL,revision INTEGER NOT NULL,state TEXT NOT NULL CHECK(state IN('pending','sent','superseded')),attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts>=0),next_at TEXT NOT NULL,last_error TEXT,PRIMARY KEY(store_id,revision),FOREIGN KEY(store_id,revision) REFERENCES stock_transfers(store_id,revision));
CREATE TABLE daily_stock_exports(store_id TEXT NOT NULL REFERENCES stores(id),business_date TEXT NOT NULL,revision INTEGER NOT NULL,csv TEXT NOT NULL,created_at TEXT NOT NULL,PRIMARY KEY(store_id,business_date),FOREIGN KEY(store_id,revision) REFERENCES stock_transfers(store_id,revision));
CREATE TRIGGER stock_transfer_immutable BEFORE UPDATE ON stock_transfers BEGIN SELECT RAISE(ABORT,'immutable transfer'); END;
CREATE TRIGGER stock_transfer_no_delete BEFORE DELETE ON stock_transfers BEGIN SELECT RAISE(ABORT,'immutable transfer'); END;

CREATE TABLE stock_delivery_gate(store_id TEXT PRIMARY KEY REFERENCES stores(id),attempts INTEGER NOT NULL DEFAULT 0,next_at TEXT NOT NULL,claim_token TEXT,lease_until TEXT);
