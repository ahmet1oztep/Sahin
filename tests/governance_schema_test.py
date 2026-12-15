import sqlite3
from pathlib import Path
db=sqlite3.connect(":memory:")
for f in ["schema.sql","management-schema.sql","governance-schema.sql"]:
    db.executescript(Path("packages/storage",f).read_text())
db.executescript("""
INSERT INTO stores(id,name) VALUES('s1','One'),('s2','Two');
INSERT INTO products(id,gtin,name_de,name_tr,price_cents) VALUES('p','1','Milch','Süt',200);
INSERT INTO lots(id,store_id,product_id,lot_code,date_kind,expiry_date,qty) VALUES('l','s1','p','a','USE','2026-12-16',0);
INSERT INTO stock_events(id,lot_id,kind,delta) VALUES('opening','l','RECEIPT',5);
INSERT INTO staff(id,role) VALUES('m','manager');
INSERT INTO staff_stores VALUES('m','s1');
INSERT INTO audit_events(id,actor_id,store_id,action,target_type,target_id,at_utc) VALUES('a','m','s1','stock.adjust','lot','l','2026-12-15T10:00:00Z');
""")
def rejects(sql):
    try: db.execute(sql)
    except sqlite3.IntegrityError: return
    raise AssertionError("Expected rejection: "+sql)
rejects("UPDATE audit_events SET action='fake' WHERE id='a'")
rejects("DELETE FROM audit_events WHERE id='a'")
rejects("INSERT INTO campaigns(id,store_id,lot_id,percent,base_price_cents,discounted_price_cents,status,proposed_by,proposed_on) VALUES('bad','s2','l',30,200,140,'pending','m','2026-12-15')")
db.execute("INSERT INTO campaigns(id,store_id,lot_id,percent,base_price_cents,discounted_price_cents,status,proposed_by,proposed_on) VALUES('ok','s1','l',30,200,140,'pending','m','2026-12-15')")
rejects("INSERT INTO campaigns(id,store_id,lot_id,percent,base_price_cents,discounted_price_cents,status,proposed_by,proposed_on) VALUES('dup','s1','l',30,200,140,'approved','m','2026-12-15')")
print("SQLite governance constraints OK")
