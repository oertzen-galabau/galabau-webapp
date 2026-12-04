import { FIXED_ABSENCE_REASON_OPTIONS } from '@/lib/leave/fixed-absences';
import { LEAVE_TYPE_LABELS } from '@/lib/leave/labels';
import type { LeaveDayPart } from '@/lib/schedule/conflicts';
import { businessDaysBetween } from '@/lib/utils/time';

export type LeaveCalendarViewer = {
  userId: string;
  /** Darf Gründe anderer Mitarbeiter sehen (Genehmigung / alle Anträge). */
  canSeeOthersLeaveReason: boolean;
};

function dayPartLabel(dayPart?: LeaveDayPart): string {
  if (dayPart === 'morning') return ' · VM';
  if (dayPart === 'afternoon') return ' · NM';
  return '';
}

export function calendarLeaveTypeLabel(
  leaveType: string,
  viewer: LeaveCalendarViewer,
  requestUserId: string,
  options?: {
    dayPart?: LeaveDayPart;
    fixedReason?: 'teilzeit' | 'berufsschule' | 'sonstige';
    note?: string | null;
  },
): string {
  const isOwn = requestUserId === viewer.userId;
  if (!isOwn && !viewer.canSeeOthersLeaveReason) {
    return `Abwesend${dayPartLabel(options?.dayPart)}`;
  }
  if (options?.fixedReason) {
    const base =
      FIXED_ABSENCE_REASON_OPTIONS.find((o) => o.value === options.fixedReason)?.label ??
      options.fixedReason;
    return `${base}${dayPartLabel(options?.dayPart)}`;
  }
  return `${LEAVE_TYPE_LABELS[leaveType] ?? leaveType}${dayPartLabel(options?.dayPart)}`;
}

export function calendarBarTitle(
  leaveType: string,
  startDate: string,
  endDate: string,
  status: string,
  viewer: LeaveCalendarViewer,
  requestUserId: string,
  options?: {
    dayPart?: LeaveDayPart;
    fixedReason?: 'teilzeit' | 'berufsschule' | 'sonstige';
    note?: string | null;
    source?: 'request' | 'fixed';
  },
): string {
  const typeLabel = calendarLeaveTypeLabel(leaveType, viewer, requestUserId, options);
  const days = businessDaysBetween(startDate, endDate);
  const daysPart =
    options?.source === 'fixed' && options?.dayPart && options.dayPart !== 'full'
      ? '0,5 Tag (fester Rhythmus)'
      : days === 1
        ? '1 Tag'
        : `${days} Tage`;
  if (status === 'pending') {
    return `${typeLabel} (offen) – ${daysPart}`;
  }
  return `${typeLabel} – ${daysPart}`;
}

export function calendarBarTone(
  leaveType: string,
  status: string,
  viewer: LeaveCalendarViewer,
  requestUserId: string,
): 'vacation' | 'school' | 'sensitive' | 'pending' {
  const isOwn = requestUserId === viewer.userId;
  const maskReason = !isOwn && !viewer.canSeeOthersLeaveReason;
  if (status === 'pending') return 'pending';
  if (maskReason) return 'sensitive';
  if (leaveType === 'urlaub') return 'vacation';
  if (leaveType === 'schule') return 'school';
  return 'sensitive';
}

export function calendarBarLayoutStyle(
  colStart: number,
  colSpan: number,
  dayColMinPx: number,
  dayPart?: LeaveDayPart,
): { left: number; width: number } {
  const fullLeft = colStart * dayColMinPx + 2;
  const fullWidth = Math.max(0, colSpan * dayColMinPx - 4);
  if (colSpan !== 1 || !dayPart || dayPart === 'full') {
    return { left: fullLeft, width: fullWidth };
  }
  const half = Math.max(0, dayColMinPx / 2 - 3);
  if (dayPart === 'morning') return { left: fullLeft, width: half };
  return { left: fullLeft + dayColMinPx / 2, width: half };
}
