-- Receiving contracts / Mal kabul / Wareneingang. Apply after governance-schema.sql.
CREATE TABLE receipts(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id),supplier_id TEXT NOT NULL REFERENCES suppliers(id),external_ref TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN('draft','review','closed','cancelled')),version INTEGER NOT NULL DEFAULT 1 CHECK(version>0),UNIQUE(store_id,supplier_id,external_ref));
CREATE TABLE receipt_lines(id TEXT PRIMARY KEY,receipt_id TEXT NOT NULL REFERENCES receipts(id),product_id TEXT NOT NULL REFERENCES products(id),lot_id TEXT REFERENCES lots(id),expected_qty INTEGER CHECK(expected_qty>0),received_qty INTEGER CHECK(received_qty>=0),status TEXT NOT NULL CHECK(status IN('draft','blocked','review','accepted','rejected')),stock_event_id TEXT UNIQUE REFERENCES stock_events(id),version INTEGER NOT NULL DEFAULT 1 CHECK(version>0),CHECK(status!='accepted' OR (lot_id IS NOT NULL AND stock_event_id IS NOT NULL AND received_qty>0)));
CREATE TABLE logistics_units(store_id TEXT NOT NULL REFERENCES stores(id),sscc TEXT NOT NULL,receipt_id TEXT NOT NULL REFERENCES receipts(id),PRIMARY KEY(store_id,sscc));
CREATE TRIGGER logistics_store_check BEFORE INSERT ON logistics_units WHEN NOT EXISTS(SELECT 1 FROM receipts WHERE id=NEW.receipt_id AND store_id=NEW.store_id) BEGIN SELECT RAISE(ABORT,'wrong store'); END;
CREATE TRIGGER receipt_line_scope_insert BEFORE INSERT ON receipt_lines WHEN NEW.lot_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM lots l JOIN receipts r ON r.store_id=l.store_id WHERE r.id=NEW.receipt_id AND l.id=NEW.lot_id AND l.product_id=NEW.product_id) BEGIN SELECT RAISE(ABORT,'wrong lot'); END;
CREATE TRIGGER receipt_line_scope_update BEFORE UPDATE ON receipt_lines WHEN NEW.lot_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM lots l JOIN receipts r ON r.store_id=l.store_id WHERE r.id=NEW.receipt_id AND l.id=NEW.lot_id AND l.product_id=NEW.product_id) BEGIN SELECT RAISE(ABORT,'wrong lot'); END;
CREATE TABLE incidents(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id),receipt_id TEXT REFERENCES receipts(id),code TEXT NOT NULL,severity TEXT NOT NULL CHECK(severity IN('warning','critical')),route TEXT NOT NULL CHECK(route IN('local','review','manager','security')),status TEXT NOT NULL CHECK(status IN('detected','investigating','awaiting_approval','resolved','rejected')),opened_by TEXT NOT NULL REFERENCES staff(id),opened_at TEXT NOT NULL,version INTEGER NOT NULL CHECK(version>0),source_kind TEXT NOT NULL DEFAULT 'receipt' CHECK(source_kind IN('receipt','sale','campaign','count','integration')),source_id TEXT,CHECK((source_kind='receipt' AND receipt_id IS NOT NULL AND (source_id IS NULL OR source_id=receipt_id)) OR (source_kind!='receipt' AND receipt_id IS NULL AND source_id IS NOT NULL)));
CREATE INDEX incident_queue ON incidents(store_id,status,route);
CREATE TABLE incident_events(id TEXT PRIMARY KEY,incident_id TEXT NOT NULL REFERENCES incidents(id),actor_id TEXT NOT NULL REFERENCES staff(id),at_utc TEXT NOT NULL,from_status TEXT,to_status TEXT NOT NULL,reason_code TEXT NOT NULL,version INTEGER NOT NULL,UNIQUE(incident_id,version));
CREATE TRIGGER incident_event_no_update BEFORE UPDATE ON incident_events BEGIN SELECT RAISE(ABORT,'immutable incident'); END;
CREATE TRIGGER incident_event_no_delete BEFORE DELETE ON incident_events BEGIN SELECT RAISE(ABORT,'immutable incident'); END;
CREATE TABLE stock_corrections(event_id TEXT PRIMARY KEY REFERENCES stock_events(id),original_event_id TEXT NOT NULL REFERENCES stock_events(id),actor_id TEXT NOT NULL REFERENCES staff(id),reason_code TEXT NOT NULL,CHECK(event_id!=original_event_id));
CREATE TABLE lot_locations(lot_id TEXT NOT NULL REFERENCES lots(id),location_code TEXT NOT NULL,qty INTEGER NOT NULL CHECK(qty>=0),PRIMARY KEY(lot_id,location_code));
CREATE TABLE integration_outbox(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id),event_type TEXT NOT NULL,aggregate_id TEXT NOT NULL,payload_json TEXT NOT NULL CHECK(json_valid(payload_json)),state TEXT NOT NULL CHECK(state IN('pending','sent','failed')),attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts>=0),created_at TEXT NOT NULL);

