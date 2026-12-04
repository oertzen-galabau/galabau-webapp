'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import type { PermissionKey } from '@/lib/auth/permissions';
import { canAccess, getActionContext } from '@/lib/auth/session';
import { parseSegmentsFromForm } from '@/lib/time-tracking/form-parsing';
import { processTimeEntrySubmission } from '@/lib/time-tracking/submission';
import { loadTenantTimeTrackingRules } from '@/lib/time-tracking/break-rules';
import { getAnnualPlannedDayForDate } from '@/lib/time-tracking/annual-day-context';
import {
  EARLY_START_REASON_MIN_LENGTH,
  isEndAfterPlannedEndWithTolerance,
  isEndBeforePlannedEndWithTolerance,
} from '@/lib/schedule/planned-day-start';
import {
  DUPLICATE_DAY_ERROR,
  EDITABLE_DAYS_BACK,
  isTimeEntryDeletable,
  isTimeEntryEditable,
  isWithinEditableDateRange,
  timeEntryWriteError,
} from '@/lib/time-tracking/entry-editable';
import { todayWorkDate, toTimeString } from '@/lib/time-tracking/work-day';
import {
  closeOpenInterval,
  loadEntryIntervals,
  pauseIntervalsNeedConfirmation,
} from '@/lib/time-tracking/intervals';
import { confirmPauseIntervalsForUser } from '@/lib/time-tracking/confirm-pause-intervals';
import type { PauseIntervalConfirmation } from '@/lib/time-tracking/confirm-pause-intervals';
import {
  buildTimelineFromIntervals,
  legacyBreakFieldsFromIntervals,
} from '@/lib/time-tracking/interval-timeline';
import {
  assertLiveState,
  getOpenEntryWithIntervals,
} from '@/lib/time-tracking/clock-entry-session';
import { clockPauseEnd, clockPauseStart } from '@/lib/actions/time-clock';
import { countLeaveDays } from '@/lib/utils/time';
import {
  loadEntrySegments,
  saveEntrySegments,
  syncAutoBookingsForLeave,
  syncAutoBookingsForTimeEntry,
  type SegmentInput,
} from '@/lib/payroll/booking-service';
import {
  getBadWeatherSeasonFromConfig,
  leaveRuleKeyForType,
  loadTenantPayrollConfig,
  type BadWeatherConfig,
} from '@/lib/payroll/tenant-rules';
import { isBadWeatherSeason } from '@/lib/payroll/constants';
import { hasPlanBadWeather } from '@/lib/schedule/plan-bad-weather';
import type { DriverTrip, TimeEntryApprovalStatus } from '@/lib/types/database';
import { isDriverFlagFromTrip, parseDriverTrip } from '@/lib/time-tracking/driver-trip';
import {
  DEFAULT_ACCENT_COLOR,
  DEFAULT_BRAND_COLOR,
  DEFAULT_SIDEBAR_COLOR,
  DEFAULT_SIDEBAR_TEXT_COLOR,
  DEFAULT_SURFACE_COLOR,
} from '@/lib/tenant/config';
import { deleteTenantLogo, uploadTenantLogo } from '@/lib/supabase/storage';

function requirePerm(ctx: Awaited<ReturnType<typeof getActionContext>>, key: PermissionKey) {
  if (!canAccess(ctx, key)) throw new Error('Keine Berechtigung');
}

const MANUAL_TIME_ENTRY_MESSAGE =
  'Zeiten können nur über die Live-Zeiterfassung erfasst werden. Korrekturen nimmt die Verwaltung vor.';

function assertManualTimeEntryAllowed(ctx: Awaited<ReturnType<typeof getActionContext>>) {
  if (!canAccess(ctx, 'zeiten.approve')) {
    throw new Error(MANUAL_TIME_ENTRY_MESSAGE);
  }
}

function revalidateTimePaths() {
  revalidatePath('/app');
  revalidatePath('/app/zeiten');
  revalidatePath('/app/zeiten/freigabe');
  revalidatePath('/app/nachrichten');
  revalidatePath('/app/baustellen', 'layout');
}

/** @deprecated Nutze clockPauseStart — mappt auf Intervall-Pause. */
export async function clockBreakfastStart() {
  return clockPauseStart();
}

/** @deprecated Nutze clockPauseEnd */
export async function clockBreakfastEnd() {
  return clockPauseEnd();
}

/** @deprecated Nutze clockPauseStart */
export async function clockLunchStart() {
  return clockPauseStart();
}

/** @deprecated Nutze clockPauseEnd */
export async function clockLunchEnd() {
  return clockPauseEnd();
}

export type ClockOutPayload = {
  driverTrip: DriverTrip;
  /** Leer = Timeline aus bestätigten Intervallen erzeugen. */
  segments: SegmentInput[];
  primarySiteId?: string | null;
  badWeatherClaimed?: boolean;
  missingBreakfastReason?: string | null;
  missingLunchReason?: string | null;
  lateEndReason?: string | null;
  earlyEndReason?: string | null;
  /** Manuelle Pausenzeiten wenn keine Pause gestempelt wurde (aus Jahresarbeitszeiten vorbefüllt). */
  manualBreakTimes?: {
    breakfast?: { start: string; end: string } | null;
    lunch?: { start: string; end: string } | null;
  };
  pauseConfirmations?: PauseIntervalConfirmation[];
};

