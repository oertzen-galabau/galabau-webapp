-- Jahresarbeitszeiten pro Mandant und Kalenderjahr

CREATE TABLE IF NOT EXISTS tenant_annual_working_hours (
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  year integer NOT NULL CHECK (year >= 2000 AND year <= 2100),
  months jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  PRIMARY KEY (tenant_id, year)
);

ALTER TABLE tenant_annual_working_hours ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation_annual_working_hours ON tenant_annual_working_hours;
CREATE POLICY tenant_isolation_annual_working_hours ON tenant_annual_working_hours
  FOR ALL
  USING (
    tenant_id IN (
      SELECT tenant_id FROM profiles WHERE id = auth.uid()
    )
  )
  WITH CHECK (
    tenant_id IN (
      SELECT tenant_id FROM profiles WHERE id = auth.uid()
    )
  );

INSERT INTO tenant_role_permissions (tenant_role_id, permission_key, granted)
SELECT tr.id, 'settings.annual_working_hours', true
FROM tenant_roles tr
WHERE tr.slug IN ('verwaltung', 'administrator')
ON CONFLICT (tenant_role_id, permission_key) DO NOTHING;