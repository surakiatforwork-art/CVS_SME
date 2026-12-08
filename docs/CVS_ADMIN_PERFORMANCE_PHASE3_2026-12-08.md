# CVS Phase 3A — Admin performance and verified Config publication
Date: 2026-12-08. Equivalent changes in PHANToM CVS and SME CVS; keep project-specific endpoints.
Baseline: PHANToM 3935469, SME 5fa492c. Rollback tag: before-admin-phase3-20261208.

## Scope
Frontend ReportAdmin.html only; no Worker, D1 schema, GAS, Sync frequency, main index or Report.html changes.
The existing Worker saves an account-scoped config set to D1 with version CAS and queues projection to Sheets. Report Prefill fetches config on open/manual refresh. D1 publication therefore does not need to wait for the hourly Sheets projection. Do not add polling or force full Sync per edit.
Keep PUT + GET readback. Publish only readback-verified config to existing PT_REPORT_CONFIG_CACHE_V1 on same origin; do not expose local drafts as published. This is a local cache optimization, not cross-device push, and open reports are not auto-replaced.
Render Admin rows by account/kind/reorder scope and item ID; retain identical DOM nodes, recompute only changed markup, resolve PK metadata once per item. Reorder up/down persists once. SAVE without draft performs no config PUT/GET.
Lock account/mutation controls during load/save/sync; reject stale load response. Pending write persists original baseVersion, payload and request ID, survives reload, retries same request, retains draft on conflict or failed readback. Explicit local draft discard reloads D1; it does not delete D1 config. Old drafts without baseVersion are not silently rebased; exact readback match can be reconciled, otherwise retain for operator review. Load error blocks edits until reload.
Item ID stays authoritative for all Prefill matches. Rename same ID keeps values. New ID starts blank. Removed/disabled skipped. Tests expanded in report-refresh-browser.mjs.
Current Worker rejects empty config arrays and missing baseVersion. Prevent deleting final config record in Worker Admin; disable it instead. All-disabled nonempty set renders blank without builtin fallback. Direct empty payload from another path still falls back to builtins; genuine empty-set support and initializing a previously unconfigured account require coordinated backend/bridge work, not part of this release.
## Verification
All synthetic/local fixtures, no production mutation. Admin browser real page + real backend-client with mock HTTP responses: ID retention/new ID, unchanged node reuse, no-op SAVE, save/account locks, lost reply after commit then reload/retry exact ID/base, GET readback failure, stale-version conflict, explicit discard, account scope, add/reorder/disable, last item, load error, legacy draft without version, 190/191 unchanged nodes retained.
Both projects passed Report prefill 13 scenarios (including config intersection, all disabled, explicit observation of empty fallback), admin visit sync regression, appearance, 7-ELEVEN compact PK, revisit, report-config-lww-sqlite (including V2 evidence). No live mobile latency measurement.
## Remaining Phase 3
Startup/cache audit, memory profiling, sustained GPS, and WASM/worker evaluation are separate follow-up tasks; not included in Phase 3A.
