import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  matchSubcontractorBilledStatus,
  type SubcontractorBilledSnapshot,
} from './subcontractor-billed-preserve';

const billed: SubcontractorBilledSnapshot = {
  group_key: 'g1',
  worker_name: 'Max Mustermann',
  company_name: 'Garten Nord GmbH',
  partner_id: 'partner-1',
  billed_at: '2026-04-01T10:00:00Z',
  billed_by: 'user-1',
};

describe('matchSubcontractorBilledStatus', () => {
  it('matcht group_key + worker_name', () => {
    const match = matchSubcontractorBilledStatus(
      {
        groupKey: 'g1',
        workerName: 'Max Mustermann',
        companyName: 'Garten Nord GmbH',
        partnerId: 'partner-1',
      },
      [billed],
    );
    assert.equal(match?.billed_at, billed.billed_at);
    assert.equal(match?.billed_by, billed.billed_by);
  });

  it('matcht Fallback partner_id + worker_name wenn group_key wechselt', () => {
    const match = matchSubcontractorBilledStatus(
      {
        groupKey: 'g2',
        workerName: 'Max Mustermann',
        companyName: 'Garten Nord GmbH',
        partnerId: 'partner-1',
      },
      [billed],
    );
    assert.equal(match?.billed_at, billed.billed_at);
  });

  it('gibt null wenn Person neu ist', () => {
    const match = matchSubcontractorBilledStatus(
      {
        groupKey: 'g1',
        workerName: 'Andere Person',
        companyName: 'Garten Nord GmbH',
        partnerId: 'partner-1',
      },
      [billed],
    );
    assert.equal(match, null);
  });

  it('gibt null wenn vorher nicht abgerechnet', () => {
    const match = matchSubcontractorBilledStatus(
      {
        groupKey: 'g1',
        workerName: 'Max Mustermann',
        companyName: 'Garten Nord GmbH',
        partnerId: 'partner-1',
      },
      [{ ...billed, billed_at: null, billed_by: null }],
    );
    assert.equal(match, null);
  });
});