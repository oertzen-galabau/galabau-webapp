import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { canAccess, requireTenantMember } from '@/lib/auth/session';
import {
  aggregatePayrollBookingsForMonth,
  formatBookingQuantity,
  type AggregatedMonthBookingRow,
  type PayrollBookingDbRow,
} from '@/lib/payroll/aggregate-month-bookings';

function groupByUser(rows: AggregatedMonthBookingRow[]) {
  const groups = new Map<string, AggregatedMonthBookingRow[]>();
  for (const row of rows) {
    const list = groups.get(row.user_id) ?? [];
    list.push(row);
    groups.set(row.user_id, list);
  }
  return [...groups.entries()].sort((a, b) => {
    const rowA = a[1][0];
    const rowB = b[1][0];
    const nameA = `${rowA.last_name}${rowA.first_name}`;
    const nameB = `${rowB.last_name}${rowB.first_name}`;
    return nameA.localeCompare(nameB, 'de');
  });
}

function bookingsPdfHref(month: string, userId: string) {
  const params = new URLSearchParams({ month, user_id: userId });
  return `/api/zeiten/bookings/pdf?${params.toString()}`;
}

export default async function BuchungenPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const ctx = await requireTenantMember();
  if (!canAccess(ctx, 'nav.zeiten')) return <p className="muted">Keine Berechtigung.</p>;

  const params = await searchParams;
  const month = params.month ?? new Date().toISOString().slice(0, 7);
  const canViewAll = canAccess(ctx, 'zeiten.view_all');

  const supabase = await createClient();

  let bookingsQuery = supabase
    .from('payroll_bookings')
    .select('user_id, booking_code, unit, quantity, profiles!payroll_bookings_user_id_fkey(first_name, last_name)')
    .eq('tenant_id', ctx.tenant!.id)
    .gte('work_date', `${month}-01`)
    .lte('work_date', `${month}-31`);

  if (!canViewAll) {
    bookingsQuery = bookingsQuery.eq('user_id', ctx.userId);
  }

  const [
    { data: bookings, error: bookingsError },
    { data: codes, error: codesError },
  ] = await Promise.all([
    bookingsQuery,
    supabase
      .from('payroll_booking_codes')
      .select('code, label')
      .eq('tenant_id', ctx.tenant!.id),
  ]);

  const codeLabels = Object.fromEntries((codes ?? []).map((c) => [c.code, c.label]));

  const rows = aggregatePayrollBookingsForMonth(
    (bookings ?? []) as PayrollBookingDbRow[],
    codeLabels,
  );
  const groups = groupByUser(rows);

  const prevMonth = new Date(`${month}-01`);
  prevMonth.setMonth(prevMonth.getMonth() - 1);
  const nextMonth = new Date(`${month}-01`);
  nextMonth.setMonth(nextMonth.getMonth() + 1);
  const prevStr = prevMonth.toISOString().slice(0, 7);
  const nextStr = nextMonth.toISOString().slice(0, 7);

  const selfPdfHref = bookingsPdfHref(month, ctx.userId);

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Buchungsübersicht</h1>
          <p>Monat: {month}</p>
        </div>
        <div className="inline-actions">
          {!canViewAll ? (
            <a href={selfPdfHref} className="secondary-button" download>
              PDF
            </a>
          ) : null}
          <Link href="/app/zeiten" className="text-button">← Zeiten</Link>
        </div>
      </div>

      <div className="inline-actions" style={{ marginBottom: 16 }}>
        <Link href={`/app/zeiten/buchungen?month=${prevStr}`} className="text-button">
          ← {prevStr}
        </Link>
        <Link href={`/app/zeiten/buchungen?month=${nextStr}`} className="text-button">
          {nextStr} →
        </Link>
      </div>

      {bookingsError ? (
        <p className="callout callout-warning" role="alert">
          Buchungen konnten nicht geladen werden: {bookingsError.message}
        </p>
      ) : null}
      {codesError ? (
        <p className="callout callout-warning" role="alert">
          Buchungscodes konnten nicht geladen werden: {codesError.message}
        </p>
      ) : null}

      {groups.length === 0 && !bookingsError ? (
        <section className="panel">
          <p className="muted">Keine Buchungen für diesen Monat.</p>
        </section>
      ) : null}

      {groups.map(([userId, userRows]) => {
        const head = userRows[0];
        const name = `${head.first_name} ${head.last_name}`.trim();
        return (
          <section key={userId} className="panel" style={{ marginBottom: 16 }}>
            <div className="panel-heading-row" style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
              <h2 style={{ margin: 0 }}>{canViewAll ? name : 'Meine Buchungen'}</h2>
              {canViewAll ? (
                <a href={bookingsPdfHref(month, userId)} className="secondary-button" download>
                  PDF
                </a>
              ) : null}
            </div>
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Bezeichnung</th>
                    <th>Summe</th>
                  </tr>
                </thead>
                <tbody>
                  {userRows.map((row) => (
                    <tr key={`${row.user_id}-${row.booking_code}-${row.unit}`}>
                      <td>{row.booking_code}</td>
                      <td>{row.label}</td>
                      <td>{formatBookingQuantity(row.total, row.unit)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </>
  );
}