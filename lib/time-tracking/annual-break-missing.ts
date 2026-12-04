import type { PlannedPause } from '@/lib/annual-working-hours/planned-pauses';
import type { TimeEntryInterval } from '@/lib/types/database';
import { parseTime } from '@/lib/utils/time';

export type ManualBreakSlot = { start: string; end: string };

export function defaultManualBreakFromPlanned(
  plannedPauses: PlannedPause[],
  kind: 'breakfast' | 'lunch',
): ManualBreakSlot | null {
  const row = plannedPauses.find((p) => p.kind === kind);
  if (!row) return null;
  return { start: row.start, end: row.end };
}

function pauseMinutesInIntervals(intervals: TimeEntryInterval[]): number {
  let total = 0;
  for (const row of intervals) {
    if (row.phase !== 'pause' || !row.ended_at) continue;
    const start = parseTime(row.started_at.slice(11, 19));
    const end = parseTime(row.ended_at.slice(11, 19));
    if (start != null && end != null && end > start) total += end - start;
  }
  return total;
}

function confirmedKindMinutes(
  intervals: TimeEntryInterval[],
  kind: 'breakfast' | 'lunch',
): number {
  let total = 0;
  for (const row of intervals) {
    if (row.phase !== 'pause' || !row.ended_at || !row.confirmed_block_type) continue;
    if (row.confirmed_block_type !== kind) continue;
    const start = parseTime(row.started_at.slice(11, 19));
    const end = parseTime(row.ended_at.slice(11, 19));
    if (start != null && end != null && end > start) total += end - start;
  }
  return total;
}

export function needsManualBreakfastEntry(
  plannedPauses: PlannedPause[],
  intervals: TimeEntryInterval[],
  tracked: { start: string | null; end: string | null },
): boolean {
  if (!plannedPauses.some((p) => p.kind === 'breakfast')) return false;
  if (parseTime(tracked.start) != null && parseTime(tracked.end) != null) return false;
  if (confirmedKindMinutes(intervals, 'breakfast') > 0) return false;
  return true;
}

export function needsManualLunchEntry(
  plannedPauses: PlannedPause[],
  intervals: TimeEntryInterval[],
  tracked: { start: string | null; end: string | null },
): boolean {
  if (!plannedPauses.some((p) => p.kind === 'lunch')) return false;
  if (parseTime(tracked.start) != null && parseTime(tracked.end) != null) return false;
  if (confirmedKindMinutes(intervals, 'lunch') > 0) return false;
  return true;
}

export function validateManualBreakSlot(slot: ManualBreakSlot | null, label: string): string | null {
  if (!slot) return `Bitte ${label} angeben.`;
  const start = parseTime(slot.start);
  const end = parseTime(slot.end);
  if (start == null || end == null || end <= start) {
    return `Bitte gültige Zeiten für ${label} angeben.`;
  }
  return null;
}

/** shortcut: pause detection ignores unclassified pause minutes, upgrade if false negatives appear */
export function anyPauseStamped(intervals: TimeEntryInterval[]): boolean {
  return pauseMinutesInIntervals(intervals) > 0;
}