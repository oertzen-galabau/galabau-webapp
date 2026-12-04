'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { canAccess, getActionContext } from '@/lib/auth/session';
import type { PermissionKey } from '@/lib/auth/permissions';
import {
  loadCodeLabels,
  loadEntrySegments,
  saveEntrySegments,
  syncAutoBookingsForTimeEntry,
} from '@/lib/payroll/booking-service';
import {
  DEFAULT_RULE_CONFIGS,
  getBadWeatherSeasonFromConfig,
  loadTenantPayrollConfig,
  type BadWeatherConfig,
  type PayrollRuleKey,
} from '@/lib/payroll/tenant-rules';
import { formatBadWeatherSeasonLabel, isBadWeatherSeason } from '@/lib/payroll/constants';
import { buildDefaultTimeline, type TimelineBlockInput } from '@/lib/time-tracking/timeline';
import { loadTenantTimeTrackingRules } from '@/lib/time-tracking/break-rules';
import { getPlannedDaySitesForUser } from '@/lib/schedule/planned-day-sites';
import { getAnnualPlannedDayForDate } from '@/lib/time-tracking/annual-day-context';
import { todayWorkDate, toTimeString } from '@/lib/time-tracking/work-day';
import { loadTodayWorkSession } from '@/lib/time-tracking/today-work-session';
import { buildTimelineFromIntervals } from '@/lib/time-tracking/interval-timeline';
import type { TimeEntryInterval } from '@/lib/types/database';

function requirePerm(ctx: Awaited<ReturnType<typeof getActionContext>>, key: PermissionKey) {
  if (!canAccess(ctx, key)) throw new Error('Keine Berechtigung');
}

function revalidatePayrollPaths() {
  revalidatePath('/app/zeiten');
  revalidatePath('/app/zeiten/freigabe');
  revalidatePath('/app/zeiten/buchungen');
  revalidatePath('/app/nachrichten');
}

async function notifyEmployeeBookingChange(
  supabase: Awaited<ReturnType<typeof createClient>>,
  params: {
    tenantId: string;
    senderId: string;
    recipientId: string;
    workDate: string;
    detail: string;
  },
) {
  const { formatTimeEntryBookingMessage, notifyTimeEntryEmployee } = await import(
    '@/lib/time-tracking/office-change-notify'
  );
  await notifyTimeEntryEmployee(supabase, {
    tenantId: params.tenantId,
    senderId: params.senderId,
    recipientId: params.recipientId,
    body: formatTimeEntryBookingMessage(params.workDate, params.detail),
  });
}

