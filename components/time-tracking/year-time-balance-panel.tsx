import {
  formatHoursMinutes,
  type MonthlySollStat,
} from '@/lib/annual-working-hours/calculate';
import type { AnnualWorkingHoursSummary } from '@/lib/annual-working-hours/types';
import type { YearTimeBalance } from '@/lib/annual-working-hours/ytd-balance';
import { formatMinutes } from '@/lib/utils/time';

type Props = {
  balance: YearTimeBalance;
  throughDateIso: string;
  annualSummary: AnnualWorkingHoursSummary;
  monthlySoll: MonthlySollStat[];
};

function formatSignedMinutes(minutes: number): string {
  if (minutes === 0) return '0:00';
  if (minutes > 0) return `+${formatMinutes(minutes)}`;
  return `−${formatMinutes(-minutes)}`;
}

function balanceStatusText(minutes: number): string {
  if (minutes === 0) return 'Im Soll';
  if (minutes > 0) return 'Voraus';
  return 'Hinter Soll';
}

function progressPercent(approvedMinutes: number, ytdTargetMinutes: number): number {
  if (ytdTargetMinutes <= 0) return approvedMinutes > 0 ? 100 : 0;
  return Math.min(100, Math.round((approvedMinutes / ytdTargetMinutes) * 100));
}

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mär',
  'Apr',
  'Mai',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Okt',
  'Nov',
  'Dez',
];

export function YearTimeBalancePanel({
  balance,
  throughDateIso,
  annualSummary,
  monthlySoll,
}: Props) {
  const throughLabel = throughDateIso.split('-').reverse().join('.');
  const currentMonthIndex = Number(throughDateIso.slice(5, 7)) - 1;
  const saldoVariant =
    balance.balanceMinutes > 0
      ? 'ahead'
      : balance.balanceMinutes < 0
        ? 'behind'
        : 'even';
  const pct = progressPercent(balance.approvedMinutes, balance.ytdTargetMinutes);
  const showPendingHint =
    balance.approvedMinutes === 0 && balance.ytdTargetMinutes > 0;
  const currentMonth = monthlySoll[currentMonthIndex];

  return (
    <section
      className="panel year-time-balance-panel"
      aria-labelledby="year-balance-heading"
    >
      <header className="year-time-balance-header">
        <h2 id="year-balance-heading">Jahreskonto {balance.year}</h2>
        <p className="muted">
          Nur freigegebene Stunden · Soll laut Jahresarbeitszeiten · Stand {throughLabel}
        </p>
        <p className="year-time-balance-year-avg muted">
          Jahres-Ø{' '}
          <strong>{formatHoursMinutes(annualSummary.weekMinutes)}</strong> Std./Woche ·{' '}
          <strong>{formatHoursMinutes(annualSummary.monthMinutes)}</strong> Std./Monat
          {currentMonth ? (
            <>
              {' '}
              · {MONTH_SHORT[currentMonthIndex]}: Ø{' '}
              <strong>{formatHoursMinutes(currentMonth.weeklyMinutes)}</strong> / Woche, Soll{' '}
              <strong>{formatHoursMinutes(currentMonth.monthVolumeMinutes)}</strong>
            </>
          ) : null}
        </p>
      </header>

      <div className="year-time-balance-layout">
        <article
          className={`metric-card year-time-balance-saldo year-time-balance-saldo--${saldoVariant}`}
        >
          <span>Saldo (Ist − Soll bis heute)</span>
          <strong className="year-time-balance-saldo-value">
            {formatSignedMinutes(balance.balanceMinutes)}
            <small> Std.</small>
          </strong>
          <p>{balanceStatusText(balance.balanceMinutes)}</p>
        </article>

        <div className="year-time-balance-detail">
          <div className="progress-copy year-time-balance-progress-block">
            <div>
              <span>Fortschritt bis heute</span>
              <strong>{pct}%</strong>
            </div>
            <div
              className="large-progress year-time-balance-progress"
              role="progressbar"
              aria-valuenow={pct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`${pct} Prozent des Solls bis heute freigegeben`}
            >
              <i style={{ width: `${pct}%` }} />
            </div>
            <p>
              {formatMinutes(balance.approvedMinutes)} von{' '}
              {formatHoursMinutes(balance.ytdTargetMinutes)} Std. freigegeben
            </p>
          </div>

          <div className="metric-grid year-time-balance-metrics">
            <article className="metric-card">
              <span>Soll bis heute</span>
              <strong>{formatHoursMinutes(balance.ytdTargetMinutes)}</strong>
            </article>
            <article className="metric-card">
              <span>Ist freigegeben</span>
              <strong>{formatMinutes(balance.approvedMinutes)}</strong>
            </article>
            <article className="metric-card">
              <span>Jahres-Soll gesamt</span>
              <strong>{formatHoursMinutes(balance.yearTargetMinutes)}</strong>
            </article>
          </div>
        </div>
      </div>

      <details className="year-time-balance-monthly">
        <summary>Monatliche Soll-Durchschnitte {balance.year}</summary>
        <div className="data-table-wrap year-time-balance-monthly-table-wrap">
          <table className="data-table year-time-balance-monthly-table">
            <thead>
              <tr>
                <th>Monat</th>
                <th>Ø Woche</th>
                <th>Soll im Monat</th>
                <th className="data-table-col--optional">Arbeitstage</th>
              </tr>
            </thead>
            <tbody>
              {monthlySoll.map((row) => (
                <tr
                  key={row.monthIndex}
                  className={row.monthIndex === currentMonthIndex ? 'is-current-month' : undefined}
                >
                  <td>{row.label}</td>
                  <td>{formatHoursMinutes(row.weeklyMinutes)}</td>
                  <td>{formatHoursMinutes(row.monthVolumeMinutes)}</td>
                  <td className="data-table-col--optional">{row.workdays}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>

      {showPendingHint ? (
        <p className="year-time-balance-hint muted">
          Noch keine freigegebenen Stunden in {balance.year}. Erfasste Zeiten zählen im Ist,
          sobald das Büro sie freigegeben hat.
        </p>
      ) : null}
    </section>
  );
}