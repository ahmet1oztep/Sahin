-- Opaque subscriber reference; actual address and verified consent live in the trusted host.
CREATE TABLE offer_subscriptions(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES central_stores(id),language TEXT NOT NULL CHECK(language IN('de','tr')),active INTEGER NOT NULL CHECK(active IN(0,1)),consent_revision INTEGER NOT NULL CHECK(consent_revision>0),updated_at TEXT NOT NULL);
CREATE TABLE offer_notifications(id TEXT PRIMARY KEY,subscription_id TEXT NOT NULL REFERENCES offer_subscriptions(id),consent_revision INTEGER NOT NULL,campaign_id TEXT NOT NULL,price_cents INTEGER NOT NULL,created_at TEXT NOT NULL,state TEXT NOT NULL CHECK(state IN('pending','sent','cancelled')),attempts INTEGER NOT NULL DEFAULT 0,next_at TEXT NOT NULL,claim_token TEXT,lease_until TEXT,UNIQUE(subscription_id,campaign_id,price_cents,consent_revision));
CREATE INDEX notification_pending ON offer_notifications(state,next_at);

CREATE INDEX offer_subscriptions_store_active ON offer_subscriptions(store_id,active);
CREATE INDEX offer_notifications_subscription_state ON offer_notifications(subscription_id,state);
