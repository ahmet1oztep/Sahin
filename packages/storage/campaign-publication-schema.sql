-- Confirmation that the store has made the advertised lot-specific price available.
CREATE TABLE campaign_price_confirmations(campaign_id TEXT PRIMARY KEY REFERENCES campaigns(id),price_cents INTEGER NOT NULL CHECK(typeof(price_cents)='integer' AND price_cents>=0),actor_id TEXT NOT NULL REFERENCES staff(id),confirmed_at TEXT NOT NULL);
CREATE TRIGGER campaign_confirmation_no_update BEFORE UPDATE ON campaign_price_confirmations BEGIN SELECT RAISE(ABORT,'immutable confirmation'); END;
CREATE TRIGGER campaign_confirmation_no_delete BEFORE DELETE ON campaign_price_confirmations BEGIN SELECT RAISE(ABORT,'immutable confirmation'); END;
