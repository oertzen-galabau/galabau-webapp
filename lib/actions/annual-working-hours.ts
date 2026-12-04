'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { canAccess, getActionContext } from '@/lib/auth/session';
import type { PermissionKey } from '@/lib/auth/permissions';
import { DEFAULT_MONTH_WORKING_HOURS, normalizeMonths } from '@/lib/annual-working-hours/defaults';
import type { MonthWorkingHoursInput } from '@/lib/annual-working-hours/types';

const FIELD_KEYS: (keyof MonthWorkingHoursInput)[] = [
  'work_start',
  'work_end_normal',
  'breakfast_start',
  'breakfast_end',
  'lunch_start',
  'lunch_end',
  'lunch2_start',
  'lunch2_end',
  'work_start_friday',
  'work_end_friday',
  'breakfast_start_friday',
  'breakfast_end_friday',
];

function requirePerm(ctx: Awaited<ReturnType<typeof getActionContext>>, key: PermissionKey) {
  if (!canAccess(ctx, key)) throw new Error('Keine Berechtigung');
}

function parseTime(value: FormDataEntryValue | null, fallback: string): string {
  const raw = String(value ?? '').trim().slice(0, 5);
  return raw || fallback;
}

function parseMonthsFromForm(formData: FormData): MonthWorkingHoursInput[] {
  const months: MonthWorkingHoursInput[] = [];
  for (let i = 1; i <= 12; i++) {
    const prefix = `m${i}_`;
    const fallback = DEFAULT_MONTH_WORKING_HOURS;
    const entry = {} as MonthWorkingHoursInput;
    for (const key of FIELD_KEYS) {
      entry[key] = parseTime(formData.get(`${prefix}${key}`), fallback[key]);
    }
    months.push(entry);
  }
  return normalizeMonths(months);
}

export async function saveTenantAnnualWorkingHours(formData: FormData) {
  const ctx = await getActionContext();
  requirePerm(ctx, 'settings.annual_working_hours');

  const year = Number(formData.get('year'));
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    throw new Error('Ungültiges Jahr');
  }

  const months = parseMonthsFromForm(formData);
  const supabase = await createClient();
  const { error } = await supabase.from('tenant_annual_working_hours').upsert(
    {
      tenant_id: ctx.tenantId,
      year,
      months,
      updated_at: new Date().toISOString(),
      updated_by: ctx.userId,
    },
    { onConflict: 'tenant_id,year' },
  );
  if (error) throw new Error(error.message);

  revalidatePath('/app/einstellungen');
}