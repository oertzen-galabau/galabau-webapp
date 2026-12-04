'use client';

import type { LeaveRequestWithProfile } from '@/lib/leave/queries';
import { LeaveRequestsTable } from '@/components/leave/leave-requests-table';

type Props = {
  requests: LeaveRequestWithProfile[];
  currentUserId: string;
};

export function LeaveFreigabeTable({ requests, currentUserId }: Props) {
  return (
    <LeaveRequestsTable
      requests={requests}
      currentUserId={currentUserId}
      canApprove
      showNotes
      employeeName={(req) => {
        const row = req as LeaveRequestWithProfile;
        return `${row.profiles?.first_name ?? ''} ${row.profiles?.last_name ?? ''}`.trim();
      }}
    />
  );
}
