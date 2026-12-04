import type { SupabaseClient } from '@supabase/supabase-js';
import { defaultAnnualMonths, normalizeMonths } from './defaults';
import type { MonthWorkingHoursInput } from './types';

export async function listAnnualWorkingHoursYears(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<number[]> {
  const { data, error } = await supabase
    .from('tenant_annual_working_hours')
    .select('year')
    .eq('tenant_id', tenantId)
    .order('year', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => row.year as number);
}

export async function loadAnnualWorkingHoursMonths(
  supabase: SupabaseClient,
  tenantId: string,
  year: number,
): Promise<MonthWorkingHoursInput[]> {
  const { data, error } = await supabase
    .from('tenant_annual_working_hours')
    .select('months')
    .eq('tenant_id', tenantId)
    .eq('year', year)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data?.months) return defaultAnnualMonths();
  return normalizeMonths(data.months);
}