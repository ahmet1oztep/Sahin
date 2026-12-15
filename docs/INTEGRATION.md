# Integration contract / Integrationsvertrag
- Existing ERP/POS remains the source of truth. İlk adım salt okunur CSV ön kontrolü.
- Canonical product: source identifier, barcode (string, leading zeros retained), product name, gross selling price in EUR cents.
- Source mapping: import headers by aliases or explicit selection; reject invalid rows and duplicate identifiers/barcodes. Actual merge and conflicts against existing catalog require persistent storage.
- Next: XLSX reader, mapping presets by vendor, import staging and audit, idempotent merge by source-system + external ID; snapshot quantities require branch and lot/date evidence. Product master import does not infer stock or dates.
- Future adapters: vendor CSV/XLSX, documented REST API, read-only SQL view with least privilege, POS sales feed. No direct writes to external database by default.
- Interface boundaries: manager (catalog/stock/campaigns), checkout (sales events), warehouse (receipts and lot checks), customer web (approved offers). Shared domain rules and contracts; separate role access.
- No credentials in repo, no live data in preview. German/Turkish docs brief; implementation identifiers English.
