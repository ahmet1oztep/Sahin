-- SQLite-compatible local database foundation. No live DB deployed.
PRAGMA foreign_keys=ON;
CREATE TABLE stores(id TEXT PRIMARY KEY,name TEXT NOT NULL,timezone TEXT NOT NULL DEFAULT 'Europe/Berlin');
CREATE TABLE products(id TEXT PRIMARY KEY,gtin TEXT UNIQUE NOT NULL,name_de TEXT NOT NULL,name_tr TEXT NOT NULL,price_cents INTEGER NOT NULL CHECK(price_cents>=0),image_ref TEXT);
CREATE TABLE lots(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id),product_id TEXT NOT NULL REFERENCES products(id),lot_code TEXT NOT NULL,date_kind TEXT NOT NULL CHECK(date_kind IN ('MHD','USE')),expiry_date TEXT NOT NULL CHECK(length(expiry_date)=10),qty INTEGER NOT NULL DEFAULT 0 CHECK(qty>=0),UNIQUE(store_id,product_id,lot_code));
CREATE INDEX lots_expiry ON lots(store_id,expiry_date);
CREATE TABLE stock_events(id TEXT PRIMARY KEY,lot_id TEXT NOT NULL REFERENCES lots(id),kind TEXT NOT NULL CHECK(kind IN ('RECEIPT','SALE','RETURN','ADJUSTMENT','DISPOSAL')),delta INTEGER NOT NULL CHECK(delta<>0),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, CHECK((kind IN ('RECEIPT','RETURN') AND delta>0) OR (kind IN ('SALE','DISPOSAL') AND delta<0) OR kind='ADJUSTMENT'));
-- The stock balance and event are changed in the same statement transaction.
CREATE TRIGGER stock_apply AFTER INSERT ON stock_events BEGIN UPDATE lots SET qty=qty+NEW.delta WHERE id=NEW.lot_id; END;
CREATE TRIGGER stock_no_update BEFORE UPDATE ON stock_events BEGIN SELECT RAISE(ABORT,'immutable event'); END;
CREATE TRIGGER stock_no_delete BEFORE DELETE ON stock_events BEGIN SELECT RAISE(ABORT,'immutable event'); END;
-- App must validate date policy, explicit lot, and actor access before inserting events.