-- Exact movement-to-receipt association and scope.
CREATE TRIGGER receipt_event_insert BEFORE INSERT ON receipt_lines WHEN NEW.status='accepted' AND NOT EXISTS(SELECT 1 FROM stock_events e WHERE e.id=NEW.stock_event_id AND e.lot_id=NEW.lot_id AND e.kind='RECEIPT' AND e.delta=NEW.received_qty) BEGIN SELECT RAISE(ABORT,'receipt event mismatch'); END;
CREATE TRIGGER receipt_event_update BEFORE UPDATE ON receipt_lines WHEN NEW.status='accepted' AND NOT EXISTS(SELECT 1 FROM stock_events e WHERE e.id=NEW.stock_event_id AND e.lot_id=NEW.lot_id AND e.kind='RECEIPT' AND e.delta=NEW.received_qty) BEGIN SELECT RAISE(ABORT,'receipt event mismatch'); END;
CREATE TRIGGER receipt_line_accepted_immutable BEFORE UPDATE ON receipt_lines WHEN OLD.status='accepted' BEGIN SELECT RAISE(ABORT,'accepted receipt immutable'); END;
CREATE TRIGGER receipt_line_accepted_no_delete BEFORE DELETE ON receipt_lines WHEN OLD.status='accepted' BEGIN SELECT RAISE(ABORT,'accepted receipt immutable'); END;
CREATE TRIGGER receipt_scope_immutable BEFORE UPDATE OF store_id,supplier_id,external_ref ON receipts BEGIN SELECT RAISE(ABORT,'immutable receipt identity'); END;
CREATE TRIGGER incident_store_insert BEFORE INSERT ON incidents WHEN NEW.source_kind='receipt' AND NOT EXISTS(SELECT 1 FROM receipts r WHERE r.id=NEW.receipt_id AND r.store_id=NEW.store_id) BEGIN SELECT RAISE(ABORT,'incident store mismatch'); END;
CREATE TRIGGER incident_scope_immutable BEFORE UPDATE OF store_id,receipt_id,source_kind,source_id ON incidents BEGIN SELECT RAISE(ABORT,'immutable incident scope'); END;
CREATE TRIGGER correction_event_insert BEFORE INSERT ON stock_corrections WHEN NOT EXISTS(SELECT 1 FROM stock_events e JOIN stock_events o ON o.lot_id=e.lot_id WHERE e.id=NEW.event_id AND o.id=NEW.original_event_id AND e.kind='ADJUSTMENT') BEGIN SELECT RAISE(ABORT,'correction event mismatch'); END;
CREATE TRIGGER correction_no_update BEFORE UPDATE ON stock_corrections BEGIN SELECT RAISE(ABORT,'immutable correction'); END;
CREATE TRIGGER correction_no_delete BEFORE DELETE ON stock_corrections BEGIN SELECT RAISE(ABORT,'immutable correction'); END;

