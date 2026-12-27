-- Keep project attribution for focus sessions that have no task.
ALTER TABLE focus_session ADD COLUMN project_id TEXT REFERENCES project(id) ON DELETE SET NULL;

CREATE INDEX idx_session_project ON focus_session(project_id) WHERE project_id IS NOT NULL;
