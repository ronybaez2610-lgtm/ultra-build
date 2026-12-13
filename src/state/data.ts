import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, live, type DayRow, type DrinkRow, type MealRow, type SleepRow } from '../lib/db';
import { engine } from '../lib/backend';
import type { SyncStatus } from '../lib/sync';
import { deviceTz, minutesNow, minutesInDay, todayPersonal, weekdayOf } from '../lib/time';
import { scheduleSettings, withDefaults, type Settings } from '../domain/defaults';
import { blocksForDate } from '../domain/calendar';
import { buildSchedule, type MealLabel, type Schedule } from '../domain/schedule';
import { sleepSummary } from '../domain/sleep';
import { waterTotals } from '../domain/water';
import { sumNutrients } from '../domain/nutrition';
import type { Ctx } from '../lib/repo';
import { useAuth } from './auth';

/** undefined = cargando; null = todavía no hay perfil */
export function useProfile() {
  const { ownerId } = useAuth();
  return useLiveQuery(async () => (ownerId ? (await db.profiles.get(ownerId)) ?? null : null), [ownerId]);
}

export function useSettings(): Settings {
  const profile = useProfile();
  return useMemo(() => withDefaults(profile?.settings), [profile?.settings]);
}

export function useTz(): string {
  const profile = useProfile();
  return profile?.tz || deviceTz();
}

export function useCtx(): Ctx | null {
  const { ownerId } = useAuth();
  const tz = useTz();
  const settings = useSettings();
  return useMemo(() => (ownerId ? { ownerId, tz, settings } : null), [ownerId, tz, settings]);
}

/** Reloj que se actualiza cada `ms` milisegundos. */
export function useClock(ms = 30_000): number {
  const [t, setT] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setT(Date.now()), ms);
    return () => window.clearInterval(id);
  }, [ms]);
  return t;
}

export function useToday(): string {
  const tz = useTz();
  const t = useClock(60_000);
  return useMemo(() => todayPersonal(tz), [tz, t]);
}

export function useNowMin(date: string): number | null {
  const tz = useTz();
  const today = useToday();
  const t = useClock(30_000);
  return useMemo(() => (date === today ? minutesNow(date, tz) : date < today ? 10_000 : null), [date, today, tz, t]);
}

export function useDay(date: string): DayRow | undefined | null {
  const r = useLiveQuery(async () => live(await db.days.where('local_date').equals(date).toArray())[0] ?? null, [date]);
  return r;
}

export function useDrinks(date: string): DrinkRow[] {
  return (
    useLiveQuery(
      async () => live(await db.drinks.where('local_date').equals(date).toArray()).sort((a, b) => a.occurred_at.localeCompare(b.occurred_at)),
      [date],
    ) ?? []
  );
}

export function useMeals(date: string): MealRow[] {
  return (
    useLiveQuery(
      async () => live(await db.meals.where('local_date').equals(date).toArray()).sort((a, b) => a.occurred_at.localeCompare(b.occurred_at)),
      [date],
    ) ?? []
  );
}

/** undefined mientras carga */
export function useSleepLoaded(date: string): SleepRow[] | undefined {
  return useLiveQuery(
    async () => live(await db.sleep_segments.where('local_date').equals(date).toArray()).sort((a, b) => a.start_at.localeCompare(b.start_at)),
    [date],
  );
}

export function useSleep(date: string): SleepRow[] {
  return useSleepLoaded(date) ?? [];
}

export function useBlocks() {
  return useLiveQuery(async () => live(await db.calendar_blocks.toArray()).sort((a, b) => a.start_min - b.start_min)) ?? [];
}

export function useEquipment() {
  return useLiveQuery(async () => live(await db.equipment_items.toArray())) ?? [];
}

export function useFoods() {
  return useLiveQuery(async () => live(await db.foods.toArray()).sort((a, b) => a.name.localeCompare(b.name))) ?? [];
}

export function useMeasurements(kind: 'weight' | 'height' | 'waist' | 'arm') {
  return (
    useLiveQuery(
      async () => live(await db.measurements.where('kind').equals(kind).toArray()).sort((a, b) => b.measured_at.localeCompare(a.measured_at)),
      [kind],
    ) ?? []
  );
}

export function useLatestWeight(): number | null {
  const w = useMeasurements('weight');
  return w[0]?.value ?? null;
}

export interface DaySummary {
  date: string;
  day: DayRow | null | undefined;
  schedule: Schedule;
  water: ReturnType<typeof waterTotals>;
  waterGoal: number | null;
  protein: number;
  proteinPartial: boolean;
  proteinGoal: number | null;
  sleep: ReturnType<typeof sleepSummary> & { known: boolean };
  meals: MealRow[];
  drinks: DrinkRow[];
  T: number | null;
  wakeMin: number | null;
}

/** Todo lo que necesita la pantalla Hoy o la agenda para una fecha. */
export function useDaySummary(date: string): DaySummary {
  const tz = useTz();
  const settings = useSettings();
  const day = useDay(date);
  const blocks = useBlocks();
  const meals = useMeals(date);
  const drinks = useDrinks(date);
  const sleep = useSleep(date);
  const nowMin = useNowMin(date);
  const today = useToday();

  return useMemo(() => {
    // Hoy usa las metas vigentes; los días pasados, las que tenían ese día.
    const snap = date === today ? null : day?.goals;
    const dtz = day?.tz || tz;
    const T = day?.got_up_at ? minutesInDay(day.got_up_at, date, dtz) : null;
    const wakeMin = day?.woke_at ? minutesInDay(day.woke_at, date, dtz) : null;
    const plan = settings.weeklyPlan[String(weekdayOf(date))] ?? null;
    const mealFacts = meals.map((m) => ({ label: m.label as MealLabel, start: minutesInDay(m.occurred_at, date, m.tz || dtz) }));
    const schedule = buildSchedule({
      T,
      wakeMin,
      nowMin,
      blocks: blocksForDate(blocks, date),
      training: plan,
      meals: mealFacts,
      trainingOverride: day?.overrides?.training ?? null,
      settings: scheduleSettings(settings),
    });
    const water = waterTotals(drinks);
    const nut = sumNutrients(meals.flatMap((m) => m.items));
    const ss = sleepSummary(sleep, day?.night_awake_min ?? 0);
    const waterGoal = settings.water.mode === 'goal' ? snap?.waterMl ?? settings.water.goalMl : null;
    return {
      date,
      day,
      schedule,
      water,
      waterGoal,
      protein: nut.totals.protein_g,
      proteinPartial: nut.partial.protein_g,
      proteinGoal: snap?.proteinG ?? settings.proteinGoalG,
      sleep: { ...ss, known: ss.mainSegments > 0 },
      meals,
      drinks,
      T,
      wakeMin,
    };
  }, [date, day, tz, settings, blocks, meals, drinks, sleep, nowMin, today]);
}

export function useSyncStatus(): SyncStatus & { pending: number; failed: number } {
  const [status, setStatus] = useState<SyncStatus>(engine.status);
  useEffect(() => engine.subscribe(setStatus), []);
  const counts = useLiveQuery(async () => {
    const all = await db.outbox.toArray();
    return { pending: all.filter((e) => !e.failed).length, failed: all.filter((e) => e.failed).length };
  }) ?? { pending: 0, failed: 0 };
  return { ...status, ...counts };
}
