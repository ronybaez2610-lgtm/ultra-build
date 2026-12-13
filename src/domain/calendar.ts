import type { BlockRow } from '../lib/db';
import type { FixedBlock } from './schedule';
import { weekdayOf } from '../lib/time';
import { DateTime } from 'luxon';

/** Bloques fijos que aplican a una fecha (recurrentes por día de semana o de un solo día). */
export function blocksForDate(blocks: BlockRow[], localDate: string): FixedBlock[] {
  const wd = weekdayOf(localDate);
  return blocks
    .filter(
      (b) =>
        !b.deleted_at &&
        b.active &&
        !(b.skip_dates ?? []).includes(localDate) &&
        (b.on_date ? b.on_date === localDate : (b.weekdays ?? []).includes(wd)),
    )
    .map((b) => ({
      id: b.id,
      title: b.title,
      kind: b.kind,
      start: b.start_min,
      end: b.end_min,
      marginBefore: b.margin_before_min,
      marginAfter: b.margin_after_min,
    }))
    .sort((a, b) => a.start - b.start);
}

/** Semana del plan de 24 semanas (1 a 24), o null si no hay fecha de inicio. */
export function planWeek(planStart: string | null, localDate: string): number | null {
  if (!planStart) return null;
  const days = Math.floor(DateTime.fromISO(localDate).diff(DateTime.fromISO(planStart), 'days').days);
  if (days < 0) return null;
  return Math.floor(days / 7) + 1;
}
