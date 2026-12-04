import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildExternalWorkersText,
  contactSelectionKey,
  formatExternalWorkerEntry,
  partnerSelectionKey,
  parseExternalWorkersText,
  splitExternalWorkerDisplayLines,
} from '@/lib/schedule/external-workers-text';

const subs = [
  {
    id: 'a',
    name: 'Beispiel GmbH',
    contacts: [
      { id: 'c1', name: 'Max Müller' },
      { id: 'c2', name: 'Anna Schmidt' },
    ],
  },
  {
    id: 'b',
    name: 'Muster & Co.',
    contacts: [],
  },
];

describe('formatExternalWorkerEntry', () => {
  it('verbindet Firma und Ansprechpartner', () => {
    assert.equal(formatExternalWorkerEntry('Beispiel GmbH', 'Max Müller'), 'Beispiel GmbH, Max Müller');
    assert.equal(formatExternalWorkerEntry('Beispiel GmbH', null), 'Beispiel GmbH');
  });
});

describe('parseExternalWorkersText', () => {
  it('erkennt Kontakt-Zeilen mit Mittelpunkt-Trenner', () => {
    const r = parseExternalWorkersText(
      'Beispiel GmbH, Max Müller · Muster & Co.',
      subs,
    );
    assert.deepEqual(r.selectedKeys, [contactSelectionKey('c1'), partnerSelectionKey('b')]);
    assert.deepEqual(r.selectedPartnerIds, ['a', 'b']);
    assert.equal(r.extra, '');
  });

  it('erkennt Legacy kommagetrennte Firmennamen', () => {
    const r = parseExternalWorkersText('Beispiel GmbH +2, Muster & Co.', subs);
    assert.deepEqual(r.selectedPartnerIds, ['a', 'b']);
    assert.ok(r.selectedKeys.includes(partnerSelectionKey('a')));
    assert.ok(r.selectedKeys.includes(partnerSelectionKey('b')));
    assert.equal(r.extra, 'Beispiel GmbH +2');
  });

  it('lässt unbekannte Segmente im Zusatz', () => {
    const r = parseExternalWorkersText('Fremdfirma, Beispiel GmbH', subs);
    assert.deepEqual(r.selectedPartnerIds, ['a']);
    assert.equal(r.extra, 'Fremdfirma');
  });
});

describe('buildExternalWorkersText', () => {
  it('baut Einträge mit Firma und Ansprechpartner', () => {
    assert.equal(
      buildExternalWorkersText(
        [contactSelectionKey('c1'), partnerSelectionKey('b')],
        subs,
        '',
      ),
      'Beispiel GmbH, Max Müller · Muster & Co.',
    );
  });

  it('übernimmt Anzahl aus dem Zusatz ohne Duplikat', () => {
    assert.equal(
      buildExternalWorkersText([partnerSelectionKey('a'), partnerSelectionKey('b')], subs, 'Beispiel GmbH +2'),
      'Beispiel GmbH +2 · Muster & Co.',
    );
  });

  it('akzeptiert Legacy-Partner-IDs', () => {
    assert.equal(buildExternalWorkersText(['a', 'b'], subs, ''), 'Beispiel GmbH · Muster & Co.');
  });
});

describe('splitExternalWorkerDisplayLines', () => {
  it('hält Firma und Ansprechpartner zusammen', () => {
    assert.deepEqual(
      splitExternalWorkerDisplayLines('Beispiel GmbH, Max Müller · Muster & Co.'),
      ['Beispiel GmbH, Max Müller', 'Muster & Co.'],
    );
  });

  it('unterstützt Legacy-Kommas', () => {
    assert.deepEqual(splitExternalWorkerDisplayLines('A, B'), ['A', 'B']);
  });
});
