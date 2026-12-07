# CVS — Project Map & Engineering Handoff
Updated: 2026-12-07 | Scope: PHANToM CVS + SME CVS

## Start here
"CVS" means both parallel web projects. Implement equivalent functionality in both; never copy project-specific endpoints, account catalogs, data, auth configuration or deployment settings blindly. Keep Leaflet/OpenStreetMap; Google Maps migration is deferred because of potential costs. Audit status is recorded in CVS_CODE_AUDIT_2026-12-07.md. Recheck HEAD, working tree and current source before editing: line references are anchors at the audited baseline, not permanent APIs.

| Project | Local root | Remote | Audited main |
|---|---|---|---|
| PHANToM | C:\Project_winsurf\CVS | surakiatforwork-art/CVS_PHANToM | 4ae60ca |
| SME | C:\Project_winsurf\CVS_SME | surakiatforwork-art/CVS_SME | b7403a2 |

## Architecture mind map
```mermaid
mindmap
  root((CVS parallel projects))
    Web shell index.html
      Map and list
        Leaflet OSM
        GPS and navigation
        Route filters and visited state
        Location editor
      Report popup
        REPORT_SESSION and REPORT_CTX
        Config cache and iframe
        runReportPrefill_ and verified synchronous apply
      Cache and localStorage
        PLACES and sheet snapshot
        Visit outbox
        Noted outbox
        History
    Tools
      Report.html
        SKU checks and order quantities
        Summary and promotion media
        Issue and note
        Save Copy LINE and print
      ReportAdmin.html
        Account config and sort
        Config sync
      order-pk.js
      backend-client.js
      worker-auth.js
      Mjob_Helper and Timestamp
    Backend per project
      Cloudflare Worker
        teams and stores
        report-config
        D1 field revisions
        idempotency and outbox
      D1 migrations 0001 to 0006
      Apps Script bridge
        Google Sheets
        field edit tracking
        snapshot and writes
      Hourly sync and conflict resolution
    Local verification
      Node smoke and regression
      SQLite binding test
      Report compact PK test
    PHANToM local native MVP
      android-app
      Kotlin Compose and MapLibre
      not tracked in audited web repository
```

## Data flow
```mermaid
flowchart TD
  S[Google Sheets] <--> B[Apps Script bridge]
  B <--> W[Cloudflare Worker sync cycle]
  W <--> D[(D1 stores and report config)]
  D --> W
  W --> C[backend-client.js]
  C --> P[index.html PLACES and cache]
  O[Browser noted and visit outboxes] --> P
  P --> F[Report iframe Tools/Report.html]
  C --> K[Account report config cache]
  K --> F
  F -->|Save or Copy| O
  O -->|Sync pending writes| C
  F --> H[Local report history]
  F --> L[LINE and print workflows]
  A[Tools/ReportAdmin.html] --> C
```

## Source lookup table
| Concern | File and symbol |
|---|---|
| Map / GPS | index.html initMap (2826), setCurrentLocation (2892 approx), renderMap (4335) |
| Location editor | index.html openLocationEditor (3184 approx), saveLocationEditor_ |
| Report popup | index.html openReport (3700), closeReport (3784), repClose markup (1686) |
| Session identity | index.html buildReportSession_ (3405), resolveSafeReportCopyContext_ (3458) |
| Saved data decode | index.html readPlaceNoted_ (3578), buildReportPrefillPayload_ (3631) |
| Refill transport | index.html runReportPrefill_, reportSavedPlace_, refreshReport_, reportRequestCurrent_; Tools/Report.html __PT_APPLY_PREFILL |
| Config cache | index.html refreshReportConfigCache_ (2116); Tools/Report.html getLatestReportConfig (1789), loadOnlineReportConfig (1868) |
| Apply saved data | Tools/Report.html applyPrefill (3168); applySkuChecksToDom (2146), applyPromotionMediaSelectionsToDom (2279), applyOrderQuantitiesToDom (PHANToM 2125, SME 2076) |
| Save and copy | Tools/Report.html buildNotedPayloadForParent (2296), queueEmbeddedNotedOutbox (2309), doSave (2855), notifyParentReportCopied (2334), notifyParentReportSaved (2359) |
| Local state / write | index.html readNotedOutbox_ (4579), applyNotedOutboxToResult_ (4637), syncNotedOutbox_ (4686), persistReportNotedFromPayload_ (4840), doLoadPlaces_ (4915) |
| Report admin | Tools/ReportAdmin.html sync (PHANToM 152, SME 151), applyDraggedOrder (79) |
| API transport | Tools/backend-client.js workerPlaces (79), workerReportConfig (94), workerMutation (101) |
| Worker | workers/cvs-phantom-api-dev/src/index.js or workers/cvs-sme-api/src/index.js: getStores, getReportConfig, mutateStoreField, saveReportConfig, runSyncCycle, processOutbox, handleSheetSnapshot |
| Sheets bridge | apps-script/cvs-phantom-bridge-dev/Code.js or apps-script/cvs-sme-bridge/Code.js: getPlaces_, saveNoted_, setField_, getReportConfig_, saveReportConfigBulk_, buildFreshSheetSnapshot_ |
| Tests | test/7eleven-report-compact.mjs; workers/*/test/*.mjs; PHANToM apps-script/*/test/bridge-smoke.cjs |

