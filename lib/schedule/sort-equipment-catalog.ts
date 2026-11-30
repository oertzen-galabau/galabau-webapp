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
): { name: string; sort_order: number } {
  const type = Array.isArray(raw) ? raw[0] : raw;
  return {
    name: type?.name?.trim() || '—',
    sort_order: type?.sort_order ?? 9999,
  };
}

/** Katalog nach Typ-sort_order, Typname, Gerätename — flache Felder für den Dialog. */
export function sortEquipmentCatalogByType(
  rows: EquipmentCatalogRaw[],
): EquipmentCatalogItem[] {
  return [...rows]
    .sort((a, b) => {
      const ta = equipmentTypeMeta(a.tenant_equipment_types);
      const tb = equipmentTypeMeta(b.tenant_equipment_types);
      if (ta.sort_order !== tb.sort_order) return ta.sort_order - tb.sort_order;
      const byType = ta.name.localeCompare(tb.name, 'de');
      if (byType !== 0) return byType;
      return a.name.localeCompare(b.name, 'de');
    })
    .map(({ id, name, license_plate, inventory_number }) => ({
      id,
      name,
      license_plate,
      inventory_number,
    }));
}
