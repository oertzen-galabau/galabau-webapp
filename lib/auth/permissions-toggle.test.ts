import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { togglePermission } from '@/lib/auth/permissions';

describe('togglePermission', () => {
  it('zieht beim Abwählen von nav.partners partners.view/manage mit', () => {
    const next = togglePermission(
      ['nav.partners', 'partners.view', 'partners.manage'],
      'nav.partners',
      false,
    );
    assert.equal(next.has('nav.partners'), false);
    assert.equal(next.has('partners.view'), false);
    assert.equal(next.has('partners.manage'), false);
  });

  it('zieht beim Anwählen von partners.view nav.partners mit', () => {
    const next = togglePermission([], 'partners.view', true);
    assert.equal(next.has('partners.view'), true);
    assert.equal(next.has('nav.partners'), true);
  });

  it('lässt nav.partners stehen wenn nur partners.view abgewählt wird', () => {
    const next = togglePermission(['nav.partners', 'partners.view'], 'partners.view', false);
    assert.equal(next.has('partners.view'), false);
    assert.equal(next.has('nav.partners'), true);
  });
});
