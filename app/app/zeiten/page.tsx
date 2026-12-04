import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { canAccess, getTenantIdForSession, requireTenantMember } from '@/lib/auth/session';
import { saveTimeEntryAction, resubmitTimeEntryAction } from '@/lib/actions/employee';
import { TimeEntrySaveForm } from '@/components/time-tracking/time-entry-save-form';
import { TimeEntryOverviewRow } from '@/components/time-tracking/time-entry-overview-row';
import { fetchAccessibleSites, type AccessibleSiteRow } from '@/lib/sites/access';
import { todayWorkDate } from '@/lib/time-tracking/work-day';
import { minEditableWorkDate } from '@/lib/time-tracking/entry-editable';
import { formatMinutes } from '@/lib/utils/time';
import { loadAnnualWorkingHoursMonths } from '@/lib/annual-working-hours/load';
import {
  calculateAnnualWorkingHours,
  monthlySollStatsForYear,
} from '@/lib/annual-working-hours/calculate';
import { buildYearTimeBalance } from '@/lib/annual-working-hours/ytd-balance';
import { YearTimeBalancePanel } from '@/components/time-tracking/year-time-balance-panel';
import {
  getBadWeatherSeasonFromConfig,
  loadTenantPayrollConfig,
  serializeTenantConfig,
  type BadWeatherConfig,
} from '@/lib/payroll/tenant-rules';
import type { PayrollBooking } from '@/lib/types/database';

function loadErrorMessage(error: { message: string } | null | undefined, fallback: string) {
  return error?.message ? `${fallback}: ${error.message}` : null;
}

