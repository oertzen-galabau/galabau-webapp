import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { sortEquipmentCatalogByType } from '@/lib/schedule/sort-equipment-catalog';

describe('sortEquipmentCatalogByType', () => {
  it('sortiert nach Typ-sort_order, dann Name', () => {
    const sorted = sortEquipmentCatalogByType([
      {
        id: '2',
        name: 'Zebra',
        license_plate: null,
        inventory_number: null,
        tenant_equipment_types: { name: 'Gerät', sort_order: 20 },
      },
      {
        id: '1',
        name: 'Alpha',
        license_plate: null,
        inventory_number: null,
        tenant_equipment_types: { name: 'Fahrzeug', sort_order: 10 },
      },
      {
        id: '3',
        name: 'Beta',
        license_plate: null,
        inventory_number: null,
        tenant_equipment_types: { name: 'Fahrzeug', sort_order: 10 },
      },
    ]);

    assert.deepEqual(
      sorted.map((row) => row.id),
      ['1', '3', '2'],
    );
  });
});
