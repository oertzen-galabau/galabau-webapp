'use server';

import { revalidatePath } from 'next/cache';
import { canAccess, getActionContext } from '@/lib/auth/session';
import { createClient } from '@/lib/supabase/server';
import type { SiteFormState } from '@/lib/actions/admin';

function requirePerm(ctx: Awaited<ReturnType<typeof getActionContext>>, key: 'team.edit_profile') {
  if (!canAccess(ctx, key)) throw new Error('Keine Berechtigung');
}

function siteFormError(e: unknown): SiteFormState {
  return { error: e instanceof Error ? e.message : 'Speichern fehlgeschlagen' };
}

function parseRows(formData: FormData): {
  weekday: number;
  day_part: 'full' | 'morning' | 'afternoon';
  reason: 'teilzeit' | 'berufsschule' | 'sonstige';
  note: string | null;
}[] {
  const weekdays = formData.getAll('weekday[]').map(String);
  const dayParts = formData.getAll('day_part[]').map(String);
  const reasons = formData.getAll('reason[]').map(String);
  const notes = formData.getAll('note[]').map(String);
  const len = Math.max(weekdays.length, dayParts.length, reasons.length);
  const out: ReturnType<typeof parseRows> = [];
  const seen = new Set<string>();

  for (let i = 0; i < len; i++) {
    const weekday = Number(weekdays[i]);
    if (!Number.isFinite(weekday) || weekday < 1 || weekday > 7) continue;
    const day_part = (dayParts[i] ?? 'full') as 'full' | 'morning' | 'afternoon';
    if (!['full', 'morning', 'afternoon'].includes(day_part)) continue;
    const reason = (reasons[i] ?? 'teilzeit') as 'teilzeit' | 'berufsschule' | 'sonstige';
    if (!['teilzeit', 'berufsschule', 'sonstige'].includes(reason)) continue;
    const key = `${weekday}:${day_part}`;
    if (seen.has(key)) {
      throw new Error('Doppelter Wochentag mit gleichem Zeitraum ist nicht erlaubt.');
    }
    seen.add(key);
    const note = (notes[i] ?? '').trim() || null;
    out.push({ weekday, day_part, reason, note });
  }
  return out;
}

export async function saveEmployeeFixedAbsences(formData: FormData) {
  const ctx = await getActionContext();
  requirePerm(ctx, 'team.edit_profile');
  const { tenantId } = ctx;
  const targetUserId = String(formData.get('user_id') ?? '');
  if (!targetUserId) throw new Error('Mitarbeiter nicht gefunden.');

  const rows = parseRows(formData);

  const supabase = await createClient();
  const { createAdminClient } = await import('@/lib/supabase/admin');
  const admin = createAdminClient();
  const { data: targetProfile } = await admin
    .from('profiles')
    .select('id, tenant_id')
    .eq('id', targetUserId)
    .single();
  if (!targetProfile || targetProfile.tenant_id !== tenantId) {
    throw new Error('Mitarbeiter nicht gefunden.');
  }

  const { error: delError } = await supabase
    .from('employee_fixed_absences')
    .delete()
    .eq('tenant_id', tenantId)
    .eq('user_id', targetUserId);
  if (delError) throw new Error(delError.message);

  if (rows.length) {
    const { error: insError } = await supabase.from('employee_fixed_absences').insert(
      rows.map((row) => ({
        tenant_id: tenantId,
        user_id: targetUserId,
        ...row,
      })),
    );
    if (insError) throw new Error(insError.message);
  }

  revalidatePath('/app/einsatzplanung');
  revalidatePath('/app/urlaub');
  revalidatePath(`/app/team/${targetUserId}`);
  revalidatePath('/app/profil');
}

export async function saveEmployeeFixedAbsencesAction(
  _prev: SiteFormState | null,
  formData: FormData,
): Promise<SiteFormState> {
  try {
    await saveEmployeeFixedAbsences(formData);
    return { ok: true, error: null };
  } catch (e) {
    return siteFormError(e);
  }
}
