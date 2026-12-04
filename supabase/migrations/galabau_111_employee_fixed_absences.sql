-- Feste Abwesenheitstage pro Mitarbeiter (Wochentag + ganztags / Vormittag / Nachmittag)

CREATE TYPE public.employee_fixed_absence_day_part AS ENUM ('full', 'morning', 'afternoon');

CREATE TYPE public.employee_fixed_absence_reason AS ENUM ('teilzeit', 'berufsschule', 'sonstige');

CREATE TABLE public.employee_fixed_absences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  weekday smallint NOT NULL CHECK (weekday BETWEEN 1 AND 7),
  day_part public.employee_fixed_absence_day_part NOT NULL DEFAULT 'full',
  reason public.employee_fixed_absence_reason NOT NULL,
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, weekday, day_part)
);

CREATE INDEX employee_fixed_absences_tenant_user_idx
  ON public.employee_fixed_absences (tenant_id, user_id);

ALTER TABLE public.employee_fixed_absences ENABLE ROW LEVEL SECURITY;

CREATE POLICY employee_fixed_absences_select ON public.employee_fixed_absences
  FOR SELECT
  USING (
    tenant_id = public.current_tenant_id()
    AND (
      user_id = auth.uid()
      OR public.user_can_view_team_member_leave()
      OR (
        public.user_can_schedule_view()
      )
    )
  );

CREATE POLICY employee_fixed_absences_mutate ON public.employee_fixed_absences
  FOR ALL
  USING (
    tenant_id = public.current_tenant_id()
    AND public.has_tenant_permission('team.edit_profile')
  )
  WITH CHECK (
    tenant_id = public.current_tenant_id()
    AND public.has_tenant_permission('team.edit_profile')
  );