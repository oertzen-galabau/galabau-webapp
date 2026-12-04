export type InviteSharePayload = {
  inviteUrl: string;
  email: string;
  tempPassword: string;
  expiresAtIso: string;
};

export function formatInviteExpiryDe(iso: string) {
  return new Date(iso).toLocaleString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function buildInviteShareText(payload: InviteSharePayload) {
  return [
    `Einladungslink: ${payload.inviteUrl}`,
    `E-Mail: ${payload.email}`,
    `Einmalpasswort: ${payload.tempPassword}`,
    `Gültig bis: ${formatInviteExpiryDe(payload.expiresAtIso)}`,
  ].join('\n');
}

/** E.164 digits only (no +), e.g. 491701234567 — for wa.me/<digits> */
export function normalizePhoneForWhatsApp(phone: string | null | undefined): string | null {
  if (!phone?.trim()) return null;
  let digits = phone.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0') && digits.length >= 10) {
    digits = `49${digits.slice(1)}`;
  }
  if (digits.length < 8) return null;
  return digits;
}

function whatsAppUrl(text: string, phoneDigits: string | null) {
  const encoded = encodeURIComponent(text);
  if (phoneDigits) {
    return `https://wa.me/${phoneDigits}?text=${encoded}`;
  }
  return `https://wa.me/?text=${encoded}`;
}

export async function shareInviteMessage(input: {
  text: string;
  phone?: string | null;
  title?: string;
}) {
  const phoneDigits = normalizePhoneForWhatsApp(input.phone);
  if (typeof navigator !== 'undefined' && navigator.share) {
    try {
      await navigator.share({
        text: input.text,
        title: input.title ?? 'Einladung',
      });
      return;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
    }
  }
  window.open(whatsAppUrl(input.text, phoneDigits), '_blank', 'noopener,noreferrer');
}