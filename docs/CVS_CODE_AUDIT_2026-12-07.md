# CVS code audit — 2026-12-07

## Scope and evidence
Read-only functional/source architecture audit of both Windows working trees and fetched GitHub main refs. Inspected tracked file inventory, main web shell, Report iframe, ReportAdmin, API client, source-level Worker/bridge function inventory, D1 migration table names and test suites, with focused line-by-line review of report refill, config and saved-note flows. This is not a full security audit, production database audit, live deployment verification or exhaustive line review of every file.

| Repository | Local branch / HEAD | Fetched origin/main | Ahead / behind |
|---|---|---|---|
| CVS_PHANToM | main / 4ae60ca | 4ae60ca | 0 / 0 |
| CVS_SME | main / b7403a2 | b7403a2 | 0 / 0 |

Both baseline commits: 2026-11-25, "fix: bound sync bridge batches to avoid subrequest exhaustion". Previous commits include promotion report order and LWW/readback fixes. Fetched with git fetch origin --prune. Tracked PHANToM local changes preserved:
- apps-script/cvs-phantom-bridge-dev/test/bridge-smoke.cjs (26 additions / 1 deletion)
- docs/BACKEND_DEV_PROGRESS_2026-09-30.md (9 additions)
- docs/HOURLY_SYNC_RUNBOOK_2026-10-26.md (2 additions / 2 deletions)
SME had no tracked modifications before adding audit documents. Untracked local work was not modified. PHANToM android-app exists locally and is not in audited tracked web files. No merge, reset, push, deploy, source feature changes or production writes.

## Parallel code structure
| File | PHANToM / SME | Comparison |
|---|---|---|
| index.html | 5464 / 5464 lines; 214 named functions each | Two differing lines at baseline; project configuration |
| Tools/Report.html | 3301 / 3301 lines; 131 named functions each | Endpoint difference and reordered helper functions; refill path same |
| Tools/ReportAdmin.html | 231 / 230 lines | Endpoint and sync summary formatting |
| Tools/backend-client.js | 176 / 176 lines | Identical SHA256 prefix 6a3f3f6e1a9f |
| Tools/order-pk.js | 65 / 65 lines | Identical SHA256 prefix 2ab6a8514afc |
| Tools/worker-auth.js | 150 / 150 lines | Project-specific configuration difference |
| Worker src/index.js | 2095 / 2220 lines | SME additionally includes legacyBridgeCall_, legacyFreshSheetSnapshot_, legacyFetchJson_; don't blindly overwrite |
| Apps Script Code.js | 663 / 665 lines | SME includes canonicalLocationRaw_; preserve distinct behavior |

Architecture map and searchable source anchors: CVS_PROJECT_MAP.md. D1 migrations 0001-0006 define teams, stores, report_config_sets, api_idempotency, sync_outbox, sheet_inbound_events, audit_events, sync_leases, inbound_nonces, auth_login_attempts, sync_runs (plus indexes/alterations). Checked-in cron: hourly. Existing map stack unchanged.

## Focused findings for Refresh Report (shared in both)
These are static code findings and plausible causes, not confirmed reproduction of the user's intermittent incident.