export async function clockOutWork(_legacyNoBreakReason?: string | null, payload?: ClockOutPayload) {
  const ctx = await getActionContext();
  requirePerm(ctx, 'zeiten.record');
  const { tenantId, userId } = ctx;

  const supabase = await createClient();
  const workDate = todayWorkDate();
  const { entry, intervals } = await getOpenEntryWithIntervals(supabase, tenantId, userId, workDate);
  assertLiveState(entry, intervals, ['working']);

  await closeOpenInterval(supabase, entry!.id);

  if (payload?.pauseConfirmations?.length) {
    await confirmPauseIntervalsForUser(
      supabase,
      tenantId,
      userId,
      payload.pauseConfirmations,
    );
  }

  let allIntervals = await loadEntryIntervals(supabase, entry!.id);

  const unconfirmed = pauseIntervalsNeedConfirmation(allIntervals);
  if (unconfirmed.length > 0) {
    throw new Error('Bitte alle Pausen am Feierabend bestätigen.');
  }

  const rules = await loadTenantTimeTrackingRules(supabase, tenantId);
  const annual = await getAnnualPlannedDayForDate(supabase, tenantId, workDate);
  const plannedEndTime = entry!.planned_end_time ?? annual.plannedEndTime;

  const endTime = toTimeString(new Date());

  let lateEndReason: string | null = null;
  let earlyEndReason: string | null = null;
  const lateEnd = isEndAfterPlannedEndWithTolerance(
    endTime,
    plannedEndTime,
    rules.early_start_tolerance_minutes,
  );
  if (lateEnd) {
    const reason = payload?.lateEndReason?.trim() ?? '';
    if (reason.length < EARLY_START_REASON_MIN_LENGTH) {
      throw new Error(
        `Jahresarbeitszeit bis ${plannedEndTime.slice(0, 5)} — bitte einen Grund für Mehrarbeit angeben (min. ${EARLY_START_REASON_MIN_LENGTH} Zeichen).`,
      );
    }
    lateEndReason = reason;
  }

  const earlyEnd = isEndBeforePlannedEndWithTolerance(
    endTime,
    plannedEndTime,
    rules.early_start_tolerance_minutes,
  );
  if (earlyEnd) {
    const reason = payload?.earlyEndReason?.trim() ?? '';
    if (reason.length < EARLY_START_REASON_MIN_LENGTH) {
      throw new Error(
        `Jahresarbeitszeit bis ${plannedEndTime.slice(0, 5)} — bitte einen Grund für den frühen Feierabend angeben (min. ${EARLY_START_REASON_MIN_LENGTH} Zeichen).`,
      );
    }
    earlyEndReason = reason;
  }

  const legacyBreaks = legacyBreakFieldsFromIntervals(allIntervals);
  const manualBreakfast = payload?.manualBreakTimes?.breakfast;
  const manualLunch = payload?.manualBreakTimes?.lunch;
  const breakfastStart =
    manualBreakfast?.start != null
      ? `${manualBreakfast.start.slice(0, 5)}:00`
      : legacyBreaks.breakfast_start ?? entry!.breakfast_start;
  const breakfastEnd =
    manualBreakfast?.end != null
      ? `${manualBreakfast.end.slice(0, 5)}:00`
      : legacyBreaks.breakfast_end ?? entry!.breakfast_end;
  const lunchStart =
    manualLunch?.start != null
      ? `${manualLunch.start.slice(0, 5)}:00`
      : legacyBreaks.lunch_start ?? entry!.lunch_start;
  const lunchEnd =
    manualLunch?.end != null
      ? `${manualLunch.end.slice(0, 5)}:00`
      : legacyBreaks.lunch_end ?? entry!.lunch_end;

  const hasManualBreaks = Boolean(
    payload?.manualBreakTimes?.breakfast || payload?.manualBreakTimes?.lunch,
  );
  const segmentsFromPayload = payload?.segments ?? [];
  const segments =
    segmentsFromPayload.length > 0
      ? segmentsFromPayload
      : hasManualBreaks
        ? []
        : buildTimelineFromIntervals({
            intervals: allIntervals,
            dayEndTime: endTime,
            defaultSiteId: payload?.primarySiteId ?? entry!.site_id,
          });

  const missingBreakfastReason = payload?.manualBreakTimes?.breakfast
    ? null
    : payload?.missingBreakfastReason;
  const missingLunchReason = payload?.manualBreakTimes?.lunch
    ? null
    : payload?.missingLunchReason;

  const processed = await processTimeEntrySubmission(supabase, tenantId, {
    start_time: entry!.start_time!,
    end_time: endTime,
    breakfast_start: breakfastStart,
    breakfast_end: breakfastEnd,
    lunch_start: lunchStart,
    lunch_end: lunchEnd,
    missing_breakfast_reason: missingBreakfastReason,
    missing_lunch_reason: missingLunchReason,
    notes: entry!.notes,
    segments,
  });

  const now = new Date().toISOString();
  const badWeatherClaimed = await sanitizeBadWeatherClaimed(
    supabase,
    tenantId,
    workDate,
    payload?.badWeatherClaimed ?? false,
  );
  const { error } = await supabase
    .from('time_entries')
    .update({
      end_time: processed.end_time,
      work_minutes: processed.work_minutes,
      travel_minutes: processed.travel_minutes,
      site_id: processed.site_id ?? entry!.site_id,
      breakfast_start: processed.breakfast_start,
      breakfast_end: processed.breakfast_end,
      lunch_start: processed.lunch_start,
      lunch_end: processed.lunch_end,
      missing_breakfast_reason: processed.missing_breakfast_reason,
      missing_lunch_reason: processed.missing_lunch_reason,
      planned_end_time: plannedEndTime ?? entry!.planned_end_time,
      late_end_reason: lateEndReason,
      early_end_reason: earlyEndReason,
      driver_trip: payload?.driverTrip ?? 'none',
      is_driver: isDriverFlagFromTrip(payload?.driverTrip ?? 'none'),
      bad_weather_claimed: badWeatherClaimed,
      bad_weather_confirmed: null,
      approval_status: 'pending',
      submitted_at: now,
      rejection_reason: null,
      reviewed_by: null,
      reviewed_at: null,
    })
    .eq('id', entry!.id);
  if (error) throw new Error(error.message);

  if (processed.segments.length > 0) {
    await saveEntrySegments(supabase, tenantId, entry!.id, processed.segments);
  }

  revalidateTimePaths();
}

async function getOwnTimeEntry(
  supabase: Awaited<ReturnType<typeof createClient>>,
  tenantId: string,
  userId: string,
  entryId: string,
) {
  const { data, error } = await supabase
    .from('time_entries')
    .select('*')
    .eq('id', entryId)
    .eq('tenant_id', tenantId)
    .eq('user_id', userId)
    .single();
  if (error || !data) throw new Error(error?.message ?? 'Eintrag nicht gefunden.');
  return data;
}

