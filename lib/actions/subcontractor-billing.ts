'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { canAccess, getActionContext } from '@/lib/auth/session';

function parseEntryIds(formData: FormData): string[] {
  const single = formData.get('id');
  if (typeof single === 'string' && single.trim()) return [single.trim()];
  return formData
    .getAll('ids[]')
    .map((v) => String(v).trim())
    .filter(Boolean);
}

function requireSettlePermission(ctx: Awaited<ReturnType<typeof getActionContext>>) {
  if (!canAccess(ctx, 'documentation.settle_subcontractors')) {
    throw new Error('Keine Berechtigung.');
  }
}

export async function markSubcontractorEntriesBilled(formData: FormData) {
  const ctx = await getActionContext();
  requireSettlePermission(ctx);
  const { tenantId, userId } = ctx;
  const ids = parseEntryIds(formData);
  if (ids.length === 0) throw new Error('Kein Eintrag ausgewählt.');

  const supabase = await createClient();
  const now = new Date().toISOString();
  const { error } = await supabase
    .from('subcontractor_entries')
    .update({ billed_at: now, billed_by: userId })
    .eq('tenant_id', tenantId)
    .is('deleted_at', null)
    .is('billed_at', null)
    .in('id', ids);
  if (error) throw new Error(error.message);

  revalidatePath('/app/dokumentation');
  revalidatePath('/app/dokumentation/subunternehmer');
  revalidatePath('/app/baustellen', 'layout');
}

export async function unmarkSubcontractorEntriesBilled(formData: FormData) {
  const ctx = await getActionContext();
  requireSettlePermission(ctx);
  const { tenantId } = ctx;
  const ids = parseEntryIds(formData);
  if (ids.length === 0) throw new Error('Kein Eintrag ausgewählt.');

  const supabase = await createClient();
  const { error } = await supabase
    .from('subcontractor_entries')
    .update({ billed_at: null, billed_by: null })
    .eq('tenant_id', tenantId)
    .is('deleted_at', null)
    .not('billed_at', 'is', null)
    .in('id', ids);
  if (error) throw new Error(error.message);

  revalidatePath('/app/dokumentation');
  revalidatePath('/app/dokumentation/subunternehmer');
  revalidatePath('/app/baustellen', 'layout');
}