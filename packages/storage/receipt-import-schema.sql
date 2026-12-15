-- Only verified source hashes and mapping, not raw supplier files.
CREATE TABLE receipt_import_evidence(receipt_id TEXT PRIMARY KEY REFERENCES receipts(id),source_hash TEXT NOT NULL,mapping_json TEXT NOT NULL CHECK(json_valid(mapping_json)),row_count INTEGER NOT NULL CHECK(row_count>0));
CREATE TRIGGER receipt_import_no_update BEFORE UPDATE ON receipt_import_evidence BEGIN SELECT RAISE(ABORT,'immutable import'); END;
CREATE TRIGGER receipt_import_no_delete BEFORE DELETE ON receipt_import_evidence BEGIN SELECT RAISE(ABORT,'immutable import'); END;
