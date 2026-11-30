import { compareEquipmentByType } from '@/lib/equipment/type-display';

export type EquipmentCatalogItem = {
  id: string;
  name: string;
  license_plate: string | null;
  inventory_number: string | null;
};

export type EquipmentCatalogRaw = EquipmentCatalogItem & {
  tenant_equipment_types?:
    | { name: string; sort_order: number }
    | { name: string; sort_order: number }[]
    | null;
};

function equipmentTypeMeta(
  raw: EquipmentCatalogRaw['tenant_equipment_types'],
): { typeName: string; typeSortOrder: number } {
  const type = Array.isArray(raw) ? raw[0] : raw;
  return {
    typeName: type?.name?.trim() || '—',
    typeSortOrder: type?.sort_order ?? 9999,
  };
}

/** Katalog nach Typ (bekannte Reihenfolge / sort_order), dann Name — flach für den Dialog. */
export function sortEquipmentCatalogByType(
  rows: EquipmentCatalogRaw[],
): EquipmentCatalogItem[] {
  return [...rows]
    .sort((a, b) => {
      const ta = equipmentTypeMeta(a.tenant_equipment_types);
      const tb = equipmentTypeMeta(b.tenant_equipment_types);
      return compareEquipmentByType(
        { name: a.name, ...ta },
        { name: b.name, ...tb },
      );
    })
    .map(({ id, name, license_plate, inventory_number }) => ({
      id,
      name,
      license_plate,
      inventory_number,
    }));
}
