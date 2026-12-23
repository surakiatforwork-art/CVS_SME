ALTER TABLE teams ADD COLUMN access_hash TEXT;
ALTER TABLE teams ADD COLUMN access_locked INTEGER NOT NULL DEFAULT 0;
ALTER TABLE teams ADD COLUMN access_version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE supervisors ADD COLUMN access_locked INTEGER NOT NULL DEFAULT 1;
CREATE TABLE district_sessions(token_hash TEXT PRIMARY KEY,team_id TEXT NOT NULL REFERENCES teams(team_id) ON DELETE CASCADE,access_version INTEGER NOT NULL);
CREATE INDEX district_owner ON district_sessions(team_id);
