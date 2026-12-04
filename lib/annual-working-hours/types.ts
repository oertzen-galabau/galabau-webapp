export type MonthWorkingHoursInput = {
  work_start: string;
  work_end_normal: string;
  work_end_friday: string;
  breakfast_start: string;
  breakfast_end: string;
  lunch_start: string;
  lunch_end: string;
  lunch2_start: string;
  lunch2_end: string;
};

export type AnnualWorkingHoursSummary = {
  workdaysTotal: number;
  workdaysMonThu: number;
  workdaysFriday: number;
  yearMinutes: number;
  weekMinutes: number;
  monthMinutes: number;
};

export type TenantAnnualWorkingHoursRow = {
  tenant_id: string;
  year: number;
  months: MonthWorkingHoursInput[];
  updated_at: string;
  updated_by: string | null;
};