function assertOwnTimeEntryModifiable(
  entry: {
    approval_status: TimeEntryApprovalStatus | null;
    work_date: string;
    end_time: string | null;
  },
  options: { requireCompleted?: boolean; forDelete?: boolean } = {},
) {
  if (entry.approval_status === 'approved') {
    throw new Error(
      options.forDelete
        ? 'Freigegebene Zeiteinträge können nicht mehr gelöscht werden.'
        : 'Freigegebene Zeiteinträge können nicht mehr geändert werden.',
    );
  }
  if (options.forDelete) {
    if (!isTimeEntryDeletable(entry)) {
      throw new Error(
        entry.end_time && entry.approval_status !== 'rejected'
          ? 'Eingereichte Zeiten können nicht mehr gelöscht werden.'
          : 'Dieser Zeiteintrag kann nicht mehr gelöscht werden.',
      );
    }
    return;
  }
  if (options.requireCompleted && !entry.end_time) {
    throw new Error('Laufende Zeiteinträge können hier nicht bearbeitet werden.');
  }
  if (!isTimeEntryEditable(entry)) {
    throw new Error('Dieser Zeiteintrag kann nicht mehr geändert werden.');
  }
}

/** Datum nicht in der Zukunft und max. EDITABLE_DAYS_BACK Tage zurück; höchstens ein Eintrag pro Tag. */
async function assertWorkDateAllowed(
  supabase: Awaited<ReturnType<typeof createClient>>,
  tenantId: string,
  userId: string,
  workDate: string,
  excludeEntryId?: string,
  options?: { officeCorrection?: boolean },
) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(workDate)) throw new Error('Bitte ein gültiges Datum angeben.');
  if (!options?.officeCorrection && !isWithinEditableDateRange(workDate)) {
    throw new Error(
      `Zeiten können nur für heute und die letzten ${EDITABLE_DAYS_BACK} Tage erfasst werden, nicht für die Zukunft.`,
    );
  }

  let query = supabase
    .from('time_entries')
    .select('id')
    .eq('tenant_id', tenantId)
    .eq('user_id', userId)
    .eq('work_date', workDate)
    .limit(1);
  if (excludeEntryId) query = query.neq('id', excludeEntryId);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  if (data && data.length > 0) {
    throw new Error(DUPLICATE_DAY_ERROR);
  }
}

async function sanitizeBadWeatherClaimed(
  supabase: Awaited<ReturnType<typeof createClient>>,
  tenantId: string,
  workDate: string,
  claimed: boolean,
): Promise<boolean> {
  if (!claimed) return false;
  const config = await loadTenantPayrollConfig(supabase, tenantId);
  const cfg = config.rules.get('bad_weather')?.config as BadWeatherConfig | undefined;
  const { season_start, season_end } = getBadWeatherSeasonFromConfig(cfg);
  return isBadWeatherSeason(workDate, season_start, season_end);
}

function parseTimeEntryForm(formData: FormData) {
  const segments = parseSegmentsFromForm(formData);
  const driver_trip = parseDriverTrip(formData.get('driver_trip'));
  return {
    work_date: formData.get('work_date') as string,
    start_time: formData.get('start_time') as string,
    end_time: formData.get('end_time') as string,
    breakfast_start: (formData.get('breakfast_start') as string) || null,
    breakfast_end: (formData.get('breakfast_end') as string) || null,
    lunch_start: (formData.get('lunch_start') as string) || null,
    lunch_end: (formData.get('lunch_end') as string) || null,
    missing_breakfast_reason: (formData.get('missing_breakfast_reason') as string) || null,
    missing_lunch_reason: (formData.get('missing_lunch_reason') as string) || null,
    driver_trip,
    is_driver: isDriverFlagFromTrip(driver_trip),
    bad_weather_claimed: formData.get('bad_weather_claimed') === 'on',
    notes: (formData.get('notes') as string) || null,
    segments,
  };
}

export type TimeEntryFormState = { ok?: boolean; error?: string | null };

async function wrapTimeEntryFormAction(
  run: (formData: FormData) => Promise<void>,
  formData: FormData,
): Promise<TimeEntryFormState> {
  try {
    await run(formData);
    return { ok: true, error: null };
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Speichern fehlgeschlagen.' };
  }
}

export async function saveTimeEntryAction(
  _prev: TimeEntryFormState | null,
  formData: FormData,
): Promise<TimeEntryFormState> {
  return wrapTimeEntryFormAction(saveTimeEntry, formData);
}

export async function resubmitTimeEntryAction(
  _prev: TimeEntryFormState | null,
  formData: FormData,
): Promise<TimeEntryFormState> {
  return wrapTimeEntryFormAction(resubmitTimeEntry, formData);
}

export async function updateTimeEntryAction(
  _prev: TimeEntryFormState | null,
  formData: FormData,
): Promise<TimeEntryFormState> {
  return wrapTimeEntryFormAction(updateTimeEntry, formData);
}

export async function officeUpdatePendingTimeEntryAction(
  _prev: TimeEntryFormState | null,
  formData: FormData,
): Promise<TimeEntryFormState> {
  return wrapTimeEntryFormAction(officeUpdatePendingTimeEntry, formData);
}

export async function saveTimeEntry(formData: FormData) {
  const ctx = await getActionContext();
  requirePerm(ctx, 'zeiten.record');
  assertManualTimeEntryAllowed(ctx);
  const { tenantId, userId } = ctx;

  const supabase = await createClient();
  const parsed = parseTimeEntryForm(formData);
  const { segments, ...entryFields } = parsed;
  await assertWorkDateAllowed(supabase, tenantId, userId, entryFields.work_date);
  entryFields.bad_weather_claimed = await sanitizeBadWeatherClaimed(
    supabase,
    tenantId,
    entryFields.work_date,
    entryFields.bad_weather_claimed,
  );

  const processed = await processTimeEntrySubmission(supabase, tenantId, {
    ...entryFields,
    segments,
  });
  const now = new Date().toISOString();

  const { data: inserted, error } = await supabase.from('time_entries').insert({
    tenant_id: tenantId,
    user_id: userId,
    work_date: entryFields.work_date,
    start_time: processed.start_time,
    end_time: processed.end_time,
    breakfast_start: processed.breakfast_start,
    breakfast_end: processed.breakfast_end,
    lunch_start: processed.lunch_start,
    lunch_end: processed.lunch_end,
    missing_breakfast_reason: processed.missing_breakfast_reason,
    missing_lunch_reason: processed.missing_lunch_reason,
    travel_minutes: processed.travel_minutes,
    work_minutes: processed.work_minutes,
    site_id: processed.site_id,
    driver_trip: entryFields.driver_trip,
    is_driver: entryFields.is_driver,
    bad_weather_claimed: entryFields.bad_weather_claimed,
    notes: entryFields.notes,
    approval_status: 'pending',
    submitted_at: now,
  }).select('id').single();
  if (error) throw timeEntryWriteError(error);

  if (processed.segments.length > 0 && inserted) {
    await saveEntrySegments(supabase, tenantId, inserted.id, processed.segments);
  }
  revalidateTimePaths();
}