## Report state boundaries
- Saved store record `noted` v4: locationArea, issue, note, skuChecks, orderQuantities, summarySelections, promotionMediaSelections; reportDateISO and updatedAt are also written by parent save logic. Protected field: reportDateISO is never restored from a store note. Prefill and Refresh preserve the displayed date and its mode; default/manual date behavior remains unchanged.
- Identity = sheetName + placeId + session token, plus account/branch metadata validation. Never resolve only by branch ID across sheets.
- Account catalog and monthly STAR/SKIP flags are not per-store draft values. Keep them unchanged by Refresh.
- Explicit Save and Copy enqueue a durable noted outbox; unsaved edits inside the embedded form are distinct from already-saved pending writes. Keep pending saves even when refreshing. Local history and standalone drafts are separate.
- Worker is the default API path; legacy mode exists. Sync is hourly in checked-in wrangler config; actual deployment not verified. Do not force a Sheet sync for each popup refresh.
- For Refresh use a read-only latest store snapshot + pending saved outbox, with validated catalog; full replace current store form on success; no confirmation dialog. On retrieval/apply failure retain pre-refresh visible form. No save, copy, history creation, visit changes, or queue deletion.

## Original implementation checklist (historical)
1. Recheck both git trees and existing work. Read audit and this map.
2. Add same Refresh icon immediately left of repClose in both index.html files.
3. Use session-scoped operation and one in-flight refresh. Cancel/invalidate old callbacks when closing/reopening.
4. Get current saved store state and latest verified config. Handle offline/cache explicitly.
5. Apply normalized full replacement only when ready, verify actual rendered applicable keys, report missing retired/disabled keys separately, bounded retry <=3.
6. Preserve prior form on failure; don't touch global flags, saved pending writes, history, database schema or unrelated features.
7. Test both repositories with fixtures: incomplete prefill, reset unsaved values, slow/out-of-order requests, rapid A/B open, close during load, pending saves, no saved note, stale catalog, failure/offline, account-specific flags and existing report/PK flow.
8. Review paired diffs; release/deploy only with separate approval.

## Implementation update — 2026-12-07
- Open and Refresh share `runReportPrefill_`. The parent waits for the catalog, re-resolves the store by sheet + ID, overlays pending saved outbox data, and calls the iframe's synchronous `__PT_APPLY_PREFILL`. Old interval/message ACK flow removed.
- Manual Refresh reads current backend store data and verified catalog. It replaces unsaved store fields without confirmation; if retrieval/apply fails, preserve the existing draft. Open may use an explicitly indicated cached/built-in catalog when offline. Retry at most three attempts; timeout stops the operation.
- The iframe verifies applicable rendered text, SKU, order, summary and promotion inputs, distinguishes inactive/unknown IDs, and rolls back original DOM nodes if application fails. Normalizers retain dynamic catalog IDs until rendering. Date and shared flags are protected.
- Cross-sheet local note patching is guarded by sheet identity. No database schema or backend deployment changes.
- Test: `test/report-refresh-browser.mjs` (Playwright Chromium, local fixture, real iframe, mock API). Install playwright in a test workspace or set PLAYWRIGHT_PATH to an existing installation. Run with node. Ten scenarios per project.
- Existing source line numbers above describe the audit baseline; use symbol names to locate the updated implementation.

## Appearance layer — 2026-12-07
- Tools/cvs-appearance.css contains the common light/dark color tokens and UI refinements for index.html, Tools/Report.html, and Tools/ReportAdmin.html.
- Tools/cvs-appearance.js applies the preference before rendering and stores system, light, or dark in PT_CVS_APPEARANCE_V1 (localStorage). System changes and same-origin iframe/tab storage updates propagate without reloading report data.
- Vector UI icons are locally rendered; outgoing LINE report text and saved data values are not converted. Compact map header remains 25% on mobile; Leaflet tile appearance uses a local CSS filter in dark mode, without changing the tile provider.
- Unslop design guidance: Damir Sokolovsky, https://github.com/heydamir/unslop (CC BY 4.0).
- Test: node test/appearance-browser.mjs with Playwright installed or PLAYWRIGHT_PATH configured. Fixture tests theme persistence, iframe sync, system changes, SVG rendering, dynamic stats, and mobile map dimensions. No live production or physical-device test in this pass.

