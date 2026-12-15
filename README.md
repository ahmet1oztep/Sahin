# Sahin — Retail stock and expiry support
Modular development prototype. Not production-ready; no live customer data.

- packages/core: shared calendar, quantities, money, lot-date rules.
- packages/domain: business workflows.
- packages/integration: read-only import previews.
- packages/storage: SQLite schema, applied in order: schema, management, governance, warehouse.
- apps/preview: isolated demo, not connected to stock data.
- tests: Node and SQLite checks. Run node scripts/check-architecture.mjs, node --test tests/*.test.mjs, then both Python schema tests.

Turkish/German user interface will be designed after business workflows. Never commit credentials or customer records.
