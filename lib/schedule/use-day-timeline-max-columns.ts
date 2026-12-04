'use client';

import { useEffect, useState, type RefObject } from 'react';
import {
  DAY_TIMELINE_MAX_VISIBLE_COLUMNS,
  DAY_TIMELINE_MAX_VISIBLE_COLUMNS_COMPACT,
  DAY_TIMELINE_COMPACT_MEDIA_QUERY,
} from '@/lib/schedule/day-timeline';

/** Mindestbreite einer Einsatz-Spalte im Tagesraster (px). */
export const DAY_TIMELINE_MIN_COLUMN_PX = 200;

/** Breite der Stundenleiste — muss zu `.schedule-day-timeline-hours` passen. */
export const DAY_TIMELINE_HOURS_WIDTH_PX = 72;

function maxColumnsForGridWidth(widthPx: number): number {
  const usable = Math.max(0, widthPx - 8);
  const fromWidth = Math.floor(usable / DAY_TIMELINE_MIN_COLUMN_PX);
  return Math.max(2, Math.min(5, fromWidth));
}

export type DayTimelineViewportMeasure = {
  /** Max. nebeneinander sichtbare Spalten (0 = noch nicht gemessen). */
  maxColumns: number;
  /** Sichtbare Rasterbreite in px (`.schedule-day-timeline-grid-scroll`). */
  gridViewportPx: number;
};

/**
 * Misst den Raster-Scrollport: sichtbare Breite und max. Spalten.
 * `scrollRef` = `.schedule-day-timeline-grid-scroll` (nur Horizontal-Scroll der Karten).
 */
export function useDayTimelineMaxVisibleColumns(
  scrollRef: RefObject<HTMLElement | null>,
): DayTimelineViewportMeasure {
  const [measure, setMeasure] = useState<DayTimelineViewportMeasure>({
    maxColumns: DAY_TIMELINE_MAX_VISIBLE_COLUMNS,
    gridViewportPx: 0,
  });

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    const update = () => {
      const w = Math.max(0, el.clientWidth);
      if (w <= 0) return;
      setMeasure({
        gridViewportPx: w,
        maxColumns: maxColumnsForGridWidth(w),
      });
    };

    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [scrollRef]);

  return measure;
}

/** Fallback vor Messung / SSR: Viewport-Schwelle wie bisher, Default breiter Desktop. */
export function dayTimelineMaxVisibleColumnsFallback(compactViewport: boolean): number {
  return compactViewport
    ? DAY_TIMELINE_MAX_VISIBLE_COLUMNS_COMPACT
    : DAY_TIMELINE_MAX_VISIBLE_COLUMNS;
}

export function isDayTimelineCompactViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia(DAY_TIMELINE_COMPACT_MEDIA_QUERY).matches;
}