export async function resubmitTimeEntry(formData: FormData) {
  const ctx = await getActionContext();
  requirePerm(ctx, 'zeiten.record');
  assertManualTimeEntryAllowed(ctx);
  const { tenantId, userId } = ctx;

  const entryId = formData.get('id') as string;
  if (!entryId) throw new Error('Eintrag nicht gefunden.');

  const supabase = await createClient();
  const { data: existing, error: fetchError } = await supabase
    .from('time_entries')
    .select('*')
    .eq('id', entryId)
    .eq('tenant_id', tenantId)
    .eq('user_id', userId)
    .single();
  if (fetchError || !existing) throw new Error(fetchError?.message ?? 'Eintrag nicht gefunden.');
  if (existing.approval_status !== 'rejected') {
    throw new Error('Nur abgelehnte Einträge können erneut eingereicht werden.');
  }

  const parsed = parseTimeEntryForm(formData);
  const { segments, ...entryFields } = parsed;
  if (entryFields.work_date !== existing.work_date) {
    await assertWorkDateAllowed(supabase, tenantId, userId, entryFields.work_date, entryId);
  }
  entryFields.bad_weather_claimed = await sanitizeBadWeatherClaimed(
    supabase,
    tenantId,
    entryFields.work_date,
    entryFields.bad_weather_claimed,
  );
  const processed = await processTimeEntrySubmission(supabase, tenantId, {
    ...entryFields,
    segments,
  });
  const now = new Date().toISOString();

  const { error } = await supabase
    .from('time_entries')
    .update({
      work_date: entryFields.work_date,
      start_time: processed.start_time,
      end_time: processed.end_time,
      breakfast_start: processed.breakfast_start,
      breakfast_end: processed.breakfast_end,
      lunch_start: processed.lunch_start,
      lunch_end: processed.lunch_end,
      missing_breakfast_reason: processed.missing_breakfast_reason,
      missing_lunch_reason: processed.missing_lunch_reason,
      travel_minutes: processed.travel_minutes,
      work_minutes: processed.work_minutes,
      site_id: processed.site_id,
      driver_trip: entryFields.driver_trip,
      is_driver: entryFields.is_driver,
      bad_weather_claimed: entryFields.bad_weather_claimed,
      notes: entryFields.notes,
      approval_status: 'pending',
      submitted_at: now,
      rejection_reason: null,
      reviewed_by: null,
      reviewed_at: null,
      bad_weather_confirmed: null,
    })
    .eq('id', entryId);
  if (error) throw timeEntryWriteError(error);

  await saveEntrySegments(supabase, tenantId, entryId, processed.segments);
  revalidateTimePaths();
}

export async function approveTimeEntry(formData: FormData) {
  const ctx = await getActionContext();
  requirePerm(ctx, 'zeiten.approve');
  const { tenantId, userId } = ctx;

  const entryId = formData.get('id') as string;
  if (!entryId) throw new Error('Eintrag nicht gefunden.');

  const supabase = await createClient();
  const { data: entry, error: fetchError } = await supabase
    .from('time_entries')
    .select('*')
    .eq('id', entryId)
    .eq('tenant_id', tenantId)
    .single();
  if (fetchError || !entry) throw new Error(fetchError?.message ?? 'Eintrag nicht gefunden.');
  if (entry.approval_status !== 'pending') throw new Error('Nur offene Freigaben können genehmigt werden.');

  const planBadWeather = await hasPlanBadWeather(supabase, tenantId, entry.user_id, entry.work_date);
  const canConfirmBadWeather = entry.bad_weather_claimed === true || planBadWeather;
  const badWeatherConfirmed = canConfirmBadWeather
    ? formData.get('bad_weather_confirmed') === 'on'
    : null;

  const { error } = await supabase
    .from('time_entries')
    .update({
      approval_status: 'approved',
      bad_weather_confirmed: badWeatherConfirmed,
      reviewed_by: userId,
      reviewed_at: new Date().toISOString(),
      rejection_reason: null,
    })
    .eq('id', entryId);
  if (error) throw new Error(error.message);

  const segments = await loadEntrySegments(supabase, entryId);

  await syncAutoBookingsForTimeEntry(
    supabase,
    tenantId,
    entry.user_id,
    entryId,
    entry.work_date,
    { ...entry, bad_weather_confirmed: badWeatherConfirmed },
    segments,
  );

  const { formatTimeEntryApprovedMessage, notifyTimeEntryEmployee } = await import(
    '@/lib/time-tracking/office-change-notify'
  );
  await notifyTimeEntryEmployee(supabase, {
    tenantId,
    senderId: userId,
    recipientId: entry.user_id,
    body: formatTimeEntryApprovedMessage(entry.work_date),
  });

  revalidateTimePaths();
}

