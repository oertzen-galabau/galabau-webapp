'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  markSubcontractorEntriesBilled,
  unmarkSubcontractorEntriesBilled,
} from '@/lib/actions/subcontractor-billing';
import {
  IconActionButton,
  TableIconActions,
} from '@/components/ui/icon-action-button';
import { Check, RotateCcw } from 'lucide-react';

export type SubcontractorBillingRowData = {
  id: string;
  logDate: string;
  siteName: string;
  companyName: string;
  workerName: string | null;
  workDescription: string | null;
  hours: number | null;
  billedAt: string | null;
};

type Props = {
  row: SubcontractorBillingRowData;
  canSettle: boolean;
};

export function SubcontractorBillingRow({ row, canSettle }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const isBilled = Boolean(row.billedAt);

  function run(action: (fd: FormData) => Promise<void>) {
    const fd = new FormData();
    fd.set('id', row.id);
    startTransition(async () => {
      await action(fd);
      router.refresh();
    });
  }

  return (
    <tr>
      <td>{row.logDate}</td>
      <td>{row.siteName}</td>
      <td>{row.companyName}</td>
      <td>{row.workerName?.trim() || '—'}</td>
      <td>{row.workDescription?.trim() || '—'}</td>
      <td>{row.hours != null ? row.hours.toLocaleString('de-DE', { maximumFractionDigits: 2 }) : '—'}</td>
      <td>
        <span className={`status-badge ${isBilled ? 'active' : 'travel'}`}>
          {isBilled ? 'Abgehakt' : 'Offen'}
        </span>
      </td>
      <td>
        {canSettle && (
          <TableIconActions>
            {!isBilled ? (
              <IconActionButton
                label="Abrechnen"
                variant="brand"
                busy={pending}
                onClick={() => run(markSubcontractorEntriesBilled)}
              >
                <Check size={18} />
              </IconActionButton>
            ) : (
              <IconActionButton
                label="Zurücksetzen"
                busy={pending}
                onClick={() => run(unmarkSubcontractorEntriesBilled)}
              >
                <RotateCcw size={18} />
              </IconActionButton>
            )}
          </TableIconActions>
        )}
      </td>
    </tr>
  );
}