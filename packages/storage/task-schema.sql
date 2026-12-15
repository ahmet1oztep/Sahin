-- Acknowledgements do not change the underlying safety condition.
CREATE TABLE warehouse_task_acknowledgements(
 store_id TEXT NOT NULL REFERENCES stores(id),business_date TEXT NOT NULL,task_key TEXT NOT NULL,
 actor_id TEXT NOT NULL REFERENCES staff(id),at_utc TEXT NOT NULL,
 revision TEXT NOT NULL,PRIMARY KEY(store_id,business_date,task_key,actor_id,revision));
CREATE TRIGGER task_ack_no_update BEFORE UPDATE ON warehouse_task_acknowledgements BEGIN SELECT RAISE(ABORT,'immutable acknowledgement'); END;
CREATE TRIGGER task_ack_no_delete BEFORE DELETE ON warehouse_task_acknowledgements BEGIN SELECT RAISE(ABORT,'immutable acknowledgement'); END;
CREATE INDEX count_lot_date ON stock_counts(lot_id,counted_at);
CREATE INDEX lot_store_product ON lots(store_id,product_id);
