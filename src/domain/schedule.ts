/**
 * Motor de horarios (página 7 del documento).
 * Todo en minutos de reloj de la jornada personal: 08:35 = 515, 00:10 del día siguiente = 1450.
 * Funciones puras: reciben hechos, ajustes y la hora actual, y devuelven la propuesta con su explicación.
 */
import { bedtimePlan } from './sleep';
import { hhmm } from '../lib/time';

export type MealLabel = 'desayuno' | 'almuerzo' | 'merienda' | 'cena' | 'colacion';

export const MEAL_NAMES: Record<MealLabel, string> = {
  desayuno: 'Desayuno',
  almuerzo: 'Almuerzo',
  merienda: 'Merienda',
  cena: 'Cena',
  colacion: 'Colación',
};

export interface FixedBlock {
  id: string;
  title: string;
  kind: string;
  start: number;
  end: number;
  marginBefore: number;
  marginAfter: number;
}

export type TrainingKind = 'strength' | 'cardio' | 'sport' | 'rest';

export interface TrainingPlan {
  name: string;
  minutes: number;
  kind: TrainingKind;
}

export interface TrainingOverride {
  status: 'done' | 'skipped' | 'moved' | 'short';
  start?: number;
  minutes?: number;
}

export interface ScheduleSettings {
  breakfastOffsetMin: number;
  lunchOffsetMin: number;
  snackEnabled: boolean;
  snackAfterLunchMin: number;
  snackMinGapMin: number;
  dinnerMin: number;
  mealDuration: Record<'desayuno' | 'almuerzo' | 'merienda' | 'cena', number>;
  digestMin: number;
  trainingPreferredMin: number;
  trainingLatestEndMin: number;
  shortSessionMin: number;
  wakeTargetMin: number | null;
  sleepGoalMin: number;
  bedPrepMin: number;
}

export interface ScheduleInput {
  /** Hora real de levantarse. Sin ella, la agenda espera (caso A02). */
  T: number | null;
  wakeMin: number | null;
  /** Hora actual en la jornada. Las propuestas sin confirmar solo se buscan hacia adelante. */
  nowMin?: number | null;
  blocks: FixedBlock[];
  training: TrainingPlan | null;
  meals: { label: MealLabel; start: number }[];
  trainingOverride?: TrainingOverride | null;
  settings: ScheduleSettings;
}

export type ItemStatus = 'done' | 'proposed' | 'fixed' | 'confirmed' | 'skipped' | 'short' | 'no_slot' | 'info';

export interface PlanItem {
  key: string;
  kind: 'meal' | 'training' | 'block' | 'bed';
  title: string;
  start: number;
  end: number;
  status: ItemStatus;
  note?: string;
  meal?: MealLabel;
  blockKind?: string;
}

export interface Schedule {
  started: boolean;
  items: PlanItem[];
  window: { start: number; end: number } | null;
  bed: { asleepBy: number; prepStart: number } | null;
  training: PlanItem | null;
}

interface Span {
  start: number;
  end: number;
}

export function subtract(window: Span, busy: Span[]): Span[] {
  const sorted = busy
    .filter((b) => b.end > window.start && b.start < window.end)
    .sort((a, b) => a.start - b.start);
  const free: Span[] = [];
  let cursor = window.start;
  for (const b of sorted) {
    if (b.start > cursor) free.push({ start: cursor, end: Math.min(b.start, window.end) });
    cursor = Math.max(cursor, b.end);
    if (cursor >= window.end) break;
  }
  if (cursor < window.end) free.push({ start: cursor, end: window.end });
  return free.filter((f) => f.end > f.start);
}

/** Hueco de `duration` minutos más cercano a `preferred`. En empate, el más temprano. */
export function bestSlot(free: Span[], duration: number, preferred: number): number | null {
  let best: { start: number; dist: number } | null = null;
  for (const f of free) {
    if (f.end - f.start < duration) continue;
    const s = Math.min(Math.max(preferred, f.start), f.end - duration);
    const dist = Math.abs(s - preferred);
    if (!best || dist < best.dist || (dist === best.dist && s < best.start)) best = { start: s, dist };
  }
  return best ? best.start : null;
}

function place(busy: Span[], range: Span, duration: number, preferred: number): number | null {
  if (range.end - range.start < duration) return null;
  return bestSlot(subtract(range, busy), duration, preferred);
}

