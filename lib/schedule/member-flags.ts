export type ScheduleMemberFlags = {
  user_id: string;
  assigned: boolean;
  bad_weather: boolean;
};

/** Formular: member_user_id[] = Einplanen, bad_weather_user_id[] = Schlechtwetter. */
export function memberFlagsFromFormData(formData: FormData): ScheduleMemberFlags[] {
  const assignedIds = formData.getAll('member_user_id[]').map(String).filter(Boolean);
  const badWeatherIds = formData.getAll('bad_weather_user_id[]').map(String).filter(Boolean);
  const byId = new Map<string, ScheduleMemberFlags>();

  for (const user_id of assignedIds) {
    byId.set(user_id, { user_id, assigned: true, bad_weather: false });
  }
  for (const user_id of badWeatherIds) {
    const existing = byId.get(user_id);
    if (existing) existing.bad_weather = true;
    else byId.set(user_id, { user_id, assigned: false, bad_weather: true });
  }

  return [...byId.values()].filter((m) => m.assigned || m.bad_weather);
}

export function memberUserIds(flags: ScheduleMemberFlags[]): string[] {
  return flags.map((m) => m.user_id);
}

export function assignedMemberUserIds(flags: ScheduleMemberFlags[]): string[] {
  return flags.filter((m) => m.assigned).map((m) => m.user_id);
}

/** Key `userId:workDate` für Freigabe-Lookup. */
export function planBadWeatherKey(userId: string, workDate: string): string {
  return `${userId}:${workDate}`;
}
