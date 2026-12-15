-- Centrally curated product identities. No fuzzy name-based image matches.
CREATE TABLE central_products(id TEXT PRIMARY KEY,gtin_key TEXT UNIQUE,image_path TEXT,active INTEGER NOT NULL DEFAULT 1 CHECK(active IN(0,1)));
CREATE TABLE central_product_links(store_id TEXT NOT NULL REFERENCES central_stores(id),local_product_id TEXT NOT NULL,internal_code TEXT NOT NULL,central_product_id TEXT NOT NULL REFERENCES central_products(id),PRIMARY KEY(store_id,local_product_id));
