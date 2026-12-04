import type { SupabaseClient } from '@supabase/supabase-js';
import { memberUserIdsIncludingForeman } from '@/lib/schedule/foreman-daily-report';
import { blockDurationMinutes } from '@/lib/time-tracking/timeline';

export type WorkerPrefillRow = {
  userId: string;
  workerName: string;
  jobTitle: string | null;
  hours: number;
};

export type SchedulePrefillEntry = {
  start_time: string;
  end_time: string;
  foreman_user_id: string | null;
  members: Array<{ user_id: string; assigned?: boolean | null }>;
};

export type TimeSegmentPrefill = {
  user_id: string;
  minutes: number;
};

export type TimeEntryFallbackPrefill = {
  user_id: string;
  work_minutes: number;
};

export function roundWorkerHours(hours: number): number {
  return Math.round(hours * 100) / 100;
}

export function hoursFromScheduleEntries(entries: SchedulePrefillEntry[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const entry of entries) {
    const blockHours = blockDurationMinutes(entry) / 60;
    if (blockHours <= 0) continue;
    const userIds = memberUserIdsIncludingForeman(
      entry.members.filter((m) => m.assigned !== false).map((m) => m.user_id),
      entry.foreman_user_id,
    );
    for (const userId of userIds) {
      map.set(userId, (map.get(userId) ?? 0) + blockHours);
    }
  }
  return map;
}

export function hoursFromTimeTracking(
  segments: TimeSegmentPrefill[],
  fallbackEntries: TimeEntryFallbackPrefill[],
): Map<string, number> {
  const map = new Map<string, number>();
  for (const segment of segments) {
    if (segment.minutes <= 0) continue;
    map.set(segment.user_id, (map.get(segment.user_id) ?? 0) + segment.minutes / 60);
  }
  for (const entry of fallbackEntries) {
    if (map.has(entry.user_id)) continue;
    const hours = entry.work_minutes / 60;
    if (hours > 0) {
      map.set(entry.user_id, hours);
    }
  }
  return map;
}

export function mergeWorkerPrefill(
  scheduleHours: Map<string, number>,
  timeHours: Map<string, number>,
  profiles: Map<string, { first_name: string; last_name: string; job_title: string | null }>,
): WorkerPrefillRow[] {
  const userIds = new Set([...scheduleHours.keys(), ...timeHours.keys()]);
  const rows: WorkerPrefillRow[] = [];

  for (const userId of userIds) {
    const tracked = timeHours.get(userId) ?? 0;
    const planned = scheduleHours.get(userId) ?? 0;
    const hours = tracked > 0 ? tracked : planned;
    const profile = profiles.get(userId);
    const workerName = profile ? `${profile.first_name} ${profile.last_name}`.trim() : 'Unbekannt';
    rows.push({
      userId,
      workerName,
      jobTitle: profile?.job_title ?? null,
      hours: roundWorkerHours(hours),
    });
  }

  return rows.sort((a, b) => a.workerName.localeCompare(b.workerName, 'de'));
}

export async function fetchWorkerPrefillForSiteDate(
  supabase: SupabaseClient,
  tenantId: string,
  siteId: string,
  logDate: string,
): Promise<WorkerPrefillRow[]> {
  const [{ data: scheduleRows }, { data: segmentRows }, { data: timeRows }] = await Promise.all([
    supabase
      .from('schedule_entries')
      .select('start_time, end_time, foreman_user_id, schedule_entry_members(user_id, assigned)')
      .eq('tenant_id', tenantId)
      .eq('site_id', siteId)
      .lte('start_date', logDate)
      .gte('end_date', logDate),
    supabase
      .from('time_entry_segments')
      .select(
        'start_time, end_time, time_entries!inner(user_id, work_date, approval_status, tenant_id)',
      )
      .eq('site_id', siteId)
      .eq('block_type', 'site_work')
      .eq('time_entries.work_date', logDate)
      .eq('time_entries.tenant_id', tenantId)
      .not('start_time', 'is', null)
      .not('end_time', 'is', null),
    supabase
      .from('time_entries')
      .select('user_id, work_minutes, approval_status')
      .eq('tenant_id', tenantId)
      .eq('site_id', siteId)
      .eq('work_date', logDate)
      .neq('approval_status', 'rejected'),
  ]);

  const scheduleEntries: SchedulePrefillEntry[] = (scheduleRows ?? []).map((row) => ({
    start_time: String(row.start_time ?? ''),
    end_time: String(row.end_time ?? ''),
    foreman_user_id: row.foreman_user_id as string | null,
    members: (row.schedule_entry_members ?? []) as SchedulePrefillEntry['members'],
  }));

  const segments: TimeSegmentPrefill[] = [];
  for (const row of segmentRows ?? []) {
    const entryRaw = row.time_entries as
      | { user_id: string; approval_status: string | null }
      | { user_id: string; approval_status: string | null }[]
      | null;
    const entry = Array.isArray(entryRaw) ? entryRaw[0] : entryRaw;
    if (!entry || entry.approval_status === 'rejected') continue;
    const minutes = blockDurationMinutes({
      start_time: String(row.start_time ?? ''),
      end_time: String(row.end_time ?? ''),
    });
    if (minutes <= 0) continue;
    segments.push({ user_id: entry.user_id, minutes });
  }

  const fallbackEntries: TimeEntryFallbackPrefill[] = (timeRows ?? [])
    .filter((row) => row.approval_status !== 'rejected')
    .map((row) => ({
      user_id: row.user_id as string,
      work_minutes: Number(row.work_minutes) || 0,
    }));

  const scheduleHours = hoursFromScheduleEntries(scheduleEntries);
  const timeH = hoursFromTimeTracking(segments, fallbackEntries);
  const userIds = [...new Set([...scheduleHours.keys(), ...timeH.keys()])];

  if (userIds.length === 0) return [];

  const { data: profiles } = await supabase
    .from('profiles')
    .select('id, first_name, last_name, job_title')
    .eq('tenant_id', tenantId)
    .in('id', userIds);

  const profileById = new Map(
    (profiles ?? []).map((p) => [
      p.id,
      { first_name: p.first_name, last_name: p.last_name, job_title: p.job_title },
    ]),
  );

  return mergeWorkerPrefill(scheduleHours, timeH, profileById);
}