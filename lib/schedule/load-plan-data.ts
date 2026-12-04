import type { SupabaseClient } from '@supabase/supabase-js';
import {
  findEquipmentConflicts,
  findTimeConflicts,
  type LeaveDay,
  type ScheduleEquipmentSlot,
  type ScheduleSlot,
} from '@/lib/schedule/conflicts';
import { loadMergedLeaveDaysForRange } from '@/lib/schedule/load-leave-days';
import { equipmentScheduleLabel } from '@/lib/equipment/labels';
import { sortEquipmentByType } from '@/lib/equipment/type-display';
import { leaderCodeForProfile } from '@/lib/schedule/leader-code';
import { isWeekFullyPublished } from '@/lib/schedule/day-publication';
import { loadAnnualWorkingHoursMonths } from '@/lib/annual-working-hours/load';
import {
  plannedPausesByDays,
  plannedWorkTimesByDays,
  type PlannedPause,
  type PlannedWorkTimes,
} from '@/lib/annual-working-hours/planned-pauses';
import { sortEquipmentCatalogByType } from '@/lib/schedule/sort-equipment-catalog';
import { addDays, mondayOfWeek, weekDaysFromMonday } from '@/lib/schedule/week';
import { todayWorkDate } from '@/lib/time-tracking/work-day';
import type { Profile, ScheduleEntry, Site, TenantWorkArea } from '@/lib/types/database';

export type { PlannedPause, PlannedWorkTimes };

export type ScheduleMemberRow = {
  user_id: string;
  first_name: string;
  last_name: string;
  leader_code: string | null;
  assigned: boolean;
  bad_weather: boolean;
  /** tenant_roles.slug — z. B. subunternehmer → gelber PDF-/UI-Bereich */
  roleSlug: string | null;
};

export type ScheduleEquipmentRow = {
  equipment_id: string;
  name: string;
  license_plate: string | null;
  inventory_number: string | null;
  typeName: string;
  typeSortOrder: number;
};

export type ScheduleEntryView = ScheduleEntry & {
  site: Pick<
    Site,
    'id' | 'name' | 'responsible_user_id' | 'site_manager_user_id' | 'street' | 'zip_code' | 'city' | 'address'
  >;
  foreman: Pick<Profile, 'id' | 'first_name' | 'last_name' | 'leader_code'> | null;
  members: ScheduleMemberRow[];
  equipment: ScheduleEquipmentRow[];
  equipmentLabel: string;
  leaderLabel: string;
};

export type SchedulePlanData = {
  weekStart: string;
  weekEnd: string;
  weekDays: string[];
  entries: ScheduleEntryView[];
  /** true, wenn jeder Tag mit mindestens einem Einsatz veröffentlicht ist */
  published: boolean;
  publishedAt: string | null;
  publishedByDay: Record<string, boolean>;
  publishedAtByDay: Record<string, string | null>;
  sites: Pick<Site, 'id' | 'name' | 'responsible_user_id'>[];
  employees: Pick<Profile, 'id' | 'first_name' | 'last_name' | 'leader_code' | 'is_active' | 'work_area_id'>[];
  workAreas: Pick<TenantWorkArea, 'id' | 'name' | 'sort_order' | 'is_active' | 'schedule_assignable'>[];
  foremen: Pick<Profile, 'id' | 'first_name' | 'last_name' | 'leader_code'>[];
  subcontractors: {
    id: string;
    name: string;
    contact_person: string | null;
    contacts: { id: string; name: string }[];
  }[];
  equipment: {
    id: string;
    name: string;
    license_plate: string | null;
    inventory_number: string | null;
  }[];
  leaveDays: LeaveDay[];
  timeConflicts: ReturnType<typeof findTimeConflicts>;
  equipmentConflicts: ReturnType<typeof findEquipmentConflicts>;
  scheduleConflicts: ReturnType<typeof findTimeConflicts>;
  /** Kürzel (Initialen) des Bauleiters pro Baustelle */
  siteManagerLeaderBySiteId: Record<string, string>;
  /** Mandanten-Pausen aus Jahresarbeitszeiten pro Tag der angezeigten Woche */
  plannedPausesByDay: Record<string, PlannedPause[]>;
  /** Arbeitsbeginn/-ende aus Jahresarbeitszeiten (Defaults für neue Einsätze) */
  plannedWorkTimesByDay: Record<string, PlannedWorkTimes>;
};

