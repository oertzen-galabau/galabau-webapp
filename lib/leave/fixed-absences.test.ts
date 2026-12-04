import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  expandFixedAbsences,
  isoWeekdayFromIsoDate,
  type EmployeeFixedAbsenceRow,
} from '@/lib/leave/fixed-absences';

const row = (
  partial: Partial<EmployeeFixedAbsenceRow> & Pick<EmployeeFixedAbsenceRow, 'weekday' | 'day_part'>,
): EmployeeFixedAbsenceRow => ({
  id: '1',
  tenant_id: 't',
  user_id: 'u1',
  reason: 'teilzeit',
  note: null,
  ...partial,
});

describe('fixed absences', () => {
  it('ISO weekday', () => {
    assert.equal(isoWeekdayFromIsoDate('2026-06-01'), 1);
    assert.equal(isoWeekdayFromIsoDate('2026-06-07'), 7);
  });

  it('expands recurring Wednesdays in range', () => {
    const days = expandFixedAbsences(
      [row({ weekday: 3, day_part: 'full' })],
      '2026-06-01',
      '2026-06-30',
    );
    assert.ok(days.every((d) => isoWeekdayFromIsoDate(d.date) === 3));
    assert.ok(days.length >= 4);
  });
});