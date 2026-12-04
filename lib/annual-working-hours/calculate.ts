import { MONTH_LABELS } from './defaults';
import type { AnnualWorkingHoursSummary, MonthWorkingHoursInput } from './types';

export type MonthlySollStat = {
  monthIndex: number;
  label: string;
  weeklyMinutes: number;
  monthVolumeMinutes: number;
  workdays: number;
};

export function parseTimeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map((part) => Number(part));
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

export function breakMinutes(start: string, end: string): number {
  const s = parseTimeToMinutes(start);
  const e = parseTimeToMinutes(end);
  if (s === 0 && e === 0) return 0;
  return Math.max(0, e - s);
}

export function pauseMinutesToSubtract(
  month: MonthWorkingHoursInput,
  variant: 'normal' | 'friday',
): number {
  const lunch2 = breakMinutes(month.lunch2_start, month.lunch2_end);
  if (variant === 'friday') {
    // Freitag: kein Mittag (Mittag nur Mo–Do).
    return 0;
  }
  return (
    breakMinutes(month.lunch_start, month.lunch_end) +
    lunch2
  );
}

export function netDayMinutes(
  workStart: string,
  workEnd: string,
  month: MonthWorkingHoursInput,
  variant: 'normal' | 'friday' = 'normal',
): number {
  const start = parseTimeToMinutes(workStart);
  const end = parseTimeToMinutes(workEnd);
  return Math.max(0, end - start - pauseMinutesToSubtract(month, variant));
}

export function countWeekdaysInMonth(
  year: number,
  month1to12: number,
): { monThu: number; friday: number } {
  const daysInMonth = new Date(year, month1to12, 0).getDate();
  let monThu = 0;
  let friday = 0;
  for (let day = 1; day <= daysInMonth; day++) {
    const weekday = new Date(year, month1to12 - 1, day).getDay();
    if (weekday === 0 || weekday === 6) continue;
    if (weekday === 5) friday++;
    else monThu++;
  }
  return { monThu, friday };
}

export function formatHoursMinutes(totalMinutes: number): string {
  const rounded = Math.round(totalMinutes);
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  return `${h}:${m.toString().padStart(2, '0')}`;
}

export function weeklyMinutesFromDayMinutes(normalMinutes: number, fridayMinutes: number): number {
  return 4 * normalMinutes + fridayMinutes;
}

export function calculateAnnualWorkingHours(
  year: number,
  months: MonthWorkingHoursInput[],
): AnnualWorkingHoursSummary {
  let workdaysMonThu = 0;
  let workdaysFriday = 0;
  let yearMinutes = 0;

  for (let i = 0; i < 12; i++) {
    const month = months[i] ?? months[0];
    const { monThu, friday } = countWeekdaysInMonth(year, i + 1);
    const normalMinutes = netDayMinutes(month.work_start, month.work_end_normal, month, 'normal');
    const fridayMinutes = netDayMinutes(
      month.work_start_friday,
      month.work_end_friday,
      month,
      'friday',
    );
    workdaysMonThu += monThu;
    workdaysFriday += friday;
    yearMinutes += monThu * normalMinutes + friday * fridayMinutes;
  }

  return {
    workdaysTotal: workdaysMonThu + workdaysFriday,
    workdaysMonThu,
    workdaysFriday,
    yearMinutes,
    weekMinutes: yearMinutes / 52,
    monthMinutes: yearMinutes / 12,
  };
}

/** Soll-Ø Woche und Monatsvolumen pro Kalendermonat (wie Einstellungen › Jahresarbeitszeiten). */
export function monthlySollStatsForYear(
  year: number,
  months: MonthWorkingHoursInput[],
): MonthlySollStat[] {
  return MONTH_LABELS.map((label, index) => {
    const month = months[index] ?? months[0]!;
    const { monThu, friday } = countWeekdaysInMonth(year, index + 1);
    const normalMinutes = netDayMinutes(month.work_start, month.work_end_normal, month, 'normal');
    const fridayMinutes = netDayMinutes(
      month.work_start_friday,
      month.work_end_friday,
      month,
      'friday',
    );
    return {
      monthIndex: index,
      label,
      weeklyMinutes: weeklyMinutesFromDayMinutes(normalMinutes, fridayMinutes),
      monthVolumeMinutes: monThu * normalMinutes + friday * fridayMinutes,
      workdays: monThu + friday,
    };
  });
}