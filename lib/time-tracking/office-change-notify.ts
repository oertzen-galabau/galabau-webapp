import type { SupabaseClient } from '@supabase/supabase-js';
import { insertDirectMessageWithFallback } from '@/lib/messages/status-notify';
import { formatMinutes } from '@/lib/utils/time';

export type TimeEntryNotifySnapshot = {
  work_date: string;
  start_time: string | null;
  end_time: string | null;
  work_minutes: number | null;
  notes: string | null;
};

function timeLabel(value: string | null | undefined): string {
  if (!value) return '–';
  return value.slice(0, 5);
}

function textOrDash(value: string | null | undefined): string {
  const t = value?.trim();
  return t ? t : '–';
}

export function buildTimeEntryCorrectionDiff(
  before: TimeEntryNotifySnapshot,
  after: TimeEntryNotifySnapshot,
): string[] {
  const lines: string[] = [];
  if (before.start_time?.slice(0, 5) !== after.start_time?.slice(0, 5)) {
    lines.push(`Start ${timeLabel(before.start_time)} → ${timeLabel(after.start_time)}`);
  }
  if (before.end_time?.slice(0, 5) !== after.end_time?.slice(0, 5)) {
    lines.push(`Ende ${timeLabel(before.end_time)} → ${timeLabel(after.end_time)}`);
  }
  if (before.work_minutes !== after.work_minutes) {
    lines.push(
      `Arbeitszeit ${formatMinutes(before.work_minutes)} → ${formatMinutes(after.work_minutes)}`,
    );
  }
  if (textOrDash(before.notes) !== textOrDash(after.notes)) {
    lines.push(`Notiz angepasst`);
  }
  return lines;
}

export function formatTimeEntryApprovedMessage(workDate: string): string {
  return `Deine Zeiten für ${workDate} wurden freigegeben.`;
}

export function formatTimeEntryRejectedMessage(workDate: string, reason: string): string {
  return `Deine Zeiten für ${workDate} wurden abgelehnt. Grund: ${reason.trim()}`;
}

export function formatTimeEntryCorrectedMessage(workDate: string, diffLines: string[]): string {
  const detail = diffLines.length > 0 ? diffLines.join('; ') : 'Zeiten wurden angepasst.';
  return `Deine Zeiten für ${workDate} wurden vom Büro angepasst: ${detail}`;
}

export function formatTimeEntryBookingMessage(workDate: string, detail: string): string {
  return `Deine Zeiten für ${workDate}: ${detail}`;
}

export async function notifyTimeEntryEmployee(
  supabase: SupabaseClient,
  params: {
    tenantId: string;
    senderId: string;
    recipientId: string;
    body: string;
  },
): Promise<void> {
  if (params.senderId === params.recipientId) return;
  try {
    await insertDirectMessageWithFallback(supabase, {
      tenantId: params.tenantId,
      senderId: params.senderId,
      recipientId: params.recipientId,
      body: params.body,
    });
  } catch (err) {
    console.error('[time] notify employee failed', err);
  }
}

export function snapshotFromTimeEntry(entry: {
  work_date: string;
  start_time: string | null;
  end_time: string | null;
  work_minutes: number | null;
  notes: string | null;
}): TimeEntryNotifySnapshot {
  return {
    work_date: entry.work_date,
    start_time: entry.start_time,
    end_time: entry.end_time,
    work_minutes: entry.work_minutes,
    notes: entry.notes,
  };
}