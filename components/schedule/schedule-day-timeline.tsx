'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import type { PlannedPause } from '@/lib/annual-working-hours/planned-pauses';
import type { ScheduleEntryView } from '@/lib/schedule/load-plan-data';
import { scheduleEntryPhase } from '@/lib/schedule/entry-phase';
import { sortedEntryTeamDisplay } from '@/lib/schedule/entry-member-labels';
import {
  DAY_TIMELINE_END_HOUR,
  DAY_TIMELINE_PX_PER_HOUR,
  DAY_TIMELINE_START_HOUR,
  dayTimelineGridHeightPx,
  entryBlockLayout,
  formatTimelineHourLabel,
  dayTimelineGridWidthPercent,
  layoutDayTimelineColumns,
  nowLinePercent,
} from '@/lib/schedule/day-timeline';
import { sortScheduleEntriesForDisplay } from '@/lib/schedule/entry-sort';
import {
  ScheduleDraggableEntryButton,
  ScheduleEntryDropWrap,
} from '@/components/schedule/schedule-entry-dnd-wrap';
import { equipmentTypeCssClass } from '@/lib/equipment/type-display';
import { useDayTimelineCompactViewport } from '@/lib/schedule/use-day-timeline-compact';
import {
  dayTimelineMaxVisibleColumnsFallback,
  useDayTimelineMaxVisibleColumns,
} from '@/lib/schedule/use-day-timeline-max-columns';

type Props = {
  entries: ScheduleEntryView[];
  selectedDay: string;
  plannedPauses: PlannedPause[];
  now: Date;
  canManage: boolean;
  conflictEntryIds: Set<string>;
  onEdit: (entry: ScheduleEntryView) => void;
};

function siteLocationLine(site: ScheduleEntryView['site']): string | null {
  const cityLine = [site.zip_code, site.city].filter(Boolean).join(' ');
  const street = site.street?.trim() || site.address?.trim() || '';
  const line = [street, cityLine].filter(Boolean).join(', ');
  return line || null;
}

function entryCardClassName(
  entry: ScheduleEntryView,
  conflict: boolean,
  now: Date,
): string {
  const phase = scheduleEntryPhase(entry, now);
  return [
    'schedule-day-timeline-event',
    'schedule-entry-card',
    conflict ? 'schedule-entry-card-conflict' : '',
    !conflict && phase === 'past' ? 'schedule-entry-card-past' : '',
    !conflict && phase === 'active' ? 'schedule-entry-card-active' : '',
  ]
    .filter(Boolean)
    .join(' ');
}

function percentToPx(percent: number, baseHeightPx: number): number {
  return (percent / 100) * baseHeightPx;
}

const HOUR_SLOTS = Array.from(
  { length: DAY_TIMELINE_END_HOUR - DAY_TIMELINE_START_HOUR },
  (_, i) => DAY_TIMELINE_START_HOUR + i,
);