-- Approval snapshots are immutable; the future transaction service reads them by ID.
CREATE TABLE receipt_approvals(
 id TEXT PRIMARY KEY,receipt_id TEXT NOT NULL REFERENCES receipts(id),line_id TEXT NOT NULL REFERENCES receipt_lines(id),
 approved_by TEXT NOT NULL REFERENCES staff(id),receipt_version INTEGER NOT NULL CHECK(receipt_version>0),
 line_version INTEGER NOT NULL CHECK(line_version>0),approved_on TEXT NOT NULL,
 snapshot_json TEXT NOT NULL CHECK(json_valid(snapshot_json)),observation_id TEXT UNIQUE REFERENCES receipt_observations(id));
CREATE TRIGGER receipt_approval_scope BEFORE INSERT ON receipt_approvals WHEN NOT EXISTS(SELECT 1 FROM receipt_lines l JOIN receipts r ON r.id=l.receipt_id WHERE l.id=NEW.line_id AND r.id=NEW.receipt_id AND l.version=NEW.line_version AND r.version=NEW.receipt_version) BEGIN SELECT RAISE(ABORT,'stale approval'); END;
CREATE TRIGGER receipt_approval_no_update BEFORE UPDATE ON receipt_approvals BEGIN SELECT RAISE(ABORT,'immutable approval'); END;
CREATE TRIGGER receipt_approval_no_delete BEFORE DELETE ON receipt_approvals BEGIN SELECT RAISE(ABORT,'immutable approval'); END;

-- Trusted, versioned receipt expectations; no client-supplied catalog snapshot.
CREATE TABLE receipt_expectations(
 line_id TEXT NOT NULL REFERENCES receipt_lines(id),line_version INTEGER NOT NULL CHECK(line_version>0),
 expected_json TEXT NOT NULL CHECK(json_valid(expected_json)),PRIMARY KEY(line_id,line_version));
CREATE TRIGGER receipt_expectation_no_update BEFORE UPDATE ON receipt_expectations BEGIN SELECT RAISE(ABORT,'immutable expectation'); END;
CREATE TRIGGER receipt_expectation_no_delete BEFORE DELETE ON receipt_expectations BEGIN SELECT RAISE(ABORT,'immutable expectation'); END;
CREATE TABLE receipt_postings(
 line_id TEXT PRIMARY KEY REFERENCES receipt_lines(id),event_id TEXT NOT NULL UNIQUE REFERENCES stock_events(id),
 request_hash TEXT NOT NULL,observed_json TEXT NOT NULL CHECK(json_valid(observed_json)),
 approval_id TEXT REFERENCES receipt_approvals(id),posted_by TEXT NOT NULL REFERENCES staff(id),posted_at TEXT NOT NULL);
CREATE TRIGGER receipt_posting_no_update BEFORE UPDATE ON receipt_postings BEGIN SELECT RAISE(ABORT,'immutable posting'); END;
CREATE TRIGGER receipt_posting_no_delete BEFORE DELETE ON receipt_postings BEGIN SELECT RAISE(ABORT,'immutable posting'); END;

-- Catalog settings and supplier-document snapshots.
CREATE TABLE receiving_profiles(
 product_id TEXT PRIMARY KEY REFERENCES products(id),date_kind TEXT NOT NULL CHECK(date_kind IN('MHD','USE','NONE','UNKNOWN')),
 case_gtin TEXT,units_per_case INTEGER CHECK(units_per_case IS NULL OR (typeof(units_per_case)='integer' AND units_per_case>0)),
 last_cost_cents INTEGER CHECK(last_cost_cents IS NULL OR (typeof(last_cost_cents)='integer' AND last_cost_cents>=0)),vat_basis_points INTEGER CHECK(vat_basis_points IS NULL OR (typeof(vat_basis_points)='integer' AND vat_basis_points>=0)),
 CHECK((case_gtin IS NULL)=(units_per_case IS NULL)));
