import { addDays } from '@/lib/schedule/week';

export const SCHEDULE_COPY_SOURCE_MAX_DAYS_BACK = 7;

export function scheduleCopySourceDayBounds(targetDay: string): { min: string; max: string } {
  return {
    min: addDays(targetDay, -SCHEDULE_COPY_SOURCE_MAX_DAYS_BACK),
    max: addDays(targetDay, -1),
  };
}

export function isScheduleCopySourceDayAllowed(sourceDay: string, targetDay: string): boolean {
  if (sourceDay === targetDay) return false;
  const { min, max } = scheduleCopySourceDayBounds(targetDay);
  return sourceDay >= min && sourceDay <= max;
}

export function assertScheduleCopySourceDayAllowed(sourceDay: string, targetDay: string): void {
  if (sourceDay === targetDay) {
    throw new Error('Quell- und Zieltag müssen unterschiedlich sein');
  }
  const { min, max } = scheduleCopySourceDayBounds(targetDay);
  if (sourceDay < min || sourceDay > max) {
    throw new Error(
      `Quelltag muss zwischen 1 und ${SCHEDULE_COPY_SOURCE_MAX_DAYS_BACK} Tage vor dem Zieltag liegen`,
    );
  }
}