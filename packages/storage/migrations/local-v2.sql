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
