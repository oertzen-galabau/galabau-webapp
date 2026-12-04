'use client';

import { useActionState, useState } from 'react';
import { AppSelect } from '@/components/ui/app-select';
import type { SiteFormState } from '@/lib/actions/admin';
import { saveEmployeeFixedAbsencesAction } from '@/lib/actions/fixed-absences';
import {
  FIXED_ABSENCE_DAY_PART_OPTIONS,
  FIXED_ABSENCE_REASON_OPTIONS,
  fixedAbsencesPerCalendarYear,
  WEEKDAY_OPTIONS,
  type EmployeeFixedAbsenceRow,
} from '@/lib/leave/fixed-absences';

const initialState: SiteFormState = { error: null };

type RowState = {
  weekday: string;
  day_part: string;
  reason: string;
  note: string;
};

type Props = {
  userId: string;
  rows: EmployeeFixedAbsenceRow[];
  canEdit: boolean;
};

function rowsFromDb(rows: EmployeeFixedAbsenceRow[]): RowState[] {
  if (!rows.length) {
    return [{ weekday: '5', day_part: 'full', reason: 'teilzeit', note: '' }];
  }
  return rows.map((r) => ({
    weekday: String(r.weekday),
    day_part: r.day_part,
    reason: r.reason,
    note: r.note ?? '',
  }));
}

export function EmployeeFixedAbsencesForm({ userId, rows, canEdit }: Props) {
  const [state, action, pending] = useActionState(saveEmployeeFixedAbsencesAction, initialState);
  const [formRows, setFormRows] = useState(() => rowsFromDb(rows));

  const approxDaysPerYear = fixedAbsencesPerCalendarYear(
    formRows
      .filter((r) => r.weekday)
      .map((r) => ({
        id: '',
        tenant_id: '',
        user_id: userId,
        weekday: Number(r.weekday),
        day_part: r.day_part as EmployeeFixedAbsenceRow['day_part'],
        reason: r.reason as EmployeeFixedAbsenceRow['reason'],
        note: r.note || null,
      })),
  );

  return (
    <section className="panel form-panel form-panel--compact employee-section">
      <h2>Feste Abwesenheitstage</h2>
      <p className="muted">
        Wiederkehrend pro Wochentag (Teilzeit, Berufsschule, …). Gilt in Einsatzplanung und
        Teamkalender; Halbtage werden nach 12:00 getrennt.
        {formRows.some((r) => r.weekday) ? (
          <> Ca. {approxDaysPerYear.toFixed(1)} Kalendertage/Jahr.</>
        ) : null}
      </p>
      {!canEdit ? (
        <ul className="employee-fixed-absence-readonly">
          {rows.length === 0 ? (
            <li className="muted">Keine festen Abwesenheitstage hinterlegt.</li>
          ) : (
            rows.map((r) => (
              <li key={r.id}>
                {WEEKDAY_OPTIONS.find((o) => o.value === r.weekday)?.label} ·{' '}
                {FIXED_ABSENCE_DAY_PART_OPTIONS.find((o) => o.value === r.day_part)?.label} ·{' '}
                {FIXED_ABSENCE_REASON_OPTIONS.find((o) => o.value === r.reason)?.label}
                {r.note ? ` (${r.note})` : ''}
              </li>
            ))
          )}
        </ul>
      ) : (
        <form action={action} className="input-form employee-fixed-absence-form">
          <input type="hidden" name="user_id" value={userId} />
          {state.error ? <p className="form-error">{state.error}</p> : null}
          {state.ok ? <p className="form-success">Gespeichert.</p> : null}
          <div className="employee-fixed-absence-rows">
            {formRows.map((row, index) => (
              <div key={index} className="employee-fixed-absence-row input-form-core">
                <label>
                  Wochentag
                  <AppSelect
                    name={`weekday[]`}
                    value={row.weekday}
                    onValueChange={(v) =>
                      setFormRows((prev) =>
                        prev.map((r, i) => (i === index ? { ...r, weekday: v } : r)),
                      )
                    }
                    options={[
                      { value: '', label: '—' },
                      ...WEEKDAY_OPTIONS.map((o) => ({
                        value: String(o.value),
                        label: o.label,
                      })),
                    ]}
                  />
                </label>
                <label>
                  Zeitraum
                  <AppSelect
                    name={`day_part[]`}
                    value={row.day_part}
                    onValueChange={(v) =>
                      setFormRows((prev) =>
                        prev.map((r, i) => (i === index ? { ...r, day_part: v } : r)),
                      )
                    }
                    options={FIXED_ABSENCE_DAY_PART_OPTIONS.map((o) => ({
                      value: o.value,
                      label: o.label,
                    }))}
                  />
                </label>
                <label>
                  Grund
                  <AppSelect
                    name={`reason[]`}
                    value={row.reason}
                    onValueChange={(v) =>
                      setFormRows((prev) =>
                        prev.map((r, i) => (i === index ? { ...r, reason: v } : r)),
                      )
                    }
                    options={FIXED_ABSENCE_REASON_OPTIONS.map((o) => ({
                      value: o.value,
                      label: o.label,
                    }))}
                  />
                </label>
                <label>
                  Notiz
                  <input
                    name={`note[]`}
                    value={row.note}
                    onChange={(e) =>
                      setFormRows((prev) =>
                        prev.map((r, i) => (i === index ? { ...r, note: e.target.value } : r)),
                      )
                    }
                    placeholder="optional"
                  />
                </label>
                <button
                  type="button"
                  className="text-button"
                  onClick={() => setFormRows((prev) => prev.filter((_, i) => i !== index))}
                >
                  Entfernen
                </button>
              </div>
            ))}
          </div>
          <div className="inline-actions">
            <button
              type="button"
              className="secondary-button secondary-button--compact"
              onClick={() =>
                setFormRows((prev) => [
                  ...prev,
                  { weekday: '', day_part: 'full', reason: 'teilzeit', note: '' },
                ])
              }
            >
              Wochentag hinzufügen
            </button>
            <button type="submit" className="primary-button primary-button--compact" disabled={pending}>
              {pending ? 'Speichern…' : 'Speichern'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}