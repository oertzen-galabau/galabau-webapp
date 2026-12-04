'use server';

import { revalidatePath } from 'next/cache';
import type { PermissionKey } from '@/lib/auth/permissions';
import { canAccess, getActionContext } from '@/lib/auth/session';
import { upsertScheduleEntryCopy } from '@/lib/schedule/copy-entry';
import { loadSchedulePlanData } from '@/lib/schedule/load-plan-data';
import {
  effectiveForemanUserId,
  loadScheduleEntriesForPlanDate,
  validatePublishPlanDate,
} from '@/lib/schedule/foreman-daily-report';
import { syncDailyAssignmentsFromSchedule } from '@/lib/schedule/sync-assignments';
import { assertEquipmentAvailableOnDays } from '@/lib/schedule/equipment-day-exclusive';
import {
  assertNewScheduleMembersAllowed,
  assertScheduleMemberUpdatesAllowed,
} from '@/lib/schedule/member-selection-server';
import {
  assignedMemberUserIds,
  memberFlagsFromFormData,
  memberUserIds,
  type ScheduleMemberFlags,
} from '@/lib/schedule/member-flags';
import { loadAnnualWorkingHoursMonths } from '@/lib/annual-working-hours/load';
import { DEFAULT_MONTH_WORKING_HOURS } from '@/lib/annual-working-hours/defaults';
import {
  plannedWorkTimesForDay,
  plannedWorkTimesForDayFromYear,
} from '@/lib/annual-working-hours/planned-pauses';
import { assertScheduleCopySourceDayAllowed } from '@/lib/schedule/copy-day-source';
import { addDays, mondayOfWeek } from '@/lib/schedule/week';
import { todayWorkDate } from '@/lib/time-tracking/work-day';
import { createClient } from '@/lib/supabase/server';

export type SchedulePublishResult = { ok: true } | { ok: false; error: string };

function requirePerm(ctx: Awaited<ReturnType<typeof getActionContext>>, key: PermissionKey) {
  if (!canAccess(ctx, key)) throw new Error('Keine Berechtigung');
}

const SCHEDULE_PATH = '/app/einsatzplanung';

async function unpublishDayIfNeeded(
  supabase: Awaited<ReturnType<typeof createClient>>,
  tenantId: string,
  planDate: string,
) {
  await supabase
    .from('schedule_day_publications')
    .delete()
    .eq('tenant_id', tenantId)
    .eq('plan_date', planDate);
}

async function assertSiteInTenant(
  supabase: Awaited<ReturnType<typeof createClient>>,
  tenantId: string,
  siteId: string,
) {
  const { data } = await supabase.from('sites').select('id').eq('id', siteId).eq('tenant_id', tenantId).maybeSingle();
  if (!data) throw new Error('Baustelle nicht gefunden');
}

async function assertUsersInTenant(
  supabase: Awaited<ReturnType<typeof createClient>>,
  tenantId: string,
  userIds: string[],
) {
  if (!userIds.length) return;
  const { data } = await supabase.from('profiles').select('id').eq('tenant_id', tenantId).in('id', userIds);
  if ((data?.length ?? 0) !== userIds.length) throw new Error('Mitarbeiter nicht gefunden');
}

async function assertEquipmentInTenant(
  supabase: Awaited<ReturnType<typeof createClient>>,
  tenantId: string,
  equipmentIds: string[],
) {
  if (!equipmentIds.length) return;
  const { data } = await supabase
    .from('tenant_equipment')
    .select('id')
    .eq('tenant_id', tenantId)
    .eq('is_active', true)
    .in('id', equipmentIds);
  if ((data?.length ?? 0) !== equipmentIds.length) throw new Error('Fahrzeug/Gerät nicht gefunden');
}

