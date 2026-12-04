import type { SupabaseClient } from '@supabase/supabase-js';
import { expandFixedAbsences, mergeLeaveDays, type EmployeeFixedAbsenceRow } from '@/lib/leave/fixed-absences';
import { expandLeaveRequests, type LeaveDay } from '@/lib/schedule/conflicts';

export async function loadMergedLeaveDaysForRange(
  supabase: SupabaseClient,
  tenantId: string,
  rangeStart: string,
  rangeEnd: string,
): Promise<LeaveDay[]> {
  if (!rangeStart || !rangeEnd) return [];

  const [{ data: leaveRows }, { data: fixedRows }] = await Promise.all([
    supabase
      .from('leave_requests')
      .select('user_id, start_date, end_date, leave_type, status')
      .eq('tenant_id', tenantId)
      .eq('status', 'approved')
      .lte('start_date', rangeEnd)
      .gte('end_date', rangeStart),
    supabase
      .from('employee_fixed_absences')
      .select('id, tenant_id, user_id, weekday, day_part, reason, note')
      .eq('tenant_id', tenantId),
  ]);

  const requestDays = expandLeaveRequests(leaveRows ?? []);
  const fixedDays = expandFixedAbsences(
    (fixedRows ?? []) as EmployeeFixedAbsenceRow[],
    rangeStart,
    rangeEnd,
  );
  return mergeLeaveDays(requestDays, fixedDays);
}