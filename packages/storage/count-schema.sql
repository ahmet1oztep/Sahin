-- Counts are evidence, decisions are separate immutable records.
CREATE TABLE count_evidence(
 count_id TEXT PRIMARY KEY REFERENCES stock_counts(id),lot_version INTEGER NOT NULL CHECK(lot_version>0),
 scope_kind TEXT NOT NULL CHECK(scope_kind IN('unallocated','location','whole','held')),location_code TEXT,
 counted_by TEXT NOT NULL REFERENCES staff(id),request_hash TEXT NOT NULL,
 CHECK((scope_kind='location')=(location_code IS NOT NULL)));
CREATE TABLE count_decisions(
 count_id TEXT PRIMARY KEY REFERENCES count_evidence(count_id),decision TEXT NOT NULL CHECK(decision IN('matched','approved','rejected','superseded')),
 actor_id TEXT NOT NULL REFERENCES staff(id),at_utc TEXT NOT NULL,reason_code TEXT NOT NULL,
 event_id TEXT UNIQUE REFERENCES stock_events(id),CHECK((decision='approved')=(event_id IS NOT NULL)));
CREATE TRIGGER count_decision_event BEFORE INSERT ON count_decisions WHEN NEW.decision='approved' AND NOT EXISTS(
 SELECT 1 FROM stock_counts c JOIN stock_events e ON e.id=NEW.event_id WHERE c.id=NEW.count_id AND e.lot_id=c.lot_id AND e.kind='ADJUSTMENT' AND e.delta=c.physical_qty-c.recorded_qty
) BEGIN SELECT RAISE(ABORT,'wrong count adjustment'); END;
CREATE TRIGGER count_no_update BEFORE UPDATE ON stock_counts BEGIN SELECT RAISE(ABORT,'immutable count'); END;
CREATE TRIGGER count_no_delete BEFORE DELETE ON stock_counts BEGIN SELECT RAISE(ABORT,'immutable count'); END;
CREATE TRIGGER evidence_no_update BEFORE UPDATE ON count_evidence BEGIN SELECT RAISE(ABORT,'immutable evidence'); END;
CREATE TRIGGER evidence_no_delete BEFORE DELETE ON count_evidence BEGIN SELECT RAISE(ABORT,'immutable evidence'); END;
CREATE TRIGGER decision_no_update BEFORE UPDATE ON count_decisions BEGIN SELECT RAISE(ABORT,'immutable decision'); END;
CREATE TRIGGER decision_no_delete BEFORE DELETE ON count_decisions BEGIN SELECT RAISE(ABORT,'immutable decision'); END;
CREATE TABLE correction_commands(id TEXT PRIMARY KEY,lot_id TEXT NOT NULL REFERENCES lots(id),request_hash TEXT NOT NULL,event_id TEXT NOT NULL UNIQUE REFERENCES stock_events(id));
CREATE TRIGGER correction_command_no_update BEFORE UPDATE ON correction_commands BEGIN SELECT RAISE(ABORT,'immutable correction command'); END;
CREATE TRIGGER correction_command_no_delete BEFORE DELETE ON correction_commands BEGIN SELECT RAISE(ABORT,'immutable correction command'); END;

CREATE TRIGGER count_matched_guard BEFORE INSERT ON count_decisions WHEN NEW.decision='matched' AND NOT EXISTS(SELECT 1 FROM stock_counts WHERE id=NEW.count_id AND recorded_qty=physical_qty) BEGIN SELECT RAISE(ABORT,'not matched'); END;
