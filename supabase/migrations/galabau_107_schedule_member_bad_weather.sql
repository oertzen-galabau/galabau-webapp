-- Einsatzplan: Einplanen vs. Schlechtwetter pro Mitarbeiter am Einsatz
ALTER TABLE schedule_entry_members
  ADD COLUMN IF NOT EXISTS assigned boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS bad_weather boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN schedule_entry_members.assigned IS 'Checkbox Einplanen; false = nur Schlechtwetter-Kennzeichnung';
COMMENT ON COLUMN schedule_entry_members.bad_weather IS 'Plan-Kennzeichnung Schlechtwetter (KUG); steuert Freigabe-Vorbelegung';

ALTER TABLE schedule_entry_members
  DROP CONSTRAINT IF EXISTS schedule_entry_members_role_check;

ALTER TABLE schedule_entry_members
  ADD CONSTRAINT schedule_entry_members_role_check
  CHECK (assigned OR bad_weather);
