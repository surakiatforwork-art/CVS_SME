CREATE TABLE supervisors (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 0,
  password_hash TEXT, auth_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE supervisor_teams (
  supervisor_id TEXT NOT NULL REFERENCES supervisors(id),
  team_id TEXT NOT NULL REFERENCES teams(team_id),
  PRIMARY KEY(supervisor_id,team_id)
);
CREATE TABLE supervisor_sessions (
  token_hash TEXT PRIMARY KEY, supervisor_id TEXT NOT NULL REFERENCES supervisors(id),
  auth_version INTEGER NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX supervisor_sessions_owner ON supervisor_sessions(supervisor_id);
CREATE TABLE supervisor_store_state (
  supervisor_id TEXT NOT NULL REFERENCES supervisors(id),
  team_id TEXT NOT NULL REFERENCES teams(team_id), store_id TEXT NOT NULL,
  visited INTEGER NOT NULL DEFAULT 0 CHECK(visited IN (0,1)),
  last_visited_date TEXT, noted TEXT NOT NULL DEFAULT '',
  noted_version INTEGER NOT NULL DEFAULT 0, visit_version INTEGER NOT NULL DEFAULT 0,
  noted_request TEXT, visit_request TEXT,
  updated_at TEXT NOT NULL, PRIMARY KEY(supervisor_id,team_id,store_id)
);
