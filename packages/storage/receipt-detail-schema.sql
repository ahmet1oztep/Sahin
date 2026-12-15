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