async function replaceScheduleEntryEquipment(
  supabase: Awaited<ReturnType<typeof createClient>>,
  tenantId: string,
  entryId: string,
  planDate: string,
  equipmentIds: string[],
) {
  await assertEquipmentInTenant(supabase, tenantId, equipmentIds);
  await assertEquipmentAvailableOnDays(supabase, tenantId, equipmentIds, [planDate], entryId);
  await supabase.from('schedule_entry_equipment').delete().eq('schedule_entry_id', entryId);
  if (!equipmentIds.length) return;
  const { error } = await supabase.from('schedule_entry_equipment').insert(
    equipmentIds.map((equipmentId) => ({
      tenant_id: tenantId,
      schedule_entry_id: entryId,
      equipment_id: equipmentId,
    })),
  );
  if (error) throw new Error(error.message);
}

async function replaceScheduleEntryMembers(
  supabase: Awaited<ReturnType<typeof createClient>>,
  tenantId: string,
  entryId: string,
  members: ScheduleMemberFlags[],
) {
  await supabase.from('schedule_entry_members').delete().eq('schedule_entry_id', entryId);
  if (!members.length) return;
  const { error } = await supabase.from('schedule_entry_members').insert(
    members.map((m) => ({
      tenant_id: tenantId,
      schedule_entry_id: entryId,
      user_id: m.user_id,
      assigned: m.assigned,
      bad_weather: m.bad_weather,
    })),
  );
  if (error) throw new Error(error.message);
}

/** Dieselbe Baustelle darf an einem Tag nur einmal eingeplant sein. */
async function assertSiteNotPlannedOnDay(
  supabase: Awaited<ReturnType<typeof createClient>>,
  tenantId: string,
  siteId: string,
  planDate: string,
  excludeEntryId?: string,
) {
  let query = supabase
    .from('schedule_entries')
    .select('id')
    .eq('tenant_id', tenantId)
    .eq('site_id', siteId)
    .eq('start_date', planDate)
    .eq('end_date', planDate)
    .limit(1);
  if (excludeEntryId) query = query.neq('id', excludeEntryId);
  const { data } = await query;
  if (data?.length) {
    throw new Error('Diese Baustelle ist an diesem Tag bereits eingeplant. Bitte die vorhandene Karte bearbeiten oder verschieben.');
  }
}

function readTime(value: FormDataEntryValue | null, fallback: string): string {
  const raw = String(value ?? '').trim();
  if (!raw) return fallback;
  return raw.length === 5 ? `${raw}:00` : raw;
}

async function defaultWorkTimesForPlanDate(
  supabase: Awaited<ReturnType<typeof createClient>>,
  tenantId: string,
  planDate: string,
): Promise<{ start: string; end: string }> {
  const year = Number(planDate.slice(0, 4));
  const months = Number.isFinite(year)
    ? await loadAnnualWorkingHoursMonths(supabase, tenantId, year)
    : null;
  const times =
    (months ? plannedWorkTimesForDayFromYear(planDate, months) : null) ??
    plannedWorkTimesForDay(planDate, DEFAULT_MONTH_WORKING_HOURS);
  return {
    start: `${times.start}:00`,
    end: `${times.end}:00`,
  };
}

