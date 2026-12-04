'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { approveTimeEntry, officeUpdatePendingTimeEntryAction } from '@/lib/actions/employee';
import { TimeEntrySaveForm } from '@/components/time-tracking/time-entry-save-form';
import type { SiteOption } from '@/components/time-tracking/time-entry-timeline-fields';
import {
  regenerateBookingsForEntry,
  saveManualBooking,
  deleteManualBooking,
} from '@/lib/actions/payroll';
import { BookingPreviewList } from '@/components/payroll/booking-preview-list';
import { AppSelect } from '@/components/ui/app-select';
import { TimeRejectDialog } from '@/components/payroll/time-reject-dialog';
import { ApproveIconAction, RejectIconAction, TableIconActions } from '@/components/ui/icon-action-button';
import { formatMinutes } from '@/lib/utils/time';
import {
  BLOCK_TYPE_LABELS,
  blockDurationMinutes,
  isTimelineMode,
  validateTimeline,
} from '@/lib/time-tracking/timeline';

const UNIT_OPTIONS = [
  { value: 'hours', label: 'Std.' },
  { value: 'eur', label: '€' },
];
import type { PayrollBooking, PayrollBookingCode, TimeEntry, TimeRejectionTemplate } from '@/lib/types/database';
import { computeBookingPreview } from '@/lib/payroll/booking-rules';
import { driverTripLabel } from '@/lib/time-tracking/driver-trip';
import type { SegmentInput } from '@/lib/payroll/booking-rules';
import { deserializeTenantConfig, type SerializableTenantPayrollConfig } from '@/lib/payroll/tenant-rules';

type ProfileRef = { first_name: string; last_name: string };

type Props = {
  entry: TimeEntry & {
    profiles?: ProfileRef | ProfileRef[] | null;
    segments?: SegmentInput[];
  };
  bookings: PayrollBooking[];
  codeLabels: Record<string, string>;
  bookingCodes: PayrollBookingCode[];
  canEditBookings: boolean;
  payrollFlags?: { lkw_hours?: boolean };
  isBadWeatherDay?: boolean;
  /** Schlechtwetter im Einsatzplan für diesen Tag */
  planBadWeather?: boolean;
  tenantConfig: SerializableTenantPayrollConfig;
  rejectionTemplates: TimeRejectionTemplate[];
  sites: SiteOption[];
  badWeatherSeasonStart?: string;
  badWeatherSeasonEnd?: string;
};

function asProfile(value: unknown): ProfileRef | null {
  if (!value || Array.isArray(value)) return null;
  const profile = value as ProfileRef;
  return profile.first_name ? profile : null;
}