export async function getClockOutContext() {
  const ctx = await getActionContext();
  if (!canAccess(ctx, 'zeiten.record')) throw new Error('Keine Berechtigung');

  const supabase = await createClient();
  const workDate = todayWorkDate();

  let plannedSites: Awaited<ReturnType<typeof getPlannedDaySitesForUser>> = [];
  try {
    plannedSites = await getPlannedDaySitesForUser(
      supabase,
      ctx.tenantId,
      ctx.userId,
      workDate,
    );
  } catch (err) {
    console.error('[getClockOutContext] planned sites', err);
  }

  const sites = plannedSites.map((site) => ({
    id: site.siteId,
    name: site.siteName,
    default_travel_minutes: site.defaultTravelMinutes,
  }));

  const [{ data: assignment }, session, tenantConfig, timeRules, annual] = await Promise.all([
    supabase
      .from('daily_assignments')
      .select('site_id, sites(id, name, default_travel_minutes)')
      .eq('user_id', ctx.userId)
      .eq('assignment_date', workDate)
      .maybeSingle(),
    loadTodayWorkSession(supabase, ctx.tenantId, ctx.userId, workDate, { migrateLegacy: true }),
    loadTenantPayrollConfig(supabase, ctx.tenantId),
    loadTenantTimeTrackingRules(supabase, ctx.tenantId),
    getAnnualPlannedDayForDate(supabase, ctx.tenantId, workDate),
  ]);

  const todayEntry = session.entry?.end_time ? null : session.entry;
  const todayIntervals: TimeEntryInterval[] =
    todayEntry && !todayEntry.end_time ? session.intervals : [];

  const badWeatherCfg = tenantConfig.rules.get('bad_weather')?.config as BadWeatherConfig | undefined;
  const { season_start, season_end } = getBadWeatherSeasonFromConfig(badWeatherCfg);

  const assignedSiteRaw = assignment?.sites;
  const assignedSite = (Array.isArray(assignedSiteRaw) ? assignedSiteRaw[0] : assignedSiteRaw) as
    | { id: string; name: string; default_travel_minutes: number }
    | null
    | undefined;

  const siteIds = new Set(sites.map((s) => s.id));
  let assignedSiteId: string | null = null;
  if (sites.length === 1) {
    assignedSiteId = sites[0]!.id;
  } else if (assignedSite?.id && siteIds.has(assignedSite.id)) {
    assignedSiteId = assignedSite.id;
  } else if (todayEntry?.site_id && siteIds.has(todayEntry.site_id)) {
    assignedSiteId = todayEntry.site_id;
  }

  const defaultSiteForTimeline =
    assignedSiteId ?? todayEntry?.site_id ?? sites[0]?.id ?? null;

  const endTime = toTimeString(new Date());
  const defaultTimeline: TimelineBlockInput[] = todayEntry?.start_time
    ? todayIntervals.length > 0
      ? buildTimelineFromIntervals({
          intervals: todayIntervals,
          dayEndTime: endTime,
          defaultSiteId: defaultSiteForTimeline,
        })
      : buildDefaultTimeline({
          startTime: todayEntry.start_time.slice(0, 5),
          endTime,
          breakfastStart: todayEntry.breakfast_start,
          breakfastEnd: todayEntry.breakfast_end,
          lunchStart: todayEntry.lunch_start,
          lunchEnd: todayEntry.lunch_end,
          defaultSiteId: defaultSiteForTimeline,
        })
    : [];

  return {
    sites,
    defaultTimeline,
    intervals: todayIntervals,
    assignedSiteId,
    startTime: todayEntry?.start_time?.slice(0, 5) ?? null,
    endTime,
    timeRules,
    plannedStartTime:
      todayEntry?.planned_start_time?.slice(0, 5) ?? annual.plannedStartTime.slice(0, 5),
    plannedEndTime:
      todayEntry?.planned_end_time?.slice(0, 5) ?? annual.plannedEndTime.slice(0, 5),
    plannedPauses: annual.plannedPauses,
    earlyStartReason: todayEntry?.early_start_reason ?? null,
    lateStartReason: todayEntry?.late_start_reason ?? null,
    isBadWeatherSeason: isBadWeatherSeason(workDate, season_start, season_end),
    badWeatherSeasonLabel: formatBadWeatherSeasonLabel(season_start, season_end),
  };
}

export async function markBadWeatherDay(formData: FormData) {
  const ctx = await getActionContext();
  requirePerm(ctx, 'zeiten.bad_weather.mark');

  const workDate = formData.get('work_date') as string;
  const siteId = (formData.get('site_id') as string) || null;
  const notes = (formData.get('notes') as string)?.trim() || null;
  if (!workDate) throw new Error('Datum fehlt.');

  const supabase = await createClient();
  const { error } = await supabase.from('bad_weather_days').upsert(
    {
      tenant_id: ctx.tenantId,
      work_date: workDate,
      site_id: siteId,
      marked_by: ctx.userId,
      notes,
    },
    { onConflict: 'tenant_id,work_date' },
  );
  if (error) throw new Error(error.message);
  revalidatePayrollPaths();
}

export async function unmarkBadWeatherDay(formData: FormData) {
  const ctx = await getActionContext();
  requirePerm(ctx, 'zeiten.bad_weather.mark');

  const workDate = formData.get('work_date') as string;
  if (!workDate) throw new Error('Datum fehlt.');

  const supabase = await createClient();
  const { error } = await supabase
    .from('bad_weather_days')
    .delete()
    .eq('tenant_id', ctx.tenantId)
    .eq('work_date', workDate);
  if (error) throw new Error(error.message);
  revalidatePayrollPaths();
}

