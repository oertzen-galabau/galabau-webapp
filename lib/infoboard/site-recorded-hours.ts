import { blockDurationMinutes } from '@/lib/time-tracking/timeline';

export type SiteWorkSegmentRow = {
  site_id: string | null;
  block_type: string | null;
  start_time: string | null;
  end_time: string | null;
  time_entries: { user_id: string } | { user_id: string }[] | null;
};

/** siteId → userId → Minuten (nur site_work) */
export type SiteRecordedMinutesMap = Map<string, Map<string, number>>;

export function buildSiteRecordedMinutesMap(rows: SiteWorkSegmentRow[]): SiteRecordedMinutesMap {
  const map: SiteRecordedMinutesMap = new Map();

  for (const row of rows) {
    if (row.block_type !== 'site_work' || !row.site_id || !row.start_time || !row.end_time) continue;
    const entryRaw = row.time_entries;
    const entry = (Array.isArray(entryRaw) ? entryRaw[0] : entryRaw) as { user_id: string } | null | undefined;
    if (!entry?.user_id) continue;

    const minutes = blockDurationMinutes({
      start_time: row.start_time,
      end_time: row.end_time,
    });
    if (minutes <= 0) continue;

    let byUser = map.get(row.site_id);
    if (!byUser) {
      byUser = new Map();
      map.set(row.site_id, byUser);
    }
    byUser.set(entry.user_id, (byUser.get(entry.user_id) ?? 0) + minutes);
  }

  return map;
}

export function formatDecimalHoursFromMinutes(minutes: number): string {
  const hours = minutes / 60;
  return hours.toFixed(2).replace('.', ',');
}

/** Gruppiert gleiche Stundenwerte: z. B. „3× 2,75 Std · 1× 3,00 Std“ */
export function formatGroupedSiteHoursLabel(minutesPerMember: number[]): string | null {
  const positive = minutesPerMember.filter((m) => m > 0);
  if (positive.length === 0) return null;

  const byMinutes = new Map<number, number>();
  for (const m of positive) {
    byMinutes.set(m, (byMinutes.get(m) ?? 0) + 1);
  }

  const groups = [...byMinutes.entries()].sort((a, b) => b[0] - a[0]);
  return groups
    .map(([minutes, count]) => `${count}× ${formatDecimalHoursFromMinutes(minutes)} Std`)
    .join(' · ');
}

export function recordedHoursLabelForTeam(
  siteMinutes: SiteRecordedMinutesMap,
  siteId: string,
  teamUserIds: string[],
): string | null {
  const byUser = siteMinutes.get(siteId);
  if (!byUser || teamUserIds.length === 0) return null;

  const minutesList = teamUserIds.map((id) => byUser.get(id) ?? 0);
  return formatGroupedSiteHoursLabel(minutesList);
}