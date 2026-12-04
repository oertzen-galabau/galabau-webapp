import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  hoursFromScheduleEntries,
  hoursFromTimeTracking,
  mergeWorkerPrefill,
} from '@/lib/documentation/load-worker-prefill';

describe('load-worker-prefill merge', () => {
  it('prefers tracked hours over planned hours', () => {
    const schedule = hoursFromScheduleEntries([
      {
        start_time: '07:00',
        end_time: '16:00',
        foreman_user_id: 'u1',
        members: [{ user_id: 'u1', assigned: true }, { user_id: 'u2', assigned: true }],
      },
    ]);
    const time = hoursFromTimeTracking([{ user_id: 'u2', minutes: 450 }], []);
    const profiles = new Map([
      ['u1', { first_name: 'Anna', last_name: 'A', job_title: 'Vorarbeiter' }],
      ['u2', { first_name: 'Ben', last_name: 'B', job_title: null }],
    ]);
    const rows = mergeWorkerPrefill(schedule, time, profiles);
    const byId = new Map(rows.map((r) => [r.userId, r]));
    assert.equal(byId.get('u1')?.hours, 9);
    assert.equal(byId.get('u2')?.hours, 7.5);
  });

  it('uses plan hours when no time tracking', () => {
    const schedule = hoursFromScheduleEntries([
      {
        start_time: '08:00',
        end_time: '12:00',
        foreman_user_id: null,
        members: [{ user_id: 'u3', assigned: true }],
      },
    ]);
    const rows = mergeWorkerPrefill(
      schedule,
      new Map(),
      new Map([['u3', { first_name: 'Chris', last_name: 'C', job_title: null }]]),
    );
    assert.equal(rows[0]?.hours, 4);
  });

  it('falls back to entry work_minutes when no segments', () => {
    const time = hoursFromTimeTracking([], [{ user_id: 'u4', work_minutes: 360 }]);
    const rows = mergeWorkerPrefill(
      new Map(),
      time,
      new Map([['u4', { first_name: 'Dana', last_name: 'D', job_title: null }]]),
    );
    assert.equal(rows[0]?.hours, 6);
  });
});