/** Anzeige-Reihenfolge / Farben für bekannte Gerätetypen (Stammdaten-Namen). */

export type EquipmentTypeTone =
  | 'vehicle'
  | 'loader'
  | 'excavator'
  | 'compactor'
  | 'trailer'
  | 'other';

export type EquipmentTypeMeta = {
  typeName: string;
  typeSortOrder: number;
};

/** Normalisiert Typnamen für Lookup (Umlaute → ASCII). */
export function normalizeEquipmentTypeKey(name: string | null | undefined): string {
  return (name ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/ß/g, 'ss');
}

const TYPE_RANK: Record<string, number> = {
  fahrzeug: 10,
  radlader: 20,
  bagger: 30,
  verdichtungsgerat: 40,
  anhaenger: 50,
  gerat: 60,
};

const TYPE_TONE: Record<string, EquipmentTypeTone> = {
  fahrzeug: 'vehicle',
  radlader: 'loader',
  bagger: 'excavator',
  verdichtungsgerat: 'compactor',
  anhaenger: 'trailer',
};

/** Sortierschlüssel: bekannte Typen fest, sonst Stammdaten-sort_order. */
export function equipmentTypeRank(
  typeName: string | null | undefined,
  typeSortOrder = 9999,
): number {
  const known = TYPE_RANK[normalizeEquipmentTypeKey(typeName)];
  if (known != null) return known;
  return 1000 + typeSortOrder;
}

export function equipmentTypeTone(typeName: string | null | undefined): EquipmentTypeTone {
  return TYPE_TONE[normalizeEquipmentTypeKey(typeName)] ?? 'other';
}

export function equipmentTypeCssClass(typeName: string | null | undefined): string {
  return `schedule-equipment-tone--${equipmentTypeTone(typeName)}`;
}

/** pdf-lib RGB 0–1 für Typfarbe. */
export function equipmentTypePdfRgb(
  typeName: string | null | undefined,
): { r: number; g: number; b: number } {
  switch (equipmentTypeTone(typeName)) {
    case 'vehicle':
      return { r: 0.12, g: 0.35, b: 0.62 };
    case 'loader':
      return { r: 0.1, g: 0.45, b: 0.38 };
    case 'excavator':
      return { r: 0.72, g: 0.38, b: 0.08 };
    case 'compactor':
      return { r: 0.42, g: 0.22, b: 0.58 };
    case 'trailer':
      return { r: 0.28, g: 0.35, b: 0.45 };
    default:
      return { r: 0.18, g: 0.18, b: 0.2 };
  }
}

export function compareEquipmentByType<T extends EquipmentTypeMeta & { name: string }>(
  a: T,
  b: T,
): number {
  const rankDiff = equipmentTypeRank(a.typeName, a.typeSortOrder) - equipmentTypeRank(b.typeName, b.typeSortOrder);
  if (rankDiff !== 0) return rankDiff;
  const byType = a.typeName.localeCompare(b.typeName, 'de');
  if (byType !== 0) return byType;
  return a.name.localeCompare(b.name, 'de');
}

export function sortEquipmentByType<T extends EquipmentTypeMeta & { name: string }>(items: T[]): T[] {
  return [...items].sort(compareEquipmentByType);
}
