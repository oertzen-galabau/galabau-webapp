-- Einsatzplan: Mitarbeiter sehen Gerätenamen nur, wenn tenant_equipment per RLS lesbar ist.
-- Der Join schedule_entry_equipment → tenant_equipment schlägt sonst fehl (UI zeigt „—“).

DROP POLICY IF EXISTS tenant_equipment_select ON tenant_equipment;

CREATE POLICY tenant_equipment_select ON tenant_equipment
  FOR SELECT
  USING (
    tenant_id = current_tenant_id()
    AND (
      public.is_superadmin()
      OR has_tenant_role(ARRAY['verwaltung'::user_role, 'administrator'::user_role, 'vorarbeiter'::user_role])
      OR EXISTS (
        SELECT 1 FROM tenant_role_permissions trp
        JOIN profiles p ON p.tenant_role_id = trp.tenant_role_id
        WHERE p.id = auth.uid()
          AND trp.permission_key = 'partners.view'
          AND trp.granted = true
      )
      OR EXISTS (
        SELECT 1
        FROM schedule_entry_equipment see
        JOIN schedule_entries se ON se.id = see.schedule_entry_id
        WHERE see.equipment_id = tenant_equipment.id
          AND see.tenant_id = tenant_equipment.tenant_id
          AND public.schedule_day_is_published(se.tenant_id, se.start_date)
      )
    )
  );

DROP POLICY IF EXISTS tenant_equipment_types_select ON tenant_equipment_types;

CREATE POLICY tenant_equipment_types_select ON tenant_equipment_types
  FOR SELECT
  USING (
    tenant_id = current_tenant_id()
    AND (
      public.is_superadmin()
      OR has_tenant_role(ARRAY['verwaltung'::user_role, 'administrator'::user_role, 'vorarbeiter'::user_role])
      OR EXISTS (
        SELECT 1 FROM tenant_role_permissions trp
        JOIN profiles p ON p.tenant_role_id = trp.tenant_role_id
        WHERE p.id = auth.uid()
          AND trp.permission_key = 'partners.view'
          AND trp.granted = true
      )
      OR EXISTS (
        SELECT 1
        FROM tenant_equipment te
        JOIN schedule_entry_equipment see ON see.equipment_id = te.id
        JOIN schedule_entries se ON se.id = see.schedule_entry_id
        WHERE te.equipment_type_id = tenant_equipment_types.id
          AND te.tenant_id = tenant_equipment_types.tenant_id
          AND public.schedule_day_is_published(se.tenant_id, se.start_date)
      )
    )
  );