const MAIN_MEALS: MealLabel[] = ['desayuno', 'almuerzo', 'cena'];

export function buildSchedule(input: ScheduleInput): Schedule {
  const s = input.settings;
  const blockItems: PlanItem[] = input.blocks.map((b) => ({
    key: `block:${b.id}`,
    kind: 'block',
    title: b.title,
    start: b.start,
    end: b.end,
    status: 'fixed',
    blockKind: b.kind,
    note:
      b.marginBefore || b.marginAfter
        ? `Bloque protegido. Margen de ${b.marginBefore} min antes y ${b.marginAfter} min después.`
        : 'Bloque protegido.',
  }));

  if (input.T == null) {
    return { started: false, items: blockItems.sort((a, b) => a.start - b.start), window: null, bed: null, training: null };
  }

  const T = input.T;
  const bed = bedtimePlan(s.wakeTargetMin ?? input.wakeMin ?? T, s.sleepGoalMin, s.bedPrepMin);
  const windowEnd = Math.max(bed.prepStart, T + 60);
  const window = { start: T, end: windowEnd };

  // Lo que nadie puede pisar: bloques fijos con su margen de traslado.
  const busy: Span[] = input.blocks.map((b) => ({ start: b.start - b.marginBefore, end: b.end + b.marginAfter }));
  // Para entrenar también se respeta el descanso después de las comidas principales.
  const busyTraining: Span[] = [...busy];
  const items: PlanItem[] = [...blockItems];

  const registered = new Map<MealLabel, number>();
  for (const m of input.meals) {
    const prev = registered.get(m.label);
    if (prev == null || m.start < prev) registered.set(m.label, m.start);
  }

  const placed: Partial<Record<MealLabel, Span>> = {};
  const addMeal = (label: Exclude<MealLabel, 'colacion'>, start: number, status: ItemStatus, note: string) => {
    const dur = s.mealDuration[label];
    const span = { start, end: start + dur };
    placed[label] = span;
    busy.push(span);
    busyTraining.push({ start, end: span.end + (MAIN_MEALS.includes(label) ? s.digestMin : 0) });
    items.push({ key: label, kind: 'meal', title: MEAL_NAMES[label], start, end: span.end, status, note, meal: label });
  };

  const planMeal = (
    label: Exclude<MealLabel, 'colacion'>,
    preferred: number,
    range: Span,
    why: string,
    optional = false,
  ) => {
    const done = registered.get(label);
    if (done != null) {
      addMeal(label, done, 'done', `Registrado a las ${hhmm(done)}.`);
      return;
    }
    const dur = s.mealDuration[label];
    let start = place(busy, range, dur, preferred);
    let note = why;
    if (start == null && !optional) {
      start = place(busy, window, dur, preferred);
      note = `${why} No había lugar en su franja habitual: se movió al hueco libre más cercano.`;
    }
    if (start == null) {
      items.push({
        key: label,
        kind: 'meal',
        title: MEAL_NAMES[label],
        start: preferred,
        end: preferred + dur,
        status: 'no_slot',
        meal: label,
        note: optional ? 'Hoy no queda un hueco cómodo para esta comida.' : 'No hay un hueco libre para esta comida.',
      });
      return;
    }
    if (start !== preferred && note === why) note = `${why} Se movió a las ${hhmm(start)} para no pisar otro bloque.`;
    addMeal(label, start, 'proposed', note);
  };

  planMeal('desayuno', T + s.breakfastOffsetMin, { start: T, end: T + 180 }, `Te levantaste a las ${hhmm(T)}: desayuno ${s.breakfastOffsetMin} min después.`);
  planMeal(
    'almuerzo',
    T + s.lunchOffsetMin,
    { start: T + 150, end: T + 390 },
    `Unas ${Math.round(s.lunchOffsetMin / 60)} h después de levantarte.`,
  );
  const lunchEnd = placed.almuerzo?.end ?? T + s.lunchOffsetMin + s.mealDuration.almuerzo;
  planMeal(
    'cena',
    Math.max(s.dinnerMin, lunchEnd + 180),
    { start: Math.max(s.dinnerMin - 60, lunchEnd + 180), end: window.end },
    `Cena cerca de las ${hhmm(s.dinnerMin)}, después de tus bloques fijos.`,
  );
  if (s.snackEnabled || registered.has('merienda')) {
    const dinnerStart = placed.cena?.start ?? window.end;
    planMeal(
      'merienda',
      (placed.almuerzo?.start ?? T + s.lunchOffsetMin) + s.snackAfterLunchMin,
      { start: lunchEnd + s.snackMinGapMin, end: dinnerStart - s.snackMinGapMin + s.mealDuration.merienda },
      'Entre el almuerzo y la cena.',
      true,
    );
  }
  const colacion = registered.get('colacion');
  if (colacion != null) {
    items.push({ key: 'colacion', kind: 'meal', title: 'Colación', start: colacion, end: colacion + 10, status: 'done', meal: 'colacion', note: `Registrado a las ${hhmm(colacion)}.` });
  }

  // Entrenamiento
  let training: PlanItem | null = null;
  const plan = input.training;
  if (plan && (plan.kind === 'strength' || plan.kind === 'cardio')) {
    const ov = input.trainingOverride;
    const base = { key: 'training', kind: 'training' as const, title: plan.name };
    if (ov?.status === 'done') {
      const st = ov.start ?? s.trainingPreferredMin;
      training = { ...base, start: st, end: st + (ov.minutes ?? plan.minutes), status: 'done', note: 'Sesión completada.' };
    } else if (ov?.status === 'skipped') {
      training = { ...base, start: s.trainingPreferredMin, end: s.trainingPreferredMin + plan.minutes, status: 'skipped', note: 'Hoy la saltaste. La próxima sesión retoma el plan.' };
    } else if ((ov?.status === 'moved' || ov?.status === 'short') && ov.start != null) {
      const mins = ov.minutes ?? (ov.status === 'short' ? s.shortSessionMin : plan.minutes);
      training = {
        ...base,
        start: ov.start,
        end: ov.start + mins,
        status: 'confirmed',
        note: ov.status === 'short' ? `Versión corta de ${mins} min: calentamiento y los dos ejercicios principales.` : `Confirmaste las ${hhmm(ov.start)}.`,
      };
    } else {
      const from = Math.max(T, input.nowMin ?? Number.NEGATIVE_INFINITY);
      const range = { start: from, end: Math.min(window.end, s.trainingLatestEndMin) };
      const free = range.end > range.start ? subtract(range, busyTraining) : [];
      const pref = s.trainingPreferredMin;
      const full = bestSlot(free, plan.minutes, pref);
      if (full != null) {
        training = {
          ...base,
          start: full,
          end: full + plan.minutes,
          status: 'proposed',
          note:
            full === pref
              ? `Tu horario preferido (${hhmm(pref)}) tiene ${plan.minutes} min libres.`
              : `Busqué ${plan.minutes} min seguidos lo más cerca posible de las ${hhmm(pref)}, respetando comidas, traslados y clases.`,
        };
      } else {
        const short = bestSlot(free, s.shortSessionMin, pref);
        if (short != null && s.shortSessionMin < plan.minutes) {
          training = {
            ...base,
            start: short,
            end: short + s.shortSessionMin,
            status: 'short',
            note: `No caben ${plan.minutes} min. Te propongo ${s.shortSessionMin} min con calentamiento y los dos ejercicios principales.`,
          };
        } else {
          training = {
            ...base,
            start: pref,
            end: pref + plan.minutes,
            status: 'no_slot',
            note: `Quedan menos de ${s.shortSessionMin} min libres. Podés moverla a otro momento o saltarla.`,
          };
        }
      }
    }
    items.push(training);
  }

  items.push({
    key: 'bed',
    kind: 'bed',
    title: 'Prepararte para dormir',
    start: bed.prepStart,
    end: bed.asleepBy,
    status: 'info',
    note: `Para dormir ${Math.round(s.sleepGoalMin / 60 * 10) / 10} h conviene estar dormido a las ${hhmm(bed.asleepBy)}.`,
  });

  items.sort((a, b) => a.start - b.start || a.end - b.end);
  return { started: true, items, window, bed, training };
}

/** Próxima acción útil para la pantalla Hoy. */
export function nextAction(schedule: Schedule, nowMin: number): PlanItem | null {
  const pending = schedule.items.filter(
    (i) => i.kind !== 'block' && (i.status === 'proposed' || i.status === 'confirmed' || i.status === 'short') && i.end > nowMin,
  );
  return pending[0] ?? null;
}
