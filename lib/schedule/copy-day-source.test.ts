import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  assertScheduleCopySourceDayAllowed,
  isScheduleCopySourceDayAllowed,
  scheduleCopySourceDayBounds,
} from '@/lib/schedule/copy-day-source';

describe('scheduleCopySourceDayBounds', () => {
  it('begrenzt auf 7 Kalendertage vor dem Zieltag', () => {
    assert.deepEqual(scheduleCopySourceDayBounds('2026-03-10'), {
      min: '2026-03-03',
      max: '2026-03-09',
    });
  });
});

describe('isScheduleCopySourceDayAllowed', () => {
  it('erlaubt Grenzen und Vortag', () => {
    const target = '2026-03-10';
    assert.equal(isScheduleCopySourceDayAllowed('2026-03-09', target), true);
    assert.equal(isScheduleCopySourceDayAllowed('2026-03-03', target), true);
    assert.equal(isScheduleCopySourceDayAllowed('2026-03-02', target), false);
    assert.equal(isScheduleCopySourceDayAllowed('2026-03-10', target), false);
    assert.equal(isScheduleCopySourceDayAllowed('2026-03-11', target), false);
  });
});

describe('assertScheduleCopySourceDayAllowed', () => {
  it('wirft bei ungültigem Quelltag', () => {
    assert.throws(
      () => assertScheduleCopySourceDayAllowed('2026-03-02', '2026-03-10'),
      /7 Tage vor dem Zieltag/,
    );
  });
});