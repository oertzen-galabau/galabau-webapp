import { NextResponse } from 'next/server';
import { canAccess, getActionContext } from '@/lib/auth/session';
import { BOOKING_CODES } from '@/lib/payroll/constants';
import { loadTenantPayrollConfig, type BadWeatherConfig } from '@/lib/payroll/tenant-rules';
import { loadScheduleDayData, loadSchedulePlanData } from '@/lib/schedule/load-plan-data';
import { buildScheduleDayPdf, buildScheduleWeekPdf, loadTenantLogoBytes } from '@/lib/schedule/pdf';
import { mondayOfWeek } from '@/lib/schedule/week';
import { createClient } from '@/lib/supabase/server';

export async function GET(request: Request) {
  let ctx;
  try {
    ctx = await getActionContext();
  } catch {
    return NextResponse.json({ error: 'Nicht angemeldet' }, { status: 401 });
  }
  if (!canAccess(ctx, 'schedule.view')) {
    return NextResponse.json({ error: 'Keine Berechtigung' }, { status: 403 });
  }

  const url = new URL(request.url);
  const mode = url.searchParams.get('mode') ?? 'day';
  const date = url.searchParams.get('date');
  const weekStartParam = url.searchParams.get('week_start');
  const dispositionParam = url.searchParams.get('disposition');
  const disposition = dispositionParam === 'inline' ? 'inline' : 'attachment';

  const supabase = await createClient();
  const [{ data: tenant }, payrollConfig] = await Promise.all([
    supabase.from('tenants').select('name, logo_url').eq('id', ctx.tenantId).single(),
    loadTenantPayrollConfig(supabase, ctx.tenantId),
  ]);
  const tenantName = tenant?.name ?? 'Einsatzplan';
  const logo = await loadTenantLogoBytes(tenant?.logo_url);
  const badWeatherCfg = payrollConfig.rules.get('bad_weather')?.config as BadWeatherConfig | undefined;
  const badWeatherBookingCode = badWeatherCfg?.code?.trim() || BOOKING_CODES.BAD_WEATHER;

  let bytes: Uint8Array;
  let filename: string;

  if (mode === 'week') {
    const weekStart = mondayOfWeek(weekStartParam ?? date ?? new Date().toISOString().slice(0, 10));
    const plan = await loadSchedulePlanData(supabase, ctx.tenantId, weekStart);
    if (!canAccess(ctx, 'schedule.manage') && !plan.published) {
      return NextResponse.json({ error: 'Woche noch nicht vollständig veröffentlicht' }, { status: 403 });
    }
    bytes = await buildScheduleWeekPdf({
      tenantName,
      weekStart: plan.weekStart,
      weekDays: plan.weekDays,
      entries: plan.entries,
      logo,
      badWeatherBookingCode,
      plannedPausesByDay: plan.plannedPausesByDay,
    });
    filename = `wochenplan-${plan.weekStart}.pdf`;
  } else {
    const day = date ?? new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(new Date());
    const weekStart = mondayOfWeek(day);
    const plan = await loadSchedulePlanData(supabase, ctx.tenantId, weekStart);
    const dayPublished = plan.publishedByDay[day] ?? false;
    if (!canAccess(ctx, 'schedule.manage') && !dayPublished) {
      return NextResponse.json({ error: 'Tag noch nicht veröffentlicht' }, { status: 403 });
    }
    const dayData = await loadScheduleDayData(supabase, ctx.tenantId, day);
    const employeeNames: Record<string, string> = {};
    for (const e of plan.employees) {
      employeeNames[e.id] = `${e.first_name} ${e.last_name}`.trim();
    }
    bytes = await buildScheduleDayPdf({
      tenantName,
      day,
      entries: dayData.entries,
      draft: canAccess(ctx, 'schedule.manage') && !dayPublished,
      absentees: plan.leaveDays,
      employeeNames,
      logo,
      badWeatherBookingCode,
      plannedPauses: plan.plannedPausesByDay[day],
    });
    filename = `einsatzplan-${day}.pdf`;
  }

  return new NextResponse(Buffer.from(bytes), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `${disposition}; filename="${filename}"`,
    },
  });
}