export default async function ZeitenPage() {
  const ctx = await requireTenantMember();
  if (!canAccess(ctx, 'nav.zeiten')) return <p className="muted">Keine Berechtigung.</p>;

  const tenantId = await getTenantIdForSession(ctx);
  if (!tenantId) {
    return <p className="muted">Kein Mandant — Zeiten können nicht geladen werden.</p>;
  }

  const supabase = await createClient();
  const today = todayWorkDate();
  const month = today.slice(0, 7);
  const year = Number(today.slice(0, 4));
  const yearStart = `${year}-01-01`;
  const canApprove = canAccess(ctx, 'zeiten.approve');

  const tenantPayrollConfig = await loadTenantPayrollConfig(supabase, tenantId);
  const tenantConfigSerialized = serializeTenantConfig(tenantPayrollConfig);
  const badWeatherCfg = tenantPayrollConfig.rules.get('bad_weather')?.config as BadWeatherConfig | undefined;
  const { season_start: badWeatherSeasonStart, season_end: badWeatherSeasonEnd } =
    getBadWeatherSeasonFromConfig(badWeatherCfg);

  const loadErrors: string[] = [];

  let sites: AccessibleSiteRow[] = [];
  try {
    sites = await fetchAccessibleSites(supabase, ctx, 'id, name, default_travel_minutes');
  } catch (err) {
    loadErrors.push(
      err instanceof Error ? err.message : 'Baustellen konnten nicht geladen werden.',
    );
  }

  const [
    { data: entries, error: entriesError },
    { data: rejectedEntries, error: rejectedError },
    { data: bookingCodes, error: bookingCodesError },
    { data: approvedYearEntries, error: approvedYearError },
    annualMonths,
  ] = await Promise.all([
    supabase
      .from('time_entries')
      .select('*, sites(name)')
      .eq('user_id', ctx.userId)
      .gte('work_date', `${month}-01`)
      .order('work_date', { ascending: false }),
    supabase
      .from('time_entries')
      .select('*, sites(name)')
      .eq('user_id', ctx.userId)
      .eq('approval_status', 'rejected')
      .order('work_date', { ascending: false }),
    supabase
      .from('payroll_booking_codes')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('is_active', true)
      .order('sort_order'),
    supabase
      .from('time_entries')
      .select('work_minutes')
      .eq('user_id', ctx.userId)
      .eq('approval_status', 'approved')
      .gte('work_date', yearStart)
      .lte('work_date', today),
    loadAnnualWorkingHoursMonths(supabase, tenantId, year),
  ]);

  for (const msg of [
    loadErrorMessage(entriesError, 'Zeiteinträge konnten nicht geladen werden'),
    loadErrorMessage(rejectedError, 'Abgelehnte Zeiteinträge konnten nicht geladen werden'),
    loadErrorMessage(bookingCodesError, 'Buchungscodes konnten nicht geladen werden'),
    loadErrorMessage(approvedYearError, 'Jahres-Ist konnte nicht geladen werden'),
  ]) {
    if (msg) loadErrors.push(msg);
  }

  const allEntryIds = (entries ?? []).map((e) => e.id);

  let allSegments: {
    time_entry_id: string;
    site_id: string | null;
    travel_minutes: number;
    start_time: string | null;
    end_time: string | null;
    block_type: string | null;
  }[] = [];
  let allBookings: PayrollBooking[] = [];

  if (allEntryIds.length > 0) {
    const [
      { data: segmentRows, error: segmentsError },
      { data: bookingRows, error: bookingsError },
    ] = await Promise.all([
      supabase
        .from('time_entry_segments')
        .select('time_entry_id, site_id, travel_minutes, start_time, end_time, block_type')
        .in('time_entry_id', allEntryIds),
      supabase.from('payroll_bookings').select('*').in('time_entry_id', allEntryIds),
    ]);

    allSegments = segmentRows ?? [];
    allBookings = (bookingRows ?? []) as PayrollBooking[];

    for (const msg of [
      loadErrorMessage(segmentsError, 'Tagesaufteilung konnte nicht geladen werden'),
      loadErrorMessage(bookingsError, 'Buchungen konnten nicht geladen werden'),
    ]) {
      if (msg) loadErrors.push(msg);
    }
  }

  const segmentsByEntry = new Map<
    string,
    {
      site_id: string | null;
      travel_minutes: number;
      start_time: string | null;
      end_time: string | null;
      block_type: string;
    }[]
  >();
  for (const seg of allSegments) {
    const list = segmentsByEntry.get(seg.time_entry_id) ?? [];
    list.push({
      site_id: seg.site_id,
      travel_minutes: seg.travel_minutes,
      start_time: seg.start_time,
      end_time: seg.end_time,
      block_type: seg.block_type ?? 'site_work',
    });
    segmentsByEntry.set(seg.time_entry_id, list);
  }

  const bookingsByEntry = new Map<string, PayrollBooking[]>();
  for (const b of allBookings) {
    if (!b.time_entry_id) continue;
    const list = bookingsByEntry.get(b.time_entry_id) ?? [];
    list.push(b);
    bookingsByEntry.set(b.time_entry_id, list);
  }

  const codeLabels = Object.fromEntries((bookingCodes ?? []).map((c) => [c.code, c.label]));

  const approvedMinutes = (entries ?? [])
    .filter((e) => e.approval_status === 'approved')
    .reduce((sum, e) => sum + (e.work_minutes ?? 0), 0);
  const formsDisabled = sites.length === 0;

  const approvedYearMinutes = (approvedYearEntries ?? []).reduce(
    (sum, row) => sum + (row.work_minutes ?? 0),
    0,
  );
  const yearBalance = buildYearTimeBalance(
    year,
    annualMonths,
    approvedYearMinutes,
    today,
  );
  const annualSummary = calculateAnnualWorkingHours(year, annualMonths);
  const monthlySoll = monthlySollStatsForYear(year, annualMonths);

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Meine Zeiten</h1>
          <p>
            Genehmigte Stunden im Monat: {formatMinutes(approvedMinutes)} Std.
            {' '}Buchungsvorschau — finale Lohnbuchungen entstehen nach Freigabe durch das Büro.
          </p>
        </div>
        <div className="page-heading-actions">
          {canApprove && (
            <Link href="/app/zeiten/freigabe" className="text-button">
              Zeiten zur Freigabe →
            </Link>
          )}
          <Link href="/app/zeiten/buchungen" className="text-button">
            Buchungsübersicht →
          </Link>
        </div>
      </div>

      {loadErrors.length > 0 ? (
        <div className="callout callout-warning" role="alert" style={{ marginBottom: 16 }}>
          <strong>Einige Daten konnten nicht geladen werden</strong>
          <ul style={{ margin: '8px 0 0', paddingLeft: 20 }}>
            {loadErrors.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <YearTimeBalancePanel
        balance={yearBalance}
        throughDateIso={today}
        annualSummary={annualSummary}
        monthlySoll={monthlySoll}
      />

      {(rejectedEntries ?? []).length > 0 ? (
        <div className="callout callout-danger" role="alert" style={{ marginBottom: 16 }}>
          <strong>
            {(rejectedEntries ?? []).length === 1
              ? '1 Zeiteintrag wurde abgelehnt'
              : `${(rejectedEntries ?? []).length} Zeiteinträge wurden abgelehnt`}
          </strong>
          <p className="muted" style={{ margin: '8px 0' }}>
            Bitte unten unter „Zu korrigieren“ anpassen und erneut einreichen.
          </p>
          <Link href="#korrektur" className="text-button">
            Zur Korrektur
          </Link>
        </div>
      ) : null}

      {(rejectedEntries ?? []).length > 0 && (
        <section className="panel form-panel" id="korrektur" style={{ marginBottom: 16 }}>
          <h2>Zu korrigieren</h2>
          {canApprove ? (
            <p className="muted">
              Folgende Zeiteinträge wurden abgelehnt. Bitte korrigieren und erneut einreichen.
            </p>
          ) : (
            <p className="muted">
              Folgende Zeiteinträge wurden abgelehnt. Zeiten können nur über die Live-Zeiterfassung
              erfasst werden — bitte die Verwaltung um Korrektur bitten.
            </p>
          )}
          {(rejectedEntries ?? []).map((entry) => (
            <article key={entry.id} className="time-correction-card">
              <div className="callout callout-danger" style={{ marginBottom: 16 }}>
                <strong>Abgelehnt am {entry.work_date}</strong>
                <p>{entry.rejection_reason}</p>
              </div>
              {canApprove ? (
              <TimeEntrySaveForm
                action={resubmitTimeEntryAction}
                hiddenFields={<input type="hidden" name="id" value={entry.id} />}
                sites={sites}
                entry={entry}
                initialBlocks={(segmentsByEntry.get(entry.id) ?? [])
                  .filter((segment) => segment.start_time && segment.end_time)
                  .map((segment) => ({
                    block_type: segment.block_type as import('@/lib/types/database').TimeBlockType,
                    start_time: segment.start_time!.slice(0, 5),
                    end_time: segment.end_time!.slice(0, 5),
                    site_id: segment.site_id,
                    travel_minutes: segment.travel_minutes,
                  }))}
                submitLabel="Erneut einreichen"
                compact
                badWeatherSeasonStart={badWeatherSeasonStart}
                badWeatherSeasonEnd={badWeatherSeasonEnd}
              />
              ) : null}
            </article>
          ))}
        </section>
      )}

      {canApprove ? (
        <section className="panel form-panel">
          <h2>Neuer Zeiteintrag</h2>
          {formsDisabled ? (
            <p className="muted">
              Zeiterfassung ist vorübergehend nicht möglich, weil keine Baustellen geladen werden konnten.
            </p>
          ) : (
            <TimeEntrySaveForm
              action={saveTimeEntryAction}
              sites={sites}
              submitLabel="Speichern"
              minDate={minEditableWorkDate(today)}
              maxDate={today}
              compact
              badWeatherSeasonStart={badWeatherSeasonStart}
              badWeatherSeasonEnd={badWeatherSeasonEnd}
            />
          )}
        </section>
      ) : (
        <section className="panel form-panel">
          <h2>Zeiten erfassen</h2>
          <p className="muted">
            Nutze oben in der Kopfzeile „Zeit erfassen“ und „Feierabend“. Manuelle Zeiteinträge sind für
            Mitarbeiter nicht vorgesehen.
          </p>
        </section>
      )}

      <section className="panel" style={{ marginTop: 16 }}>
        <h2>Tages- und Monatsübersicht</h2>
        <p className="muted">
          {canApprove
            ? 'Zeiten mit Status „In Prüfung“ können Sie noch ändern; genehmigte Einträge nicht mehr. Eingereichte abgeschlossene Tage können nicht gelöscht werden.'
            : 'Deine Zeiten entstehen über die Live-Erfassung in der Kopfzeile. Änderungen und Korrekturen nimmt die Verwaltung vor.'}{' '}
          Offene Tageseinträge ohne Feierabend können innerhalb der letzten drei Tage gelöscht werden.
        </p>
        <div className="data-table-wrap time-overview-table-wrap">
          <table className="data-table time-overview-table">
            <thead>
              <tr>
                <th>Datum</th>
                <th>Baustelle</th>
                <th className="data-table-col--optional">Start</th>
                <th className="data-table-col--optional">Ende</th>
                <th>Arbeitszeit</th>
                <th>Fahrt</th>
                <th>Status</th>
                <th className="data-table-col--optional">Aktion</th>
              </tr>
            </thead>
            <tbody>
              {(entries ?? []).map((entry) => (
                <TimeEntryOverviewRow
                  key={entry.id}
                  entry={entry}
                  sites={sites}
                  today={today}
                  canEditTimes={canApprove}
                  segments={segmentsByEntry.get(entry.id) ?? []}
                  bookings={bookingsByEntry.get(entry.id) ?? []}
                  codeLabels={codeLabels}
                  tenantConfig={tenantConfigSerialized}
                />
              ))}
            </tbody>
          </table>
        </div>
        {(entries ?? []).length === 0 && !entriesError ? (
          <p className="muted">Keine Zeiteinträge in diesem Monat.</p>
        ) : null}
      </section>
    </>
  );
}
