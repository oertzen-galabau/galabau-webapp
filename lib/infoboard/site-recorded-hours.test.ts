import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildSiteRecordedMinutesMap,
  formatGroupedSiteHoursLabel,
  recordedHoursLabelForTeam,
} from '@/lib/infoboard/site-recorded-hours';

describe('site-recorded-hours', () => {
  it('summiert site_work pro Baustelle und Mitarbeiter', () => {
    const map = buildSiteRecordedMinutesMap([
      {
        site_id: 's1',
        block_type: 'site_work',
        start_time: '07:00',
        end_time: '09:45',
        time_entries: { user_id: 'u1' },
      },
      {
        site_id: 's1',
        block_type: 'travel',
        start_time: '06:30',
        end_time: '07:00',
        time_entries: { user_id: 'u1' },
      },
    ]);
    assert.equal(map.get('s1')?.get('u1'), 165);
  });

  it('gruppiert gleiche Stundenwerte', () => {
    assert.equal(formatGroupedSiteHoursLabel([165, 165, 165]), '3× 2,75 Std');
    assert.equal(
      formatGroupedSiteHoursLabel([165, 180]),
      '1× 3,00 Std · 1× 2,75 Std',
    );
    assert.equal(formatGroupedSiteHoursLabel([0, 0]), null);
  });

  it('baut Label für Team auf einer Baustelle', () => {
    const map = buildSiteRecordedMinutesMap([
      {
        site_id: 's1',
        block_type: 'site_work',
        start_time: '08:00',
        end_time: '10:45',
        time_entries: { user_id: 'a' },
      },
      {
        site_id: 's1',
        block_type: 'site_work',
        start_time: '08:00',
        end_time: '10:45',
        time_entries: { user_id: 'b' },
      },
    ]);
    assert.equal(recordedHoursLabelForTeam(map, 's1', ['a', 'b', 'c']), '2× 2,75 Std');
  });
});