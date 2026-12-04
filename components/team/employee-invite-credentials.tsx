'use client';

import Link from 'next/link';
import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import type { EmployeeInviteResult } from '@/lib/actions/admin';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  buildInviteShareText,
  formatInviteExpiryDe,
  shareInviteMessage,
} from '@/lib/team/invite-share';

type Props = {
  title: string;
  result: Extract<EmployeeInviteResult, { ok: true }>;
  /** Optional: öffnet WhatsApp direkt zum Kontakt */
  phone?: string | null;
};

export function EmployeeInviteCredentials({ title, result, phone }: Props) {
  const [copiedField, setCopiedField] = useState<string | null>(null);

  async function copyText(label: string, value: string) {
    await navigator.clipboard.writeText(value);
    setCopiedField(label);
    window.setTimeout(() => setCopiedField(null), 2000);
  }

  const allText = buildInviteShareText({
    inviteUrl: result.inviteUrl,
    email: result.email,
    tempPassword: result.tempPassword,
    expiresAtIso: result.expiresAt,
  });

  async function shareWhatsApp() {
    await shareInviteMessage({
      text: allText,
      phone,
      title: 'Einladung',
    });
  }

  return (
    <div className="invite-credentials panel" style={{ marginBottom: 16 }}>
      <h3>{title}</h3>
      <p className="muted">
        Diese Zugangsdaten werden nur einmal angezeigt. Senden Sie Link und Einmalpasswort manuell an{' '}
        <strong>{result.firstName}</strong> ({result.email}).
      </p>

      <dl className="invite-credentials-list">
        <div>
          <dt>Einladungslink</dt>
          <dd>
            <div className="invite-credentials-value">
              <code>{result.inviteUrl}</code>
            </div>
            <div className="invite-credentials-actions">
              <button type="button" className="text-button" onClick={() => copyText('link', result.inviteUrl)}>
                {copiedField === 'link' ? 'Kopiert' : 'Link kopieren'}
              </button>
            </div>
          </dd>
        </div>
        <div>
          <dt>E-Mail</dt>
          <dd>
            <div className="invite-credentials-value">
              <code>{result.email}</code>
            </div>
          </dd>
        </div>
        <div>
          <dt>Einmalpasswort</dt>
          <dd>
            <div className="invite-credentials-value">
              <code>{result.tempPassword}</code>
            </div>
            <div className="invite-credentials-actions">
              <button type="button" className="text-button" onClick={() => copyText('password', result.tempPassword)}>
                {copiedField === 'password' ? 'Kopiert' : 'Passwort kopieren'}
              </button>
            </div>
          </dd>
        </div>
        <div>
          <dt>Gültig bis</dt>
          <dd>{formatInviteExpiryDe(result.expiresAt)}</dd>
        </div>
      </dl>

      <div className="inline-actions" style={{ flexWrap: 'wrap', gap: '8px 12px' }}>
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger className="secondary-button secondary-button--compact schedule-toolbar-menu-trigger">
            Teilen
            <ChevronDown size={16} aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuItem onClick={() => void shareWhatsApp()}>WhatsApp</DropdownMenuItem>
            <DropdownMenuItem onClick={() => void copyText('all', allText)}>
              {copiedField === 'all' ? 'Alles kopiert' : 'Alles kopieren'}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {result.emailSent ? (
        <p className="form-success">Einladung wurde zusätzlich per E-Mail versendet.</p>
      ) : (
        <p className="muted">
          E-Mail-Versand: {result.emailMessage ?? 'Nicht versendet — bitte manuell weitergeben.'}
        </p>
      )}

      <p className="muted invite-credentials-recovery">
        Nach dem Schließen dieser Seite sind Link und Einmalpasswort nicht erneut abrufbar. Bei Verlust können Sie im{' '}
        <Link href={`/app/team/${result.userId}?tab=rolle`}>Mitarbeiterprofil unter „Rolle &amp; Zugriff“</Link>{' '}
        neue Zugangsdaten erzeugen.
      </p>
    </div>
  );
}
