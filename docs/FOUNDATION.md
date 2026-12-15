# Sahin Dev — başlangıç

- Public repo, develop only; no credentials or real customer data.
- Preview: Cloudflare Worker, HTTP Basic auth via server-side secrets PREVIEW_USERNAME/PREVIEW_PASSWORD; synthetic, read-only data. Weak temporary password is not production security.
- No Supabase project created: existing two active projects, free quota constraint. Keep future database adapter independent; evaluate dedicated account or Cloudflare D1 separately.
- Modules: apps/preview/domain.mjs, view.mjs, worker.mjs; tests/preview.test.mjs. Run Node 22+ with node --test tests/preview.test.mjs.
- Next: typed shared contracts, SQLite stock ledger, barcode intake/parties, Excel import/export, central sync and notifications. Preview JS is dependency-free; TypeScript business core planned.
