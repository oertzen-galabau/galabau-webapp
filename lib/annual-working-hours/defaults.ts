import type { MonthWorkingHoursInput } from './types';

export const MONTH_LABELS = [
  'Januar',
  'Februar',
  'März',
  'April',
  'Mai',
  'Juni',
  'Juli',
  'August',
  'September',
  'Oktober',
  'November',
  'Dezember',
] as const;

export const DEFAULT_MONTH_WORKING_HOURS: MonthWorkingHoursInput = {
  work_start: '08:00',
  work_end_normal: '16:30',
  breakfast_start: '09:00',
  breakfast_end: '09:15',
  lunch_start: '12:00',
  lunch_end: '12:30',
  lunch2_start: '00:00',
  lunch2_end: '00:00',
  work_start_friday: '08:00',
  work_end_friday: '14:30',
  /** 00:00 = kein separates Freitags-Frühstück → Plan nutzt Mo–Do-Frühstück als Fallback */
  breakfast_start_friday: '00:00',
  breakfast_end_friday: '00:00',
};

export function defaultAnnualMonths(): MonthWorkingHoursInput[] {
  return Array.from({ length: 12 }, () => ({ ...DEFAULT_MONTH_WORKING_HOURS }));
}

export function normalizeMonths(raw: unknown): MonthWorkingHoursInput[] {
  if (!Array.isArray(raw) || raw.length !== 12) {
    return defaultAnnualMonths();
  }
  return raw.map((entry) => {
    const e = entry as Partial<MonthWorkingHoursInput> & { work_end_friday?: string };
    const workStart = String(e.work_start ?? DEFAULT_MONTH_WORKING_HOURS.work_start).slice(0, 5);
    return {
      work_start: workStart,
      work_end_normal: String(e.work_end_normal ?? DEFAULT_MONTH_WORKING_HOURS.work_end_normal).slice(0, 5),
      breakfast_start: String(e.breakfast_start ?? DEFAULT_MONTH_WORKING_HOURS.breakfast_start).slice(0, 5),
      breakfast_end: String(e.breakfast_end ?? DEFAULT_MONTH_WORKING_HOURS.breakfast_end).slice(0, 5),
      lunch_start: String(e.lunch_start ?? DEFAULT_MONTH_WORKING_HOURS.lunch_start).slice(0, 5),
      lunch_end: String(e.lunch_end ?? DEFAULT_MONTH_WORKING_HOURS.lunch_end).slice(0, 5),
      lunch2_start: String(e.lunch2_start ?? DEFAULT_MONTH_WORKING_HOURS.lunch2_start).slice(0, 5),
      lunch2_end: String(e.lunch2_end ?? DEFAULT_MONTH_WORKING_HOURS.lunch2_end).slice(0, 5),
      work_start_friday: String(
        e.work_start_friday ?? e.work_start ?? DEFAULT_MONTH_WORKING_HOURS.work_start_friday,
      ).slice(0, 5),
      work_end_friday: String(e.work_end_friday ?? DEFAULT_MONTH_WORKING_HOURS.work_end_friday).slice(0, 5),
      breakfast_start_friday: String(
        e.breakfast_start_friday ?? DEFAULT_MONTH_WORKING_HOURS.breakfast_start_friday,
      ).slice(0, 5),
      breakfast_end_friday: String(
        e.breakfast_end_friday ?? DEFAULT_MONTH_WORKING_HOURS.breakfast_end_friday,
      ).slice(0, 5),
    };
  });
}