export async function saveManualBooking(formData: FormData) {
  const ctx = await getActionContext();
  requirePerm(ctx, 'zeiten.bookings.edit');

  const bookingId = formData.get('id') as string | null;
  const timeEntryId = (formData.get('time_entry_id') as string) || null;
  const userId = formData.get('user_id') as string;
  const workDate = formData.get('work_date') as string;
  const bookingCode = formData.get('booking_code') as string;
  const quantity = Number(formData.get('quantity'));
  const unit = formData.get('unit') as 'hours' | 'eur';
  const notes = (formData.get('notes') as string)?.trim() || null;

  if (!userId || !workDate || !bookingCode || !unit || Number.isNaN(quantity)) {
    throw new Error('Pflichtfelder fehlen.');
  }

  const supabase = await createClient();
  const now = new Date().toISOString();
  const row = {
    tenant_id: ctx.tenantId,
    user_id: userId,
    booking_code: bookingCode,
    quantity,
    unit,
    source: 'manual' as const,
    time_entry_id: timeEntryId,
    work_date: workDate,
    notes,
    updated_at: now,
  };

  const unitLabel = unit === 'eur' ? '€' : 'Std.';
  if (bookingId) {
    const { error } = await supabase
      .from('payroll_bookings')
      .update(row)
      .eq('id', bookingId)
      .eq('tenant_id', ctx.tenantId)
      .eq('is_locked', false);
    if (error) throw new Error(error.message);
    await notifyEmployeeBookingChange(supabase, {
      tenantId: ctx.tenantId,
      senderId: ctx.userId,
      recipientId: userId,
      workDate,
      detail: `Buchung ${bookingCode} auf ${quantity.toFixed(2)} ${unitLabel} angepasst.`,
    });
  } else {
    const { error } = await supabase.from('payroll_bookings').insert(row);
    if (error) throw new Error(error.message);
    await notifyEmployeeBookingChange(supabase, {
      tenantId: ctx.tenantId,
      senderId: ctx.userId,
      recipientId: userId,
      workDate,
      detail: `Buchung ${bookingCode} (${quantity.toFixed(2)} ${unitLabel}) hinzugefügt.`,
    });
  }

  revalidatePayrollPaths();
}

export async function deleteManualBooking(formData: FormData) {
  const ctx = await getActionContext();
  requirePerm(ctx, 'zeiten.bookings.edit');

  const bookingId = formData.get('id') as string;
  if (!bookingId) throw new Error('Buchung nicht gefunden.');

  const supabase = await createClient();
  const { data: booking, error: fetchError } = await supabase
    .from('payroll_bookings')
    .select('user_id, work_date, booking_code, quantity, unit')
    .eq('id', bookingId)
    .eq('tenant_id', ctx.tenantId)
    .eq('source', 'manual')
    .eq('is_locked', false)
    .maybeSingle();
  if (fetchError) throw new Error(fetchError.message);
  if (!booking) throw new Error('Buchung nicht gefunden.');

  const { error } = await supabase
    .from('payroll_bookings')
    .delete()
    .eq('id', bookingId)
    .eq('tenant_id', ctx.tenantId)
    .eq('source', 'manual')
    .eq('is_locked', false);
  if (error) throw new Error(error.message);

  const unitLabel = booking.unit === 'eur' ? '€' : 'Std.';
  await notifyEmployeeBookingChange(supabase, {
    tenantId: ctx.tenantId,
    senderId: ctx.userId,
    recipientId: booking.user_id,
    workDate: booking.work_date,
    detail: `Manuelle Buchung ${booking.booking_code} (${Number(booking.quantity).toFixed(2)} ${unitLabel}) entfernt.`,
  });

  revalidatePayrollPaths();
}

export async function regenerateBookingsForEntry(formData: FormData) {
  const ctx = await getActionContext();
  requirePerm(ctx, 'zeiten.bookings.edit');

  const entryId = formData.get('time_entry_id') as string;
  if (!entryId) throw new Error('Eintrag nicht gefunden.');

  const supabase = await createClient();
  const { data: entry, error } = await supabase
    .from('time_entries')
    .select('*')
    .eq('id', entryId)
    .eq('tenant_id', ctx.tenantId)
    .single();
  if (error || !entry) throw new Error(error?.message ?? 'Eintrag nicht gefunden.');

  const segments = await loadEntrySegments(supabase, entryId);

  await syncAutoBookingsForTimeEntry(
    supabase,
    ctx.tenantId,
    entry.user_id,
    entryId,
    entry.work_date,
    entry,
    segments,
  );

  await notifyEmployeeBookingChange(supabase, {
    tenantId: ctx.tenantId,
    senderId: ctx.userId,
    recipientId: entry.user_id,
    workDate: entry.work_date,
    detail: 'Lohnbuchungen wurden neu berechnet.',
  });

  revalidatePayrollPaths();
}

