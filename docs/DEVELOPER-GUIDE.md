# Developer guide — Şahin
## Code map
| Module | Responsibility |
|---|---|
| packages/core | Pure money, dates, availability and quantity rules; no runtime dependencies |
| packages/domain | Permission and business transitions; decision support and warehouse tasks |
| packages/integration | POS/stock contracts, validation, signatures, CSV and XLSX |
| packages/storage | SQLite transaction boundaries, ledger, idempotency, audit, read models |
| apps/runtime/staff-auth.mjs | Trusted browser authentication and origin checks |
| apps/runtime/staff-actions.mjs | POST form validation and business service dispatch |
| apps/runtime/ui/staff-view.mjs | Role-specific screen selection and shared context |
| apps/runtime/ui/*.mjs | Individual read-only screens, forms, shell and styles |
| apps/runtime/local-server.mjs | Local API and scheduled coordination |
| apps/runtime/daily-workbook.mjs | Durable daily archive independent from live publication |
| apps/runtime/central-server.mjs | Signed stock and archive receiver, public offers |
| apps/runtime/setup.mjs / maintenance.mjs | Provisioning and operator console |
| apps/runtime/recovery.mjs | Verified restore, external high-water evidence and quarantine |
| apps/runtime/runtime-lock.mjs / config-store.mjs / staff-maintenance.mjs | Exclusive process lock, atomic private configuration and owner-only staff administration |
| apps/runtime/email-channel.mjs | Optional double opt-in email channel |
| apps/preview | Synthetic fixtures and development presentation; customer styles separated |
## Critical invariants / Neden böyle?
- Actor, store and trusted time belong to authenticated server context; forms cannot supply them.
- Stock mutations are atomic and use expected versions or idempotency keys. No synthetic POS checkpoints. GTIN alone cannot establish a physical lot.
- An uncertain or stale source must not publish offers. Candidate preparation does not confirm shelf or POS price. Re-evaluate stale campaign evidence; no silent price activation.
- Historical XLSX uses a signed snapshot and deterministic workbook. Archive-only reception must never replace the latest live snapshot. Daily queue survives network outage and restart. Existing JSON endpoint and legacy workbook endpoint remain compatible.
- Monetary values are integer cents. Known net acquisition cost is not profit. Unknown cost stays unknown; hypothetical gross revenue is a ceiling, not a forecast.
- DB schema migration v1→v2 is additive and transactional; recovery accepts prior supported versions. Do not hand-edit ledgers.
- Read model functions own their transactions; do not nest SQLite transactions. No network awaits inside a transaction.
- The source code and installed runtime directory must be administrator-owned and not writable by normal users. Data access is narrower; never put keys in logs.
## Change checklist
Write a failing regression test for a behavior defect; reuse core/domain functions; place HTML in the corresponding screen, writes in staff-actions/service; keep TR/DE labels; document the reason for non-obvious security and financial rules. Test local and central runtime, role scope, malformed requests, retries and recovery. Check Windows packaging. Browser/device and actual vendor acceptance are separate gates.
## Remaining boundaries
The shared presentation still imports preview visual tokens; no demo data may enter the real read model. Some screen SQL and HTML are still colocated; move queries into storage read-models when editing. Some source lines are long and the syntax/layer check is not a full lint/type system. Physical POS, SCM, Office and real delivery tests require the actual environment. If the original database cannot be read, do not invent a recovery high-water mark: restore using independently verified source/central evidence and operator procedure before resuming.
## Desktop frame
`apps/desktop` is a thin Electron client, not a new business engine. `main.cjs` owns the OS window and a small allowlisted IPC surface. `workspace.cjs` owns an isolated, in-memory server view with no preload; `connection-policy.cjs` owns origin/credential rules, `layout.cjs` owns DIP geometry, and `shell.*` owns trusted chrome. `smoke.cjs` uses a temporary loopback fixture only in explicit smoke mode. The backend and browser routes remain authoritative. Electron is pinned to the same version as the KadAk reference; build downloads the exact official distribution and verifies the release SHA-256 before extracting the binaries and license. Keep this dependency current through reviewed upgrades. No secret persistence, no certificate bypass, no arbitrary navigation.

## Scan-first stock selection
`ui/stock-focus.mjs` reuses the GS1 decoder. A recognized EAN compares canonical GTINs; GS1 lot/date metadata narrows the read-only result. Unsupported or checksum-invalid scans do not fall back to broad matching (an exact explicitly configured numeric internal code remains valid). The user selects a batch if multiple results match; no write occurs on scan. Existing stock mutations still enforce role, store, current version and physical evidence. Disposition and campaign views retain exact lot scope; cancelled campaign history is collapsed. UI fields never certify batch truth.

`ui/decision-queue.mjs` derives a presentation-only priority list from the existing manager projection. Stock-feed reliability and safety precede count decisions, then campaign decisions, receiving and shelf tasks. Unreliable data suppresses publication recommendations; the list never changes stock or substitutes for permission checks. Counts are actual pending records, not predicted losses or profit.

## Visual installer (phase 1)
`packaging/installer` separates WinForms UI, fixed destination/file-copy policy and child-process provisioning. `setup-plan.mjs` reads optional TSV files and calls existing `provision`; `setup-bridge.mjs` accepts bounded JSON through stdin, logs only stable error codes. No new business or database implementation. Fresh install only; no overwrite or deletion of an existing component, no secret persistence in installer. ServiceSetup.cs registers the virtual account using native SCM APIs and assigns protected code/data ACLs through C#. No PowerShell or policy changes on customer machines. Package self-check validates payload and refuses overwrite in a temporary fixture; it does not install a service on CI.

Server staging ACL is restricted before provisioning; incomplete installer-owned empty server folders can retry without recopying. Normal loopback service installation is automatic after provisioning; external certificates still use interactive approval. Health checks never skip TLS validation. The common desktop shortcut is created only if absent.

## Offline update
`PayloadManifest.cs` verifies exact payload file set and SHA-256 (not publisher identity). `UpdateManager.cs` validates managed installation, service path, stopped state and schema-2 read-only preflight. `CodeSwap.cs` handles same-volume code-directory replacement with single live data tree; code rollback never restores stale business data. Old code folders retained, no schema-changing update. A power interruption requires administrator inspection of preserved folders, not automatic deletion. The build fixture exercises failure rollback and current-ledger preservation. Production service, ACL, reboot and actual upgrade acceptance remain distinct.

GUI service setup lists exact external paths and asks for explicit approval. The C# module re-derives the exact approved path set from config; no approval file or shell is needed. Health checks use an explicit origin and normal TLS validation. Client health checks do not prove POS integrity. The first pre-manifest installation cannot be rolled back through the new GUI until a manifest-bearing version exists.

The setup manager refuses concurrent GUI instances. Interrupted swaps with a missing active directory or data in a retained sibling are blocked instead of being treated as fresh installation; administrator review is required. This is not automated power-loss recovery.

## Shared visual identity
The exact approved WebP is served through a fixed public route by local and central runtimes, copied into both server payloads and the desktop shell. No arbitrary file serving. Staff CSP permits same-origin images; customer pages remain free of staff controls. `ui/polish.mjs` is a presentation-only layer, `ui/personalization.mjs` saves role-scoped design/theme tokens in browser localStorage. Explicit query choices override saved tokens; no business data or credentials stored. Server launchers use the approved ICO; desktop window and new shortcut use it. The build-time desktop-icon helper replaces the primary Electron PE icon group and verifies the group and all image bytes before smoke tests and payload hashing. No signing key is used; a modified Electron executable must be separately signed if publisher authentication is required. Browser/device visual acceptance remains necessary.

Desktop sessions remain ephemeral for authentication. `appearance.cjs` persists only validated role/design/theme tokens in the current Windows user's application data directory. On successful connection the role is read from the rendered staff page and saved appearance is applied before showing the workspace. No address, staff ID, secret, URL or business record is written. Separate role slots are device-user preferences, not individual staff profiles; explicit UI changes update them. Desktop smoke checks restored design/theme on an authenticated synthetic page.

## Performance bounds
Automatic expiry preparation uses one current stock snapshot in one synchronous transaction, at most 100 candidate attempts per tick, per-candidate savepoints, and a rotating in-memory cursor. The cursor is only scheduling state; no permissions or stock validation are bypassed. No network I/O inside the transaction. Manual prepare/approve/publish still independently validates current stock. Task target indexing is linear once per page instead of repeated scans. Stock/task HTML pages contain at most 100 records, after complete search and priority calculation. Manager decision landing avoids a duplicate stock model. These are not transport-capacity increases; existing transfer contracts remain in force.

Performance fixture `tests/performance.test.mjs` uses real in-memory schema, ledger triggers and synthetic products/lots at 10k, 50k, 100k. Measures stock projection, tasks, indexed lookup, 100-row HTML output, and process RSS (not a peak-memory or installed-PC guarantee). Campaign fixture counts actual stock-model SQL invocations and verifies rotating 100-candidate scheduling. Replenishment uses two set queries instead of one per target. Central snapshot and XLSX contracts still enforce 50,000 lots (and HTTP body limits); a 100k local test is not end-to-end capacity certification.

## Commercial evidence
The on-demand `commercial-evidence.mjs` report compares the last two completed seven-day periods in the store timezone. `commercial.mjs` renders it only for analytics-authorized staff. Optional POS line fields `grossLineCents` (final line total including VAT, after discounts; positive refund amount for returns) and `discountLineCents` (actual gross discount on sale line, optional zero) are immutable normalized JSON evidence in EUR cents, not unit prices. Omission preserves old fingerprints. Historical amounts cannot be inferred from today's catalogue. No new schema or migrations. Reconciled documents are included without counting associated count adjustment as a separate shortage. Confirmed near-date allocations are gross units before returns, not proven rescued stock. Fire and counts are gross recorded movements before subsequent corrections, not net losses. Unknown amounts remain unknown; unresolved or rejected documents suppress recorded net gross total. No claim of fiscal completeness or causal ROI. Actual vendor must supply and validate the optional amounts; legacy replays cannot enrich an immutable document without a separate controlled reconciliation protocol.

Discounted gross sales are the sum of actual known final line amounts for lines with a positive POS-reported discount, before returns. Missing amounts and missing discount classifications are separate. Expiry-specific waste quantities are displayed beside all recorded waste. Rolling back to a pre-evidence binary may reject replays containing new amount fields; do not send the new optional fields to older adapters, and reconcile before any such rollback.

## Delivery hardening
Configured startup refuses a missing ledger (maintenance remains available for recovery); demo flags cannot start a real configured installation. The current installer validates the trusted package checker and candidate POS evidence capability independently of SQLite schema: missing capability means legacy, and monetary evidence blocks downgrade. Always use the latest trusted installer; earlier installers do not implement this guard. Windows packaging triggers for all shipped source/assets/docs changes and runs explicit installer-related regression tests. Syntax checks include JS and CJS. No publication signing or on-site acceptance is implied.

Installer incident: stdout KURULUM_ERROR protocol isolates stable validation codes from Node warnings. Required branch fields checked before copy; latest package bridge also used for previously copied unconfigured folders (installed revision otherwise unchanged). Windows --check-package exercises actual C# JSON stdin child provisioning for invalid and valid local plans and valid central plan, in temporary directories, not interactive UI/SCM. No credential output.
