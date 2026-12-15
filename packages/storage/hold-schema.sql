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

CREATE INDEX stock_holds_lot ON stock_holds(lot_id);
CREATE INDEX stock_hold_releases_hold_qty ON stock_hold_releases(hold_id,qty);
