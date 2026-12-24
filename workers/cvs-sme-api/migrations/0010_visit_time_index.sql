CREATE INDEX IF NOT EXISTS idx_audit_visit_team_store ON audit_events(team_id,store_id,created_at) WHERE event_type='visit';
