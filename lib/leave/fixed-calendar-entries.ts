import {
  expandFixedAbsences,
  leaveTypeForFixedReason,
  type EmployeeFixedAbsenceRow,
} from '@/lib/leave/fixed-absences';
import type { LeaveCalendarRequest } from '@/lib/leave/calendar-layout';

export function fixedAbsencesToCalendarRequests(
  rows: EmployeeFixedAbsenceRow[],
  rangeStart: string,
  rangeEnd: string,
): LeaveCalendarRequest[] {
  const days = expandFixedAbsences(rows, rangeStart, rangeEnd);
  return days.map((day) => ({
    id: `fixed:${day.userId}:${day.date}:${day.dayPart ?? 'full'}`,
    user_id: day.userId,
    leave_type: leaveTypeForFixedReason(day.fixedReason ?? 'sonstige'),
    start_date: day.date,
    end_date: day.date,
    status: 'approved',
    day_part: day.dayPart,
    source: 'fixed',
    fixed_reason: day.fixedReason,
    note: day.note,
  }));
}