export async function rejectTimeEntry(formData: FormData) {
  const ctx = await getActionContext();
  requirePerm(ctx, 'zeiten.approve');
  const { tenantId, userId } = ctx;

  const entryId = formData.get('id') as string;
  const reason = (formData.get('reason') as string)?.trim();
  if (!entryId) throw new Error('Eintrag nicht gefunden.');
  if (!reason) throw new Error('Bitte einen Ablehnungsgrund angeben.');

  const supabase = await createClient();
  const { data: entry, error: fetchError } = await supabase
    .from('time_entries')
    .select('id, approval_status, user_id, work_date')
    .eq('id', entryId)
    .eq('tenant_id', tenantId)
    .single();
  if (fetchError || !entry) throw new Error(fetchError?.message ?? 'Eintrag nicht gefunden.');
  if (entry.approval_status !== 'pending') throw new Error('Nur offene Freigaben können abgelehnt werden.');

  const { error } = await supabase
    .from('time_entries')
    .update({
      approval_status: 'rejected',
      rejection_reason: reason,
      reviewed_by: userId,
      reviewed_at: new Date().toISOString(),
    })
    .eq('id', entryId);
  if (error) throw new Error(error.message);

  const { formatTimeEntryRejectedMessage, notifyTimeEntryEmployee } = await import(
    '@/lib/time-tracking/office-change-notify'
  );
  await notifyTimeEntryEmployee(supabase, {
    tenantId,
    senderId: userId,
    recipientId: entry.user_id,
    body: formatTimeEntryRejectedMessage(entry.work_date, reason),
  });

  revalidateTimePaths();
}

export async function updateTimeEntry(formData: FormData) {
  const ctx = await getActionContext();
  requirePerm(ctx, 'zeiten.record');
  assertManualTimeEntryAllowed(ctx);
  const { tenantId, userId } = ctx;

  const entryId = formData.get('id') as string;
  if (!entryId) throw new Error('Eintrag nicht gefunden.');

  const supabase = await createClient();
  const existing = await getOwnTimeEntry(supabase, tenantId, userId, entryId);
  assertOwnTimeEntryModifiable(existing, { requireCompleted: true });

  const parsed = parseTimeEntryForm(formData);
  const { segments, ...entryFields } = parsed;
  if (entryFields.work_date !== existing.work_date) {
    await assertWorkDateAllowed(supabase, tenantId, userId, entryFields.work_date, entryId);
  }

  entryFields.bad_weather_claimed = await sanitizeBadWeatherClaimed(
    supabase,
    tenantId,
    entryFields.work_date,
    entryFields.bad_weather_claimed,
  );
  const processed = await processTimeEntrySubmission(supabase, tenantId, {
    ...entryFields,
    segments,
  });
  const now = new Date().toISOString();

  const { error } = await supabase
    .from('time_entries')
    .update({
      work_date: entryFields.work_date,
      start_time: processed.start_time,
      end_time: processed.end_time,
      breakfast_start: processed.breakfast_start,
      breakfast_end: processed.breakfast_end,
      lunch_start: processed.lunch_start,
      lunch_end: processed.lunch_end,
      missing_breakfast_reason: processed.missing_breakfast_reason,
      missing_lunch_reason: processed.missing_lunch_reason,
      travel_minutes: processed.travel_minutes,
      work_minutes: processed.work_minutes,
      site_id: processed.site_id,
      driver_trip: entryFields.driver_trip,
      is_driver: entryFields.is_driver,
      bad_weather_claimed: entryFields.bad_weather_claimed,
      notes: entryFields.notes,
      approval_status: 'pending',
      submitted_at: now,
      rejection_reason: null,
      reviewed_by: null,
      reviewed_at: null,
      bad_weather_confirmed: null,
    })
    .eq('id', entryId);
  if (error) throw timeEntryWriteError(error);

  await saveEntrySegments(supabase, tenantId, entryId, processed.segments);
  revalidateTimePaths();
}

export async function officeUpdatePendingTimeEntry(formData: FormData) {
  const ctx = await getActionContext();
  requirePerm(ctx, 'zeiten.approve');
  const { tenantId, userId: reviewerId } = ctx;

  const entryId = formData.get('id') as string;
  if (!entryId) throw new Error('Eintrag nicht gefunden.');

  const supabase = await createClient();
  const { data: existing, error: fetchError } = await supabase
    .from('time_entries')
    .select('*')
    .eq('id', entryId)
    .eq('tenant_id', tenantId)
    .single();
  if (fetchError || !existing) throw new Error(fetchError?.message ?? 'Eintrag nicht gefunden.');
  if (existing.approval_status !== 'pending') {
    throw new Error('Nur offene Freigaben können korrigiert werden.');
  }

  const {
    buildTimeEntryCorrectionDiff,
    formatTimeEntryCorrectedMessage,
    notifyTimeEntryEmployee,
    snapshotFromTimeEntry,
  } = await import('@/lib/time-tracking/office-change-notify');
  const beforeSnapshot = snapshotFromTimeEntry(existing);

  const parsed = parseTimeEntryForm(formData);
  const { segments, ...entryFields } = parsed;
  if (entryFields.work_date !== existing.work_date) {
    await assertWorkDateAllowed(
      supabase,
      tenantId,
      existing.user_id,
      entryFields.work_date,
      entryId,
      { officeCorrection: true },
    );
  }
  entryFields.bad_weather_claimed = await sanitizeBadWeatherClaimed(
    supabase,
    tenantId,
    entryFields.work_date,
    entryFields.bad_weather_claimed,
  );
  const processed = await processTimeEntrySubmission(supabase, tenantId, {
    ...entryFields,
    segments,
  });

  const { error } = await supabase
    .from('time_entries')
    .update({
      work_date: entryFields.work_date,
      start_time: processed.start_time,
      end_time: processed.end_time,
      breakfast_start: processed.breakfast_start,
      breakfast_end: processed.breakfast_end,
      lunch_start: processed.lunch_start,
      lunch_end: processed.lunch_end,
      missing_breakfast_reason: processed.missing_breakfast_reason,
      missing_lunch_reason: processed.missing_lunch_reason,
      travel_minutes: processed.travel_minutes,
      work_minutes: processed.work_minutes,
      site_id: processed.site_id,
      driver_trip: entryFields.driver_trip,
      is_driver: entryFields.is_driver,
      bad_weather_claimed: entryFields.bad_weather_claimed,
      notes: entryFields.notes,
    })
    .eq('id', entryId);
  if (error) throw timeEntryWriteError(error);

  await saveEntrySegments(supabase, tenantId, entryId, processed.segments);

  const afterSnapshot = snapshotFromTimeEntry({
    work_date: entryFields.work_date,
    start_time: processed.start_time,
    end_time: processed.end_time,
    work_minutes: processed.work_minutes,
    notes: entryFields.notes,
  });
  const diffLines = buildTimeEntryCorrectionDiff(beforeSnapshot, afterSnapshot);
  if (diffLines.length > 0) {
    await notifyTimeEntryEmployee(supabase, {
      tenantId,
      senderId: reviewerId,
      recipientId: existing.user_id,
      body: formatTimeEntryCorrectedMessage(entryFields.work_date, diffLines),
    });
  }

  revalidateTimePaths();
}

