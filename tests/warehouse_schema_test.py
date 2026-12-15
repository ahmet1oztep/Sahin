import sqlite3
from pathlib import Path
db=sqlite3.connect(":memory:")
for f in ["schema.sql","management-schema.sql","governance-schema.sql","warehouse-schema.sql"]:
    db.executescript(Path("packages/storage",f).read_text())
db.executescript("""
INSERT INTO stores(id,name) VALUES('s1','One'),('s2','Two');
INSERT INTO products(id,gtin,name_de,name_tr,price_cents) VALUES('p','1','Milch','Süt',200);
INSERT INTO suppliers VALUES('sup','Supplier');
INSERT INTO staff(id,role) VALUES('w','warehouse');
INSERT INTO receipts VALUES('r','s1','sup','D1','draft',1);
INSERT INTO lots(id,store_id,product_id,lot_code,date_kind,expiry_date) VALUES('l','s1','p','A','USE','2026-12-16'),('l2','s2','p','A','USE','2026-12-16');
""")
def reject(sql):
    try: db.execute(sql)
    except sqlite3.IntegrityError: return
    raise AssertionError("Expected rejection: "+sql)
reject("INSERT INTO receipts VALUES('dup','s1','sup','D1','draft',1)")
reject("INSERT INTO receipt_lines(id,receipt_id,product_id,lot_id,status) VALUES('x','r','p','l2','draft')")
db.execute("INSERT INTO stock_events(id,lot_id,kind,delta) VALUES('e','l','RECEIPT',12)")
reject("INSERT INTO stock_events(id,lot_id,kind,delta) VALUES('e','l','RECEIPT',12)")
assert db.execute("SELECT qty FROM lots WHERE id='l'").fetchone()[0]==12
db.execute("INSERT INTO receipt_lines(id,receipt_id,product_id,lot_id,received_qty,status,stock_event_id) VALUES('line','r','p','l',12,'accepted','e')")
reject("INSERT INTO receipt_lines(id,receipt_id,product_id,lot_id,received_qty,status,stock_event_id) VALUES('line2','r','p','l',12,'accepted','e')")
db.execute("INSERT INTO logistics_units VALUES('s1','123','r')")
reject("INSERT INTO logistics_units VALUES('s1','123','r')")
reject("INSERT INTO logistics_units VALUES('s2','456','r')")
db.execute("INSERT INTO incidents(id,store_id,receipt_id,code,severity,route,status,opened_by,opened_at,version) VALUES('i','s1','r','quantity_difference','warning','review','detected','w','2026-12-15T08:00:00Z',1)")
db.execute("INSERT INTO incident_events VALUES('ie','i','w','2026-12-15T08:00:00Z',NULL,'detected','review',1)")
reject("DELETE FROM incident_events WHERE id='ie'")
print("Warehouse schema constraints OK")

reject("UPDATE lots SET qty=99 WHERE id='l'")
reject("UPDATE lots SET version=999 WHERE id='l'")
reject("INSERT INTO lots(id,store_id,product_id,lot_code,date_kind,expiry_date,qty) VALUES('opening','s1','p','B','NONE',NULL,5)")
db.execute("INSERT INTO lots(id,store_id,product_id,lot_code,date_kind,expiry_date) VALUES('no-date','s1','p','C','NONE',NULL)")
reject("INSERT INTO lots(id,store_id,product_id,lot_code,date_kind,expiry_date) VALUES('bad-date','s1','p','D','USE','2026-02-30')")
db.execute("INSERT INTO stock_events(id,lot_id,kind,delta) VALUES('other','l2','RECEIPT',5)")
reject("INSERT INTO receipt_lines(id,receipt_id,product_id,lot_id,received_qty,status,stock_event_id) VALUES('wrong-event','r','p','l',5,'accepted','other')")
db.execute("INSERT INTO stock_events(id,lot_id,kind,delta) VALUES('e2','l','RECEIPT',2)")
reject("INSERT INTO receipt_lines(id,receipt_id,product_id,lot_id,received_qty,status,stock_event_id) VALUES('wrong-qty','r','p','l',3,'accepted','e2')")
reject("INSERT INTO incidents(id,store_id,receipt_id,code,severity,route,status,opened_by,opened_at,version) VALUES('wrong-store','s2','r','quantity_difference','warning','review','detected','w','2026-12-15T08:00:00Z',1)")
reject("UPDATE receipt_lines SET received_qty=99 WHERE id='line'")
reject("DELETE FROM receipt_lines WHERE id='line'")
print("Audit SQL regressions OK")

db.execute("INSERT INTO incidents(id,store_id,receipt_id,code,severity,route,status,opened_by,opened_at,version,source_kind,source_id) VALUES('sale-issue','s1',NULL,'connection_lost','warning','local','detected','w','2026-12-15T08:00:00Z',1,'sale','sale1')")
reject("INSERT INTO incidents(id,store_id,receipt_id,code,severity,route,status,opened_by,opened_at,version,source_kind,source_id) VALUES('bad-source','s1',NULL,'connection_lost','warning','local','detected','w','2026-12-15T08:00:00Z',1,'receipt','r')")
