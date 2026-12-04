import { SchedulePlanningLoader } from '@/components/schedule/schedule-planning-loader';
import { canAccess, requireTenantMember } from '@/lib/auth/session';
import { BOOKING_CODES } from '@/lib/payroll/constants';
import { loadTenantPayrollConfig, type BadWeatherConfig } from '@/lib/payroll/tenant-rules';
import { loadSchedulePlanData } from '@/lib/schedule/load-plan-data';
import { mondayOfWeek, todayIsoInBerlin, weekDaysFromMonday } from '@/lib/schedule/week';
import { createTenantScopedClient } from '@/lib/supabase/server';

type PageProps = {
  searchParams: Promise<{ week?: string; view?: string; day?: string }>;
};

export default async function EinsatzplanungPage({ searchParams }: PageProps) {
  const ctx = await requireTenantMember();
  if (!canAccess(ctx, 'nav.einsatzplanung')) {
    return <p className="muted">Keine Berechtigung.</p>;
  }

  const params = await searchParams;
  const weekStart = mondayOfWeek(params.week ?? todayIsoInBerlin());
  const view = params.view === 'week' ? 'week' : 'day';
  const weekDays = weekDaysFromMonday(weekStart);
  const today = todayIsoInBerlin();
  const requestedDay = params.day ?? today;
  // Der Tag muss in der angezeigten Woche liegen, sonst bleibt die Tagesansicht leer.
  const selectedDay = weekDays.includes(requestedDay)
    ? requestedDay
    : weekDays.includes(today)
      ? today
      : weekStart;

  const supabase = await createTenantScopedClient(ctx.isSuperadminBypass);
  const [plan, payrollConfig] = await Promise.all([
    loadSchedulePlanData(supabase, ctx.tenant!.id, weekStart),
    loadTenantPayrollConfig(supabase, ctx.tenant!.id),
  ]);
  const badWeatherCfg = payrollConfig.rules.get('bad_weather')?.config as BadWeatherConfig | undefined;
  const badWeatherBookingCode = badWeatherCfg?.code?.trim() || BOOKING_CODES.BAD_WEATHER;

  return (
    <SchedulePlanningLoader
      plan={plan}
      canManage={canAccess(ctx, 'schedule.manage')}
      canPublish={canAccess(ctx, 'schedule.publish')}
      canShare={canAccess(ctx, 'schedule.share')}
      currentUserId={ctx.userId}
      selectedDay={selectedDay}
      view={view}
      badWeatherBookingCode={badWeatherBookingCode}
    />
  );
}
