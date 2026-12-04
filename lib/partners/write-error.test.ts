import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { partnerNameConflictMessage, partnerWriteError } from '@/lib/partners/write-error';

describe('partnerWriteError', () => {
  it('maps unique violations to a clear German message', () => {
    assert.equal(
      partnerWriteError({ code: '23505', message: 'duplicate key' }, 'subcontractor').message,
      partnerNameConflictMessage('subcontractor'),
    );
    assert.equal(
      partnerWriteError({ code: '23505' }, 'supplier').message,
      partnerNameConflictMessage('supplier'),
    );
  });

  it('keeps other database messages', () => {
    assert.equal(partnerWriteError({ code: '42501', message: 'denied' }, 'supplier').message, 'denied');
  });
});
