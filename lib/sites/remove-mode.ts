/** Aktive Baustellen mit Daten → abschließen; sonst endgültig löschen. */
export function siteRemoveMode(
  isActive: boolean,
  hasRelatedData: boolean,
): 'delete' | 'archive' {
  return isActive && hasRelatedData ? 'archive' : 'delete';
}
