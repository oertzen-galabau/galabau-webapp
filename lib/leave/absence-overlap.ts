import type { LeaveDay, LeaveDayPart } from '@/lib/schedule/conflicts';

/** Grenze Vormittag / Nachmittag (12:00) — shortcut: keine mandantenspezifischen Pausen, bei Bedarf aus Jahresarbeitszeiten ableiten */
export const HALF_DAY_SPLIT_MINUTES = 12 * 60;

function timeToMinutes(t: string): number {
  const slice = t.slice(0, 5);
  const [h, m] = slice.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

export function absenceWindowMinutes(dayPart: LeaveDayPart): { start: number; end: number } {
  switch (dayPart) {
    case 'morning':
      return { start: 0, end: HALF_DAY_SPLIT_MINUTES };
    case 'afternoon':
      return { start: HALF_DAY_SPLIT_MINUTES, end: 24 * 60 };
    default:
      return { start: 0, end: 24 * 60 };
  }
}

export function timeRangesOverlap(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number,
): boolean {
  return aStart < bEnd && bStart < aEnd;
}

export function absenceOverlapsEntry(
  dayPart: LeaveDayPart,
  entryStart: string,
  entryEnd: string,
): boolean {
  const abs = absenceWindowMinutes(dayPart);
  const es = timeToMinutes(entryStart);
  const ee = timeToMinutes(entryEnd);
  if (ee <= es) return true;
  return timeRangesOverlap(es, ee, abs.start, abs.end);
}

export function absencesOnDate(leaves: LeaveDay[], userId: string, date: string): LeaveDay[] {
  return leaves.filter((l) => l.userId === userId && l.date === date);
}

export function isUserAbsentForEntry(
  leaves: LeaveDay[],
  userId: string,
  date: string,
  entryStart: string,
  entryEnd: string,
): boolean {
  const dayAbsences = absencesOnDate(leaves, userId, date);
  if (!dayAbsences.length) return false;

  const hasFull = dayAbsences.some((a) => (a.dayPart ?? 'full') === 'full');
  if (hasFull) return true;

  const hasMorning = dayAbsences.some((a) => a.dayPart === 'morning');
  const hasAfternoon = dayAbsences.some((a) => a.dayPart === 'afternoon');
  if (hasMorning && hasAfternoon) return true;

  return dayAbsences.some((a) =>
    absenceOverlapsEntry(a.dayPart ?? 'full', entryStart, entryEnd),
  );
}

/** Ohne Uhrzeit: nur ganztägig / VM+NM am selben Tag sperren. */
export function isClockInBlocked(
  leaves: LeaveDay[],
  userId: string,
  date: string,
  clockTime: string,
): boolean {
  const dayAbsences = absencesOnDate(leaves, userId, date);
  if (!dayAbsences.length) return false;
  const t = timeToMinutes(clockTime);
  for (const a of dayAbsences) {
    const part = a.dayPart ?? 'full';
    if (part === 'full') return true;
    if (part === 'morning' && t < HALF_DAY_SPLIT_MINUTES) return true;
    if (part === 'afternoon' && t >= HALF_DAY_SPLIT_MINUTES) return true;
  }
  const hasMorning = dayAbsences.some((a) => a.dayPart === 'morning');
  const hasAfternoon = dayAbsences.some((a) => a.dayPart === 'afternoon');
  if (hasMorning && hasAfternoon) return true;
  return false;
}

export function isUserAbsentFullDay(leaves: LeaveDay[], userId: string, date: string): boolean {
  const dayAbsences = absencesOnDate(leaves, userId, date);
  if (!dayAbsences.length) return false;
  if (dayAbsences.some((a) => (a.dayPart ?? 'full') === 'full')) return true;
  const hasMorning = dayAbsences.some((a) => a.dayPart === 'morning');
  const hasAfternoon = dayAbsences.some((a) => a.dayPart === 'afternoon');
  return hasMorning && hasAfternoon;
}