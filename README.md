# Şahin — Retail stock and expiry decision support
A local-first retail inventory and expiry application with a separate central customer service. The original six requirements are in Space 01; no real retailer data belongs in this public repository.

## Start here
- `docs/DEVELOPER-GUIDE.md`: architecture, module ownership, invariants and tests.
- `docs/REAL-INSTALL.md`: actual setup and acceptance conditions.
- `apps/runtime/start.mjs`: local or central executable entry; first-run provisioning, maintenance and recovery.
- `apps/preview`: isolated synthetic development preview. Never a live inventory source.

## Run development checks
Use the Node version configured in GitHub Actions, with node:sqlite support.
```sh
node scripts/check-architecture.mjs
node --test tests/*.test.mjs
```
Run both SQLite Python schema checks defined in CI. Windows folder packaging: `packaging/build-windows.ps1`.
Do not use real credentials or customer records in source, fixtures or logs.

## Status
Working local/central implementation and automated tests; production acceptance requires the retailer's actual finalized POS document contract, physical batch handling, network/TLS, verified email sender and Windows service tests. No payment or fiscal receipt engine is included.

## Windows pilot delivery
Extract the complete folder archive and launch `SahinKurulum.exe` as administrator. Read `00-ONCE-OKU.md` and `SURUM-BILGISI.txt` in the generated archive. Three separate payloads remain folder-based. This is a development/pilot build, not a certified production release. See the on-site acceptance checklist before opening customer access.
