import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  calculateAnnualWorkingHours,
  countWeekdaysInMonth,
  formatHoursMinutes,
  monthlySollStatsForYear,
  netDayMinutes,
  weeklyMinutesFromDayMinutes,
} from './calculate';
import { defaultAnnualMonths } from './defaults';

describe('annual-working-hours calculate', () => {
  it('counts Mo–Do and Freitage ohne Wochenende', () => {
    const jan2025 = countWeekdaysInMonth(2025, 1);
    assert.equal(jan2025.monThu + jan2025.friday, 23);
    assert.equal(jan2025.friday, 5);
    assert.equal(jan2025.monThu, 18);
  });

  it('netto Normaltag mit Standardpausen', () => {
    const month = defaultAnnualMonths()[0];
    const minutes = netDayMinutes(month.work_start, month.work_end_normal, month);
    assert.equal(minutes, 8 * 60);
  });

  it('Wochenarbeitszeit aus Normal- und Freitagstag', () => {
    const month = defaultAnnualMonths()[0];
    const normal = netDayMinutes(month.work_start, month.work_end_normal, month);
    const friday = netDayMinutes(
      month.work_start_friday,
      month.work_end_friday,
      month,
      'friday',
    );
    assert.equal(normal, 8 * 60);
    assert.equal(friday, 6 * 60 + 30);
    assert.equal(weeklyMinutesFromDayMinutes(normal, friday), 38 * 60 + 30);
  });

  it('Jahr 2025 mit gleichen Monatswerten hat 261 Arbeitstage', () => {
    const months = defaultAnnualMonths();
    const summary = calculateAnnualWorkingHours(2025, months);
    assert.equal(summary.workdaysTotal, 261);
    assert.equal(summary.workdaysMonThu, 209);
    assert.equal(summary.workdaysFriday, 52);
    assert.equal(formatHoursMinutes(summary.yearMinutes), '2010:00');
    assert.equal(formatHoursMinutes(summary.weekMinutes), '38:39');
    assert.equal(formatHoursMinutes(summary.monthMinutes), '167:30');
  });

  it('monthlySollStatsForYear: 12 Monate mit Wochen-Ø', () => {
    const months = defaultAnnualMonths();
    const stats = monthlySollStatsForYear(2025, months);
    assert.equal(stats.length, 12);
    assert.equal(formatHoursMinutes(stats[0]!.weeklyMinutes), '38:30');
    assert.ok(stats[0]!.monthVolumeMinutes > 0);
  });
});