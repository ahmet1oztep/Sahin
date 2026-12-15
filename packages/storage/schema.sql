-- SQLite-compatible local database foundation. No live DB deployed.
PRAGMA foreign_keys=ON;
CREATE TABLE stores(id TEXT PRIMARY KEY,name TEXT NOT NULL,timezone TEXT NOT NULL DEFAULT 'Europe/Berlin');
CREATE TABLE products(id TEXT PRIMARY KEY,gtin TEXT UNIQUE,internal_code TEXT UNIQUE,name_de TEXT NOT NULL,name_tr TEXT NOT NULL,price_cents INTEGER NOT NULL CHECK(price_cents>=0),image_ref TEXT,CHECK(gtin IS NOT NULL OR internal_code IS NOT NULL));
CREATE TABLE lots(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id),product_id TEXT NOT NULL REFERENCES products(id),lot_code TEXT NOT NULL,date_kind TEXT NOT NULL CHECK(date_kind IN ('MHD','USE','NONE','UNKNOWN')),expiry_date TEXT,qty INTEGER NOT NULL DEFAULT 0 CHECK(typeof(qty)='integer' AND qty>=0),version INTEGER NOT NULL DEFAULT 1 CHECK(typeof(version)='integer' AND version>=1),CHECK((date_kind IN('NONE','UNKNOWN') AND expiry_date IS NULL) OR (date_kind IN('MHD','USE') AND expiry_date IS NOT NULL AND length(expiry_date)=10 AND date(expiry_date,'+0 days') IS NOT NULL AND date(expiry_date,'+0 days')=expiry_date)),UNIQUE(store_id,product_id,lot_code));
CREATE INDEX lots_expiry ON lots(store_id,expiry_date);
CREATE TABLE stock_events(id TEXT PRIMARY KEY,lot_id TEXT NOT NULL REFERENCES lots(id),kind TEXT NOT NULL CHECK(kind IN ('RECEIPT','SALE','RETURN','ADJUSTMENT','DISPOSAL','SUPPLIER_RETURN')),delta INTEGER NOT NULL CHECK(typeof(delta)='integer' AND delta<>0),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, CHECK((kind IN ('RECEIPT','RETURN') AND delta>0) OR (kind IN ('SALE','DISPOSAL','SUPPLIER_RETURN') AND delta<0) OR kind='ADJUSTMENT'));
-- The stock balance and event are changed in the same statement transaction.
CREATE TRIGGER stock_apply AFTER INSERT ON stock_events BEGIN UPDATE lots SET qty=qty+NEW.delta,version=version+1 WHERE id=NEW.lot_id; END;
CREATE TRIGGER stock_no_update BEFORE UPDATE ON stock_events BEGIN SELECT RAISE(ABORT,'immutable event'); END;
CREATE TRIGGER stock_no_delete BEFORE DELETE ON stock_events BEGIN SELECT RAISE(ABORT,'immutable event'); END;
-- App must validate date policy, explicit lot, and actor access before inserting events.

-- Opening stock must be represented by an event.
CREATE TRIGGER lot_initial_zero BEFORE INSERT ON lots WHEN NEW.qty!=0 OR NEW.version!=1 BEGIN SELECT RAISE(ABORT,'opening balance requires event'); END;
CREATE TRIGGER lot_scope_immutable BEFORE UPDATE OF store_id,product_id,lot_code,date_kind,expiry_date ON lots BEGIN SELECT RAISE(ABORT,'immutable lot identity'); END;
CREATE TRIGGER lot_balance_guard BEFORE UPDATE OF qty,version ON lots WHEN NEW.qty!=COALESCE((SELECT SUM(delta) FROM stock_events WHERE lot_id=OLD.id),0) OR NEW.version!=OLD.version+1 BEGIN SELECT RAISE(ABORT,'balance must follow ledger'); END;

-- Cover ledger balance checks and lot-specific history without a table-wide scan.
CREATE INDEX stock_events_lot_delta ON stock_events(lot_id,delta);
CREATE INDEX stock_events_adjustment_lot_time ON stock_events(lot_id,created_at) WHERE kind='ADJUSTMENT';
