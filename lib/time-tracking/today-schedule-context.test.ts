import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  needsEarlyEndReasonNow,
  needsEarlyStartReasonNow,
  needsLateEndReasonNow,
  type TodayScheduleContext,
} from '@/lib/time-tracking/today-schedule-context';

const baseContext: TodayScheduleContext = {
  plannedStartTime: '08:00',
  plannedEndTime: '16:30',
  plannedSiteName: null,
  plannedPauses: [],
  earlyStartToleranceMinutes: 5,
};

describe('today-schedule-context vs Jahresarbeitszeiten', () => {
  it('flags early start before Soll minus tolerance', () => {
    const now = new Date('2026-03-02T07:54:00');
    assert.equal(needsEarlyStartReasonNow(baseContext, now), true);
    assert.equal(needsEarlyStartReasonNow(baseContext, new Date('2026-03-02T07:55:00')), false);
  });

  it('flags Mehrarbeit after Soll plus tolerance', () => {
    assert.equal(needsLateEndReasonNow(baseContext, '16:35'), false);
    assert.equal(needsLateEndReasonNow(baseContext, '16:36'), true);
  });

  it('flags early end before Soll minus tolerance', () => {
    assert.equal(needsEarlyEndReasonNow(baseContext, '16:24'), true);
    assert.equal(needsEarlyEndReasonNow(baseContext, '16:25'), false);
  });
});