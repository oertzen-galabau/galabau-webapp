-- Subunternehmer-Stunden: manuell als abgerechnet markieren
ALTER TABLE public.subcontractor_entries
  ADD COLUMN IF NOT EXISTS billed_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS billed_by uuid NULL REFERENCES public.profiles(id);

COMMENT ON COLUMN public.subcontractor_entries.billed_at IS 'Zeitpunkt der manuellen Abrechnungs-Markierung (abgehakt).';
COMMENT ON COLUMN public.subcontractor_entries.billed_by IS 'Nutzer, der die Abrechnung markiert hat.';

CREATE INDEX IF NOT EXISTS subcontractor_entries_tenant_billed_at_idx
  ON public.subcontractor_entries (tenant_id, billed_at);

INSERT INTO tenant_role_permissions (tenant_role_id, permission_key, granted)
SELECT tr.id, 'documentation.settle_subcontractors', true
FROM tenant_roles tr
WHERE tr.slug IN ('verwaltung', 'administrator')
ON CONFLICT (tenant_role_id, permission_key) DO UPDATE SET granted = EXCLUDED.granted;