export async function deleteTimeEntry(formData: FormData) {
  const ctx = await getActionContext();
  requirePerm(ctx, 'zeiten.record');
  const { tenantId, userId } = ctx;

  const entryId = formData.get('id') as string;
  if (!entryId) throw new Error('Eintrag nicht gefunden.');

  const supabase = await createClient();
  const existing = await getOwnTimeEntry(supabase, tenantId, userId, entryId);
  assertOwnTimeEntryModifiable(existing, { forDelete: true });

  const { error } = await supabase
    .from('time_entries')
    .delete()
    .eq('id', entryId);
  if (error) throw new Error(error.message);
  revalidateTimePaths();
}

export async function deleteTimeEntryAction(
  _prev: TimeEntryFormState | null,
  formData: FormData,
): Promise<TimeEntryFormState> {
  return wrapTimeEntryFormAction(deleteTimeEntry, formData);
}

export async function saveLeaveRequest(formData: FormData) {
  const ctx = await getActionContext();
  requirePerm(ctx, 'urlaub.request');
  const { tenantId, userId } = ctx;

  const { leaveType, notes, startDate, endDate } = parseLeaveRequestFields(formData);

  const supabase = await createClient();
  const { error } = await supabase.from('leave_requests').insert({
    tenant_id: tenantId,
    user_id: userId,
    leave_type: leaveType,
    start_date: startDate,
    end_date: endDate,
    notes,
  });
  if (error) throw new Error(error.message);
  const { formatLeaveType } = await import('@/lib/leave/labels');
  const { listLeaveApproverUserIds } = await import('@/lib/messages/leave-approver-recipients');
  const { insertDirectMessageTrusted } = await import('@/lib/messages/status-notify');
  const { displayName } = await import('@/lib/auth/roles');
  const { data: senderProfile } = await supabase
    .from('profiles')
    .select('first_name, last_name, email')
    .eq('id', userId)
    .single();
  const typeLabel = formatLeaveType(leaveType, notes);
  const range = `${startDate} – ${endDate}`;
  const notifyBody = `Neuer Antrag von ${displayName(senderProfile ?? { first_name: '', last_name: '', email: '' })}: ${typeLabel}, ${range}.`;

  try {
    const approverIds = await listLeaveApproverUserIds(supabase, tenantId, userId);
    await Promise.all(
      approverIds.map((recipientId) =>
        insertDirectMessageTrusted({
          tenantId,
          senderId: userId,
          recipientId,
          body: notifyBody,
        }),
      ),
    );
  } catch (notifyErr) {
    console.error('[leave] notify approvers on new request failed', notifyErr);
  }

  revalidatePath('/app');
  revalidatePath('/app/urlaub');
  revalidatePath('/app/urlaub/konto');
  revalidatePath('/app/profil');
  revalidatePath('/app/nachrichten');
}

export type LeaveFormState = { ok?: boolean; error?: string | null };

function parseLeaveRequestFields(formData: FormData) {
  const leaveType = formData.get('leave_type') as string;
  let notes: string | null = (formData.get('notes') as string)?.trim() || null;

  if (leaveType === 'sonstige') {
    const reason = (formData.get('reason') as string)?.trim();
    if (!reason) throw new Error('Grund ist erforderlich.');
    notes = reason;
  }

  const startDate = (formData.get('start_date') as string)?.trim();
  const endDate = (formData.get('end_date') as string)?.trim();
  if (!startDate || !endDate) throw new Error('Start- und Enddatum sind erforderlich.');
  if (endDate < startDate) {
    throw new Error('Das Enddatum muss am oder nach dem Startdatum liegen.');
  }

  return { leaveType, notes, startDate, endDate };
}

export async function saveLeaveRequestAction(
  _prev: LeaveFormState | null,
  formData: FormData,
): Promise<LeaveFormState> {
  try {
    await saveLeaveRequest(formData);
    return { ok: true, error: null };
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Speichern fehlgeschlagen';
    return { error: message };
  }
}