async function insertEntryFromForm(
  supabase: Awaited<ReturnType<typeof createClient>>,
  ctx: Awaited<ReturnType<typeof getActionContext>>,
  formData: FormData,
  planDate: string,
) {
  const siteId = String(formData.get('site_id') ?? '');
  await assertSiteNotPlannedOnDay(supabase, ctx.tenantId, siteId, planDate);

  const foremanId = (formData.get('foreman_user_id') as string) || null;
  const memberFlags = memberFlagsFromFormData(formData);
  const assignedIds = assignedMemberUserIds(memberFlags);
  if (foremanId && !assignedIds.includes(foremanId)) {
    throw new Error('Vorarbeiter muss eingeplant sein');
  }
  const scheduleUserIds = [...new Set([...memberUserIds(memberFlags), ...(foremanId ? [foremanId] : [])])];
  if (scheduleUserIds.length) await assertUsersInTenant(supabase, ctx.tenantId, scheduleUserIds);

  const workDefaults = await defaultWorkTimesForPlanDate(supabase, ctx.tenantId, planDate);
  const entryStart = readTime(formData.get('start_time'), workDefaults.start);
  const entryEnd = readTime(formData.get('end_time'), workDefaults.end);
  await assertNewScheduleMembersAllowed(supabase, ctx.tenantId, scheduleUserIds, [planDate], {
    start: entryStart,
    end: entryEnd,
  });

  await unpublishDayIfNeeded(supabase, ctx.tenantId, planDate);

  const { data: maxSortRow } = await supabase
    .from('schedule_entries')
    .select('sort_order')
    .eq('tenant_id', ctx.tenantId)
    .eq('start_date', planDate)
    .eq('end_date', planDate)
    .order('sort_order', { ascending: false })
    .limit(1)
    .maybeSingle();
  const sortOrder = (maxSortRow?.sort_order ?? -10) + 10;

  const { data, error } = await supabase
    .from('schedule_entries')
    .insert({
      tenant_id: ctx.tenantId,
      site_id: siteId,
      start_date: planDate,
      end_date: planDate,
      start_time: entryStart,
      end_time: entryEnd,
      foreman_user_id: foremanId,
      external_workers_text: (formData.get('external_workers_text') as string)?.trim() || null,
      notes: (formData.get('notes') as string)?.trim() || null,
      sort_order: sortOrder,
      created_by: ctx.userId,
    })
    .select('id')
    .single();
  if (error) throw new Error(error.message);

  await replaceScheduleEntryMembers(supabase, ctx.tenantId, data.id, memberFlags);

  const equipmentIds = formData.getAll('equipment_id[]').map(String).filter(Boolean);
  await replaceScheduleEntryEquipment(supabase, ctx.tenantId, data.id, planDate, equipmentIds);

  return data.id;
}

export async function createScheduleEntry(formData: FormData) {
  const ctx = await getActionContext();
  requirePerm(ctx, 'schedule.manage');
  const supabase = await createClient();

  const siteId = String(formData.get('site_id') ?? '');
  const startDate = String(formData.get('start_date') ?? '');
  if (!siteId || !startDate) throw new Error('Baustelle und Datum sind erforderlich');

  await assertSiteInTenant(supabase, ctx.tenantId, siteId);

  const primaryId = await insertEntryFromForm(supabase, ctx, formData, startDate);

  const extraDates = formData
    .getAll('extra_plan_date[]')
    .map(String)
    .filter(Boolean)
    .filter((d) => d !== startDate);

  for (const day of extraDates) {
    await insertEntryFromForm(supabase, ctx, formData, day);
  }

  revalidatePath(SCHEDULE_PATH);
  return { id: primaryId };
}

