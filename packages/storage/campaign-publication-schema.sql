-- Confirmation that the store has made the advertised lot-specific price available.
CREATE TABLE campaign_price_confirmations(campaign_id TEXT PRIMARY KEY REFERENCES campaigns(id),price_cents INTEGER NOT NULL CHECK(typeof(price_cents)='integer' AND price_cents>=0),actor_id TEXT NOT NULL REFERENCES staff(id),confirmed_at TEXT NOT NULL);
CREATE TRIGGER campaign_confirmation_no_update BEFORE UPDATE ON campaign_price_confirmations BEGIN SELECT RAISE(ABORT,'immutable confirmation'); END;
CREATE TRIGGER campaign_confirmation_no_delete BEFORE DELETE ON campaign_price_confirmations BEGIN SELECT RAISE(ABORT,'immutable confirmation'); END;

-- Price evidence cannot resurrect after a change to its underlying inputs.
CREATE TABLE campaign_price_revocations(campaign_id TEXT PRIMARY KEY REFERENCES campaigns(id));
CREATE TRIGGER campaign_price_revocation_no_delete BEFORE DELETE ON campaign_price_revocations BEGIN SELECT RAISE(ABORT,'immutable revocation'); END;
CREATE TRIGGER campaign_price_revocation_no_update BEFORE UPDATE ON campaign_price_revocations BEGIN SELECT RAISE(ABORT,'immutable revocation'); END;
CREATE TRIGGER campaign_base_changed AFTER UPDATE OF price_cents ON products WHEN OLD.price_cents!=NEW.price_cents BEGIN
 INSERT OR IGNORE INTO campaign_price_revocations SELECT c.id FROM campaigns c JOIN lots l ON l.id=c.lot_id JOIN campaign_price_confirmations v ON v.campaign_id=c.id WHERE l.product_id=NEW.id;
END;
CREATE TRIGGER campaign_store_price_insert AFTER INSERT ON product_prices BEGIN
 INSERT OR IGNORE INTO campaign_price_revocations SELECT c.id FROM campaigns c JOIN lots l ON l.id=c.lot_id JOIN campaign_price_confirmations v ON v.campaign_id=c.id WHERE c.store_id=NEW.store_id AND l.product_id=NEW.product_id;
END;
CREATE TRIGGER campaign_store_price_update AFTER UPDATE ON product_prices BEGIN
 INSERT OR IGNORE INTO campaign_price_revocations SELECT c.id FROM campaigns c JOIN lots l ON l.id=c.lot_id JOIN campaign_price_confirmations v ON v.campaign_id=c.id WHERE c.store_id=NEW.store_id AND l.product_id=NEW.product_id OR (c.store_id=OLD.store_id AND l.product_id=OLD.product_id);
END;
CREATE TRIGGER campaign_store_price_delete AFTER DELETE ON product_prices BEGIN
 INSERT OR IGNORE INTO campaign_price_revocations SELECT c.id FROM campaigns c JOIN lots l ON l.id=c.lot_id JOIN campaign_price_confirmations v ON v.campaign_id=c.id WHERE c.store_id=OLD.store_id AND l.product_id=OLD.product_id;
END;
CREATE TRIGGER campaign_cost_insert AFTER INSERT ON lot_costs BEGIN
 INSERT OR IGNORE INTO campaign_price_revocations SELECT c.id FROM campaigns c JOIN campaign_price_confirmations v ON v.campaign_id=c.id WHERE c.lot_id=NEW.lot_id;
END;
CREATE TRIGGER campaign_cost_update AFTER UPDATE ON lot_costs BEGIN
 INSERT OR IGNORE INTO campaign_price_revocations SELECT c.id FROM campaigns c JOIN campaign_price_confirmations v ON v.campaign_id=c.id WHERE c.lot_id=NEW.lot_id;
END;
CREATE TRIGGER campaign_cost_delete AFTER DELETE ON lot_costs BEGIN
 INSERT OR IGNORE INTO campaign_price_revocations SELECT c.id FROM campaigns c JOIN campaign_price_confirmations v ON v.campaign_id=c.id WHERE c.lot_id=OLD.lot_id;
END;
CREATE TRIGGER campaign_policy_insert AFTER INSERT ON store_campaign_policy BEGIN
 INSERT OR IGNORE INTO campaign_price_revocations SELECT c.id FROM campaigns c JOIN campaign_price_confirmations v ON v.campaign_id=c.id WHERE c.store_id=NEW.store_id;
END;
CREATE TRIGGER campaign_policy_update AFTER UPDATE ON store_campaign_policy BEGIN
 INSERT OR IGNORE INTO campaign_price_revocations SELECT c.id FROM campaigns c JOIN campaign_price_confirmations v ON v.campaign_id=c.id WHERE c.store_id=NEW.store_id;
END;
CREATE TRIGGER campaign_policy_delete AFTER DELETE ON store_campaign_policy BEGIN
 INSERT OR IGNORE INTO campaign_price_revocations SELECT c.id FROM campaigns c JOIN campaign_price_confirmations v ON v.campaign_id=c.id WHERE c.store_id=OLD.store_id;
END;
CREATE TRIGGER campaign_batch_insert AFTER INSERT ON batch_uncertainty BEGIN
 INSERT OR IGNORE INTO campaign_price_revocations SELECT c.id FROM campaigns c JOIN lots l ON l.id=c.lot_id JOIN campaign_price_confirmations v ON v.campaign_id=c.id WHERE c.store_id=NEW.store_id AND l.product_id=NEW.product_id;
END;
CREATE TRIGGER campaign_batch_update AFTER UPDATE ON batch_uncertainty BEGIN
 INSERT OR IGNORE INTO campaign_price_revocations SELECT c.id FROM campaigns c JOIN lots l ON l.id=c.lot_id JOIN campaign_price_confirmations v ON v.campaign_id=c.id WHERE c.store_id=NEW.store_id AND l.product_id=NEW.product_id;
END;
