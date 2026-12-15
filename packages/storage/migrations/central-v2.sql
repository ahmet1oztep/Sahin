-- Historical workbooks are not a source of live offers.
CREATE TABLE IF NOT EXISTS central_workbook_archive(
 store_id TEXT NOT NULL REFERENCES central_stores(id),
 business_date TEXT NOT NULL,
 revision INTEGER NOT NULL CHECK(revision>0),
 digest TEXT NOT NULL,
 PRIMARY KEY(store_id,business_date)
);