export async function updateScheduleEntry(formData: FormData) {
  const ctx = await getActionContext();
  requirePerm(ctx, 'schedule.manage');
  const supabase = await createClient();

  const entryId = String(formData.get('entry_id') ?? '');
  if (!entryId) throw new Error('Kein Einsatz ausgewählt');

  const { data: existing } = await supabase
    .from('schedule_entries')
    .select('start_date, tenant_id, foreman_user_id')
    .eq('id', entryId)
    .eq('tenant_id', ctx.tenantId)
    .single();
  if (!existing) throw new Error('Einsatz nicht gefunden');

  const { data: existingMemberRows } = await supabase
    .from('schedule_entry_members')
    .select('user_id')
    .eq('schedule_entry_id', entryId);
  const previousMemberIds = new Set((existingMemberRows ?? []).map((r) => r.user_id));

  const siteId = String(formData.get('site_id') ?? '');
  const planDate = String(formData.get('start_date') ?? existing.start_date);
  await assertSiteInTenant(supabase, ctx.tenantId, siteId);
  await assertSiteNotPlannedOnDay(supabase, ctx.tenantId, siteId, planDate, entryId);

  const foremanId = (formData.get('foreman_user_id') as string) || null;
  const memberFlags = memberFlagsFromFormData(formData);
  const assignedIds = assignedMemberUserIds(memberFlags);
  if (foremanId && !assignedIds.includes(foremanId)) {
    throw new Error('Vorarbeiter muss eingeplant sein');
  }
  const scheduleUserIds = [...new Set([...memberUserIds(memberFlags), ...(foremanId ? [foremanId] : [])])];
  if (scheduleUserIds.length) await assertUsersInTenant(supabase, ctx.tenantId, scheduleUserIds);

  const workDefaults = await defaultWorkTimesForPlanDate(supabase, ctx.tenantId, planDate);
  const entryStart = readTime(formData.get('start_time'), workDefaults.start);
  const entryEnd = readTime(formData.get('end_time'), workDefaults.end);
  await assertScheduleMemberUpdatesAllowed(
    supabase,
    ctx.tenantId,
    memberUserIds(memberFlags),
    foremanId,
    previousMemberIds,
    existing.foreman_user_id,
    [planDate],
    { start: entryStart, end: entryEnd },
  );

  await unpublishDayIfNeeded(supabase, ctx.tenantId, planDate);
  if (existing.start_date !== planDate) {
    await unpublishDayIfNeeded(supabase, ctx.tenantId, existing.start_date);
  }

  const { error } = await supabase
    .from('schedule_entries')
    .update({
      site_id: siteId,
      start_date: planDate,
      end_date: planDate,
      start_time: entryStart,
      end_time: entryEnd,
      foreman_user_id: foremanId,
      external_workers_text: (formData.get('external_workers_text') as string)?.trim() || null,
      notes: (formData.get('notes') as string)?.trim() || null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', entryId)
    .eq('tenant_id', ctx.tenantId);
  if (error) throw new Error(error.message);

  await replaceScheduleEntryMembers(supabase, ctx.tenantId, entryId, memberFlags);

  const equipmentIds = formData.getAll('equipment_id[]').map(String).filter(Boolean);
  await replaceScheduleEntryEquipment(supabase, ctx.tenantId, entryId, planDate, equipmentIds);

  revalidatePath(SCHEDULE_PATH);
}

export async function moveScheduleEntry(formData: FormData) {
  const ctx = await getActionContext();
  requirePerm(ctx, 'schedule.manage');
  const supabase = await createClient();

  const entryId = String(formData.get('entry_id') ?? '');
  const targetDay = String(formData.get('target_day') ?? '');
  if (!entryId || !targetDay) throw new Error('Ungültige Anfrage');

  const { data: entry } = await supabase
    .from('schedule_entries')
    .select('start_date, site_id')
    .eq('id', entryId)
    .eq('tenant_id', ctx.tenantId)
    .single();
  if (!entry) throw new Error('Einsatz nicht gefunden');
  if (entry.start_date === targetDay) return;

  await assertSiteNotPlannedOnDay(supabase, ctx.tenantId, entry.site_id, targetDay, entryId);

  await unpublishDayIfNeeded(supabase, ctx.tenantId, entry.start_date);
  await unpublishDayIfNeeded(supabase, ctx.tenantId, targetDay);

  const { error } = await supabase
    .from('schedule_entries')
    .update({ start_date: targetDay, end_date: targetDay, updated_at: new Date().toISOString() })
    .eq('id', entryId);
  if (error) throw new Error(error.message);

  revalidatePath(SCHEDULE_PATH);
}

/** Verschiebt Start/Ende eines Einsatzes (Dauer bleibt; Tages-Timeline Drag). */
export async function rescheduleScheduleEntryTimes(formData: FormData) {
  const ctx = await getActionContext();
  requirePerm(ctx, 'schedule.manage');
  const supabase = await createClient();

  const entryId = String(formData.get('entry_id') ?? '');
  const startTimeRaw = String(formData.get('start_time') ?? '').trim();
  const endTimeRaw = String(formData.get('end_time') ?? '').trim();
  if (!entryId || !startTimeRaw || !endTimeRaw) throw new Error('Ungültige Anfrage');

  const start_time = readTime(startTimeRaw, startTimeRaw);
  const end_time = readTime(endTimeRaw, endTimeRaw);
  const startMin =
    Number(start_time.slice(0, 2)) * 60 + Number(start_time.slice(3, 5));
  const endMin = Number(end_time.slice(0, 2)) * 60 + Number(end_time.slice(3, 5));
  if (!Number.isFinite(startMin) || !Number.isFinite(endMin) || endMin <= startMin) {
    throw new Error('Ungültige Einsatzzeiten');
  }

  const { data: entry } = await supabase
    .from('schedule_entries')
    .select('start_date')
    .eq('id', entryId)
    .eq('tenant_id', ctx.tenantId)
    .single();
  if (!entry) throw new Error('Einsatz nicht gefunden');

  await unpublishDayIfNeeded(supabase, ctx.tenantId, entry.start_date);

  const { error } = await supabase
    .from('schedule_entries')
    .update({
      start_time,
      end_time,
      updated_at: new Date().toISOString(),
    })
    .eq('id', entryId)
    .eq('tenant_id', ctx.tenantId);
  if (error) throw new Error(error.message);

  revalidatePath(SCHEDULE_PATH);
}

export async function reorderScheduleDayEntries(formData: FormData) {
  const ctx = await getActionContext();
  requirePerm(ctx, 'schedule.manage');
  const supabase = await createClient();

  const planDate = String(formData.get('plan_date') ?? '');
  const orderedIds = formData.getAll('entry_id[]').map(String).filter(Boolean);
  if (!planDate || orderedIds.length === 0) throw new Error('Ungültige Anfrage');

  const { data: rows, error: loadError } = await supabase
    .from('schedule_entries')
    .select('id')
    .eq('tenant_id', ctx.tenantId)
    .eq('start_date', planDate)
    .eq('end_date', planDate);
  if (loadError) throw new Error(loadError.message);

  const dayIds = new Set((rows ?? []).map((r) => r.id));
  if (dayIds.size !== orderedIds.length || orderedIds.some((id) => !dayIds.has(id))) {
    throw new Error('Reihenfolge passt nicht zu den Einsätzen an diesem Tag');
  }

  await unpublishDayIfNeeded(supabase, ctx.tenantId, planDate);

  const updatedAt = new Date().toISOString();
  for (let i = 0; i < orderedIds.length; i += 1) {
    const { error } = await supabase
      .from('schedule_entries')
      .update({ sort_order: i * 10, updated_at: updatedAt })
      .eq('id', orderedIds[i])
      .eq('tenant_id', ctx.tenantId);
    if (error) throw new Error(error.message);
  }

  revalidatePath(SCHEDULE_PATH);
}

export async function deleteScheduleEntry(formData: FormData) {
  const ctx = await getActionContext();
  requirePerm(ctx, 'schedule.manage');
  const supabase = await createClient();
  const entryId = String(formData.get('entry_id') ?? '');
  if (!entryId) throw new Error('Kein Einsatz ausgewählt');

  const { data: entry } = await supabase
    .from('schedule_entries')
    .select('start_date')
    .eq('id', entryId)
    .eq('tenant_id', ctx.tenantId)
    .single();
  if (!entry) throw new Error('Einsatz nicht gefunden');

  await unpublishDayIfNeeded(supabase, ctx.tenantId, entry.start_date);

  const { error } = await supabase.from('schedule_entries').delete().eq('id', entryId);
  if (error) throw new Error(error.message);

  revalidatePath(SCHEDULE_PATH);
}

export async function addMemberToScheduleEntry(formData: FormData) {
  const ctx = await getActionContext();
  requirePerm(ctx, 'schedule.manage');
  const supabase = await createClient();

  const entryId = String(formData.get('entry_id') ?? '');
  const userId = String(formData.get('user_id') ?? '');
  if (!entryId || !userId) throw new Error('Ungültige Anfrage');

  const { data: entry } = await supabase
    .from('schedule_entries')
    .select('start_date, start_time, end_time')
    .eq('id', entryId)
    .eq('tenant_id', ctx.tenantId)
    .single();
  if (!entry) throw new Error('Einsatz nicht gefunden');

  await assertUsersInTenant(supabase, ctx.tenantId, [userId]);
  await assertNewScheduleMembersAllowed(supabase, ctx.tenantId, [userId], [entry.start_date], {
    start: entry.start_time,
    end: entry.end_time,
  });
  await unpublishDayIfNeeded(supabase, ctx.tenantId, entry.start_date);

  const { error } = await supabase.from('schedule_entry_members').insert({
    tenant_id: ctx.tenantId,
    schedule_entry_id: entryId,
    user_id: userId,
    assigned: true,
    bad_weather: false,
  });
  if (error && error.code !== '23505') throw new Error(error.message);

  revalidatePath(SCHEDULE_PATH);
}

async function backfillMissingForemenForPlanDate(
  supabase: Awaited<ReturnType<typeof createClient>>,
  tenantId: string,
  planDate: string,
) {
  const entries = await loadScheduleEntriesForPlanDate(supabase, tenantId, planDate);
  for (const entry of entries) {
    if (entry.foreman_user_id) continue;
    const resolved = effectiveForemanUserId(entry);
    if (!resolved) continue;
    const { error } = await supabase
      .from('schedule_entries')
      .update({ foreman_user_id: resolved })
      .eq('tenant_id', tenantId)
      .eq('id', entry.id);
    if (error) throw new Error(error.message);
  }
}

async function publishDaysAndSync(
  supabase: Awaited<ReturnType<typeof createClient>>,
  ctx: Awaited<ReturnType<typeof getActionContext>>,
  days: string[],
) {
  const uniqueDays = [...new Set(days)].sort();
  if (!uniqueDays.length) throw new Error('Keine Einsätze zum Veröffentlichen');

  const weekStart = mondayOfWeek(uniqueDays[0]);

  for (const planDate of uniqueDays) {
    await backfillMissingForemenForPlanDate(supabase, ctx.tenantId, planDate);
  }

  for (const planDate of uniqueDays) {
    await validatePublishPlanDate(supabase, ctx.tenantId, planDate);
  }

  const planAfterBackfill = await loadSchedulePlanData(supabase, ctx.tenantId, weekStart);

  const now = new Date().toISOString();
  for (const planDate of uniqueDays) {
    const { error } = await supabase.from('schedule_day_publications').upsert(
      {
        tenant_id: ctx.tenantId,
        plan_date: planDate,
        published_at: now,
        published_by: ctx.userId,
      },
      { onConflict: 'tenant_id,plan_date' },
    );
    if (error) throw new Error(error.message);
  }

  for (const planDate of uniqueDays) {
    const dayEntries = planAfterBackfill.entries.filter((e) => e.start_date === planDate);
    await syncDailyAssignmentsFromSchedule(
      supabase,
      ctx.tenantId,
      planDate,
      planDate,
      dayEntries.map((e) => ({
        id: e.id,
        site_id: e.site_id,
        start_date: e.start_date,
        end_date: e.end_date,
        start_time: e.start_time,
        memberUserIds: e.members.filter((m) => m.assigned).map((m) => m.user_id),
        foremanUserId: e.foreman_user_id,
      })),
    );
  }
}

export async function publishScheduleDay(formData: FormData): Promise<SchedulePublishResult> {
  try {
    const ctx = await getActionContext();
    requirePerm(ctx, 'schedule.publish');
    const supabase = await createClient();

    const planDate = String(formData.get('plan_date') ?? '');
    if (!planDate) return { ok: false, error: 'Datum fehlt' };

    const weekStart = mondayOfWeek(planDate);
    const plan = await loadSchedulePlanData(supabase, ctx.tenantId, weekStart);
    const hasEntries = plan.entries.some((e) => e.start_date === planDate);
    if (!hasEntries) return { ok: false, error: 'An diesem Tag sind keine Einsätze eingeplant' };

    await publishDaysAndSync(supabase, ctx, [planDate]);

    revalidatePath(SCHEDULE_PATH);
    revalidatePath('/app');
    return { ok: true };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : 'Tag konnte nicht veröffentlicht werden',
    };
  }
}

export async function publishScheduleWeek(formData: FormData): Promise<SchedulePublishResult> {
  try {
    const ctx = await getActionContext();
    requirePerm(ctx, 'schedule.publish');
    const supabase = await createClient();

    const weekStart = mondayOfWeek(String(formData.get('week_start') ?? ''));
    const weekEnd = addDays(weekStart, 6);
    const plan = await loadSchedulePlanData(supabase, ctx.tenantId, weekStart);

    const today = todayWorkDate();
    const daysWithEntries = [...new Set(plan.entries.map((e) => e.start_date))]
      .filter((d) => d >= weekStart && d <= weekEnd)
      .filter((d) => d >= today);
    if (!daysWithEntries.length) {
      return { ok: false, error: 'Nur vergangene Tage – nichts zu veröffentlichen' };
    }

    await publishDaysAndSync(supabase, ctx, daysWithEntries);

    revalidatePath(SCHEDULE_PATH);
    revalidatePath('/app');
    return { ok: true };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : 'Woche konnte nicht veröffentlicht werden',
    };
  }
}

