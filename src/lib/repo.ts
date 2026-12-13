/** Acciones de la app: todas guardan primero en el dispositivo y después se sincronizan. */
import { engine } from './backend';
import {
  db,
  live,
  SYNC_TABLES,
  type BlockRow,
  type DayRow,
  type DrinkKind,
  type DrinkRow,
  type EquipmentRow,
  type FoodRow,
  type MealRow,
  type MeasurementRow,
  type ProfileRow,
  type SleepRow,
} from './db';
import { stableId, uuid } from './ids';
import { DAY_CUTOFF_MIN, instantAt, nowISO, personalDateOf } from './time';
import type { Settings } from '../domain/defaults';
import type { TrainingOverride } from '../domain/schedule';
import { APP_VERSION } from '../config';

export interface Ctx {
  ownerId: string;
  tz: string;
  settings: Settings;
}

/** "00:30" escrito en la jornada de hoy significa las 00:30 de mañana. */
export function personalMinutes(min: number): number {
  return min < DAY_CUTOFF_MIN ? min + 1440 : min;
}

export function instantForPersonal(date: string, min: number, tz: string): string {
  return instantAt(date, personalMinutes(min), tz);
}

// ---------- Perfil ----------
export async function saveProfile(ownerId: string, patch: Partial<ProfileRow>): Promise<ProfileRow> {
  const prev = await db.profiles.get(ownerId);
  const base: ProfileRow = prev ?? {
    id: ownerId,
    owner_id: ownerId,
    nickname: null,
    tz: 'America/Asuncion',
    city: null,
    settings: {},
    onboarded_at: null,
  };
  return engine.save('profiles', { ...base, ...patch, id: ownerId, owner_id: ownerId });
}

export async function saveSettings(ownerId: string, settings: Settings): Promise<void> {
  await saveProfile(ownerId, { settings });
}

// ---------- Jornada ----------
export async function findDay(date: string): Promise<DayRow | undefined> {
  return live(await db.days.where('local_date').equals(date).toArray())[0];
}

export async function ensureDay(ctx: Ctx, date: string): Promise<DayRow> {
  const existing = await findDay(date);
  if (existing) return existing;
  const row: DayRow = {
    id: await stableId(ctx.ownerId, 'day', date),
    owner_id: ctx.ownerId,
    local_date: date,
    tz: ctx.tz,
    woke_at: null,
    got_up_at: null,
    night_awake_min: null,
    energy: null,
    discomfort: null,
    goals: {
      waterMl: ctx.settings.water.mode === 'goal' ? ctx.settings.water.goalMl : null,
      proteinG: ctx.settings.proteinGoalG,
      sleepMin: ctx.settings.sleep.goalMin,
    },
    overrides: {},
    note: null,
  };
  return engine.save('days', row);
}

export async function updateDay(ctx: Ctx, date: string, patch: Partial<DayRow>): Promise<DayRow> {
  const day = await ensureDay(ctx, date);
  return engine.save('days', { ...day, ...patch, id: day.id, local_date: day.local_date });
}

export async function setTrainingOverride(ctx: Ctx, date: string, ov: TrainingOverride | null): Promise<void> {
  const day = await ensureDay(ctx, date);
  await engine.save('days', { ...day, overrides: { ...(day.overrides ?? {}), training: ov } });
}

// ---------- Sueño ----------
export async function sleepFor(date: string): Promise<SleepRow[]> {
  return live(await db.sleep_segments.where('local_date').equals(date).toArray()).sort((a, b) =>
    a.start_at.localeCompare(b.start_at),
  );
}

export async function saveSleep(ctx: Ctx, seg: Omit<SleepRow, 'owner_id' | 'source' | 'external_id'> & Partial<SleepRow>): Promise<void> {
  await engine.save('sleep_segments', {
    source: 'manual',
    external_id: null,
    ...seg,
    owner_id: ctx.ownerId,
  } as SleepRow);
}

export async function removeSleep(id: string): Promise<void> {
  await engine.remove('sleep_segments', id);
}

