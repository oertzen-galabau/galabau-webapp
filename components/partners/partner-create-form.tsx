'use client';

import { createPartnerAction, type PartnerFormState } from '@/lib/actions/partners';
import type { BusinessPartnerKind } from '@/lib/types/database';
import { useRouter } from 'next/navigation';
import { useActionState, useEffect, useState } from 'react';

const initialState: PartnerFormState = { error: null };

type Props = {
  kind: BusinessPartnerKind;
  formId?: string;
  revalidateSiteId?: string;
  hideActions?: boolean;
};

export function PartnerCreateForm({ kind, formId, revalidateSiteId, hideActions = false }: Props) {
  const router = useRouter();
  const [state, action, pending] = useActionState(createPartnerAction, initialState);
  const [formKey, setFormKey] = useState(0);

  useEffect(() => {
    if (!state.ok || state.error) return;
    router.refresh();
    setFormKey((key) => key + 1);
  }, [state.ok, state.error, router]);

  return (
    <form key={formKey} id={formId} action={action} className="input-form">
      <input type="hidden" name="kind" value={kind} />
      {revalidateSiteId ? <input type="hidden" name="revalidate_site_id" value={revalidateSiteId} /> : null}
      <div className="input-form-core input-form-core--grid">
        <label>
          Firma
          <input name="name" required placeholder="Firmenname" disabled={pending} />
        </label>
        <label>
          Ansprechpartner
          <input name="contact_person" placeholder="Optional" disabled={pending} />
        </label>
        <label>
          Telefon
          <input name="phone" type="tel" placeholder="Optional" disabled={pending} />
        </label>
        <label>
          E-Mail
          <input name="email" type="email" placeholder="Optional" disabled={pending} />
        </label>
        <label className="input-form-span-full">
          Bemerkung
          <textarea name="notes" rows={2} placeholder="Optional" disabled={pending} />
        </label>
      </div>
      {state.error ? <p className="form-error">{state.error}</p> : null}
      {!hideActions ? (
        <div className="input-form-actions">
          <button type="submit" className="primary-button primary-button--compact" disabled={pending}>
            {pending ? 'Speichern…' : 'Eintrag anlegen'}
          </button>
        </div>
      ) : null}
    </form>
  );
}
