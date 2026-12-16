# Dynamic team registry

The signed bridge inventory is scoped to TEAM_SPREADSHEET_ID. The hourly job
and Admin Sync read it before field reconciliation. After a successful sync
reload the map to refresh its team list. Keep the original tab when renaming.
An eligible tab needs at least one store and the project store headers
(list/id, name, location, visited, account, number, account_name,
lastVisitedDate, route/rount, noted). Reuse a working header row.
The list value is a store identity. Do not renumber existing rows.
Blank placeholders may have numeric list values and unchecked visits.

Hidden, internal (__), backup, template, archive and malformed tabs do not
participate. A known tab in quarantine retains its last data. Two consecutive
fresh complete snapshots missing its sheet ID deactivate a team. A new tab
with the old name gets a separate ID. Restoring the original ID restores
access. An entirely empty eligible inventory fails closed. Review invalid
and changes under inbound.registry in sync_runs. Existing outbox entries
are retained. A skipped team does not participate in field projection or
expiry. Old metadata keyed by title is accepted at initial binding only.

Release order: back up D1 and Apps Script, deploy the matching bridge,
apply migration 0007, deploy the Worker, verify active teams and store
counts, publish UI. For rollback stop scheduled and manual sync first.
Review renamed or recreated tabs against the static allowlist before
switching TEAM_DISCOVERY_MODE to STATIC. Static snapshots can deactivate
additional teams. Keep the additive schema, do not drop data. Restore the
previous application versions only after checking their sheet mappings.
