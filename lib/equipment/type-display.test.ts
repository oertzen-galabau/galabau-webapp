import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  equipmentTypeCssClass,
  equipmentTypeRank,
  equipmentTypeTone,
  sortEquipmentByType,
} from '@/lib/equipment/type-display';

describe('equipmentTypeRank', () => {
  it('ordnet bekannte Typen fest', () => {
    assert.ok(equipmentTypeRank('Fahrzeug') < equipmentTypeRank('Radlader'));
    assert.ok(equipmentTypeRank('Radlader') < equipmentTypeRank('Bagger'));
    assert.ok(equipmentTypeRank('Bagger') < equipmentTypeRank('Verdichtungsgerät'));
  });

  it('nutzt sort_order nur für unbekannte Typen', () => {
    assert.ok(equipmentTypeRank('Sonder', 1) < equipmentTypeRank('Sonder', 9));
    assert.ok(equipmentTypeRank('Fahrzeug', 99) < equipmentTypeRank('Sonder', 0));
  });
});

describe('equipmentTypeTone', () => {
  it('mappt Stammdaten-Namen', () => {
    assert.equal(equipmentTypeTone('Fahrzeug'), 'vehicle');
    assert.equal(equipmentTypeTone('Radlader'), 'loader');
    assert.equal(equipmentTypeTone('Bagger'), 'excavator');
    assert.equal(equipmentTypeTone('Verdichtungsgerät'), 'compactor');
    assert.equal(equipmentTypeTone('Unbekannt'), 'other');
  });

  it('liefert CSS-Klasse', () => {
    assert.equal(equipmentTypeCssClass('Bagger'), 'schedule-equipment-tone--excavator');
  });
});

describe('sortEquipmentByType', () => {
  it('sortiert gemischte Typen und Namen', () => {
    const sorted = sortEquipmentByType([
      { name: 'Stampfer', typeName: 'Verdichtungsgerät', typeSortOrder: 0 },
      { name: 'Kubota', typeName: 'Bagger', typeSortOrder: 0 },
      { name: 'PI-VO 250', typeName: 'Fahrzeug', typeSortOrder: 10 },
      { name: 'CAT908', typeName: 'Radlader', typeSortOrder: 0 },
      { name: 'Takeuchi', typeName: 'Bagger', typeSortOrder: 0 },
    ]);
    assert.deepEqual(
      sorted.map((row) => row.name),
      ['PI-VO 250', 'CAT908', 'Kubota', 'Takeuchi', 'Stampfer'],
    );
  });
});