function normalizeTime(t: string): string {
  return t.slice(0, 5);
}

export async function loadSchedulePlanData(
  supabase: SupabaseClient,
  tenantId: string,
  weekStartInput: string | null,
): Promise<SchedulePlanData> {
  const weekStart = weekStartInput ? mondayOfWeek(weekStartInput) : mondayOfWeek(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(new Date()),
  );
  const weekEnd = addDays(weekStart, 6);
  const weekDays = weekDaysFromMonday(weekStart);

  const yearsInWeek = [...new Set(weekDays.map((d) => Number(d.slice(0, 4))))].filter(Number.isFinite);
  const monthsByYear = new Map<number, Awaited<ReturnType<typeof loadAnnualWorkingHoursMonths>>>();
  await Promise.all(
    yearsInWeek.map(async (year) => {
      const months = await loadAnnualWorkingHoursMonths(supabase, tenantId, year);
      monthsByYear.set(year, months);
    }),
  );
  const plannedPausesByDay = plannedPausesByDays(weekDays, monthsByYear);
  const plannedWorkTimesByDay = plannedWorkTimesByDays(weekDays, monthsByYear);

  const [
    { data: entriesRaw, error: entriesError },
    { data: dayPublications },
    { data: sites },
    { data: employees },
    { data: foremenRoles },
    leaveDays,
    { data: subcontractorsRaw },
    { data: partnerContactsRaw },
    { data: equipmentCatalog },
    { data: workAreasRaw },
  ] = await Promise.all([
    supabase
      .from('schedule_entries')
      .select(`
        *,
        sites(id, name, responsible_user_id, site_manager_user_id, street, zip_code, city, address),
        schedule_entry_members(
          user_id, assigned, bad_weather,
          profiles(first_name, last_name, leader_code, tenant_roles(slug))
        ),
        schedule_entry_equipment(
          equipment_id,
          tenant_equipment(
            id, name, license_plate, inventory_number,
            tenant_equipment_types ( name, sort_order )
          )
        )
      `)
      .eq('tenant_id', tenantId)
      .lte('start_date', weekEnd)
      .gte('end_date', weekStart)
      .order('sort_order')
      .order('start_time'),
    supabase
      .from('schedule_day_publications')
      .select('plan_date, published_at')
      .eq('tenant_id', tenantId)
      .gte('plan_date', weekStart)
      .lte('plan_date', weekEnd),
    supabase
      .from('sites')
      .select('id, name, responsible_user_id, site_manager_user_id')
      .eq('tenant_id', tenantId)
      .eq('is_active', true)
      .order('name'),
    supabase
      .from('profiles')
      .select('id, first_name, last_name, leader_code, is_active, work_area_id')
      .eq('tenant_id', tenantId)
      .eq('is_active', true)
      .order('last_name'),
    supabase.from('tenant_roles').select('id').eq('tenant_id', tenantId).eq('slug', 'vorarbeiter').maybeSingle(),
    loadMergedLeaveDaysForRange(supabase, tenantId, weekStart, weekEnd),
    supabase
      .from('tenant_business_partners')
      .select('id, name, contact_person')
      .eq('tenant_id', tenantId)
      .eq('kind', 'subcontractor')
      .eq('is_active', true)
      .order('name'),
    supabase
      .from('tenant_business_partner_contacts')
      .select('id, partner_id, name')
      .eq('tenant_id', tenantId)
      .eq('is_active', true)
      .order('name'),
    supabase
      .from('tenant_equipment')
      .select(
        'id, name, license_plate, inventory_number, tenant_equipment_types ( name, sort_order )',
      )
      .eq('tenant_id', tenantId)
      .eq('is_active', true)
      .neq('status', 'retired')
      .order('name'),
    supabase
      .from('tenant_work_areas')
      .select('id, name, sort_order, is_active, schedule_assignable')
      .eq('tenant_id', tenantId)
      .order('sort_order')
      .order('name'),
  ]);

  if (entriesError) {
    throw new Error(`Einsätze konnten nicht geladen werden: ${entriesError.message}`);
  }

  let foremen: Pick<Profile, 'id' | 'first_name' | 'last_name' | 'leader_code'>[] = [];
  if (foremenRoles?.id) {
    const { data } = await supabase
      .from('profiles')
      .select('id, first_name, last_name, leader_code')
      .eq('tenant_id', tenantId)
      .eq('is_active', true)
      .eq('tenant_role_id', foremenRoles.id)
      .order('last_name');
    foremen = data ?? [];
  }

  const siteManagerUserIds = new Set<string>();
  for (const s of sites ?? []) {
    if (s.site_manager_user_id) siteManagerUserIds.add(s.site_manager_user_id);
  }
  for (const row of entriesRaw ?? []) {
    const siteJoin = row.sites as { site_manager_user_id?: string | null } | { site_manager_user_id?: string | null }[] | null;
    const joined = Array.isArray(siteJoin) ? siteJoin[0] : siteJoin;
    if (joined?.site_manager_user_id) siteManagerUserIds.add(joined.site_manager_user_id);
  }

  const siteManagerLeaderByUserId: Record<string, string> = {};
  const siteManagerLeaderBySiteId: Record<string, string> = {};
  if (siteManagerUserIds.size > 0) {
    const { data: siteManagers } = await supabase
      .from('profiles')
      .select('id, first_name, last_name, leader_code')
      .in('id', [...siteManagerUserIds]);
    for (const p of siteManagers ?? []) {
      siteManagerLeaderByUserId[p.id] = leaderCodeForProfile(p);
    }
    for (const site of sites ?? []) {
      if (!site.site_manager_user_id) continue;
      const label = siteManagerLeaderByUserId[site.site_manager_user_id];
      if (label) siteManagerLeaderBySiteId[site.id] = label;
    }
  }

  const entries: ScheduleEntryView[] = (entriesRaw ?? []).map((row) => {
    const siteRaw = row.sites as
      | Pick<
          Site,
          'id' | 'name' | 'responsible_user_id' | 'site_manager_user_id' | 'street' | 'zip_code' | 'city' | 'address'
        >
      | Pick<
          Site,
          'id' | 'name' | 'responsible_user_id' | 'site_manager_user_id' | 'street' | 'zip_code' | 'city' | 'address'
        >[]
      | null;
    const site = Array.isArray(siteRaw) ? siteRaw[0] : siteRaw;
    const foreman = row.foreman_user_id
      ? (employees ?? []).find((e) => e.id === row.foreman_user_id) ?? foremen.find((e) => e.id === row.foreman_user_id) ?? null
      : null;
    const memberRows = (row.schedule_entry_members ?? []) as {
      user_id: string;
      assigned?: boolean | null;
      bad_weather?: boolean | null;
      profiles:
        | {
            first_name?: string | null;
            last_name?: string | null;
            leader_code?: string | null;
            tenant_roles?: { slug: string } | { slug: string }[] | null;
          }
        | {
            first_name?: string | null;
            last_name?: string | null;
            leader_code?: string | null;
            tenant_roles?: { slug: string } | { slug: string }[] | null;
          }[]
        | null;
    }[];
    const members: ScheduleMemberRow[] = memberRows.map((m) => {
      const p = Array.isArray(m.profiles) ? m.profiles[0] : m.profiles;
      const roleRaw = p?.tenant_roles;
      const role = Array.isArray(roleRaw) ? roleRaw[0] : roleRaw;
      return {
        user_id: m.user_id,
        first_name: p?.first_name ?? '',
        last_name: p?.last_name ?? '',
        leader_code: p?.leader_code ?? null,
        assigned: m.assigned !== false,
        bad_weather: m.bad_weather === true,
        roleSlug: role?.slug ?? null,
      };
    });
    const managerUserId = site?.site_manager_user_id ?? null;
    const leaderLabel = managerUserId
      ? siteManagerLeaderByUserId[managerUserId] ??
        leaderCodeForProfile((employees ?? []).find((e) => e.id === managerUserId) ?? null)
      : '—';

    const equipmentRows = (row.schedule_entry_equipment ?? []) as {
      equipment_id: string;
      tenant_equipment:
        | {
            name?: string | null;
            license_plate?: string | null;
            inventory_number?: string | null;
            tenant_equipment_types?:
              | { name: string; sort_order: number }
              | { name: string; sort_order: number }[]
              | null;
          }
        | {
            name?: string | null;
            license_plate?: string | null;
            inventory_number?: string | null;
            tenant_equipment_types?:
              | { name: string; sort_order: number }
              | { name: string; sort_order: number }[]
              | null;
          }[]
        | null;
    }[];
    const equipment: ScheduleEquipmentRow[] = sortEquipmentByType(
      equipmentRows.map((link) => {
        const raw = link.tenant_equipment;
        const eq = Array.isArray(raw) ? raw[0] : raw;
        const typeRaw = eq?.tenant_equipment_types;
        const type = Array.isArray(typeRaw) ? typeRaw[0] : typeRaw;
        return {
          equipment_id: link.equipment_id,
          name: eq?.name ?? '—',
          license_plate: eq?.license_plate ?? null,
          inventory_number: eq?.inventory_number ?? null,
          typeName: type?.name?.trim() || '—',
          typeSortOrder: type?.sort_order ?? 9999,
        };
      }),
    );
    const equipmentLabel = equipment
      .map((eq) => equipmentScheduleLabel(eq))
      .join(', ');

    const entryBase = { ...row } as Record<string, unknown>;
    delete entryBase.sites;
    delete entryBase.schedule_entry_members;
    delete entryBase.schedule_entry_equipment;
    const entry = entryBase as ScheduleEntry;
    return {
      ...entry,
      start_time: normalizeTime(entry.start_time),
      end_time: normalizeTime(entry.end_time),
      site: site ?? {
        id: entry.site_id,
        name: '—',
        responsible_user_id: null,
        site_manager_user_id: null,
        street: null,
        zip_code: null,
        city: null,
        address: null,
      },
      foreman,
      members,
      equipment,
      equipmentLabel,
      leaderLabel,
    };
  });

  const leaveDaysMerged: LeaveDay[] = leaveDays ?? [];

  const slots: ScheduleSlot[] = [];
  const equipmentSlots: ScheduleEquipmentSlot[] = [];
  for (const entry of entries) {
    for (const m of entry.members) {
      if (!m.assigned) continue;
      slots.push({
        entryId: entry.id,
        userId: m.user_id,
        startDate: entry.start_date,
        endDate: entry.end_date,
        startTime: entry.start_time,
        endTime: entry.end_time,
      });
    }
    for (const eq of entry.equipment) {
      equipmentSlots.push({
        entryId: entry.id,
        equipmentId: eq.equipment_id,
        startDate: entry.start_date,
        endDate: entry.end_date,
        startTime: entry.start_time,
        endTime: entry.end_time,
      });
    }
  }

  const timeConflicts = findTimeConflicts(slots);
  const equipmentConflicts = findEquipmentConflicts(equipmentSlots);

  const publishedAtByDay: Record<string, string | null> = {};
  const publishedByDay: Record<string, boolean> = {};
  for (const day of weekDays) {
    publishedByDay[day] = false;
    publishedAtByDay[day] = null;
  }
  for (const row of dayPublications ?? []) {
    publishedByDay[row.plan_date] = true;
    publishedAtByDay[row.plan_date] = row.published_at ?? null;
  }

  const daysWithEntries = [...new Set(entries.map((e) => e.start_date))];
  const published = isWeekFullyPublished(daysWithEntries, publishedByDay, todayWorkDate());

  const publishedAt =
    [...daysWithEntries]
      .map((d) => publishedAtByDay[d])
      .filter(Boolean)
      .sort()
      .pop() ?? null;

  return {
    weekStart,
    weekEnd,
    weekDays,
    entries,
    published,
    publishedAt,
    publishedByDay,
    publishedAtByDay,
    sites: sites ?? [],
    employees: employees ?? [],
    workAreas: workAreasRaw ?? [],
    foremen,
    subcontractors: (subcontractorsRaw ?? []).map((partner) => ({
      id: partner.id,
      name: partner.name,
      contact_person: partner.contact_person,
      contacts: (partnerContactsRaw ?? [])
        .filter((c) => c.partner_id === partner.id)
        .map((c) => ({ id: c.id, name: c.name })),
    })),
    equipment: sortEquipmentCatalogByType(equipmentCatalog ?? []),
    leaveDays: leaveDaysMerged,
    timeConflicts,
    equipmentConflicts,
    scheduleConflicts: [...timeConflicts, ...equipmentConflicts],
    siteManagerLeaderBySiteId,
    plannedPausesByDay,
    plannedWorkTimesByDay,
  };
}

export async function loadScheduleDayData(
  supabase: SupabaseClient,
  tenantId: string,
  day: string,
): Promise<{ day: string; entries: ScheduleEntryView[] }> {
  const plan = await loadSchedulePlanData(supabase, tenantId, mondayOfWeek(day));
  const entries = plan.entries.filter((e) => e.start_date === day);
  return { day, entries };
}
