# Auto Visit Expiry — operational handover (2026-12-07)
## Current rollout
- PHANToM DB_GBKK4: ON; 3 Bangkok calendar days; batch size 5; CONTINUOUS. The first 5 real resets were verified directly in D1 and Google Sheets at 20:00 ICT; 120 active, 91 visited after reset; no other version changes.
- Continuous mode replaces the cumulative pilot budget only for DB_GBKK4. Each existing scheduled hour, after a successful fresh inbound snapshot, verify the latest expiry batch: all projected outbox jobs done; all stores active with matching D1/Sheet versions; unchanged reset target or a newer visit date. If not, return PREVIOUS_BATCH_UNVERIFIED and create no new resets. Ordinary sync still runs. Backlog/dead expiry checks and existing CAS/readback remain. No manual global sync. No further new live reset verified yet at this report time.
- Up to 5 resets per scheduled run; not a guarantee of 5 resets every hour (ordinary backlog, conflict, unavailable bridge, or failed verification may defer). The initial old backlog clears gradually; after that daily work follows the same bounded process. No fabricated visit records.
- SME: implementation prepared with OFF as default. No live writes/tests in any SME sheet or other PHANToM sheet.
## Controls
Worker variables: VISIT_EXPIRY_MODE OFF / DRY_RUN / ON, VISIT_EXPIRY_TEAM one exact supported sheet, VISIT_EXPIRY_DAYS (1–30, default 3), VISIT_EXPIRY_BATCH_SIZE (1–8, recommended 5), VISIT_EXPIRY_PILOT_BUDGET (positive integer cumulative or CONTINUOUS).
Only one selected sheet per Worker. Project allowlists differ and are checked in Worker and signed Bridge. To test another sheet, explicitly choose that sheet and DRY_RUN; review counts then ON with budget 5; verify D1/Sheet readback and next natural reconciliation before CONTINUOUS. Finish prior expiry outbox before switching. OFF prevents new jobs but existing committed jobs drain; do not roll back incompatible code before drain. No changes to report/prefill/PK/schema/cron/auth configuration.
## Tests
Both projects: all 11 Worker fixture suites, Bridge expiry fixture, existing map/report/marker regressions and new UI/revisit regression. Continuous gate was additionally tested twice per project, including actual Worker scheduled snapshot reconciliation with a stale Sheet reversal and recovery; real SQLite transaction with budget reached, later expansion, and backlog. Worker dry builds passed. This does not constitute actual SME or other-sheet testing.
## Rollback
PHANToM preceding Git 934ca13, Worker 8f408731-d727-4ad0-b631-2a14aa33dd7e, Bridge @18. SME preceding Git 99375b7, Worker 73886e85-2c84-446b-a411-919f997254d3, Bridge @4. Tag before-visit-continuous-20261207 for each. Prior DB_GBKK4 scoped backup and audit remain. Never restore outdated visit versions blindly. Concurrent direct Sheet UI edits and cross-day handset offline behavior retain the original limits.

This repository: SME.

## Deployment verification (20:35 ICT)
- Active Worker 100%: 6af87fc2-6fec-4520-bb1c-f05ddc6cac36 (OFF); Bridge @5; app https://cvs-sme.vercel.app. Worker health OK, D1 and auth configured. Original non-expiry variables and D1 binding verified against preceding deployment; cron unchanged. Bridge pinned source and HEAD compared to previous Git before deploying; health capability 1. Static Vercel HTML and UI script returned 200; script content matches local.
- DB_GBKK4 only: actual latest-batch verification SELECT returned n=5, verified=5, rows_written=0, changed_db=false. No additional live mutations triggered manually. First subsequent continuous scheduled run has not yet occurred at verification time. SME remains OFF. No other sheet data was read or tested in this final rollout.
