import { createAdminClient } from '@/lib/supabase/admin';
import { profileToChatContact, type ChatContact } from '@/lib/messages/conversations';
import type { Profile } from '@/lib/types/database';

/** Profile auch außerhalb des eigenen Mandanten (Service-Role), z. B. Superadmin-Absender. */
export async function fetchChatContactsByIds(ids: string[]): Promise<ChatContact[]> {
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length === 0) return [];

  let admin;
  try {
    admin = createAdminClient();
  } catch (err) {
    console.error('[messages] fetchChatContactsByIds: kein Service-Role-Key', err);
    return [];
  }

  const { data, error } = await admin
    .from('profiles')
    .select('*, tenant_roles(name)')
    .in('id', unique);
  if (error) {
    console.error('[messages] fetchChatContactsByIds', error.message);
    return [];
  }

  return (data ?? []).map((row) =>
    profileToChatContact(row as Profile & { tenant_roles?: { name: string } | null }),
  );
}