CREATE TABLE receipt_documents(receipt_id TEXT PRIMARY KEY REFERENCES receipts(id),content_hash TEXT NOT NULL,created_by TEXT NOT NULL REFERENCES staff(id),created_at TEXT NOT NULL);
CREATE TRIGGER receipt_document_no_update BEFORE UPDATE ON receipt_documents BEGIN SELECT RAISE(ABORT,'immutable document'); END;
CREATE TRIGGER receipt_document_no_delete BEFORE DELETE ON receipt_documents BEGIN SELECT RAISE(ABORT,'immutable document'); END;
CREATE TABLE receipt_rejections(line_id TEXT PRIMARY KEY REFERENCES receipt_lines(id),reason_code TEXT NOT NULL,decided_by TEXT NOT NULL REFERENCES staff(id),decided_at TEXT NOT NULL);
CREATE TRIGGER receipt_rejection_no_update BEFORE UPDATE ON receipt_rejections BEGIN SELECT RAISE(ABORT,'immutable rejection'); END;
CREATE TRIGGER receipt_rejection_no_delete BEFORE DELETE ON receipt_rejections BEGIN SELECT RAISE(ABORT,'immutable rejection'); END;
CREATE TABLE receipt_line_incidents(line_id TEXT NOT NULL REFERENCES receipt_lines(id),incident_id TEXT NOT NULL UNIQUE REFERENCES incidents(id),code TEXT NOT NULL,PRIMARY KEY(line_id,code));
CREATE INDEX receipt_lines_receipt ON receipt_lines(receipt_id);

-- Location allocation is a subset of the physical lot balance.
CREATE TABLE store_locations(store_id TEXT NOT NULL REFERENCES stores(id),code TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN('warehouse','shelf')),active INTEGER NOT NULL DEFAULT 1 CHECK(active IN(0,1)),PRIMARY KEY(store_id,code));
CREATE TRIGGER location_insert_guard BEFORE INSERT ON lot_locations WHEN typeof(NEW.qty)!='integer' OR NOT EXISTS(SELECT 1 FROM lots l JOIN store_locations s ON s.store_id=l.store_id AND s.code=NEW.location_code WHERE l.id=NEW.lot_id AND s.active=1) OR NEW.qty+COALESCE((SELECT SUM(qty) FROM lot_locations WHERE lot_id=NEW.lot_id),0)>(SELECT qty FROM lots WHERE id=NEW.lot_id) BEGIN SELECT RAISE(ABORT,'invalid location allocation'); END;
CREATE TRIGGER location_update_guard BEFORE UPDATE ON lot_locations WHEN NEW.lot_id!=OLD.lot_id OR NEW.location_code!=OLD.location_code OR typeof(NEW.qty)!='integer' OR NEW.qty+COALESCE((SELECT SUM(qty) FROM lot_locations WHERE lot_id=NEW.lot_id AND location_code!=OLD.location_code),0)>(SELECT qty FROM lots WHERE id=NEW.lot_id) BEGIN SELECT RAISE(ABORT,'invalid location allocation'); END;
CREATE TRIGGER lot_allocations_guard BEFORE UPDATE OF qty ON lots WHEN NEW.qty<COALESCE((SELECT SUM(qty) FROM lot_locations WHERE lot_id=OLD.id),0) BEGIN SELECT RAISE(ABORT,'allocated stock exceeds balance'); END;
CREATE TABLE warehouse_operations(
 id TEXT PRIMARY KEY,lot_id TEXT NOT NULL REFERENCES lots(id),kind TEXT NOT NULL CHECK(kind IN('move','dispose','supplier_return')),
 qty INTEGER NOT NULL CHECK(typeof(qty)='integer' AND qty>0),from_location TEXT,to_location TEXT,
 receipt_line_id TEXT REFERENCES receipt_lines(id),stock_event_id TEXT UNIQUE REFERENCES stock_events(id),
 reason_code TEXT NOT NULL,actor_id TEXT NOT NULL REFERENCES staff(id),at_utc TEXT NOT NULL,request_hash TEXT NOT NULL,
 CHECK((kind='move' AND stock_event_id IS NULL AND receipt_line_id IS NULL AND from_location IS NOT to_location) OR (kind='dispose' AND stock_event_id IS NOT NULL AND receipt_line_id IS NULL AND to_location IS NULL) OR (kind='supplier_return' AND stock_event_id IS NOT NULL AND receipt_line_id IS NOT NULL AND to_location IS NULL)));
