import type { SupabaseClient } from '@supabase/supabase-js';
import { planBadWeatherKey } from '@/lib/schedule/member-flags';

/** Ob ein Mitarbeiter an einem Arbeitstag im Einsatzplan als Schlechtwetter markiert ist. */
export async function hasPlanBadWeather(
  supabase: SupabaseClient,
  tenantId: string,
  userId: string,
  workDate: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from('schedule_entry_members')
    .select('id, schedule_entries!inner(start_date, tenant_id)')
    .eq('tenant_id', tenantId)
    .eq('user_id', userId)
    .eq('bad_weather', true)
    .eq('schedule_entries.start_date', workDate)
    .eq('schedule_entries.tenant_id', tenantId)
    .limit(1);
  if (error) throw new Error(error.message);
  return (data?.length ?? 0) > 0;
}

/** Keys `userId:workDate` für mehrere ausstehende Zeiteinträge. */
export async function loadPlanBadWeatherKeys(
  supabase: SupabaseClient,
  tenantId: string,
  pairs: Array<{ userId: string; workDate: string }>,
): Promise<Set<string>> {
  const keys = new Set<string>();
  if (!pairs.length) return keys;

  const dates = [...new Set(pairs.map((p) => p.workDate))];
  const userIds = [...new Set(pairs.map((p) => p.userId))];

  const { data, error } = await supabase
    .from('schedule_entry_members')
    .select('user_id, schedule_entries!inner(start_date)')
    .eq('tenant_id', tenantId)
    .eq('bad_weather', true)
    .in('user_id', userIds)
    .in('schedule_entries.start_date', dates);

  if (error) throw new Error(error.message);

  for (const row of data ?? []) {
    const entry = row.schedule_entries as { start_date: string } | { start_date: string }[] | null;
    const startDate = Array.isArray(entry) ? entry[0]?.start_date : entry?.start_date;
    if (!startDate) continue;
    keys.add(planBadWeatherKey(row.user_id, startDate));
  }
  return keys;
}
