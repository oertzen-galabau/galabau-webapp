import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { siteRemoveMode } from './remove-mode';

describe('siteRemoveMode', () => {
  it('archiviert aktive Baustellen mit Daten', () => {
    assert.equal(siteRemoveMode(true, true), 'archive');
  });

  it('löscht aktive Baustellen ohne Daten', () => {
    assert.equal(siteRemoveMode(true, false), 'delete');
  });

  it('löscht abgeschlossene Baustellen endgültig', () => {
    assert.equal(siteRemoveMode(false, true), 'delete');
    assert.equal(siteRemoveMode(false, false), 'delete');
  });
});