export async function updateLeaveRequest(formData: FormData) {
  const ctx = await getActionContext();
  const { tenantId, userId } = ctx;

  const requestId = (formData.get('id') as string)?.trim();
  if (!requestId) throw new Error('Antrag nicht gefunden.');

  const { leaveType, notes, startDate, endDate } = parseLeaveRequestFields(formData);

  const supabase = await createClient();
  const { data: existing, error: fetchError } = await supabase
    .from('leave_requests')
    .select('*')
    .eq('id', requestId)
    .eq('tenant_id', tenantId)
    .single();
  if (fetchError || !existing) {
    throw new Error(fetchError?.message ?? 'Antrag nicht gefunden.');
  }

  const isOwner = existing.user_id === userId;
  const canApprove = canAccess(ctx, 'urlaub.approve');

  if (isOwner) {
    requirePerm(ctx, 'urlaub.request');
    if (!canApprove && existing.status === 'approved') {
      throw new Error('Genehmigte Anträge können nur von der Verwaltung geändert werden.');
    }
    if (!canApprove && existing.status !== 'pending' && existing.status !== 'rejected') {
      throw new Error('Dieser Antrag kann nicht mehr bearbeitet werden.');
    }
  } else if (!canApprove) {
    throw new Error('Keine Berechtigung, diesen Antrag zu bearbeiten.');
  }

  const patch: Record<string, unknown> = {
    leave_type: leaveType,
    start_date: startDate,
    end_date: endDate,
    notes,
  };

  if (isOwner && !canApprove && existing.status === 'rejected') {
    patch.status = 'pending';
    patch.reviewed_by = null;
    patch.reviewed_at = null;
  }

  const { error: updateError } = await supabase
    .from('leave_requests')
    .update(patch)
    .eq('id', requestId)
    .eq('tenant_id', tenantId);
  if (updateError) throw new Error(updateError.message);

  if (existing.status === 'approved') {
    const { recalculateUsedDaysFromApprovedUrlaub, yearsOverlappingLeaveRange } = await import(
      '@/lib/leave/balance'
    );
    const years = new Set([
      ...yearsOverlappingLeaveRange(existing.start_date, existing.end_date),
      ...yearsOverlappingLeaveRange(startDate, endDate),
    ]);
    if (existing.leave_type === 'urlaub' || leaveType === 'urlaub') {
      await recalculateUsedDaysFromApprovedUrlaub(supabase, tenantId, existing.user_id, [...years]);
    }
    if (leaveRuleKeyForType(existing.leave_type) || leaveRuleKeyForType(leaveType)) {
      await syncAutoBookingsForLeave(
        supabase,
        tenantId,
        existing.user_id,
        requestId,
        leaveType,
        startDate,
        endDate,
      );
    }
  }

  revalidatePath('/app');
  revalidatePath('/app/urlaub');
  revalidatePath('/app/urlaub/konto');
  revalidatePath('/app/urlaub/freigabe');
  revalidatePath(`/app/team/${existing.user_id}`);
  revalidatePath('/app/profil');
}

export async function updateLeaveRequestAction(
  _prev: LeaveFormState | null,
  formData: FormData,
): Promise<LeaveFormState> {
  try {
    await updateLeaveRequest(formData);
    return { ok: true, error: null };
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Speichern fehlgeschlagen';
    return { error: message };
  }
}

export async function updateLeaveStatus(formData: FormData) {
  const ctx = await getActionContext();
  requirePerm(ctx, 'urlaub.approve');
  const { userId, tenantId } = ctx;

  const supabase = await createClient();
  const requestId = formData.get('id') as string;
  const status = formData.get('status') as string;

  const { data: request, error: fetchError } = await supabase
    .from('leave_requests')
    .select('*')
    .eq('id', requestId)
    .eq('tenant_id', tenantId)
    .single();
  if (fetchError || !request) throw new Error(fetchError?.message ?? 'Antrag nicht gefunden');

  const { error } = await supabase.from('leave_requests').update({
    status,
    reviewed_by: userId,
    reviewed_at: new Date().toISOString(),
  }).eq('id', requestId).eq('tenant_id', tenantId);
  if (error) throw new Error(error.message);

  if (request.user_id !== userId) {
    const { insertDirectMessageWithFallback } = await import('@/lib/messages/status-notify');
    const { formatLeaveType } = await import('@/lib/leave/labels');
    const typeLabel = formatLeaveType(request.leave_type, request.notes);
    const statusLabel = status === 'approved' ? 'genehmigt' : 'abgelehnt';
    const range = `${request.start_date} – ${request.end_date}`;
    try {
      await insertDirectMessageWithFallback(supabase, {
        tenantId: request.tenant_id,
        senderId: userId,
        recipientId: request.user_id,
        body: `Dein Antrag (${typeLabel}, ${range}) wurde ${statusLabel}.`,
      });
    } catch (notifyErr) {
      console.error('[leave] notify employee on status change failed', notifyErr);
    }
  }

  if (status === 'approved' && leaveRuleKeyForType(request.leave_type)) {
    await syncAutoBookingsForLeave(
      supabase,
      request.tenant_id,
      request.user_id,
      requestId,
      request.leave_type,
      request.start_date,
      request.end_date,
    );
  }

  if (status === 'approved' && request.leave_type === 'urlaub') {
    const year = new Date(request.start_date).getFullYear();

    const [{ data: holidays }, { data: balance }] = await Promise.all([
      supabase.from('company_holidays').select('start_date, end_date').eq('tenant_id', request.tenant_id),
      supabase
        .from('leave_balances')
        .select('*')
        .eq('tenant_id', request.tenant_id)
        .eq('user_id', request.user_id)
        .eq('year', year)
        .maybeSingle(),
    ]);

    const days = countLeaveDays(request.start_date, request.end_date, holidays ?? []);
    const usedDays = (balance?.used_days ?? 0) + days;

    await supabase.from('leave_balances').upsert({
      tenant_id: request.tenant_id,
      user_id: request.user_id,
      year,
      entitlement_days: balance?.entitlement_days ?? 30,
      carried_over_days: balance?.carried_over_days ?? 0,
      used_days: usedDays,
      carried_over_source: balance?.carried_over_source ?? 'automatic',
    }, { onConflict: 'tenant_id,user_id,year' });
  }

  revalidatePath('/app');
  revalidatePath('/app/urlaub');
  revalidatePath('/app/urlaub/konto');
  revalidatePath('/app/urlaub/freigabe');
  revalidatePath('/app/nachrichten');
}

export async function sendChatMessage(recipientId: string, body: string) {
  const ctx = await getActionContext();
  requirePerm(ctx, 'messages.send');
  const { tenantId, userId } = ctx;

  const trimmed = body.trim();
  if (!trimmed) throw new Error('Nachricht darf nicht leer sein.');
  if (recipientId === userId) throw new Error('Du kannst dir selbst keine Nachricht senden.');

  const supabase = await createClient();
  const { data: senderProfile } = await supabase
    .from('profiles')
    .select('tenant_id')
    .eq('id', userId)
    .maybeSingle();
  const messageTenantId = senderProfile?.tenant_id ?? tenantId;

  const { data: recipient } = await supabase
    .from('profiles')
    .select('id')
    .eq('id', recipientId)
    .eq('tenant_id', messageTenantId)
    .eq('is_active', true)
    .maybeSingle();
  if (!recipient) throw new Error('Empfänger nicht gefunden.');

  const { data: message, error } = await supabase
    .from('messages')
    .insert({
      tenant_id: messageTenantId,
      sender_id: userId,
      recipient_id: recipientId,
      body: trimmed,
    })
    .select('*')
    .single();
  if (error) throw new Error(error.message);

  revalidatePath('/app/nachrichten');
  revalidatePath(`/app/nachrichten/${recipientId}`);

  return message;
}

