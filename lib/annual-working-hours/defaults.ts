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
  work_end_friday: '14:30',
  breakfast_start: '09:00',
  breakfast_end: '09:15',
  lunch_start: '12:00',
  lunch_end: '12:30',
  lunch2_start: '00:00',
  lunch2_end: '00:00',
};

export function defaultAnnualMonths(): MonthWorkingHoursInput[] {
  return Array.from({ length: 12 }, () => ({ ...DEFAULT_MONTH_WORKING_HOURS }));
}

export function normalizeMonths(raw: unknown): MonthWorkingHoursInput[] {
  if (!Array.isArray(raw) || raw.length !== 12) {
    return defaultAnnualMonths();
  }
  return raw.map((entry) => ({
    work_start: String((entry as MonthWorkingHoursInput).work_start ?? DEFAULT_MONTH_WORKING_HOURS.work_start).slice(0, 5),
    work_end_normal: String((entry as MonthWorkingHoursInput).work_end_normal ?? DEFAULT_MONTH_WORKING_HOURS.work_end_normal).slice(0, 5),
    work_end_friday: String((entry as MonthWorkingHoursInput).work_end_friday ?? DEFAULT_MONTH_WORKING_HOURS.work_end_friday).slice(0, 5),
    breakfast_start: String((entry as MonthWorkingHoursInput).breakfast_start ?? DEFAULT_MONTH_WORKING_HOURS.breakfast_start).slice(0, 5),
    breakfast_end: String((entry as MonthWorkingHoursInput).breakfast_end ?? DEFAULT_MONTH_WORKING_HOURS.breakfast_end).slice(0, 5),
    lunch_start: String((entry as MonthWorkingHoursInput).lunch_start ?? DEFAULT_MONTH_WORKING_HOURS.lunch_start).slice(0, 5),
    lunch_end: String((entry as MonthWorkingHoursInput).lunch_end ?? DEFAULT_MONTH_WORKING_HOURS.lunch_end).slice(0, 5),
    lunch2_start: String((entry as MonthWorkingHoursInput).lunch2_start ?? DEFAULT_MONTH_WORKING_HOURS.lunch2_start).slice(0, 5),
    lunch2_end: String((entry as MonthWorkingHoursInput).lunch2_end ?? DEFAULT_MONTH_WORKING_HOURS.lunch2_end).slice(0, 5),
  }));
}