CREATE INDEX warehouse_return_line ON warehouse_operations(receipt_line_id);
CREATE TRIGGER warehouse_operation_event BEFORE INSERT ON warehouse_operations WHEN NEW.kind!='move' AND NOT EXISTS(SELECT 1 FROM stock_events e WHERE e.id=NEW.stock_event_id AND e.lot_id=NEW.lot_id AND e.delta=-NEW.qty AND e.kind=CASE NEW.kind WHEN 'dispose' THEN 'DISPOSAL' ELSE 'SUPPLIER_RETURN' END) BEGIN SELECT RAISE(ABORT,'wrong disposition event'); END;
CREATE TRIGGER warehouse_return_scope BEFORE INSERT ON warehouse_operations WHEN NEW.kind='supplier_return' AND NOT EXISTS(SELECT 1 FROM receipt_lines l WHERE l.id=NEW.receipt_line_id AND l.status='accepted' AND l.lot_id=NEW.lot_id AND l.received_qty>=NEW.qty+COALESCE((SELECT SUM(qty) FROM warehouse_operations WHERE receipt_line_id=l.id AND kind='supplier_return'),0)) BEGIN SELECT RAISE(ABORT,'return exceeds receipt'); END;
CREATE TRIGGER warehouse_operation_no_update BEFORE UPDATE ON warehouse_operations BEGIN SELECT RAISE(ABORT,'immutable warehouse operation'); END;
CREATE TRIGGER warehouse_operation_no_delete BEFORE DELETE ON warehouse_operations BEGIN SELECT RAISE(ABORT,'immutable warehouse operation'); END;

