-- One authoritative POS feed per store; no payment or fiscal receipt generation.
CREATE TABLE pos_sources(store_id TEXT PRIMARY KEY REFERENCES stores(id),source_id TEXT NOT NULL,allocation_mode TEXT NOT NULL CHECK(allocation_mode IN('shelf_only','shelf_and_unallocated')),active INTEGER NOT NULL DEFAULT 1 CHECK(active IN(0,1)));
CREATE TABLE pos_events(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id),source_id TEXT NOT NULL,external_id TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN('sale','return')),occurred_at TEXT NOT NULL,received_at TEXT NOT NULL,actor_id TEXT NOT NULL REFERENCES staff(id),request_hash TEXT NOT NULL,payload_json TEXT NOT NULL CHECK(json_valid(payload_json)),UNIQUE(store_id,source_id,external_id));
CREATE TABLE pos_results(event_id TEXT PRIMARY KEY REFERENCES pos_events(id),status TEXT NOT NULL CHECK(status IN('posted','review')),reason_code TEXT,decided_at TEXT NOT NULL,CHECK((status='review')=(reason_code IS NOT NULL)));
CREATE TABLE pos_allocations(id TEXT PRIMARY KEY,event_id TEXT NOT NULL REFERENCES pos_events(id),line_ref TEXT NOT NULL,lot_id TEXT NOT NULL REFERENCES lots(id),qty INTEGER NOT NULL CHECK(typeof(qty)='integer' AND qty>0),location_code TEXT,lot_basis TEXT NOT NULL CHECK(lot_basis IN('confirmed','estimated')),stock_event_id TEXT NOT NULL UNIQUE REFERENCES stock_events(id));
CREATE TABLE pos_returns(id TEXT PRIMARY KEY,event_id TEXT NOT NULL REFERENCES pos_events(id),allocation_id TEXT NOT NULL REFERENCES pos_allocations(id),qty INTEGER NOT NULL CHECK(typeof(qty)='integer' AND qty>0),stock_event_id TEXT NOT NULL UNIQUE REFERENCES stock_events(id),hold_id TEXT NOT NULL UNIQUE REFERENCES stock_holds(id));
CREATE TRIGGER pos_allocation_scope BEFORE INSERT ON pos_allocations WHEN NOT EXISTS(SELECT 1 FROM pos_events p JOIN lots l ON l.store_id=p.store_id JOIN stock_events e ON e.lot_id=l.id WHERE p.id=NEW.event_id AND p.kind='sale' AND l.id=NEW.lot_id AND e.id=NEW.stock_event_id AND e.kind='SALE' AND e.delta=-NEW.qty) BEGIN SELECT RAISE(ABORT,'invalid POS allocation'); END;
CREATE TRIGGER pos_return_scope BEFORE INSERT ON pos_returns WHEN NOT EXISTS(SELECT 1 FROM pos_allocations a JOIN pos_events s ON s.id=a.event_id JOIN pos_events r ON r.store_id=s.store_id AND r.source_id=s.source_id JOIN stock_events e ON e.lot_id=a.lot_id JOIN stock_holds h ON h.lot_id=a.lot_id WHERE a.id=NEW.allocation_id AND r.id=NEW.event_id AND r.kind='return' AND e.id=NEW.stock_event_id AND e.kind='RETURN' AND e.delta=NEW.qty AND h.id=NEW.hold_id AND h.qty=NEW.qty AND a.qty>=NEW.qty+COALESCE((SELECT SUM(qty) FROM pos_returns WHERE allocation_id=a.id),0)) BEGIN SELECT RAISE(ABORT,'invalid POS return'); END;
CREATE TRIGGER pos_events_no_update BEFORE UPDATE ON pos_events BEGIN SELECT RAISE(ABORT,'immutable POS record'); END;
CREATE TRIGGER pos_events_no_delete BEFORE DELETE ON pos_events BEGIN SELECT RAISE(ABORT,'immutable POS record'); END;
CREATE TRIGGER pos_results_no_update BEFORE UPDATE ON pos_results BEGIN SELECT RAISE(ABORT,'immutable POS record'); END;
CREATE TRIGGER pos_results_no_delete BEFORE DELETE ON pos_results BEGIN SELECT RAISE(ABORT,'immutable POS record'); END;
CREATE TRIGGER pos_allocations_no_update BEFORE UPDATE ON pos_allocations BEGIN SELECT RAISE(ABORT,'immutable POS record'); END;
CREATE TRIGGER pos_allocations_no_delete BEFORE DELETE ON pos_allocations BEGIN SELECT RAISE(ABORT,'immutable POS record'); END;
CREATE TRIGGER pos_returns_no_update BEFORE UPDATE ON pos_returns BEGIN SELECT RAISE(ABORT,'immutable POS record'); END;
CREATE TRIGGER pos_returns_no_delete BEFORE DELETE ON pos_returns BEGIN SELECT RAISE(ABORT,'immutable POS record'); END;

-- Original result never changes; manager retries append immutable decisions.
CREATE TABLE pos_review_attempts(
 id TEXT PRIMARY KEY,event_id TEXT NOT NULL REFERENCES pos_events(id),revision INTEGER NOT NULL CHECK(typeof(revision)='integer' AND revision>0),
 actor_id TEXT NOT NULL REFERENCES staff(id),at_utc TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN('posted','review')),reason_code TEXT,
 UNIQUE(event_id,revision),CHECK((status='review')=(reason_code IS NOT NULL)));
CREATE TRIGGER pos_attempt_guard BEFORE INSERT ON pos_review_attempts WHEN
 NOT EXISTS(SELECT 1 FROM pos_results WHERE event_id=NEW.event_id AND status='review')
 OR EXISTS(SELECT 1 FROM pos_review_attempts WHERE event_id=NEW.event_id AND status='posted')
 OR NEW.revision!=1+COALESCE((SELECT MAX(revision) FROM pos_review_attempts WHERE event_id=NEW.event_id),0)
 BEGIN SELECT RAISE(ABORT,'invalid review revision'); END;
CREATE TRIGGER pos_attempt_no_update BEFORE UPDATE ON pos_review_attempts BEGIN SELECT RAISE(ABORT,'immutable review'); END;
CREATE TRIGGER pos_attempt_no_delete BEFORE DELETE ON pos_review_attempts BEGIN SELECT RAISE(ABORT,'immutable review'); END;
CREATE VIEW pos_current_results AS
 SELECT r.event_id,r.status,r.reason_code,r.decided_at,0 revision FROM pos_results r
 WHERE NOT EXISTS(SELECT 1 FROM pos_review_attempts a WHERE a.event_id=r.event_id)
 UNION ALL
 SELECT a.event_id,a.status,a.reason_code,a.at_utc,a.revision FROM pos_review_attempts a
 WHERE a.revision=(SELECT MAX(x.revision) FROM pos_review_attempts x WHERE x.event_id=a.event_id);

CREATE INDEX pos_allocations_event_line ON pos_allocations(event_id,line_ref);
CREATE INDEX pos_returns_allocation_qty ON pos_returns(allocation_id,qty);
