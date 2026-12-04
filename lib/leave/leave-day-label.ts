import { FIXED_ABSENCE_REASON_OPTIONS } from '@/lib/leave/fixed-absences';
import { formatLeaveType } from '@/lib/leave/labels';
import type { LeaveDay, LeaveDayPart } from '@/lib/schedule/conflicts';

function dayPartSuffix(dayPart?: LeaveDayPart): string {
  if (dayPart === 'morning') return ' (Vormittag)';
  if (dayPart === 'afternoon') return ' (Nachmittag)';
  return '';
}

export function formatLeaveDayLabel(day: LeaveDay): string {
  let typeLabel: string;
  if (day.source === 'fixed' && day.fixedReason) {
    typeLabel =
      FIXED_ABSENCE_REASON_OPTIONS.find((o) => o.value === day.fixedReason)?.label ??
      day.fixedReason;
    if (day.fixedReason === 'sonstige' && day.note) {
      typeLabel = `${typeLabel} (${day.note})`;
    }
  } else {
    typeLabel = formatLeaveType(day.leaveType, day.note);
  }
  return `${typeLabel}${dayPartSuffix(day.dayPart)}`;
}