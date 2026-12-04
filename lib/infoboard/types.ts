import type { PermissionKey } from '@/lib/auth/permissions';
import type { UvvUrgency } from '@/lib/equipment/labels';

export const INFOBOARD_WIDGET_IDS = [
  'rejected_times',
  'pending_approval',
  'metric_hours_today',
  'metric_open_sites',
  'metric_completed_month',
  'metric_open_reports',
  'today_schedule',
  'tomorrow_schedule',
  'infoboard_posts',
  'leave_pending',
  'leave_mine',
  'messages_unread',
  'site_weather',
  'equipment_uvv_due',
] as const;

export type InfoboardWidgetId = (typeof INFOBOARD_WIDGET_IDS)[number];

export type InfoboardWidgetCategory = 'alert' | 'metric' | 'panel';

export type InfoboardWidgetDef = {
  id: InfoboardWidgetId;
  label: string;
  category: InfoboardWidgetCategory;
  permissions: PermissionKey[];
  permissionMode?: 'any' | 'all';
  minW: number;
  minH: number;
  defaultW: number;
  defaultH: number;
  maxW?: number;
  maxH?: number;
  enabled: boolean;
  /** Pflicht-Widget: verschiebbar, aber nicht ausblendbar */
  locked?: boolean;
};

export type DashboardLayoutItem = {
  id: InfoboardWidgetId;
  x: number;
  y: number;
  w: number;
  h: number;
  visible: boolean;
};

export type DashboardLayout = {
  version: 1;
  items: DashboardLayoutItem[];
};

export type ScheduleTeamLine = {
  text: string;
  isForeman?: boolean;
  initials: string;
};

export type ScheduleRow = {
  id: string;
  time: string;
  title: string;
  place: string;
  tone: 'active' | 'travel' | 'planned';
  href: string;
  /** z. B. fehlender Tagesbericht für Vorarbeiter */
  subtitle?: string | null;
  teamLines: ScheduleTeamLine[];
  /** Kompakte erfasste Baustunden des Teams (nur Vorarbeiter, heute) */
  recordedHoursLabel?: string | null;
};

export type ScheduleDayBlock = {
  dateLabel: string;
  dayIso: string;
  rows: ScheduleRow[];
};

export type PendingApprovalRow = {
  id: string;
  workDate: string;
  workMinutes: number;
  name: string;
};

export type PendingLeaveRow = {
  id: string;
  name: string;
  leaveTypeLabel: string;
  startDate: string;
  endDate: string;
  businessDays: number;
};

export type MyLeaveRow = {
  id: string;
  leaveTypeLabel: string;
  startDate: string;
  endDate: string;
  status: 'pending' | 'approved' | 'rejected';
  businessDays: number;
};

export type EquipmentDueKind = 'hu_tuv' | 'general_inspection' | 'uvv';

export type EquipmentUvvRow = {
  /** Eindeutig pro Infoboard-Zeile (ein Gerät kann mehrere Termintypen haben) */
  rowKey: string;
  id: string;
  name: string;
  kindLabel: string;
  subtitle: string;
  dueDate: string;
  dueKind: EquipmentDueKind;
  dueLabel: string;
  urgency: UvvUrgency;
};

export type InfoboardPostRow = {
  id: string;
  title: string;
  content: string;
  postType: string;
  publishedAt: string | null;
  createdAt: string;
  authorName: string | null;
  isUnread: boolean;
  isImportant: boolean;
  importantUntil: string | null;
};

export type InfoboardWidgetData = {
  greeting: string;
  firstName: string;
  dateLabel: string;
  subtitle: string;
  rejectedCount: number;
  pendingApproval: {
    rows: PendingApprovalRow[];
    totalPending: number;
    emptyQuip: string;
  };
  metrics: {
    totalMinutesToday: number;
    activeWorkers: number;
    totalWorkers: number;
    activeSites: number;
    startingSitesThisWeek: number;
    completedSitesThisMonth: number;
    openReports: number;
    pendingReports: number;
  };
  schedule: {
    today: ScheduleDayBlock;
    tomorrow: ScheduleDayBlock;
  };
  posts: InfoboardPostRow[];
  latestUnreadPost: InfoboardPostRow | null;
  canManagePosts: boolean;
  leavePending: {
    rows: PendingLeaveRow[];
    totalPending: number;
  };
  leaveMine: {
    rows: MyLeaveRow[];
  };
  showTeamTimeStats: boolean;
  showActiveWorkersLine: boolean;
  ownMinutesToday: number;
  equipmentUvvDue: {
    rows: EquipmentUvvRow[];
    totalCount: number;
  };
};
