import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { defaultAnnualMonths } from './defaults';
import {
  buildYearTimeBalance,
  plannedDayMinutesForIso,
  targetMinutesThroughDate,
} from './ytd-balance';

describe('ytd-balance', () => {
  const months = defaultAnnualMonths();

  it('Einzelner Werktag Mo–Do vs. Freitag', () => {
    const mon = plannedDayMinutesForIso('2025-01-06', months);
    const fri = plannedDayMinutesForIso('2025-01-10', months);
    assert.equal(mon, 8 * 60);
    assert.equal(fri, 6 * 60 + 30);
    assert.equal(plannedDayMinutesForIso('2025-01-11', months), 0);
  });

  it('YTD bis 10.1.2025 summiert nur Werktage bis dahin', () => {
    const ytd = targetMinutesThroughDate(2025, months, '2025-01-10');
    let manual = 0;
    for (let day = 1; day <= 10; day++) {
      manual += plannedDayMinutesForIso(
        `2025-01-${day.toString().padStart(2, '0')}`,
        months,
      );
    }
    assert.equal(ytd, manual);
  });

  it('buildYearTimeBalance: Saldo = Ist − Soll bis heute', () => {
    const through = '2025-06-15';
    const ytdTarget = targetMinutesThroughDate(2025, months, through);
    const balance = buildYearTimeBalance(2025, months, 900, through);
    assert.equal(balance.ytdTargetMinutes, ytdTarget);
    assert.equal(balance.approvedMinutes, 900);
    assert.equal(balance.balanceMinutes, 900 - ytdTarget);
    assert.ok(balance.yearTargetMinutes > ytdTarget);
  });

  it('Stichtag vor Jahresbeginn → YTD 0', () => {
    assert.equal(targetMinutesThroughDate(2025, months, '2024-12-31'), 0);
  });
});