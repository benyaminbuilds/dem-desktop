-- Preserve the timer's original ring duration when a paused session changes task.
ALTER TABLE focus_session ADD COLUMN timer_total_ms INTEGER;