export async function copyScheduleDay(formData: FormData) {
  const ctx = await getActionContext();
  requirePerm(ctx, 'schedule.manage');
  const supabase = await createClient();

  const targetDay = String(formData.get('target_day') ?? '').trim();
  if (!targetDay) throw new Error('Zieltag fehlt');
  const sourceDay = String(formData.get('source_day') ?? addDays(targetDay, -1)).trim();
  assertScheduleCopySourceDayAllowed(sourceDay, targetDay);

  const { data: sourceEntries } = await supabase
    .from('schedule_entries')
    .select('*, schedule_entry_members(user_id, assigned, bad_weather), schedule_entry_equipment(equipment_id)')
    .eq('tenant_id', ctx.tenantId)
    .eq('start_date', sourceDay)
    .eq('end_date', sourceDay);

  if (!sourceEntries?.length) throw new Error('Am Quelltag sind keine Einsätze vorhanden');

  await unpublishDayIfNeeded(supabase, ctx.tenantId, targetDay);

  for (const row of sourceEntries) {
    await upsertScheduleEntryCopy(supabase, ctx.tenantId, ctx.userId, row, targetDay);
  }

  revalidatePath(SCHEDULE_PATH);
}

export async function copyScheduleWeek(formData: FormData) {
  const ctx = await getActionContext();
  requirePerm(ctx, 'schedule.manage');
  const supabase = await createClient();

  const targetWeekStart = mondayOfWeek(String(formData.get('week_start') ?? ''));
  const sourceWeekStart = addDays(targetWeekStart, -7);
  const sourceWeekEnd = addDays(sourceWeekStart, 6);

  const { data: sourceRows, error: loadError } = await supabase
    .from('schedule_entries')
    .select('*, schedule_entry_members(user_id, assigned, bad_weather), schedule_entry_equipment(equipment_id)')
    .eq('tenant_id', ctx.tenantId)
    .gte('start_date', sourceWeekStart)
    .lte('start_date', sourceWeekEnd);

  if (loadError) throw new Error(loadError.message);
  const entries = (sourceRows ?? []).filter((r) => r.start_date === r.end_date);
  if (!entries.length) throw new Error('Keine Einsätze in der Vorwoche');

  for (let i = 0; i <= 6; i++) {
    const day = addDays(targetWeekStart, i);
    await unpublishDayIfNeeded(supabase, ctx.tenantId, day);
  }

  for (const row of entries) {
    const dayOffset = Math.round(
      (Date.parse(`${row.start_date}T12:00:00Z`) - Date.parse(`${sourceWeekStart}T12:00:00Z`)) / 86400000,
    );
    const newDay = addDays(targetWeekStart, dayOffset);

    await upsertScheduleEntryCopy(supabase, ctx.tenantId, ctx.userId, row, newDay);
  }

  revalidatePath(SCHEDULE_PATH);
}
