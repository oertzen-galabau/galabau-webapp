import type { SupabaseClient } from '@supabase/supabase-js';
import { loadAnnualWorkingHoursMonths } from '@/lib/annual-working-hours/load';
import {
  plannedPausesForDay,
  plannedWorkTimesForDay,
  monthConfigForDay,
  type PlannedPause,
} from '@/lib/annual-working-hours/planned-pauses';
import { defaultAnnualMonths } from '@/lib/annual-working-hours/defaults';

export type AnnualPlannedDay = {
  plannedStartTime: string;
  plannedEndTime: string;
  plannedPauses: PlannedPause[];
};

function toDbTime(hhmm: string): string {
  return `${hhmm.trim().slice(0, 5)}:00`;
}

/** Soll-Beginn, -Ende und Pausen für ein Datum aus den Jahresarbeitszeiten. */
export async function getAnnualPlannedDayForDate(
  supabase: SupabaseClient,
  tenantId: string,
  workDate: string,
): Promise<AnnualPlannedDay> {
  const year = Number(workDate.slice(0, 4));
  let months = defaultAnnualMonths();
  if (Number.isFinite(year)) {
    months = await loadAnnualWorkingHoursMonths(supabase, tenantId, year);
  }
  const month = monthConfigForDay(workDate, months) ?? months[0]!;
  const times = plannedWorkTimesForDay(workDate, month);
  return {
    plannedStartTime: toDbTime(times.start),
    plannedEndTime: toDbTime(times.end),
    plannedPauses: plannedPausesForDay(workDate, month),
  };
}