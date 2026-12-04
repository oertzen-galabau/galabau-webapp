import { addDays } from '@/lib/schedule/week';
import type { LeaveDay, LeaveDayPart } from '@/lib/schedule/conflicts';

export type EmployeeFixedAbsenceReason = 'teilzeit' | 'berufsschule' | 'sonstige';

export type EmployeeFixedAbsenceRow = {
  id: string;
  tenant_id: string;
  user_id: string;
  weekday: number;
  day_part: LeaveDayPart;
  reason: EmployeeFixedAbsenceReason;
  note: string | null;
};

/** ISO-Wochentag: Montag = 1 … Sonntag = 7 */
export function isoWeekdayFromIsoDate(dayIso: string): number {
  const d = new Date(`${dayIso}T12:00:00`);
  const js = d.getDay();
  return js === 0 ? 7 : js;
}

export function leaveTypeForFixedReason(reason: EmployeeFixedAbsenceReason): string {
  if (reason === 'berufsschule') return 'schule';
  if (reason === 'teilzeit') return 'sonstige';
  return 'sonstige';
}

export function expandFixedAbsences(
  rows: EmployeeFixedAbsenceRow[],
  rangeStart: string,
  rangeEnd: string,
): LeaveDay[] {
  const out: LeaveDay[] = [];
  for (const row of rows) {
    let cur = rangeStart;
    while (cur <= rangeEnd) {
      if (isoWeekdayFromIsoDate(cur) === row.weekday) {
        out.push({
          userId: row.user_id,
          date: cur,
          leaveType: leaveTypeForFixedReason(row.reason),
          dayPart: row.day_part,
          source: 'fixed',
          fixedReason: row.reason,
          note: row.note,
        });
      }
      cur = addDays(cur, 1);
    }
  }
  return out;
}

export function mergeLeaveDays(requestDays: LeaveDay[], fixedDays: LeaveDay[]): LeaveDay[] {
  const byKey = new Map<string, LeaveDay>();
  for (const day of fixedDays) {
    byKey.set(`${day.userId}:${day.date}:${day.dayPart ?? 'full'}`, day);
  }
  for (const day of requestDays) {
    const part = day.dayPart ?? 'full';
    byKey.set(`${day.userId}:${day.date}:${part}`, { ...day, source: 'request' });
    if (part === 'full') {
      byKey.delete(`${day.userId}:${day.date}:morning`);
      byKey.delete(`${day.userId}:${day.date}:afternoon`);
    }
  }
  return [...byKey.values()];
}

export const WEEKDAY_OPTIONS: { value: number; label: string }[] = [
  { value: 1, label: 'Montag' },
  { value: 2, label: 'Dienstag' },
  { value: 3, label: 'Mittwoch' },
  { value: 4, label: 'Donnerstag' },
  { value: 5, label: 'Freitag' },
  { value: 6, label: 'Samstag' },
  { value: 7, label: 'Sonntag' },
];

export const FIXED_ABSENCE_DAY_PART_OPTIONS: { value: LeaveDayPart; label: string }[] = [
  { value: 'full', label: 'Ganztägig' },
  { value: 'morning', label: 'Vormittag' },
  { value: 'afternoon', label: 'Nachmittag' },
];

export const FIXED_ABSENCE_REASON_OPTIONS: {
  value: EmployeeFixedAbsenceReason;
  label: string;
}[] = [
  { value: 'teilzeit', label: 'Teilzeit' },
  { value: 'berufsschule', label: 'Berufsschule' },
  { value: 'sonstige', label: 'Sonstige' },
];

export function fixedAbsencesPerCalendarYear(rows: EmployeeFixedAbsenceRow[]): number {
  let days = 0;
  for (const row of rows) {
    if (row.day_part === 'full') days += 52;
    else days += 52 * 0.5;
  }
  return days;
}