export async function markConversationRead(otherUserId: string) {
  const ctx = await getActionContext();
  requirePerm(ctx, 'messages.send');
  const { userId } = ctx;

  const supabase = await createClient();
  const { markIncomingMessagesRead } = await import('@/lib/messages/read-state');
  const errorMessage = await markIncomingMessagesRead(supabase, {
    recipientUserId: userId,
    senderUserId: otherUserId,
  });
  if (errorMessage) throw new Error(errorMessage);

  revalidatePath('/app/nachrichten');
  revalidatePath(`/app/nachrichten/${otherUserId}`);
}

export async function markInboxDelivered() {
  const ctx = await getActionContext();
  requirePerm(ctx, 'messages.send');
  const { userId } = ctx;

  const supabase = await createClient();
  const { markInboxDeliveredForUser } = await import('@/lib/messages/read-state');
  const errorMessage = await markInboxDeliveredForUser(supabase, userId);
  if (errorMessage) throw new Error(errorMessage);
}

/** Offene Zeiteinträge zur Freigabe – nur für Nutzer mit `zeiten.approve`. */
export async function getPendingTimeApprovalCount(): Promise<number> {
  const ctx = await getActionContext();
  if (!canAccess(ctx, 'nav.zeiten') || !canAccess(ctx, 'zeiten.approve')) return 0;
  const tenantId = ctx.tenantId;
  if (!tenantId) return 0;

  const supabase = await createClient();
  const { count, error } = await supabase
    .from('time_entries')
    .select('id', { count: 'exact', head: true })
    .eq('tenant_id', tenantId)
    .eq('approval_status', 'pending');
  if (error) {
    console.error('[getPendingTimeApprovalCount]', error.message);
    return 0;
  }
  return count ?? 0;
}

export async function getUnreadMessageCount(): Promise<number> {
  const ctx = await getActionContext();
  if (!canAccess(ctx, 'nav.nachrichten')) return 0;

  const supabase = await createClient();
  const { count, error } = await supabase
    .from('messages')
    .select('id', { count: 'exact', head: true })
    .eq('recipient_id', ctx.userId)
    .is('read_at', null);
  if (error) throw new Error(error.message);

  return count ?? 0;
}

export async function getUnreadInboxSummaries() {
  const ctx = await getActionContext();
  if (!canAccess(ctx, 'nav.nachrichten')) return [];

  const { buildUnreadInboxSummaries } = await import('@/lib/messages/unread-inbox');
  const supabase = await createClient();
  const { data: messages, error } = await supabase
    .from('messages')
    .select('sender_id, body, created_at')
    .eq('recipient_id', ctx.userId)
    .is('read_at', null)
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  if (!messages?.length) return [];

  const senderIds = [...new Set(messages.map((m) => m.sender_id))];
  const { data: profiles, error: profileError } = await supabase
    .from('profiles')
    .select('id, first_name, last_name')
    .in('id', senderIds);
  if (profileError) throw new Error(profileError.message);

  return buildUnreadInboxSummaries(messages, profiles ?? []);
}

export async function markConversationUnread(otherUserId: string) {
  const ctx = await getActionContext();
  requirePerm(ctx, 'messages.send');
  const { userId } = ctx;

  const supabase = await createClient();
  const { data: lastRead, error: selectError } = await supabase
    .from('messages')
    .select('id')
    .eq('sender_id', otherUserId)
    .eq('recipient_id', userId)
    .not('read_at', 'is', null)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (selectError) throw new Error(selectError.message);
  if (!lastRead) return;

  const { error } = await supabase
    .from('messages')
    .update({ read_at: null })
    .eq('id', lastRead.id);
  if (error) throw new Error(error.message);

  revalidatePath('/app/nachrichten');
  revalidatePath(`/app/nachrichten/${otherUserId}`);
}

export async function updateTenantBranding(formData: FormData) {
  const ctx = await getActionContext();
  requirePerm(ctx, 'settings.branding');
  const { tenantId } = ctx;

  const supabase = await createClient();
  const { data: tenant } = await supabase
    .from('tenants')
    .select('logo_url')
    .eq('id', tenantId)
    .single();

  let logoUrl = tenant?.logo_url ?? null;
  const logoFile = formData.get('logo');
  if (logoFile instanceof File && logoFile.size > 0) {
    await deleteTenantLogo(tenantId, logoUrl);
    const uploaded = await uploadTenantLogo(tenantId, logoFile);
    logoUrl = uploaded.publicUrl;
  }

  const { error } = await supabase.from('tenants').update({
    name: formData.get('name') as string,
    brand_color: (formData.get('brand_color') as string) || DEFAULT_BRAND_COLOR,
    accent_color: (formData.get('accent_color') as string) || DEFAULT_ACCENT_COLOR,
    sidebar_color: (formData.get('sidebar_color') as string) || DEFAULT_SIDEBAR_COLOR,
    sidebar_text_color: (formData.get('sidebar_text_color') as string) || DEFAULT_SIDEBAR_TEXT_COLOR,
    surface_color: (formData.get('surface_color') as string) || DEFAULT_SURFACE_COLOR,
    logo_url: logoUrl,
  }).eq('id', tenantId);
  if (error) throw new Error(error.message);
  revalidatePath('/app/einstellungen');
  revalidatePath('/app', 'layout');
}

export async function removeTenantLogo() {
  const ctx = await getActionContext();
  requirePerm(ctx, 'settings.branding');
  const { tenantId } = ctx;

  const supabase = await createClient();
  const { data: tenant } = await supabase
    .from('tenants')
    .select('logo_url')
    .eq('id', tenantId)
    .single();

  await deleteTenantLogo(tenantId, tenant?.logo_url ?? null);

  const { error } = await supabase
    .from('tenants')
    .update({ logo_url: null })
    .eq('id', tenantId);
  if (error) throw new Error(error.message);
  revalidatePath('/app/einstellungen');
  revalidatePath('/app', 'layout');
}