### Theme and map FAB refinement
- Brand-tinted headers and store cards, semantic remaining/visited stats, and solid accent primary controls in both themes.
- Map controls are a right-aligned vertical stack: fitPill, mePill, mapHistoryFab; all use original event bindings, static SVG icons and theme tokens. GPS request/status remains in the map toolbar. On mobile with an open marker popup, labels collapse to 44px icon buttons; history retains its primary accent. The main header remains 25% of the mobile viewport.
- Report SKU focus/skip options and report text examples retain literal emoji. UI-only icons elsewhere remain SVG; copied report text, saved IDs, and Prefill/Refresh logic are unchanged.
- Appearance browser regression now checks both themes across six viewport sizes, FAB ordering, bounds and original handler wiring with spies, and literal report emoji in the real iframe, including regenerated rows.

### Compact map speed dial and branch information
- The mapFabToggle opens mapFabActions upward and rotates its chevron down; selection, outside pointer press, Escape and leaving map close it. Existing fitPill, mePill and mapHistoryFab IDs/handlers are retained. Collapsed actions are inert and excluded from keyboard navigation.
- Report branch-info-grid pairs account with branchCode, gives branchName a full row, pairs reportDate with locationArea, and keeps customerGroup and helper text compact. Field IDs, Prefill/Refresh, date policy and saved data semantics unchanged.
- Appearance regression verifies collapsed/expanded states in both themes across six viewports, original action wiring, keyboard/outside dismissal and branch fields in the actual iframe across five widths.

### Header contrast and persistent map actions
- The header uses distinct mint/teal surfaces in light and dark, with a defined bottom edge. The refresh status has its own responsive grid cell, wraps instead of truncating, and moves above refresh/sync on narrow phones. Main map header remains 25% on mobile.
- GPS (gpsPill) moved into mapFabActions; gpsFabStatus shows original request state without replacing the button icon. The existing GPS mode setting (normal one-shot/realtime) and request handler remain unchanged. Empty mobile map toolbar is hidden.
- All four actions remain expanded after selection. Toggle, outside press, Escape, and leaving map dismiss the menu; history overlay interactions are excluded from outside dismissal. Short viewport menus can scroll.
- Appearance fixture checks all refresh status strings and long sync count in list/map views in both themes, nine viewport sizes, and both GPS modes through stubbed request callbacks.

### Native / Glass presentation and rollback
- PT_CVS_STYLE_V1 stores native (default), glass, or classic separately from the existing light/dark/system theme preference. Settings > Appearance > รูปแบบหน้าตา changes the visual style immediately, including same-origin report frames, without reloading or changing report values.
- Native uses neutral surfaces, flat statistic rows and a standard bottom navigation; Glass adds selective translucent controls and an opaque fallback, not map-wide blur. Classic retains the prior UI plus the style chooser. All new styling is screen-only, retaining the preexisting print CSS.
- Source rollback checkpoint tag ui-before-native-20261207: f66e0cf (PHANToM), acdb741 (SME). To roll back code after deployment, revert the redesign commit rather than resetting shared branch history.
- CVS_TEST_STYLE=native|glass|classic runs appearance-browser.mjs with the relevant style, both themes, nine viewport sizes, original FAB/GPS handlers, status labels, report iframe style sync, unsaved field preservation and reload persistence.

### Mockup fidelity: real visit progress and map canvas
- Native/Glass header now stacks count labels and values above a horizontal visited/total progress rail and percent. renderStats derives it from the same route-scoped renderTopStats output, shows unknown until counts arrive, and handles 0/100% safely. Classic hides the rail and retains the old layout.
- Mobile map header stays at 25% viewport height. Native/Glass map canvas fills the available width/height; the chevron speed dial is a circular 44px button in both states. Four actions retain their labels, handlers, and expanded behavior.
- Appearance fixture tests actual renderTopStats route changes, loading/empty/complete progress, rail dimensions and count alignment, map canvas bounds, all existing responsive and rollback checks.

### Native contrast and configurable marker copy
- Native-only header and bottom navigation use stronger distinct mint/teal surfaces; active tab has a subtle filled background. Glass/Classic palettes and layout remain unchanged.
- Settings > ข้อมูลสำหรับคัดลอก uses three checkboxes, live preview and existing Save/Cancel. storeCopyFields in PT_GBKK4_SETTINGS_V1 defaults to all three true; at least one must be selected. The marker copy handler reads account, number and account_name separately, skips missing fields and never substitutes a composite display label. Report COPY is unchanged.
