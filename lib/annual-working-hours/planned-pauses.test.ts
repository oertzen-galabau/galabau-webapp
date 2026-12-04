import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_MONTH_WORKING_HOURS } from '@/lib/annual-working-hours/defaults';
import {
  formatPlannedPausesForPdf,
  formatPlannedPausesShort,
  plannedPausesForDay,
  plannedPausesForDayFromYear,
  plannedWorkTimesForDay,
} from '@/lib/annual-working-hours/planned-pauses';

describe('plannedPausesForDay', () => {
  it('liefert Frühstück und Mittag aus Default-Monat', () => {
    const pauses = plannedPausesForDay('2026-11-24', DEFAULT_MONTH_WORKING_HOURS);
    assert.equal(pauses.length, 2);
    assert.equal(pauses[0]!.kind, 'breakfast');
    assert.equal(pauses[0]!.start, '09:00');
    assert.equal(pauses[0]!.end, '09:15');
    assert.equal(pauses[1]!.kind, 'lunch');
    assert.equal(pauses[1]!.start, '12:00');
    assert.equal(pauses[1]!.end, '12:30');
  });

  it('Freitag: Frühstück-Fallback + Mittag aus Mo–Do', () => {
    const pauses = plannedPausesForDay('2026-11-27', DEFAULT_MONTH_WORKING_HOURS);
    assert.equal(pauses.length, 2);
    assert.equal(pauses[0]!.kind, 'breakfast');
    assert.equal(pauses[0]!.start, '09:00');
    assert.equal(pauses[0]!.end, '09:15');
    assert.equal(pauses[1]!.kind, 'lunch');
    assert.equal(pauses[1]!.start, '12:00');
    assert.equal(pauses[1]!.end, '12:30');
    const withBreakfast = {
      ...DEFAULT_MONTH_WORKING_HOURS,
      breakfast_start_friday: '08:45',
      breakfast_end_friday: '09:00',
    };
    const fr = plannedPausesForDay('2026-11-27', withBreakfast);
    assert.equal(fr[0]!.start, '08:45');
    assert.equal(fr[0]!.end, '09:00');
    assert.ok(fr.some((p) => p.kind === 'lunch'));
  });

  it('ignoriert leere lunch2 (00:00–00:00)', () => {
    const pauses = plannedPausesForDay('2026-06-15', DEFAULT_MONTH_WORKING_HOURS);
    assert.ok(!pauses.some((p) => p.kind === 'lunch2'));
  });

  it('nimmt lunch2 mit wenn gesetzt', () => {
    const month = {
      ...DEFAULT_MONTH_WORKING_HOURS,
      lunch2_start: '13:00',
      lunch2_end: '13:15',
    };
    const pauses = plannedPausesForDay('2026-11-24', month);
    assert.equal(pauses.length, 3);
    assert.equal(pauses[2]!.kind, 'lunch2');
  });
});

describe('plannedPausesForDayFromYear', () => {
  it('wählt Monatsindex aus 12er-Array', () => {
    const months = Array.from({ length: 12 }, (_, i) => ({
      ...DEFAULT_MONTH_WORKING_HOURS,
      breakfast_start: i === 10 ? '08:30' : DEFAULT_MONTH_WORKING_HOURS.breakfast_start,
      breakfast_end: i === 10 ? '08:45' : DEFAULT_MONTH_WORKING_HOURS.breakfast_end,
    }));
    const nov = plannedPausesForDayFromYear('2026-11-24', months);
    assert.equal(nov[0]!.start, '08:30');
    const jun = plannedPausesForDayFromYear('2026-06-15', months);
    assert.equal(jun[0]!.start, '09:00');
  });
});

describe('formatPlannedPauses', () => {
  it('formatiert kurz und für PDF', () => {
    const pauses = plannedPausesForDay('2026-11-24', DEFAULT_MONTH_WORKING_HOURS);
    assert.equal(formatPlannedPausesShort(pauses), '09:00–09:15 · 12:00–12:30');
    assert.equal(
      formatPlannedPausesForPdf(pauses),
      'Frühstück 09:00–09:15, Mittag 12:00–12:30',
    );
  });
});

describe('plannedWorkTimesForDay', () => {
  it('Mo–Do: work_start / work_end_normal', () => {
    // 2026-11-24 = Dienstag
    const times = plannedWorkTimesForDay('2026-11-24', DEFAULT_MONTH_WORKING_HOURS);
    assert.equal(times.start, '08:00');
    assert.equal(times.end, '16:30');
  });

  it('Freitag: work_start_friday / work_end_friday', () => {
    // 2026-11-27 = Freitag
    const times = plannedWorkTimesForDay('2026-11-27', DEFAULT_MONTH_WORKING_HOURS);
    assert.equal(times.start, '08:00');
    assert.equal(times.end, '14:30');
  });
});