export async function saveBookingCode(formData: FormData) {
  const ctx = await getActionContext();
  requirePerm(ctx, 'settings.payroll_rules');

  const codeId = formData.get('id') as string | null;
  const code = (formData.get('code') as string)?.trim();
  const label = (formData.get('label') as string)?.trim();
  const unit = formData.get('unit') as 'hours' | 'eur';
  const isTaxFree = formData.get('is_tax_free') === 'on';

  if (!code || !label || !unit) throw new Error('Code, Bezeichnung und Einheit sind Pflicht.');

  const supabase = await createClient();
  const row = {
    tenant_id: ctx.tenantId,
    code,
    label,
    unit,
    is_tax_free: isTaxFree,
    is_active: true,
    is_system: false,
  };

  if (codeId) {
    const { error } = await supabase
      .from('payroll_booking_codes')
      .update(row)
      .eq('id', codeId)
      .eq('tenant_id', ctx.tenantId)
      .eq('is_system', false);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await supabase.from('payroll_booking_codes').insert(row);
    if (error) throw new Error(error.message);
  }

  revalidatePath('/app/einstellungen');
}

export async function deactivateBookingCode(formData: FormData) {
  const ctx = await getActionContext();
  requirePerm(ctx, 'settings.payroll_rules');

  const codeId = formData.get('id') as string;
  if (!codeId) throw new Error('Code nicht gefunden.');

  const supabase = await createClient();
  const { error } = await supabase
    .from('payroll_booking_codes')
    .update({ is_active: false })
    .eq('id', codeId)
    .eq('tenant_id', ctx.tenantId)
    .eq('is_system', false);
  if (error) throw new Error(error.message);
  revalidatePath('/app/einstellungen');
}

export async function saveTenantRule(formData: FormData) {
  const ctx = await getActionContext();
  requirePerm(ctx, 'settings.payroll_rules');

  const ruleKey = formData.get('rule_key') as string;
  const enabled = formData.get('enabled') === 'on';
  if (!ruleKey) throw new Error('Regel fehlt.');

  const config: Record<string, unknown> = {};
  for (const [key, value] of formData.entries()) {
    if (key.startsWith('cfg_') && typeof value === 'string' && value.trim()) {
      const cfgKey = key.slice(4);
      const num = Number(value);
      config[cfgKey] = Number.isNaN(num) ? value.trim() : num;
    }
  }

  const supabase = await createClient();
  const { error } = await supabase.from('payroll_tenant_rules').upsert(
    {
      tenant_id: ctx.tenantId,
      rule_key: ruleKey,
      enabled,
      config,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'tenant_id,rule_key' },
  );
  if (error) throw new Error(error.message);
  revalidatePath('/app/einstellungen');
  revalidatePath('/app/zeiten');
  revalidatePath('/app/urlaub');
}

export async function deactivateTenantRule(formData: FormData) {
  const ctx = await getActionContext();
  requirePerm(ctx, 'settings.payroll_rules');

  const ruleKey = formData.get('rule_key') as PayrollRuleKey;
  if (!ruleKey) throw new Error('Regel fehlt.');

  const supabase = await createClient();
  const { data: existing } = await supabase
    .from('payroll_tenant_rules')
    .select('config')
    .eq('tenant_id', ctx.tenantId)
    .eq('rule_key', ruleKey)
    .maybeSingle();

  const { error } = await supabase.from('payroll_tenant_rules').upsert(
    {
      tenant_id: ctx.tenantId,
      rule_key: ruleKey,
      enabled: false,
      config: existing?.config ?? DEFAULT_RULE_CONFIGS[ruleKey],
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'tenant_id,rule_key' },
  );
  if (error) throw new Error(error.message);
  revalidatePath('/app/einstellungen');
  revalidatePath('/app/zeiten');
  revalidatePath('/app/urlaub');
}

export { saveEntrySegments, loadCodeLabels };
