-- Persist venue notification preferences from Settings.
-- Stored as JSONB so we can add/remove toggles without further migrations.

ALTER TABLE venues
  ADD COLUMN IF NOT EXISTS notification_prefs jsonb NOT NULL DEFAULT '{}'::jsonb;
