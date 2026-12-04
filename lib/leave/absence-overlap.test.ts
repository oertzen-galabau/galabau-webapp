import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  absenceOverlapsEntry,
  isUserAbsentForEntry,
  isUserAbsentFullDay,
} from '@/lib/leave/absence-overlap';
import type { LeaveDay } from '@/lib/schedule/conflicts';

describe('absence overlap', () => {
  it('morning absence blocks morning entry only', () => {
    assert.equal(absenceOverlapsEntry('morning', '07:00', '12:00'), true);
    assert.equal(absenceOverlapsEntry('morning', '13:00', '17:00'), false);
  });

  it('isUserAbsentForEntry combines half days', () => {
    const leaves: LeaveDay[] = [
      { userId: 'u1', date: '2026-06-03', leaveType: 'schule', dayPart: 'morning' },
    ];
    assert.equal(isUserAbsentForEntry(leaves, 'u1', '2026-06-03', '08:00', '11:00'), true);
    assert.equal(isUserAbsentForEntry(leaves, 'u1', '2026-06-03', '13:00', '17:00'), false);
  });

  it('morning and afternoon same day equals full day without times', () => {
    const leaves: LeaveDay[] = [
      { userId: 'u1', date: '2026-06-03', leaveType: 'x', dayPart: 'morning' },
      { userId: 'u1', date: '2026-06-03', leaveType: 'y', dayPart: 'afternoon' },
    ];
    assert.equal(isUserAbsentFullDay(leaves, 'u1', '2026-06-03'), true);
  });
});