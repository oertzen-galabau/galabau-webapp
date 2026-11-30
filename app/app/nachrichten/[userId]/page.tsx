import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { canAccess, requireTenantMember } from '@/lib/auth/session';
import { markIncomingMessagesRead } from '@/lib/messages/read-state';
import {
  profileToChatContact,
  stubChatContact,
  type ChatContact,
} from '@/lib/messages/conversations';
import { fetchChatContactsByIds } from '@/lib/messages/load-chat-contacts';
import { ChatPanel } from '@/components/messages/chat-panel';
import type { Message, Profile } from '@/lib/types/database';

export default async function NachrichtenChatPage({
  params,
}: {
  params: Promise<{ userId: string }>;
}) {
  const { userId: contactId } = await params;
  const ctx = await requireTenantMember();
  if (!canAccess(ctx, 'nav.nachrichten')) {
    return <p className="muted">Keine Berechtigung.</p>;
  }

  if (contactId === ctx.userId) notFound();

  const supabase = await createClient();
  const threadFilter = `and(sender_id.eq.${ctx.userId},recipient_id.eq.${contactId}),and(sender_id.eq.${contactId},recipient_id.eq.${ctx.userId})`;

  const [{ data: tenantContact }, { data: messages }] = await Promise.all([
    supabase
      .from('profiles')
      .select('*, tenant_roles(name)')
      .eq('id', contactId)
      .eq('tenant_id', ctx.tenant!.id)
      .eq('is_active', true)
      .maybeSingle(),
    supabase
      .from('messages')
      .select('*')
      .or(threadFilter)
      .order('created_at', { ascending: true }),
  ]);

  let contact: ChatContact | null = tenantContact
    ? profileToChatContact(
        tenantContact as Profile & { tenant_roles?: { name: string } | null },
      )
    : null;

  if (!contact) {
    if (!(messages && messages.length > 0)) notFound();
    const [orphan] = await fetchChatContactsByIds([contactId]);
    contact = orphan ?? stubChatContact(contactId);
  }

  if (canAccess(ctx, 'messages.send')) {
    const readError = await markIncomingMessagesRead(supabase, {
      recipientUserId: ctx.userId,
      senderUserId: contactId,
    });
    if (readError) {
      console.error('[nachrichten] markIncomingMessagesRead failed', {
        userId: ctx.userId,
        contactId,
        error: readError,
      });
    }
  }

  return (
    <ChatPanel
      currentUserId={ctx.userId}
      contact={contact}
      initialMessages={(messages ?? []) as Message[]}
    />
  );
}
