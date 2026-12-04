'use client';

import { useState } from 'react';
import { updateLeaveStatus } from '@/lib/actions/employee';
import { LeaveRequestForm } from '@/components/leave/leave-request-form';
import { AppDialog } from '@/components/ui/app-dialogs';
import {
  ApproveIconAction,
  EditIconAction,
  RejectIconAction,
  TableIconActions,
} from '@/components/ui/icon-action-button';
import { formatLeaveType } from '@/lib/leave/labels';
import { canEditLeaveRequest, LEAVE_STATUS_LABELS } from '@/lib/leave/request-editable';
import type { LeaveRequest } from '@/lib/types/database';
import { businessDaysBetween } from '@/lib/utils/time';

type Props = {
  requests: LeaveRequest[];
  currentUserId: string;
  canApprove: boolean;
  /** Nur aus Client-Komponenten übergeben — Funktionen sind von Server Components aus nicht serialisierbar. */
  employeeName?: (req: LeaveRequest) => string;
  showNotes?: boolean;
};

export function LeaveRequestsTable({
  requests,
  currentUserId,
  canApprove,
  employeeName,
  showNotes = false,
}: Props) {
  const [editing, setEditing] = useState<LeaveRequest | null>(null);

  if (requests.length === 0) {
    return null;
  }

  return (
    <>
      <div className="data-table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              {employeeName && <th>Mitarbeiter</th>}
              <th className="data-table-col--optional">Art</th>
              <th>Zeitraum</th>
              <th className="data-table-col--optional">Tage</th>
              {showNotes && <th>Notiz</th>}
              <th>Status</th>
              <th className="data-table-col--optional" aria-label="Aktionen" />
            </tr>
          </thead>
          <tbody>
            {requests.map((req) => {
              const isOwner = req.user_id === currentUserId;
              const editable = canEditLeaveRequest(req, { isOwner, canApprove });
              const showApproveActions = canApprove && req.status === 'pending';
              return (
                <tr key={req.id}>
                  {employeeName && <td>{employeeName(req)}</td>}
                  <td className="data-table-col--optional">
                    {formatLeaveType(req.leave_type, req.notes)}
                  </td>
                  <td>
                    {req.start_date} – {req.end_date}
                  </td>
                  <td className="data-table-col--optional">
                    {businessDaysBetween(req.start_date, req.end_date)}
                  </td>
                  {showNotes && <td>{req.notes ?? '—'}</td>}
                  <td>
                    <span
                      className={`status-badge ${req.status === 'approved' ? 'active' : req.status === 'rejected' ? 'travel' : ''}`}
                    >
                      {LEAVE_STATUS_LABELS[req.status]}
                    </span>
                  </td>
                  <td className="data-table-actions">
                    {(editable || showApproveActions) && (
                      <TableIconActions>
                        {editable && (
                          <EditIconAction type="button" onClick={() => setEditing(req)} />
                        )}
                        {showApproveActions && (
                          <>
                            <form action={updateLeaveStatus}>
                              <input type="hidden" name="id" value={req.id} />
                              <input type="hidden" name="status" value="approved" />
                              <ApproveIconAction type="submit" />
                            </form>
                            <form action={updateLeaveStatus}>
                              <input type="hidden" name="id" value={req.id} />
                              <input type="hidden" name="status" value="rejected" />
                              <RejectIconAction type="submit" />
                            </form>
                          </>
                        )}
                      </TableIconActions>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {editing && (
        <AppDialog
          open
          onClose={() => setEditing(null)}
          title="Abwesenheit bearbeiten"
          panelClassName="dialog-panel--form"
        >
          <LeaveRequestForm request={editing} onSuccess={() => setEditing(null)} />
        </AppDialog>
      )}
    </>
  );
}
