import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  SCHEDULE_SUBCONTRACTOR_ROLE_SLUG,
  sortedEntryMemberLines,
  sortedEntryTeamDisplay,
} from '@/lib/schedule/entry-member-labels';

function member(
  partial: Partial<{
    user_id: string;
    first_name: string;
    last_name: string;
    assigned: boolean;
    bad_weather: boolean;
    roleSlug: string | null;
  }> & { user_id: string; first_name: string; last_name: string },
) {
  return {
    leader_code: null as string | null,
    assigned: true,
    bad_weather: false,
    roleSlug: null as string | null,
    ...partial,
  };
}

describe('sortedEntryMemberLines', () => {
  it('sortiert Vorarbeiter zuerst, Rest nach Vorname', () => {
    const lines = sortedEntryMemberLines({
      foreman: { id: 'va', first_name: 'Nils', last_name: 'Heitmann', leader_code: null },
      foreman_user_id: 'va',
      members: [
        member({ user_id: 'a', first_name: 'Marvin', last_name: 'Fischer' }),
        member({ user_id: 'va', first_name: 'Nils', last_name: 'Heitmann' }),
        member({ user_id: 'b', first_name: 'Colin', last_name: 'G' }),
      ],
      external_workers_text: null,
    });
    assert.deepEqual(lines, ['Nils H.', 'Colin G.', 'Marvin F.']);
  });

  it('markiert den Vorarbeiter', () => {
    const team = sortedEntryTeamDisplay({
      foreman: { id: 'va', first_name: 'Nils', last_name: 'Heitmann', leader_code: null },
      foreman_user_id: 'va',
      members: [
        member({ user_id: 'va', first_name: 'Nils', last_name: 'Heitmann' }),
        member({ user_id: 'b', first_name: 'Colin', last_name: 'G' }),
      ],
      external_workers_text: null,
    });
    assert.equal(team.members[0]?.isForeman, true);
    assert.equal(team.members[1]?.isForeman, false);
  });

  it('zeigt Firma und Ansprechpartner als eine Zeile', () => {
    const team = sortedEntryTeamDisplay({
      members: [],
      foreman: null,
      external_workers_text: 'GS Nord GmbH, Max Müller · Beispiel +2',
    });
    assert.deepEqual(team.external, ['GS Nord GmbH, Max Müller', 'Beispiel +2']);
  });

  it('trennt Subunternehmer-Freitext von Mitarbeitern', () => {
    const entry = {
      foreman: null,
      members: [member({ user_id: 'a', first_name: 'Alili', last_name: 'Alil' })],
      external_workers_text: 'GS Nord GmbH, Beispiel +2',
    };
    const team = sortedEntryTeamDisplay(entry);
    assert.deepEqual(team.members, [{ text: 'Alili A.', isForeman: false, isBadWeather: false }]);
    assert.deepEqual(team.external, ['GS Nord GmbH', 'Beispiel +2']);
    assert.deepEqual(sortedEntryMemberLines(entry), ['Alili A.', 'GS Nord GmbH', 'Beispiel +2']);
  });

  it('legt Mitarbeiter mit Rolle Subunternehmer in den externen Bereich', () => {
    const team = sortedEntryTeamDisplay({
      foreman: null,
      members: [
        member({ user_id: 'a', first_name: 'Hasan Ali', last_name: 'Topcam' }),
        member({
          user_id: 'b',
          first_name: 'Mersim',
          last_name: 'Bajrami',
          roleSlug: SCHEDULE_SUBCONTRACTOR_ROLE_SLUG,
        }),
        member({ user_id: 'c', first_name: 'Fabian', last_name: 'Kahnert' }),
      ],
      external_workers_text: 'GS Nord',
    });
    assert.deepEqual(
      team.members.map((m) => m.text),
      ['Fabian K.', 'Hasan Ali T.'],
    );
    assert.deepEqual(team.external, ['Mersim B.', 'GS Nord']);
  });

  it('kennzeichnet Schlechtwetter und SW-only', () => {
    const team = sortedEntryTeamDisplay({
      foreman: null,
      members: [
        member({ user_id: 'a', first_name: 'Alex', last_name: 'Lohse', bad_weather: true }),
        member({
          user_id: 'b',
          first_name: 'Ben',
          last_name: 'Only',
          assigned: false,
          bad_weather: true,
        }),
      ],
      external_workers_text: null,
    });
    assert.deepEqual(
      team.members.map((m) => m.text),
      ['Alex L. (SW)', 'Ben O. (SW)'],
    );
  });
});
