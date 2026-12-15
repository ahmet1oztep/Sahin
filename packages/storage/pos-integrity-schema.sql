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

-- A count adjustment can settle at most one external event, without another stock movement.
CREATE TABLE pos_count_settlements(id TEXT PRIMARY KEY,event_id TEXT NOT NULL UNIQUE REFERENCES pos_events(id),count_id TEXT NOT NULL UNIQUE REFERENCES count_decisions(count_id),actor_id TEXT NOT NULL REFERENCES staff(id),at_utc TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>0));
CREATE TRIGGER pos_settlement_scope BEFORE INSERT ON pos_count_settlements WHEN NOT EXISTS(
 SELECT 1 FROM pos_events p JOIN pos_current_results r ON r.event_id=p.id
 JOIN stock_counts c ON c.id=NEW.count_id JOIN count_decisions d ON d.count_id=c.id JOIN lots l ON l.id=c.lot_id
 JOIN stock_events e ON e.id=d.event_id
 WHERE p.id=NEW.event_id AND p.kind='sale' AND r.status='review' AND NEW.revision=r.revision+1
 AND d.decision='approved' AND l.store_id=p.store_id AND e.delta<0 AND julianday(c.counted_at)>=julianday(p.occurred_at)
 AND json_array_length(p.payload_json,'$.lines')=1 AND -e.delta=json_extract(p.payload_json,'$.lines[0].quantity')
) BEGIN SELECT RAISE(ABORT,'invalid count settlement'); END;
CREATE TRIGGER pos_settlement_no_update BEFORE UPDATE ON pos_count_settlements BEGIN SELECT RAISE(ABORT,'immutable settlement'); END;
CREATE TRIGGER pos_settlement_no_delete BEFORE DELETE ON pos_count_settlements BEGIN SELECT RAISE(ABORT,'immutable settlement'); END;
DROP VIEW pos_current_results;
CREATE VIEW pos_current_results AS
 SELECT r.event_id,r.status,r.reason_code,r.decided_at,0 revision FROM pos_results r
 WHERE NOT EXISTS(SELECT 1 FROM pos_review_attempts a WHERE a.event_id=r.event_id)
 AND NOT EXISTS(SELECT 1 FROM pos_count_settlements s WHERE s.event_id=r.event_id)
 UNION ALL
 SELECT a.event_id,a.status,a.reason_code,a.at_utc,a.revision FROM pos_review_attempts a
 WHERE a.revision=(SELECT MAX(x.revision) FROM pos_review_attempts x WHERE x.event_id=a.event_id)
 AND NOT EXISTS(SELECT 1 FROM pos_count_settlements s WHERE s.event_id=a.event_id)
 UNION ALL
 SELECT s.event_id,'reconciled',NULL,s.at_utc,s.revision FROM pos_count_settlements s;
CREATE TRIGGER pos_attempt_after_settlement BEFORE INSERT ON pos_review_attempts WHEN EXISTS(SELECT 1 FROM pos_count_settlements WHERE event_id=NEW.event_id) BEGIN SELECT RAISE(ABORT,'already reconciled'); END;

CREATE INDEX pos_rejections_store_source ON pos_rejections(store_id,source_id,sequence);
