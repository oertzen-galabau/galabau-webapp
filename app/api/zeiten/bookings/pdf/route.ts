import { NextResponse } from 'next/server';
import { canAccess, getActionContext } from '@/lib/auth/session';
import {
  aggregatePayrollBookingsForMonth,
  bookingRowsForUser,
  bookingsPdfFilename,
  type PayrollBookingDbRow,
} from '@/lib/payroll/aggregate-month-bookings';
import { buildBookingsMonthPdf } from '@/lib/payroll/bookings-pdf';
import { createClient } from '@/lib/supabase/server';

const MONTH_RE = /^\d{4}-\d{2}$/;

export async function GET(request: Request) {
  let ctx;
  try {
    ctx = await getActionContext();
  } catch {
    return NextResponse.json({ error: 'Nicht angemeldet' }, { status: 401 });
  }
  if (!canAccess(ctx, 'nav.zeiten')) {
    return NextResponse.json({ error: 'Keine Berechtigung' }, { status: 403 });
  }

  const url = new URL(request.url);
  const month = url.searchParams.get('month') ?? new Date().toISOString().slice(0, 7);
  const userId = url.searchParams.get('user_id');
  const dispositionParam = url.searchParams.get('disposition');
  const disposition = dispositionParam === 'inline' ? 'inline' : 'attachment';

  if (!MONTH_RE.test(month)) {
    return NextResponse.json({ error: 'Ungültiger Monat' }, { status: 400 });
  }
  if (!userId) {
    return NextResponse.json({ error: 'user_id fehlt' }, { status: 400 });
  }

  const canViewAll = canAccess(ctx, 'zeiten.view_all');
  if (!canViewAll && userId !== ctx.userId) {
    return NextResponse.json({ error: 'Keine Berechtigung' }, { status: 403 });
  }

  const supabase = await createClient();

  const [
    { data: bookings, error: bookingsError },
    { data: codes, error: codesError },
    { data: tenant },
    { data: profile },
  ] = await Promise.all([
    supabase
      .from('payroll_bookings')
      .select('user_id, booking_code, unit, quantity, profiles!payroll_bookings_user_id_fkey(first_name, last_name)')
      .eq('tenant_id', ctx.tenantId)
      .eq('user_id', userId)
      .gte('work_date', `${month}-01`)
      .lte('work_date', `${month}-31`),
    supabase.from('payroll_booking_codes').select('code, label').eq('tenant_id', ctx.tenantId),
    supabase.from('tenants').select('name, logo_url').eq('id', ctx.tenantId).single(),
    supabase.from('profiles').select('first_name, last_name').eq('id', userId).eq('tenant_id', ctx.tenantId).maybeSingle(),
  ]);

  if (bookingsError) {
    return NextResponse.json({ error: bookingsError.message }, { status: 500 });
  }
  if (codesError) {
    return NextResponse.json({ error: codesError.message }, { status: 500 });
  }

  const codeLabels = Object.fromEntries((codes ?? []).map((c) => [c.code, c.label]));
  const aggregated = aggregatePayrollBookingsForMonth(
    (bookings ?? []) as PayrollBookingDbRow[],
    codeLabels,
  );
  const rows = bookingRowsForUser(aggregated, userId);
  const employeeName =
    rows.length > 0
      ? `${rows[0].first_name} ${rows[0].last_name}`.trim()
      : `${profile?.first_name ?? ''} ${profile?.last_name ?? ''}`.trim() || 'Mitarbeiter';
  const lastName = rows[0]?.last_name || profile?.last_name || 'mitarbeiter';

  const bytes = await buildBookingsMonthPdf({
    tenantName: tenant?.name ?? 'Buchungen',
    logoUrl: tenant?.logo_url,
    employeeName,
    month,
    rows,
  });

  const filename = bookingsPdfFilename(month, lastName);

  return new NextResponse(Buffer.from(bytes), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `${disposition}; filename="${filename}"`,
    },
  });
}