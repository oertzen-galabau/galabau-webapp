import type { ScheduleEntryView, ScheduleMemberRow } from '@/lib/schedule/load-plan-data';
import { splitExternalWorkerDisplayLines } from '@/lib/schedule/external-workers-text';

/** Rolle „Subunternehmer“ → gelber Bereich in Einsatzplan/PDF (nicht Team-Weiß). */
export const SCHEDULE_SUBCONTRACTOR_ROLE_SLUG = 'subunternehmer';

export function formatMemberShortName(member: { first_name: string; last_name: string }): string {
  const initial = member.last_name.trim().charAt(0);
  return initial ? `${member.first_name} ${initial}.` : member.first_name;
}

export function formatMemberPlanLabel(member: Pick<ScheduleMemberRow, 'first_name' | 'last_name' | 'bad_weather'>): string {
  const base = formatMemberShortName(member);
  return member.bad_weather ? `${base} (SW)` : base;
}

export type EntryTeamMemberLine = {
  text: string;
  isForeman: boolean;
  isBadWeather: boolean;
};

export type EntryTeamDisplay = {
  members: EntryTeamMemberLine[];
  external: string[];
};

function externalWorkerLines(text: string | null | undefined): string[] {
  return splitExternalWorkerDisplayLines(text);
}

function memberIsListed(member: ScheduleMemberRow): boolean {
  return member.assigned || member.bad_weather;
}

export function memberIsScheduleSubcontractor(
  member: Pick<ScheduleMemberRow, 'roleSlug'>,
): boolean {
  return member.roleSlug === SCHEDULE_SUBCONTRACTOR_ROLE_SLUG;
}

/** Vorarbeiter zuerst, übriges Team nach Vorname (de); Subunternehmer-Rolle + Freitext getrennt. */
export function sortedEntryTeamDisplay(
  entry: Pick<ScheduleEntryView, 'members' | 'foreman' | 'external_workers_text'> & {
    foreman_user_id?: string | null;
  },
): EntryTeamDisplay {
  const foremanId = entry.foreman?.id ?? entry.foreman_user_id ?? null;
  const listed = entry.members.filter(memberIsListed);
  const rest = listed
    .filter((m) => m.user_id !== foremanId)
    .filter((m) => !memberIsScheduleSubcontractor(m))
    .sort((a, b) => a.first_name.localeCompare(b.first_name, 'de'));

  const members: EntryTeamMemberLine[] = [];

  if (entry.foreman) {
    const foremanMember = listed.find((m) => m.user_id === foremanId);
    members.push({
      text: formatMemberPlanLabel({
        first_name: entry.foreman.first_name,
        last_name: entry.foreman.last_name,
        bad_weather: foremanMember?.bad_weather ?? false,
      }),
      isForeman: true,
      isBadWeather: foremanMember?.bad_weather ?? false,
    });
  } else if (foremanId) {
    const fromMembers = listed.find((m) => m.user_id === foremanId);
    if (fromMembers) {
      members.push({
        text: formatMemberPlanLabel(fromMembers),
        isForeman: true,
        isBadWeather: fromMembers.bad_weather,
      });
    }
  }

  for (const member of rest) {
    members.push({
      text: formatMemberPlanLabel(member),
      isForeman: false,
      isBadWeather: member.bad_weather,
    });
  }

  const roleExternal = listed
    .filter((m) => m.user_id !== foremanId)
    .filter(memberIsScheduleSubcontractor)
    .sort((a, b) => a.first_name.localeCompare(b.first_name, 'de'))
    .map((m) => formatMemberPlanLabel(m));

  return {
    members,
    external: [...roleExternal, ...externalWorkerLines(entry.external_workers_text)],
  };
}

/** Flache Liste (Mitarbeiter + extern) — z. B. PDF. */
export function sortedEntryMemberLines(
  entry: Parameters<typeof sortedEntryTeamDisplay>[0],
): string[] {
  const { members, external } = sortedEntryTeamDisplay(entry);
  return [...members.map((m) => m.text), ...external];
}

export type DayBadWeatherLine = {
  userId: string;
  name: string;
  siteName: string;
};

/** Alle Schlechtwetter-Markierungen eines Tages (dedupliziert pro User, erste Baustelle). */
export function collectDayBadWeatherLines(
  entries: Array<Pick<ScheduleEntryView, 'start_date' | 'site' | 'members'>>,
  day: string,
): DayBadWeatherLine[] {
  const byUser = new Map<string, DayBadWeatherLine>();
  for (const entry of entries) {
    if (entry.start_date !== day) continue;
    for (const member of entry.members) {
      if (!member.bad_weather || byUser.has(member.user_id)) continue;
      byUser.set(member.user_id, {
        userId: member.user_id,
        name: `${member.first_name} ${member.last_name}`.trim(),
        siteName: entry.site.name,
      });
    }
  }
  return [...byUser.values()].sort((a, b) => a.name.localeCompare(b.name, 'de'));
}
