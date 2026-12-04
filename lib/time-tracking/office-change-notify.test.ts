import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildTimeEntryCorrectionDiff,
  formatTimeEntryApprovedMessage,
  formatTimeEntryBookingMessage,
  formatTimeEntryCorrectedMessage,
  formatTimeEntryRejectedMessage,
} from '@/lib/time-tracking/office-change-notify';

const base = {
  work_date: '2026-03-04',
  start_time: '07:00:00',
  end_time: '16:00:00',
  work_minutes: 480,
  notes: null as string | null,
};

describe('office-change-notify', () => {
  it('baut Diff für Start, Ende und Arbeitszeit', () => {
    const diff = buildTimeEntryCorrectionDiff(base, {
      ...base,
      start_time: '07:30:00',
      end_time: '15:30:00',
      work_minutes: 450,
    });
    assert.equal(diff.length, 3);
    assert.ok(diff[0]?.includes('07:00'));
    assert.ok(diff[0]?.includes('07:30'));
  });

  it('formatiert Freigabe- und Ablehnungstext', () => {
    assert.equal(formatTimeEntryApprovedMessage('2026-03-04'), 'Deine Zeiten für 2026-03-04 wurden freigegeben.');
    assert.ok(formatTimeEntryRejectedMessage('2026-03-04', 'Pausen fehlen').includes('Pausen fehlen'));
  });

  it('formatiert Büro-Korrektur und Buchung', () => {
    const msg = formatTimeEntryCorrectedMessage('2026-03-04', ['Start 07:00 → 07:30']);
    assert.ok(msg.includes('vom Büro angepasst'));
    assert.equal(
      formatTimeEntryBookingMessage('2026-03-04', 'Buchung 1000 hinzugefügt.'),
      'Deine Zeiten für 2026-03-04: Buchung 1000 hinzugefügt.',
    );
  });
});