| ID / priority | Evidence at baseline | Impact and required action |
|---|---|---|
| R1 / high | Tools/Report.html:3204-3209 sends PT_PREFILL_ACK in finally even if applyPrefill rejects; index.html:3752-3756 treats fulfilled call as success. | ACK means completion, not verified successful full refill. Return explicit status and coverage; acknowledge only verified completion. |
| R2 / high | index.html:3702-3703,3741-3752 waits for configRefresh only when no cache, then chooses cacheOnly when cached. Tools/Report.html:1790-1794 trusts cacheOnly. | Old catalog may omit stored SKU/promo IDs during first open. Await verified catalog on manual refresh; do not mistake fallback for current config. |
| R3 / high | index.html:3704,3744 uses REPORT_CTX from original clicked object; doLoadPlaces_ at 4956 replaces PLACES with new objects. | Popup may use stale noted after background refresh. Re-resolve exact sheetName+placeId, overlay saved pending outbox; never use stale object as sole truth. |
| R4 / high | index.html:4078-4115 retry interval lacks captured request/token check before applying and before setting ACK; closeReport at 3784-3789 doesn't invalidate request. | Old async work may interfere with a later popup. Use cancellable/scoped generation checks in both iframe and parent. |
| R5 / medium | Report.html:1868-1906 catches config failure, rebuilds builtin catalog and fulfills promise; 2146-2158 skips missing or disabled SKU rows; 2279-2285 applies only currently configured promotion IDs; order helpers skip unavailable rows. | Partial refill can appear complete; distinguish legitimately inactive IDs from missing active inputs and errors. Validate actual DOM normalized values. Do not delete saved unknown IDs during Refresh. |
| R6 / medium | index.html:4019-4075 legacy prefillReportOnce returns true for any basic text field; async direct apply not awaited here. | Legacy helper is not a reliable completeness signal; current primary open path uses direct apply/loop. Audit callers before reuse. |
| R7 / medium | index.html:4787-4789 saves reportDateISO; 3578-3630 and 3631-3668 do not include it in normalized prefill; Report.html:2519-2551 saves date separately. | Date restoration is ambiguous; keep current date semantics unless user explicitly requests per-store date restore. |
| R8 / medium | index.html:4816-4832 updates PLACES and REPORT_CTX by ID without explicit sheet guard; cache write uses sheetName. | Preserve sheet identity in new refresh; add cross-sheet duplicate-ID regression before any separate save-path changes. |

## Existing safeguards worth preserving
- buildReportSession_ / resolveSafeReportCopyContext_ check token, sheet, store and account/branch metadata before report save.
- Explicit Save/Copy produces noted v4, writes durable local outbox before external LINE flow; removeNotedFromOutbox_ does not delete newer differing value.
- applyNotedOutboxToResult_ overlays saved pending records by sheet and id.
- Existing apply* functions already clear or replace visible SKU/order/summary/promo state. Need verify against actual applicable catalog, not blindly reset global preferences.
- Worker report config revision, idempotency, field-level LWW, hourly sync and conflict reconciliation are present. Keep independent per-repository configs.

## Agreed refresh specification
Button immediately left of close. No confirmation even with unsaved edits: discard them when replacement succeeds. Retain latest committed local pending save, do not delete queue entries. Read-only retrieve exact saved store and catalog. Freeze controls during refresh, validate current token/request, apply full replacement, clear values absent from saved record, verify results, retry <=3 if appropriate. If unavailable or failed, preserve previous visible form and report error (cached data must be explicitly labeled, not claimed latest). No implicit Save/Copy/History/visit or database schema change. Keep Leaflet. Both projects change together.

## Baseline tests actually executed
Node v24.14.0; local fixture/mock tests; SQLite test uses in-memory DB. 19/19 scripts exited 0. PHANToM 10 (including locally modified bridge-smoke), SME 9. Full details: CVS_AUDIT_TEST_RESULTS_2026-12-07.json. SQLite emits experimental-feature warning, not failure.
- 7-ELEVEN compact Report and PK
- D1 reconcile optimization and write regression
- field LWW merge
- hourly sync regression
- Report config LWW and SQLite bindings
- sync-cycle integration
- worker smoke
- PHANToM bridge smoke

No browser end-to-end reproduction of intermittent refill, real-device UI test, production backend readback or deployment check performed. Add targeted browser fixture tests in next implementation round. Existing tests passing do not prove the bug absent.

## Recommended next work
Priority is shared parent/iframe refill contract, not a full map rewrite, DB migration, broad refactor or live sync redesign. Use CVS_PROJECT_MAP.md to locate modules. Verify current state again before patching. Document any deviations from paired behavior. Store this audit as a local handoff; no Git push or deployment authorized in this step.

## Implementation disposition — 2026-12-07
User confirmed R7 is intentional: report date is current/manual and is excluded from Prefill and Refresh. No date logic modification. R1/R2/R3/R4/R5/R6/R8 addressed in the paired frontend implementation; this is a local implementation and fixture verification, not a confirmed production reproduction. See updated CVS_PROJECT_MAP.md. Browser tests exercise first open, manual reset, custom date, pending saved values, newly configured promotion, offline/config failure, data failure, stale callback after switch, empty note, identity mismatch, and transaction rollback (10 grouped scenarios). The original baseline is retained above.
