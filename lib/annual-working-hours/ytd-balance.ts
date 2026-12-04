import { calculateAnnualWorkingHours, netDayMinutes } from './calculate';
import { monthConfigForDay } from './planned-pauses';
import type { MonthWorkingHoursInput } from './types';

function weekdayFromIso(dayIso: string): number {
  const [y, m, d] = dayIso.split('-').map((part) => Number(part));
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return -1;
  return new Date(y, m - 1, d).getDay();
}

function isoFromParts(year: number, month1: number, day: number): string {
  return `${year}-${month1.toString().padStart(2, '0')}-${day.toString().padStart(2, '0')}`;
}

function clampThroughDate(year: number, throughDateIso: string): string {
  const start = isoFromParts(year, 1, 1);
  const end = isoFromParts(year, 12, 31);
  if (throughDateIso < start) return '';
  if (throughDateIso > end) return end;
  return throughDateIso;
}

/** Netto-Sollminuten an einem Werktag (Mo–Fr) laut Jahresarbeitszeiten; sonst 0. */
export function plannedDayMinutesForIso(
  dayIso: string,
  months: MonthWorkingHoursInput[],
): number {
  const weekday = weekdayFromIso(dayIso);
  if (weekday === 0 || weekday === 6) return 0;
  const month = monthConfigForDay(dayIso, months);
  if (!month) return 0;
  if (weekday === 5) {
    return netDayMinutes(month.work_start_friday, month.work_end_friday, month, 'friday');
  }
  return netDayMinutes(month.work_start, month.work_end_normal, month, 'normal');
}

/** Summe Sollminuten für alle Werktage vom 1.1. bis einschließlich throughDateIso (Kalenderjahr). */
export function targetMinutesThroughDate(
  year: number,
  months: MonthWorkingHoursInput[],
  throughDateIso: string,
): number {
  const through = clampThroughDate(year, throughDateIso);
  if (!through) return 0;

  let total = 0;
  const [, , endDayStr] = through.split('-');
  const endDay = Number(endDayStr);
  const endMonth = Number(through.slice(5, 7));

  for (let month1 = 1; month1 <= endMonth; month1++) {
    const daysInMonth = new Date(year, month1, 0).getDate();
    const lastDay = month1 === endMonth ? endDay : daysInMonth;
    for (let day = 1; day <= lastDay; day++) {
      total += plannedDayMinutesForIso(isoFromParts(year, month1, day), months);
    }
  }
  return total;
}

export type YearTimeBalance = {
  year: number;
  yearTargetMinutes: number;
  ytdTargetMinutes: number;
  approvedMinutes: number;
  balanceMinutes: number;
};

export function buildYearTimeBalance(
  year: number,
  months: MonthWorkingHoursInput[],
  approvedMinutesYtd: number,
  throughDateIso: string,
): YearTimeBalance {
  const summary = calculateAnnualWorkingHours(year, months);
  const ytdTargetMinutes = targetMinutesThroughDate(year, months, throughDateIso);
  return {
    year,
    yearTargetMinutes: summary.yearMinutes,
    ytdTargetMinutes,
    approvedMinutes: approvedMinutesYtd,
    balanceMinutes: approvedMinutesYtd - ytdTargetMinutes,
  };
}