export function TimeApprovalRow({
  entry,
  bookings,
  codeLabels,
  bookingCodes,
  canEditBookings,
  payrollFlags,
  isBadWeatherDay,
  planBadWeather = false,
  tenantConfig,
  rejectionTemplates,
  sites,
  badWeatherSeasonStart,
  badWeatherSeasonEnd,
}: Props) {
  const showKugConfirm = entry.bad_weather_claimed === true || planBadWeather;
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [expanded, setExpanded] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [rejectDialogOpen, setRejectDialogOpen] = useState(false);
  const profile = asProfile(entry.profiles);
  const employeeLabel = profile ? `${profile.first_name} ${profile.last_name}` : '—';

  function runFormAction(action: (formData: FormData) => Promise<void>, form: HTMLFormElement) {
    setActionError(null);
    const formData = new FormData(form);
    startTransition(async () => {
      try {
        await action(formData);
        router.refresh();
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'Aktion fehlgeschlagen.');
      }
    });
  }

  const preview = computeBookingPreview({
    entry,
    segments: entry.segments ?? [],
    payrollFlags,
    isBadWeatherDay: Boolean(isBadWeatherDay || planBadWeather),
    tenantConfig: deserializeTenantConfig(tenantConfig),
  });

  const displayBookings = bookings.length > 0 ? bookings : preview.lines;
  const timelineBlocks = (entry.segments ?? []).filter(
    (segment) => segment.start_time && segment.end_time,
  );
  const hasTimeline = isTimelineMode(entry.segments ?? []);
  const timelineTotals =
    hasTimeline && entry.start_time && entry.end_time
      ? validateTimeline(timelineBlocks, entry.start_time, entry.end_time, {
          requireFullCoverage: false,
        })
      : null;

  const planReasonTitle = [
    entry.early_start_reason ? `Früher Start: ${entry.early_start_reason}` : null,
    entry.late_start_reason ? `Später Start: ${entry.late_start_reason}` : null,
    entry.early_end_reason ? `Früher Feierabend: ${entry.early_end_reason}` : null,
    entry.late_end_reason ? `Mehrarbeit: ${entry.late_end_reason}` : null,
  ]
    .filter(Boolean)
    .join('\n');

  return (
    <>
      <tr>
        <td>{employeeLabel}</td>
        <td>{entry.work_date}</td>
        <td className="data-table-col--optional">
          {entry.start_time?.slice(0, 5)}
          {entry.planned_start_time || entry.planned_end_time ? (
            <span className="muted" title={planReasonTitle || undefined}>
              {' '}
              (Soll {entry.planned_start_time?.slice(0, 5) ?? '–'}
              {entry.planned_end_time ? `–${entry.planned_end_time.slice(0, 5)}` : ''})
            </span>
          ) : null}
        </td>
        <td className="data-table-col--optional" title={planReasonTitle || undefined}>
          {entry.end_time?.slice(0, 5)}
        </td>
        <td>{formatMinutes(entry.work_minutes)}</td>
        <td>{driverTripLabel(entry)}</td>
        <td className="data-table-col--optional">
          {entry.bad_weather_claimed ? 'Gemeldet' : planBadWeather ? 'Plan' : '—'}
        </td>
        <td>
          <button type="button" className="text-button" onClick={() => setExpanded((v) => !v)}>
            {displayBookings.length} Buchungen {expanded ? '▲' : '▼'}
          </button>
        </td>
        <td className="data-table-actions">
          <TableIconActions>
            <form
              className="time-approve-form"
              onSubmit={(event) => {
                event.preventDefault();
                runFormAction(approveTimeEntry, event.currentTarget);
              }}
            >
              <input type="hidden" name="id" value={entry.id} />
              {showKugConfirm ? (
                <label className="time-approve-kug input-form-checkbox">
                  <input type="checkbox" name="bad_weather_confirmed" defaultChecked />
                  KUG bestätigen
                </label>
              ) : null}
              <ApproveIconAction type="submit" disabled={pending} busy={pending} />
            </form>
            <RejectIconAction
              type="button"
              disabled={pending}
              onClick={() => setRejectDialogOpen(true)}
            />
          </TableIconActions>
        </td>
      </tr>
      <TimeRejectDialog
        open={rejectDialogOpen}
        onClose={() => setRejectDialogOpen(false)}
        entryId={entry.id}
        employeeLabel={employeeLabel}
        workDate={entry.work_date}
        templates={rejectionTemplates}
      />
      {expanded && (
        <tr>
          <td colSpan={9}>
            {actionError ? (
              <p className="form-error" role="alert" style={{ marginBottom: 12 }}>
                {actionError}
              </p>
            ) : null}
            {showKugConfirm ? (
              <p className="muted" style={{ marginBottom: 8 }}>
                {entry.bad_weather_claimed
                  ? 'Mitarbeiter meldet Schlechtwetter (KUG). Bitte bei Freigabe bestätigen oder abwählen.'
                  : 'Im Einsatzplan als Schlechtwetter markiert. Bitte bei Freigabe bestätigen oder abwählen.'}
              </p>
            ) : null}

            {hasTimeline && (
              <div className="time-timeline-summary" style={{ marginBottom: 12 }}>
                <strong>Tagesaufteilung</strong>
                <ul className="simple-list">
                  {timelineBlocks.map((block, index) => (
                    <li key={`${block.start_time}-${index}`}>
                      {BLOCK_TYPE_LABELS[block.block_type]} · {block.start_time.slice(0, 5)}–
                      {block.end_time.slice(0, 5)} ({formatMinutes(blockDurationMinutes(block))})
                    </li>
                  ))}
                </ul>
                {timelineTotals ? (
                  <p className="muted" style={{ marginTop: 4, marginBottom: 0 }}>
                    Arbeitszeit {formatMinutes(timelineTotals.workMinutes)} · Pause{' '}
                    {formatMinutes(timelineTotals.breakMinutes)}
                  </p>
                ) : null}
              </div>
            )}

            {(entry.missing_breakfast_reason || entry.missing_lunch_reason) && (
              <div className="callout callout-warning" style={{ marginBottom: 12 }}>
                {entry.missing_breakfast_reason ? (
                  <p><strong>Frühstück:</strong> {entry.missing_breakfast_reason}</p>
                ) : null}
                {entry.missing_lunch_reason ? (
                  <p><strong>Mittag:</strong> {entry.missing_lunch_reason}</p>
                ) : null}
              </div>
            )}

            {preview.warnings.length > 0 && (
              <div className="callout callout-warning" style={{ marginBottom: 12 }}>
                {preview.warnings.map((warning) => (
                  <p key={warning}>{warning}</p>
                ))}
              </div>
            )}

            <details style={{ marginBottom: 16 }}>
              <summary>Zeiten korrigieren</summary>
              <div style={{ marginTop: 12 }}>
                <TimeEntrySaveForm
                  action={officeUpdatePendingTimeEntryAction}
                  hiddenFields={<input type="hidden" name="id" value={entry.id} />}
                  sites={sites}
                  entry={entry}
                  initialBlocks={entry.segments ?? []}
                  submitLabel="Korrektur speichern"
                  minDate={entry.work_date}
                  maxDate={entry.work_date}
                  compact
                  badWeatherSeasonStart={badWeatherSeasonStart}
                  badWeatherSeasonEnd={badWeatherSeasonEnd}
                />
                <p className="muted" style={{ marginTop: 8, marginBottom: 0 }}>
                  Der Mitarbeiter erhält eine Chat-Nachricht mit den Änderungen.
                </p>
              </div>
            </details>

            <BookingPreviewList
              lines={displayBookings}
              codeLabels={codeLabels}
              warnings={preview.warnings}
            />
            {canEditBookings && (
              <div style={{ marginTop: 12 }}>
                <form
                  style={{ display: 'inline', marginRight: 8 }}
                  onSubmit={(event) => {
                    event.preventDefault();
                    runFormAction(regenerateBookingsForEntry, event.currentTarget);
                  }}
                >
                  <input type="hidden" name="time_entry_id" value={entry.id} />
                  <button type="submit" className="text-button" disabled={pending}>
                    Buchungen neu berechnen
                  </button>
                </form>
                <details>
                  <summary>Manuelle Buchung</summary>
                  <form
                    className="input-form"
                    style={{ marginTop: 8 }}
                    onSubmit={(event) => {
                      event.preventDefault();
                      runFormAction(saveManualBooking, event.currentTarget);
                    }}
                  >
                    <input type="hidden" name="time_entry_id" value={entry.id} />
                    <input type="hidden" name="user_id" value={entry.user_id} />
                    <input type="hidden" name="work_date" value={entry.work_date} />
                    <label>
                      Code
                      <AppSelect
                        name="booking_code"
                        required
                        allowEmpty={false}
                        options={bookingCodes.map((c) => ({
                          value: c.code,
                          label: `${c.code} – ${c.label}`,
                        }))}
                      />
                    </label>
                    <label>
                      Menge
                      <input type="number" name="quantity" step="0.01" min={0} required />
                    </label>
                    <label>
                      Einheit
                      <AppSelect
                        name="unit"
                        defaultValue="hours"
                        required
                        allowEmpty={false}
                        options={UNIT_OPTIONS}
                      />
                    </label>
                    <label>
                      Notiz
                      <input type="text" name="notes" />
                    </label>
                    <button type="submit" className="primary-button primary-button--compact" disabled={pending}>
                      Hinzufügen
                    </button>
                  </form>
                </details>
                {bookings.filter((b) => b.source === 'manual').map((b) => (
                  <form
                    key={b.id}
                    style={{ marginTop: 4 }}
                    onSubmit={(event) => {
                      event.preventDefault();
                      runFormAction(deleteManualBooking, event.currentTarget);
                    }}
                  >
                    <input type="hidden" name="id" value={b.id} />
                    <span className="muted">
                      Manuell: {b.booking_code} ({b.quantity} {b.unit === 'hours' ? 'Std.' : '€'})
                    </span>
                    <button type="submit" className="text-button" disabled={pending}>Löschen</button>
                  </form>
                ))}
              </div>
            )}
          </td>
        </tr>
      )}
    </>
  );
}
