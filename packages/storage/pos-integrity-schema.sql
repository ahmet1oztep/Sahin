-- Completeness evidence from trusted POS adapter; no network transport.
CREATE TABLE pos_sequence(event_id TEXT PRIMARY KEY REFERENCES pos_events(id),store_id TEXT NOT NULL REFERENCES stores(id),source_id TEXT NOT NULL,seq INTEGER NOT NULL CHECK(typeof(seq)='integer' AND seq>0),UNIQUE(store_id,source_id,seq));
CREATE TRIGGER pos_sequence_scope BEFORE INSERT ON pos_sequence WHEN NOT EXISTS(SELECT 1 FROM pos_events e WHERE e.id=NEW.event_id AND e.store_id=NEW.store_id AND e.source_id=NEW.source_id) BEGIN SELECT RAISE(ABORT,'wrong sequence scope'); END;
CREATE TABLE pos_checkpoints(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id),source_id TEXT NOT NULL,through_seq INTEGER NOT NULL CHECK(typeof(through_seq)='integer' AND through_seq>=0),checked_at TEXT NOT NULL,actor_id TEXT NOT NULL REFERENCES staff(id));
CREATE INDEX pos_checkpoint_latest ON pos_checkpoints(store_id,source_id,checked_at);
CREATE TABLE batch_uncertainty(store_id TEXT NOT NULL REFERENCES stores(id),product_id TEXT NOT NULL REFERENCES products(id),revision INTEGER NOT NULL CHECK(revision>0),PRIMARY KEY(store_id,product_id));
CREATE TABLE batch_verifications(id TEXT PRIMARY KEY,lot_id TEXT NOT NULL REFERENCES lots(id),lot_version INTEGER NOT NULL,uncertainty_revision INTEGER NOT NULL,qty INTEGER NOT NULL,actor_id TEXT NOT NULL REFERENCES staff(id),at_utc TEXT NOT NULL);
CREATE INDEX batch_verification_lookup ON batch_verifications(lot_id,lot_version,uncertainty_revision);
CREATE TABLE stock_export_revisions(store_id TEXT NOT NULL REFERENCES stores(id),revision INTEGER NOT NULL CHECK(revision>0),content_hash TEXT NOT NULL,created_at TEXT NOT NULL,PRIMARY KEY(store_id,revision));
CREATE TRIGGER pos_sequence_no_update BEFORE UPDATE ON pos_sequence BEGIN SELECT RAISE(ABORT,'immutable evidence'); END;
CREATE TRIGGER pos_sequence_no_delete BEFORE DELETE ON pos_sequence BEGIN SELECT RAISE(ABORT,'immutable evidence'); END;
CREATE TRIGGER pos_checkpoints_no_update BEFORE UPDATE ON pos_checkpoints BEGIN SELECT RAISE(ABORT,'immutable evidence'); END;
CREATE TRIGGER pos_checkpoints_no_delete BEFORE DELETE ON pos_checkpoints BEGIN SELECT RAISE(ABORT,'immutable evidence'); END;
CREATE TRIGGER batch_verifications_no_update BEFORE UPDATE ON batch_verifications BEGIN SELECT RAISE(ABORT,'immutable evidence'); END;
CREATE TRIGGER batch_verifications_no_delete BEFORE DELETE ON batch_verifications BEGIN SELECT RAISE(ABORT,'immutable evidence'); END;
CREATE TRIGGER stock_export_revisions_no_update BEFORE UPDATE ON stock_export_revisions BEGIN SELECT RAISE(ABORT,'immutable evidence'); END;
CREATE TRIGGER stock_export_revisions_no_delete BEFORE DELETE ON stock_export_revisions BEGIN SELECT RAISE(ABORT,'immutable evidence'); END;

-- Malformed finalized documents are retained as minimal, non-sensitive rejection evidence.
CREATE TABLE pos_rejections(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id),source_id TEXT NOT NULL,external_ref TEXT,sequence INTEGER,reason_code TEXT NOT NULL,actor_id TEXT NOT NULL REFERENCES staff(id),at_utc TEXT NOT NULL);
CREATE TRIGGER pos_rejection_no_update BEFORE UPDATE ON pos_rejections BEGIN SELECT RAISE(ABORT,'immutable rejection'); END;
CREATE TRIGGER pos_rejection_no_delete BEFORE DELETE ON pos_rejections BEGIN SELECT RAISE(ABORT,'immutable rejection'); END;