// ---------- Agua ----------
export async function addDrink(
  ctx: Ctx,
  input: { kind: DrinkKind; volume_ml: number; at?: string; container?: string | null },
): Promise<DrinkRow> {
  const at = input.at ?? nowISO();
  const row: DrinkRow = {
    id: uuid(),
    owner_id: ctx.ownerId,
    local_date: personalDateOf(at, ctx.tz),
    occurred_at: at,
    tz: ctx.tz,
    kind: input.kind,
    volume_ml: Math.round(input.volume_ml),
    container: input.container ?? null,
    note: null,
  };
  return engine.save('drinks', row);
}

export async function saveDrink(row: DrinkRow): Promise<void> {
  await engine.save('drinks', { ...row, local_date: personalDateOf(row.occurred_at, row.tz) });
}

export async function removeDrink(id: string): Promise<void> {
  await engine.remove('drinks', id);
}

// ---------- Comidas ----------
export async function saveMeal(ctx: Ctx, meal: Omit<MealRow, 'owner_id' | 'local_date' | 'tz'> & Partial<MealRow>): Promise<MealRow> {
  return engine.save('meals', {
    ...meal,
    note: meal.note ?? null,
    owner_id: ctx.ownerId,
    tz: meal.tz ?? ctx.tz,
    local_date: personalDateOf(meal.occurred_at, meal.tz ?? ctx.tz),
  } as MealRow);
}

export async function removeMeal(id: string): Promise<void> {
  await engine.remove('meals', id);
}

export async function saveFood(ctx: Ctx, food: Omit<FoodRow, 'owner_id'>): Promise<FoodRow> {
  return engine.save('foods', { ...food, owner_id: ctx.ownerId });
}

export async function removeFood(id: string): Promise<void> {
  await engine.remove('foods', id);
}

// ---------- Agenda ----------
export async function saveBlock(ctx: Ctx, block: Omit<BlockRow, 'owner_id'>): Promise<void> {
  await engine.save('calendar_blocks', { ...block, owner_id: ctx.ownerId });
}

export async function removeBlock(id: string): Promise<void> {
  await engine.remove('calendar_blocks', id);
}

export async function toggleBlockSkip(id: string, date: string): Promise<void> {
  const b = await db.calendar_blocks.get(id);
  if (!b) return;
  const skips = new Set(b.skip_dates ?? []);
  if (skips.has(date)) skips.delete(date);
  else skips.add(date);
  await engine.save('calendar_blocks', { ...b, skip_dates: [...skips].sort() });
}

// ---------- Equipo ----------
export async function saveEquipment(ctx: Ctx, item: Omit<EquipmentRow, 'owner_id'>): Promise<void> {
  await engine.save('equipment_items', { ...item, owner_id: ctx.ownerId });
}

export async function removeEquipment(id: string): Promise<void> {
  await engine.remove('equipment_items', id);
}

// ---------- Medidas ----------
export async function addMeasurement(
  ctx: Ctx,
  m: { kind: MeasurementRow['kind']; value: number; unit: MeasurementRow['unit']; at?: string },
): Promise<void> {
  const at = m.at ?? nowISO();
  await engine.save('measurements', {
    id: uuid(),
    owner_id: ctx.ownerId,
    kind: m.kind,
    value: m.value,
    unit: m.unit,
    measured_at: at,
    local_date: personalDateOf(at, ctx.tz),
    side: null,
    note: null,
  });
}

export async function removeMeasurement(id: string): Promise<void> {
  await engine.remove('measurements', id);
}

// ---------- Datos ----------
export async function exportAll(): Promise<string> {
  const tables: Record<string, unknown[]> = {};
  for (const t of SYNC_TABLES) {
    const rows = (await db.table(t).toArray()) as Record<string, unknown>[];
    tables[t] = rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !k.startsWith('_'))));
  }
  return JSON.stringify({ app: 'ultra-build', format: 1, version: APP_VERSION, exported_at: nowISO(), tables }, null, 2);
}

export async function wipeLocal(): Promise<void> {
  await db.transaction('rw', db.tables, async () => {
    for (const t of db.tables) await t.clear();
  });
}