-- Held inventory is physically present but cannot be sold or allocated to shelves.
CREATE TABLE stock_holds(id TEXT PRIMARY KEY,lot_id TEXT NOT NULL REFERENCES lots(id),qty INTEGER NOT NULL CHECK(typeof(qty)='integer' AND qty>0),reason_code TEXT NOT NULL,opened_by TEXT NOT NULL REFERENCES staff(id),opened_at TEXT NOT NULL);
CREATE TABLE stock_hold_releases(id TEXT PRIMARY KEY,hold_id TEXT NOT NULL REFERENCES stock_holds(id),qty INTEGER NOT NULL CHECK(typeof(qty)='integer' AND qty>0),actor_id TEXT NOT NULL REFERENCES staff(id),at_utc TEXT NOT NULL,reason_code TEXT NOT NULL);
CREATE VIEW lot_held AS SELECT h.lot_id,SUM(h.qty-COALESCE((SELECT SUM(r.qty) FROM stock_hold_releases r WHERE r.hold_id=h.id),0)) AS qty FROM stock_holds h GROUP BY h.lot_id;
CREATE TRIGGER hold_limit BEFORE INSERT ON stock_holds WHEN NEW.qty+COALESCE((SELECT qty FROM lot_held WHERE lot_id=NEW.lot_id),0)+COALESCE((SELECT SUM(qty) FROM lot_locations WHERE lot_id=NEW.lot_id),0)>(SELECT qty FROM lots WHERE id=NEW.lot_id) BEGIN SELECT RAISE(ABORT,'hold exceeds unallocated stock'); END;
CREATE TRIGGER hold_release_limit BEFORE INSERT ON stock_hold_releases WHEN NEW.qty+COALESCE((SELECT SUM(qty) FROM stock_hold_releases WHERE hold_id=NEW.hold_id),0)>(SELECT qty FROM stock_holds WHERE id=NEW.hold_id) BEGIN SELECT RAISE(ABORT,'release exceeds hold'); END;
CREATE TRIGGER hold_no_update BEFORE UPDATE ON stock_holds BEGIN SELECT RAISE(ABORT,'immutable hold'); END;
CREATE TRIGGER hold_no_delete BEFORE DELETE ON stock_holds BEGIN SELECT RAISE(ABORT,'immutable hold'); END;
CREATE TRIGGER release_no_update BEFORE UPDATE ON stock_hold_releases BEGIN SELECT RAISE(ABORT,'immutable release'); END;
CREATE TRIGGER release_no_delete BEFORE DELETE ON stock_hold_releases BEGIN SELECT RAISE(ABORT,'immutable release'); END;
CREATE TRIGGER held_balance_guard BEFORE UPDATE OF qty ON lots WHEN NEW.qty<COALESCE((SELECT qty FROM lot_held WHERE lot_id=OLD.id),0)+COALESCE((SELECT SUM(qty) FROM lot_locations WHERE lot_id=OLD.id),0) BEGIN SELECT RAISE(ABORT,'stock includes held units'); END;
CREATE TRIGGER held_location_insert BEFORE INSERT ON lot_locations WHEN NEW.qty+COALESCE((SELECT qty FROM lot_held WHERE lot_id=NEW.lot_id),0)+COALESCE((SELECT SUM(qty) FROM lot_locations WHERE lot_id=NEW.lot_id),0)>(SELECT qty FROM lots WHERE id=NEW.lot_id) BEGIN SELECT RAISE(ABORT,'held stock cannot be allocated'); END;
CREATE TRIGGER held_location_update BEFORE UPDATE ON lot_locations WHEN NEW.qty+COALESCE((SELECT qty FROM lot_held WHERE lot_id=NEW.lot_id),0)+COALESCE((SELECT SUM(qty) FROM lot_locations WHERE lot_id=NEW.lot_id AND location_code!=OLD.location_code),0)>(SELECT qty FROM lots WHERE id=NEW.lot_id) BEGIN SELECT RAISE(ABORT,'held stock cannot be allocated'); END;
CREATE VIEW stock_lot_snapshot AS SELECT l.*,COALESCE(h.qty,0) AS held_qty FROM lots l LEFT JOIN lot_held h ON h.lot_id=l.id;
CREATE TABLE hold_commands(id TEXT PRIMARY KEY,request_hash TEXT NOT NULL,lot_id TEXT NOT NULL REFERENCES lots(id),result_json TEXT NOT NULL CHECK(json_valid(result_json)));

CREATE TABLE receipt_observations(id TEXT PRIMARY KEY,line_id TEXT NOT NULL REFERENCES receipt_lines(id),
 seq INTEGER NOT NULL CHECK(seq>0),receipt_version INTEGER NOT NULL,line_version INTEGER NOT NULL,
 observed_json TEXT NOT NULL CHECK(json_valid(observed_json)),findings_json TEXT NOT NULL CHECK(json_valid(findings_json)),
 outcome TEXT NOT NULL CHECK(outcome IN('blocked','awaiting_approval','ready')),actor_id TEXT NOT NULL REFERENCES staff(id),at_utc TEXT NOT NULL,
 content_hash TEXT NOT NULL,UNIQUE(line_id,seq));
CREATE TRIGGER observation_no_update BEFORE UPDATE ON receipt_observations BEGIN SELECT RAISE(ABORT,'immutable observation'); END;
CREATE TRIGGER observation_no_delete BEFORE DELETE ON receipt_observations BEGIN SELECT RAISE(ABORT,'immutable observation'); END;
CREATE TRIGGER approval_observation_scope BEFORE INSERT ON receipt_approvals WHEN NEW.observation_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM receipt_observations o WHERE o.id=NEW.observation_id AND o.line_id=NEW.line_id AND o.receipt_version=NEW.receipt_version AND o.line_version=NEW.line_version AND o.outcome='awaiting_approval' AND o.seq=(SELECT MAX(seq) FROM receipt_observations WHERE line_id=o.line_id)) BEGIN SELECT RAISE(ABORT,'stale observation'); END;

