import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  assignedMemberUserIds,
  memberFlagsFromFormData,
  memberUserIds,
  planBadWeatherKey,
} from '@/lib/schedule/member-flags';

describe('memberFlagsFromFormData', () => {
  it('merges assigned and bad weather independently', () => {
    const fd = new FormData();
    fd.append('member_user_id[]', 'a');
    fd.append('member_user_id[]', 'b');
    fd.append('bad_weather_user_id[]', 'b');
    fd.append('bad_weather_user_id[]', 'c');

    const flags = memberFlagsFromFormData(fd);
    assert.deepEqual(
      flags.sort((x, y) => x.user_id.localeCompare(y.user_id)),
      [
        { user_id: 'a', assigned: true, bad_weather: false },
        { user_id: 'b', assigned: true, bad_weather: true },
        { user_id: 'c', assigned: false, bad_weather: true },
      ],
    );
    assert.deepEqual(assignedMemberUserIds(flags).sort(), ['a', 'b']);
    assert.deepEqual(memberUserIds(flags).sort(), ['a', 'b', 'c']);
  });
});

describe('planBadWeatherKey', () => {
  it('joins user and date', () => {
    assert.equal(planBadWeatherKey('u1', '2026-11-25'), 'u1:2026-11-25');
  });
});
