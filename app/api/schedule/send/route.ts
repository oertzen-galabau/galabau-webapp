import { NextResponse } from 'next/server';
import { canAccess, getActionContext } from '@/lib/auth/session';
import { BOOKING_CODES } from '@/lib/payroll/constants';
import { loadTenantPayrollConfig, type BadWeatherConfig } from '@/lib/payroll/tenant-rules';
import { loadScheduleDayData, loadSchedulePlanData } from '@/lib/schedule/load-plan-data';
import { buildScheduleDayPdf, buildScheduleWeekPdf, loadTenantLogoBytes } from '@/lib/schedule/pdf';
import { formatGermanWeekdayDate, mondayOfWeek } from '@/lib/schedule/week';
import {
  getTenantDefaultMailRecipient,
  loadTenantSmtpPublicSettings,
  sendTenantMail,
  sendTenantMailFailureText,
} from '@/lib/email/tenant-smtp';
import { createClient } from '@/lib/supabase/server';

export async function POST(request: Request) {
  const body = await request.json();
  const { mode, date, week_start: weekStartParam, to, extraEmails } = body as {
    mode?: 'day' | 'week';
    date?: string;
    week_start?: string;
    to?: string;
    extraEmails?: string[];
  };

  let ctx;
  try {
    ctx = await getActionContext();
  } catch {
    return NextResponse.json({ error: 'Nicht angemeldet' }, { status: 401 });
  }
  if (!canAccess(ctx, 'schedule.share')) {
    return NextResponse.json({ error: 'Keine Berechtigung' }, { status: 403 });
  }

  const supabase = await createClient();
  const [{ data: tenant }, payrollConfig] = await Promise.all([
    supabase.from('tenants').select('name, logo_url').eq('id', ctx.tenantId).single(),
    loadTenantPayrollConfig(supabase, ctx.tenantId),
  ]);
  const tenantName = tenant?.name ?? 'Einsatzplan';
  const logo = await loadTenantLogoBytes(tenant?.logo_url);
  const badWeatherCfg = payrollConfig.rules.get('bad_weather')?.config as BadWeatherConfig | undefined;
  const badWeatherBookingCode = badWeatherCfg?.code?.trim() || BOOKING_CODES.BAD_WEATHER;

  const resolvedMode = mode ?? 'day';
  let bytes: Uint8Array;
  let subject: string;
  let filename: string;
  let textBody: string;

  if (resolvedMode === 'week') {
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
    subject = `Wochenplan ${weekStart} – ${tenantName}`;
    filename = `wochenplan-${weekStart}.pdf`;
    textBody = `Anbei der Wochenplan ab ${weekStart} für ${tenantName}.`;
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
      draft: false,
      absentees: plan.leaveDays,
      employeeNames,
      logo,
      badWeatherBookingCode,
      plannedPauses: plan.plannedPausesByDay[day],
    });
    subject = `Tageseinsatzplan ${formatGermanWeekdayDate(day)} – ${tenantName}`;
    filename = `einsatzplan-${day}.pdf`;
    textBody = `Anbei der Tageseinsatzplan für ${formatGermanWeekdayDate(day)} (${tenantName}).`;
  }

  const recipients = new Set<string>();
  if (to?.trim()) recipients.add(to.trim());
  for (const e of extraEmails ?? []) {
    if (e?.trim()) recipients.add(e.trim());
  }
  if (!recipients.size) {
    const smtpPublic = await loadTenantSmtpPublicSettings(ctx.tenantId);
    const fallback = getTenantDefaultMailRecipient(smtpPublic);
    if (fallback) recipients.add(fallback);
  }
  if (!recipients.size) {
    return NextResponse.json({ error: 'Bitte mindestens eine Empfänger-Adresse angeben.' }, { status: 400 });
  }

  const results = await Promise.all(
    [...recipients].map((recipient) =>
      sendTenantMail(ctx.tenantId, {
        to: recipient,
        subject,
        text: textBody,
        attachments: [{ filename, content: Buffer.from(bytes), contentType: 'application/pdf' }],
      }),
    ),
  );

  const failed = results.find((r) => !r.ok);
  if (failed) {
    const status = failed.reason === 'not_configured' ? 503 : 500;
    return NextResponse.json({ error: sendTenantMailFailureText(failed) }, { status });
  }

  return NextResponse.json({ ok: true, sent: recipients.size });
}
