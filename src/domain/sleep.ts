export interface SleepSegmentLike {
  start_at: string;
  end_at: string;
  kind: 'main' | 'nap';
  deleted_at?: string | null;
}

interface Span {
  start: number;
  end: number;
}

/** Duración de la unión de intervalos, en milisegundos (los solapes cuentan una vez). */
export function unionMs(spans: Span[]): number {
  const sorted = spans.filter((s) => s.end > s.start).sort((a, b) => a.start - b.start);
  let total = 0;
  let cur: Span | null = null;
  for (const s of sorted) {
    if (!cur) {
      cur = { ...s };
    } else if (s.start <= cur.end) {
      cur.end = Math.max(cur.end, s.end);
    } else {
      total += cur.end - cur.start;
      cur = { ...s };
    }
  }
  if (cur) total += cur.end - cur.start;
  return total;
}

export interface SleepSummary {
  /** Minutos entre dormirse y despertarse (unión de tramos). */
  spanMin: number;
  /** Sueño estimado: tramos menos el tiempo despierto de noche. */
  sleepMin: number;
  napMin: number;
  mainSegments: number;
}

export function sleepSummary(segments: SleepSegmentLike[], nightAwakeMin = 0): SleepSummary {
  const live = segments.filter((s) => !s.deleted_at);
  const toSpan = (s: SleepSegmentLike) => ({ start: Date.parse(s.start_at), end: Date.parse(s.end_at) });
  const main = live.filter((s) => s.kind === 'main').map(toSpan);
  const naps = live.filter((s) => s.kind === 'nap').map(toSpan);
  const spanMin = Math.round(unionMs(main) / 60000);
  return {
    spanMin,
    sleepMin: Math.max(0, spanMin - Math.max(0, nightAwakeMin)),
    napMin: Math.round(unionMs(naps) / 60000),
    mainSegments: main.length,
  };
}

/**
 * Hora sugerida para dormirse y para empezar a prepararse, en minutos
 * de la jornada (pueden pasar de 1440 si caen después de medianoche).
 * Ej.: despertar 08:10, meta 8 h, 25 min de preparación → 00:10 y 23:45.
 */
export function bedtimePlan(wakeTargetMin: number, sleepGoalMin: number, prepMin: number) {
  const asleepBy = wakeTargetMin + 1440 - sleepGoalMin;
  return { asleepBy, prepStart: asleepBy - prepMin };
}

/** "7 h 50 min" */
export function formatDuration(min: number | null | undefined): string {
  if (min == null || !Number.isFinite(min)) return '—';
  const m = Math.max(0, Math.round(min));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${r} min`;
  if (r === 0) return `${h} h`;
  return `${h} h ${r} min`;
}
