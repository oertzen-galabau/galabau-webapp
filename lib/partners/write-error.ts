import type { BusinessPartnerKind } from '@/lib/types/database';

export function partnerNameConflictMessage(kind: BusinessPartnerKind): string {
  return kind === 'supplier'
    ? 'Ein Lieferant mit diesem Namen existiert bereits.'
    : 'Ein Subunternehmer mit diesem Namen existiert bereits.';
}

export function partnerWriteError(
  error: { code?: string; message?: string },
  kind: BusinessPartnerKind,
): Error {
  if (error.code === '23505') return new Error(partnerNameConflictMessage(kind));
  return new Error(error.message ?? 'Speichern fehlgeschlagen');
}