CREATE TABLE receipt_line_splits(parent_line_id TEXT NOT NULL REFERENCES receipt_lines(id),child_line_id TEXT PRIMARY KEY REFERENCES receipt_lines(id),original_qty INTEGER NOT NULL CHECK(original_qty>0),actor_id TEXT NOT NULL REFERENCES staff(id),at_utc TEXT NOT NULL);
CREATE TRIGGER split_no_update BEFORE UPDATE ON receipt_line_splits BEGIN SELECT RAISE(ABORT,'immutable split'); END;
CREATE TRIGGER split_no_delete BEFORE DELETE ON receipt_line_splits BEGIN SELECT RAISE(ABORT,'immutable split'); END;
CREATE TABLE receipt_shortages(line_id TEXT PRIMARY KEY REFERENCES receipt_lines(id),qty INTEGER NOT NULL CHECK(qty>0),created_at TEXT NOT NULL);
CREATE TABLE shortage_fulfilments(shortage_line_id TEXT NOT NULL REFERENCES receipt_shortages(line_id),new_line_id TEXT PRIMARY KEY REFERENCES receipt_lines(id),qty INTEGER NOT NULL CHECK(qty>0),actor_id TEXT NOT NULL REFERENCES staff(id),at_utc TEXT NOT NULL);
CREATE TRIGGER shortage_fulfilment_guard BEFORE INSERT ON shortage_fulfilments WHEN NOT EXISTS(SELECT 1 FROM receipt_shortages s JOIN receipt_lines a ON a.id=s.line_id JOIN receipt_lines b ON b.id=NEW.new_line_id JOIN receipts ar ON ar.id=a.receipt_id JOIN receipts br ON br.id=b.receipt_id WHERE s.line_id=NEW.shortage_line_id AND a.product_id=b.product_id AND ar.store_id=br.store_id AND ar.supplier_id=br.supplier_id AND a.receipt_id!=b.receipt_id AND b.status='accepted' AND b.received_qty>=NEW.qty AND s.qty>=NEW.qty+COALESCE((SELECT SUM(qty) FROM shortage_fulfilments WHERE shortage_line_id=s.line_id),0)) BEGIN SELECT RAISE(ABORT,'invalid shortage fulfilment'); END;
CREATE TRIGGER fulfilment_no_update BEFORE UPDATE ON shortage_fulfilments BEGIN SELECT RAISE(ABORT,'immutable fulfilment'); END;
CREATE TRIGGER fulfilment_no_delete BEFORE DELETE ON shortage_fulfilments BEGIN SELECT RAISE(ABORT,'immutable fulfilment'); END;
CREATE VIEW open_receipt_shortages AS SELECT s.line_id,s.qty,s.qty-COALESCE((SELECT SUM(qty) FROM shortage_fulfilments WHERE shortage_line_id=s.line_id),0) AS remaining_qty FROM receipt_shortages s;
CREATE TABLE receipt_cost_evidence(event_id TEXT PRIMARY KEY REFERENCES stock_events(id),net_cost_cents INTEGER CHECK(net_cost_cents>=0),vat_basis_points INTEGER CHECK(vat_basis_points>=0),supplier_id TEXT NOT NULL REFERENCES suppliers(id));
CREATE TRIGGER receipt_cost_no_update BEFORE UPDATE ON receipt_cost_evidence BEGIN SELECT RAISE(ABORT,'immutable cost'); END;
CREATE TRIGGER receipt_cost_no_delete BEFORE DELETE ON receipt_cost_evidence BEGIN SELECT RAISE(ABORT,'immutable cost'); END;
