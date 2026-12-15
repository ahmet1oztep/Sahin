-- Acknowledgements do not change the underlying safety condition.
CREATE TABLE warehouse_task_acknowledgements(
 store_id TEXT NOT NULL REFERENCES stores(id),business_date TEXT NOT NULL,task_key TEXT NOT NULL,
 actor_id TEXT NOT NULL REFERENCES staff(id),at_utc TEXT NOT NULL,
 revision TEXT NOT NULL,PRIMARY KEY(store_id,business_date,task_key,actor_id,revision));
CREATE TRIGGER task_ack_no_update BEFORE UPDATE ON warehouse_task_acknowledgements BEGIN SELECT RAISE(ABORT,'immutable acknowledgement'); END;
CREATE TRIGGER task_ack_no_delete BEFORE DELETE ON warehouse_task_acknowledgements BEGIN SELECT RAISE(ABORT,'immutable acknowledgement'); END;
CREATE INDEX count_lot_date ON stock_counts(lot_id,counted_at);
CREATE INDEX lot_store_product ON lots(store_id,product_id);

-- Optional, manager-defined shelf targets. No guessed replenishment quantities.
CREATE TABLE shelf_targets(store_id TEXT NOT NULL,location_code TEXT NOT NULL,product_id TEXT NOT NULL REFERENCES products(id),min_qty INTEGER NOT NULL CHECK(typeof(min_qty)='integer' AND min_qty>=0),target_qty INTEGER NOT NULL CHECK(typeof(target_qty)='integer' AND target_qty>=min_qty),PRIMARY KEY(store_id,location_code,product_id),FOREIGN KEY(store_id,location_code) REFERENCES store_locations(store_id,code));