export function ScheduleDayTimeline({
  entries,
  selectedDay,
  plannedPauses,
  now,
  canManage,
  conflictEntryIds,
  onEdit,
}: Props) {
  const gridScrollRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const compactViewport = useDayTimelineCompactViewport();
  const { maxColumns: measuredMaxColumns, gridViewportPx } =
    useDayTimelineMaxVisibleColumns(gridScrollRef);
  const maxVisibleColumns =
    measuredMaxColumns > 0
      ? measuredMaxColumns
      : dayTimelineMaxVisibleColumnsFallback(compactViewport);
  const baseGridHeight = dayTimelineGridHeightPx();
  const [contentHeight, setContentHeight] = useState(baseGridHeight);
  const nowPct = nowLinePercent(now, selectedDay);

  const sorted = sortScheduleEntriesForDisplay(entries);
  const layoutById = layoutDayTimelineColumns(
    sorted.map((e) => ({
      id: e.id,
      start_time: e.start_time,
      end_time: e.end_time,
      sort_order: e.sort_order,
    })),
    { maxVisibleColumns },
  );
  const gridWidthPercent = dayTimelineGridWidthPercent(layoutById.values());

  const needsHorizontalScroll = gridWidthPercent > 100;
  const gridWidthPx =
    needsHorizontalScroll && gridViewportPx > 0
      ? Math.round(gridViewportPx * (gridWidthPercent / 100))
      : undefined;

  const entriesLayoutKey = sorted
    .map((entry) => {
      const eq = entry.equipment.filter((item) => item.name.trim()).length;
      const members = entry.members?.length ?? 0;
      return `${entry.id}:${entry.start_time}:${entry.end_time}:${members}:${eq}:${entry.notes?.length ?? 0}`;
    })
    .join('|');

  useLayoutEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;

    const measure = () => {
      let maxBottom = baseGridHeight;
      grid.querySelectorAll('.schedule-day-timeline-event-slot').forEach((node) => {
        const el = node as HTMLElement;
        maxBottom = Math.max(maxBottom, el.offsetTop + el.offsetHeight);
      });
      setContentHeight((prev) => (prev === maxBottom ? prev : maxBottom));
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(grid);
    grid.querySelectorAll('.schedule-day-timeline-event-slot').forEach((node) => {
      ro.observe(node);
    });
    return () => ro.disconnect();
  }, [baseGridHeight, entriesLayoutKey, maxVisibleColumns]);

  return (
    <div className="schedule-day-timeline">
      <div className="schedule-day-timeline-scroll">
        <div className="schedule-day-timeline-inner">
          <div
            className="schedule-day-timeline-hours"
            style={{ minHeight: baseGridHeight }}
          >
            <div className="schedule-day-timeline-hours-scale" aria-hidden="true">
              {HOUR_SLOTS.map((hour) => (
                <div
                  key={hour}
                  className="schedule-day-timeline-hour-label"
                  style={{ height: DAY_TIMELINE_PX_PER_HOUR }}
                >
                  {formatTimelineHourLabel(hour)}
                </div>
              ))}
            </div>
            {plannedPauses.map((pause) => {
              const band = entryBlockLayout(pause.start, pause.end);
              const top = percentToPx(band.topPercent, baseGridHeight);
              const height = Math.max(
                percentToPx(band.heightPercent, baseGridHeight),
                28,
              );
              return (
                <div
                  key={pause.kind}
                  className="schedule-day-timeline-hours-pause"
                  style={{ top, height }}
                  title={`${pause.label} ${pause.start}–${pause.end}`}
                  aria-label={`${pause.label} ${pause.start} bis ${pause.end}`}
                >
                  <span className="schedule-day-timeline-hours-pause-label">{pause.label}</span>
                  <span>
                    {pause.start}–{pause.end}
                  </span>
                </div>
              );
            })}
          </div>
          <div ref={gridScrollRef} className="schedule-day-timeline-grid-scroll">
            <div
              ref={gridRef}
              className="schedule-day-timeline-grid"
              style={{
                height: contentHeight,
                minHeight: baseGridHeight,
                ...(gridWidthPx ? { width: gridWidthPx, minWidth: gridWidthPx } : {}),
              }}
            >
              {HOUR_SLOTS.map((hour, index) => (
                <div
                  key={hour}
                  className="schedule-day-timeline-hour-row"
                  style={{
                    top: index * DAY_TIMELINE_PX_PER_HOUR,
                    height: DAY_TIMELINE_PX_PER_HOUR,
                  }}
                />
              ))}

              {nowPct !== null ? (
                <div
                  className="schedule-day-timeline-now"
                  style={{ top: percentToPx(nowPct, baseGridHeight) }}
                  aria-hidden="true"
                />
              ) : null}

              {sorted.length === 0 ? (
                <p className="muted schedule-day-timeline-empty">Keine Einsätze an diesem Tag.</p>
              ) : (
                sorted.map((entry, index) => {
                  const layout = layoutById.get(entry.id)!;
                  const location = siteLocationLine(entry.site);
                  const cardClass = [
                    entryCardClassName(entry, conflictEntryIds.has(entry.id), now),
                    layout.columnCount > 1 && layout.columnCount <= maxVisibleColumns
                      ? 'schedule-day-timeline-event--narrow'
                      : '',
                    'schedule-day-timeline-event--clickable',
                  ]
                    .filter(Boolean)
                    .join(' ');
                  const style = {
                    top: percentToPx(layout.topPercent, baseGridHeight),
                    minHeight: percentToPx(layout.heightPercent, baseGridHeight),
                    height: 'auto' as const,
                    left: `${layout.leftPercent}%`,
                    width: `${layout.widthPercent}%`,
                    zIndex: 10 + index,
                  };
                  const team = sortedEntryTeamDisplay(entry);
                  const equipmentItems = entry.equipment.filter((eq) => eq.name.trim());
                  const hasTeam = team.members.length > 0 || team.external.length > 0;
                  const hasEquipment = equipmentItems.length > 0;
                  const body = (
                    <>
                      <div className="schedule-day-timeline-event-head">
                        <div className="schedule-day-timeline-event-meta">
                          <span className="schedule-entry-code">{entry.leaderLabel}</span>
                          <span className="schedule-day-timeline-event-time">
                            {entry.start_time.slice(0, 5)}–{entry.end_time.slice(0, 5)}
                          </span>
                        </div>
                        <strong className="schedule-day-timeline-event-site">{entry.site.name}</strong>
                        {location ? (
                          <span className="muted schedule-day-timeline-event-location">{location}</span>
                        ) : null}
                      </div>
                      {!hasTeam && !hasEquipment ? (
                        <p className="schedule-day-timeline-event-details">—</p>
                      ) : (
                        <div className="schedule-day-timeline-event-details">
                          {hasTeam ? (
                            <>
                              {team.members.length > 0 ? (
                                <ul className="schedule-day-timeline-event-team-list">
                                  {team.members.map((line, lineIndex) => (
                                    <li
                                      key={`${entry.id}-m-${lineIndex}`}
                                      className={
                                        line.isForeman
                                          ? 'schedule-day-timeline-event-team-list-item--foreman'
                                          : undefined
                                      }
                                    >
                                      {line.text}
                                    </li>
                                  ))}
                                </ul>
                              ) : null}
                              {team.external.length > 0 ? (
                                <>
                                  {team.members.length > 0 ? (
                                    <div
                                      className="schedule-day-timeline-event-team-sep"
                                      role="separator"
                                      aria-hidden="true"
                                    />
                                  ) : null}
                                  <ul className="schedule-day-timeline-event-team-list schedule-day-timeline-event-team-list--external">
                                    {team.external.map((line, lineIndex) => (
                                      <li key={`${entry.id}-x-${lineIndex}`}>{line}</li>
                                    ))}
                                  </ul>
                                </>
                              ) : null}
                            </>
                          ) : null}
                          {hasEquipment ? (
                            <>
                              {hasTeam ? (
                                <div
                                  className="schedule-day-timeline-event-team-sep"
                                  role="separator"
                                  aria-hidden="true"
                                />
                              ) : null}
                              <ul className="schedule-day-timeline-event-team-list schedule-day-timeline-event-team-list--equipment">
                                {equipmentItems.map((eq) => (
                                  <li
                                    key={`${entry.id}-eq-${eq.equipment_id}`}
                                    className={equipmentTypeCssClass(eq.typeName)}
                                  >
                                    {eq.name.trim()}
                                  </li>
                                ))}
                              </ul>
                            </>
                          ) : null}
                        </div>
                      )}
                      {entry.notes ? (
                        <p className="muted schedule-day-timeline-event-notes">{entry.notes}</p>
                      ) : null}
                    </>
                  );

                  if (canManage) {
                    return (
                      <ScheduleEntryDropWrap
                        key={entry.id}
                        entryId={entry.id}
                        planDate={entry.start_date}
                        enabled
                        slotStyle={style}
                        slotClassName="schedule-day-timeline-event-slot"
                      >
                        <ScheduleDraggableEntryButton
                          entryId={entry.id}
                          className={cardClass}
                          onActivate={() => onEdit(entry)}
                          ariaLabel={`Einsatz ${entry.site.name} bearbeiten oder verschieben`}
                        >
                          {body}
                        </ScheduleDraggableEntryButton>
                      </ScheduleEntryDropWrap>
                    );
                  }

                  return (
                    <div
                      key={entry.id}
                      className="schedule-day-timeline-event-slot"
                      style={style}
                    >
                      <button
                        type="button"
                        className={cardClass}
                        onClick={() => onEdit(entry)}
                        aria-label={`Einsatz ${entry.site.name} anzeigen`}
                      >
                        {body}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
