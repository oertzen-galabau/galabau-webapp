import { breakMinutes } from '@/lib/annual-working-hours/calculate';
import type { MonthWorkingHoursInput } from '@/lib/annual-working-hours/types';

export type PlannedPauseKind = 'breakfast' | 'lunch' | 'lunch2';

export type PlannedPause = {
  kind: PlannedPauseKind;
  label: string;
  start: string;
  end: string;
};

const PAUSE_LABELS: Record<PlannedPauseKind, string> = {
  breakfast: 'Frühstück',
  lunch: 'Mittag',
  lunch2: 'Mittag 2',
};

function sliceTime(t: string): string {
  return t.slice(0, 5);
}

function addInterval(
  out: PlannedPause[],
  kind: PlannedPauseKind,
  start: string,
  end: string,
): void {
  const s = sliceTime(start);
  const e = sliceTime(end);
  if (breakMinutes(s, e) <= 0) return;
  out.push({ kind, label: PAUSE_LABELS[kind], start: s, end: e });
}

/** Pausen für ein Kalenderdatum aus dem Monats-Slice der Jahresarbeitszeiten (mandantenweit). */
export function plannedPausesForDay(
  dayIso: string,
  month: MonthWorkingHoursInput,
): PlannedPause[] {
  const [, monthStr] = dayIso.split('-');
  const monthIndex = Number(monthStr);
  if (!Number.isFinite(monthIndex) || monthIndex < 1 || monthIndex > 12) {
    return [];
  }

  const out: PlannedPause[] = [];
  addInterval(out, 'breakfast', month.breakfast_start, month.breakfast_end);
  addInterval(out, 'lunch', month.lunch_start, month.lunch_end);
  addInterval(out, 'lunch2', month.lunch2_start, month.lunch2_end);
  return out;
}

export function monthConfigForDay(
  dayIso: string,
  months: MonthWorkingHoursInput[],
): MonthWorkingHoursInput | null {
  const [, monthStr] = dayIso.split('-');
  const idx = Number(monthStr) - 1;
  if (!Number.isFinite(idx) || idx < 0 || idx > 11) return null;
  return months[idx] ?? null;
}

export function plannedPausesForDayFromYear(
  dayIso: string,
  months: MonthWorkingHoursInput[],
): PlannedPause[] {
  const month = monthConfigForDay(dayIso, months);
  if (!month) return [];
  return plannedPausesForDay(dayIso, month);
}

/** Kompakt für Wochenkopf / PDF: `09:00–09:15 · 12:00–12:30` */
export function formatPlannedPausesShort(pauses: PlannedPause[]): string {
  if (!pauses.length) return '';
  return pauses.map((p) => `${p.start}–${p.end}`).join(' · ');
}

/** PDF-Kopf: `Frühstück 09:00–09:15, Mittag 12:00–12:30` */
export function formatPlannedPausesForPdf(pauses: PlannedPause[]): string {
  if (!pauses.length) return '';
  return pauses.map((p) => `${p.label} ${p.start}–${p.end}`).join(', ');
}

export function plannedPausesByDays(
  days: string[],
  monthsByYear: Map<number, MonthWorkingHoursInput[]>,
): Record<string, PlannedPause[]> {
  const out: Record<string, PlannedPause[]> = {};
  for (const day of days) {
    const year = Number(day.slice(0, 4));
    const months = monthsByYear.get(year);
    out[day] = months ? plannedPausesForDayFromYear(day, months) : [];
  }
  return out;
}