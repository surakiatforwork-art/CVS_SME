-- Additive foundation only. Do not apply to production until registry integration is verified.
ALTER TABLE teams ADD COLUMN source_sheet_id TEXT;
ALTER TABLE teams ADD COLUMN first_seen_at TEXT;
ALTER TABLE teams ADD COLUMN last_seen_at TEXT;
ALTER TABLE teams ADD COLUMN missing_count INTEGER NOT NULL DEFAULT 0 CHECK(missing_count >= 0);
ALTER TABLE teams ADD COLUMN missing_observed_at TEXT;
ALTER TABLE teams ADD COLUMN deactivated_at TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_teams_source_sheet_id ON teams(source_sheet_id) WHERE source_sheet_id IS NOT NULL;
