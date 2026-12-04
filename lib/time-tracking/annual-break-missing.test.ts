import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  defaultManualBreakFromPlanned,
  needsManualBreakfastEntry,
  validateManualBreakSlot,
} from '@/lib/time-tracking/annual-break-missing';

describe('annual-break-missing', () => {
  it('defaults from planned pauses', () => {
    assert.deepEqual(
      defaultManualBreakFromPlanned(
        [{ kind: 'breakfast', label: 'Frühstück', start: '09:00', end: '09:15' }],
        'breakfast',
      ),
      { start: '09:00', end: '09:15' },
    );
  });

  it('requires manual breakfast when not stamped', () => {
    assert.equal(
      needsManualBreakfastEntry(
        [{ kind: 'breakfast', label: 'Frühstück', start: '09:00', end: '09:15' }],
        [],
        { start: null, end: null },
      ),
      true,
    );
  });

  it('validates manual break slot', () => {
    assert.equal(validateManualBreakSlot({ start: '09:00', end: '09:15' }, 'Pause'), null);
    assert.match(validateManualBreakSlot({ start: '10:00', end: '09:00' }, 'Pause') ?? '', /gültige/);
  });
});