'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { saveTenantAnnualWorkingHours } from '@/lib/actions/annual-working-hours';
import {
  calculateAnnualWorkingHours,
  formatHoursMinutes,
  netDayMinutes,
  weeklyMinutesFromDayMinutes,
} from '@/lib/annual-working-hours/calculate';
import { MONTH_LABELS } from '@/lib/annual-working-hours/defaults';
import type { MonthWorkingHoursInput } from '@/lib/annual-working-hours/types';

type Props = {
  year: number;
  months: MonthWorkingHoursInput[];
  savedYears: number[];
};

const FIELD_KEYS: { key: keyof MonthWorkingHoursInput; label: string }[] = [
  { key: 'work_start', label: 'Arbeitsbeginn' },
  { key: 'work_end_normal', label: 'Arbeitsende' },
  { key: 'work_end_friday', label: 'Arbeitsende Fr.' },
  { key: 'breakfast_start', label: 'Frühstück von' },
  { key: 'breakfast_end', label: 'Frühstück bis' },
  { key: 'lunch_start', label: 'Mittag von' },
  { key: 'lunch_end', label: 'Mittag bis' },
  { key: 'lunch2_start', label: 'Mittag 2 von' },
  { key: 'lunch2_end', label: 'Mittag 2 bis' },
];

function yearOptions(savedYears: number[], activeYear: number): number[] {
  const set = new Set(savedYears);
  set.add(activeYear);
  set.add(new Date().getFullYear());
  return [...set].sort((a, b) => b - a);
}

export function TenantAnnualWorkingHoursForm({ year, months: initialMonths, savedYears }: Props) {
  const [months, setMonths] = useState<MonthWorkingHoursInput[]>(initialMonths);

  const summary = useMemo(() => calculateAnnualWorkingHours(year, months), [year, months]);

  const weeklyByMonth = useMemo(
    () =>
      months.map((month) => {
        const normal = netDayMinutes(month.work_start, month.work_end_normal, month);
        const friday = netDayMinutes(month.work_start, month.work_end_friday, month, 'friday');
        return formatHoursMinutes(weeklyMinutesFromDayMinutes(normal, friday));
      }),
    [months],
  );

  const years = yearOptions(savedYears, year);

  function updateMonth(index: number, key: keyof MonthWorkingHoursInput, value: string) {
    setMonths((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], [key]: value };
      return next;
    });
  }

  return (
    <section className="panel form-panel">
      <h2>Jahresarbeitszeiten {year}</h2>
      <p className="muted">
        Monatliche Arbeitszeiten und Pausen wie in Ihrer Excel-Vorlage. Die Kennzahlen unten werden
        automatisch berechnet; Zwischenrechnungen (Tageszählung) werden nicht angezeigt.
      </p>

      <div className="inline-actions" style={{ marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
        <span className="muted">Kalenderjahr:</span>
        {years.map((y) => (
          <Link
            key={y}
            href={`/app/einstellungen?tab=jahresarbeitszeiten&year=${y}`}
            className={y === year ? 'primary-button primary-button--compact' : 'text-button'}
            style={y === year ? undefined : { padding: '4px 10px' }}
          >
            {y}
          </Link>
        ))}
        {!years.includes(year + 1) ? (
          <Link href={`/app/einstellungen?tab=jahresarbeitszeiten&year=${year + 1}`} className="text-button">
            + {year + 1}
          </Link>
        ) : null}
        {year > 2000 && !years.includes(year - 1) ? (
          <Link href={`/app/einstellungen?tab=jahresarbeitszeiten&year=${year - 1}`} className="text-button">
            {year - 1}
          </Link>
        ) : null}
      </div>

      <form action={saveTenantAnnualWorkingHours}>
        <input type="hidden" name="year" value={year} />
        <div className="data-table-wrap">
          <table className="data-table time-overview-table annual-hours-table">
            <thead>
              <tr>
                <th>Monat</th>
                {FIELD_KEYS.map((f) => (
                  <th key={f.key}>{f.label}</th>
                ))}
                <th>Wochen-Arbeitszeit</th>
              </tr>
            </thead>
            <tbody>
              {MONTH_LABELS.map((label, index) => (
                <tr key={label}>
                  <td>{label}</td>
                  {FIELD_KEYS.map((f) => (
                    <td key={f.key}>
                      <input
                        type="time"
                        name={`m${index + 1}_${f.key}`}
                        value={months[index][f.key]}
                        onChange={(e) => updateMonth(index, f.key, e.target.value)}
                        className="annual-hours-time-input"
                      />
                    </td>
                  ))}
                  <td>
                    <output className="annual-hours-weekly-output">{weeklyByMonth[index]}</output>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="annual-hours-summary panel" style={{ marginTop: 16, maxWidth: 420 }}>
          <h3>Arbeitstage</h3>
          <dl className="annual-hours-summary-grid">
            <div>
              <dt>Gesamt</dt>
              <dd>{summary.workdaysTotal}</dd>
            </div>
            <div>
              <dt>Mo–Do</dt>
              <dd>{summary.workdaysMonThu}</dd>
            </div>
            <div>
              <dt>Freitage</dt>
              <dd>{summary.workdaysFriday}</dd>
            </div>
            <div>
              <dt>Std/Jahr</dt>
              <dd>{formatHoursMinutes(summary.yearMinutes)}</dd>
            </div>
            <div>
              <dt>Std/Woche</dt>
              <dd>{formatHoursMinutes(summary.weekMinutes)}</dd>
            </div>
            <div>
              <dt>Std/Monat</dt>
              <dd>{formatHoursMinutes(summary.monthMinutes)}</dd>
            </div>
          </dl>
        </div>

        <div className="input-form-actions" style={{ marginTop: 16 }}>
          <button type="submit" className="primary-button">
            Jahresarbeitszeiten speichern
          </button>
        </div>
      </form>
    </section>
  );
}