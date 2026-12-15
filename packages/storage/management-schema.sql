-- Management data contracts. Apply after schema.sql; not deployed.
CREATE TABLE daily_product_observations(
 store_id TEXT NOT NULL REFERENCES stores(id),product_id TEXT NOT NULL REFERENCES products(id),business_date TEXT NOT NULL,
 sold_qty INTEGER NOT NULL CHECK(sold_qty>=0),is_complete INTEGER NOT NULL CHECK(is_complete IN(0,1)),
 open_day INTEGER NOT NULL CHECK(open_day IN(0,1)),in_stock_all_day INTEGER NOT NULL CHECK(in_stock_all_day IN(0,1)),
 promotion INTEGER NOT NULL CHECK(promotion IN(0,1)),PRIMARY KEY(store_id,product_id,business_date));
CREATE TABLE product_prices(store_id TEXT NOT NULL REFERENCES stores(id),product_id TEXT NOT NULL REFERENCES products(id),effective_date TEXT NOT NULL,price_cents INTEGER NOT NULL CHECK(price_cents>=0),PRIMARY KEY(store_id,product_id,effective_date));
CREATE TABLE lot_costs(lot_id TEXT PRIMARY KEY REFERENCES lots(id),net_cost_cents INTEGER NOT NULL CHECK(net_cost_cents>=0),vat_basis_points INTEGER NOT NULL CHECK(vat_basis_points>=0));
CREATE TABLE suppliers(id TEXT PRIMARY KEY,name TEXT NOT NULL);
CREATE TABLE supplier_deliveries(id TEXT PRIMARY KEY,supplier_id TEXT NOT NULL REFERENCES suppliers(id),lot_id TEXT NOT NULL REFERENCES lots(id),ordered_date TEXT NOT NULL,promised_date TEXT,received_date TEXT NOT NULL,received_qty INTEGER NOT NULL CHECK(received_qty>0));
CREATE TABLE waste_details(event_id TEXT PRIMARY KEY REFERENCES stock_events(id),reason TEXT NOT NULL CHECK(reason IN('expiry','damage','other')),net_cost_cents INTEGER CHECK(net_cost_cents>=0));
CREATE TABLE stock_counts(id TEXT PRIMARY KEY,lot_id TEXT NOT NULL REFERENCES lots(id),counted_at TEXT NOT NULL,recorded_qty INTEGER NOT NULL CHECK(typeof(recorded_qty)='integer' AND recorded_qty>=0),physical_qty INTEGER NOT NULL CHECK(typeof(physical_qty)='integer' AND physical_qty>=0));
