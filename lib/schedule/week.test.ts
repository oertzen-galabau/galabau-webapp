import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { previousWorkday } from '@/lib/schedule/week';

describe('previousWorkday', () => {
  it('Montag → Freitag', () => {
    // 2026-03-09 = Montag
    assert.equal(previousWorkday('2026-03-09'), '2026-03-06');
  });

  it('Dienstag → Montag', () => {
    assert.equal(previousWorkday('2026-03-10'), '2026-03-09');
  });

  it('Samstag → Freitag', () => {
    assert.equal(previousWorkday('2026-03-07'), '2026-03-06');
  });

  it('Sonntag → Freitag', () => {
    assert.equal(previousWorkday('2026-03-08'), '2026-03-06');
  });
});
